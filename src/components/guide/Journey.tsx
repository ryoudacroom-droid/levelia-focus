"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useAuth } from "@/store/useAuthStore";
import { useGameStore } from "@/store/useGameStore";
import { useLanguage } from "@/store/useLanguageStore";
import { journeyCopy } from "@/lib/i18n";
import { getGameStorageKey, getActiveStorageOwner } from "@/lib/storage";
import { finishStudy, type Journey } from "@/lib/journey";
import { stampGameChange } from "@/lib/sync-merge";
import { supabase } from "@/lib/supabase";
import { Portrait } from "../avatar/Portrait";
import { StudyHubContext, useStudyHub } from "@/store/useStudyHubStore";
import type { McqFileRecord, StudyMaterialFileRecord } from "@/types/study";
import { McqViewer } from "../study/McqViewer";
import { StudyMaterialViewer } from "../study/StudyMaterialViewer";
import {
  SAMPLE_MCQ_KEY,
  SAMPLE_MCQ_PACK,
  SAMPLE_STUDY_KEY,
  SAMPLE_STUDY_MATERIAL_PACK,
} from "@/lib/study-samples";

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
export function JourneyGuide({
  hub,
  replay,
  close,
}: {
  hub: boolean;
  replay: boolean;
  close: () => void;
}) {
  const { state, hydrateFromCloud, pushToast } = useGameStore();
  const { user, triggerCloudReload } = useAuth();
  const { lang } = useLanguage(),
    c = journeyCopy[lang];
  const [practice, setPractice] = useState<Journey>({ study: 0 });
  const j = (replay ? practice : state.journey) ?? {},
    n = j.studyHubTutorialCompleted ? 4 : (j.study ?? 0);
  const [failed, fail] = useState(false),
    [busy, wait] = useState(false);
  const uid = user?.id ?? "guest";
  const persist = (next: typeof state) => {
    try {
      if (getActiveStorageOwner() !== uid) throw Error();
      const stamped = stampGameChange(state, next, Date.now());
      localStorage.setItem(getGameStorageKey(uid), JSON.stringify(stamped));
      hydrateFromCloud(stamped, uid);
      fail(false);
      return true;
    } catch {
      fail(true);
      return false;
    }
  };
  const patch = (p: Journey) => {
    if (replay) {
      setPractice({ ...j, ...p });
      return true;
    }
    return persist({ ...state, journey: { ...j, ...p } });
  };
  const exit = () => (replay ? close() : patch({ paused: "study" }));
  const step = n + 1;
  const viewer = n === 1 || n === 3;
  const target = viewer ? "sample-back" : "study-samples";
  const [missing, markMissing] = useState(false),
    [attempt, retry] = useState(0);
  useEffect(() => {
    if (!target) return;
    let frame = 0,
      count = 0,
      prior = -1,
      observer: ResizeObserver | undefined;
    const seek = () => {
      const el = document.querySelector<HTMLElement>(
        '[data-tutorial-id="' + target + '"]',
      );
      if (++count > 120) {
        markMissing(true);
        return;
      }
      if (!el?.offsetHeight || prior !== el.offsetHeight) {
        prior = el?.offsetHeight ?? -1;
        frame = requestAnimationFrame(seek);
        return;
      }
      const align = () =>
        el.scrollIntoView({ block: "center", behavior: "instant" });
      align();
      (el.matches("button")
        ? el
        : el.querySelector<HTMLElement>("input,button")
      )?.focus({ preventScroll: true });
      observer = new ResizeObserver(align);
      observer.observe(el);
      window.visualViewport?.addEventListener("resize", align);
      cleanup = () =>
        window.visualViewport?.removeEventListener("resize", align);
    };
    let cleanup = () => {};
    frame = requestAnimationFrame(seek);
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      cleanup();
    };
  }, [target, attempt, step]);
  const back = () => patch({ study: n + 1 });
  const done = async () => {
    if (replay) return close();
    if (busy) return;
    const next = finishStudy(state, !user);
    if (!persist(next)) return;
    if (!user) {
      pushToast({ title: c.won, tone: "info" });
      return;
    }
    wait(true);
    try {
      const res = await supabase!.rpc("claim_journey", {
        event_key: "study.v1",
        finish_study: true,
      });
      if (res.error || !res.data) throw Error();
      triggerCloudReload();
      pushToast({ title: c.won, tone: "info" });
    } catch {
      if (getActiveStorageOwner() === uid)
        persist({ ...next, journey: { ...next.journey, claim: "failed" } });
      fail(true);
    } finally {
      wait(false);
    }
  };
  return (
    <Sheet key={String(viewer)} wide={viewer} exit={exit}>
      {viewer ? (
        <>
          <button data-tutorial-id="sample-back" onClick={back}>
            {n === 1 ? c.back : c.next}
          </button>
          <SampleViewer quiz={n === 1} back={back} />
        </>
      ) : (
        <>
          <header className="flex items-center justify-between gap-3 text-accent-primary">
            {hub && (
              <div className="size-20">
                <Portrait id="flower_girl" />
              </div>
            )}
            <strong>{replay ? c.practice : "Levelia Focus"}</strong>
            <bdi>{step} / 5</bdi>
          </header>
          <section data-tutorial-id="study-samples">
            {n === 0 && <p>{c.hub}</p>}
            {n < 4 ? (
              <button className="gold" onClick={() => patch({ study: n + 1 })}>
                {n === 0 ? c.mcq : c.notes}
              </button>
            ) : (
              <button className="gold" disabled={busy} onClick={done}>
                {c.finish} {!replay && c.claim}
              </button>
            )}
          </section>
          <button onClick={exit}>{c.pause}</button>
        </>
      )}
      {missing && (
        <>
          <button
            onClick={() => {
              markMissing(false);
              retry(attempt + 1);
            }}
          >
            {c.retry}
          </button>
          <button onClick={exit}>{c.pause}</button>
        </>
      )}
      {failed && <p role="alert">{c.failed}</p>}
    </Sheet>
  );
}

