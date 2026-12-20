"use client";

import { memo, useCallback, useEffect, useRef, useState } from "react";
import {
  Coffee,
  Flame,
  Link2,
  Lock,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Timer,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  clampBreakMinutes,
  clampFocusMinutes,
  DEFAULT_BREAK_MINUTES,
  DEFAULT_FOCUS_MINUTES,
  MAX_BREAK_MINUTES,
  MAX_FOCUS_MINUTES,
  MIN_BREAK_MINUTES,
  MIN_FOCUS_MINUTES,
} from "@/lib/rpg-engine";
import {
  ACTIVE_TIMER_SESSION_KEY,
  clearActiveTimerSession,
} from "@/lib/storage";
import { useAuth } from "@/store/useAuthStore";
import { useGameStore } from "@/store/useGameStore";
import { useLanguage } from "@/store/useLanguageStore";

type TimerMode = "focus" | "break";

const POMODORO_PREFS_KEY = "levelia_focus_pomodoro_prefs_v1";
const RECENT_EXPIRY_WINDOW_MS = 2 * 60_000;
const FOCUS_PRESETS = [15, 25, 50, 90] as const;
const BREAK_PRESETS = [5, 10, 15, 30] as const;

let lastRestoredCompletionKey: string | null = null;

interface PomodoroPrefs {
  focusMinutes: number;
  breakMinutes: number;
}

interface PersistedActiveTimer {
  mode: TimerMode;
  status: "running" | "paused";
  durationMinutes: number;
  startedAt: number | null;
  endTime: number | null;
  remainingSeconds: number;
  selectedTaskId: string | null;
}

function loadActiveTimerSession(): PersistedActiveTimer | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(ACTIVE_TIMER_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedActiveTimer>;
    if (
      (parsed.mode !== "focus" && parsed.mode !== "break") ||
      (parsed.status !== "running" && parsed.status !== "paused") ||
      typeof parsed.durationMinutes !== "number" ||
      !Number.isFinite(parsed.durationMinutes) ||
      typeof parsed.remainingSeconds !== "number" ||
      !Number.isFinite(parsed.remainingSeconds)
    ) {
      return null;
    }
    return {
      mode: parsed.mode,
      status: parsed.status,
      durationMinutes: parsed.durationMinutes,
      startedAt:
        typeof parsed.startedAt === "number" && Number.isFinite(parsed.startedAt)
          ? parsed.startedAt
          : null,
      endTime:
        typeof parsed.endTime === "number" && Number.isFinite(parsed.endTime)
          ? parsed.endTime
          : null,
      remainingSeconds: parsed.remainingSeconds,
      selectedTaskId:
        typeof parsed.selectedTaskId === "string" ? parsed.selectedTaskId : null,
    };
  } catch {
    return null;
  }
}

function saveActiveTimerSession(data: PersistedActiveTimer) {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(
      ACTIVE_TIMER_SESSION_KEY,
      JSON.stringify(data)
    );
  } catch {
    // Ignore storage errors gracefully
  }
}

function loadPomodoroPrefs(): PomodoroPrefs {
  if (typeof window === "undefined") {
    return {
      focusMinutes: DEFAULT_FOCUS_MINUTES,
      breakMinutes: DEFAULT_BREAK_MINUTES,
    };
  }
  try {
    const raw = window.localStorage.getItem(POMODORO_PREFS_KEY);
    if (!raw) {
      return {
        focusMinutes: DEFAULT_FOCUS_MINUTES,
        breakMinutes: DEFAULT_BREAK_MINUTES,
      };
    }
    const parsed = JSON.parse(raw) as Partial<PomodoroPrefs>;
    return {
      focusMinutes: clampFocusMinutes(
        typeof parsed.focusMinutes === "number"
          ? parsed.focusMinutes
          : DEFAULT_FOCUS_MINUTES
      ),
      breakMinutes: clampBreakMinutes(
        typeof parsed.breakMinutes === "number"
          ? parsed.breakMinutes
          : DEFAULT_BREAK_MINUTES
      ),
    };
  } catch {
    return {
      focusMinutes: DEFAULT_FOCUS_MINUTES,
      breakMinutes: DEFAULT_BREAK_MINUTES,
    };
  }
}

