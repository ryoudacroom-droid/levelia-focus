const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  ts = require("typescript");
require.extensions[".ts"] = (mod, file) =>
  mod._compile(
    ts.transpileModule(fs.readFileSync(file, "utf8"), {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.CommonJS,
      },
    }).outputText,
    file,
  );
const {
  createInitialGameState,
  formatDateKey,
  completePomodoroSession,
} = require("./src/lib/rpg-engine.ts");
const {
  initialJourney,
  guideTask,
  finishDemo,
  finishStudy,
} = require("./src/lib/journey.ts");
const {
  SAMPLE_MCQ_PACK,
  SAMPLE_STUDY_MATERIAL_PACK,
} = require("./src/lib/study-samples.ts");
const { AVATAR_CATALOG, isFreeAvatar } = require("./src/lib/avatars.ts");
const {
  chapters,
  steps,
  checkpoint,
  resume,
  previous,
  jump,
  tourControls,
} = require("./src/lib/tour-chapters.ts");
for (const step of [
  "open",
  "field",
  "priority",
  "estimate",
  "add",
  "goal",
  "link",
  "start",
  "pause",
]) {
  const controls = tourControls(step);
  assert.ok(controls.cue, step);
  assert.equal(controls.showBack, false, step);
}
assert.equal(tourControls("goal").cue, "confirmHere");
assert.equal(tourControls("field").cue, "typeHere");
assert.equal(tourControls("goalInfo").showBack, true);
assert.equal(tourControls("add", true).showBack, true);
assert.deepEqual(
  chapters.map((c) => c.id),
  ["character", "tasks", "focus", "navigation"],
);
assert.equal(new Set(steps).size, steps.length);
assert.deepEqual(chapters[2].steps.slice(-3), ["link", "start", "pause"]);
for (const id of ["character", "xp", "season", "streak", "fp"])
  assert(chapters[0].steps.includes(id));
assert(steps.indexOf("goalInfo") < steps.indexOf("field"));
assert.equal(previous("focus"), "goal");
assert.equal(previous("taskInfo"), "avatars");
assert.equal(previous("estimate"), "priority");
for (const step of steps) {
  const saved = JSON.parse(
    JSON.stringify({
      checkpoint: checkpoint(step, true),
      goal: 6,
      taskId: "test",
    }),
  );
  assert.equal(resume(saved), step);
  assert.equal(saved.checkpoint.paused, true);
  const restart = jump(saved, "character", true);
  assert.equal(resume(restart), "name");
  assert.equal(restart.goal, 6);
  assert.equal(restart.taskId, "test");
}
assert.equal(jump({}, "focus", false).tour, "focus");
assert.equal(jump({}, "focus", false).taskId, undefined);
assert.equal(jump({}, "focus", true).taskId, "practice");
assert.equal(
  previous("account", jump({ tour: "field" }, "navigation", false)),
  "field",
);
const now = Date.UTC(2026, 11, 23, 11),
  day = formatDateKey(now);
assert.equal(initialJourney(false, 1).tour, "intro");
assert.equal(initialJourney(true, 1).wizard, undefined);
assert.equal(initialJourney(true, 1).tour, undefined);
assert.equal(initialJourney(true, 2).dashboardTutorialCompleted, true);
const s = createInitialGameState(now);
s.general.exp = 3;
s.general.allTimeExp = 3;
s.journey = { tour: "add", priority: "schedule", estimate: 3 };
const created = guideTask(s, " read ", "test", now);
assert.equal(guideTask(created, "again", "duplicate", now), created);
assert.equal(created.tasksByDate[day][0].estimatedSessions, 3);
assert.equal(created.tasksByDate[day][0].priority, "schedule");
assert.equal(finishDemo(created, now, 5000, false), created);
const afterDemo = JSON.parse(JSON.stringify(created));
afterDemo.journey.tour = "pause";
assert.equal(finishDemo(afterDemo, now, 5000, false), afterDemo);
afterDemo.journey.linkedTaskId = "test";
assert.equal(finishDemo(afterDemo, now, 4999, false), afterDemo);
assert.equal(finishDemo(afterDemo, now, 5000, true), afterDemo);
for (const chapter of chapters) {
  const practice = jump({}, chapter.id, true);
  assert.equal(resume(practice), chapter.steps[0]);
  const demo = { ...afterDemo, journey: { ...afterDemo.journey, ...practice } };
  assert.equal(finishDemo(demo, now, 5000, true), demo);
}

const advanced = { ...afterDemo, general: { ...afterDemo.general, level: 3 } };
assert.equal(finishDemo(advanced, now, 5000, false), advanced);
const win = finishDemo(afterDemo, now, 5000, false);
assert.equal(win.general.level, 2);
assert.equal(win.general.allTimeExp, 10);
assert.equal(win.focusPoints, 1);
assert.equal(win.streaks.pomodoro.current, 1);
assert.equal(win.dailyHistory[day].pomodoroSessions, 0);
assert.equal(win.dailyHistory[day].focusedMinutes, 0);
assert.equal(win.journey.checkpoint, undefined);
assert.equal(win.tasksByDate[day][0].completedSessions, 0);
assert.equal(win.tasksByDate[day][0].completed, false);
assert.deepEqual(win.season, s.season);
assert.deepEqual(win.focusSessions, s.focusSessions);
assert.equal(finishDemo(win, now, 5000, false), win);
assert.equal(win.journey.dashboardTutorialCompleted, true);
assert.equal(win.journey.tour, "save");
assert.equal(
  finishDemo(
    { ...win, journey: { ...win.journey, tour: "pause" } },
    now,
    5000,
    false,
  ).focusPoints,
  1,
);
const real = completePomodoroSession(win, 25, now + 1500000, "test");
assert.equal(real.streakAwarded, false);
assert.equal(real.state.dailyHistory[day].pomodoroSessions, 1);
const study = finishStudy(win, true);
assert.equal(finishStudy(study, true).focusPoints, 51);
assert.equal(finishStudy(win, false).focusPoints, 1);
assert.equal(AVATAR_CATALOG.filter(isFreeAvatar).length, 6);
for (const id of ["flower_girl", "character_01"]) {
  assert(!isFreeAvatar(AVATAR_CATALOG.find((a) => a.id === id)));
  assert(fs.existsSync("public/models/" + id + ".glb"));
  assert(fs.existsSync("public/thumbnails/" + id + ".webp"));
}
assert(
  SAMPLE_MCQ_PACK.questions.length && SAMPLE_STUDY_MATERIAL_PACK.pages.length,
);
console.log(
  "PASS chapters, back, resume, restart, replay, migration, task resume, duplicate demo, first real session, study claims, catalog and packs",
);
