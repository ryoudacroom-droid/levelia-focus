/* eslint-disable @typescript-eslint/no-require-imports */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const ts = require("typescript");
const fs = require("node:fs");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

const hub = {};
const mocks = {
  react: { ...React, useEffect() {}, useEffectEvent: fn => fn, useMemo: fn => fn(), useCallback: fn => fn,
    useRef: current => ({ current }),
    useState: init => [typeof init === "function" ? init() : init, () => {}] },
  "@/store/useStudyHubStore": { useStudyHub: () => hub },
  "@/store/useLanguageStore": { useLanguage: () => ({ isAr: true, lang: "ar" }) },
  "@/hooks/useOnlineStatus": { useOnlineStatus: () => true },
  "@/store/useAuthStore": { useAuth: () => ({ mode: "guest" }) },
  "@/store/useGameStore": { useGameStore: () => ({ todayKey: "2026-01-01",
    recordStudyPlanningReward: () => { rewards++; return { pointsEarned: 1 }; } }) },
};
let rewards = 0;
require.extensions[".ts"] = require.extensions[".tsx"] = (mod, file) => {
  const original = mod.require.bind(mod);
  mod.require = id => mocks[id] ?? (id.startsWith("@/") ? require("./src/" + id.slice(2)) : original(id));
  mod._compile(ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX },
  }).outputText, file);
};
require.cache[require.resolve("./src/lib/supabase.ts")] = { exports: { supabase: null } };
const validation = require("./src/lib/study-validation.ts");
const { getMcqAccuracyPct } = require("./src/lib/study-library.ts");
const { practiceFiles } = require("./src/lib/study-tour.ts");
const { McqViewer } = require("./src/components/study/McqViewer.tsx");
const { StudyMaterialViewer } = require("./src/components/study/StudyMaterialViewer.tsx");
// Expand the keyed session under the existing hook mocks, just as React
// does before its DOM and event handlers can be inspected.
function renderSession(Component, props) {
  const session = Component(props);
  assert.equal(typeof session.type, "function");
  return session.type(session.props);
}
const parse = pack => validation.parseAndValidateStudyJson(JSON.stringify(pack));
const { quiz, notes } = practiceFiles({ stepId: "feedback", answer: 0 });
const stem = "ضغط الدم < 120 & x > 0 ± ٥ <b>literal</b>";
const question = { id: "q", stem, options: ["≤", "≥"], correctIndex: 0, highYield: "قديم" };
const bank = { version: 1, type: "mcq", title: "أسئلة", questions: [question] };
const page = { id: "p", pageNumber: 1, heading: "القلب", blocks: [
  { kind: "table", headers: ["A"], rows: [[stem]] },
  { type: "visual_reference", title: "رسم", pdfPage: 2, note: "ECG" },
] };
const material = { type: "study", title: "Cardiology", pages: [page] };
function find(node, id) {
  if (Array.isArray(node)) return node.map(n => find(n, id)).find(Boolean);
  if (!node?.props) return;
  return node.props["data-tutorial-id"] === id ? node.props : find(node.props.children, id);
}

test("legacy and current packs, formatting, RTL, real tour anchors and page turn", () => {
  const prompts = require("./src/lib/study-prompts.ts");
  for (const prompt of [prompts.MCQ_ADJUST_PROMPT, prompts.STUDY_MATERIAL_ADJUST_PROMPT]) {
    const example = validation.extractPromptJsonExample(prompt);
    assert.ok(validation.parseAndValidateStudyJson(example).ok);
  }
  for (const file of [quiz, notes, bank, material]) assert.ok(parse(file).ok);
  assert.equal(parse(bank).data.questions[0].highYield, "قديم");
  const data = parse(material).data;
  assert.equal(data.pages[0].blocks[1].content, "ECG");
  let position;
  hub.updateStudyReaderPosition = (_, i) => position = i;
  const reader = renderSession(StudyMaterialViewer, { file: { ...notes, pages: [...data.pages, ...notes.pages] } });
  const html = renderToStaticMarkup(reader);
  assert.match(html, /<table/);
  assert.match(html, /dir="auto"/);
  assert.match(html, /&lt;b&gt;literal&lt;\/b&gt;/);
  for (const id of ["heading", "index", "bookmark", "progress", "turn", "mark", "readerBack", "settingsOpen"]) {
    assert.ok(find(reader, "hub-" + id), id);
  }
  const settings = renderSession(StudyMaterialViewer, { file: notes, guide: { step: "settingsClose" } });
  for (const id of ["settingsClose", "aids", "font"]) assert.ok(find(settings, "hub-" + id), id);
  global.window = { scrollTo() {} };
  find(reader, "hub-turn").onClick();
  assert.equal(position, 1);
  const mcq = McqViewer({ file: quiz });
  for (const id of ["hub-answer", "hub-stem", "hub-feedback", "hub-nextQuestion", "hub-flag", "hub-map",
    "hub-counter", "hub-training", "hub-layout", "hub-shuffle", "hub-quizBack", "hub-memory"]) assert.ok(find(mcq, id));
  const file = { ...quiz, ...bank, attempts: { q: 0 } };
  assert.equal(getMcqAccuracyPct(file), 100);
  assert.equal(getMcqAccuracyPct({ ...file, attempts: { q: 1 } }), 0);
});
test("missing fields, invalid last item, bounds, duplicate IDs and wrong optional types", () => {
  for (const bad of [{}, { ...bank, title: "" }, { ...bank, questions: [] },
    { ...material, pages: [page, { ...page, id: "2", blocks: [] }] },
    { ...bank, questions: [question, { ...question, id: " q " }] },
    ...[{ options: ["a"] }, { correctIndex: 2 }, { questionNumber: {} }]
      .map(change => ({ ...bank, questions: [{ ...question, ...change }] }))]) {
    assert.equal(parse(bad).ok, false);
  }
});
test("colliding question IDs start unanswered", () => {
  for (const id of ["constructor", "toString", "__proto__"]) {
    const file = { ...quiz, ...parse({ ...bank, questions: [{ ...question, id }] }).data, attempts: {} };
    assert.equal(find(McqViewer({ file }), "hub-feedback"), undefined);
  }
});

