/* eslint-disable @typescript-eslint/no-require-imports */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const ts = require("typescript");
const fs = require("node:fs");
require.extensions[".ts"] = (mod, file) => {
  const code = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  mod._compile(code, file);
};
const provider = {};
require.cache[require.resolve("./src/lib/supabase.ts")] = { exports: { supabase: provider } };
const s = require("./src/lib/storage.ts");
const {
  equipBoostAuraState,
  getEffectiveBoostAuraTier,
  getEquippedAuraSelection,
} = require("./src/lib/avatars.ts");
const { createInitialGameState } = require("./src/lib/rpg-engine.ts");
const { mergeGameStates } = require("./src/lib/sync-merge.ts");
const email = require("./src/lib/email-verification.ts");
const now = 1798100000000;
const game = () => createInitialGameState(now);
const hub = () => s.createInitialStudyHubState(now);
const disk = new Map();
let blocked, unavailable;
const storage = {
  getItem(k) {
    if (unavailable) throw Error("unavailable");
    return disk.get(k) ?? null;
  },
  setItem(k, v) {
    if (blocked === k) throw new DOMException("full", "QuotaExceededError");
    disk.set(k, v);
  },
  removeItem: k => disk.delete(k),
};
global.window = { localStorage: storage, sessionStorage: storage };
const adapter = s.localStorageAdapter;
test("ordinary v1 roundtrip and per-user tour completion", () => {
  const a = game();
  a.journey = { dashboardTutorialCompleted: true, studyHubTutorialCompleted: true };
  adapter.save(a, "a");
  adapter.save(game(), "b");
  const merged = mergeGameStates(adapter.load("a"), game(), now);
  assert.ok(merged.journey.dashboardTutorialCompleted && merged.journey.studyHubTutorialCompleted);
  assert.ok(!adapter.load("b").journey?.dashboardTutorialCompleted);
});
test("guest migration can resume after second write fails", () => {
  const raw = JSON.stringify(hub());
  disk.set(s.GUEST_MODE_KEY, "1");
  disk.set(s.STORAGE_KEY, JSON.stringify(game()));
  disk.set(s.STUDY_HUB_STORAGE_KEY, raw);
  blocked = s.getStudyHubStorageKey("guest");
  try {
    s.ensureStorageSchemaVersion();
    assert.equal(disk.get(s.STUDY_HUB_STORAGE_KEY), raw);
    assert.equal(disk.has(s.STORAGE_SCHEMA_VERSION_KEY), false);
  } finally { blocked = null; }
  assert.ok(s.ensureStorageSchemaVersion());
  assert.equal(disk.get(s.getStudyHubStorageKey("guest")), raw);
});
test("quota, unavailable reads, logout and same UID recovery", async () => {
  const key = s.getGameStorageKey("q");
  adapter.save(game(), "q");
  const edited = { ...game(), focusPoints: 25 };
  blocked = key;
  try {
    adapter.save(edited, "q");
    assert.equal(JSON.parse(disk.get(key)).focusPoints, 0);
    unavailable = true;
    assert.equal(adapter.load("q")?.focusPoints, 25);
    assert.equal(adapter.load("b").focusPoints, 0);
  } finally { blocked = null; unavailable = false; }
  await s.clearAllAccountStorage("q", true);
  assert.equal(adapter.load("q").focusPoints, 25);
  s.retryPendingStorage("q");
  assert.equal(s.hasPendingStorage("q"), false);
  assert.equal(JSON.parse(disk.get(key)).focusPoints, 25);
  await s.clearAllAccountStorage("q");
  assert.equal(adapter.load("q"), null);
});
test("invalid or future disk and cloud data cannot become fresh defaults", async () => {
  for (const bad of ["{", "", JSON.stringify({ ...game(), general: {} }),
    JSON.stringify({ ...game(), version: 2 })]) {
    const key = s.getGameStorageKey("bad");
    disk.set(key, bad);
    adapter.save(game(), "bad");
    assert.equal(disk.get(key), bad);
  }
  const key = s.getStudyHubStorageKey("bad");
  disk.set(key, '{"version":1,"files":[null],"folders":[]}');
  s.studyHubStorageAdapter.save(hub(), "bad");
  assert.ok(disk.get(key).includes("null"));
  provider.from = table => ({
    select() { return this; }, eq() { return this; },
    maybeSingle: async () => ({ data: table === "profiles" ? {} :
      { game_state: { ...game(), version: 2 }, study_hub_state: hub(), updated_at: "clock" } }),
  });
  assert.ok((await s.fetchCloudSave("bad")).error);
});
test("other tab edits survive stale effects and late acknowledgement", () => {
  const key = s.getGameStorageKey("tab");
  adapter.save(game(), "tab");
  const newer = { ...game(), focusPoints: 55 };
  disk.set(key, JSON.stringify(newer));
  adapter.save(game(), "tab");
  assert.equal(JSON.parse(disk.get(key)).focusPoints, 55);
  assert.equal(s.takeStorageUpdate("tab")?.game?.focusPoints, 55);
  assert.equal(s.snapshotIsCurrent(game(), hub(), newer, hub()), false);
  assert.equal(s.snapshotIsCurrent(newer, hub(), newer, hub()), true);
});
test("late verification after account change never updates another UID", async () => {
  const original = { id: "first" };
  let current = original, updates = 0;
  const client = { auth: {
    refreshSession: async () => ({ data: { user: original } }),
    getUser: async () => {
      current = { id: "second" };
      return { data: { user: original } };
    },
  }};
  const result = await email.reconcileEmailVerification({
    client, getCurrentUser: () => current, onUserUpdated: () => updates++,
    isRewardClaimedLocally: () => true, isRewardIneligibleLocally: () => false,
  });
  assert.equal(updates, 0);
  assert.ok(result.skipped);
});

