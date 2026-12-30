const assert = process.getBuiltinModule("node:assert/strict"),
  fs = process.getBuiltinModule("node:fs");
async function verify() {
const { default: ts } = await import("typescript");
const { registerHooks } = process.getBuiltinModule("node:module");
const { fileURLToPath } = process.getBuiltinModule("node:url");
// Compile local TS modules under Node 24 without writing test output to the tree.
registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith(".") && !specifier.endsWith(".ts") && context.parentURL?.endsWith(".ts")) {
      const url = new URL(specifier + ".ts", context.parentURL);
      if (fs.existsSync(url)) return { url: url.href, shortCircuit: true };
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (!url.startsWith("file:") || !url.endsWith(".ts")) return next(url, context);
    const source = ts.transpileModule(fs.readFileSync(fileURLToPath(url), "utf8"), {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
    }).outputText;
    return { format: "module", source, shortCircuit: true };
  },
});
const {
  createInitialGameState,
  formatDateKey,
  completePomodoroSession,
} = await import("./src/lib/rpg-engine.ts");
const {
  initialJourney,
  guideTask,
  finishDemo,
  finishStudy,
} = await import("./src/lib/journey.ts");
const {
  SAMPLE_MCQ_PACK,
  SAMPLE_STUDY_MATERIAL_PACK,
} = await import("./src/lib/study-samples.ts");
const { AVATAR_CATALOG, isFreeAvatar, visibleAvatar, isAvatarUnlocked } = await import("./src/lib/avatars.ts");
const claimed = { selectedId: "formal_girl", ownedIds: ["formal_girl", "kaito"] };
const verified = { uid: "alice", items: ["formal_girl"] };
for (const [uid, access] of [[null, null], ["bob", verified], ["alice", null], ["alice", {uid:"alice",items:[]}]]) {
  const view = visibleAvatar(claimed, uid, access);
  assert.equal(view.selectedId, "arcane_mage");
  assert.equal(isAvatarUnlocked(view, "formal_girl"), false);
  assert.equal(isAvatarUnlocked(view, "female_sage"), true);
}
const recovered = visibleAvatar(claimed, "alice", verified);
assert.equal(recovered.selectedId, "formal_girl");
assert.equal(isAvatarUnlocked(recovered, "kaito"), false);
assert.deepEqual(claimed.ownedIds, ["formal_girl", "kaito"]);
const {
  chapters,
  steps,
  checkpoint,
  resume,
  previous,
  jump,
  tourControls,
} = await import("./src/lib/tour-chapters.ts");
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
const {
  at,
  studyChapters,
  sequence,
  practiceFiles,
  question,
  studyControls,
  eligible,
  studyLibrary,
  feedbackFor,
} = await import("./src/lib/study-tour.ts");
assert.deepEqual(
  studyChapters.map((ch) => ch.beats.length),
  [4, 3, 7, 4],
);
assert.equal(sequence.length, new Set(sequence).size);
for (const chapter of studyChapters) {
  const skip = at(chapter.steps[0]);
  assert(!eligible(at("finish", skip), false));
  for (const step of chapter.steps) {
    const controls = studyControls(step);
    if (controls.cue) assert(!controls.showBack && !controls.showNext);
    else if (!["greet", "balance"].includes(step))
      assert(controls.showBack && controls.showNext);
    const saved = JSON.parse(JSON.stringify({ ...at(step), paused: true }));
    assert.equal(saved.chapterId, chapter.id);
    assert.equal(saved.stepId, step);
  }
}
for (const step of [
  "mode",
  "preview",
  "answer",
  "flag",
  "settingsOpen",
  "settingsClose",
  "turn",
  "mark",
  "readerBack",
])
  assert(studyControls(step).cue);
const prior = practiceFiles(at("answer"));
prior.quiz.attempts[question.id] = question.correctIndex;
prior.notes.completedPageIds = ["sp1", "sp2", "sp3"];
prior.notes.bookmarkedPageIds = ["sp1"];
for (const files of [[], Object.values(prior)]) {
  const library = {
    files,
    folders: [],
    filters: { search: "private", type: "study" },
    prefs: { fontSize: 19 },
  };
  const snapshot = structuredClone(library);
  const practice = studyLibrary(library, at("quizCard"), "Sample");
  assert.deepEqual(
    practice.files.map((f) => f.sampleKey),
    ["sample-mcq-part-1", "sample-study-part-1"],
  );
  assert.deepEqual(practice.files[0].attempts, {});
  assert.deepEqual(practice.files[1].completedPageIds, []);
  assert.equal(practice.files[1].bookmarkedPageIds, undefined);
  assert.equal(studyLibrary(library, at("finish"), "Sample"), library);
  assert.deepEqual(library, snapshot);
}
for (const answer of [0, question.correctIndex]) {
  const attempt = { ...at("feedback"), answer, paused: true };
  const resume = JSON.parse(JSON.stringify(attempt));
  assert.equal(practiceFiles(resume).quiz.attempts[question.id], answer);
  assert.equal(
    feedbackFor(resume),
    answer === question.correctIndex ? "correct" : "wrong",
  );
  assert.deepEqual(practiceFiles(at("answer", resume)).quiz.attempts, {});
}
const flagged = { ...at("counter"), answer: 0, flagged: true };
assert.deepEqual(practiceFiles(flagged).quiz.flaggedQuestionIds, [question.id]);
const reading = { ...at("mark", flagged), quizDone: true, turned: true };
assert.equal(
  practiceFiles(JSON.parse(JSON.stringify(reading))).notes.lastPageIndex,
  1,
);
assert.deepEqual(
  practiceFiles({ ...at("progress", reading), marked: true }).notes
    .completedPageIds,
  ["sp2"],
);
const complete = { ...at("finish", reading), readDone: true, marked: true };
assert(eligible(complete, false));
assert(!eligible(complete, true));
assert(!eligible({ ...complete, paused: true }, false));
assert(!eligible({ ...complete, answer: 99 }, false));
for (const key of [
  "flagged",
  "answer",
  "marked",
  "turned",
  "quizDone",
  "readDone",
]) {
  const incomplete = { ...complete, [key]: undefined };
  assert.equal(finishStudy(win, true, incomplete, false), win);
}
assert.equal(finishStudy(win, true, complete, true), win);
const study = finishStudy(win, true, complete, false);
assert.equal(finishStudy(study, true, complete, false).focusPoints, 51);
assert.equal(study.journey.studyHubTutorialRewardClaimed, true);
const pending = finishStudy(win, false, complete, false);
assert.equal(pending.focusPoints, 1);
assert.equal(pending.journey.claim, "pending");
assert.equal(pending.journey.studyHubTutorialCompleted, true);
assert.equal(pending.journey.studyHubTutorialRewardClaimed, false);
assert.equal(finishStudy(pending, false, complete, false), pending);
assert.deepEqual(study.dailyHistory, win.dailyHistory);
assert.deepEqual(study.general, win.general);
assert.deepEqual(study.streaks, win.streaks);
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
}
verify().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
