"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useAuth } from "@/store/useAuthStore";
import { useGameStore } from "@/store/useGameStore";
import { useLanguage } from "@/store/useLanguageStore";
import { journeyCopy, studyCopy } from "@/lib/i18n";
import { getGameStorageKey, getActiveStorageOwner } from "@/lib/storage";
import { finishStudy } from "@/lib/journey";
import { stampGameChange } from "@/lib/sync-merge";
import { supabase } from "@/lib/supabase";

import { StudyHubContext, useStudyHub } from "@/store/useStudyHubStore";

import { McqViewer } from "../study/McqViewer";
import { StudyMaterialViewer } from "../study/StudyMaterialViewer";

import { getDailyFocusPointsSummary } from "@/lib/focus-points";
import {
  at,
  studyChapters,
  studyControls,
  practiceFiles,
  feedbackFor,
  question,
  sequence,
  inRange,
  eligible,
  type Practice,
} from "@/lib/study-tour";

export function Sheet({
  children,
  exit,
  wide = false,
}: {
  children: ReactNode;
  exit: () => void;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={"journey safe-modal-pad " + (wide ? "wide" : "")}
      onCancel={(e) => {
        e.preventDefault();
        exit();
      }}
    >
      {children}
    </dialog>
  );
}

const idlePractice = at("greet");
export function useStudyTour(
  enabled: boolean,
  ready: boolean,
  menuOpen: boolean,
) {
  const { state, hydrateFromCloud, todayKey } = useGameStore();
  const { hubState } = useStudyHub();
  const { user, triggerCloudReload } = useAuth();
  const { isAr, lang } = useLanguage();
  const uid = user?.id ?? "guest",
    key = "levelia_study_practice:" + (user?.id ?? state.profile.createdAt);
  const j = state.journey;
  const completed = !!(
    j?.studyHubTutorialCompleted ||
    j?.studyHubTutorialRewardClaimed ||
    j?.events?.includes("study.v1")
  );
  const pending = !!(
    user &&
    j?.studyHubTutorialCompleted &&
    !j.studyHubTutorialRewardClaimed &&
    !j.events?.includes("study.v1")
  );
  const [safe, setSafe] = useState(false),
    [error, fail] = useState(false);
  const [session, set] = useState<{
    key: string;
    p: Practice;
    replay: boolean;
  } | null>(null);
  const active = enabled && session?.key === key;
  const p = active ? session.p : idlePractice,
    step = active ? p.stepId : "",
    replay = !!session?.replay;
  const locked = useRef(false);
  useEffect(() => {
    locked.current = false;
  }, [key]);
  const text = (id: string) => studyCopy[id][isAr ? 1 : 0];
  function store(p: Practice, practice = replay) {
    try {
      localStorage.setItem(key, JSON.stringify({ ...p, replay: practice }));
      set(p.paused ? null : { key, p, replay: practice });
      fail(false);
    } catch {
      fail(true);
    }
  }
  function open() {
    if (!enabled || !safe) return;
    let prior;
    try {
      prior = JSON.parse(localStorage.getItem(key) ?? "null");
    } catch {
      fail(true);
    }
    const saved =
      prior &&
      sequence.includes(prior.stepId) &&
      prior.replay === completed &&
      at(prior.stepId).chapterId === prior.chapterId;
    locked.current = false;
    store(saved ? { ...prior, paused: false } : at("greet"), completed);
  }
  useEffect(() => {
    if (!enabled) {
      set(null);
      return;
    }
    if (menuOpen || !safe || active || completed || j?.paused === "study")
      return;
    try {
      if (localStorage.getItem(key)) return;
    } catch {
      return;
    }
    let timer: number;
    function reveal() {
      if (document.querySelector('dialog[open],[aria-modal="true"]'))
        timer = window.setTimeout(reveal, 850);
      else store(at("greet"), false);
    }
    timer = window.setTimeout(reveal, 850);
    return () => clearTimeout(timer);
  }, [key, safe, active, enabled, completed, j?.paused, menuOpen]);
  useEffect(() => {
    if (!ready || !pending) return;
    locked.current = true;
    let disposed = false,
      busy = false;
    async function retry() {
      if (
        busy ||
        disposed ||
        !navigator.onLine ||
        getActiveStorageOwner() !== uid
      )
        return;
      busy = true;
      try {
        const result = await supabase!.rpc("claim_journey", {
          event_key: "study.v1",
          finish_study: true,
        });
        if (!disposed && !result.error && result.data) triggerCloudReload();
      } catch {
        /* The durable pending flag survives a failed request. */
      } finally {
        busy = false;
      }
    }
    void retry();
    window.addEventListener("online", retry);
    const timer = setInterval(retry, 30000);
    return () => {
      disposed = true;
      clearInterval(timer);
      window.removeEventListener("online", retry);
    };
  }, [uid, pending, ready, triggerCloudReload]);
  useEffect(() => {
    if (
      locked.current &&
      j?.studyHubTutorialRewardClaimed &&
      enabled &&
      !menuOpen &&
      !active &&
      safe
    ) {
      locked.current = false;
      set({ key, p: at("balance"), replay: false });
    }
  }, [enabled, active, safe, key, menuOpen, j?.studyHubTutorialRewardClaimed]);
  function exit() {
    localStorage.removeItem(key);
    set(null);
  }
  function finish() {
    if (replay || completed) return exit();
    if (!eligible(p, replay))
      return store(at(!p.quizDone ? "samples" : "lectures", p));
    if (locked.current) return;
    locked.current = true;
    try {
      if (getActiveStorageOwner() !== uid) throw Error();
      const next = stampGameChange(
        state,
        finishStudy(state, !user, p, replay),
        Date.now(),
      );
      localStorage.setItem(getGameStorageKey(uid), JSON.stringify(next));
      hydrateFromCloud(next, uid);
      exit();
    } catch {
      locked.current = false;
      fail(true);
    }
  }
  const i = sequence.indexOf(step);
  function next(patch: Partial<Practice> = {}) {
    if (step === "finish") return finish();
    if (step === "balance") return exit();
    const destination =
      step === "quizBack" && p.readDone && !replay ? "finish" : sequence[i + 1];
    store(at(destination, { ...p, ...patch }));
  }
  function back() {
    if (i > 0 && step !== "balance") store(at(sequence[i - 1], p));
  }
  function close() {
    if (step === "balance") return exit();
    store({ ...p, paused: true });
  }
  function switchChapter(id: string) {
    const chapter = studyChapters.find((c) => c.id === id);
    if (chapter) store(at(chapter.steps[0], p), step === "balance" || replay);
  }
  const chapter = studyChapters.find((c) => c.id === p.chapterId)!;
  const summary = getDailyFocusPointsSummary(state, todayKey);
  const empty = !hubState.files.length && !hubState.folders.length;
  const missing = step === "finish" && !replay && !p.quizDone;
  const message = active
    ? text(
        missing
          ? "missingQuiz"
          : step === "feedback"
            ? feedbackFor(p)
            : step === "plan" && empty
              ? "empty"
              : step,
      )
        .replace("{name}", state.profile.username)
        .replace("{plan}", String(summary.studyPlanningCap))
        .replace("{done}", String(summary.studyCompletionCap))
        .replace("{extra}", String(summary.studyOverCap)) +
      (step === "greet" && !completed && !replay ? " " + text("offer") : "")
    : "";
  const quiz = inRange(step, "training", "quizBack"),
    reader = inRange(step, "heading", "readerBack"),
    dialog = inRange(step, "mode", "dismiss");
  return {
    active,
    step,
    p,
    replay,
    safe,
    setSafe,
    open,
    close,
    next,
    back,
    switchChapter,
    chapter,
    chapters: studyChapters,
    controls: studyControls(step),
    message,
    error,
    quiz,
    reader,
    dialog,
    text,
    pending,
    completed,
    restart: () => store(at("greet"), replay || step === "balance"),
    label:
      step === "finish" && !missing
        ? text("finishLabel")
        : step === "balance"
          ? journeyCopy[lang].finish
          : journeyCopy[lang].next,
    target:
      step === "balance"
        ? "fp"
        : "hub-" +
          (step === "plan" && empty
            ? "empty"
            : step === "finish"
              ? "addMenu"
              : step),
  };
}
export type StudyTour = ReturnType<typeof useStudyTour>;

