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
assert.equal(finishDemo(created, now), created);
const afterDemo = JSON.parse(JSON.stringify(created));
afterDemo.journey.tour = "award";
const advanced = { ...afterDemo, general: { ...afterDemo.general, level: 3 } };
assert.equal(finishDemo(advanced, now), advanced);
const win = finishDemo(afterDemo, now);
assert.equal(win.general.level, 2);
assert.equal(win.general.allTimeExp, 10);
assert.equal(win.focusPoints, 1);
assert.equal(win.streaks.pomodoro.current, 1);
assert.equal(win.dailyHistory[day].pomodoroSessions, 0);
assert.equal(win.tasksByDate[day][0].completedSessions, 0);
assert.equal(win.tasksByDate[day][0].completed, false);
assert.deepEqual(win.season, s.season);
assert.deepEqual(win.focusSessions, s.focusSessions);
assert.equal(finishDemo(win, now), win);
assert.equal(win.journey.dashboardTutorialCompleted, false);
assert.equal(win.journey.tour, "wonLevel");
assert.equal(
  finishDemo({ ...win, journey: { ...win.journey, tour: "award" } }, now)
    .focusPoints,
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
  "PASS migration, task resume, duplicate demo, first real session, study claims, catalog and packs",
);