test("study cache never publishes a failed IndexedDB write", async () => {
  const db = require("./src/lib/study-content-db.ts");
  assert.equal(await db.putStudyBody("missing", { pages: [] }), false);
  assert.equal(db.getCachedStudyBodySync("missing"), null);
});

test("foreign storage owner cannot redirect a delayed write", () => {
  s.setActiveStorageOwner("a");
  disk.set(s.ACTIVE_STORAGE_OWNER_KEY, "b");
  adapter.save({ ...game(), focusPoints: 19 });
  assert.equal(adapter.load("a").focusPoints, 19);
  assert.equal(adapter.load("b").focusPoints, 0);
});

test("resume and focus share refresh, duplicates stay quiet and failures unlock", async () => {
  let user = { id: "resume", email: "test@example.invalid" };
  let calls = 0, notices = 0, time = 100;
  const refresh = email.createVerificationSyncController(async options => {
    calls++;
    if (calls === 3) throw Error("provider offline");
    return email.reconcileEmailVerification({
      client: { auth: {
        refreshSession: async () => ({ data: { user } }),
        getUser: async () => ({ data: { user: { ...user, email_confirmed_at: "2026-12-24" } } }),
      } },
      getCurrentUser: () => user, onUserUpdated: next => { user = next; },
      isRewardClaimedLocally: () => true, isRewardIneligibleLocally: () => false,
      onRewardClaimedOrUpdated: () => notices++,
    }, options);
  }, 3000, () => time);
  await Promise.all([refresh({ reason: "app_resume" }), refresh({ reason: "focus" })]);
  assert.equal(calls, 1);
  assert.ok((await refresh({ reason: "visibility" })).skipped);
  time += 3001;
  await refresh({ reason: "auth_event" });
  assert.equal(notices, 1);
  await assert.rejects(refresh({ force: true }));
  assert.ok((await refresh({ force: true })).ok);
});

