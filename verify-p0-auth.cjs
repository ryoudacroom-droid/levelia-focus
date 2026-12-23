/* eslint-disable @typescript-eslint/no-require-imports */
"use strict";

const assert = require("node:assert/strict");
const { execSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const rootDir = __dirname;
const outDir = path.join(rootDir, ".verify-p0-build");
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

try {
  const tsconfigPath = path.join(outDir, "tsconfig.json");
  fs.writeFileSync(
    tsconfigPath,
    JSON.stringify(
      {
        compilerOptions: {
          target: "es2022",
          module: "commonjs",
          moduleResolution: "node",
          outDir: ".",
          rootDir: "../src",
          baseUrl: "..",
          paths: { "@/*": ["src/*"] },
          esModuleInterop: true,
          resolveJsonModule: true,
          skipLibCheck: true,
          strict: true,
          noEmit: false,
        },
        include: ["../src/lib/storage.ts"],
      },
      null,
      2
    )
  );
  execSync("npx.cmd tsc -p .verify-p0-build/tsconfig.json", {
    cwd: rootDir,
    stdio: "inherit",
  });

  const {
    STORAGE_KEY,
    STUDY_HUB_STORAGE_KEY,
    STORAGE_SCHEMA_VERSION_KEY,
    STORAGE_SCHEMA_VERSION,
    ACTIVE_STORAGE_OWNER_KEY,
    ACTIVE_TIMER_SESSION_KEY,
    PERSISTED_TIMER_SESSION_KEY,
    getGameStorageKey,
    getStudyHubStorageKey,
    getActiveStorageOwner,
    ensureStorageSchemaVersion,
    clearAllAccountStorage,
    resolveSignInHydrationPlan,
    localStorageAdapter,
    studyHubStorageAdapter,
    createInitialStudyHubState,
  } = require(path.join(outDir, "lib", "storage.js"));
  const { createInitialGameState } = require(path.join(outDir, "lib", "rpg-engine.js"));

  function makeStorage() {
    const m = new Map();
    return {
      getItem: (k) => (m.has(k) ? m.get(k) : null),
      setItem: (k, v) => m.set(k, String(v)),
      removeItem: (k) => m.delete(k),
      key: (i) => Array.from(m.keys())[i] ?? null,
      get length() {
        return m.size;
      },
    };
  }

  let passed = 0;
  const test = async (name, fn) => {
    await fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  };

  (async () => {
    const prevWin = global.window;
    try {
      await test("resolveSignInHydrationPlan blocks cross-uid & guest->cloud merges", () => {
        assert.equal(
          resolveSignInHydrationPlan({
            cloudExists: true,
            targetUid: "uid-a",
            localOwnerUid: "uid-a",
          }),
          "merge_same_uid"
        );
        assert.equal(
          resolveSignInHydrationPlan({
            cloudExists: true,
            targetUid: "uid-b",
            localOwnerUid: "uid-a",
          }),
          "hydrate_cloud_only"
        );
        assert.equal(
          resolveSignInHydrationPlan({
            cloudExists: true,
            targetUid: "uid-a",
            localOwnerUid: "guest",
          }),
          "hydrate_cloud_only"
        );
        assert.equal(
          resolveSignInHydrationPlan({
            cloudExists: false,
            targetUid: "uid-new",
            localOwnerUid: "uid-owner",
          }),
          "init_new_clean"
        );
        assert.equal(
          resolveSignInHydrationPlan({
            cloudExists: true,
            targetUid: "uid-a",
            localOwnerUid: "uid-a",
            serverResetDetected: true,
          }),
          "reset_from_cloud"
        );
      });

      await test("ensureStorageSchemaVersion wipes legacy account keys & preserves language/onboarding", () => {
        const localStorage = makeStorage();
        const sessionStorage = makeStorage();
        global.window = { localStorage, sessionStorage };

        localStorage.setItem(STORAGE_KEY, '{"owner":"HamzaYasser"}');
        localStorage.setItem(STUDY_HUB_STORAGE_KEY, '{"files":[1]}');
        localStorage.setItem(PERSISTED_TIMER_SESSION_KEY, '{"deepFocusEnabled":true}');
        localStorage.setItem("levelia_deep_focus_config_v1", '{"enabled":true}');
        localStorage.setItem("levelia_focus_language_v1", "ar");
        localStorage.setItem("levelia_focus_onboarding_seen", "true");
        sessionStorage.setItem(ACTIVE_TIMER_SESSION_KEY, "stale");

        const migrated = ensureStorageSchemaVersion();
        assert.equal(migrated, true);
        assert.equal(localStorage.getItem(STORAGE_SCHEMA_VERSION_KEY), STORAGE_SCHEMA_VERSION);
        assert.equal(localStorage.getItem(STORAGE_KEY), null);
        assert.equal(localStorage.getItem(STUDY_HUB_STORAGE_KEY), null);
        assert.equal(localStorage.getItem(PERSISTED_TIMER_SESSION_KEY), null);
        assert.equal(localStorage.getItem("levelia_deep_focus_config_v1"), null);
        assert.equal(sessionStorage.getItem(ACTIVE_TIMER_SESSION_KEY), null);
        assert.equal(getActiveStorageOwner(), "guest");
        // Non-account preserved:
        assert.equal(localStorage.getItem("levelia_focus_language_v1"), "ar");
        assert.equal(localStorage.getItem("levelia_focus_onboarding_seen"), "true");

        // Second call is a no-op
        const g = createInitialGameState(1000);
        g.profile.username = "Guest";
        localStorageAdapter.save(g, "guest");
        assert.equal(ensureStorageSchemaVersion(), false);
        assert.ok(localStorage.getItem(getGameStorageKey("guest")));
      });

      await test("clearAllAccountStorage wipes Owner namespaced keys + Deep Focus, preserves non-account caches", async () => {
        const localStorage = makeStorage();
        const sessionStorage = makeStorage();
        global.window = { localStorage, sessionStorage };

        ensureStorageSchemaVersion();
        const ownerGame = createInitialGameState(1000);
        ownerGame.profile.username = "HamzaYasser";
        ownerGame.focusPoints = 11038;
        ownerGame.general.level = 58;
        ownerGame.general.boost = 2;
        localStorageAdapter.save(ownerGame, "uid-owner");
        studyHubStorageAdapter.save(createInitialStudyHubState(1000), "uid-owner");
        localStorage.setItem(PERSISTED_TIMER_SESSION_KEY, '{"sessionId":"df1","deepFocusEnabled":true}');
        localStorage.setItem("levelia_focus_language_v1", "en");
        localStorage.setItem("levelia_focus_onboarding_seen", "true");
        sessionStorage.setItem(ACTIVE_TIMER_SESSION_KEY, "running");

        await clearAllAccountStorage("uid-owner");

        assert.equal(localStorage.getItem(getGameStorageKey("uid-owner")), null);
        assert.equal(localStorage.getItem(getStudyHubStorageKey("uid-owner")), null);
        assert.equal(localStorage.getItem(PERSISTED_TIMER_SESSION_KEY), null);
        assert.equal(sessionStorage.getItem(ACTIVE_TIMER_SESSION_KEY), null);
        assert.equal(localStorage.getItem(ACTIVE_STORAGE_OWNER_KEY), "guest");
        assert.equal(localStorageAdapter.load("uid-owner"), null);
        assert.equal(localStorageAdapter.load("guest"), null);
        // Preserved:
        assert.equal(localStorage.getItem("levelia_focus_language_v1"), "en");
        assert.equal(localStorage.getItem("levelia_focus_onboarding_seen"), "true");
        assert.equal(localStorage.getItem(STORAGE_SCHEMA_VERSION_KEY), STORAGE_SCHEMA_VERSION);
      });

      await test("UID cleanup preserves an unrelated account and guest progress", async () => {
        global.window = { localStorage: makeStorage(), sessionStorage: makeStorage() };
        ensureStorageSchemaVersion();
        for (const uid of ["guest", "other", "departing"]) {
          const game = createInitialGameState(1000);
          game.profile.username = uid;
          localStorageAdapter.save(game, uid);
          studyHubStorageAdapter.save(createInitialStudyHubState(1000), uid);
        }
        await clearAllAccountStorage("departing");
        assert.equal(localStorageAdapter.load("departing"), null);
        for (const uid of ["guest", "other"]) {
          assert.equal(localStorageAdapter.load(uid).profile.username, uid);
          assert.ok(studyHubStorageAdapter.load(uid));
        }
      });

      await test("Namespaced UID buckets isolate Owner vs New Account vs returning Owner", () => {
        const localStorage = makeStorage();
        const sessionStorage = makeStorage();
        global.window = { localStorage, sessionStorage };

        const ownerGame = createInitialGameState(1000);
        ownerGame.profile.username = "HamzaYasser";
        ownerGame.focusPoints = 11038;
        localStorageAdapter.save(ownerGame, "uid-owner");

        const freshNew = createInitialGameState(2000);
        freshNew.profile.username = "BrandNewUser";
        localStorageAdapter.save(freshNew, "uid-new");

        assert.equal(localStorageAdapter.load("uid-owner").focusPoints, 11038);
        assert.equal(localStorageAdapter.load("uid-new").focusPoints, 0);
        assert.equal(localStorageAdapter.load("uid-new").profile.username, "BrandNewUser");
        assert.equal(localStorageAdapter.load("uid-owner").profile.username, "HamzaYasser");
      });

      console.log(`\nALL ${passed} P0 AUTH/STORAGE TESTS PASSED.`);
    } finally {
      global.window = prevWin;
      fs.rmSync(outDir, { recursive: true, force: true });
    }
  })().catch((err) => {
    console.error(err);
    fs.rmSync(outDir, { recursive: true, force: true });
    process.exit(1);
  });
} catch (err) {
  fs.rmSync(outDir, { recursive: true, force: true });
  throw err;
}