export function SampleViewer({ tour }: { tour: StudyTour }) {
  const hub = useStudyHub();
  const { quiz, notes } = practiceFiles(tour.p);
  const none = {
    newlyEarnedCompletionFp: 0,
    newlyEarnedEffortFp: 0,
    streakWeeklyPoints: 0,
    justCompletedMaterial: false,
  };
  const noop = () => {};
  return (
    <StudyHubContext.Provider
      value={{
        ...hub,
        markMaterialOpened: noop,
        updateMcqLastIndex: noop,
        updateStudyReaderPosition: (_, index) => {
          if (tour.step === "turn" && index === 1) tour.next({ turned: true });
        },
        recordMcqAnswer: (_, id, answer) => {
          if (tour.step === "answer" && id === question.id)
            tour.next({ answer });
          return none;
        },
        submitMcqExam: () => none,
        toggleMcqFlag: () => {
          if (tour.step === "flag") tour.next({ flagged: true });
        },
        setMcqSessionMode: noop,
        setMcqShuffledOrder: noop,
        resetFileProgress: noop,
        toggleStudyPageBookmark: noop,
        markStudyPageCompleted: (_, id) => {
          if (tour.step === "mark" && id === notes.pages[1].id)
            tour.next({ marked: true });
          return none;
        },
      }}
    >
      {tour.quiz ? (
        <McqViewer
          file={quiz}
          isInToday={false}
          onBack={() => tour.next({ quizDone: true })}
        />
      ) : (
        <StudyMaterialViewer
          key={notes.lastPageIndex}
          file={notes}
          isInToday={false}
          onBack={() => tour.next({ readDone: true })}
          guide={tour}
        />
      )}
    </StudyHubContext.Provider>
  );
}