function savePomodoroPrefs(prefs: PomodoroPrefs) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(POMODORO_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage errors gracefully
  }
}

function formatTimer(seconds: number): string {
  const clamped = Math.max(0, Math.ceil(seconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function playChime() {
  if (typeof window === "undefined") return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, ctx.currentTime + i * 0.12);
      gain.gain.setValueAtTime(0.001, ctx.currentTime + i * 0.12);
      gain.gain.exponentialRampToValueAtTime(
        0.12,
        ctx.currentTime + i * 0.12 + 0.03
      );
      gain.gain.exponentialRampToValueAtTime(
        0.001,
        ctx.currentTime + i * 0.12 + 0.4
      );
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + i * 0.12);
      osc.stop(ctx.currentTime + i * 0.12 + 0.42);
    });
  } catch {
    // Audio playback blocked or unavailable
  }
}

export const PomodoroTimer = memo(function PomodoroTimer() {
  const { user, accountBadges } = useAuth();
  const {
    state,
    isHydrated,
    todayLog,
    todayTasks,
    activeTaskId,
    setActiveTaskId,
    completePomodoro,
  } = useGameStore();
  const { t } = useLanguage();

  const incompleteTasks = todayTasks.filter((t) => !t.completed);
  const activeTask =
    incompleteTasks.find((t) => t.id === activeTaskId) ?? null;

  const [mode, setMode] = useState<TimerMode>("focus");
  const [focusMinutes, setFocusMinutes] = useState(DEFAULT_FOCUS_MINUTES);
  const [breakMinutes, setBreakMinutes] = useState(DEFAULT_BREAK_MINUTES);
  const [prefsHydrated, setPrefsHydrated] = useState(false);

  const [totalSeconds, setTotalSeconds] = useState(DEFAULT_FOCUS_MINUTES * 60);
  const [remainingSeconds, setRemainingSeconds] = useState(
    DEFAULT_FOCUS_MINUTES * 60
  );
  const [isRunning, setIsRunning] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [durationDraft, setDurationDraft] = useState<string | null>(null);

  const targetEndRef = useRef<number | null>(null);
  const completedGuardRef = useRef(false);
  const activeSessionMinutesRef = useRef<number>(DEFAULT_FOCUS_MINUTES);
  const sessionStartedAtRef = useRef<number | null>(null);
  const hasInitializedRef = useRef(false);
  const prevUserIdRef = useRef<string | null>(null);
  const prevResetNonceRef = useRef<number | null>(null);

  // Hydrate duration preferences + active sessionStorage timer once game store is hydrated
  useEffect(() => {
    if (!isHydrated || hasInitializedRef.current) return;
    hasInitializedRef.current = true;

    const prefs = loadPomodoroPrefs();
    const savedTimer = loadActiveTimerSession();
    const now = Date.now();

    let expiredRecentTimer: {
      durationMinutes: number;
      selectedTaskId: string | null;
      startedAt: number;
      completionKey: string;
    } | null = null;

    if (savedTimer && savedTimer.status === "running") {
      if (savedTimer.endTime === null || savedTimer.endTime <= now) {
        clearActiveTimerSession();
        if (
          savedTimer.mode === "focus" &&
          savedTimer.endTime !== null &&
          now - savedTimer.endTime <= RECENT_EXPIRY_WINDOW_MS
        ) {
          const durationMinutes = clampFocusMinutes(savedTimer.durationMinutes);
          const startedAt =
            savedTimer.startedAt ?? savedTimer.endTime - durationMinutes * 60_000;
          expiredRecentTimer = {
            durationMinutes,
            selectedTaskId: savedTimer.selectedTaskId,
            startedAt,
            completionKey: `${savedTimer.startedAt ?? "na"}:${savedTimer.endTime}`,
          };
        }
      }
    }

    queueMicrotask(() => {
      setFocusMinutes(prefs.focusMinutes);
      setBreakMinutes(prefs.breakMinutes);
      setPrefsHydrated(true);

      if (savedTimer && savedTimer.status === "paused") {
        const dur =
          savedTimer.mode === "focus"
            ? clampFocusMinutes(savedTimer.durationMinutes)
            : clampBreakMinutes(savedTimer.durationMinutes);
        const totalSec = dur * 60;
        const rem = Math.min(totalSec, Math.max(1, savedTimer.remainingSeconds));
        setMode(savedTimer.mode);
        setTotalSeconds(totalSec);
        setRemainingSeconds(rem);
        activeSessionMinutesRef.current =
          savedTimer.mode === "focus" ? dur : prefs.focusMinutes;
        sessionStartedAtRef.current = savedTimer.startedAt;
        targetEndRef.current = null;
        completedGuardRef.current = false;
        setIsRunning(false);
        if (savedTimer.selectedTaskId) {
          setActiveTaskId(savedTimer.selectedTaskId);
        }
        return;
      }

      if (
        savedTimer &&
        savedTimer.status === "running" &&
        savedTimer.endTime !== null &&
        savedTimer.endTime > now
      ) {
        const dur =
          savedTimer.mode === "focus"
            ? clampFocusMinutes(savedTimer.durationMinutes)
            : clampBreakMinutes(savedTimer.durationMinutes);
        const totalSec = dur * 60;
        const rem = Math.min(
          totalSec,
          Math.max(1, Math.ceil((savedTimer.endTime - now) / 1000))
        );
        setMode(savedTimer.mode);
        setTotalSeconds(totalSec);
        setRemainingSeconds(rem);
        activeSessionMinutesRef.current =
          savedTimer.mode === "focus" ? dur : prefs.focusMinutes;
        sessionStartedAtRef.current = savedTimer.startedAt;
        targetEndRef.current = savedTimer.endTime;
        completedGuardRef.current = false;
        setIsRunning(true);
        if (savedTimer.selectedTaskId) {
          setActiveTaskId(savedTimer.selectedTaskId);
        }
        return;
      }

      // Idle reset (no active timer, or expired timer cleared)
      setMode("focus");
      setTotalSeconds(prefs.focusMinutes * 60);
      setRemainingSeconds(prefs.focusMinutes * 60);
      activeSessionMinutesRef.current = prefs.focusMinutes;
      sessionStartedAtRef.current = null;
      targetEndRef.current = null;
      setIsRunning(false);

      if (
        expiredRecentTimer &&
        lastRestoredCompletionKey !== expiredRecentTimer.completionKey
      ) {
        lastRestoredCompletionKey = expiredRecentTimer.completionKey;
        completePomodoro(
          expiredRecentTimer.durationMinutes,
          expiredRecentTimer.selectedTaskId,
          expiredRecentTimer.startedAt
        );
      }
    });
  }, [isHydrated, completePomodoro, setActiveTaskId]);

  // Persist user's preferred Focus and Break durations
  useEffect(() => {
    if (!prefsHydrated) return;
    savePomodoroPrefs({ focusMinutes, breakMinutes });
  }, [prefsHydrated, focusMinutes, breakMinutes]);

  const isSessionLocked = isRunning || remainingSeconds < totalSeconds;

  // Keep selectedTaskId in sync inside sessionStorage while a session is active
  useEffect(() => {
    if (!hasInitializedRef.current || !isSessionLocked) return;
    const existing = loadActiveTimerSession();
    if (!existing) return;
    if (existing.selectedTaskId !== activeTaskId) {
      saveActiveTimerSession({ ...existing, selectedTaskId: activeTaskId });
    }
  }, [activeTaskId, isSessionLocked]);

  // Clear active timer on sign-out or server-initiated account reset
  useEffect(() => {
    const currentUserId = user?.id ?? null;
    const currentResetNonce = accountBadges.resetNonce;
    const signedOut =
      prevUserIdRef.current !== null && currentUserId === null;
    const resetIncreased =
      prevResetNonceRef.current !== null &&
      currentResetNonce > prevResetNonceRef.current;

    prevUserIdRef.current = currentUserId;
    prevResetNonceRef.current = currentResetNonce;

    if (!signedOut && !resetIncreased) return;

    clearActiveTimerSession();
    targetEndRef.current = null;
    sessionStartedAtRef.current = null;
    completedGuardRef.current = false;
    queueMicrotask(() => {
      setIsRunning(false);
      setMode("focus");
      setTotalSeconds(focusMinutes * 60);
      setRemainingSeconds(focusMinutes * 60);
      activeSessionMinutesRef.current = focusMinutes;
    });
  }, [user?.id, accountBadges.resetNonce, focusMinutes]);

  const handleTimerComplete = useCallback(
    (finishedMode: TimerMode) => {
      if (completedGuardRef.current) return;
      completedGuardRef.current = true;
      clearActiveTimerSession();
      setIsRunning(false);
      targetEndRef.current = null;

      if (soundEnabled) playChime();

      if (finishedMode === "focus") {
        const completedMins = clampFocusMinutes(activeSessionMinutesRef.current);
        const startedAt = sessionStartedAtRef.current ?? undefined;
        sessionStartedAtRef.current = null;
        completePomodoro(completedMins, activeTaskId, startedAt);
        const resetSec = focusMinutes * 60;
        setTotalSeconds(resetSec);
        setRemainingSeconds(resetSec);
        activeSessionMinutesRef.current = focusMinutes;
      } else {
        sessionStartedAtRef.current = null;
        setMode("focus");
        const resetSec = focusMinutes * 60;
        setTotalSeconds(resetSec);
        setRemainingSeconds(resetSec);
        activeSessionMinutesRef.current = focusMinutes;
      }
    },
    [activeTaskId, completePomodoro, focusMinutes, soundEnabled]
  );

  // Accurate timestamp-based countdown (no drift in background tabs)
  useEffect(() => {
    if (!isRunning) return;

    const tick = () => {
      const end = targetEndRef.current;
      if (!end) return;
      const diffSec = Math.max(0, (end - Date.now()) / 1000);
      setRemainingSeconds(diffSec);
      if (diffSec <= 0) {
        handleTimerComplete(mode);
      }
    };

    const interval = setInterval(tick, 200);
    return () => clearInterval(interval);
  }, [isRunning, mode, handleTimerComplete]);

  const switchMode = (nextMode: TimerMode) => {
    const mins = nextMode === "focus" ? focusMinutes : breakMinutes;
    const duration = mins * 60;
    clearActiveTimerSession();
    setIsRunning(false);
    targetEndRef.current = null;
    completedGuardRef.current = false;
    sessionStartedAtRef.current = null;
    setMode(nextMode);
    setTotalSeconds(duration);
    setRemainingSeconds(duration);
    if (nextMode === "focus") {
      activeSessionMinutesRef.current = focusMinutes;
    }
  };

  const applyDuration = (targetMode: TimerMode, rawMinutes: number) => {
    if (isSessionLocked) return;
    if (targetMode === "focus") {
      const clamped = clampFocusMinutes(rawMinutes);
      setFocusMinutes(clamped);
      if (mode === "focus") {
        setTotalSeconds(clamped * 60);
        setRemainingSeconds(clamped * 60);
        activeSessionMinutesRef.current = clamped;
      }
    } else {
      const clamped = clampBreakMinutes(rawMinutes);
      setBreakMinutes(clamped);
      if (mode === "break") {
        setTotalSeconds(clamped * 60);
        setRemainingSeconds(clamped * 60);
      }
    }
  };

  const handleStartPause = () => {
    if (isRunning) {
      const end = targetEndRef.current;
      const pausedRemaining = end
        ? Math.max(0, (end - Date.now()) / 1000)
        : remainingSeconds;
      setRemainingSeconds(pausedRemaining);
      targetEndRef.current = null;
      setIsRunning(false);
      saveActiveTimerSession({
        mode,
        status: "paused",
        durationMinutes:
          mode === "focus" ? activeSessionMinutesRef.current : breakMinutes,
        startedAt: sessionStartedAtRef.current,
        endTime: null,
        remainingSeconds: pausedRemaining,
        selectedTaskId: activeTaskId,
      });
    } else {
      completedGuardRef.current = false;
      const isFreshStart = remainingSeconds >= totalSeconds - 0.1;
      const now = Date.now();
      if (mode === "focus" && isFreshStart) {
        activeSessionMinutesRef.current = focusMinutes;
        sessionStartedAtRef.current = now;
      }
      const nextSeconds =
        remainingSeconds <= 0.1 ? totalSeconds : remainingSeconds;
      const endTime = now + nextSeconds * 1000;
      setRemainingSeconds(nextSeconds);
      targetEndRef.current = endTime;
      setIsRunning(true);
      saveActiveTimerSession({
        mode,
        status: "running",
        durationMinutes:
          mode === "focus" ? activeSessionMinutesRef.current : breakMinutes,
        startedAt: sessionStartedAtRef.current,
        endTime,
        remainingSeconds: nextSeconds,
        selectedTaskId: activeTaskId,
      });
    }
  };

  const handleReset = () => {
    const duration = (mode === "focus" ? focusMinutes : breakMinutes) * 60;
    clearActiveTimerSession();
    setIsRunning(false);
    targetEndRef.current = null;
    completedGuardRef.current = false;
    sessionStartedAtRef.current = null;
    setTotalSeconds(duration);
    setRemainingSeconds(duration);
    if (mode === "focus") {
      activeSessionMinutesRef.current = focusMinutes;
    }
  };

  const currentMins = mode === "focus" ? focusMinutes : breakMinutes;
  const minMins = mode === "focus" ? MIN_FOCUS_MINUTES : MIN_BREAK_MINUTES;
  const maxMins = mode === "focus" ? MAX_FOCUS_MINUTES : MAX_BREAK_MINUTES;
  const presets = mode === "focus" ? FOCUS_PRESETS : BREAK_PRESETS;

  const previewStudyExp = Math.floor(focusMinutes / 10);
  const previewRemainder = focusMinutes % 10;

  const progress =
    totalSeconds > 0
      ? Math.min(1, Math.max(0, 1 - remainingSeconds / totalSeconds))
      : 0;
  const radius = 104;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference * (1 - progress);

  const ringColor = mode === "focus" ? "#38bdf8" : "#34d399";

  return (
    <section className="rpg-panel relative flex flex-col overflow-hidden rounded-2xl p-5 sm:p-6">
      {/* Header + Mode Switch */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div
            className={`flex h-9 w-9 items-center justify-center rounded-xl border ${
              mode === "focus"
                ? "border-sky-500/40 bg-sky-500/15 text-sky-300"
                : "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
            }`}
          >
            {mode === "focus" ? (
              <Timer className="h-5 w-5" />
            ) : (
              <Coffee className="h-5 w-5" />
            )}
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-100 sm:text-lg">
              {t.pomodoro.title}
            </h2>
            <p className="text-xs text-slate-400">
              {mode === "focus"
                ? t.pomodoro.subtitleFocus
                : t.pomodoro.subtitleBreak}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex rounded-xl border border-slate-700/70 bg-slate-950/70 p-1">
            <button
              type="button"
              onClick={() => switchMode("focus")}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                mode === "focus"
                  ? "bg-sky-500/20 text-sky-200 shadow-inner"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              {t.pomodoro.focusLabel(focusMinutes)}
            </button>
            <button
              type="button"
              onClick={() => switchMode("break")}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                mode === "break"
                  ? "bg-emerald-500/20 text-emerald-200 shadow-inner"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              {t.pomodoro.breakLabel(breakMinutes)}
            </button>
          </div>
          <button
            type="button"
            onClick={() => setSoundEnabled((v) => !v)}
            title={soundEnabled ? t.pomodoro.muteChime : t.pomodoro.enableChime}
            aria-label={soundEnabled ? t.pomodoro.muteChime : t.pomodoro.enableChime}
            className="rounded-xl border border-slate-700/70 bg-slate-950/60 p-2 text-slate-400 transition hover:border-slate-500 hover:text-slate-200"
          >
            {soundEnabled ? (
              <Volume2 className="h-4 w-4" />
            ) : (
              <VolumeX className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>

      {/* Active Linked Task Selector */}
      <div className="mt-4 rounded-xl border border-slate-700/60 bg-slate-950/60 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label
            htmlFor="pomodoro-active-task"
            className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-300"
          >
            <Link2 className="h-3.5 w-3.5 text-sky-400" />
            {t.pomodoro.linkedTaskLabel}
          </label>
          {activeTask && (
            <span
              className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold ${
                (activeTask.completedSessions ?? 0) >
                (activeTask.estimatedSessions ?? 1)
                  ? "border-amber-400/50 bg-amber-500/15 text-amber-200"
                  : "border-sky-400/45 bg-sky-500/15 text-sky-200"
              }`}
            >
              {t.pomodoro.sessionsBadge(
                activeTask.completedSessions ?? 0,
                activeTask.estimatedSessions ?? 1,
                (activeTask.completedSessions ?? 0) >
                  (activeTask.estimatedSessions ?? 1)
              )}
            </span>
          )}
        </div>
        <select
          id="pomodoro-active-task"
          value={activeTask?.id ?? ""}
          onChange={(e) => setActiveTaskId(e.target.value || null)}
          className="mt-2 w-full rounded-lg border border-slate-700/80 bg-slate-900/90 px-3 py-2 text-xs font-medium text-slate-100 outline-none transition focus:border-sky-400"
        >
          <option value="">{t.pomodoro.freeFocusOption}</option>
          {incompleteTasks.map((task) => {
            const done = task.completedSessions ?? 0;
            const est = task.estimatedSessions ?? 1;
            const remaining = Math.max(0, est - done);
            return (
              <option key={task.id} value={task.id}>
                {task.title} •{" "}
                {t.pomodoro.optionSessionsLeft(done, est, remaining, done > est)}
              </option>
            );
          })}
        </select>
      </div>

      {/* Circular Countdown Hero */}
      <div className="my-5 flex flex-col items-center justify-center">
        <div className="relative flex h-60 w-60 items-center justify-center sm:h-64 sm:w-64">
          <svg
            className="h-full w-full -rotate-90"
            viewBox="0 0 240 240"
            aria-hidden="true"
          >
            <circle
              cx="120"
              cy="120"
              r={radius}
              fill="none"
              stroke="rgba(30,41,59,0.85)"
              strokeWidth="12"
            />
            <circle
              cx="120"
              cy="120"
              r={radius}
              fill="none"
              stroke={ringColor}
              strokeWidth="12"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={strokeDashoffset}
              style={{
                filter: `drop-shadow(0 0 12px ${ringColor}80)`,
                transition: "stroke-dashoffset 0.2s linear, stroke 0.3s ease",
              }}
            />
          </svg>

          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span
              className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-widest ${
                mode === "focus"
                  ? "bg-sky-500/15 text-sky-300"
                  : "bg-emerald-500/15 text-emerald-300"
              }`}
            >
              {mode === "focus" ? t.pomodoro.deepFocus : t.pomodoro.restMode}
            </span>
            <span
              dir="ltr"
              className="mt-2 font-mono text-5xl font-bold tracking-tight text-slate-50 sm:text-[54px]"
            >
              {formatTimer(remainingSeconds)}
            </span>
            <span className="mt-1.5 text-xs text-slate-400">
              {mode === "break" ? (
                t.pomodoro.breakNoExp
              ) : todayLog.pomodoroStreakDone ? (
                <span className="inline-flex items-center gap-1 text-orange-300">
                  <Flame className="h-3.5 w-3.5" />
                  {t.pomodoro.dailyStreakSecured}
                </span>
              ) : (
                t.pomodoro.firstFocusLocks
              )}
            </span>
          </div>
        </div>

        {/* Controls */}
        <div className="mt-5 flex items-center gap-3">
          <button
            type="button"
            onClick={handleStartPause}
            className={`inline-flex min-w-36 items-center justify-center gap-2 rounded-xl px-6 py-3 text-sm font-bold text-slate-950 transition active:scale-[0.98] ${
              mode === "focus"
                ? "bg-gradient-to-r from-sky-400 to-cyan-300 shadow-[0_0_24px_-4px_rgba(56,189,248,0.65)] hover:from-sky-300 hover:to-cyan-200"
                : "bg-gradient-to-r from-emerald-400 to-teal-300 shadow-[0_0_24px_-4px_rgba(52,211,153,0.6)] hover:from-emerald-300 hover:to-teal-200"
            }`}
          >
            {isRunning ? (
              <>
                <Pause className="h-4 w-4 fill-current" />
                {t.pomodoro.pause}
              </>
            ) : (
              <>
                <Play className="h-4 w-4 fill-current" />
                {remainingSeconds < totalSeconds && remainingSeconds > 0
                  ? t.pomodoro.resume
                  : t.pomodoro.start}
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-900/80 px-4 py-3 text-sm font-semibold text-slate-300 transition hover:border-slate-500 hover:text-slate-100"
          >
            <RotateCcw className="h-4 w-4" />
            {t.pomodoro.reset}
          </button>
        </div>
      </div>

      {/* Customizable Duration Controls (Anti-Cheat Locked Mid-Session) */}
      <div
        className={`mb-4 rounded-xl border p-4 transition ${
          isSessionLocked
            ? "border-amber-500/35 bg-slate-950/45"
            : "border-slate-700/60 bg-slate-950/60"
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
              {mode === "focus" ? t.pomodoro.focusDuration : t.pomodoro.breakDuration}
            </span>
            <span dir="ltr" className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
              {minMins}–{maxMins}m
            </span>
          </div>

          {isSessionLocked ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
              <Lock className="h-3 w-3" />
              {t.pomodoro.lockedMidSession}
            </span>
          ) : mode === "focus" ? (
            <span className="font-mono text-[11px] text-sky-300">
              {t.pomodoro.previewExp(focusMinutes, previewStudyExp, previewRemainder)}
            </span>
          ) : (
            <span className="font-mono text-[11px] text-emerald-300">
              {t.pomodoro.rechargeTimer}
            </span>
          )}
        </div>

        {/* Preset Pills */}
        <div className="mt-3 flex flex-wrap gap-1.5">
          {presets.map((preset) => {
            const active = currentMins === preset;
            return (
              <button
                key={preset}
                type="button"
                disabled={isSessionLocked}
                onClick={() => applyDuration(mode, preset)}
                className={`rounded-lg border px-3 py-1.5 font-mono text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-45 ${
                  active
                    ? mode === "focus"
                      ? "border-sky-400/65 bg-sky-500/20 text-sky-200 shadow-[0_0_12px_-4px_rgba(56,189,248,0.55)]"
                      : "border-emerald-400/65 bg-emerald-500/20 text-emerald-200 shadow-[0_0_12px_-4px_rgba(52,211,153,0.55)]"
                    : "border-slate-700/80 bg-slate-900/70 text-slate-400 hover:border-slate-500 hover:text-slate-200"
                }`}
              >
                {preset}m
              </button>
            );
          })}
        </div>

        {/* Range Slider + Stepper Input */}
        <div className="mt-3.5 flex items-center gap-3">
          <input
            type="range"
            min={minMins}
            max={maxMins}
            step={1}
            value={currentMins}
            disabled={isSessionLocked}
            onChange={(e) => applyDuration(mode, Number(e.target.value))}
            aria-label={
              mode === "focus"
                ? "Adjust focus duration in minutes"
                : "Adjust break duration in minutes"
            }
            className={`h-2 min-w-0 flex-1 cursor-pointer appearance-none rounded-full bg-slate-800 disabled:cursor-not-allowed disabled:opacity-45 ${
              mode === "focus" ? "accent-sky-400" : "accent-emerald-400"
            }`}
          />

          <div className="flex shrink-0 items-center rounded-lg border border-slate-700/80 bg-slate-900/90 p-0.5">
            <button
              type="button"
              disabled={isSessionLocked || currentMins <= minMins}
              onClick={() => applyDuration(mode, currentMins - 5)}
              aria-label="Decrease duration by 5 minutes"
              className="rounded-md p-1.5 text-slate-300 transition hover:bg-slate-800 hover:text-slate-100 disabled:cursor-not-allowed disabled:opacity-35"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <input
              type="number"
              min={minMins}
              max={maxMins}
              value={durationDraft ?? String(currentMins)}
              disabled={isSessionLocked}
              onFocus={() => setDurationDraft(String(currentMins))}
              onChange={(e) => {
                setDurationDraft(e.target.value);
              }}
              onBlur={() => {
                if (durationDraft !== null) {
                  const parsed = Number(durationDraft);
                  if (Number.isFinite(parsed) && durationDraft.trim() !== "") {
                    applyDuration(mode, parsed);
                  }
                }
                setDurationDraft(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  (e.target as HTMLInputElement).blur();
                } else if (e.key === "Escape") {
                  setDurationDraft(null);
                  (e.target as HTMLInputElement).blur();
                }
              }}
              aria-label="Custom duration in minutes"
              className="w-12 bg-transparent text-center font-mono text-xs font-bold text-slate-100 outline-none disabled:opacity-50"
            />
            <button
              type="button"
              disabled={isSessionLocked || currentMins >= maxMins}
              onClick={() => applyDuration(mode, currentMins + 5)}
              aria-label="Increase duration by 5 minutes"
              className="rounded-md p-1.5 text-slate-300 transition hover:bg-slate-800 hover:text-slate-100 disabled:cursor-not-allowed disabled:opacity-35"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Banked Minutes Progress Bar */}
      <div className="rounded-xl border border-slate-700/60 bg-slate-950/60 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-300">
              {t.pomodoro.bankedTitle}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              {t.pomodoro.bankedSubtitle}
            </p>
          </div>
          <div className="text-end">
            <span className="font-mono text-sm font-bold text-sky-300">
              {t.pomodoro.bankedCounter(state.bankedMinutes)}
            </span>
            <p className="font-mono text-[11px] text-slate-400">
              {t.pomodoro.todaySummary(
                todayLog.focusedMinutes,
                todayLog.pomodoroSessions
              )}
            </p>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-10 gap-1.5">
          {Array.from({ length: 10 }, (_, idx) => {
            const filled = idx < state.bankedMinutes;
            return (
              <div
                key={idx}
                className={`h-2.5 rounded-sm transition-all duration-300 ${
                  filled
                    ? "bg-gradient-to-t from-sky-500 to-cyan-300 shadow-[0_0_8px_rgba(56,189,248,0.65)]"
                    : "bg-slate-800/90"
                }`}
              />
            );
          })}
        </div>
      </div>
    </section>
  );
});
