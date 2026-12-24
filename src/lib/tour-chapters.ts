import type { Journey } from "./journey";

export const chapters = [
  {
    id: "character",
    en: "Character & XP",
    ar: "الشخصية والخبرة والنقاط",
    steps: [
      "name",
      "character",
      "frame",
      "aura",
      "level",
      "xp",
      "daily",
      "season",
      "streak",
      "fp",
      "inbox",
      "avatars",
    ],
  },
  {
    id: "tasks",
    en: "Daily tasks",
    ar: "المهام اليومية",
    steps: [
      "taskInfo",
      "goalInfo",
      "open",
      "field",
      "priority",
      "estimate",
      "add",
      "list",
      "check",
      "goal",
    ],
  },
  {
    id: "focus",
    en: "Focus & first win",
    ar: "التركيز وأول إنجاز",
    steps: ["focus", "preset", "timer", "link", "start", "pause"],
  },
  {
    id: "navigation",
    en: "Navigation",
    ar: "التنقّل والأقسام",
    steps: [
      "account",
      "history",
      "study-hub",
      "top-up",
      "season-crates",
      "leaderboard",
    ],
  },
];
export const steps = chapters.flatMap((c) => c.steps);
export function checkpoint(stepId: string, paused = false) {
  const chapter = chapters.find((c) => c.steps.includes(stepId));
  return chapter ? { chapterId: chapter.id, stepId, paused } : undefined;
}
export function resume(j: Journey) {
  const p = j.checkpoint;
  if (p && checkpoint(p.stepId)?.chapterId === p.chapterId) return p.stepId;
  return j.tour;
}
export function previous(step: string, j: Journey = {}) {
  if (step === "account") return j.navigationReturn ?? "name";
  if (step === "goal" && !j.taskId) return "open";
  return steps[steps.indexOf(step) - 1];
}
export function jump(j: Journey, id: string, practice: boolean): Journey {
  const chapter = chapters.find((c) => c.id === id);
  if (!chapter) return j;
  if (id === "navigation")
    return {
      ...j,
      tour: "account",
      checkpoint: checkpoint("account"),
      navigationReturn:
        checkpoint(j.tour ?? "")?.chapterId === "navigation"
          ? j.navigationReturn
          : j.tour,
    };

  const tour = chapter.steps[0];
  return {
    ...j,
    ...(practice && j.taskId === "practice" && id !== "focus"
      ? { taskId: undefined, linkedTaskId: undefined, draft: undefined }
      : {}),
    tour,
    checkpoint: checkpoint(tour),
    ...(practice && id === "focus" && !j.taskId
      ? { taskId: "practice", draft: j.draft || "5s" }
      : {}),
  };
}

const cues: Record<string, string> = {
  open: "tapHere",
  field: "typeHere",
  priority: "chooseHere",
  estimate: "adjustHere",
  add: "tapHere",
  goal: "confirmHere",
  link: "tapHere",
  start: "tapHere",
  pause: "timerHere",
};
export function tourControls(step: string, saved = false) {
  const cue = saved ? undefined : cues[step];
  return {
    cue,
    showBack: !cue && steps.indexOf(step) > 0,
    showNext: !cue || ["field", "priority", "estimate"].includes(step),
  };
}
