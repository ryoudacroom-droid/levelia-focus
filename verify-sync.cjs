/* eslint-disable @typescript-eslint/no-require-imports */
"use strict";

const assert = require("node:assert/strict");
const { execSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const rootDir = __dirname;
const outDir = path.join(rootDir, ".verify-build");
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
      include: ["../src/lib/sync-merge.ts"],
    },
    null,
    2
  )
);
const tscCmd =
  process.platform === "win32"
    ? `npx.cmd tsc -p .verify-build/tsconfig.json`
    : `npx tsc -p .verify-build/tsconfig.json`;

execSync(tscCmd, { cwd: rootDir, stdio: "inherit" });

const {
  appendFocusSession,
  mergeGameStates,
  mergeStudyHubStates,
  stableStringify,
  stampGameChange,
  stampHubChange,
} = require(path.join(outDir, "lib", "sync-merge.js"));
const {
  completePomodoroSession,
  createInitialGameState,
  formatDateKey,
  getEffectiveNow,
} = require(path.join(outDir, "lib", "rpg-engine.js"));

function createInitialHub(now) {
  return {
    version: 1,
    folders: [
      { id: "folder-mcq-part-1", section: "mcq", name: "Part 1", createdAt: now },
      { id: "folder-study-part-1", section: "study", name: "Part 1", createdAt: now },
    ],
    files: [],
  };
}

function clone(v) {
  return JSON.parse(JSON.stringify(v));
}

function syncDevice(device, cloud, now) {
  const mergedGame = mergeGameStates(device.game, cloud.game, now);
  const mergedHub = mergeStudyHubStates(device.hub, cloud.hub, now);
  const mergedSig = stableStringify({ g: mergedGame, h: mergedHub });
  const cloudSig = stableStringify({ g: cloud.game, h: cloud.hub });

  device.game = clone(mergedGame);
  device.hub = clone(mergedHub);

  let pushed = false;
  if (mergedSig !== cloudSig) {
    cloud.game = clone(mergedGame);
    cloud.hub = clone(mergedHub);
    cloud.updatedAt = new Date(now).toISOString();
    pushed = true;
  }
  return { pushed, mergedGame, mergedHub };
}

function complete25MinPomodoro(game, now, sessionId) {
  const res = completePomodoroSession(game, 25, now, null);
  const withSession = appendFocusSession(res.state, {
    id: sessionId,
    date: formatDateKey(getEffectiveNow(game, now)),
    minutes: 25,
    completedAt: now,
  });
  return stampGameChange(game, withSession, now);
}

const t0 = Date.UTC(2026, 11, 20, 9, 0, 0);
const todayKey = formatDateKey(t0);

// Scenario 1: Exact bug — Device A finishes 25m Pomodoro & syncs; stale Device B adds a task & syncs
{
  const baseGame = createInitialGameState(t0);
  const baseHub = createInitialHub(t0);
  const cloud = { game: clone(baseGame), hub: clone(baseHub), updatedAt: new Date(t0).toISOString() };
  const deviceA = { game: clone(baseGame), hub: clone(baseHub) };
  const deviceB = { game: clone(baseGame), hub: clone(baseHub) };

  // Device A completes a 25-minute Pomodoro and syncs
  const t1 = t0 + 25 * 60 * 1000;
  deviceA.game = complete25MinPomodoro(deviceA.game, t1, "sess-a-1");
  const expAfterA = deviceA.game.general.allTimeExp;
  const syncA1 = syncDevice(deviceA, cloud, t1);
  assert.equal(syncA1.pushed, true);
  assert.equal(cloud.game.dailyHistory[todayKey].focusedMinutes, 25);
  assert.equal(cloud.game.dailyHistory[todayKey].pomodoroSessions, 1);

  // Scenario 2: Demonstrate the previous bug (blind upsert of stale Device B loses the 25m session)
  const t2 = t1 + 60 * 1000;
  const staleBWithTask = stampGameChange(
    deviceB.game,
    {
      ...deviceB.game,
      tasksByDate: {
        ...deviceB.game.tasksByDate,
        [todayKey]: [
          { id: "task-b-1", title: "Review notes", completed: false, createdAt: t2 },
        ],
      },
    },
    t2
  );
  const oldBrokenCloud = clone(staleBWithTask);
  assert.equal(oldBrokenCloud.dailyHistory[todayKey]?.focusedMinutes ?? 0, 0);
  console.log(
    "Scenario 2 (demonstrates the previous bug): blind stale push wiped focusedMinutes from 25 -> 0 and lost EXP"
  );

  // Now run the NEW safe Pull -> Merge -> Push on Device B
  deviceB.game = staleBWithTask;
  const syncB = syncDevice(deviceB, cloud, t2);
  assert.equal(syncB.pushed, true);

  for (const [label, g] of [["Device B", deviceB.game], ["Cloud", cloud.game]]) {
    assert.ok(g.dailyHistory[todayKey].focusedMinutes >= 25, `${label} lost focusedMinutes`);
    assert.ok(g.dailyHistory[todayKey].pomodoroSessions >= 1, `${label} lost pomodoroSessions`);
    assert.ok(g.general.allTimeExp >= expAfterA, `${label} lost EXP`);
    assert.ok(
      (g.tasksByDate[todayKey] || []).some((t) => t.id === "task-b-1"),
      `${label} missing Device B's task`
    );
  }

  // Device A re-syncs later and gets Device B's task while keeping its 25 minutes + EXP
  const t3 = t2 + 60 * 1000;
  const syncA2 = syncDevice(deviceA, cloud, t3);
  assert.equal(syncA2.pushed, false);
  assert.ok(deviceA.game.dailyHistory[todayKey].focusedMinutes >= 25);
  assert.ok(deviceA.game.general.allTimeExp >= expAfterA);
  assert.ok((deviceA.game.tasksByDate[todayKey] || []).some((t) => t.id === "task-b-1"));
  console.log(
    `Scenario 1 passed: both devices & cloud have ${cloud.game.dailyHistory[todayKey].focusedMinutes}m, ${cloud.game.dailyHistory[todayKey].pomodoroSessions} session, ${cloud.game.general.allTimeExp} EXP, and task-b-1`
  );
}

