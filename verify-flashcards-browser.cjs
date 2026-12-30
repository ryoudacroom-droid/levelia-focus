/* eslint-disable @typescript-eslint/no-require-imports */
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { pathToFileURL } = require("node:url");
const { spawn } = require("node:child_process");
const { setTimeout: delay } = require("node:timers/promises");
const ts = require("typescript");

// Loader for the production TypeScript modules in this isolated web build.
module.exports = source => ts.transpileModule(source, {
  fileName: "entry.tsx",
  compilerOptions: { target: ts.ScriptTarget.ES2017, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX },
}).outputText;

async function runFixture(browser, dir, page, timeout=120000, width=360) {
  const address=page.startsWith("http://127.0.0.1:")?page:pathToFileURL(page).href;
  const profile = path.join(dir, "profile-"+width);
  const child = spawn(browser, ["--headless", "--disable-background-networking", "--no-first-run",
    "--user-data-dir=" + profile, "--remote-debugging-port=0", address],
    { windowsHide: true, stdio: "ignore" });
  const exited = new Promise(resolve => child.on("exit", resolve));
  let socket;
  try {
    for (let i = 0; i < 100; i++) {
      await delay(100);
      const portFile = path.join(profile, "DevToolsActivePort");
      if (!fs.existsSync(portFile)) continue;
      const port = Number(fs.readFileSync(portFile,"utf8").split("\n")[0]);
      const tabs = await fetch("http://127.0.0.1:" + port + "/json/list").then(r => r.json());
      const tab = tabs.find(t => t.url === address);
      if (!tab) continue;
      socket = new WebSocket(tab.webSocketDebuggerUrl);
      return await new Promise((resolve,reject) => {
        let retry;
        const timer = setTimeout(() => {
          clearTimeout(retry);
          reject(Error("Browser timeout"));
        }, timeout);
        const send = (id, method, params) => socket.send(JSON.stringify({ id, method, params }));
        // The tab can advertise its URL while the initial blank document is still active.
        const probe = () => send(3, "Runtime.evaluate", {
          expression: `location.href === ${JSON.stringify(address)} && document.readyState === "complete"`,
          returnByValue: true,
        });
        socket.onopen = () => send(2, "Emulation.setDeviceMetricsOverride", {
          width, height: width > 800 ? 900 : 740, deviceScaleFactor: 1, mobile: false,
        });
        socket.onmessage = event => {
          const data = JSON.parse(event.data);
          if (data.id === 2 && !data.error) return probe();
          if (data.id === 3 && (data.result?.result?.value === false ||
              /context was destroyed|Cannot find context/i.test(data.error?.message ?? ""))) {
            retry = setTimeout(probe, 80);
            return;
          }
          if (data.id === 3 && data.result?.result?.value === true) {
            send(1, "Runtime.evaluate", {
              expression: "new Promise(resolve=>{const id=setInterval(()=>{if(window.fixture){clearInterval(id);resolve(window.fixture)}},20);setTimeout(()=>resolve(document.body.innerText),10000)})",
              awaitPromise: true, returnByValue: true,
            });
            return;
          }
          if (!data.id) return;
          clearTimeout(timer);
          if (data.id !== 1 || data.error) reject(Error(JSON.stringify(data)));
          else resolve(data.result?.result?.value ?? JSON.stringify(data));
        };
      });
    }
    throw Error("Local fixture did not open");
  } finally {
    if (socket?.readyState === 1) socket.send(JSON.stringify({ id:2,method:"Browser.close" }));
    await Promise.race([exited,delay(2000)]);
    if (child.exitCode === null) child.kill();
    await exited;
  }
}

