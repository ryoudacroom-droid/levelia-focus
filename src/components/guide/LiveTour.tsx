"use client";
import {
  createContext,
  useContext,
  useState,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
} from "react";
import { useGameStore } from "@/store/useGameStore";
import { useAuth } from "@/store/useAuthStore";
import { useLanguage } from "@/store/useLanguageStore";
import { journeyCopy, liveCopy } from "@/lib/i18n";
import { AVATAR_CATALOG, getAvatarById, isFreeAvatar, selectAvatarState } from "@/lib/avatars";
import { localStorageAdapter, getActiveStorageOwner } from "@/lib/storage";
import { finishDemo, guideTask, type Journey } from "@/lib/journey";
import { stampGameChange } from "@/lib/sync-merge";
import {
  EXP_PER_LEVEL,
  MIN_FOCUS_MINUTES,
  DAILY_GENERAL_EXP_CAP,
  SEASON_EXP_MULTIPLIER,
  FIRST_FOCUS_XP,
  MINUTES_PER_XP,
} from "@/lib/rpg-engine";
import { DEEP_FOCUS_GRACE_MS } from "@/lib/timer-persistence";
import { Portrait } from "../avatar/Portrait";

import {
  tourControls,
  chapters,
  steps,
  checkpoint,
  resume,
  previous,
  jump,
} from "@/lib/tour-chapters";

const targets: Record<string, string> = {
  pause: "start",

  taskInfo: "open",
};
const find = (s: string) =>
  Array.from(
    document.querySelectorAll<HTMLElement>(
      '[data-tutorial-id="' + (targets[s] ?? s) + '"]',
    ),
  ).find((el) => el.offsetWidth && el.offsetHeight);
