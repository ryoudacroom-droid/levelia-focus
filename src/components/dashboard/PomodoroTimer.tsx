"use client";

import { memo, useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Check,
  Flame,
  Info,
  Link2,
  Lock,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  X,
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

export interface TimerStatusSnapshot {
  isRunning: boolean;
  formatted: string;
  mode: TimerMode;
}

interface PomodoroTimerProps {
  onTimerStatusChange?: (status: TimerStatusSnapshot | null) => void;
}

export const PomodoroTimer = memo(function PomodoroTimer({
  onTimerStatusChange,
}: PomodoroTimerProps = {}) {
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
  const { isAr, t } = useLanguage();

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
  const [showCustomDuration, setShowCustomDuration] = useState(false);
  const [showInfoModal, setShowInfoModal] = useState(false);

  useEffect(() => {
    if (!onTimerStatusChange) return;
    onTimerStatusChange({
      isRunning,
      formatted: formatTimer(remainingSeconds),
      mode,
    });
  }, [isRunning, remainingSeconds, mode, onTimerStatusChange]);

  useEffect(() => {
    if (!showInfoModal) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowInfoModal(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [showInfoModal]);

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

  const ringColor = mode === "focus" ? "#E5A93C" : "#4ADE80";

  return (
    <section className="rounded-2xl border border-[#262A33] bg-[#16181D] p-4 sm:p-5">
      {/* Compact Top Control Bar */}
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex rounded-xl border border-[#262A33] bg-[#0E0F12] p-0.5">
          <button
            type="button"
            onClick={() => switchMode("focus")}
            className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
              mode === "focus"
                ? "bg-[#E5A93C] text-[#0E0F12]"
                : "text-[#9CA3AF] hover:text-[#F4F5F7]"
            }`}
          >
            {isAr ? "تركيز" : "Focus"}
          </button>
          <button
            type="button"
            onClick={() => switchMode("break")}
            className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
              mode === "break"
                ? "bg-[#4ADE80] text-[#0E0F12]"
                : "text-[#9CA3AF] hover:text-[#F4F5F7]"
            }`}
          >
            {isAr ? "راحة" : "Break"}
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSoundEnabled((v) => !v)}
            title={soundEnabled ? t.pomodoro.muteChime : t.pomodoro.enableChime}
            aria-label={soundEnabled ? t.pomodoro.muteChime : t.pomodoro.enableChime}
            className="flex h-8 w-8 items-center justify-center rounded-full border border-[#262A33] bg-[#0E0F12] text-[#9CA3AF] transition-colors hover:border-[#6B7280] hover:text-[#F4F5F7]"
          >
            {soundEnabled ? (
              <Volume2 className="h-3.5 w-3.5" />
            ) : (
              <VolumeX className="h-3.5 w-3.5" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setShowInfoModal(true)}
            title={isAr ? "قواعد التركيز والمكافآت" : "Focus Timer rules & rewards"}
            aria-label={isAr ? "معلومات مؤقت التركيز" : "Focus Timer info"}
            className="flex h-8 w-8 items-center justify-center rounded-full border border-[#262A33] bg-[#0E0F12] text-[#9CA3AF] transition-colors hover:border-[#E5A93C] hover:text-[#E5A93C]"
          >
            <Info className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Compact Single-Line Linked Task Selector */}
      <div className="mt-3 flex items-center gap-2 rounded-xl border border-[#262A33] bg-[#0E0F12] px-3 py-1.5">
        <Link2 className="h-3.5 w-3.5 shrink-0 text-[#E5A93C]" />
        <select
          id="pomodoro-active-task"
          aria-label={t.pomodoro.linkedTaskLabel}
          value={activeTask?.id ?? ""}
          onChange={(e) => setActiveTaskId(e.target.value || null)}
          className="min-w-0 flex-1 bg-transparent text-xs font-medium text-[#F4F5F7] outline-none"
        >
          <option value="" className="bg-[#16181D]">
            {t.pomodoro.freeFocusOption}
          </option>
          {incompleteTasks.map((task) => {
            const done = task.completedSessions ?? 0;
            const est = task.estimatedSessions ?? 1;
            const remaining = Math.max(0, est - done);
            return (
              <option key={task.id} value={task.id} className="bg-[#16181D]">
                {task.title} •{" "}
                {t.pomodoro.optionSessionsLeft(done, est, remaining, done > est)}
              </option>
            );
          })}
        </select>
        {activeTask && (
          <span
            dir="ltr"
            className="shrink-0 rounded-full bg-[#E5A93C]/15 px-2 py-0.5 font-mono text-[10px] font-bold text-[#E5A93C]"
          >
            {activeTask.completedSessions ?? 0}/{activeTask.estimatedSessions ?? 1}
          </span>
        )}
      </div>

      {/* Centered Circular Timer + Compact Side Rail (Streak & Banked Minutes) */}
      <div className="my-5 flex flex-col items-center justify-center gap-4 sm:flex-row sm:gap-6">
        <div className="relative flex h-56 w-56 shrink-0 items-center justify-center sm:h-60 sm:w-60">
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
              stroke="#262A33"
              strokeWidth="10"
            />
            <circle
              cx="120"
              cy="120"
              r={radius}
              fill="none"
              stroke={ringColor}
              strokeWidth="10"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={strokeDashoffset}
              style={{
                transition: "stroke-dashoffset 0.2s linear, stroke 0.3s ease",
              }}
            />
          </svg>

          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span
              className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-widest ${
                mode === "focus"
                  ? "bg-[#E5A93C]/15 text-[#E5A93C]"
                  : "bg-[#4ADE80]/15 text-[#4ADE80]"
              }`}
            >
              {mode === "focus" ? t.pomodoro.deepFocus : t.pomodoro.restMode}
            </span>
            <span
              dir="ltr"
              className="mt-2 font-mono text-5xl font-bold tracking-tight text-[#F4F5F7]"
            >
              {formatTimer(remainingSeconds)}
            </span>
            {isSessionLocked && (
              <span className="mt-1.5 inline-flex items-center gap-1 text-[10px] font-semibold text-[#6B7280]">
                <Lock className="h-2.5 w-2.5" />
                {isAr ? "مقفول" : "Locked"}
              </span>
            )}
          </div>
        </div>

        {/* Side Progress Rail (vertical on sm+, compact horizontal strip on mobile) */}
        <div className="flex w-full items-center justify-center gap-3 rounded-xl border border-[#262A33] bg-[#0E0F12] px-3 py-2.5 sm:w-24 sm:flex-col sm:gap-3 sm:py-3">
          {/* Focus Streak */}
          <div className="flex items-center gap-1.5 sm:flex-col sm:gap-1 sm:text-center">
            <Flame
              className={`h-4 w-4 ${
                todayLog.pomodoroStreakDone ? "text-[#4ADE80]" : "text-[#E5A93C]"
              }`}
            />
            <span dir="ltr" className="font-mono text-sm font-extrabold text-[#F4F5F7]">
              {state.streaks.pomodoro.current}
            </span>
            <span className="hidden text-[9px] font-semibold uppercase tracking-wide text-[#6B7280] sm:block">
              {isAr ? "ستريك" : "Streak"}
            </span>
            {todayLog.pomodoroStreakDone && (
              <Check className="h-3 w-3 text-[#4ADE80]" aria-label={t.pomodoro.dailyStreakSecured} />
            )}
          </div>

          <div className="h-6 w-px bg-[#262A33] sm:h-px sm:w-full" aria-hidden="true" />

          {/* Banked Study Minutes (distinct from Streak) */}
          <div className="flex items-center gap-2 sm:flex-col sm:gap-1.5 sm:text-center">
            <div
              className="flex flex-row gap-0.5 sm:flex-col-reverse"
              aria-label={t.pomodoro.bankedCounter(state.bankedMinutes)}
            >
              {Array.from({ length: 10 }, (_, idx) => {
                const filled = idx < state.bankedMinutes;
                return (
                  <span
                    key={idx}
                    className={`h-2.5 w-1.5 rounded-[2px] sm:h-1 sm:w-6 ${
                      filled ? "bg-[#E5A93C]" : "bg-[#262A33]"
                    }`}
                  />
                );
              })}
            </div>
            <span dir="ltr" className="font-mono text-[10px] font-bold text-[#9CA3AF]">
              {state.bankedMinutes}/10m
            </span>
            <span className="hidden text-[9px] font-semibold uppercase tracking-wide text-[#6B7280] sm:block">
              {isAr ? "مدّخرة" : "Banked"}
            </span>
          </div>

          <div className="h-6 w-px bg-[#262A33] sm:h-px sm:w-full" aria-hidden="true" />

          {/* Today focused minutes */}
          <div className="flex items-center gap-1 sm:flex-col sm:gap-0.5 sm:text-center">
            <span dir="ltr" className="font-mono text-xs font-bold text-[#F4F5F7]">
              {todayLog.focusedMinutes}m
            </span>
            <span className="hidden text-[9px] font-semibold uppercase tracking-wide text-[#6B7280] sm:block">
              {t.common.today}
            </span>
          </div>
        </div>
      </div>

      {/* Primary Timer Actions */}
      <div className="flex items-center justify-center gap-2.5">
        <button
          type="button"
          onClick={handleStartPause}
          className={`inline-flex h-11 min-w-36 items-center justify-center gap-2 rounded-xl px-6 text-sm font-extrabold text-[#0E0F12] transition-opacity hover:opacity-90 active:scale-[0.98] ${
            mode === "focus" ? "bg-[#E5A93C]" : "bg-[#4ADE80]"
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
          className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-[#262A33] bg-[#1D2028] px-4 text-sm font-semibold text-[#F4F5F7] transition-colors hover:border-[#6B7280]"
        >
          <RotateCcw className="h-4 w-4" />
          <span>{t.pomodoro.reset}</span>
        </button>
      </div>

      {/* Compact Duration Presets Row + Expandable Custom Duration */}
      <div className="mt-4 flex flex-wrap items-center justify-center gap-1.5">
        {presets.map((preset) => {
          const active = currentMins === preset;
          return (
            <button
              key={preset}
              type="button"
              disabled={isSessionLocked}
              onClick={() => applyDuration(mode, preset)}
              className={`h-8 rounded-lg border px-3 font-mono text-xs font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                active
                  ? mode === "focus"
                    ? "border-[#E5A93C] bg-[#E5A93C] text-[#0E0F12]"
                    : "border-[#4ADE80] bg-[#4ADE80] text-[#0E0F12]"
                  : "border-[#262A33] bg-[#0E0F12] text-[#9CA3AF] hover:border-[#6B7280] hover:text-[#F4F5F7]"
              }`}
            >
              {preset}m
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setShowCustomDuration((v) => !v)}
          aria-expanded={showCustomDuration}
          className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors ${
            showCustomDuration
              ? "border-[#E5A93C] bg-[#1D2028] text-[#E5A93C]"
              : "border-[#262A33] bg-[#0E0F12] text-[#9CA3AF] hover:text-[#F4F5F7]"
          }`}
        >
          <SlidersHorizontal className="h-3 w-3" />
          <span>{isAr ? "مخصص" : "Custom"}</span>
        </button>
      </div>

      {/* Expandable Custom Duration Slider & Stepper */}
      {showCustomDuration && (
        <div className="mt-3 rounded-xl border border-[#262A33] bg-[#0E0F12] p-3">
          <div className="mb-2 flex items-center justify-between text-[11px]">
            <span className="font-semibold text-[#9CA3AF]">
              {mode === "focus" ? t.pomodoro.focusDuration : t.pomodoro.breakDuration}{" "}
              <span dir="ltr" className="font-mono text-[#6B7280]">
                ({minMins}–{maxMins}m)
              </span>
            </span>
            {isSessionLocked && (
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#E5A93C]">
                <Lock className="h-3 w-3" />
                {t.pomodoro.lockedMidSession}
              </span>
            )}
          </div>
          <div className="flex items-center gap-3">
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
              className={`h-2 min-w-0 flex-1 cursor-pointer appearance-none rounded-full bg-[#262A33] disabled:cursor-not-allowed disabled:opacity-45 ${
                mode === "focus" ? "accent-[#E5A93C]" : "accent-[#4ADE80]"
              }`}
            />

            <div className="flex shrink-0 items-center rounded-lg border border-[#262A33] bg-[#16181D] p-0.5">
              <button
                type="button"
                disabled={isSessionLocked || currentMins <= minMins}
                onClick={() => applyDuration(mode, currentMins - 5)}
                aria-label="Decrease duration by 5 minutes"
                className="rounded-md p-1.5 text-[#9CA3AF] transition-colors hover:bg-[#1D2028] hover:text-[#F4F5F7] disabled:cursor-not-allowed disabled:opacity-35"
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
                onChange={(e) => setDurationDraft(e.target.value)}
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
                className="w-12 bg-transparent text-center font-mono text-xs font-bold text-[#F4F5F7] outline-none disabled:opacity-50"
              />
              <button
                type="button"
                disabled={isSessionLocked || currentMins >= maxMins}
                onClick={() => applyDuration(mode, currentMins + 5)}
                aria-label="Increase duration by 5 minutes"
                className="rounded-md p-1.5 text-[#9CA3AF] transition-colors hover:bg-[#1D2028] hover:text-[#F4F5F7] disabled:cursor-not-allowed disabled:opacity-35"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Focus Timer Rules & Rewards Info Modal */}
      {showInfoModal &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="safe-modal-pad fixed inset-0 z-[100] flex items-center justify-center bg-[#0E0F12]/90 p-4"
            role="dialog"
            aria-modal="true"
            aria-label={isAr ? "قواعد مؤقت التركيز" : "Focus Timer Rules"}
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowInfoModal(false);
            }}
          >
            <div className="w-full max-w-md rounded-2xl border border-[#262A33] bg-[#16181D] p-5">
              <div className="flex items-center justify-between border-b border-[#262A33] pb-3">
                <h3 className="text-sm font-extrabold text-[#F4F5F7]">
                  {t.pomodoro.title}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowInfoModal(false)}
                  aria-label={t.common.close}
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-[#262A33] bg-[#0E0F12] text-[#9CA3AF] hover:text-[#F4F5F7]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="mt-4 space-y-2.5 text-xs leading-relaxed text-[#9CA3AF]">
                <div className="rounded-xl border border-[#262A33] bg-[#0E0F12] p-3">
                  <p className="font-bold text-[#E5A93C]">
                    {t.pomodoro.subtitleFocus}
                  </p>
                  <p className="mt-1">
                    {t.pomodoro.previewExp(focusMinutes, previewStudyExp, previewRemainder)}
                  </p>
                </div>
                <div className="rounded-xl border border-[#262A33] bg-[#0E0F12] p-3">
                  <p className="font-bold text-[#4ADE80]">
                    {t.pomodoro.firstFocusLocks}
                  </p>
                  <p className="mt-1">{t.pomodoro.breakNoExp}</p>
                </div>
                <div className="rounded-xl border border-[#262A33] bg-[#0E0F12] p-3">
                  <p className="font-bold text-[#F4F5F7]">
                    {t.pomodoro.bankedTitle}
                  </p>
                  <p className="mt-1">{t.pomodoro.bankedSubtitle}</p>
                  <p className="mt-1 font-mono text-[11px] text-[#E5A93C]">
                    {t.pomodoro.bankedCounter(state.bankedMinutes)} ·{" "}
                    {t.pomodoro.todaySummary(
                      todayLog.focusedMinutes,
                      todayLog.pomodoroSessions
                    )}
                  </p>
                </div>
                <div className="rounded-xl border border-[#262A33] bg-[#0E0F12] p-3">
                  <p className="font-bold text-[#F4F5F7]">
                    {t.pomodoro.lockedMidSession}
                  </p>
                  <p className="mt-1" dir="ltr">
                    Focus: {MIN_FOCUS_MINUTES}–{MAX_FOCUS_MINUTES}m · Break:{" "}
                    {MIN_BREAK_MINUTES}–{MAX_BREAK_MINUTES}m
                  </p>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </section>
  );
});