// Keep the readers interactive while isolating every progress and reward callback.
function SampleViewer({ quiz, back }: { quiz: boolean; back: () => void }) {
  const hub = useStudyHub();
  const base = { folderId: null, createdAt: 0, targetDate: null };
  const initial: McqFileRecord = {
    ...base,
    ...SAMPLE_MCQ_PACK,
    id: "guide:" + SAMPLE_MCQ_KEY,
    type: "mcq",
    sampleKey: SAMPLE_MCQ_KEY,
    attempts: {},
  };
  const [mcq, setMcq] = useState(initial);
  const [notes, setNotes] = useState<StudyMaterialFileRecord>({
    ...base,
    ...SAMPLE_STUDY_MATERIAL_PACK,
    id: "guide:" + SAMPLE_STUDY_KEY,
    type: "study",
    sampleKey: SAMPLE_STUDY_KEY,
    completedPageIds: [],
  });
  const none = {
    newlyEarnedCompletionFp: 0,
    newlyEarnedEffortFp: 0,
    streakWeeklyPoints: 0,
    justCompletedMaterial: false,
  };
  const toggle = (keys: string[] = [], id: string) =>
    keys.includes(id) ? keys.filter((k) => k !== id) : [...keys, id];
  return (
    <StudyHubContext.Provider
      value={{
        ...hub,
        markMaterialOpened: () => {},
        updateMcqLastIndex: () => {},
        updateStudyReaderPosition: () => {},
        recordMcqAnswer: (_, question, index) => {
          setMcq((f) => ({
            ...f,
            attempts: { ...f.attempts, [question]: index },
          }));
          return none;
        },
        submitMcqExam: () => {
          setMcq((f) => ({ ...f, examSubmitted: true }));
          return none;
        },
        toggleMcqFlag: (_, id) =>
          setMcq((f) => ({
            ...f,
            flaggedQuestionIds: toggle(f.flaggedQuestionIds, id),
          })),
        setMcqSessionMode: (_, mcqMode) => setMcq((f) => ({ ...f, mcqMode })),
        setMcqShuffledOrder: (_, shuffledOrder) =>
          setMcq((f) => ({ ...f, shuffledOrder })),
        resetFileProgress: () => setMcq(initial),
        toggleStudyPageBookmark: (_, id) =>
          setNotes((f) => ({
            ...f,
            bookmarkedPageIds: toggle(f.bookmarkedPageIds, id),
          })),
        markStudyPageCompleted: (_, id) => {
          setNotes((f) => ({
            ...f,
            completedPageIds: Array.from(new Set([...f.completedPageIds, id])),
          }));
          return none;
        },
      }}
    >
      {quiz ? (
        <McqViewer file={mcq} isInToday={false} onBack={back} />
      ) : (
        <StudyMaterialViewer file={notes} isInToday={false} onBack={back} />
      )}
    </StudyHubContext.Provider>
  );
}