// Scenario 3: Concurrent offline 25m sessions on A and B from the same base
{
  const baseGame = createInitialGameState(t0);
  const baseHub = createInitialHub(t0);
  // Ensure both start with an initialized focusSessions array
  baseGame.focusSessions = [];
  const cloud = { game: clone(baseGame), hub: clone(baseHub), updatedAt: new Date(t0).toISOString() };
  const deviceA = { game: clone(baseGame), hub: clone(baseHub) };
  const deviceB = { game: clone(baseGame), hub: clone(baseHub) };

  const t1 = t0 + 25 * 60 * 1000;
  const t2 = t1 + 5000;
  deviceA.game = complete25MinPomodoro(deviceA.game, t1, "sess-concurrent-a");
  deviceB.game = complete25MinPomodoro(deviceB.game, t2, "sess-concurrent-b");
  const expectedMinExp = deviceA.game.general.allTimeExp + Math.floor(25 / 10);

  syncDevice(deviceA, cloud, t1);
  syncDevice(deviceB, cloud, t2);

  assert.equal(cloud.game.dailyHistory[todayKey].focusedMinutes, 50);
  assert.equal(cloud.game.dailyHistory[todayKey].pomodoroSessions, 2);
  assert.equal(cloud.game.focusSessions.length, 2);
  assert.ok(
    cloud.game.general.allTimeExp >= expectedMinExp,
    `Expected EXP >= ${expectedMinExp}, got ${cloud.game.general.allTimeExp}`
  );
  console.log(
    `Scenario 3 passed: concurrent offline sessions merged to 50m, 2 sessions, ${cloud.game.general.allTimeExp} EXP`
  );
}

// Scenario 4: Deleted task & opened (consumed) crate never resurrect from stale Device B
{
  const baseGame = createInitialGameState(t0);
  const baseHub = createInitialHub(t0);
  const t1 = t0 + 1000;
  const withTaskAndCrate = stampGameChange(
    baseGame,
    {
      ...baseGame,
      tasksByDate: {
        [todayKey]: [{ id: "task-del", title: "Temp", completed: false, createdAt: t1 }],
      },
      unopenedCrates: [
        { id: "crate-open-1", type: "star1", sourceLevel: 1, earnedAt: t1 },
      ],
    },
    t1
  );
  const cloud = { game: clone(withTaskAndCrate), hub: clone(baseHub), updatedAt: new Date(t1).toISOString() };
  const deviceA = { game: clone(withTaskAndCrate), hub: clone(baseHub) };
  const deviceB = { game: clone(withTaskAndCrate), hub: clone(baseHub) };

  const t2 = t1 + 5000;
  deviceA.game = stampGameChange(
    deviceA.game,
    {
      ...deviceA.game,
      tasksByDate: { [todayKey]: [] },
      unopenedCrates: [],
    },
    t2
  );
  syncDevice(deviceA, cloud, t2);

  // Stale Device B still has task-del & crate-open-1 and tries to sync
  const t3 = t2 + 5000;
  const resB = syncDevice(deviceB, cloud, t3);
  assert.equal(resB.pushed, false);
  assert.equal((cloud.game.tasksByDate[todayKey] || []).length, 0);
  assert.equal(cloud.game.unopenedCrates.length, 0);
  assert.equal((deviceB.game.tasksByDate[todayKey] || []).length, 0);
  assert.equal(deviceB.game.unopenedCrates.length, 0);
  console.log("Scenario 4 passed: deleted task & consumed crate did not resurrect");
}

