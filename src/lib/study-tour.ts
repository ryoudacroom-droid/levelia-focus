import {
  SAMPLE_MCQ_PACK,
  SAMPLE_MCQ_KEY,
  SAMPLE_STUDY_KEY,
  SAMPLE_STUDY_MATERIAL_PACK,
} from "./study-samples";
import type { McqFileRecord, StudyMaterialFileRecord } from "../types/study";

export const studyChapters = [
  {
    id: "library",
    en: "Library & rewards",
    ar: "المكتبة ونظام النقاط",
    beats: [["greet"], ["limits"], ["plan"], ["library", "folder", "addMenu"]],
  },
  {
    id: "convert",
    en: "Convert & import",
    ar: "تحويل واستيراد ملفاتك",
    beats: [
      ["guide"],
      ["mode", "preview", "promptText", "copyPrompt"],
      ["json", "dismiss"],
    ],
  },
  {
    id: "quiz",
    en: "Sample questions",
    ar: "تجربة بنك الأسئلة",
    beats: [
      ["samples"],
      ["path", "search", "questions"],
      ["quizCard"],
      ["training", "layout", "shuffle", "map"],
      ["stem", "answer"],
      ["feedback", "memory"],
      ["flag", "counter", "nextQuestion", "quizBack"],
    ],
  },
  {
    id: "reader",
    en: "Reading & reward",
    ar: "تجربة المحاضرة والمكافأة",
    beats: [
      ["lectures", "notesCard"],
      [
        "heading",
        "index",
        "settingsOpen",
        "font",
        "aids",
        "settingsClose",
        "bookmark",
      ],
      ["turn", "mark", "progress"],
      ["readerBack", "finish", "balance"],
    ],
  },
].map((c) => ({ ...c, steps: c.beats.flat() }));
export const sequence = studyChapters.flatMap((c) => c.steps);
export type Practice = {
  chapterId: string;
  stepId: string;
  paused?: boolean;
  answer?: number;
  flagged?: boolean;
  quizDone?: boolean;
  turned?: boolean;
  marked?: boolean;
  readDone?: boolean;
};
export function at(stepId: string, p?: Practice): Practice {
  const chapter = studyChapters.find((c) => c.steps.includes(stepId));
  if (!chapter) return at("greet");
  return { ...p, chapterId: chapter.id, stepId };
}
export function studyControls(step: string) {
  const cue = [
    "guide",
    "mode",
    "preview",
    "dismiss",
    "samples",
    "questions",
    "quizCard",
    "answer",
    "flag",
    "quizBack",
    "lectures",
    "notesCard",
    "settingsOpen",
    "settingsClose",
    "turn",
    "mark",
    "readerBack",
  ].includes(step)
    ? ["answer", "questions", "lectures", "mode"].includes(step)
      ? "chooseHere"
      : ["samples", "quizCard", "notesCard", "guide"].includes(step)
        ? "openHere"
        : "tapHere"
    : undefined;
  return {
    cue,
    showNext: !cue,
    showBack: !cue && step !== "greet" && step !== "balance",
  };
}
export function inRange(step: string, start: string, end: string) {
  return (
    sequence.indexOf(step) >= sequence.indexOf(start) &&
    sequence.indexOf(step) <= sequence.indexOf(end)
  );
}
export function eligible(p: Practice, replay: boolean) {
  return (
    !replay &&
    !p.paused &&
    p.chapterId === "reader" &&
    p.stepId === "finish" &&
    p.quizDone &&
    p.readDone &&
    p.flagged &&
    p.answer !== undefined &&
    Number.isInteger(p.answer) &&
    p.answer >= 0 &&
    p.answer < question.options.length &&
    p.turned &&
    p.marked
  );
}
export const question = SAMPLE_MCQ_PACK.questions[0];
export function practiceFiles(p: Practice) {
  const base = { folderId: "guide:samples", createdAt: 0, targetDate: null };
  const quiz: McqFileRecord = {
    ...base,
    ...SAMPLE_MCQ_PACK,
    id: "guide:" + SAMPLE_MCQ_KEY,
    type: "mcq",
    sampleKey: SAMPLE_MCQ_KEY,
    mcqMode: "practice",
    attempts:
      p.answer === undefined || !inRange(p.stepId, "feedback", "quizBack")
        ? {}
        : { [question.id]: p.answer },
    flaggedQuestionIds:
      p.flagged && inRange(p.stepId, "counter", "quizBack")
        ? [question.id]
        : [],
  };
  const notes: StudyMaterialFileRecord = {
    ...base,
    ...SAMPLE_STUDY_MATERIAL_PACK,
    id: "guide:" + SAMPLE_STUDY_KEY,
    type: "study",
    sampleKey: SAMPLE_STUDY_KEY,
    lastPageIndex: inRange(p.stepId, "mark", "readerBack") ? 1 : 0,
    completedPageIds:
      p.marked && inRange(p.stepId, "progress", "readerBack")
        ? [SAMPLE_STUDY_MATERIAL_PACK.pages[1].id]
        : [],
  };
  return { quiz, notes };
}
export function feedbackFor(p: Practice) {
  return p.answer === question.correctIndex ? "correct" : "wrong";
}
export function studyLibrary(
  source: import("../types/study").StudyHubState,
  p: Practice,
  label: string,
) {
  if (!inRange(p.stepId, "path", "readerBack")) return source;
  return {
    ...source,
    files: Object.values(practiceFiles(p)),
    folders: [{ id: "guide:samples", name: label, createdAt: 0 }],
  };
}
