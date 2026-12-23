"use client";
import {
  createContext,
  useContext,
  useState,
  useEffect,
  useLayoutEffect,
  useRef,
} from "react";
import { useGameStore } from "@/store/useGameStore";
import { useAuth } from "@/store/useAuthStore";
import { useLanguage } from "@/store/useLanguageStore";
import { journeyCopy, liveCopy } from "@/lib/i18n";
import { AVATAR_CATALOG, isFreeAvatar, selectAvatarState } from "@/lib/avatars";
import { getGameStorageKey, getActiveStorageOwner } from "@/lib/storage";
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

const steps: string[] =
  "name character avatars frame title aura power level xp daily season clock fp inbox account stars pomodoro tasks studyHub history open field priority estimate add list matrix archive check link solo group focus rest preset custom streak bank minutes goal deep notifications mute settings reset study-hub top-up season-crates leaderboard timer start pause award wonLevel wonStreak wonFP".split(
    " ",
  );
const actions = [
  "intro",
  "avatars",
  "open",
  "field",
  "priority",
  "estimate",
  "add",
  "link",
  "goal",
  "start",
  "pause",
];
const targets: Record<string, string> = {
  pause: "start",
  award: "xp",
  wonLevel: "level",
  wonStreak: "streak",
  wonFP: "fp",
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
  close: () => void,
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
  const step = enabled && (replay || !user) ? (j.tour ?? legacy) : "";
  const [beat, show] = useState(true);
  const i = steps.indexOf(step);
  useEffect(() => {
    if (!replay) set({ tour: "name" });
  }, [replay]);
  useLayoutEffect(() => {
    if (!beat && step === "name" && innerWidth < 1024)
      find("name")?.scrollIntoView({ block: "center", behavior: "instant" });
  }, [beat, step]);
  function save(p: Journey, game = state) {
    if (replay) {
      set({ ...j, ...p });
      return true;
    }
    try {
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
      localStorage.setItem(getGameStorageKey(uid), JSON.stringify(next));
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
  function next() {
    if (step === "wonFP") {
      if (replay) return close();
      document
        .querySelector(".dashboard")
        ?.scrollIntoView({ block: "start", behavior: "instant" });
      go("save", { dashboardTutorialCompleted: true });
      return;
    }
    if (step === "award" && !replay) {
      const result = finishDemo(state, Date.now());
      if (
        save({ tour: "wonLevel" }, result) &&
        result !== state &&
        !matchMedia("(prefers-reduced-motion: reduce)").matches
      ) {
        const start = (state.general.exp / EXP_PER_LEVEL) * 100 + "%";
        find("xp")?.firstElementChild?.animate(
          [{ width: start }, { width: "100%", offset: 0.7 }, { width: "0%" }],
          { duration: 700, easing: "ease-out" },
        );
      }
      return;
    }
    if (step === "open" && j.taskId) return void go("list");
    go(steps[i + 1]);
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
  const taskTab = i >= steps.indexOf("field") && i <= steps.indexOf("link");
  const demo = ["timer", "start", "pause", "award"].includes(step);
  useEffect(() => {
    if (!beat) {
      const id = setTimeout(() => show(true), 1050);
      return () => clearTimeout(id);
    }
  }, [beat]);
  useEffect(() => {
    if (!replay && j.taskId && i > steps.indexOf("link"))
      setActiveTaskId(j.taskId);
  }, [i, j.taskId, replay, setActiveTaskId]);
  return {
    step,
    j,
    active,
    taskTab,
    demo,
    c,
    copy,
    save,
    go,
    next,
    create,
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
  const { step, j, save, c, copy, state } = useTour(),
    { todayLog } = useGameStore();
  const [goal, set] = useState(state.journey?.goal ?? 4);
  useEffect(() => {
    set(state.journey?.goal ?? 4);
  }, [state.journey?.goal, step === "goal"]);
  return (
    <form
      data-tutorial-id="goal"
      className="flex flex-wrap items-center gap-1"
      onSubmit={(e) => {
        e.preventDefault();
        save({ goal, ...(step === "goal" ? { tour: "deep" } : {}) });
      }}
    >
      <bdi>
        {todayLog.pomodoroSessions} / {j.goal ?? 4}
      </bdi>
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
    </form>
  );
}
export function Coach() {
  const {
    step,
    active,
    beat,
    go,
    next,
    close,
    c,
    i,
    j,
    error,
    replay,
    save,
    copy,
    state,
  } = useTour();
  const { isAr } = useLanguage();
  const box = useRef<HTMLDivElement>(null),
    arrow = useRef<HTMLSpanElement>(null);
  const [missing, miss] = useState(false),
    [attempt, retry] = useState(0);
  const [avatar, pick] = useState(state.avatar?.selectedId ?? "arcane_mage");
  const [optional, omit] = useState<string[]>([]);
  const shown = active && beat;
  useLayoutEffect(() => {
    if (!active && step !== "intro") return;
    if (missing) miss(false);
    let target: HTMLElement | undefined,
      id = 0,
      tries = 0;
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
        (actions.includes(step) && target?.contains(el))
      )
        return;
      e.preventDefault();
      e.stopImmediatePropagation();
    }
    function back(e: Event) {
      const el = document.activeElement;
      if (el instanceof HTMLInputElement) {
        el.blur();
        e.preventDefault();
        return;
      }
      if (i <= 0) return;
      e.preventDefault();
      let prev = i - 1;
      if (step === "list" && j.taskId) prev = steps.indexOf("open");
      if (step === "wonLevel") prev = steps.indexOf("award");
      if (step === "award") prev = steps.indexOf("start");
      while (optional.includes(steps[prev])) prev--;
      go(steps[prev]);
    }
    function keys(e: KeyboardEvent) {
      if (e.key === "Escape") return back(e);
      if (e.key !== "Tab") return;
      const nodes = Array.from(
        document.querySelectorAll<HTMLElement>(
          ".welcome input,.welcome button,.coach button,.coach select,.coach input",
        ),
      );
      if (actions.includes(step) && target)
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
      const el = find(step),
        b = box.current;
      if (!el) {
        if (++tries < 12) {
          id = requestAnimationFrame(update);
          return;
        }
        if (["notifications", "title"].includes(step)) {
          omit((x) => [...x, step]);
          next();
          return;
        }
        miss(true);
        b.style.visibility = "visible";
        b.style.top = "15px";
        b.style.left = "12px";
        return;
      }
      const vv = window.visualViewport,
        H = vv?.height ?? innerHeight,
        W = vv?.width ?? innerWidth,
        Y = vv?.offsetTop ?? 0,
        X = vv?.offsetLeft ?? 0;
      if (el !== target) {
        target?.removeAttribute("data-pointed");
        target = el;
        el.dataset.pointed = "true";
        observer.observe(el);
        observer.observe(b);
        observer.observe(document.body);
        if (actions.includes(step) && el.matches("input,button"))
          el.focus({ preventScroll: true });
        else b.focus({ preventScroll: true });
      }
      let rect = el.getBoundingClientRect();
      const bottom = Y + H - (innerWidth < 1024 ? 80 : 12),
        top = Y + 68;
      const narrow = W < 700;
      const side =
        !narrow &&
        Math.max(rect.left - X, W + X - rect.right) > b.offsetWidth + 32;
      const above = rect.top - Y > Y + H - rect.bottom;
      b.style.maxHeight =
        Math.max(90, Math.min(H * 0.48, H - rect.height - 44)) + "px";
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
        ? rect.left - X > bw + 32
          ? rect.left - bw - 26
          : rect.right + 26
        : X + (W - bw) / 2;
      const fixed = el.closest("nav,header,aside");
      if (!fixed) {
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
      if (arrow.current) {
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
    const viewport = window.visualViewport;
    window.addEventListener("resize", schedule);
    window.addEventListener("scroll", schedule, true);
    viewport?.addEventListener("resize", schedule);
    viewport?.addEventListener("scroll", schedule);
    document.fonts.addEventListener("loadingdone", schedule);
    update();
    return () => {
      cancelAnimationFrame(id);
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
  }, [step, shown, attempt, j.draft, j.estimate, j.priority]);
  if (!shown) return null;
  const choice = step === "avatars";
  return (
    <>
      <span ref={arrow} aria-hidden className="tour-pointer">
        ▲
      </span>
      <div
        key={step}
        ref={box}
        className="coach"
        role="region"
        aria-live="polite"
        tabIndex={-1}
      >
        <div className="flex items-start gap-2">
          <div className="size-12 shrink-0">
            <Portrait id="character_01" />
          </div>
          <div>
            <bdi className="text-xs text-accent-primary">
              {i + 1} / {steps.length}
            </bdi>
            <p>{copy(step)}</p>
          </div>
        </div>
        {error && <p role="alert">{c.failed}</p>}
        {missing ? (
          <>
            <button
              onClick={() => {
                miss(false);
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
            {(!actions.includes(step) ||
              ["field", "priority", "estimate", "avatars"].includes(step)) && (
              <button
                disabled={step === "field" && !j.draft?.trim()}
                onClick={() => {
                  if (choice) {
                    const result = selectAvatarState(state, avatar, Date.now());
                    if (replay || result.ok || result.reason === "SAME_AVATAR")
                      save({ tour: "frame" }, result.state);
                  } else next();
                }}
              >
                {choice
                  ? copy("choose")
                  : step === "wonFP"
                    ? copy("finish")
                    : c.next}
              </button>
            )}
          </>
        )}
        {replay && <button onClick={close}>{c.close}</button>}
      </div>
    </>
  );
}
