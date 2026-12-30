const { test } = process.getBuiltinModule("node:test");
const assert = process.getBuiltinModule("node:assert/strict");

test("GLB subscribers share one read, individual cancellation and bounded eviction", async t => {
  const { default: ts } = await import("typescript");
  const source = process.getBuiltinModule("node:fs").readFileSync("src/lib/glb-cache.ts", "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  });
  const { fetchGlbBuffer } = await import("data:text/javascript," + encodeURIComponent(outputText));
  const model = new ArrayBuffer(24);
  new Uint32Array(model).set([0x46546c67, 2, model.byteLength]);
  const calls = [];
  const original = globalThis.fetch;
  globalThis.location = { origin: "http://127.0.0.1" };
  globalThis.window = {};
  t.after(() => {
    globalThis.fetch = original;
    delete globalThis.window;
    delete globalThis.location;
  });
  globalThis.fetch = async (url, { signal }) => {
    calls.push(url);
    signal.throwIfAborted();
    return new Response(url.endsWith("invalid") ? new Uint8Array(5) : model);
  };
  const first = new AbortController();
  const second = new AbortController();
  const read = url => fetchGlbBuffer(url, second.signal);
  const a = fetchGlbBuffer("/wizard", first.signal);
  const b = read("/wizard");
  first.abort();
  await assert.rejects(a, { name: "AbortError" });
  const bytes = await b;
  assert.equal(calls.length, 1);
  await read("/hunter");
  assert.equal(await read("/wizard"), bytes);
  await read("/knight");
  await read("/hunter");
  assert.equal(calls.length, 4);
  await assert.rejects(read("/invalid"), /Invalid model/);
  await assert.rejects(read("/invalid"), /Invalid model/);
  assert.equal(calls.length, 6);
});

test("pose surfaces are bounded and released when the view closes", async () => {
  const { painter } = await import("./src/components/oasis/duel.mjs");
  const surfaces = [];
  const paint = painter({}, {
    surface(width, height) {
      const canvas = { width, height, getContext: () => ({
        createImageData: (w,h) => ({ data: new Uint8ClampedArray(w*h*4) }),
        putImageData() {},
      }) };
      surfaces.push(canvas);
      return canvas;
    },
    getModel: () => ({ p: new Float32Array(9), t: new Uint32Array() }),
  });
  for (let i = 0; i < 34; i++) paint.sprite("arcane_mage", i);
  assert.equal(surfaces.filter(x => x.width > 0).length, 28);
  paint.clear();
  assert.ok(surfaces.every(x => x.width === 0));
});

test("a resumed combat timeline does not emit rewards or depend on dropped frames", async () => {
  const { battleFrame } = await import("./src/components/oasis/visual-state.mjs");
  const state = Object.freeze({ baseId: "arcane_mage", status: "running", durationMs: 7200000, elapsedMs: 601000, seed: 45 });
  const expected = battleFrame(state);
  for (const elapsedMs of [0, 59000, 60000, 211100, 576000]) battleFrame({ ...state, elapsedMs });
  assert.equal(expected.kills, 10);
  assert.deepEqual(battleFrame(state), expected);
  assert.deepEqual(battleFrame(state), expected);
});

test("automatic quality ignores isolated stalls and holds the lower tier until sustained recovery", async () => {
  const { autoQuality } = await import("./src/components/oasis/quality.mjs");
  const q = autoQuality();
  let now = 0;
  const step = ms => q.sample(now += ms);
  step(16);
  step(380);
  for (let i=0; i<32; i++) step(16);
  assert.equal(q.current.name, "high");
  for (let i=0; i<32; i++) step(85);
  assert.equal(q.current.name, "low");
  for (let i=0; i<300; i++) step(16);
  assert.equal(q.current.name, "low");
  q.reset();
  for (let i=0; i<400; i++) step(16);
  assert.equal(q.current.name, "balanced");
});
