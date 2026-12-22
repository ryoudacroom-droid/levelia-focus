/* eslint-disable @typescript-eslint/no-require-imports */
"use strict";

const assert = require("node:assert/strict");
const { execSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const rootDir = __dirname;
const outDir = path.join(rootDir, ".verify-timer-build");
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
        include: ["../src/lib/timer-persistence.ts"],
      },
      null,
      2
    )
  );
  execSync("npx.cmd tsc -p .verify-timer-build/tsconfig.json", {
    cwd: rootDir,
    stdio: "inherit",
  });

  const { ACTIVE_TIMER_SESSION_KEY, PERSISTED_TIMER_SESSION_KEY } = require(
    path.join(outDir, "lib", "storage.js")
  );
  const {
    DEEP_FOCUS_GRACE_MS,
    isPersistableTimerSession,
    isDeepFocusPersistedSession,
    createRunningSession,
    computeSessionRemainingMs,
    pausePersistedSession,
    resumePersistedSession,
    resolveDeepFocusReturn,
    loadPersistedTimerSession,
    savePersistedTimerSession,
    clearPersistedTimerSession,
    hasSessionCompleted,
    markSessionCompleted,
  } = require(path.join(outDir, "lib", "timer-persistence.js"));

  function makeStorage() {
    const map = new Map();
    return {
      getItem: (k) => (map.has(k) ? map.get(k) : null),
      setItem: (k, v) => map.set(k, String(v)),
      removeItem: (k) => map.delete(k),
      clear: () => map.clear(),
      key: (i) => Array.from(map.keys())[i] ?? null,
      get length() {
        return map.size;
      },
    };
  }

  const localStorage = makeStorage();
  const sessionStorage = makeStorage();
  global.window = { localStorage, sessionStorage };

  let passed = 0;
  function test(name, fn) {
    localStorage.clear();
    sessionStorage.clear();
    fn();
    passed += 1;
    console.log(`PASS ${name}`);
  }

  // 1. Normal Focus persists across reload and resumes accurately even when away >= 30s
  test("Normal Focus persists across reload and never cancels when away >= 30s", () => {
    const t0 = 1_700_000_000_000;
    const durationMs = 25 * 60_000;
    const session = createRunningSession({
      mode: "focus",
      durationMs,
      now: t0,
      deepFocusEnabled: false,
      linkedTaskId: "task-123",
    });

    assert.equal(isPersistableTimerSession(session), true);
    assert.equal(isDeepFocusPersistedSession(session), false);

    savePersistedTimerSession(session);
    const raw = localStorage.getItem(PERSISTED_TIMER_SESSION_KEY);
    assert.ok(raw, "Normal Focus must be written to localStorage");

    // Simulate reload 120 seconds later (far past the 30s Deep Focus grace window)
    const reloaded = loadPersistedTimerSession();
    assert.ok(reloaded, "Normal Focus must survive loadPersistedTimerSession on mount");
    assert.equal(reloaded.sessionId, session.sessionId);
    assert.equal(reloaded.mode, "focus");
    assert.equal(reloaded.status, "running");
    assert.equal(reloaded.deepFocusEnabled, false);
    assert.equal(reloaded.deepFocusLeftAtMs, null);
    assert.equal(reloaded.linkedTaskId, "task-123");

    const tAfter120s = t0 + 120_000;
    assert.equal(computeSessionRemainingMs(reloaded, tAfter120s), durationMs - 120_000);
    assert.equal(resolveDeepFocusReturn(tAfter120s, reloaded), "resume");
  });

  // 2. Normal Focus expired while closed computes remainingMs === 0 and guards duplicate completion
  test("Normal Focus expired while closed completes once via idempotency guard", () => {
    const t0 = 1_700_000_000_000;
    const durationMs = 5 * 60_000;
    const session = createRunningSession({
      mode: "focus",
      durationMs,
      now: t0,
      deepFocusEnabled: false,
    });
    savePersistedTimerSession(session);

    const reloaded = loadPersistedTimerSession();
    assert.ok(reloaded);

    const tAfterExpiry = t0 + durationMs + 60_000;
    assert.equal(computeSessionRemainingMs(reloaded, tAfterExpiry), 0);
    assert.equal(resolveDeepFocusReturn(tAfterExpiry, reloaded), "resume");

    assert.equal(hasSessionCompleted(reloaded.sessionId), false);
    markSessionCompleted(reloaded.sessionId);
    assert.equal(hasSessionCompleted(reloaded.sessionId), true);
    clearPersistedTimerSession();
    assert.equal(loadPersistedTimerSession(), null);
  });

  // 3. Normal Focus paused state persists frozen remaining time and resumes accurately
  test("Normal Focus paused persists frozen remaining time across reload", () => {
    const t0 = 1_700_000_000_000;
    const durationMs = 25 * 60_000;
    const running = createRunningSession({
      mode: "focus",
      durationMs,
      now: t0,
      deepFocusEnabled: false,
    });
    const tPause = t0 + 60_000;
    const paused = pausePersistedSession(running, tPause);
    savePersistedTimerSession(paused);

    const reloaded = loadPersistedTimerSession();
    assert.ok(reloaded);
    assert.equal(reloaded.status, "paused");
    assert.equal(reloaded.deepFocusEnabled, false);
    assert.equal(reloaded.pausedAtMs, tPause);

    // 10 minutes later while still paused: frozen remaining time must not drift
    const tCheck = tPause + 10 * 60_000;
    assert.equal(computeSessionRemainingMs(reloaded, tCheck), durationMs - 60_000);

    const resumed = resumePersistedSession(reloaded, tCheck);
    assert.equal(resumed.status, "running");
    assert.equal(resumed.expectedEndAtMs, tCheck + (durationMs - 60_000));
    assert.equal(computeSessionRemainingMs(resumed, tCheck), durationMs - 60_000);
  });

  // 4. Normal Focus strips any accidental deepFocusLeftAtMs on save/load
  test("Normal Focus strips deepFocusLeftAtMs so it can never trigger leave cancel", () => {
    const t0 = 1_700_000_000_000;
    localStorage.setItem(
      PERSISTED_TIMER_SESSION_KEY,
      JSON.stringify({
        sessionId: "nf_legacy_left",
        mode: "focus",
        status: "running",
        durationMs: 25 * 60_000,
        startedAtMs: t0,
        expectedEndAtMs: t0 + 25 * 60_000,
        pausedAtMs: null,
        totalPausedMs: 0,
        deepFocusEnabled: false,
        deepFocusLeftAtMs: t0 + 1000,
        deepFocusHeartbeatAtMs: t0,
      })
    );
    const reloaded = loadPersistedTimerSession();
    assert.ok(reloaded);
    assert.equal(reloaded.deepFocusEnabled, false);
    assert.equal(reloaded.deepFocusLeftAtMs, null);
    assert.equal(resolveDeepFocusReturn(t0 + 60_000, reloaded), "resume");
  });

  // 5. Deep Focus retains 30s leave-to-cancel rule (resume < 30s, complete < 30s if expired, cancel >= 30s)
  test("Deep Focus resumes < 30s, completes < 30s if expired, and cancels >= 30s", () => {
    const t0 = 1_700_000_000_000;
    const durationMs = 25 * 60_000;
    const session = createRunningSession({
      mode: "focus",
      durationMs,
      now: t0,
      deepFocusEnabled: true,
    });
    assert.equal(isPersistableTimerSession(session), true);
    assert.equal(isDeepFocusPersistedSession(session), true);
    savePersistedTimerSession(session);

    const leftSession = { ...session, deepFocusLeftAtMs: t0 + 10_000 };
    savePersistedTimerSession(leftSession);
    const reloaded = loadPersistedTimerSession();
    assert.ok(reloaded);
    assert.equal(reloaded.deepFocusEnabled, true);
    assert.equal(reloaded.deepFocusLeftAtMs, t0 + 10_000);

    // Away 29,999ms -> resume
    assert.equal(
      resolveDeepFocusReturn(t0 + 10_000 + (DEEP_FOCUS_GRACE_MS - 1), reloaded),
      "resume"
    );
    // Away exactly 30,000ms -> cancel
    assert.equal(
      resolveDeepFocusReturn(t0 + 10_000 + DEEP_FOCUS_GRACE_MS, reloaded),
      "cancel"
    );
    // Away 45,000ms even if expired -> still cancel
    const almostDone = { ...reloaded, expectedEndAtMs: t0 + 20_000 };
    assert.equal(
      resolveDeepFocusReturn(t0 + 10_000 + 45_000, almostDone),
      "cancel"
    );
    // Away 15,000ms when expired -> complete
    assert.equal(
      resolveDeepFocusReturn(t0 + 10_000 + 15_000, almostDone),
      "complete"
    );
  });

  // 6. Deep Focus paused is never cancelled; resuming clears leave stamp & refreshes heartbeat
  test("Deep Focus paused is never cancelled and resume refreshes heartbeat", () => {
    const t0 = 1_700_000_000_000;
    const running = createRunningSession({
      mode: "focus",
      durationMs: 25 * 60_000,
      now: t0,
      deepFocusEnabled: true,
    });
    const paused = pausePersistedSession(running, t0 + 5_000);
    savePersistedTimerSession(paused);

    const reloaded = loadPersistedTimerSession();
    assert.ok(reloaded);
    assert.equal(reloaded.status, "paused");
    assert.equal(resolveDeepFocusReturn(t0 + 500_000, reloaded), "resume");

    const tResume = t0 + 500_000;
    const resumed = resumePersistedSession(reloaded, tResume);
    assert.equal(resumed.status, "running");
    assert.equal(resumed.deepFocusLeftAtMs, null);
    assert.equal(resumed.deepFocusHeartbeatAtMs, tResume);
  });

  // 7. Rest stays strictly in-memory and clears any prior persisted session
  test("Rest is never persisted and clears stale/completed/corrupt records", () => {
    const t0 = 1_700_000_000_000;
    const focus = createRunningSession({
      mode: "focus",
      durationMs: 25 * 60_000,
      now: t0,
      deepFocusEnabled: false,
    });
    savePersistedTimerSession(focus);
    assert.ok(localStorage.getItem(PERSISTED_TIMER_SESSION_KEY));

    const rest = createRunningSession({
      mode: "rest",
      durationMs: 5 * 60_000,
      now: t0 + 1000,
      deepFocusEnabled: false,
    });
    assert.equal(isPersistableTimerSession(rest), false);
    savePersistedTimerSession(rest);
    assert.equal(localStorage.getItem(PERSISTED_TIMER_SESSION_KEY), null);

    // Legacy Rest in localStorage must be wiped on load
    localStorage.setItem(PERSISTED_TIMER_SESSION_KEY, JSON.stringify(rest));
    sessionStorage.setItem(ACTIVE_TIMER_SESSION_KEY, '{"legacy":true}');
    assert.equal(loadPersistedTimerSession(), null);
    assert.equal(localStorage.getItem(PERSISTED_TIMER_SESSION_KEY), null);
    assert.equal(sessionStorage.getItem(ACTIVE_TIMER_SESSION_KEY), null);

    // Completed Focus record must be wiped on load
    localStorage.setItem(
      PERSISTED_TIMER_SESSION_KEY,
      JSON.stringify({ ...focus, status: "completed" })
    );
    assert.equal(loadPersistedTimerSession(), null);
    assert.equal(localStorage.getItem(PERSISTED_TIMER_SESSION_KEY), null);

    // Corrupt JSON must be wiped on load
    localStorage.setItem(PERSISTED_TIMER_SESSION_KEY, "{not-valid-json");
    assert.equal(loadPersistedTimerSession(), null);
    assert.equal(localStorage.getItem(PERSISTED_TIMER_SESSION_KEY), null);
  });

  console.log(`\nALL ${passed} TIMER PERSISTENCE CHECKS PASSED.`);
} finally {
  fs.rmSync(outDir, { recursive: true, force: true });
}