test("file size checks precede reads, read failures and parse errors stay private", async () => {
  let reads = 0;
  const text = async () => { reads++; throw Error("private-fixture"); };
  for (const size of [0, -1, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal((await validation.readStudyFile({ size, text })).ok, false);
  }
  assert.equal(reads, 0);
  const failed = await validation.readStudyFile({ size: 1, text });
  assert.equal(reads, 1);
  assert.equal(failed.errorCode, "read_failed");
  const file = await validation.readStudyFile(new Blob([JSON.stringify(material)]));
  assert.ok(validation.parseAndValidateStudyJson(file.text).ok);
  for (const code of ["read_failed", "save_failed", "unsupported_structure"]) {
    assert.match(validation.getFriendlyValidationError(code, true), /[ا-ي]/);
    assert.match(validation.getFriendlyValidationError(code, false), /[a-z]/);
  }
  assert.doesNotMatch(JSON.stringify(validation.parseAndValidateStudyJson("private-fixture")), /private-fixture/);
});

test("own fields only, schema depth seven, legacy metadata and inert URLs", () => {
  assert.equal(validation.validateStudyPack(Object.create(bank)).ok, false);
  assert.equal(validation.validateStudyPack({ ...bank, questions: [Object.create(question)] }).ok, false);
  const deep = { ...material, extension: [[[[[[{}]]]]]] };
  assert.equal(parse(deep).ok, false);
  const urls = ["https://example.invalid/image.png", "./slides/1", "javascript:invalid", "data:text/html,example"];
  const visualReference = { title: "رسم", pdfPage: 1, slideLabel: "III", note: "ملاحظة" };
  const q = { ...question, questionNumber: "١", mnemonic: "ABC", visualReference, options: urls };
  const input = { ...bank, questions: [{ ...q, html: "<em>extra</em>", src: urls[2],
    ["__proto__"]: { unused: true }, visualReference: { ...visualReference, href: urls[0] } }] };
  const data = parse(input).data;
  assert.deepEqual(data.questions, [q]);
  const html = renderToStaticMarkup(McqViewer({ file: { ...quiz, ...data, attempts: {} } }));
  for (const url of urls) assert.ok(html.includes(url));
  assert.doesNotMatch(html, / (src|href)=|<em>|<b>/);
  const normalized = validation.validateStudyPack(material);
  assert.notEqual(normalized.data.pages[0].blocks[0].rows[0], page.blocks[0].rows[0]);
  assert.equal(validation.normalizeStudyBody("f", "study", { pages: [page, {}] }, 1), null);
  assert.equal(validation.normalizeStudyBody("f", "mcq", input, 1).questions[0].visualReference.note, "ملاحظة");
});

test("real store stages insert-only writes and publishes only after both commits", async () => {
  const storage = require("./src/lib/storage.ts");
  const db = require("./src/lib/study-content-db.ts");
  const { StudyHubProvider } = require("./src/store/useStudyHubStore.tsx");
  const disk = new Map();
  let blocked = false;
  global.window = { localStorage: {
    getItem: key => disk.get(key) ?? null,
    setItem(key, raw) { if (blocked) throw Error("quota"); disk.set(key, raw); },
  } };
  const store = StudyHubProvider({}).props.value;
  const options = { folderId: "smart-date", addToToday: true };
  const prior = store.importPack(bank, { ...options, addToToday: false });
  const key = storage.getStudyHubStorageKey("guest");
  const before = disk.get(key);
  assert.equal(JSON.parse(before).files[0].id, prior.file.id);
  let tx, record, removed;
  window.indexedDB = { open() { throw Error("unavailable"); } };
  assert.equal(await store.importFilePack(material, options), null);
  window.indexedDB = { open() {
    const request = { result: { transaction() {
      tx = { objectStore: () => ({
        add(body) { record = body; },
        delete(id) { removed = id; queueMicrotask(() => tx.oncomplete()); },
      }) };
      return tx;
    } } };
    queueMicrotask(() => request.onsuccess());
    return request;
  } };
  assert.equal(await store.importFilePack({ ...material, pages: [page, {}] }, options), null);
  assert.equal(tx, undefined);
  const start = async () => {
    tx = record = undefined;
    const result = store.importFilePack(material, options);
    await new Promise(resolve => setImmediate(resolve));
    assert.ok(tx && record);
    assert.equal(db.getCachedStudyBodySync(record.fileId), null);
    assert.equal(disk.get(key), before);
    assert.equal(rewards, 0);
    return { result };
  };
  const interrupted = await start();
  tx.onabort();
  assert.equal(await interrupted.result, null);
  assert.equal(db.getCachedStudyBodySync(record.fileId), null);
  const full = await start();
  blocked = true;
  tx.oncomplete();
  assert.equal(await full.result, null);
  assert.equal(removed, record.fileId);
  assert.equal(db.getCachedStudyBodySync(removed), null);
  assert.deepEqual(storage.studyHubStorageAdapter.load("guest"), JSON.parse(before));
  blocked = false;
  const retry = await start();
  tx.oncomplete();
  const result = await retry.result;
  assert.equal(result.file.id, record.fileId);
  assert.equal(rewards, 1);
  assert.deepEqual(db.getCachedStudyBodySync(result.file.id).pages, parse(material).data.pages);
  const saved = JSON.parse(disk.get(key));
  assert.deepEqual(saved.files.map(f => f.id), [result.file.id, prior.file.id]);
  assert.deepEqual(saved.todayPlanByDate["2026-01-01"], [result.file.id]);
  assert.ok(saved.files[0].bodyStoredInIdb);
});

test("invalid inline bodies stay out of both viewers", () => {
  const reader = renderSession(StudyMaterialViewer, { file: { ...notes, pages: [page, {}] } });
  assert.equal(find(reader, "hub-heading"), undefined);
  const mcq = McqViewer({ file: { ...quiz, questions: [question, {}] } });
  assert.equal(find(mcq, "hub-stem"), undefined);
});

test("batch retry with identical filenames only saves the failed entry again", async () => {
  const state = [];
  let cursor = 0;
  mocks.react.useState = initial => {
    const index = cursor++;
    if (!(index in state)) state[index] = typeof initial === "function" ? initial() : initial;
    return [state[index], next => { state[index] = next; }];
  };
  mocks["react-dom"] = { createPortal: tree => tree };
  mocks["@/store/useGameStore"] = { useGameStore: () => ({}) };
  global.document = { body: {} };
  const calls = [];
  hub.hubState = { folders: [], files: [] };
  hub.importFilePack = async pack => {
    calls.push(pack.type);
    return calls.length === 2 ? null : { file: pack, planningPointsEarned: 0 };
  };
  const { ImportPromptModal } = require("./src/components/study/ImportPromptModal.tsx");
  let closed = false;
  function render() {
    cursor = 0;
    return renderSession(ImportPromptModal, { open: true, initialStep: "import", onClose: () => { closed = true; } });
  }
  function control(node, match) {
    if (Array.isArray(node)) return node.map(n => control(n, match)).find(Boolean);
    if (!node?.props) return;
    return match(node.props) ? node.props : control(node.props.children, match);
  }
  const guide = renderSession(ImportPromptModal, { open: true, guide: { step: "promptText" } });
  for (const id of ["mode", "preview", "copyPrompt", "promptText", "json", "dismiss"]) {
    assert.ok(find(guide, "hub-" + id), id);
  }
  state.length = 0;
  const files = [bank, material].map(data => new File([JSON.stringify(data)], "same.json"));
  control(render(), p => p.type === "file").onChange({ target: { files } });
  await new Promise(resolve => setImmediate(resolve));
  const save = () => control(render(), p => p.disabled === false && p.onClick).onClick();
  await save();
  assert.equal(closed, false);
  await save();
  assert.deepEqual(calls, ["mcq", "study", "study"]);
  assert.ok(closed);
});
