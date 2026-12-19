"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Coffee,
  Flame,
  Pause,
  Play,
  RotateCcw,
  Timer,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useGameStore } from "@/store/useGameStore";

type TimerMode = "focus" | "break";

const FOCUS_DURATION_SEC = 25 * 60;
const BREAK_DURATION_SEC = 5 * 60;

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

export function PomodoroTimer() {
  const { state, todayLog, completePomodoro } = useGameStore();

  const [mode, setMode] = useState<TimerMode>("focus");
  const [totalSeconds, setTotalSeconds] = useState(FOCUS_DURATION_SEC);
  const [remainingSeconds, setRemainingSeconds] = useState(FOCUS_DURATION_SEC);
  const [isRunning, setIsRunning] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);

  const targetEndRef = useRef<number | null>(null);
  const completedGuardRef = useRef(false);

  const handleTimerComplete = useCallback(
    (finishedMode: TimerMode) => {
      if (completedGuardRef.current) return;
      completedGuardRef.current = true;
      setIsRunning(false);
      targetEndRef.current = null;

      if (soundEnabled) playChime();

      if (finishedMode === "focus") {
        completePomodoro(25);
        setTotalSeconds(FOCUS_DURATION_SEC);
        setRemainingSeconds(FOCUS_DURATION_SEC);
      } else {
        setMode("focus");
        setTotalSeconds(FOCUS_DURATION_SEC);
        setRemainingSeconds(FOCUS_DURATION_SEC);
      }
    },
    [completePomodoro, soundEnabled]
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
    const duration =
      nextMode === "focus" ? FOCUS_DURATION_SEC : BREAK_DURATION_SEC;
    setIsRunning(false);
    targetEndRef.current = null;
    completedGuardRef.current = false;
    setMode(nextMode);
    setTotalSeconds(duration);
    setRemainingSeconds(duration);
  };

  const handleStartPause = () => {
    if (isRunning) {
      const end = targetEndRef.current;
      if (end) {
        setRemainingSeconds(Math.max(0, (end - Date.now()) / 1000));
      }
      targetEndRef.current = null;
      setIsRunning(false);
    } else {
      completedGuardRef.current = false;
      const nextSeconds =
        remainingSeconds <= 0.1 ? totalSeconds : remainingSeconds;
      setRemainingSeconds(nextSeconds);
      targetEndRef.current = Date.now() + nextSeconds * 1000;
      setIsRunning(true);
    }
  };

  const handleReset = () => {
    const duration = mode === "focus" ? FOCUS_DURATION_SEC : BREAK_DURATION_SEC;
    setIsRunning(false);
    targetEndRef.current = null;
    completedGuardRef.current = false;
    setTotalSeconds(duration);
    setRemainingSeconds(duration);
  };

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
              Pomodoro Arena
            </h2>
            <p className="text-xs text-slate-400">
              {mode === "focus"
                ? "+1 Gen EXP / 10 mins • First 25m locks +10 Streak EXP"
                : "Short recharge before your next quest block"}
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
              Focus 25m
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
              Break 5m
            </button>
          </div>
          <button
            type="button"
            onClick={() => setSoundEnabled((v) => !v)}
            title={
              soundEnabled
                ? "Mute completion chime"
                : "Enable completion chime"
            }
            aria-label={soundEnabled ? "Mute chime" : "Enable chime"}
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

      {/* Circular Countdown Hero */}
      <div className="my-6 flex flex-col items-center justify-center">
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
              {mode === "focus" ? "Deep Focus" : "Rest Mode"}
            </span>
            <span className="mt-2 font-mono text-5xl font-bold tracking-tight text-slate-50 sm:text-[54px]">
              {formatTimer(remainingSeconds)}
            </span>
            <span className="mt-1.5 text-xs text-slate-400">
              {todayLog.pomodoroStreakDone ? (
                <span className="inline-flex items-center gap-1 text-orange-300">
                  <Flame className="h-3.5 w-3.5" />
                  Daily streak secured
                </span>
              ) : (
                "1st 25m awards +10 Streak EXP"
              )}
            </span>
          </div>
        </div>

        {/* Controls */}
        <div className="mt-6 flex items-center gap-3">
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
                Pause
              </>
            ) : (
              <>
                <Play className="h-4 w-4 fill-current" />
                {remainingSeconds < totalSeconds && remainingSeconds > 0
                  ? "Resume"
                  : "Start"}
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-900/80 px-4 py-3 text-sm font-semibold text-slate-300 transition hover:border-slate-500 hover:text-slate-100"
          >
            <RotateCcw className="h-4 w-4" />
            Reset
          </button>
        </div>
      </div>

      {/* Banked Minutes Progress Bar */}
      <div className="rounded-xl border border-slate-700/60 bg-slate-950/60 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-300">
              Banked Study Minutes
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Carries over across sessions toward your next +1 General EXP
            </p>
          </div>
          <div className="text-right">
            <span className="font-mono text-sm font-bold text-sky-300">
              {state.bankedMinutes}/10 mins banked
            </span>
            <p className="font-mono text-[11px] text-slate-400">
              Today: {todayLog.focusedMinutes}m ({todayLog.pomodoroSessions}{" "}
              {todayLog.pomodoroSessions === 1 ? "session" : "sessions"})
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
}