export function useLiveTour(
  enabled: boolean,
  replay: boolean,
  endReplay: () => void,
  startReplay: () => void,
) {
  const { user } = useAuth(),
    { state, hydrateFromCloud, todayLog, setActiveTaskId } = useGameStore();
  const { lang, isAr } = useLanguage(),
    c = journeyCopy[lang];
  const [practice, set] = useState<Journey>({ tour: "name" }),
    [error, fail] = useState(false);
  const j = (replay ? practice : state.journey) ?? {};
  const legacy = j.wizard
    ? "intro"
    : j.dashboard === "save"
      ? "save"
      : j.dashboard === "demo"
        ? "timer"
        : j.dashboard
          ? "name"
          : "";
  const practiceKey =
    "levelia_tour_practice:" + (user?.id ?? state.profile.createdAt);
  const current = resume(j) ?? legacy;
  const hasTask =
    !!j.taskId &&
    (replay ||
      Object.values(state.tasksByDate).some((tasks) =>
        tasks.some((t) => t.id === j.taskId && !t.completed),
      ));
  const step =
    !enabled || (!replay && user) || j.checkpoint?.paused
      ? ""
      : !replay &&
          (j.dashboardTutorialCompleted || j.events?.includes("dashboard.v1"))
        ? current === "save"
          ? "save"
          : ""
        : !hasTask &&
            ["check", "link", "start", "pause", "award"].includes(current)
          ? "open"
          : current === "award"
            ? "start"
            : steps.includes(current) || ["intro", "save", ""].includes(current)
              ? current
              : "name";
  const [beat, show] = useState(true);
  const i = steps.indexOf(step);
  useLayoutEffect(() => {
    if (!beat && step === "name" && innerWidth < 1024)
      find("name")?.scrollIntoView({ block: "center", behavior: "instant" });
  }, [beat, step]);
  function save(p: Journey, game = state) {
    if ("tour" in p)
      p = { ...p, checkpoint: p.tour ? checkpoint(p.tour) : undefined };
    try {
      if (replay) {
        const updated = { ...j, ...p };
        localStorage.setItem(practiceKey, JSON.stringify(updated));
        set(updated);
        fail(false);
        return true;
      }
      const uid = user?.id ?? "guest";
      if (getActiveStorageOwner() !== uid) throw Error();
      const next = stampGameChange(
        state,
        {
          ...game,
          journey: {
            ...game.journey,
            wizard: undefined,
            dashboard: undefined,
            ...p,
          },
        },
        Date.now(),
      );
      if (!localStorageAdapter.save(next, uid)) throw Error();
      hydrateFromCloud(next, uid);
      fail(false);
      return true;
    } catch {
      fail(true);
      return false;
    }
  }
  function go(tour: string, p: Journey = {}) {
    return save({ ...p, tour });
  }
  function close() {
    if (save({ checkpoint: checkpoint(step, true) }) && replay) endReplay();
  }
  function open() {
    if (!user && j.checkpoint?.paused && !j.dashboardTutorialCompleted)
      return void go(current);
    try {
      const stored: Journey = JSON.parse(
        localStorage.getItem(practiceKey) ?? "{}",
      );
      const tour = resume(stored) ?? "name";
      set({ ...stored, tour, checkpoint: checkpoint(tour) });
      startReplay();
    } catch {
      fail(true);
    }
  }
  function finishReplay() {
    localStorage.removeItem(practiceKey);
    endReplay();
  }
  function switchChapter(id: string) {
    save(jump(j, id, replay));
  }
  function back() {
    const prev = previous(step, j);
    if (prev) go(prev);
  }
  function next() {
    if (step === "leaderboard")
      return replay ? finishReplay() : void go(j.navigationReturn ?? "name");
    if (step === "timer" && !hasTask) return void go("open");
    if (step === "open")
      return void (hasTask
        ? go("list")
        : go("field", { taskId: undefined, linkedTaskId: undefined }));
    if (step === "link") return void go("start", { linkedTaskId: j.taskId });
    if (step !== "pause") go(steps[i + 1]);
  }
  function completeDemo(elapsed: number) {
    if (replay) return finishReplay();
    const result = finishDemo(state, Date.now(), elapsed, replay);
    if (result === state) {
      if (state.general.level > 1 || state.general.boost)
        go("save", { dashboardTutorialCompleted: true });
      else go("link");
      return;
    }
    if (save({ tour: "save" }, result))
      window.scrollTo({ top: 0, behavior: "instant" });
  }
  function create() {
    if (step !== "add" || !j.draft?.trim() || j.taskId) return;
    const id = crypto.randomUUID();
    const game = guideTask({ ...state, journey: j }, j.draft, id, Date.now());
    if (game.journey?.taskId === id)
      save({ ...j, taskId: id, tour: "list" }, game);
  }
  const values: Record<string, string | number> = {
    name: state.profile.username,
    level: state.general.level,
    xp: EXP_PER_LEVEL - state.general.exp,
    earned: todayLog.generalExpEarned,
    cap: DAILY_GENERAL_EXP_CAP,
    mult: SEASON_EXP_MULTIPLIER,
    fp: state.focusPoints ?? 0,
    min: MIN_FOCUS_MINUTES,
    bonus: FIRST_FOCUS_XP,
    unit: MINUTES_PER_XP,
    minutes: todayLog.focusedMinutes,
    grace: DEEP_FOCUS_GRACE_MS / 1000,
    days: state.streaks.pomodoro.current,
  };
  const copy = (key: string) =>
    liveCopy[key as keyof typeof liveCopy]?.[isAr ? 1 : 0].replace(
      /\{(\w+)\}/g,
      (_, k) => "⁨" + values[k] + "⁩",
    );
  const active = i >= 0;
  const taskTab =
    (i >= steps.indexOf("field") && i <= steps.indexOf("check")) ||
    step === "link";
  const demo = ["timer", "start", "pause"].includes(step);
  useEffect(() => {
    if (!beat) {
      const id = setTimeout(() => show(true), 1050);
      return () => clearTimeout(id);
    }
  }, [beat]);
  useEffect(() => {
    if (!replay && j.taskId && j.linkedTaskId === j.taskId && demo)
      setActiveTaskId(j.taskId);
  }, [demo, j.taskId, j.linkedTaskId, replay, setActiveTaskId]);
  return {
    step,
    j,
    active,
    taskTab,
    demo,
    c,
    copy,
    hasTask,
    save,
    go,
    next,
    create,
    open,
    back,
    switchChapter,
    completeDemo,
    replay,
    error,
    close,
    beat,
    show,
    state,
    i,
  };
}
export const TourContext = createContext<ReturnType<typeof useLiveTour> | null>(
  null,
);
export const useTour = () => useContext(TourContext)!;
export function Welcome() {
  const { step, j, state, c, copy, save, show, error } = useTour(),
    { lang, setLang } = useLanguage(),
    { openAuthModal } = useAuth();
  const [name, set] = useState(j.name ?? "");
  if (step === "save")
    return (
      <section className="welcome">
        {j.events?.includes("dashboard.v1") && (
          <h2
            role="status"
            className="tour-win text-xl font-bold text-accent-primary"
          >
            ★ {c.win}
          </h2>
        )}
        <strong>{c.save}</strong>
        <p>{c.bonus}</p>
        <button
          onClick={() => {
            if (save({ tour: undefined })) openAuthModal("signup");
          }}
        >
          {c.save}
        </button>
        <button onClick={() => save({ tour: undefined })}>{c.guest}</button>
      </section>
    );
  if (step !== "intro") return null;
  return (
    <form
      className="welcome"
      onSubmit={(e) => {
        e.preventDefault();
        if (
          name.trim() &&
          save(
            { tour: "name", name: undefined },
            { ...state, profile: { ...state.profile, username: name.trim() } },
          )
        )
          show(false);
      }}
    >
      <div className="flex justify-between">
        <div className="size-14">
          <Portrait id="character_01" />
        </div>
        <div>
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
        </div>
      </div>
      <label htmlFor="first-name">{copy("intro")}</label>
      <div className="flex gap-2">
        <input
          id="first-name"
          className="min-w-0 flex-1 rounded-xl bg-background p-3"
          required
          dir="auto"
          maxLength={24}
          value={name}
          onChange={(e) => set(e.target.value)}
        />
        <button disabled={!name.trim()}>{c.next}</button>
      </div>
      <button type="button" onClick={() => openAuthModal("signin")}>
        {c.login}
      </button>
      {error && <p role="alert">{c.failed}</p>}
    </form>
  );
}
export function Goal() {
  const { step, j, save, c, copy } = useTour(),
    { todayLog } = useGameStore();
  const [goal, set] = useState(j.goal ?? 4);
  const source = String(j.goal) + "/" + (step === "goal");
  const [previousSource, remember] = useState(source);
  if (previousSource !== source) {
    remember(source);
    set(j.goal ?? 4);
  }
  return (
    <form
      data-tutorial-id="goalInfo"
      className="flex flex-wrap items-center gap-1"
      onSubmit={(e) => {
        e.preventDefault();
        save({ goal, ...(step === "goal" ? { tour: "focus" } : {}) });
      }}
    >
      <bdi dir="ltr">
        {todayLog.pomodoroSessions} / {j.goal ?? 4}
      </bdi>
      <span data-tutorial-id="goal" className="inline-flex items-center gap-1">
        <input
          aria-label={c.goal}
          className="w-14 rounded-lg bg-surface p-2"
          required
          type="number"
          min="1"
          max="24"
          value={goal || ""}
          onChange={(e) => set(+e.target.value)}
        />
        <button className="rounded-lg bg-surface-elevated p-2">
          {copy("set")}
        </button>
      </span>
    </form>
  );
}
// Keep the label on screen while its arrow stays aligned with the control.
function placeCue(
  node: HTMLElement,
  rect: DOMRect,
  card: DOMRect,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  const width = node.offsetWidth,
    height = node.offsetHeight,
    gap = 31;
  const cx = rect.left + rect.width / 2,
    cy = rect.top + rect.height / 2;
  const left = Math.max(x + 10, Math.min(cx - width / 2, x + w - width - 10));
  const top = Math.max(y + 10, Math.min(cy - height / 2, y + h - height - 10));
  const candidates: [string, number, number, number][] = [
    ["down", left, rect.top - gap - height, cx - left],
    ["up", left, rect.bottom + gap, cx - left],
    ["right", rect.left - gap - width, top, cy - top],
    ["left", rect.right + gap, top, cy - top],
  ];
  for (const [direction, l, t, anchor] of candidates) {
    if (
      l < x + 8 ||
      t < y + 8 ||
      l + width > x + w - 8 ||
      t + height > y + h - 8
    )
      continue;
    if (
      l < card.right + 8 &&
      l + width > card.left - 8 &&
      t < card.bottom + 8 &&
      t + height > card.top - 8
    )
      continue;
    node.dataset.direction = direction;
    node.style.setProperty("--anchor", anchor + "px");
    Object.assign(node.style, {
      left: l + "px",
      top: t + "px",
      visibility: "visible",
    });
    return;
  }
  node.style.visibility = "hidden";
}
import type { StudyTour } from "./Journey";
export function Coach({ study }: { study?: StudyTour }) {
  const dashboard = useTour();
  const {
    beat,
    back: dashboardBack,
    switchChapter: dashboardSwitch,
    next: dashboardNext,
    close: dashboardClose,
    c,
    j,
    error,
    replay,
    save,
    copy,
    hasTask,
    state,
  } = dashboard;
  const step = study?.step ?? dashboard.step,
    active = study?.active ?? dashboard.active,
    canGoBack = study ? study.step !== "greet" : dashboard.i > 0;
  const previousStep = study?.back ?? dashboardBack,
    next = study?.next ?? dashboardNext,
    close = study?.close ?? dashboardClose,
    switchChapter = study?.switchChapter ?? dashboardSwitch;
  const groups = study?.chapters ?? chapters;
  const { isAr } = useLanguage();
  const box = useRef<HTMLDivElement>(null),
    arrow = useRef<HTMLSpanElement>(null);
  const [missingStep, miss] = useState<string | null>(null),
    [attempt, retry] = useState(0);
  const [avatar, pick] = useState(() => {
    const item = getAvatarById(state.avatar?.selectedId);
    return isFreeAvatar(item) ? item.id : getAvatarById(null).id;
  });
  const spot = useRef<HTMLDivElement>(null);
  const saved =
    !!j.taskId && ["field", "priority", "estimate", "add"].includes(step);
  const { cue, showBack, showNext } =
    study?.controls ?? tourControls(step, saved);
  const isStudy = Boolean(study);
  const studyTarget = study?.target;
  const shown = active && (isStudy || beat);
  const missing = missingStep === step;
  const backFromKeyboard = useEffectEvent(previousStep);
  useLayoutEffect(() => {
    // The guest welcome form is inline. Only a guided step owns page input.
    if (!active) return;
    let target: HTMLElement | undefined,
      id = 0,
      tries = 0,
      scrollTimer = 0;
    const schedule = () => {
      cancelAnimationFrame(id);
      id = requestAnimationFrame(update);
    };
    const observer = new ResizeObserver(schedule);
    function allowed(e: Event) {
      const el = e.target as HTMLElement;
      if (
        box.current?.contains(el) ||
        el.closest?.(".welcome") ||
        (cue && target?.contains(el))
      )
        return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (cue && e.type === "click") {
        for (const node of [spot.current, arrow.current]) {
          node?.animate(
            [
              { outline: "0 solid transparent" },
              { outline: "4px solid #fff1b8" },
              { outline: "0 solid transparent" },
            ],
            { duration: 420 },
          );
        }
      }
    }
    function back(e: Event) {
      const el = document.activeElement;
      if (el instanceof HTMLInputElement) {
        el.blur();
        e.preventDefault();
        return;
      }
      if (!canGoBack) return;
      e.preventDefault();
      backFromKeyboard();
    }
    function keys(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.stopImmediatePropagation();
        return back(e);
      }
      if (e.key !== "Tab") return;
      const nodes = Array.from(
        document.querySelectorAll<HTMLElement>(
          ".welcome input,.welcome button,.coach button,.coach select,.coach input",
        ),
      );
      if (cue && target)
        nodes.unshift(
          ...(target.matches("input,button")
            ? [target]
            : Array.from(target.querySelectorAll<HTMLElement>("input,button"))),
        );
      const list = nodes.filter(
        (x) => !x.matches(":disabled") && x.offsetWidth,
      );
      if (list.length) {
        e.preventDefault();
        list[
          (list.indexOf(document.activeElement as HTMLElement) +
            (e.shiftKey ? -1 : 1) +
            list.length) %
            list.length
        ].focus();
      }
    }
    document.addEventListener("click", allowed, true);
    document.addEventListener("pointerdown", allowed, true);
    document.addEventListener("keydown", keys, true);
    window.addEventListener("tour-back", back);
    const update = () => {
      if (!shown || !box.current) return;
      const el = find(studyTarget ?? step),
        b = box.current;
      if (!el) {
        if (++tries < (isStudy ? 120 : 12)) {
          id = requestAnimationFrame(update);
          return;
        }
        target?.removeAttribute("data-pointed");
        target = undefined;
        miss(step);
        b.style.visibility = "visible";
        b.style.top = "15px";
        b.style.left = "12px";
        return;
      }
      if (!target) miss(null);
      const vv = window.visualViewport,
        H = vv?.height ?? innerHeight,
        W = vv?.width ?? innerWidth,
        Y = vv?.offsetTop ?? 0,
        X = vv?.offsetLeft ?? 0;
      if (el !== target) {
        target?.removeAttribute("data-pointed");
        target = el;
        const panel = el.closest<HTMLElement>("[data-guide-scroll]");
        if (panel) {
          const control = el.getBoundingClientRect(),
            area = panel.getBoundingClientRect();
          panel.scrollBy({
            top: control.top - area.top + (control.height - area.height) / 2,
            behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
              ? "instant"
              : "smooth",
          });
        }
        if (
          !el.closest("nav,header.sticky,aside,footer,[role=dialog]") &&
          (cue ||
            el.getBoundingClientRect().top < 70 ||
            el.getBoundingClientRect().bottom > Y + H - 80)
        ) {
          const reduced = matchMedia(
            "(prefers-reduced-motion: reduce)",
          ).matches;
          el.scrollIntoView({
            behavior: reduced ? "instant" : "smooth",
            block: "center",
          });
          scrollTimer = window.setTimeout(
            () => {
              scrollTimer = 0;
              schedule();
            },
            reduced ? 0 : 550,
          );
        }
        el.dataset.pointed = "true";
        observer.observe(el);
        observer.observe(b);
        if (arrow.current) observer.observe(arrow.current);
        observer.observe(document.body);
        if (cue && el.matches("input,button"))
          el.focus({ preventScroll: true });
        else b.focus({ preventScroll: true });
      }
      let rect = el.getBoundingClientRect();
      const bottom = Y + H - (innerWidth < 1024 && H > 480 ? 80 : 12),
        top = Y + 68;
      const narrow = W < 700;
      const gap = cue ? 66 : 26;
      const side =
        !narrow &&
        Math.max(rect.left - X, W + X - rect.right) > b.offsetWidth + gap + 8;
      const above = rect.top - Y > Y + H - rect.bottom;
      // Leave room for tall targets (e.g. a multi-line quiz explanation)
      // between the coach and the sticky navigation on short screens.
      const available = H - rect.height - (cue ? 112 : 44);
      const oppositeInset = above ? Y + H - bottom : top - Y;
      b.style.maxHeight =
        Math.max(90, Math.min(H * 0.48, available,
          side ? Infinity : H - rect.height - oppositeInset - 36)) +
        "px";
      const bh = b.offsetHeight,
        bw = b.offsetWidth;
      const y = side
        ? Math.min(
            Y + H - bh - 12,
            Math.max(Y + 12, rect.top + (rect.height - bh) / 2),
          )
        : above
          ? Y + 12
          : Y + H - bh - 12;
      const left = side
        ? rect.left - X > bw + gap + 8
          ? rect.left - bw - gap
          : rect.right + gap
        : X + (W - bw) / 2;
      const fixed = el.closest("nav,header.sticky,aside,footer,[role=dialog]");
      if (!fixed && !scrollTimer) {
        const min = side || !above ? top : Math.max(top, y + bh + 22),
          max = side || above ? bottom : Math.min(bottom, y - 22);
        if (
          rect.height <= max - min &&
          (rect.top < min - 1 || rect.bottom > max + 1)
        ) {
          window.scrollBy({
            top: rect.top + rect.height / 2 - (max + min) / 2,
            behavior: "instant",
          });
          rect = el.getBoundingClientRect();
        }
      }
      Object.assign(b.style, {
        top: y + "px",
        left: left + "px",
        visibility: "visible",
      });
      if (spot.current)
        Object.assign(spot.current.style, {
          top: rect.top - 3 + "px",
          left: rect.left - 3 + "px",
          width: rect.width + 6 + "px",
          height: rect.height + 6 + "px",
        });
      if (arrow.current && cue)
        placeCue(arrow.current, rect, b.getBoundingClientRect(), X, Y, W, H);
      else if (arrow.current) {
        const right = left > rect.right;
        Object.assign(arrow.current.style, {
          left:
            (side
              ? right
                ? rect.right + 4
                : rect.left - 20
              : rect.left + rect.width / 2 - 8) + "px",
          top:
            (side
              ? rect.top + rect.height / 2 - 8
              : above
                ? rect.top - 20
                : rect.bottom + 4) + "px",
          transform:
            "rotate(" + (side ? (right ? 90 : -90) : above ? 180 : 0) + "deg)",
        });
      }
    };
    const mutations = new MutationObserver(schedule);
    mutations.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["class", "hidden", "data-tutorial-id"],
    });
    const viewport = window.visualViewport;
    window.addEventListener("resize", schedule);
    window.addEventListener("scroll", schedule, true);
    viewport?.addEventListener("resize", schedule);
    viewport?.addEventListener("scroll", schedule);
    document.fonts.addEventListener("loadingdone", schedule);
    update();
    // The app shell collapses its sidebar after a viewer mounts. That can move a target without resizing it.
    const settle = isStudy ? window.setTimeout(schedule, 350) : undefined;
    return () => {
      window.clearTimeout(settle);
      cancelAnimationFrame(id);
      window.clearTimeout(scrollTimer);
      mutations.disconnect();
      observer.disconnect();
      window.removeEventListener("resize", schedule);
      window.removeEventListener("scroll", schedule, true);
      viewport?.removeEventListener("resize", schedule);
      viewport?.removeEventListener("scroll", schedule);
      document.fonts.removeEventListener("loadingdone", schedule);
      target?.removeAttribute("data-pointed");
      document.removeEventListener("click", allowed, true);
      document.removeEventListener("pointerdown", allowed, true);
      document.removeEventListener("keydown", keys, true);
      window.removeEventListener("tour-back", back);
    };
  }, [active, step, shown, attempt, cue, isAr, isStudy, studyTarget, canGoBack]);
  if (!shown) return null;
  const choice = step === "avatars";
  const chapterIndex = groups.findIndex((ch) => ch.steps.includes(step)),
    chapter = groups[chapterIndex],
    total =
      study || replay || chapter.id === "navigation"
        ? chapters.length
        : chapters.length - 1;
  const title = isAr ? chapter.ar : chapter.en;
  return (
    <>
      <div ref={spot} aria-hidden className="tour-spot" data-action={cue} />
      <span
        key={step + "-arrow"}
        ref={arrow}
        aria-hidden
        className={cue ? "tour-cue" : "tour-pointer"}
      >
        {cue ? copy(cue) : "▲"}
      </span>
      <div
        key={step}
        ref={box}
        className="coach"
        data-action={cue}
        role="region"
        aria-live="polite"
        tabIndex={-1}
      >
        <div className="flex items-start gap-2">
          <div className="size-12 shrink-0">
            <Portrait id={study ? "flower_girl" : "character_01"} />
          </div>
          <div>
            <div className="text-xs text-accent-primary">
              {isAr ? "المرحلة" : "Phase"} {chapterIndex + 1}{" "}
              {isAr ? "من" : "of"} {total} · {title} •{" "}
              <bdi dir="ltr">
                {study
                  ? study.chapter.beats.findIndex((b) => b.includes(step)) + 1
                  : chapter.steps.indexOf(step) + 1}
                /{study ? study.chapter.beats.length : chapter.steps.length}
              </bdi>
              <div className="my-1 flex gap-1" aria-hidden>
                {groups.slice(0, total).map((ch) => (
                  <span
                    key={ch.id}
                    className={
                      "h-1 w-5 rounded-full " +
                      (ch === chapter ? "bg-accent-primary" : "bg-white/20")
                    }
                  />
                ))}
              </div>
            </div>
            <p>
              {study
                ? study.message
                : saved
                  ? copy("savedTask")
                  : copy(step === "timer" && !hasTask ? "needTask" : step)}
            </p>
          </div>
        </div>
        {(study?.error ?? error) && <p role="alert">{c.failed}</p>}
        {missing ? (
          <>
            <button
              onClick={() => {
                miss(null);
                retry(attempt + 1);
              }}
            >
              {c.retry}
            </button>
            <button onClick={() => location.reload()}>{copy("reload")}</button>
          </>
        ) : (
          <>
            {choice && (
              <select
                aria-label={copy("choose")}
                value={avatar}
                onChange={(e) => pick(e.target.value)}
              >
                {AVATAR_CATALOG.filter(isFreeAvatar).map((a) => (
                  <option key={a.id} value={a.id}>
                    {isAr ? a.nameAr : a.nameEn}
                  </option>
                ))}
              </select>
            )}
            {showNext && (
              <button
                disabled={!saved && step === "field" && !j.draft?.trim()}
                onClick={() => {
                  if (choice) {
                    const result = selectAvatarState(state, avatar, Date.now());
                    if (replay || result.ok || result.reason === "SAME_AVATAR")
                      save({ tour: "taskInfo" }, result.state);
                  } else next();
                }}
              >
                {study
                  ? study.label
                  : choice
                    ? copy("choose")
                    : step === "leaderboard"
                      ? replay
                        ? c.finish
                        : c.resume
                      : c.next}
              </button>
            )}
          </>
        )}
        {showBack && (
          <button onClick={previousStep}>{isAr ? "السابق" : c.back}</button>
        )}
        <button className="tour-close" onClick={close}>
          {c.close}
        </button>
        <div className="clear-both flex items-center justify-between">
          <select
            aria-label={copy("chapters")}
            value=""
            onChange={(e) => switchChapter(e.target.value)}
          >
            <option value="" disabled>
              {copy("chapters")}
            </option>
            {groups.map((ch) => (
              <option key={ch.id} value={ch.id}>
                {isAr ? ch.ar : ch.en}
              </option>
            ))}
          </select>
          <button
            className="restart"
            onClick={() =>
              study ? study.restart() : switchChapter("character")
            }
          >
            {copy("restart")}
          </button>
        </div>
      </div>
    </>
  );
}