test("future schema blocks writes and bootstrap cleanup", () => {
  disk.set(s.STORAGE_SCHEMA_VERSION_KEY, "3");
  try {
    assert.equal(s.ensureStorageSchemaVersion(), false);
    assert.equal(adapter.save(game(), "future"), false);
    assert.equal(disk.has(s.getGameStorageKey("future")), false);
  } finally { disk.set(s.STORAGE_SCHEMA_VERSION_KEY, "2"); }
});

test("concurrent insert never replaces the new remote row", async () => {
  const calls = [];
  provider.from = table => ({
    select() { return this; }, eq() { return this; },
    insert() { calls.push("insert"); return this; },
    upsert() { calls.push("upsert"); return this; },
    maybeSingle: async () => table === "profiles" ? { data: { reset_nonce: 0 } } :
      { error: { code: "23505", message: "already exists" } },
  });
  const res = await s.saveCloudSnapshot("new", "demo", game(), hub(), 0, null);
  assert.deepEqual(calls, ["insert"]);
  assert.ok(res.conflict);
});

test("real bridge reconnects, merges a tab event and discards stale acknowledgements", async () => {
  const noop = () => {};
  const uid = "bridge";
  const effects = [], events = {}, writes = [];
  const nav = { onLine: false };
  const target = {
    addEventListener: (name, fn) => { events[name] = fn; },
    removeEventListener: name => { delete events[name]; },
  };
  const tick = () => new Promise(resolve => setImmediate(resolve));
  const local = { ...game(), focusPoints: 10 };
  let synced = 0, reset;
  const auth = {
    mode: "authenticated", user: { id: uid }, manualSyncNonce: 0, cloudReloadNonce: 0,
    registerVerificationSyncBridge: noop, registerBeforeSignOutFlush: () => noop,
    registerOnSignOutReset: fn => { reset = fn; return noop; },
    markSyncedNow: () => synced++, setSyncState: noop, setAccountBadges: noop,
  };
  s.setActiveStorageOwner(uid);
  adapter.save(local, uid);
  let current = local;
  const modules = {
    react: { useRef: current => ({ current }), useEffect: fn => effects.push(fn), useCallback: fn => fn },
    "@/store/useAuthStore": { useAuth: () => auth },
    "@/store/useGameStore": { useGameStore: () => ({
      state: local, isHydrated: true, pushToast: noop,
      applyMergedState: next => {
        if (next.focusPoints > current.focusPoints) current = next;
        return current;
      },
    }) },
    "@/store/useStudyHubStore": { useStudyHub: () => ({
      hubState: hub(), isHubHydrated: true, applyMergedHub: value => value,
    }) },
    "@/store/useLanguageStore": { useLanguage: () => ({ isAr: false }) },
    "@/store/useInboxStore": { useInbox: () => ({}) },
    "@/lib/guest-import": { importGuest: noop },
    "@/lib/email-verification": { needsVerificationSync: () => false },
    "@/lib/study-content-sync": { syncStudyBodiesWithCloud: async () => ({}) },
    "@/lib/sync-merge": require("./src/lib/sync-merge.ts"),
    "@/lib/storage": {
      ...s,
      fetchCloudSave: async () => ({
        exists: true, gameState: game(), studyHubState: hub(), updatedAt: "clock",
      }),
      saveCloudSnapshot: (id, name, state) =>
        new Promise(resolve => writes.push({ id, state, resolve })),
    },
  };
  const api = {};
  require("node:vm").runInNewContext(ts.transpileModule(
    fs.readFileSync("src/components/CloudSyncBridge.tsx", "utf8"),
    { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } },
  ).outputText, {
    exports: api, require: name => modules[name], window: target, document: target,
    navigator: nav, setTimeout: noop, clearTimeout: noop,
  });
  api.CloudSyncBridge();
  const cleanups = effects.map(fn => fn());
  await tick();
  assert.equal(writes.length, 0);
  nav.onLine = true;
  events.online();
  await tick();
  assert.equal(writes[0].id, uid);
  assert.equal(writes[0].state.focusPoints, 10);
  const key = s.getGameStorageKey(uid);
  disk.set(key, JSON.stringify({ ...local, focusPoints: 30 }));
  events.storage({ key });
  writes[0].resolve({ ok: true });
  await tick();
  assert.equal(synced, 0);
  assert.equal(writes[1].state.focusPoints, 30);
  writes[1].resolve({ ok: true });
  await tick();
  assert.equal(synced, 1);
  events.online();
  await tick();
  reset();
  writes[2].resolve({ ok: true });
  await tick();
  assert.equal(synced, 1);
  cleanups.forEach(fn => fn?.());
});

