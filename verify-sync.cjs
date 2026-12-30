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
  didRemoteContributeChanges,
  mergeGameStates,
  mergeStudyHubStates,
  stableStringify,
  stampGameChange,
  stampHubChange,
} = require(path.join(outDir, "lib", "sync-merge.js"));
const {
  carryOverYesterdayTasksState,
  checkAndLockDailyTasksStreak,
  completePomodoroSession,
  createInitialGameState,
  formatDateKey,
  getCurrentMonth,
  getCurrentSeason,
  getCurrentWeek,
  getEffectiveNow,
  getEligibleCarryOverTasks,
  getSeasonCountdown,
  getTodoStarStatus,
  getUtcMonthCountdown,
  getUtcWeekCountdown,
  getYesterdayDateKey,
  syncSeasonAndStreaks,
  syncTodoStarsForToday,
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

function completePomodoroWithWindow(game, minutes, startedAt, endedAt, sessionId) {
  const res = completePomodoroSession(game, minutes, endedAt, null);
  const withSession = appendFocusSession(res.state, {
    id: sessionId,
    date: formatDateKey(getEffectiveNow(game, endedAt)),
    minutes,
    completedAt: endedAt,
    startedAt,
    endedAt,
  });
  return stampGameChange(game, withSession, endedAt);
}

function complete25MinPomodoro(game, now, sessionId) {
  return completePomodoroWithWindow(
    game,
    25,
    now - 25 * 60 * 1000,
    now,
    sessionId
  );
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

// Scenario 3: Non-overlapping offline 25m sessions on A (10:00-10:25) and B (11:00-11:25) from the same base
{
  const baseGame = createInitialGameState(t0);
  const baseHub = createInitialHub(t0);
  // Ensure both start with an initialized focusSessions array
  baseGame.focusSessions = [];
  const cloud = { game: clone(baseGame), hub: clone(baseHub), updatedAt: new Date(t0).toISOString() };
  const deviceA = { game: clone(baseGame), hub: clone(baseHub) };
  const deviceB = { game: clone(baseGame), hub: clone(baseHub) };

  const aStart = Date.UTC(2026, 11, 20, 10, 0, 0);
  const aEnd = Date.UTC(2026, 11, 20, 10, 25, 0);
  const bStart = Date.UTC(2026, 11, 20, 11, 0, 0);
  const bEnd = Date.UTC(2026, 11, 20, 11, 25, 0);
  deviceA.game = completePomodoroWithWindow(deviceA.game, 25, aStart, aEnd, "sess-offline-a");
  deviceB.game = completePomodoroWithWindow(deviceB.game, 25, bStart, bEnd, "sess-offline-b");
  const expectedMinExp = deviceA.game.general.allTimeExp + Math.floor(25 / 10);

  syncDevice(deviceA, cloud, aEnd);
  syncDevice(deviceB, cloud, bEnd);

  assert.equal(cloud.game.dailyHistory[todayKey].focusedMinutes, 50);
  assert.equal(cloud.game.dailyHistory[todayKey].pomodoroSessions, 2);
  assert.equal(cloud.game.focusSessions.length, 2);
  assert.ok(
    cloud.game.general.allTimeExp >= expectedMinExp,
    `Expected EXP >= ${expectedMinExp}, got ${cloud.game.general.allTimeExp}`
  );
  console.log(
    `Scenario 3 passed: non-overlapping offline sessions merged to 50m, 2 sessions, ${cloud.game.general.allTimeExp} EXP`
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

// Scenario 7: Simultaneous Overlap Anti-Farming (commutativity, idempotency, asymmetric duration, 60s tolerance)
{
  // 7a: Equal 25m overlap — Device A 10:00-10:25 vs Device B 10:05-10:30
  {
    const baseGame = createInitialGameState(t0);
    baseGame.focusSessions = [];
    const deviceA = { game: clone(baseGame) };
    const deviceB = { game: clone(baseGame) };

    const aStart = Date.UTC(2026, 11, 20, 10, 0, 0);
    const aEnd = Date.UTC(2026, 11, 20, 10, 25, 0);
    const bStart = Date.UTC(2026, 11, 20, 10, 5, 0);
    const bEnd = Date.UTC(2026, 11, 20, 10, 30, 0);
    const tNow = bEnd + 5000;

    deviceA.game = completePomodoroWithWindow(deviceA.game, 25, aStart, aEnd, "sess-overlap-a");
    deviceB.game = completePomodoroWithWindow(deviceB.game, 25, bStart, bEnd, "sess-overlap-b");
    const expA = deviceA.game.general.allTimeExp;

    const mAB = mergeGameStates(deviceA.game, deviceB.game, tNow);
    const mBA = mergeGameStates(deviceB.game, deviceA.game, tNow);
    assert.equal(stableStringify(mAB), stableStringify(mBA), "7a merge must be commutative");
    assert.equal(mAB.focusSessions.length, 1, "7a must keep exactly 1 session");
    assert.equal(mAB.focusSessions[0].id, "sess-overlap-a", "7a earlier startedAt must win tie");
    assert.equal(mAB.dailyHistory[todayKey].focusedMinutes, 25, "7a must not double-count minutes");
    assert.equal(mAB.dailyHistory[todayKey].pomodoroSessions, 1, "7a must not double-count sessions");
    assert.equal(mAB.general.allTimeExp, expA, "7a must not double-count EXP");

    assert.equal(
      stableStringify(mergeGameStates(mAB, deviceA.game, tNow)),
      stableStringify(mAB),
      "7a merge(mAB, A) must be idempotent"
    );
    assert.equal(
      stableStringify(mergeGameStates(mAB, deviceB.game, tNow)),
      stableStringify(mAB),
      "7a merge(mAB, B) must be idempotent"
    );
    console.log(
      `Scenario 7a passed: equal 25m overlap deduped to sess-overlap-a (25m, 1 session, ${mAB.general.allTimeExp} EXP, commutative & idempotent)`
    );
  }

  // 7b: Asymmetric overlap — Device A 10:00-10:50 (50m) vs Device B 10:05-10:30 (25m)
  {
    const baseGame = createInitialGameState(t0);
    baseGame.focusSessions = [];
    const deviceA = { game: clone(baseGame) };
    const deviceB = { game: clone(baseGame) };

    const aStart = Date.UTC(2026, 11, 20, 10, 0, 0);
    const aEnd = Date.UTC(2026, 11, 20, 10, 50, 0);
    const bStart = Date.UTC(2026, 11, 20, 10, 5, 0);
    const bEnd = Date.UTC(2026, 11, 20, 10, 30, 0);
    const tNow = aEnd + 5000;

    deviceA.game = completePomodoroWithWindow(deviceA.game, 50, aStart, aEnd, "sess-long-50");
    deviceB.game = completePomodoroWithWindow(deviceB.game, 25, bStart, bEnd, "sess-short-25");
    const expA50 = deviceA.game.general.allTimeExp;

    const mAB = mergeGameStates(deviceA.game, deviceB.game, tNow);
    const mBA = mergeGameStates(deviceB.game, deviceA.game, tNow);
    assert.equal(stableStringify(mAB), stableStringify(mBA), "7b merge must be commutative");
    assert.equal(mAB.focusSessions.length, 1, "7b must keep exactly 1 session");
    assert.equal(mAB.focusSessions[0].id, "sess-long-50", "7b longer 50m session must win");
    assert.equal(mAB.dailyHistory[todayKey].focusedMinutes, 50, "7b focusedMinutes must be 50");
    assert.equal(mAB.dailyHistory[todayKey].pomodoroSessions, 1, "7b pomodoroSessions must be 1");
    assert.equal(mAB.general.allTimeExp, expA50, "7b must not double-count EXP");
    console.log(
      `Scenario 7b passed: asymmetric 50m vs 25m overlap kept 50m winner (50m, 1 session, ${mAB.general.allTimeExp} EXP)`
    );
  }

  // 7c: 60s tolerance for back-to-back sessions — 30s overlap must NOT collide
  {
    const baseGame = createInitialGameState(t0);
    baseGame.focusSessions = [];
    const deviceA = { game: clone(baseGame) };
    const deviceB = { game: clone(baseGame) };

    const aStart = Date.UTC(2026, 11, 20, 10, 0, 0);
    const aEnd = Date.UTC(2026, 11, 20, 10, 25, 0);
    const bStart = Date.UTC(2026, 11, 20, 10, 24, 30);
    const bEnd = Date.UTC(2026, 11, 20, 10, 49, 30);
    const tNow = bEnd + 5000;

    deviceA.game = completePomodoroWithWindow(deviceA.game, 25, aStart, aEnd, "sess-b2b-a");
    deviceB.game = completePomodoroWithWindow(deviceB.game, 25, bStart, bEnd, "sess-b2b-b");

    const merged = mergeGameStates(deviceA.game, deviceB.game, tNow);
    assert.equal(merged.focusSessions.length, 2, "7c 30s overlap must preserve both sessions");
    assert.equal(merged.dailyHistory[todayKey].focusedMinutes, 50, "7c focusedMinutes must be 50");
    assert.equal(merged.dailyHistory[todayKey].pomodoroSessions, 2, "7c pomodoroSessions must be 2");
    console.log("Scenario 7c passed: 30s back-to-back skew preserved both sessions (50m, 2 sessions)");
  }
}

// Scenario 8: Unified ISO Weekly Season & Calendar Month General Schedule
{
  const curSeason = getCurrentSeason(t0);
  const curWeek = getCurrentWeek(t0);
  const curMonth = getCurrentMonth(t0);
  const weekCd = getUtcWeekCountdown(t0);
  const monthCd = getUtcMonthCountdown(t0);
  const fresh = createInitialGameState(t0);
  const legacyCd = getSeasonCountdown(fresh.season.startTimestamp, t0);

  // Unified Season = ISO Week Monday 00:00:00.000 UTC -> next Monday 00:00:00.000 UTC
  assert.equal(curSeason.seasonId, "2026-W51", "Expected ISO week 2026-W51");
  assert.equal(curSeason.startsAt, Date.UTC(2026, 11, 14, 0, 0, 0, 0), "Season must start Monday Dec 14 UTC");
  assert.equal(curSeason.endsAt, Date.UTC(2026, 11, 21, 0, 0, 0, 0), "Season must end Monday Dec 21 UTC");
  assert.equal(curSeason.seasonId, curWeek.seasonId, "getCurrentSeason must match getCurrentWeek");
  assert.equal(legacyCd.remainingMs, curSeason.remainingMs, "getSeasonCountdown must match getCurrentSeason");
  assert.equal(weekCd.remainingMs, curSeason.remainingMs, "getUtcWeekCountdown must match getCurrentSeason");
  assert.equal(fresh.season.startTimestamp, curSeason.startsAt, "New state must anchor to ISO week Monday UTC");
  assert.equal(fresh.seasonPeriodId, "2026-W51", "New state seasonPeriodId must be ISO week");

  // Monthly General stays calendar month UTC
  assert.equal(curMonth.periodKey, "2026-12", "Monthly General must stay 2026-12");
  assert.equal(curMonth.startsAt, Date.UTC(2026, 11, 1, 0, 0, 0, 0), "Month must start Dec 1 UTC");
  assert.equal(curMonth.endsAt, Date.UTC(2027, 0, 1, 0, 0, 0, 0), "Month must end Jan 1 UTC");
  assert.equal(monthCd.remainingMs, curMonth.remainingMs, "getUtcMonthCountdown must match getCurrentMonth");
  assert.equal(fresh.monthlyPeriodId, "2026-12", "New state monthlyPeriodId must remain YYYY-MM");

  // Safe migration from current calendar month ("2026-12") -> active ISO week ("2026-W51") preserves progress
  const monthlyState = {
    ...fresh,
    season: { ...fresh.season, totalExp: 40, level: 5, startTimestamp: Date.UTC(2026, 11, 1, 0, 0, 0) },
    seasonPeriodId: "2026-12",
    seasonLeaderboardExp: 40,
  };
  const migrated = syncSeasonAndStreaks(monthlyState, t0);
  assert.equal(migrated.seasonReset, false, "2026-12 -> 2026-W51 migration must not wipe progress");
  assert.equal(migrated.state.seasonPeriodId, "2026-W51");
  assert.equal(migrated.state.season.totalExp, 40);
  assert.equal(migrated.state.season.level, 5);
  assert.equal(migrated.state.seasonLeaderboardExp, 40);
  assert.equal(migrated.state.season.startTimestamp, curSeason.startsAt);

  // Prior ISO week ("2026-W50") rolls over cleanly
  const prevWeekState = {
    ...fresh,
    season: { ...fresh.season, totalExp: 80, level: 9, startTimestamp: Date.UTC(2026, 11, 7, 0, 0, 0) },
    seasonPeriodId: "2026-W50",
    seasonLeaderboardExp: 80,
  };
  const rolled = syncSeasonAndStreaks(prevWeekState, t0);
  assert.equal(rolled.seasonReset, true, "Prior week 2026-W50 must roll over");
  assert.equal(rolled.state.seasonPeriodId, "2026-W51");
  assert.equal(rolled.state.season.totalExp, 0);
  assert.equal(rolled.state.seasonLeaderboardExp, 0);
  assert.equal(rolled.state.season.startTimestamp, curSeason.startsAt);

  console.log(
    `Scenario 8 passed: unified ISO weekly season ${curSeason.seasonId} (${curSeason.formatted}), monthly general ${curMonth.periodKey} (${curMonth.formatted}), migration & rollover verified`
  );
}

// Scenario 9: Daily Tasks full reversible lifecycle + anti-farming high-water marks
{
  let g = createInitialGameState(t0);
  const initialCrates = g.unopenedCrates.length;

  // 1. Adding an uncompleted task NEVER grants stars, EXP, or Tasks Streak
  g = {
    ...g,
    tasksByDate: {
      [todayKey]: [
        { id: "task-1", title: "Study Chapter 1", completed: false, createdAt: t0, priority: "do" },
      ],
    },
  };
  g = syncTodoStarsForToday(g, t0, { allowAward: false }).state;

  assert.equal(getTodoStarStatus(g.tasksByDate[todayKey], g.bankedHalfStar ?? 0).combinedStars, 0);
  assert.equal(g.dailyHistory[todayKey].tasksStreakDone, false);
  assert.equal(g.streaks.tasks.current, 0);
  assert.equal(g.dailyHistory[todayKey].studyStars, 0);
  assert.equal(g.general.allTimeExp, 0);

  // 2. Completing the task -> 1/5★, Tasks Streak = 1, EXP granted, level up + crate rewards
  g = {
    ...g,
    tasksByDate: {
      [todayKey]: g.tasksByDate[todayKey].map((t) => ({ ...t, completed: true })),
    },
  };
  g = checkAndLockDailyTasksStreak(g, t0 + 1000).state;
  g = syncTodoStarsForToday(g, t0 + 1000, { allowAward: true }).state;

  const expWhenDone = g.general.allTimeExp;
  const genLevelWhenDone = g.general.level;
  const seaLevelWhenDone = g.season.level;
  const cratesAfterFirstComplete = g.unopenedCrates.length;
  const highWaterGen = g.general.highestRewardedGeneralLevel;
  const highWaterSea = g.season.highestRewardedSeasonLevel;
  const highWaterLoop1 = g.loop1MaxCrateLevelAwarded;

  assert.equal(getTodoStarStatus(g.tasksByDate[todayKey], g.bankedHalfStar ?? 0).combinedStars, 1);
  assert.equal(g.dailyHistory[todayKey].tasksStreakDone, true);
  assert.equal(g.streaks.tasks.current, 1);
  assert.equal(g.dailyHistory[todayKey].studyStars, 1);
  assert.ok(expWhenDone >= 20, `Expected >= 20 EXP (10 streak + 10 star), got ${expWhenDone}`);
  assert.ok(genLevelWhenDone > 1, "General level should have increased");
  assert.ok(seaLevelWhenDone > 1, "Season level should have increased");
  assert.ok(cratesAfterFirstComplete > initialCrates, "Should have earned level-up crate(s)");

  // 3. Unchecking the completed task -> full rollback to 0/5★, streak 0, EXP 0, Lv. 1, high-water marks intact
  g = {
    ...g,
    tasksByDate: {
      [todayKey]: g.tasksByDate[todayKey].map((t) => ({ ...t, completed: false })),
    },
  };
  g = syncTodoStarsForToday(g, t0 + 2000, { allowAward: false }).state;

  assert.equal(getTodoStarStatus(g.tasksByDate[todayKey], g.bankedHalfStar ?? 0).combinedStars, 0);
  assert.equal(g.dailyHistory[todayKey].tasksStreakDone, false);
  assert.equal(g.dailyHistory[todayKey].studyStreakDone, false);
  assert.equal(g.dailyHistory[todayKey].studyStars, 0);
  assert.equal(g.dailyHistory[todayKey].todoRawStars, 0);
  assert.equal(g.streaks.tasks.current, 0);
  assert.equal(g.streaks.studyHub.current, 0);
  assert.equal(g.general.allTimeExp, 0);
  assert.equal(g.general.level, 1);
  assert.equal(g.season.totalExp, 0);
  assert.equal(g.season.level, 1);
  assert.equal(g.general.highestRewardedGeneralLevel, highWaterGen, "General high-water mark must not drop");
  assert.equal(g.season.highestRewardedSeasonLevel, highWaterSea, "Season high-water mark must not drop");
  assert.equal(g.loop1MaxCrateLevelAwarded, highWaterLoop1, "Crate track high-water mark must not drop");
  assert.equal(g.unopenedCrates.length, cratesAfterFirstComplete, "Claimed crates must not be deleted");

  // 4. Re-completing the task -> EXP/level/streak return, ZERO duplicate crates granted
  g = {
    ...g,
    tasksByDate: {
      [todayKey]: g.tasksByDate[todayKey].map((t) => ({ ...t, completed: true })),
    },
  };
  g = checkAndLockDailyTasksStreak(g, t0 + 3000).state;
  g = syncTodoStarsForToday(g, t0 + 3000, { allowAward: true }).state;

  assert.equal(getTodoStarStatus(g.tasksByDate[todayKey], g.bankedHalfStar ?? 0).combinedStars, 1);
  assert.equal(g.dailyHistory[todayKey].tasksStreakDone, true);
  assert.equal(g.streaks.tasks.current, 1);
  assert.equal(g.general.allTimeExp, expWhenDone);
  assert.equal(g.general.level, genLevelWhenDone);
  assert.equal(g.season.level, seaLevelWhenDone);
  assert.equal(
    g.unopenedCrates.length,
    cratesAfterFirstComplete,
    "Re-crossing the same level threshold must NOT grant duplicate crates"
  );

  // 5. Deleting a completed task also cleanly rolls back without granting anything
  g = { ...g, tasksByDate: { [todayKey]: [] } };
  g = syncTodoStarsForToday(g, t0 + 4000, { allowAward: false }).state;
  assert.equal(g.dailyHistory[todayKey].tasksStreakDone, false);
  assert.equal(g.streaks.tasks.current, 0);
  assert.equal(g.general.allTimeExp, 0);
  assert.equal(g.dailyHistory[todayKey].studyStars, 0);

  console.log(
    `Scenario 9 passed: reversible tasks lifecycle verified (0->1->0->1->0★, Lv.${genLevelWhenDone}/${seaLevelWhenDone} rolled back to Lv.1, 0 duplicate crates)`
  );
}

// Scenario 10: Intentional task rollback beats stale higher-EXP remote via rollbackNonce
{
  const baseGame = createInitialGameState(t0);
  const baseHub = createInitialHub(t0);
  const cloud = { game: clone(baseGame), hub: clone(baseHub), updatedAt: new Date(t0).toISOString() };
  const deviceA = { game: clone(baseGame), hub: clone(baseHub) };
  const deviceB = { game: clone(baseGame), hub: clone(baseHub) };

  // 1. Device A adds & completes a task (Lv. 3, 1★, streak 1, rollbackNonce: 0) and syncs to cloud + Device B
  const t1 = t0 + 1000;
  deviceA.game = stampGameChange(
    deviceA.game,
    {
      ...deviceA.game,
      tasksByDate: {
        [todayKey]: [{ id: "rb-task-1", title: "Daily task", completed: true, createdAt: t1, priority: "do" }],
      },
    },
    t1
  );
  deviceA.game = checkAndLockDailyTasksStreak(deviceA.game, t1).state;
  deviceA.game = syncTodoStarsForToday(deviceA.game, t1, { allowAward: true }).state;
  deviceA.game = stampGameChange(baseGame, deviceA.game, t1);
  assert.equal(deviceA.game.rollbackNonce ?? 0, 0);
  assert.equal(deviceA.game.general.level, 3);
  assert.equal(deviceA.game.dailyHistory[todayKey].studyStars, 1);
  assert.equal(deviceA.game.streaks.tasks.current, 1);
  const hwGen = deviceA.game.general.highestRewardedGeneralLevel;
  const hwSea = deviceA.game.season.highestRewardedSeasonLevel;
  const hwLoop1 = deviceA.game.loop1MaxCrateLevelAwarded;

  syncDevice(deviceA, cloud, t1);
  syncDevice(deviceB, cloud, t1);
  assert.equal(deviceB.game.general.level, 3);

  // 2. Device A unchecks the task locally (Lv. 1, 0★, streak 0, rollbackNonce: 1)
  const t2 = t1 + 2000;
  const unchecked = {
    ...deviceA.game,
    tasksByDate: {
      [todayKey]: deviceA.game.tasksByDate[todayKey].map((t) => ({ ...t, completed: false })),
    },
  };
  const rolledBack = syncTodoStarsForToday(unchecked, t2, { allowAward: false }).state;
  deviceA.game = stampGameChange(deviceA.game, rolledBack, t2);
  assert.equal(deviceA.game.rollbackNonce, 1);
  assert.equal(deviceA.game.general.level, 1);
  assert.equal(deviceA.game.general.allTimeExp, 0);
  assert.equal(deviceA.game.dailyHistory[todayKey].studyStars, 0);
  assert.equal(deviceA.game.streaks.tasks.current, 0);

  // 3. Device A syncs against stale higher-EXP remote (rollbackNonce: 0)
  const localBefore = clone(deviceA.game);
  const staleRemote = clone(cloud.game);
  const resA = syncDevice(deviceA, cloud, t2);
  assert.equal(resA.pushed, true, "Rollback must push immediately to cloud");
  assert.equal(deviceA.game.rollbackNonce, 1);
  assert.equal(deviceA.game.general.level, 1, "Rollback must NOT be reverted by stale remote");
  assert.equal(deviceA.game.general.allTimeExp, 0);
  assert.equal(deviceA.game.dailyHistory[todayKey].studyStars, 0);
  assert.equal(deviceA.game.streaks.tasks.current, 0);
  assert.equal(deviceA.game.tasksByDate[todayKey][0].completed, false);
  assert.equal(deviceA.game.general.highestRewardedGeneralLevel, hwGen);
  assert.equal(deviceA.game.season.highestRewardedSeasonLevel, hwSea);
  assert.equal(deviceA.game.loop1MaxCrateLevelAwarded, hwLoop1);
  assert.equal(cloud.game.rollbackNonce, 1);
  assert.equal(cloud.game.general.level, 1);
  assert.equal(
    didRemoteContributeChanges(localBefore, staleRemote, deviceA.game, deviceA.hub, deviceA.hub),
    false,
    "Must NOT show 'Progress synced from another device' toast when local rollback wins"
  );

  // 4. Stale Device B (rollbackNonce: 0, Lv. 3) syncs with updated cloud (rollbackNonce: 1, Lv. 1)
  const resB = syncDevice(deviceB, cloud, t2 + 1000);
  assert.equal(resB.pushed, false, "Stale Device B must NOT overwrite cloud rollback");
  assert.equal(deviceB.game.rollbackNonce, 1);
  assert.equal(deviceB.game.general.level, 1);
  assert.equal(deviceB.game.general.allTimeExp, 0);
  assert.equal(deviceB.game.dailyHistory[todayKey].studyStars, 0);
  assert.equal(deviceB.game.streaks.tasks.current, 0);
  assert.equal(deviceB.game.tasksByDate[todayKey][0].completed, false);
  assert.equal(deviceB.game.general.highestRewardedGeneralLevel, hwGen);

  console.log("Scenario 10 passed: intentional rollback (rollbackNonce 0->1) persisted, beat stale remote, suppressed false toast, and propagated to Device B");
}

// Scenario 11: Carry over yesterday's unfinished tasks safely (no duplicates, no EXP/streak, archive intact)
{
  const yesterdayKey = getYesterdayDateKey(t0);
  const baseGame = createInitialGameState(t0);
  const baseHub = createInitialHub(t0);
  const seeded = {
    ...baseGame,
    tasksByDate: {
      [yesterdayKey]: [
        { id: "y-done", title: "Finished task", completed: true, createdAt: t0 - 86400000, priority: "do" },
        { id: "y-open-1", title: "Read chapter 4", completed: false, createdAt: t0 - 86400000, priority: "do" },
        { id: "y-open-2", title: "Practice flashcards", completed: false, createdAt: t0 - 86400000, priority: "schedule" },
      ],
    },
  };

  // Only the 2 unfinished tasks are eligible
  const eligible = getEligibleCarryOverTasks(seeded, t0);
  assert.equal(eligible.yesterdayKey, yesterdayKey);
  assert.equal(eligible.todayKey, todayKey);
  assert.deepEqual(eligible.tasks.map((t) => t.id), ["y-open-1", "y-open-2"]);

  // Carry over copies into today without awarding anything or touching yesterday
  const res1 = carryOverYesterdayTasksState(seeded, t0);
  assert.equal(res1.carriedCount, 2);
  assert.equal(res1.state.tasksByDate[yesterdayKey].length, 3, "Yesterday archive must remain untouched");
  assert.equal(res1.state.tasksByDate[todayKey].length, 2);
  assert.ok(res1.state.tasksByDate[todayKey].every((t) => !t.completed && Boolean(t.carriedFromId)));
  assert.equal(res1.state.general.allTimeExp, 0, "Carry-over must never grant EXP");
  assert.equal(res1.state.dailyHistory[todayKey].tasksStreakDone, false, "Carry-over must never lock streak");
  assert.equal(res1.state.streaks.tasks.current, 0);

  // Repeating carry-over yields 0 (deduplicated by carriedFromId + normalized title/priority)
  const res2 = carryOverYesterdayTasksState(res1.state, t0);
  assert.equal(res2.carriedCount, 0);
  assert.equal(getEligibleCarryOverTasks(res1.state, t0).tasks.length, 0);

  // Cross-device merge preserves both yesterday's archive and today's carried tasks
  const cloud = { game: clone(seeded), hub: clone(baseHub), updatedAt: new Date(t0).toISOString() };
  const deviceA = { game: stampGameChange(seeded, res1.state, t0 + 1000), hub: clone(baseHub) };
  syncDevice(deviceA, cloud, t0 + 1000);
  assert.equal(cloud.game.tasksByDate[yesterdayKey].length, 3);
  assert.equal(cloud.game.tasksByDate[todayKey].length, 2);

  console.log("Scenario 11 passed: carry-over copied 2 unfinished tasks with 0 EXP/streak, kept archive intact, deduplicated, and synced cleanly");
}

const {
  AVATAR_CATALOG,
  AVATAR_SWITCH_COOLDOWN_MS,
  BOOST_AURAS,
  equipBoostAuraState,
  getAvatarById,
  getEffectiveBoostAuraTier,
  getEquippedAuraSelection,
  getMaxUnlockedBoostAuraTier,
  isBoostAuraUnlocked,
  MAX_BOOST_AURA_TIER,
  purchaseAvatarWithPointsState,
  isFreeAvatar,
  selectAvatarState,
} = require(path.join(outDir, "lib", "avatars.js"));

// Scenario 12: 3D Avatar initial free pick, 7-day switch cooldown, shop points unlock, and sync merge
{
  const starters = AVATAR_CATALOG.filter((a) => a.tier === "starter");
  const shopAvatars = AVATAR_CATALOG.filter((a) => a.tier === "shop");
  const adminAvatars = AVATAR_CATALOG.filter((a) => a.tier === "admin");
  assert.equal(AVATAR_CATALOG.length, 27, "Total roster must be 27 avatars");
  assert.equal(starters.length, 6, "Must have 6 starter avatars (3 male + 3 female)");
  assert.equal(starters.filter((a) => a.gender === "male").length, 3);
  assert.equal(starters.filter((a) => a.gender === "female").length, 3);
  assert.ok(starters.some((a) => a.id === "arcane_mage"));
  assert.ok(starters.some((a) => a.id === "azure_sentinel"));
  assert.ok(starters.some((a) => a.id === "hooded_mage"));
  assert.ok(starters.some((a) => a.id === "female_scholar"));
  assert.ok(starters.some((a) => a.id === "female_guardian"));
  assert.ok(starters.some((a) => a.id === "female_sage"));
  assert.equal(shopAvatars.length, 21, "Must have 21 shop avatars (incl. public Owen)");
  assert.equal(adminAvatars.length, 0, "Must have 0 admin-only avatars (Owen is public)");

  // Legacy male starter ID migration
  assert.equal(getAvatarById("male_scholar").id, "arcane_mage");
  assert.equal(getAvatarById("male_guardian").id, "azure_sentinel");
  assert.equal(getAvatarById("male_sage").id, "hooded_mage");
  assert.equal(getAvatarById("female_scholar").id, "female_scholar");
  const yor = AVATAR_CATALOG.find((a) => a.id === "yor_forger");
  assert.ok(yor && yor.lockRotation === true, "Yor Forger must have lockRotation: true");
  assert.equal(
    AVATAR_CATALOG.filter((a) => a.lockRotation === true).length,
    1,
    "Only Yor Forger should have lockRotation: true"
  );

  const old = { ...createInitialGameState(t0), focusPoints: 167 };
  for (const selectedId of ["hooded_mage", "unmatched_old_key"]) {
    const state = { ...old, avatar: { ...old.avatar, ownedIds: ["formal_girl"],
      selectedId, hasPickedInitial: true, equippedAuraTier: 3, lastChangedAt: t0,
      lockedFreeAvatarId: selectedId, freeAvatarCooldownUntil: t0 + 90000 } };
    const before = structuredClone(state);
    const { needsStarterChoice } = require(path.join(outDir, "lib", "avatars.js"));
    assert.ok(needsStarterChoice(state.avatar));
    assert.equal(selectAvatarState(state, "cyber_runner", t0 + 10).ok, false);
    for (const item of starters) {
      const result = selectAvatarState(state, item.id, t0 + 10);
      assert.ok(result.ok);
      assert.equal(result.state.focusPoints, state.focusPoints);
      assert.deepEqual(result.state.avatar.ownedIds, state.avatar.ownedIds);
      assert.equal(result.state.avatar.equippedAuraTier, 3);
      assert.equal(needsStarterChoice(result.state.avatar), false);
      assert.equal(selectAvatarState(result.state, item.id, t0 + 20).reason, "SAME_AVATAR");
      assert.equal(selectAvatarState(result.state, starters.find(a => a.id !== item.id).id, t0 + 20).reason, "COOLDOWN");
      assert.deepEqual(state, before);
    }
  }
  // Points purchase guard: insufficient vs sufficient
  const baseForShop = { ...createInitialGameState(t0), focusPoints: 1000 };
  const tooExpensive = purchaseAvatarWithPointsState(baseForShop, "sung_jinwoo", 4500);
  assert.equal(tooExpensive.ok, false);
  assert.equal(tooExpensive.reason, "INSUFFICIENT_POINTS");
  const funded = { ...baseForShop, focusPoints: 5000 };
  const unlocked = purchaseAvatarWithPointsState(funded, "sung_jinwoo", 4500);
  assert.equal(unlocked.ok, true);
  assert.equal(unlocked.state.focusPoints, 500);
  assert.ok(unlocked.state.avatar.ownedIds.includes("sung_jinwoo"));

  let g = createInitialGameState(t0);
  // 1. Initial free avatar pick sets lockedFreeAvatarId & starts 3-day free cooldown
  const firstPick = selectAvatarState(g, "female_scholar", t0);
  assert.equal(firstPick.ok, true);
  assert.equal(firstPick.state.avatar.selectedId, "female_scholar");
  assert.equal(firstPick.state.avatar.hasPickedInitial, true);
  assert.equal(firstPick.state.avatar.lockedFreeAvatarId, "female_scholar");
  assert.equal(firstPick.state.avatar.freeAvatarCooldownUntil, t0 + AVATAR_SWITCH_COOLDOWN_MS);

  // 2. Switching to another free avatar after 3 days succeeds (legacy male_guardian migrates to azure_sentinel)
  const tSwitch1 = t0 + AVATAR_SWITCH_COOLDOWN_MS + 10_000;
  const switch1 = selectAvatarState(firstPick.state, "male_guardian", tSwitch1);
  assert.equal(switch1.ok, true);
  assert.equal(switch1.state.avatar.selectedId, "azure_sentinel");
  assert.equal(switch1.state.avatar.lockedFreeAvatarId, "azure_sentinel");
  assert.equal(switch1.state.avatar.freeAvatarCooldownUntil, tSwitch1 + AVATAR_SWITCH_COOLDOWN_MS);

  // 3. Attempting another free avatar switch 2 days later is blocked by 3-day cooldown
  const blocked = selectAvatarState(switch1.state, "female_sage", tSwitch1 + 2 * 86_400_000);
  assert.equal(blocked.ok, false);
  assert.equal(blocked.reason, "COOLDOWN");
  assert.ok(blocked.remainingMs > 0);

  // 4. Switching after 3 days succeeds
  const afterCooldown = selectAvatarState(
    switch1.state,
    "female_sage",
    tSwitch1 + AVATAR_SWITCH_COOLDOWN_MS + 1000
  );
  assert.equal(afterCooldown.ok, true);
  assert.equal(afterCooldown.state.avatar.selectedId, "female_sage");

  // 5. Cross-device merge unions ownedIds and keeps max lastChangedAt + later cooldown pair
  const devA = {
    ...switch1.state,
    avatar: { ...switch1.state.avatar, ownedIds: ["shop_a"], lowPowerMode: true },
  };
  const devB = {
    ...firstPick.state,
    avatar: { ...firstPick.state.avatar, ownedIds: ["event_b"], lowPowerMode: false },
  };
  const merged = mergeGameStates(devA, devB, tSwitch1 + 5000);
  assert.deepEqual(merged.avatar.ownedIds, ["event_b", "shop_a"]);
  assert.equal(merged.avatar.lastChangedAt, tSwitch1);
  assert.equal(merged.avatar.selectedId, "azure_sentinel");
  assert.equal(merged.avatar.lockedFreeAvatarId, "azure_sentinel");
  assert.equal(merged.avatar.lowPowerMode, true, "Per-device lowPowerMode stays local");

  console.log("Scenario 12 passed: 6 starter avatars, 3-day free cooldown, and avatar sync merge verified");
}

const {
  awardPomodoroFocusPoints,
  awardStudyCompletionFocusPoints,
  awardStudyEffortUnitsFocusPoints,
  awardStudyHubFocusPoints,
  awardStudyPlanningFocusPoints,
  checkSeasonCompletionFocusPoints,
  claimAchievementState,
  CRATE_FOCUS_POINTS,
  getDailyFocusPointsSummary,
  syncDaily5StarFocusPoints,
} = require(path.join(outDir, "lib", "focus-points.js"));
const { WEEKLY_SEASON_REWARD_BRACKETS } = require(path.join(outDir, "lib", "rpg-engine.js"));

// Scenario 13: Pomodoro Focus Points formula (3x25m = 45 pts, 350m = 100 pts cap)
{
  let g = createInitialGameState(t0);
  const dk = formatDateKey(t0);
  const wk = getCurrentSeason(t0).seasonId;
  for (let i = 0; i < 3; i += 1) {
    g = awardPomodoroFocusPoints(g, 25, dk, wk).state;
  }
  assert.equal(g.focusPoints, 45, "3 x 25m should grant 15 base + 30 bonus = 45 pts");
  g = awardPomodoroFocusPoints(g, 275, dk, wk).state;
  assert.equal(g.focusPoints, 100, "350m total should reach exact 100 pts cap");
  g = awardPomodoroFocusPoints(g, 50, dk, wk).state;
  assert.equal(g.focusPoints, 100, "Extra minutes must stay clamped at 100 pts/day");
  console.log("Scenario 13 passed: Pomodoro Focus Points (3x25m=45, 350m=100 cap) verified");
}

// Scenario 14: Phase 5 Economy 2.0 — Study base 50 + independent Extra Effort +10 = 210 pts/day max
{
  let g = createInitialGameState(t0);
  const dk = formatDateKey(t0);
  const wk = getCurrentSeason(t0).seasonId;
  g = awardPomodoroFocusPoints(g, 25, dk, wk).state;
  g = awardPomodoroFocusPoints(g, 25, dk, wk).state;
  g = awardPomodoroFocusPoints(g, 25, dk, wk).state;
  g = awardPomodoroFocusPoints(g, 275, dk, wk).state; // 100 exact cap
  g = awardStudyPlanningFocusPoints(g, dk, wk, { type: "study", eligibleCount: 25, contentHash: "h_plan_1" }).state; // +20
  g = awardStudyPlanningFocusPoints(g, dk, wk, { type: "mcq", eligibleCount: 50, contentHash: "h_plan_2" }).state; // cap hit -> 0
  g = awardStudyCompletionFocusPoints(g, dk, wk, { type: "study", eligibleCount: 25, contentHash: "h_comp_1" }).state; // +30 -> 50 base
  assert.equal(g.focusPoints, 150);
  // Extra effort: 120 unique pages -> 240 units -> capped strictly at +10
  const pageHashes = Array.from({ length: 120 }, (_, i) => `sp_extra_${i}`);
  g = awardStudyEffortUnitsFocusPoints(g, dk, wk, { type: "study", unitHashes: pageHashes }).state;
  // Duplicate page hashes must not double-count
  g = awardStudyEffortUnitsFocusPoints(g, dk, wk, { type: "study", unitHashes: ["sp_extra_1"] }).state;
  assert.equal(g.focusPoints, 160);
  g = syncDaily5StarFocusPoints(g, 5, dk, wk, { allowAward: true }).state; // +50
  const sum = getDailyFocusPointsSummary(g, dk);
  assert.equal(sum.totalEarned, 210, "True daily max must equal 210 pts");
  assert.equal(g.focusPoints, 210);
  console.log("Scenario 14 passed: Economy 2.0 (50 base + 10 Extra Effort) stacked to 210 pts/day max");
}

// Scenario 15: Daily 5/5* +50 pts grant & full rollback with rollbackNonce + sync protection
{
  let g = createInitialGameState(t0);
  const dk = formatDateKey(t0);
  // Add 3 core tasks and complete all -> 5/5*
  g.tasksByDate[dk] = [
    { id: "t1", title: "A", completed: true, createdAt: t0, priority: "do" },
    { id: "t2", title: "B", completed: true, createdAt: t0, priority: "schedule" },
    { id: "t3", title: "C", completed: true, createdAt: t0, priority: "delegate" },
  ];
  g = syncTodoStarsForToday(g, t0, { allowAward: true }).state;
  assert.equal(g.focusPoints, 52, "5/5* should award +50 FP + 2 FP for Lv 1->3");
  assert.equal(g.focusPointsDaily[dk].daily5StarAwarded, true);
  const remoteBeforeRollback = JSON.parse(JSON.stringify(g));

  // Uncheck 1 task -> drops below 5/5*, revokes 50 pts & bumps rollbackNonce (keeps permanent +2 level-up FP)
  g.tasksByDate[dk] = g.tasksByDate[dk].map((t) =>
    t.id === "t3" ? { ...t, completed: false } : t
  );
  g = syncTodoStarsForToday(g, t0 + 5000, { allowAward: false }).state;
  assert.equal(g.focusPoints, 2, "Revoked 5/5* must drop 50 pts while keeping +2 level-up FP");
  assert.equal(g.focusPointsDaily[dk].daily5StarAwarded, false);
  assert.ok((g.rollbackNonce ?? 0) > (remoteBeforeRollback.rollbackNonce ?? 0));

  const merged = mergeGameStates(g, remoteBeforeRollback, t0 + 6000);
  assert.equal(merged.focusPoints, 2, "Stale remote must NOT resurrect revoked 50 pts");
  assert.equal(merged.focusPointsDaily[dk].daily5StarAwarded, false);
  const dummyHub = { version: 1, folders: [], files: [] };
  assert.equal(
    didRemoteContributeChanges(g, remoteBeforeRollback, merged, dummyHub, dummyHub),
    false,
    "Must NOT fire false remote toast"
  );
  console.log("Scenario 15 passed: Daily 5/5* +50 pts grant, rollback, rollbackNonce & sync verified");
}

// Scenario 16: Weekly streaks (3x50), Weekly Season (+75 & 300/200/150/+75), Crates (2/4/7), Achievements (50->300)
{
  const wk = getCurrentSeason(t0).seasonId;
  const dk = formatDateKey(t0);
  let g = createInitialGameState(t0);
  g.streaks.pomodoro.current = 7;
  g.streaks.tasks.current = 7;
  g.streaks.studyHub.current = 7;
  g = awardPomodoroFocusPoints(g, 5, dk, wk).state; // 1 base + 50 weekly
  g = syncDaily5StarFocusPoints(g, 1, dk, wk).state; // +50 weekly
  g = awardStudyHubFocusPoints(g, "upload_study", dk, wk, "w1").state; // +10 base + 50 weekly
  assert.equal(g.focusPoints, 161);
  // Repeat must NOT double-pay weekly streaks
  g = awardPomodoroFocusPoints(g, 5, dk, wk).state; // +1 base only
  assert.equal(g.focusPoints, 162);

  // Weekly Season completion (+75 once)
  g.season.level = 100;
  g = checkSeasonCompletionFocusPoints(g, wk).state;
  g = checkSeasonCompletionFocusPoints(g, wk).state;
  assert.equal(g.focusPoints, 237);

  // Verify replaced Weekly Leaderboard Focus Points brackets
  assert.equal(WEEKLY_SEASON_REWARD_BRACKETS.find((b) => b.id === "w_r1").focusPoints, 300);
  assert.equal(WEEKLY_SEASON_REWARD_BRACKETS.find((b) => b.id === "w_r2").focusPoints, 200);
  assert.equal(WEEKLY_SEASON_REWARD_BRACKETS.find((b) => b.id === "w_r3").focusPoints, 150);
  assert.equal(WEEKLY_SEASON_REWARD_BRACKETS.find((b) => b.id === "w_r4_100").focusPoints, 75);

  // Crate points constants
  assert.equal(CRATE_FOCUS_POINTS[1], 2);
  assert.equal(CRATE_FOCUS_POINTS[2], 4);
  assert.equal(CRATE_FOCUS_POINTS[3], 7);

  // Achievements one-time claim
  for (let i = 0; i < 7; i += 1) {
    const d = `2026-11-0${i + 1}`;
    g.dailyHistory[d] = { ...g.dailyHistory[dk], date: d, focusedMinutes: 25, pomodoroSessions: 1 };
  }
  const c1 = claimAchievementState(g, "days_7");
  assert.equal(c1.ok, true);
  assert.equal(c1.pointsAwarded, 50);
  const c2 = claimAchievementState(c1.state, "days_7");
  assert.equal(c2.ok, false);
  assert.equal(c2.reason, "ALREADY_CLAIMED");
  console.log("Scenario 16 passed: Weekly streaks, season completion, leaderboard brackets, crates & achievements verified");
}

// Scenario 17: Safe avatar purchase deduction across sync-merge (no double-spend or point resurrection)
{
  const base = { ...createInitialGameState(t0), focusPoints: 3000, focusPointsSpent: 0 };
  const bought = purchaseAvatarWithPointsState(base, "formal_girl", 2500);
  assert.equal(bought.ok, true);
  assert.equal(bought.state.focusPoints, 500);
  assert.equal(bought.state.focusPointsSpent, 2500);

  // Device B was stale (3000 balance, 0 spent) and earned 45 pts offline
  const devB = { ...base, focusPoints: 3045, focusPointsSpent: 0 };
  const merged = mergeGameStates(bought.state, devB, t0 + 1000);
  assert.equal(merged.focusPointsSpent, 2500);
  assert.equal(merged.focusPoints, 545, "Must keep BOTH the 2500 deduction AND Device B's +45 earned pts");
  assert.ok(merged.avatar.ownedIds.includes("formal_girl"));
  const mergedReverse = mergeGameStates(devB, bought.state, t0 + 1000);
  assert.equal(mergedReverse.focusPoints, 545);
  assert.equal(mergedReverse.focusPointsSpent, 2500);
  console.log("Scenario 17 passed: Safe avatar purchase merge prevented resurrection & kept concurrent earnings");
}

// Scenario 18: Owen (character_01) public at 4,500 FP + optional adminOnly toggle + Kaito 2,500 FP
{
  const gUser = { ...createInitialGameState(t0), focusPoints: 6000, focusPointsSpent: 0 };
  // Owen is NOT free (so equipping bypasses the 3-day free avatar cooldown once owned)
  assert.equal(isFreeAvatar("character_01"), false);

  // Default (public shop, 4,500 FP) -> regular user can buy & equip immediately
  const buyDefault = purchaseAvatarWithPointsState(gUser, "character_01", 4500);
  assert.equal(buyDefault.ok, true);
  assert.equal(buyDefault.state.focusPoints, 1500);
  assert.equal(buyDefault.state.focusPointsSpent, 4500);
  assert.ok(buyDefault.state.avatar.ownedIds.includes("character_01"));
  const equipDefault = selectAvatarState(buyDefault.state, "character_01", t0, { isAdminOrOwner: false });
  assert.equal(equipDefault.ok, true);
  assert.equal(equipDefault.state.avatar.selectedId, "character_01");

  // Equipping Owen during an active 3-day free-avatar cooldown succeeds & preserves cooldown
  const cooldownUser = {
    ...buyDefault.state,
    avatar: {
      ...buyDefault.state.avatar,
      selectedId: "arcane_mage",
      lockedFreeAvatarId: "arcane_mage",
      freeAvatarCooldownUntil: t0 + 2 * 86_400_000,
    },
  };
  const equipDuringCooldown = selectAvatarState(cooldownUser, "character_01", t0, { isAdminOrOwner: false });
  assert.equal(equipDuringCooldown.ok, true);
  assert.equal(equipDuringCooldown.state.avatar.selectedId, "character_01");
  assert.equal(equipDuringCooldown.state.avatar.lockedFreeAvatarId, "arcane_mage");
  assert.equal(equipDuringCooldown.state.avatar.freeAvatarCooldownUntil, t0 + 2 * 86_400_000);

  // Owner live override (adminOnly: true) still restricts unowned regular users if toggled
  const restrictedPricing = {
    avatar_character_01: { egp: 350, usd: 7, points: 4500, adminOnly: true },
  };
  const buyBlocked = purchaseAvatarWithPointsState(gUser, "character_01", 4500, { pricing: restrictedPricing });
  assert.equal(buyBlocked.ok, false);
  assert.equal(buyBlocked.reason, "ADMIN_ONLY");
  const equipAdmin = selectAvatarState(gUser, "character_01", t0, { isAdminOrOwner: true, pricing: restrictedPricing });
  assert.equal(equipAdmin.ok, true);
  assert.equal(equipAdmin.state.avatar.selectedId, "character_01");

  // Kaito unlocks cleanly for 2,500 Focus Points
  const kaitoUser = { ...createInitialGameState(t0), focusPoints: 2500, focusPointsSpent: 0 };
  const boughtKaito = purchaseAvatarWithPointsState(kaitoUser, "kaito", 2500);
  assert.equal(boughtKaito.ok, true);
  assert.equal(boughtKaito.state.focusPoints, 0);
  assert.equal(boughtKaito.state.focusPointsSpent, 2500);
  assert.ok(boughtKaito.state.avatar.ownedIds.includes("kaito"));
  console.log("Scenario 18 passed: Owen public (4,500 FP, non-free) + adminOnly override + Kaito 2,500 pts verified");
}

// Scenario 19: Study Hub tombstones prevent zombie resurrection & prune after 30 days
{
  const folder = {
    id: "folder_bio",
    section: "unified",
    parentId: null,
    name: "Biology",
    createdAt: t0,
    updatedAt: t0,
  };
  const fileInFolder = {
    id: "mcq_bio_1",
    type: "mcq",
    folderId: "folder_bio",
    title: "Bio Bank",
    questions: [],
    questionCount: 10,
    attempts: {},
    targetDate: null,
    createdAt: t0,
    updatedAt: t0,
  };
  const rootFile = {
    id: "study_notes_1",
    type: "study",
    folderId: null,
    title: "Lecture 1",
    pages: [],
    pageCount: 5,
    completedPageIds: [],
    targetDate: null,
    createdAt: t0,
    updatedAt: t0,
  };

  // Device A is a stale open laptop tab holding folder + both files
  const staleDeviceA = {
    ...createInitialHub(t0),
    folders: [folder],
    files: [fileInFolder, rootFile],
  };

  // Device B deletes the folder (and fileInFolder) + deletes rootFile at t0 + 60s
  const tDelete = t0 + 60_000;
  const deviceBDeleted = stampHubChange(
    staleDeviceA,
    { ...staleDeviceA, folders: [], files: [] },
    tDelete
  );
  assert.equal(deviceBDeleted.deletedFolderIds.folder_bio, tDelete);
  assert.equal(deviceBDeleted.deletedFileIds.mcq_bio_1, tDelete);
  assert.equal(deviceBDeleted.deletedFileIds.study_notes_1, tDelete);

  // Merge stale Device A with Device B's cloud state -> zero zombie resurrection
  const merged = mergeStudyHubStates(staleDeviceA, deviceBDeleted, tDelete + 5_000);
  assert.equal(merged.folders.length, 0, "Deleted folder must NOT resurrect");
  assert.equal(merged.files.length, 0, "Deleted files must NOT resurrect");
  assert.equal(merged.deletedFolderIds.folder_bio, tDelete);
  assert.equal(merged.deletedFileIds.study_notes_1, tDelete);

  // After 31 days, tombstones prune cleanly
  const tLater = tDelete + 31 * 24 * 60 * 60 * 1000;
  const pruned = mergeStudyHubStates(
    { ...createInitialHub(tLater), deletedFileIds: merged.deletedFileIds, deletedFolderIds: merged.deletedFolderIds },
    createInitialHub(tLater),
    tLater
  );
  assert.equal(pruned.deletedFileIds, undefined, "Tombstones older than 30d must be pruned");
  assert.equal(pruned.deletedFolderIds, undefined, "Folder tombstones older than 30d must be pruned");
  console.log("Scenario 19 passed: Study Hub tombstones prevent zombie resurrection & prune after 30 days");
}

// Scenario 20: Boost Aura tier unlocking, manual equip (incl. lower tiers, Off=0, Auto=null), locked rejection, legacy fallback & sync round-trip
{
  assert.equal(BOOST_AURAS.length, 10, "Must have 10 ordered Boost Aura tiers");
  assert.deepEqual(
    BOOST_AURAS.map((a) => a.tier),
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
    "Aura tiers must be strictly ordered 1..10"
  );

  // 1. Legacy save without equippedAuraTier falls back safely to Auto (highest unlocked)
  const legacyBoost0 = createInitialGameState(t0);
  delete legacyBoost0.avatar.equippedAuraTier;
  delete legacyBoost0.avatar.auraUpdatedAt;
  assert.equal(getEquippedAuraSelection(legacyBoost0), null);
  assert.equal(getEffectiveBoostAuraTier(legacyBoost0), 0);
  assert.equal(isBoostAuraUnlocked(0, null), true);
  assert.equal(isBoostAuraUnlocked(0, 0), true);
  assert.equal(isBoostAuraUnlocked(0, 1), false);

  const legacyBoost3 = {
    ...legacyBoost0,
    general: { ...legacyBoost0.general, boost: 3 },
  };
  assert.equal(getMaxUnlockedBoostAuraTier(3), 3);
  assert.equal(getMaxUnlockedBoostAuraTier(15), MAX_BOOST_AURA_TIER);
  assert.equal(getEffectiveBoostAuraTier(legacyBoost3), 3, "Legacy boost 3 save defaults to Auto (tier 3)");

  // 2. Reject locked & invalid tiers cleanly without mutating state
  const lockedAt0 = equipBoostAuraState(legacyBoost0, 1, t0 + 100);
  assert.equal(lockedAt0.ok, false);
  assert.equal(lockedAt0.reason, "LOCKED");
  assert.equal(lockedAt0.state, legacyBoost0);

  const lockedAt3 = equipBoostAuraState(legacyBoost3, 4, t0 + 100);
  assert.equal(lockedAt3.ok, false);
  assert.equal(lockedAt3.reason, "LOCKED");
  assert.equal(lockedAt3.effectiveTier, 3);

  const invalidNeg = equipBoostAuraState(legacyBoost3, -1, t0 + 100);
  assert.equal(invalidNeg.ok, false);
  assert.equal(invalidNeg.reason, "INVALID_TIER");

  const invalidHigh = equipBoostAuraState(legacyBoost3, 11, t0 + 100);
  assert.equal(invalidHigh.ok, false);
  assert.equal(invalidHigh.reason, "INVALID_TIER");

  // 3. Equipping an unlocked lower tier (Tier 1 while at Boost 3) succeeds & preserves Prestige Boost
  const eq1 = equipBoostAuraState(legacyBoost3, 1, t0 + 1000);
  assert.equal(eq1.ok, true);
  assert.equal(eq1.state.general.boost, 3, "Prestige Boost must stay 3");
  assert.equal(eq1.state.avatar.equippedAuraTier, 1);
  assert.equal(eq1.state.avatar.auraUpdatedAt, t0 + 1000);
  assert.equal(getEffectiveBoostAuraTier(eq1.state), 1);

  // Re-equipping same tier reports ALREADY_EQUIPPED
  const dup1 = equipBoostAuraState(eq1.state, 1, t0 + 1100);
  assert.equal(dup1.ok, false);
  assert.equal(dup1.reason, "ALREADY_EQUIPPED");

  // 4. Equipping Off (0) hides visual aura while preserving Boost
  const eqOff = equipBoostAuraState(eq1.state, 0, t0 + 2000);
  assert.equal(eqOff.ok, true);
  assert.equal(eqOff.state.avatar.equippedAuraTier, 0);
  assert.equal(getEffectiveBoostAuraTier(eqOff.state), 0);

  // 5. Switching back to Auto (null) resolves dynamically to highest unlocked (including future boosts)
  const eqAuto = equipBoostAuraState(eqOff.state, null, t0 + 3000);
  assert.equal(eqAuto.ok, true);
  assert.equal(eqAuto.state.avatar.equippedAuraTier, null);
  assert.equal(eqAuto.state.avatar.auraUpdatedAt, t0 + 3000);
  assert.equal(getEffectiveBoostAuraTier(eqAuto.state), 3);
  const afterBoost4 = { ...eqAuto.state, general: { ...eqAuto.state.general, boost: 4 } };
  assert.equal(getEffectiveBoostAuraTier(afterBoost4), 4);

  // Integrity clamp: tampered/stale save with equippedAuraTier > boost clamps safely
  const clamped = {
    ...legacyBoost3,
    avatar: { ...legacyBoost3.avatar, equippedAuraTier: 8, auraUpdatedAt: t0 + 100 },
  };
  assert.equal(getEffectiveBoostAuraTier(clamped), 3);

  // 6. Cross-device sync merge round-trip:
  //    - Device A equips Tier 2 at t0+2000
  //    - Device B adds a task at t0+4000 without touching Aura (higher lastModifiedAt, no auraUpdatedAt)
  //    -> Merge preserves Device A's Tier 2 AND Device B's task, commutatively and idempotently!
  const devA = stampGameChange(
    legacyBoost3,
    equipBoostAuraState(legacyBoost3, 2, t0 + 2000).state,
    t0 + 2000
  );
  const devB = stampGameChange(
    legacyBoost3,
    {
      ...legacyBoost3,
      tasksByDate: {
        [todayKey]: [{ id: "aura-task-1", title: "Focus task", completed: false, createdAt: t0 + 4000 }],
      },
    },
    t0 + 4000
  );
  const mergedAB = mergeGameStates(devA, devB, t0 + 5000);
  const mergedBA = mergeGameStates(devB, devA, t0 + 5000);
  assert.equal(stableStringify(mergedAB), stableStringify(mergedBA), "Aura merge must be commutative");
  assert.equal(mergedAB.avatar.equippedAuraTier, 2, "Newer unrelated edit on B must not wipe A's Aura choice");
  assert.equal(mergedAB.avatar.auraUpdatedAt, t0 + 2000);
  assert.ok((mergedAB.tasksByDate[todayKey] || []).some((t) => t.id === "aura-task-1"));
  assert.equal(
    stableStringify(mergeGameStates(mergedAB, mergedAB, t0 + 5000)),
    stableStringify(mergedAB),
    "Aura merge must be idempotent"
  );

  // 7. Later Off (0) beats earlier Tier 2; later Auto (null) beats earlier Off (0)
  const devOff = stampGameChange(
    mergedAB,
    equipBoostAuraState(mergedAB, 0, t0 + 6000).state,
    t0 + 6000
  );
  const mOff1 = mergeGameStates(devA, devOff, t0 + 6500);
  const mOff2 = mergeGameStates(devOff, devA, t0 + 6500);
  assert.equal(stableStringify(mOff1), stableStringify(mOff2));
  assert.equal(mOff1.avatar.equippedAuraTier, 0, "Explicit 0 (Off) must be preserved through merge");
  assert.equal(getEffectiveBoostAuraTier(mOff1), 0);

  const devBackAuto = stampGameChange(
    mOff1,
    equipBoostAuraState(mOff1, null, t0 + 7000).state,
    t0 + 7000
  );
  const mAuto1 = mergeGameStates(devOff, devBackAuto, t0 + 7500);
  const mAuto2 = mergeGameStates(devBackAuto, devOff, t0 + 7500);
  assert.equal(stableStringify(mAuto1), stableStringify(mAuto2));
  assert.equal(mAuto1.avatar.equippedAuraTier, null, "Switching back to Auto (null) must beat stale Off (0)");
  assert.equal(getEffectiveBoostAuraTier(mAuto1), 3);

  console.log("Scenario 20 passed: Boost Aura unlock, equip, locked rejection, legacy fallback & cross-device sync verified");
}

console.log("ALL SYNC SIMULATIONS PASSED");
} finally {
  fs.rmSync(outDir, { recursive: true, force: true });
}
