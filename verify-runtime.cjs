/* eslint-disable @typescript-eslint/no-require-imports */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const React = require("react");
const THREE = require("three");
const read = path => fs.readFileSync(path, "utf8").replaceAll("\r\n", "\n");
const component = path => read("src/components/" + path + ".tsx");

function load(source, mocks = {}, globals = {}) {
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const exports = {};
  new Function("exports", "require", ...Object.keys(globals), code)(
    exports, id => mocks[id] ?? require(id), ...Object.values(globals));
  return exports;
}

test("static export preserves route rules and adds compatible defaults", () => {
  assert.equal(load(read("next.config.ts")).default.output, "export");
  const headers = read("public/_headers");
  assert.match(headers, /\/models\/\*\n  Cache-Control: public, max-age=31536000, immutable/);
  assert.ok(headers.includes("/app-version.json\n  Access-Control-Allow-Origin: *\n  Cache-Control: no-store, max-age=0"));
  const defaults = headers.split("\n\n").find(rule => rule.startsWith("/*\n")) ?? "";
  assert.match(defaults, /^  X-Content-Type-Options: nosniff$/m);
  assert.match(defaults, /^  Referrer-Policy: strict-origin-when-cross-origin$/m);
});

test("release manifest and installed Capacitor debug switch", () => {
  const config = load(read("capacitor.config.ts")).default;
  assert.equal(config.webDir, "out");
  assert.equal(config.server.androidScheme, "https");
  assert.equal(config.server.cleartext, false);
  assert.equal(config.android.allowMixedContent, false);
  assert.equal(config.android.webContentsDebuggingEnabled, undefined);
  const java = "node_modules/@capacitor/android/capacitor/src/main/java/com/getcapacitor/";
  assert.match(read(java + "CapConfig.java"), /boolean isDebug = .*ApplicationInfo.FLAG_DEBUGGABLE/);
  assert.match(read(java + "CapConfig.java"), /"android.webContentsDebuggingEnabled", isDebug/);
  assert.match(read(java + "Bridge.java"), /setWebContentsDebuggingEnabled\(this.config.isWebContentsDebuggingEnabled\(\)\)/);
  const release = read("android/app/src/release/AndroidManifest.xml");
  assert.doesNotMatch(release, /android:debuggable=/);
  assert.match(release, /android:usesCleartextTraffic="false"/);
  const gradle = read("android/app/build.gradle");
  assert.match(gradle, /buildTypes\s*\{[\s\S]*?release\s*\{[\s\S]*?debuggable\s+false/);
});

test("late native handles and stale back events across remount", async () => {
  let back = 0, removed = 0, cleanup;
  const callbacks = [];
  const { NativeAndroidBridge } = load(component("NativeAndroidBridge"), {
    react: { useEffect: fn => { cleanup = fn(); } },
    "@capacitor/core": { Capacitor: { isNativePlatform: () => true } },
    "@capacitor/status-bar": { Style: {}, StatusBar: { async setStyle() {}, async setBackgroundColor() {} } },
    "@capacitor/app": { App: { async addListener(name, callback) {
      assert.equal(name, "backButton");
      callbacks.push(callback);
      return { async remove() { removed++; } };
    } } },
  }, { document: { querySelector: () => null },
    window: { dispatchEvent: () => true, history: { back: () => back++ } } });
  NativeAndroidBridge();
  cleanup();
  NativeAndroidBridge();
  callbacks.forEach(fn => fn({ canGoBack: true }));
  await Promise.resolve();
  cleanup();
  assert.equal(removed, 2);
  assert.equal(back, 1);
});

test("online status removes browser and late App lifecycle listeners", async () => {
  const window = new EventTarget(), document = new EventTarget();
  document.visibilityState = "visible";
  const callbacks = [], states = [];
  let cleanup, removed = 0;
  const { useOnlineStatus } = load(read("src/hooks/useOnlineStatus.ts"), {
    react: { useEffect: fn => { cleanup = fn(); }, useState: () => [true, value => states.push(value)] },
    "@capacitor/core": { Capacitor: { isNativePlatform: () => true } },
    "@capacitor/app": { App: { async addListener(name, callback) {
      assert.equal(name, "appStateChange");
      callbacks.push(callback);
      return { async remove() { removed++; } };
    } } },
  }, { window, document, navigator: { onLine: true } });
  useOnlineStatus();
  cleanup();
  useOnlineStatus();
  await new Promise(resolve => setImmediate(resolve));
  states.length = 0;
  function resume() {
    window.dispatchEvent(new Event("offline"));
    window.dispatchEvent(new Event("online"));
    document.dispatchEvent(new Event("visibilitychange"));
    callbacks.forEach(fn => fn({ isActive: true }));
  }
  resume();
  cleanup();
  resume();
  assert.equal(removed, 2);
  assert.deepEqual(states, [false, true, true, true]);
});

test("remount owns a fresh topic and ignores delayed group results", async () => {
  const source = component("views/StudyGroupView");
  const topics = [], removed = [], listeners = new Set(), callbacks = [];
  let finish, calls = 0, updates = 0;
  const events = {
    addEventListener: (name, fn) => listeners.add({ name, fn }),
    removeEventListener: (name, fn) => listeners.delete([...listeners].find(l => l.name === name && l.fn === fn)),
    setInterval: fn => fn, clearInterval() {},
  };
  const { mount } = load(source.slice(source.indexOf("let subscriptionId"), source.indexOf("interface StudyGroupViewProps"))
    + source.slice(source.indexOf("const refreshSnapshot ="), source.indexOf("// Load any existing"))
    + "\nexport const mount = () => " + source.slice(source.indexOf("useEffect(", source.indexOf("// Realtime subscription")),
      source.indexOf("// Close avatar picker")), {}, {
    useCallback: fn => fn, useEffect: fn => fn(), groupId: "demo", isOnline: true,
    window: events, document: events, setSnapshot: update => {
      const other = { group: { id: "other" } };
      assert.equal(update(other), other);
      assert.equal(update({ group: { id: "demo" } }).group.id, "demo");
      updates++;
    },
    fetchStudyGroupSnapshot: () => { calls++; return new Promise(resolve => { finish = resolve; }); },
    supabase: { channel(topic) {
      topics.push(topic);
      return { on(_, filter, fn) { callbacks.push(fn); return this; }, subscribe() { return this; } };
    }, async removeChannel(channel) { removed.push(channel); } },
  });
  const cleanup = mount();
  callbacks[0]();
  cleanup();
  const again = mount();
  finish({ snapshot: null });
  await Promise.resolve();
  callbacks[1]();
  assert.equal(calls, 1);
  assert.equal(updates, 0);
  assert.notEqual(topics[0], topics[1]);
  callbacks[2]();
  finish({ snapshot: { group: { id: "demo" } } });
  await Promise.resolve();
  assert.equal(updates, 1);
  again();
  assert.equal(listeners.size, 0);
  assert.equal(new Set(removed).size, 2);
});

test("context loss stops frames, releases shared resources once and selects portrait", () => {
  let canvas, scene, frames = 0, disposed = 0, failed = false;
  const effects = [];
  class Renderer {
    shadowMap = {};
    domElement = canvas = Object.assign(new EventTarget(), { style: {} });
    setPixelRatio() {}
    setSize() {}
    render(value) { scene = value; }
    dispose() { disposed++; }
    forceContextLoss() {}
  }
  const { default: Avatar } = load(component("avatar/Avatar3DCanvas"), {
    react: { useEffect: fn => effects.push(fn), useRef: current => ({ current }),
      useState: initial => [initial === false ? failed : initial, value => { failed = value; }] },
    three: { ...THREE, WebGLRenderer: Renderer },
    "./Portrait": { Portrait: "portrait" },
    "@/lib/avatars": { getAvatarById: () => ({ id: "demo", palette: { glow: "#fff" } }) },
    "@/lib/glb-cache": {},
  }, { document: new EventTarget(), window: { innerWidth: 400 },
    ResizeObserver: class { observe() {} disconnect() {} },
    requestAnimationFrame: () => ++frames, cancelAnimationFrame: () => frames-- });
  const props = { boost: 0 };
  Avatar(props).props.children[0].props.ref.current = { appendChild() {} };
  function mount() {
    const cleanups = effects.map(run => run()).filter(fn => typeof fn === "function");
    return () => { for (const fn of cleanups) fn(); };
  }
  const cleanup = mount();
  assert.ok(scene, "renderer mounted");
  const geometry = new THREE.BoxGeometry();
  const material = new THREE.MeshStandardMaterial({ map: new THREE.Texture() });
  scene.add(new THREE.Mesh(geometry, material), new THREE.Mesh(geometry, material));
  for (const resource of [geometry, material, material.map]) resource.addEventListener("dispose", () => disposed++);
  assert.equal(frames, 1);
  canvas.dispatchEvent(new Event("webglcontextlost"));
  assert.equal(frames, 0);
  cleanup();
  assert.equal(disposed, 4);
  assert.equal(Avatar(props).props.children.type, "portrait");
  failed = false;
  effects.length = 0;
  Avatar({ ...props, lowPowerMode: true }).props.children[0].props.ref.current = { appendChild() {} };
  const stop = mount();
  assert.equal(frames, 0);
  stop();
  canvas.dispatchEvent(new Event("webglcontextlost"));
  assert.equal(failed, false);
});

test("localized recovery retries the same children and keeps a way back", () => {
  const { ViewBoundary } = load(component("ViewBoundary"));
  for (const lang of ["en", "ar"]) {
    let closed = false;
    const boundary = new ViewBoundary({ lang, children: "content", onBack: () => { closed = true; } });
    boundary.setState = patch => Object.assign(boundary.state, patch);
    assert.equal(boundary.render(), "content");
    boundary.state = ViewBoundary.getDerivedStateFromError(new Error("private"));
    const fallback = boundary.render();
    const html = require("react-dom/server").renderToStaticMarkup(fallback);
    assert.ok(html.includes(lang === "ar" ? "إعادة المحاولة" : "Try again"));
    assert.ok(!html.includes("private"));
    const buttons = React.Children.toArray(fallback.props.children).filter(el => el.type === "button");
    buttons[0].props.onClick();
    assert.equal(boundary.render(), "content");
    buttons[1].props.onClick();
    assert.ok(closed);
  }
});
