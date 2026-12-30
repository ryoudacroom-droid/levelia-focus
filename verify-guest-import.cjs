const assert = process.getBuiltinModule("node:assert/strict");
const fs = process.getBuiltinModule("node:fs"),
  vm = process.getBuiltinModule("node:vm");
const map = new Map(),
  storage = {
    getItem: (key) => map.get(key) ?? null,
    setItem: (k, v) => map.set(k, v),
    removeItem: (k) => map.delete(k),
  };
const game = {
  profile: { username: "demo", createdAt: 123 },
  journey: { goal: 3, events: ["study.v1"] },
  focusPoints: 51,
  tasksByDate: { today: [{ id: "a" }] },
};
const hub = {
  files: [{ id: "book", type: "study", bodyStoredInIdb: true, pages: [] }],
};
let cloud,
  failed = true,
  unverified = true,
  calls = 0;
const mocks = {
  "./storage": {
    localStorageAdapter: { load: () => structuredClone(game) },
    studyHubStorageAdapter: { load: () => structuredClone(hub) },
    fetchCloudSave: async () => (unverified ? { error: "offline" } : cloud),
  },
  "./study-content-db": {
    getStudyBody: async () => ({ pages: [{ id: "content" }] }),
  },
  "./supabase": {
    supabase: {
      rpc: async (_, input) => {
        calls++;
        if (failed) return { error: "offline" };
        cloud ??= { gameState: input.game, studyHubState: input.hub };
        return { data: true };
      },
    },
  },
  "./sync-merge": { stableStringify: JSON.stringify },
};
const api = {};
(async () => {
const { default: ts } = await import("typescript");
const code = ts.transpileModule(
  fs.readFileSync("src/lib/guest-import.ts", "utf8"),
  {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  },
).outputText;
vm.runInNewContext(code, {
  crypto,
  localStorage: storage,
  require: (name) => mocks[name],
  exports: api,
});
  const ticket = await api.snapshotGuest(),
    key = "levelia_import_" + ticket;
  assert.equal(await api.snapshotGuest(), ticket);
  api.bindSnapshot(ticket, "new");
  const user = { id: "new", user_metadata: { guest_import: ticket } };
  await api.importGuest({ ...user, id: "other" });
  assert.equal(calls, 0);
  await assert.rejects(api.importGuest(user));
  assert(map.has(key));
  failed = false;
  await assert.rejects(api.importGuest(user));
  assert(map.has(key));
  unverified = false;
  await api.importGuest(user);
  assert(!map.has(key));
  assert.equal(cloud.gameState.focusPoints, 51);
  assert.equal(cloud.studyHubState.files[0].pages[0].id, "content");
  assert.equal(cloud.gameState.tasksByDate.today[0].id, "a");
  assert.equal(await api.snapshotGuest(), undefined);
  console.log(
    "PASS identity binding, durable snapshot, upload failure, failed verification, retry without summing balances",
  );
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