test("readable fallback survives corruption until a valid external version appears", () => {
  const key = s.getStudyHubStorageKey("restore");
  const original = { ...hub(), folders: [{ id: "old" }] };
  s.studyHubStorageAdapter.save(original, "restore");
  disk.set(key, "{");
  assert.deepEqual(s.studyHubStorageAdapter.load("restore"), original);
  assert.equal(s.studyHubStorageAdapter.save(hub(), "restore"), false);
  assert.equal(disk.get(key), "{");
  disk.set(key, JSON.stringify({ ...hub(), folders: [{ id: "new" }] }));
  s.retryPendingStorage("restore");
  assert.equal(s.hasPendingStorage("restore"), true);
  assert.equal(s.takeStorageUpdate("restore").hub.folders[0].id, "new");
});

test("AuthProvider handles mocked resume, provider events, UID change and logout", async () => {
  const noop = () => {};
  const effects = [], timers = [], events = {};
  const target = {
    addEventListener: (name, fn) => { events[name] = fn; },
    removeEventListener: name => { delete events[name]; },
    visibilityState: "visible", location: { replace: noop },
  };
  let current = { id: "one", email: "one@example.invalid" };
  let onAuth, resume, notices = 0, refreshes = 0, stateIndex = 0;
  const client = {
    auth: {
      getSession: async () => ({ data: { session: { user: current } } }),
      onAuthStateChange: fn => {
        onAuth = fn;
        return { data: { subscription: { unsubscribe: noop } } };
      },
      refreshSession: async () => {
        refreshes++;
        return { data: { user: current } };
      },
      getUser: async () => ({ data: { user: { ...current, email_confirmed_at: "2026-12-24" } } }),
      signOut: async () => onAuth("SIGNED_OUT", null),
    },
  };
  const modules = {
    react: {
      createContext: () => ({}), useMemo: fn => fn(), useEffect: fn => effects.push(fn),
      useState: initial => {
        const i = stateIndex++;
        const value = typeof initial === "function" ? initial() : initial;
        return [i === 0 ? current : i === 1 ? "authenticated" : value, noop];
      },
      useRef: value => ({ current: value }), useCallback: fn => fn,
    },
    "react/jsx-runtime": { jsx: (_, props) => props.value },
    "@/lib/storage": s, "@/lib/email-verification": email,
    "@/lib/i18n": { readStoredLanguage: () => "en", journeyCopy: { en: {} } },
    "@/lib/supabase": {
      supabase: client, isSupabaseConfigured: true, extractUsernameFromUser: noop,
      getPendingPasswordRecoveryUid: noop, consumeInitialAuthCallbackUrl: noop,
      clearPendingPasswordRecoveryUid: noop,
    },
    "@capacitor/core": { Capacitor: { isNativePlatform: () => true } },
    "@capacitor/app": { App: { addListener: async (_, fn) => {
      resume = fn;
      return { remove: async () => {} };
    } } },
  };
  const api = {};
  require("node:vm").runInNewContext(ts.transpileModule(
    fs.readFileSync("src/store/useAuthStore.tsx", "utf8"),
    { compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS,
    } },
  ).outputText, {
    exports: api, require: name => modules[name] ?? {}, window: target, document: target,
    navigator: { onLine: true }, setTimeout: fn => timers.push(fn),
  });
  const auth = api.AuthProvider({});
  const cleanups = effects.map(fn => fn());
  const tick = () => new Promise(resolve => setImmediate(resolve));
  auth.registerVerificationSyncBridge({
    isCloudReady: () => true, isRewardClaimedLocally: () => true,
    onRewardClaimedOrUpdated: noop, pushToast: () => notices++,
  });
  await tick();
  resume({ isActive: false });
  assert.equal(refreshes, 0);
  resume({ isActive: true });
  events.focus();
  events.visibilitychange();
  await tick();
  assert.equal(refreshes, 1);
  assert.equal(notices, 1);
  onAuth("TOKEN_REFRESHED", { user: current });
  timers.splice(0).forEach(fn => fn());
  await tick();
  assert.equal(refreshes, 1);
  await auth.syncEmailVerificationStatus({ force: true });
  assert.equal(notices, 1);
  current = { id: "two", email: "two@example.invalid" };
  onAuth("SIGNED_IN", { user: current });
  timers.splice(0).forEach(fn => fn());
  await tick();
  assert.equal(notices, 2);
  adapter.save(game(), "two");
  auth.registerBeforeSignOutFlush(async () => ({ ok: false }));
  await auth.signOut();
  assert.ok(adapter.load("two"));
  assert.equal(s.getActiveStorageOwner(), "guest");
  cleanups.forEach(fn => fn?.());
});