module.exports.runFixture=runFixture;
async function verify() {
  const { webpack } = require("next/dist/compiled/webpack/webpack");
  const browser = [
    path.join(process.env.ProgramFiles, "Google/Chrome/Application/chrome.exe"),
    path.join(process.env["ProgramFiles(x86)"], "Microsoft/Edge/Application/msedge.exe"),
  ].find(file => fs.existsSync(file));
  if (!browser) throw new Error("Install Chrome or Edge to run the offline smoke test");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "levelia-fsrs-"));
  try {
    const entry = path.join(dir, "smoke.js");
    fs.writeFileSync(entry, `
      import { grade, createCard } from "cards/history";
      import { Rating, State } from "cards/engine";
      import { localId } from "cards/identity";
      import { buildQueue } from "cards/queue";
      const id = kind => localId("guest", kind, "synthetic");
      const at = new Date(2026, 5, 1, 10).getTime();
      const scope = { owner: "guest", libraryId: id("library"), packId: "pack" };
      const card = createCard({ ...scope, cardId: id("card"), noteId: id("note") }, at);
      const first = { eventId: id("event"), at, parentRevision: null, sequence: 1, deviceId: "browser" };
      const saved = JSON.stringify(grade({ ...card, packId: "pack", topics: [] }, first, Rating.Good));
      const [due] = buildQueue([JSON.parse(saved)], scope, at + 600000).entries;
      if (due.schedule.memory.dueAt !== at + 600000) throw Error("Bad first step");
      const resumed = grade(due, { ...first, at: at + 600000, parentRevision: first.eventId,
        sequence: 2, eventId: localId("guest", "event", "resume") }, Rating.Good);
      const m = resumed.schedule.memory;
      if (m.reps === 2 && m.state === State.Review && m.stability > 0)
        document.body.textContent = "PASS " + resumed.history[1].engine + " reps=2 days=" + m.scheduledDays;
      import { verifyLibrary } from "fixture";
      import { verifyStudy } from "studyFixture"; window.fixture = verifyLibrary().then(verifyStudy).then(result=>document.body.innerText+" LIBRARY_OK"+result).catch(e=>"FAILED "+e.stack);
    `);
    const stats = await new Promise((resolve, reject) => webpack({
      mode: "production", target: "web", optimization: { minimize: false }, entry, devtool: false,
      resolve: { extensions: [".ts", ".tsx", ".js", ".mjs"], alias: {
        cards: path.resolve("src/lib/flashcards"), fixture: path.resolve("verify-flashcards-library.ts"), studyFixture:path.resolve("verify-flashcards-study.ts") } },
      module: { rules: [{ test: /\.tsx?$/, loader: __filename }] },
      output: { path: dir, filename: "app.js" },
    }, (err, result) => err ? reject(err) : resolve(result)));
    if (stats.hasErrors()) throw Error(stats.toString({ all: false, errors: true }));
    const bundle = path.join(dir, "app.js");
    const swc = require("next/dist/build/swc");
    await swc.loadBindings();
    const { code } = await swc.minify(fs.readFileSync(bundle, "utf8"), {});
    fs.writeFileSync(bundle, code);
    console.log("SWC bytes", Buffer.byteLength(code), "gzip", require("node:zlib").gzipSync(code).length);
    const page = path.join(dir, "index.html");
    const css=fs.readFileSync("src/app/globals.css","utf8").replace('@import "tailwindcss";',
      fs.readFileSync(require.resolve("tailwindcss/index.css"),"utf8"));
    const compiler=await require("tailwindcss").compile(css);
    const folder="src/components/flashcards";
    const candidates=fs.readdirSync(folder).filter(f=>f.endsWith(".tsx")).flatMap(f=>
      fs.readFileSync(path.join(folder,f),"utf8").split(/[\s"'`{}]+/));
    fs.writeFileSync(path.join(dir,"style.css"),compiler.build(candidates));
    fs.writeFileSync(page, '<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="connect-src \'none\'"><link rel="stylesheet" href="style.css"><body><script src="app.js"></script>');
    const html = await runFixture(browser,dir,page);
    if (!html.includes("PASS ts-fsrs@6.0.1") || !html.includes("LIBRARY_OK") || !html.includes("STUDY_OK")) throw Error(html.slice(0,1000));
    console.log(html, stats.toString({ all: false, assets: true }));
  } finally {
    if (path.dirname(dir) === os.tmpdir() && path.basename(dir).startsWith("levelia-fsrs-")) {
      fs.rmSync(dir, { recursive: true, maxRetries: 5 });
    }
  }
}

if (require.main === module) verify().catch(error => { console.error(error); process.exitCode = 1; });
