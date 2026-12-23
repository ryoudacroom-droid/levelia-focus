"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useAuth } from "@/store/useAuthStore";
import { useGameStore } from "@/store/useGameStore";
import { useLanguage } from "@/store/useLanguageStore";
import { journeyCopy } from "@/lib/i18n";
import { AVATAR_CATALOG, isFreeAvatar, selectAvatarState } from "@/lib/avatars";
import { getGameStorageKey, getActiveStorageOwner } from "@/lib/storage";
import {
  finishDemo,
  finishStudy,
  guideTask,
  type Journey,
} from "@/lib/journey";
import { stampGameChange } from "@/lib/sync-merge";
import { supabase } from "@/lib/supabase";
import { Avatar3DViewer } from "../avatar/Avatar3DViewer";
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
  const { state, hydrateFromCloud, setActiveTaskId, pushToast } =
    useGameStore();
  const { user, openAuthModal, triggerCloudReload } = useAuth();
  const { lang, isAr, setLang } = useLanguage(),
    c = journeyCopy[lang];
  const [practice, setPractice] = useState<Journey>(
    hub ? { study: 0 } : { dashboard: "hello" },
  );
  const j = (replay ? practice : state.journey) ?? {},
    w = j.wizard,
    d = j.dashboard,
    n = j.studyHubTutorialCompleted ? 4 : (j.study ?? 0);
  const [task, setTask] = useState(""),
    [end, start] = useState(0),
    [left, tick] = useState(5),
    [failed, fail] = useState(false),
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
  const exit = () => {
    if (w && w > 1) {
      patch({ wizard: w - 1 });
      return;
    }
    if (replay) close();
    else if (!w)
      patch(
        d === "save"
          ? { dashboard: undefined }
          : { paused: hub ? "study" : "dashboard" },
      );
  };
  useEffect(() => {
    if (!end) return;
    const id = setInterval(
      () => tick(Math.max(0, Math.ceil((end - Date.now()) / 1000))),
      150,
    );
    return () => clearInterval(id);
  }, [end]);
  useEffect(() => {
    if (!end || left) return;
    start(0);
    if (replay) close();
    else if (!user) {
      const result = finishDemo(state, Date.now());
      if (result !== state) persist(result);
      else patch({ dashboard: undefined });
    }
  }, [end, left]);
  const step =
    w ??
    (hub ? n + 1 : d === "hello" ? 1 : d === "task" ? 2 : d === "demo" ? 3 : 4);
  const viewer = hub && (n === 1 || n === 3);
  const target = viewer
    ? "sample-back"
    : hub
      ? "study-samples"
      : d === "task"
        ? "daily-task"
        : d === "demo"
          ? "solo-demo"
          : null;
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
  const id = j.starter ?? "arcane_mage";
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
            {!w && (
              <div className="size-20">
                <Portrait id={hub ? "flower_girl" : "character_01"} />
              </div>
            )}
            <strong>{replay ? c.practice : "Levelia Focus"}</strong>
            <bdi>
              {step} / {w || hub ? 5 : 4}
            </bdi>
          </header>
          {w ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (w < 5) {
                  patch({ wizard: w + 1 });
                  return;
                }
                const res = selectAvatarState(state, id, Date.now());
                if (!res.ok && res.reason !== "SAME_AVATAR") return fail(true);
                persist({
                  ...res.state,
                  profile: { ...state.profile, username: j.name!.trim() },
                  journey: { goal: j.goal ?? 4, dashboard: "hello" },
                });
              }}
            >
              {w === 1 && (
                <>
                  <h2>{c.language}</h2>
                  {(["ar", "en"] as const).map((l) => (
                    <button
                      key={l}
                      type="button"
                      aria-pressed={lang === l}
                      onClick={() => setLang(l)}
                    >
                      {l === "ar" ? "العربية" : "English"}
                    </button>
                  ))}
                  <button type="button" onClick={() => openAuthModal("signin")}>
                    {c.login}
                  </button>
                </>
              )}
              {w === 2 && (
                <label>
                  {c.name}
                  <input
                    dir="auto"
                    maxLength={24}
                    required
                    value={j.name ?? ""}
                    onChange={(e) => patch({ name: e.target.value })}
                  />
                </label>
              )}
              {w === 3 && (
                <>
                  <h2>{c.starter}</h2>
                  <div className="h-44">
                    <Avatar3DViewer
                      avatarId={id}
                      boost={0}
                      className="h-full w-full"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {AVATAR_CATALOG.filter(isFreeAvatar).map((a) => (
                      <button
                        key={a.id}
                        type="button"
                        aria-pressed={id === a.id}
                        onClick={() => patch({ starter: a.id })}
                      >
                        {isAr ? a.nameAr : a.nameEn}
                      </button>
                    ))}
                  </div>
                </>
              )}
              {w === 4 && (
                <label>
                  {c.goal}
                  <input
                    type="number"
                    min={1}
                    max={24}
                    required
                    value={j.goal ?? 4}
                    onChange={(e) => patch({ goal: Number(e.target.value) })}
                  />
                </label>
              )}
              {w === 5 && <p>{c.demo}</p>}
              <button className="gold" disabled={w === 2 && !j.name?.trim()}>
                {w === 5 ? c.start : c.next}
              </button>
              {w > 1 && (
                <button type="button" onClick={() => patch({ wizard: w - 1 })}>
                  {c.back}
                </button>
              )}
            </form>
          ) : hub ? (
            <section data-tutorial-id="study-samples">
              {n === 0 && <p>{c.hub}</p>}
              {n < 4 ? (
                <button
                  className="gold"
                  onClick={() => patch({ study: n + 1 })}
                >
                  {n === 0 ? c.mcq : c.notes}
                </button>
              ) : (
                <button className="gold" disabled={busy} onClick={done}>
                  {c.finish} {!replay && c.claim}
                </button>
              )}
            </section>
          ) : (
            <>
              {d === "hello" && (
                <>
                  <h2>
                    <bdi>{state.profile.username}</bdi>
                  </h2>
                  <p>{c.hello}</p>
                  <button
                    className="gold"
                    onClick={() => patch({ dashboard: "task" })}
                  >
                    {c.next}
                  </button>
                </>
              )}
              {d === "task" && (
                <form
                  data-tutorial-id="daily-task"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!task.trim()) return;
                    if (replay) return void patch({ dashboard: "demo" });
                    const id = crypto.randomUUID();
                    if (persist(guideTask(state, task, id, Date.now())))
                      setActiveTaskId(id);
                  }}
                >
                  <label>
                    {c.task}
                    <input
                      dir="auto"
                      maxLength={120}
                      required
                      value={task}
                      onChange={(e) => setTask(e.target.value)}
                    />
                  </label>
                  <button className="gold">{c.next}</button>
                </form>
              )}
              {d === "demo" && (
                <section data-tutorial-id="solo-demo">
                  <p>{c.linked}</p>
                  <button
                    className="gold"
                    disabled={!!end}
                    onClick={() => {
                      if (!replay) setActiveTaskId(j.taskId ?? null);
                      tick(5);
                      start(Date.now() + 5000);
                    }}
                  >
                    {end ? <bdi>00:0{left}</bdi> : c.demo}
                  </button>
                </section>
              )}
              {d === "save" && (
                <>
                  <h2>{c.win}</h2>
                  <p>{c.bonus}</p>
                  <button
                    className="gold"
                    onClick={() => {
                      if (patch({ dashboard: undefined }))
                        openAuthModal("signup");
                    }}
                  >
                    {c.save}
                  </button>
                  <button onClick={exit}>{c.guest}</button>
                </>
              )}
            </>
          )}
          {!w && d !== "save" && <button onClick={exit}>{c.pause}</button>}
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