test("equipped Boost Aura persists per UID, preserves Off (0), handles legacy saves and quota recovery", () => {
  // Legacy save without equippedAuraTier loads cleanly and defaults to Auto (highest unlocked)
  const legacy = { ...game(), general: { ...game().general, boost: 4 } };
  delete legacy.avatar.equippedAuraTier;
  delete legacy.avatar.auraUpdatedAt;
  assert.equal(adapter.save(legacy, "aura_u1"), true);
  const loadedLegacy = adapter.load("aura_u1");
  assert.equal(getEquippedAuraSelection(loadedLegacy), null);
  assert.equal(getEffectiveBoostAuraTier(loadedLegacy), 4);

  // Reject locked tier 5 while at boost 4
  const rejected = equipBoostAuraState(loadedLegacy, 5, now + 100);
  assert.equal(rejected.ok, false);
  assert.equal(rejected.reason, "LOCKED");

  // Equip unlocked lower tier 2 for aura_u1 — isolated from aura_u2
  const equipped2 = equipBoostAuraState(loadedLegacy, 2, now + 200);
  assert.equal(equipped2.ok, true);
  assert.equal(adapter.save(equipped2.state, "aura_u1"), true);
  assert.equal(adapter.save(game(), "aura_u2"), true);
  assert.equal(adapter.load("aura_u1").avatar.equippedAuraTier, 2);
  assert.equal(getEffectiveBoostAuraTier(adapter.load("aura_u1")), 2);
  assert.equal(getEquippedAuraSelection(adapter.load("aura_u2")), null);

  // Explicit 0 (Off) survives failed write (quota) -> pending cache -> retry flush -> reload
  const off = equipBoostAuraState(equipped2.state, 0, now + 300);
  assert.equal(off.ok, true);
  const key = s.getGameStorageKey("aura_u1");
  blocked = key;
  try {
    assert.equal(adapter.save(off.state, "aura_u1"), false);
    assert.equal(adapter.load("aura_u1").avatar.equippedAuraTier, 0);
    assert.equal(getEffectiveBoostAuraTier(adapter.load("aura_u1")), 0);
  } finally {
    blocked = null;
  }
  s.retryPendingStorage("aura_u1");
  assert.equal(s.hasPendingStorage("aura_u1"), false);
  assert.equal(JSON.parse(disk.get(key)).avatar.equippedAuraTier, 0);
  assert.equal(getEffectiveBoostAuraTier(adapter.load("aura_u1")), 0);
});
