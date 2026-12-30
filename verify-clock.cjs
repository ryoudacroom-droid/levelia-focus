/* eslint-disable @typescript-eslint/no-require-imports */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const compile = source => ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText;
require.extensions[".ts"] = (mod, path) => mod._compile(compile(fs.readFileSync(path, "utf8")), path);
require.cache[require.resolve("./src/lib/storage.ts")] = { exports: { PERSISTED_TIMER_SESSION_KEY: "timer" } };
const r = require("./src/lib/rpg-engine.ts");
const fp = require("./src/lib/focus-points.ts");
const timer = require("./src/lib/timer-persistence.ts");
const source = fs.readFileSync("src/components/dashboard/PomodoroTimer.tsx", "utf8");
const start = new Date(2026, 5, 10, 23, 55).getTime();
const session = deepFocusEnabled => timer.createRunningSession({
  mode: "focus", durationMs: 60000, now: start, deepFocusEnabled,
});

function callback(name, end, context) {
  const i = source.indexOf("const " + name + " =");
  const body = source.slice(i, source.indexOf(end, i));
  return new Function(...Object.keys(context), compile(body) + "\nreturn " + name)(...Object.values(context));
}

test("sleep, pause, repeated resume and a backward clock preserve remaining time", () => {
  const paused = timer.pausePersistedSession(session(false), start + 10000);
  assert.equal(timer.computeSessionRemainingMs(paused, start + 900000), 50000);
  const resumed = timer.resumePersistedSession(paused, start + 900000);
  assert.equal(timer.resumePersistedSession(resumed, start + 901000), resumed);
  assert.equal(timer.computeSessionRemainingMs(resumed, start + 960000), 0);
  const earlier = timer.resumePersistedSession(paused, start - 2000);
  assert.equal(timer.computeSessionRemainingMs(earlier, start - 2000), 50000);
});

test("background ticks cannot preempt Deep Focus return, normal sleep completes", () => {
  let now = start + 61000, completions = 0;
  const sessionRef = { current: { ...session(true), deepFocusLeftAtMs: start + 40000 } };
  const reconcile = callback("reconcile", "const interval", {
    ...timer, sessionRef, Date: { now: () => now }, setRemainingSeconds() {},
    completeActiveSession() { completions++; },
  });
  reconcile();
  assert.equal(completions, 0);
  assert.equal(timer.resolveDeepFocusReturn(now, sessionRef.current), "complete");
  now += 9000;
  reconcile();
  assert.equal(timer.resolveDeepFocusReturn(now, sessionRef.current), "cancel");
  assert.equal(completions, 0);
  sessionRef.current = session(false);
  reconcile();
  assert.equal(completions, 1);
});

test("duplicate completion cannot discard auto-started rest", () => {
  const finished = session(false), sessionRef = { current: finished };
  const wisdomEvents = [];
  let awards = 0;
  const noop = () => {};
  const complete = callback("completeActiveSession", "//", {
    sessionRef, useCallback: fn => fn, completedGuardRef: { current: new Set() },
    setWisdomFinish(id) { wisdomEvents.push(id); },
    hasSessionCompleted: () => false, markSessionCompleted: noop, clearPersistedTimerSession: noop,
    setHasActiveFocusSession: noop, clearGraceTimeout: noop, setIsRunning: noop,
    soundEnabledRef: { current: false }, clampFocusMinutes: r.clampFocusMinutes,
    activeTaskIdRef: { current: null }, completePomodoro() { awards++; },
    autoStartRestRef: { current: true }, launchFreshSession(mode) { sessionRef.current = { mode, sessionId: "rest" }; },
  });
  complete(finished);
  complete(finished);
  assert.deepEqual(wisdomEvents, [finished.sessionId]);
  assert.equal(awards, 1);
  assert.equal(sessionRef.current?.mode, "rest");
});