// Scenario 5: Idempotency — merge(m, m) === m and re-sync pushes nothing
{
  const baseGame = createInitialGameState(t0);
  const baseHub = createInitialHub(t0);
  const t1 = t0 + 25 * 60 * 1000;
  const g1 = complete25MinPomodoro(baseGame, t1, "sess-idem-1");
  const m = mergeGameStates(g1, baseGame, t1);
  const m2 = mergeGameStates(m, m, t1);
  assert.equal(stableStringify(m2), stableStringify(m));

  const cloud = { game: clone(m), hub: clone(baseHub), updatedAt: new Date(t1).toISOString() };
  const device = { game: clone(m), hub: clone(baseHub) };
  const res = syncDevice(device, cloud, t1 + 1000);
  assert.equal(res.pushed, false);
  console.log("Scenario 5 passed: merge is idempotent and re-sync pushes nothing");
}

// Scenario 6: Study Hub merge — MCQ attempt on A + new file on B both kept; deleted file stays deleted
{
  const t1 = t0 + 1000;
  const baseHub = createInitialHub(t1);
  const mcqFile = {
    id: "mcq-1",
    type: "mcq",
    folderId: "folder-mcq-part-1",
    title: "Cardiology",
    questions: [
      { id: "q1", stem: "Q1?", options: ["A", "B"], correctIndex: 0, explanation: "exp" },
      { id: "q2", stem: "Q2?", options: ["A", "B"], correctIndex: 1, explanation: "exp" },
    ],
    attempts: {},
    targetDate: todayKey,
    createdAt: t1,
  };
  const delFile = {
    id: "study-del",
    type: "study",
    folderId: "folder-study-part-1",
    title: "Old Notes",
    pages: [],
    completedPageIds: [],
    targetDate: null,
    createdAt: t1,
  };
  const seeded = stampHubChange(
    baseHub,
    { ...baseHub, files: [mcqFile, delFile] },
    t1
  );
  const cloud = { game: createInitialGameState(t0), hub: clone(seeded), updatedAt: new Date(t1).toISOString() };
  const deviceA = { game: createInitialGameState(t0), hub: clone(seeded) };
  const deviceB = { game: createInitialGameState(t0), hub: clone(seeded) };

  const t2 = t1 + 2000;
  deviceA.hub = stampHubChange(
    deviceA.hub,
    {
      ...deviceA.hub,
      files: deviceA.hub.files
        .filter((f) => f.id !== "study-del")
        .map((f) => (f.id === "mcq-1" ? { ...f, attempts: { q1: 0 } } : f)),
    },
    t2
  );
  syncDevice(deviceA, cloud, t2);

  const t3 = t2 + 2000;
  const newFileB = {
    id: "mcq-b",
    type: "mcq",
    folderId: "folder-mcq-part-1",
    title: "Neurology",
    questions: [{ id: "n1", stem: "N1?", options: ["A", "B"], correctIndex: 1, explanation: "exp" }],
    attempts: { n1: 1 },
    targetDate: todayKey,
    createdAt: t3,
  };
  deviceB.hub = stampHubChange(
    deviceB.hub,
    { ...deviceB.hub, files: [...deviceB.hub.files, newFileB] },
    t3
  );
  syncDevice(deviceB, cloud, t3);

  const ids = cloud.hub.files.map((f) => f.id);
  assert.ok(ids.includes("mcq-1"));
  assert.ok(ids.includes("mcq-b"));
  assert.ok(!ids.includes("study-del"), "Deleted file resurrected");
  assert.deepEqual(cloud.hub.files.find((f) => f.id === "mcq-1").attempts, { q1: 0 });
  assert.deepEqual(cloud.hub.files.find((f) => f.id === "mcq-b").attempts, { n1: 1 });
  console.log("Scenario 6 passed: Study Hub MCQ attempts + new file kept, deleted file stayed deleted");
}

console.log("ALL SYNC SIMULATIONS PASSED");
} finally {
  fs.rmSync(outDir, { recursive: true, force: true });
}