test("local midnight grants once per day and keeps half stars, bank and best", () => {
  const a = r.completePomodoroSession(r.createInitialGameState(start), 25, start);
  assert.equal(a.newBankedMinutes, 5);
  a.state.dailyHistory[r.formatDateKey(start)].todoRawStars = 1.5;
  const next = start + 300000;
  const b = r.completePomodoroSession(a.state, 25, next);
  assert.equal(b.state.bankedHalfStar, 0.5);
  assert.equal(b.studyExpRequested, 3);
  assert.equal(b.state.streaks.pomodoro.current, 2);
  assert.equal(r.completePomodoroSession(b.state, 25, next + 1).streakAwarded, false);
  const gap = r.syncSeasonAndStreaks(b.state, next + 3 * r.DAY_MS).state;
  assert.equal(gap.streaks.pomodoro.current, 0);
  assert.equal(gap.streaks.pomodoro.best, 2);
});

test("yesterday follows the local calendar on short and long days", () => {
  const old = process.env.TZ;
  try {
    process.env.TZ = "America/New_York";
    assert.equal(r.getYesterdayDateKey(new Date(2026, 2, 9, 0, 15).getTime()), "2026-03-08");
    assert.equal(r.getYesterdayDateKey(new Date(2026, 10, 1, 23, 45).getTime()), "2026-10-31");
  } finally {
    if (old === undefined) delete process.env.TZ;
    else process.env.TZ = old;
  }
});

test("damaged counters do not poison valid XP, reward caps or stars", () => {
  const state = r.createInitialGameState(start), day = r.formatDateKey(start);
  state.general.allTimeExp = 42;
  state.bankedMinutes = NaN;
  state.dailyHistory[day].generalExpEarned = -20;
  state.dailyHistory[day].studyStars = 3;
  state.focusPoints = 10;
  state.focusPointsDaily[day] = { ...fp.createEmptyFocusPointsDailyLedger(),
    pomodoroMinutes: Infinity, pomodoroPoints: 98, pomodoroBonusSessions: 0 };
  const result = r.completePomodoroSession(state, 25, start);
  assert.equal(result.newBankedMinutes, 5);
  assert.equal(result.pomodoroPointsEarned, 2);
  assert.equal(result.state.focusPointsDaily[day].pomodoroMinutes, 25);
  assert.equal(result.state.general.allTimeExp, 42 + result.summary.grantedGeneralExp);
  const capped = r.awardGeneralExp(result.state, 200, start);
  assert.equal(capped.summary.grantedGeneralExp + result.summary.grantedGeneralExp, r.DAILY_GENERAL_EXP_CAP);
  assert.equal(capped.state.dailyHistory[day].studyStars, 3);
});

test("reward recovery keeps valid progress and never repays a damaged watermark", () => {
  const state = r.createInitialGameState(start);
  Object.assign(state.general, { level: 8, exp: 4, allTimeExp: 74, boost: 0, rewardedGeneralLevel: Infinity });
  state.monthlyGeneralExp = NaN;
  state.season.totalExp = -5;
  const result = r.awardGeneralExp(state, 1, start);
  assert.equal(result.state.general.allTimeExp, 75);
  assert.equal(result.state.general.exp, 5);
  assert.equal(result.state.monthlyGeneralExp, 1);
  assert.equal(result.state.season.totalExp, result.summary.grantedSeasonExp);
  assert.equal(result.state.general.rewardedGeneralLevel, 8);
  assert.equal(result.state.focusPoints, 0);
  const awarded = fp.syncDaily5StarFocusPoints(state, 5, "day", "week");
  assert.equal(fp.syncDaily5StarFocusPoints(awarded.state, -Infinity, "day", "week").delta, 0);
  assert.equal(fp.syncDaily5StarFocusPoints(awarded.state, 0, "day", "week").delta, -50);
});

test("non-finite inputs never create XP, stars or FP", () => {
  const state = r.createInitialGameState(start);
  for (const n of [NaN, Infinity, -Infinity]) {
    assert.equal(r.awardGeneralExp(state, n, start).summary.grantedGeneralExp, 0);
    assert.equal(fp.awardPomodoroFocusPoints(state, n, "day", "week").pointsEarned, 0);
    assert.equal(r.applyStudyHubStars(state, n, start).summary, null);
  }
});
