"use client";

import { memo, useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Bell,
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
  Settings2,
  Shield,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import {
  DeepFocusModal,
  DeepFocusReturnModal,
} from "@/components/dashboard/DeepFocusModal";
import {
  DeepFocusNative,
  isNativeAndroid,
  startNativeDeepFocusSession,
  stopNativeDeepFocusSession,
  updateNativeDeepFocusBlocklist,
} from "@/lib/deep-focus-plugin";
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
  playCompletionChime,
  playDeepFocusWarningTone,
  previewCompletionChime,
  unlockAudioContext,
} from "@/lib/sound-engine";
import { clearActiveTimerSession } from "@/lib/storage";
import {
  clearPersistedTimerSession,
  computeSessionRemainingMs,
  createRunningSession,
  DEEP_FOCUS_GRACE_MS,
  DEFAULT_DEEP_FOCUS_CONFIG,
  hasSessionCompleted,
  loadDeepFocusConfig,
  loadPersistedTimerSession,
  loadTimerPrefs,
  markSessionCompleted,
  pausePersistedSession,
  resumePersistedSession,
  saveDeepFocusConfig,
  savePersistedTimerSession,
  saveTimerPrefs,
  type PersistedTimerSession,
  type TimerMode,
} from "@/lib/timer-persistence";
import { useAuth } from "@/store/useAuthStore";
import { useGameStore } from "@/store/useGameStore";
import { useLanguage } from "@/store/useLanguageStore";
import type { DeepFocusConfig } from "@/types/game";

const FOCUS_PRESETS = [15, 25, 50, 90] as const;
const BREAK_PRESETS = [5, 10, 15, 30] as const;

function formatTimer(seconds: number): string {
  const clamped = Math.max(0, Math.ceil(seconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export interface TimerStatusSnapshot {
  isRunning: boolean;
  formatted: string;
  mode: "focus" | "break";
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
    updateDeepFocusConfig,
    pushToast,
  } = useGameStore();
  const { isAr, t } = useLanguage();

  const incompleteTasks = todayTasks.filter((tk) => !tk.completed);
  const activeTask =
    incompleteTasks.find((tk) => tk.id === activeTaskId) ?? null;

  const [mode, setMode] = useState<TimerMode>("focus");
  const [focusMinutes, setFocusMinutes] = useState(DEFAULT_FOCUS_MINUTES);
  const [breakMinutes, setBreakMinutes] = useState(DEFAULT_BREAK_MINUTES);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [autoStartRest, setAutoStartRest] = useState(false);
  const [autoStartFocus, setAutoStartFocus] = useState(false);
  const [prefsHydrated, setPrefsHydrated] = useState(false);

  const [totalSeconds, setTotalSeconds] = useState(DEFAULT_FOCUS_MINUTES * 60);
  const [remainingSeconds, setRemainingSeconds] = useState(
    DEFAULT_FOCUS_MINUTES * 60
  );
  const [isRunning, setIsRunning] = useState(false);
  const [durationDraft, setDurationDraft] = useState<string | null>(null);
  const [showCustomDuration, setShowCustomDuration] = useState(false);
  const [showInfoModal, setShowInfoModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showDeepFocusModal, setShowDeepFocusModal] = useState(false);

  // Completion transition prompt ("Start Rest" after Focus, "Start Focus" after Rest)
  const [completedBannerMode, setCompletedBannerMode] =
    useState<TimerMode | null>(null);

  // Deep Focus config & Web 30-second grace alert state
  const [deepFocusConfig, setDeepFocusConfig] = useState<DeepFocusConfig>(
    DEFAULT_DEEP_FOCUS_CONFIG
  );
  const [graceCountdownSec, setGraceCountdownSec] = useState<number | null>(null);
  const [returnModalState, setReturnModalState] = useState<{
    open: boolean;
    awaySeconds: number;
    violations: number;
  }>({ open: false, awaySeconds: 0, violations: 0 });

  const sessionRef = useRef<PersistedTimerSession | null>(null);
  const completedGuardRef = useRef<Set<string>>(new Set());
  const hasInitializedRef = useRef(false);
  const prevUserIdRef = useRef<string | null>(null);
  const prevResetNonceRef = useRef<number | null>(null);
  const soundEnabledRef = useRef(soundEnabled);
  const autoStartRestRef = useRef(autoStartRest);
  const autoStartFocusRef = useRef(autoStartFocus);
  const focusMinutesRef = useRef(focusMinutes);
  const breakMinutesRef = useRef(breakMinutes);
  const deepFocusConfigRef = useRef(deepFocusConfig);
  const activeTaskIdRef = useRef(activeTaskId);
  const graceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
    autoStartRestRef.current = autoStartRest;
    autoStartFocusRef.current = autoStartFocus;
    focusMinutesRef.current = focusMinutes;
    breakMinutesRef.current = breakMinutes;
    deepFocusConfigRef.current = deepFocusConfig;
    activeTaskIdRef.current = activeTaskId;
  }, [
    soundEnabled,
    autoStartRest,
    autoStartFocus,
    focusMinutes,
    breakMinutes,
    deepFocusConfig,
    activeTaskId,
  ]);

  useEffect(() => {
    if (!onTimerStatusChange) return;
    onTimerStatusChange({
      isRunning,
      formatted: formatTimer(remainingSeconds),
      mode: mode === "focus" ? "focus" : "break",
    });
  }, [isRunning, remainingSeconds, mode, onTimerStatusChange]);

  // Helper to start a fresh wall-clock session for either Focus or Rest
  const launchFreshSession = useCallback(
    (targetMode: TimerMode, durationMins?: number) => {
      unlockAudioContext();
      const mins =
        targetMode === "focus"
          ? clampFocusMinutes(durationMins ?? focusMinutesRef.current)
          : clampBreakMinutes(durationMins ?? breakMinutesRef.current);
      const durationMs = mins * 60_000;
      const deepOn =
        targetMode === "focus" && Boolean(deepFocusConfigRef.current.enabled);
      const nextSession = createRunningSession({
        mode: targetMode,
        durationMs,
        now: Date.now(),
        deepFocusEnabled: deepOn,
        linkedTaskId: targetMode === "focus" ? activeTaskIdRef.current : null,
      });

      sessionRef.current = nextSession;
      savePersistedTimerSession(nextSession);

      setCompletedBannerMode(null);
      setGraceCountdownSec(null);
      setMode(targetMode);
      setTotalSeconds(mins * 60);
      setRemainingSeconds(mins * 60);
      setIsRunning(true);

      if (deepOn && isNativeAndroid()) {
        void startNativeDeepFocusSession({
          sessionId: nextSession.sessionId,
          expectedEndAtMs: nextSession.expectedEndAtMs,
          blockedPackages: deepFocusConfigRef.current.blockedPackages,
          blockedDomains: deepFocusConfigRef.current.blockedDomains,
        });
      } else if (isNativeAndroid()) {
        void stopNativeDeepFocusSession();
      }
    },
    []
  );

  // Unified session completion handler (idempotent via sessionId)
  const completeActiveSession = useCallback(
    (finished: PersistedTimerSession, opts?: { fromHydration?: boolean }) => {
      if (
        completedGuardRef.current.has(finished.sessionId) ||
        hasSessionCompleted(finished.sessionId)
      ) {
        clearPersistedTimerSession();
        sessionRef.current = null;
        return;
      }
      completedGuardRef.current.add(finished.sessionId);
      markSessionCompleted(finished.sessionId);
      clearPersistedTimerSession();
      sessionRef.current = null;
      if (graceTimerRef.current) {
        clearTimeout(graceTimerRef.current);
        graceTimerRef.current = null;
      }
      setGraceCountdownSec(null);
      setIsRunning(false);

      if (isNativeAndroid()) {
        void stopNativeDeepFocusSession();
      }

      if (soundEnabledRef.current) {
        playCompletionChime(finished.mode);
      }

      if (finished.mode === "focus") {
        const completedMins = clampFocusMinutes(
          Math.round(finished.durationMs / 60_000)
        );
        completePomodoro(
          completedMins,
          finished.linkedTaskId ?? activeTaskIdRef.current,
          finished.startedAtMs
        );

        if (autoStartRestRef.current && !opts?.fromHydration) {
          launchFreshSession("rest");
          return;
        }
        setCompletedBannerMode("focus");
        setMode("rest");
        const nextBreakSec = breakMinutesRef.current * 60;
        setTotalSeconds(nextBreakSec);
        setRemainingSeconds(nextBreakSec);
      } else {
        // Rest NEVER awards Focus EXP
        if (autoStartFocusRef.current && !opts?.fromHydration) {
          launchFreshSession("focus");
          return;
        }
        setCompletedBannerMode("rest");
        setMode("focus");
        const nextFocusSec = focusMinutesRef.current * 60;
        setTotalSeconds(nextFocusSec);
        setRemainingSeconds(nextFocusSec);
      }
    },
    [completePomodoro, launchFreshSession]
  );

  // Hydrate prefs, Deep Focus config (merged with cloud state), and wall-clock session on mount
  useEffect(() => {
    if (!isHydrated || hasInitializedRef.current) return;
    hasInitializedRef.current = true;

    const prefs = loadTimerPrefs();
    const localDeep = loadDeepFocusConfig();
    const cloudDeep = state.deepFocusConfig;
    const mergedDeep =
      cloudDeep && (cloudDeep.updatedAt ?? 0) > (localDeep.updatedAt ?? 0)
        ? cloudDeep
        : localDeep;
    saveDeepFocusConfig(mergedDeep);

    const saved = loadPersistedTimerSession();
    const now = Date.now();

    queueMicrotask(() => {
      setFocusMinutes(prefs.focusMinutes);
      setBreakMinutes(prefs.breakMinutes);
      setSoundEnabled(prefs.soundEnabled);
      setAutoStartRest(prefs.autoStartRest);
      setAutoStartFocus(prefs.autoStartFocus);
      setDeepFocusConfig(mergedDeep);
      focusMinutesRef.current = prefs.focusMinutes;
      breakMinutesRef.current = prefs.breakMinutes;
      soundEnabledRef.current = prefs.soundEnabled;
      autoStartRestRef.current = prefs.autoStartRest;
      autoStartFocusRef.current = prefs.autoStartFocus;
      deepFocusConfigRef.current = mergedDeep;
      setPrefsHydrated(true);

      if (!saved || saved.status === "completed") {
        setMode("focus");
        setTotalSeconds(prefs.focusMinutes * 60);
        setRemainingSeconds(prefs.focusMinutes * 60);
        return;
      }

      if (saved.status === "paused") {
        const remMs = computeSessionRemainingMs(saved, now);
        const totalSec = Math.max(1, Math.round(saved.durationMs / 1000));
        sessionRef.current = saved;
        setMode(saved.mode);
        setTotalSeconds(totalSec);
        setRemainingSeconds(remMs / 1000);
        setIsRunning(false);
        if (saved.linkedTaskId) setActiveTaskId(saved.linkedTaskId);
        return;
      }

      // saved.status === "running"
      const remMs = computeSessionRemainingMs(saved, now);
      if (remMs <= 0) {
        completeActiveSession(saved, { fromHydration: true });
        return;
      }

      const totalSec = Math.max(1, Math.round(saved.durationMs / 1000));
      sessionRef.current = saved;
      setMode(saved.mode);
      setTotalSeconds(totalSec);
      setRemainingSeconds(remMs / 1000);
      setIsRunning(true);
      if (saved.linkedTaskId) setActiveTaskId(saved.linkedTaskId);

      if (saved.mode === "focus" && saved.deepFocusEnabled && isNativeAndroid()) {
        void startNativeDeepFocusSession({
          sessionId: saved.sessionId,
          expectedEndAtMs: saved.expectedEndAtMs,
          blockedPackages: mergedDeep.blockedPackages,
          blockedDomains: mergedDeep.blockedDomains,
        });
      }
    });
  }, [isHydrated, state.deepFocusConfig, completeActiveSession, setActiveTaskId]);

  // Persist user preferences whenever updated
  useEffect(() => {
    if (!prefsHydrated) return;
    saveTimerPrefs({
      focusMinutes,
      breakMinutes,
      soundEnabled,
      autoStartRest,
      autoStartFocus,
    });
  }, [prefsHydrated, focusMinutes, breakMinutes, soundEnabled, autoStartRest, autoStartFocus]);

  // Persist & sync Deep Focus config changes (Web -> Supabase -> Android)
  const handleDeepFocusConfigChange = useCallback(
    (next: DeepFocusConfig) => {
      setDeepFocusConfig(next);
      deepFocusConfigRef.current = next;
      saveDeepFocusConfig(next);
      updateDeepFocusConfig(next);

      if (isNativeAndroid()) {
        void updateNativeDeepFocusBlocklist({
          blockedPackages: next.blockedPackages,
          blockedDomains: next.blockedDomains,
        });
        const cur = sessionRef.current;
        if (cur && cur.status === "running" && cur.mode === "focus") {
          const updated: PersistedTimerSession = {
            ...cur,
            deepFocusEnabled: next.enabled,
          };
          sessionRef.current = updated;
          savePersistedTimerSession(updated);
          if (next.enabled) {
            void startNativeDeepFocusSession({
              sessionId: updated.sessionId,
              expectedEndAtMs: updated.expectedEndAtMs,
              blockedPackages: next.blockedPackages,
              blockedDomains: next.blockedDomains,
            });
          } else {
            void stopNativeDeepFocusSession();
          }
        }
      }
    },
    [updateDeepFocusConfig]
  );

  // Sync linkedTaskId into active persisted session
  useEffect(() => {
    const cur = sessionRef.current;
    if (!cur || cur.mode !== "focus") return;
    if (cur.linkedTaskId !== activeTaskId) {
      const updated: PersistedTimerSession = {
        ...cur,
        linkedTaskId: activeTaskId,
      };
      sessionRef.current = updated;
      savePersistedTimerSession(updated);
    }
  }, [activeTaskId]);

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
    clearPersistedTimerSession();
    if (isNativeAndroid()) void stopNativeDeepFocusSession();
    sessionRef.current = null;
    queueMicrotask(() => {
      setIsRunning(false);
      setCompletedBannerMode(null);
      setGraceCountdownSec(null);
      setMode("focus");
      setTotalSeconds(focusMinutes * 60);
      setRemainingSeconds(focusMinutes * 60);
    });
  }, [user?.id, accountBadges.resetNonce, focusMinutes]);

  // Anti-drift wall-clock countdown + Web visibilitychange / focus reconciliation
  useEffect(() => {
    if (!isRunning) return;

    const reconcile = () => {
      const cur = sessionRef.current;
      if (!cur || cur.status !== "running") return;
      const remMs = computeSessionRemainingMs(cur, Date.now());
      setRemainingSeconds(remMs / 1000);
      if (remMs <= 0) {
        completeActiveSession(cur);
      }
    };

    const interval = setInterval(reconcile, 200);
    const onFocus = () => reconcile();
    window.addEventListener("focus", onFocus);

    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", onFocus);
    };
  }, [isRunning, completeActiveSession]);

  // Web Deep Focus 30-second tab-leave grace alert + anti-drift visibility reconcile
  useEffect(() => {
    if (!isRunning) return;

    const handleVisibilityChange = () => {
      const cur = sessionRef.current;
      if (!cur || cur.status !== "running") return;

      // Always reconcile wall-clock time on visibility change
      const remMs = computeSessionRemainingMs(cur, Date.now());
      setRemainingSeconds(remMs / 1000);
      if (remMs <= 0) {
        completeActiveSession(cur);
        return;
      }

      // Only enforce Web tab-leave guard when Deep Focus is ON for a Focus session
      if (
        isNativeAndroid() ||
        cur.mode !== "focus" ||
        !deepFocusConfigRef.current.enabled
      ) {
        return;
      }

      if (document.hidden) {
        const started = Date.now();
        const updated: PersistedTimerSession = {
          ...cur,
          graceStartedAtMs: started,
        };
        sessionRef.current = updated;
        savePersistedTimerSession(updated);
        setGraceCountdownSec(30);

        if (soundEnabledRef.current) {
          playDeepFocusWarningTone();
        }
        if (
          typeof window !== "undefined" &&
          "Notification" in window &&
          Notification.permission === "granted"
        ) {
          try {
            new Notification(
              isAr ? "تنبيه التركيز العميق" : "Deep Focus Alert",
              {
                body: isAr
                  ? "عُد إلى Levelia Focus خلال 30 ثانية للحفاظ على جلستك."
                  : "Return to Levelia Focus within 30 seconds to keep your session intact.",
              }
            );
          } catch {
            // Ignore notification errors
          }
        }
        if (graceTimerRef.current) clearTimeout(graceTimerRef.current);
        graceTimerRef.current = setTimeout(() => {
          setGraceCountdownSec(0);
        }, DEEP_FOCUS_GRACE_MS);
      } else {
        // User returned to the tab
        if (graceTimerRef.current) {
          clearTimeout(graceTimerRef.current);
          graceTimerRef.current = null;
        }
        const graceStart = cur.graceStartedAtMs;
        if (!graceStart) {
          setGraceCountdownSec(null);
          return;
        }
        const awayMs = Math.max(0, Date.now() - graceStart);
        if (awayMs < DEEP_FOCUS_GRACE_MS) {
          const cleared: PersistedTimerSession = {
            ...cur,
            graceStartedAtMs: null,
          };
          sessionRef.current = cleared;
          savePersistedTimerSession(cleared);
          setGraceCountdownSec(null);
          pushToast({
            tone: "info",
            title: isAr
              ? "عدت خلال المهلة — مستمرون"
              : "Returned in time — Focus uninterrupted",
          });
        } else {
          const nextViolations = (cur.deepFocusViolations ?? 0) + 1;
          const flagged: PersistedTimerSession = {
            ...cur,
            graceStartedAtMs: null,
            deepFocusViolations: nextViolations,
          };
          sessionRef.current = flagged;
          savePersistedTimerSession(flagged);
          setGraceCountdownSec(null);
          setReturnModalState({
            open: true,
            awaySeconds: Math.round(awayMs / 1000),
            violations: nextViolations,
          });
        }
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      if (graceTimerRef.current) {
        clearTimeout(graceTimerRef.current);
        graceTimerRef.current = null;
      }
    };
  }, [isRunning, completeActiveSession, pushToast, isAr]);

  // Android native DeepFocusPlugin events
  useEffect(() => {
    if (!isNativeAndroid()) return;
    let disposed = false;
    const handles: Array<{ remove: () => Promise<void> }> = [];

    void (async () => {
      try {
        const h1 = await DeepFocusNative.addListener("graceAlert", (ev) => {
          if (disposed) return;
          setGraceCountdownSec(ev.remainingSeconds);
        });
        const h2 = await DeepFocusNative.addListener("graceCancelled", () => {
          if (disposed) return;
          setGraceCountdownSec(null);
        });
        const h3 = await DeepFocusNative.addListener("violation", (ev) => {
          if (disposed) return;
          setGraceCountdownSec(null);
          const cur = sessionRef.current;
          const nextViolations = (cur?.deepFocusViolations ?? 0) + 1;
          if (cur) {
            const updated: PersistedTimerSession = {
              ...cur,
              deepFocusViolations: nextViolations,
            };
            sessionRef.current = updated;
            savePersistedTimerSession(updated);
          }
          setReturnModalState({
            open: true,
            awaySeconds: 30,
            violations: nextViolations,
          });
          pushToast({
            tone: "warning",
            title: isAr ? "مخالفة تركيز عميق" : "Deep Focus Break",
            description: ev.target,
          });
        });
        handles.push(h1, h2, h3);
      } catch {
        // Ignore listener registration errors
      }
    })();

    return () => {
      disposed = true;
      for (const h of handles) {
        void h.remove().catch(() => {});
      }
    };
  }, [isAr, pushToast]);

  // Close info/settings modals on Escape
  useEffect(() => {
    if (!showInfoModal && !showSettingsModal) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setShowInfoModal(false);
        setShowSettingsModal(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [showInfoModal, showSettingsModal]);

  const isSessionLocked = isRunning || remainingSeconds < totalSeconds - 0.1;

  const switchMode = (nextMode: TimerMode) => {
    const mins = nextMode === "focus" ? focusMinutes : breakMinutes;
    clearPersistedTimerSession();
    if (isNativeAndroid()) void stopNativeDeepFocusSession();
    sessionRef.current = null;
    setCompletedBannerMode(null);
    setGraceCountdownSec(null);
    setIsRunning(false);
    setMode(nextMode);
    setTotalSeconds(mins * 60);
    setRemainingSeconds(mins * 60);
  };

  const applyDuration = (targetMode: TimerMode, rawMinutes: number) => {
    if (isSessionLocked) return;
    if (targetMode === "focus") {
      const clamped = clampFocusMinutes(rawMinutes);
      setFocusMinutes(clamped);
      if (mode === "focus") {
        setTotalSeconds(clamped * 60);
        setRemainingSeconds(clamped * 60);
      }
    } else {
      const clamped = clampBreakMinutes(rawMinutes);
      setBreakMinutes(clamped);
      if (mode === "rest") {
        setTotalSeconds(clamped * 60);
        setRemainingSeconds(clamped * 60);
      }
    }
  };

  const handleStartPause = () => {
    if (isRunning) {
      const cur = sessionRef.current;
      if (cur) {
        const paused = pausePersistedSession(cur, Date.now());
        sessionRef.current = paused;
        savePersistedTimerSession(paused);
        setRemainingSeconds(computeSessionRemainingMs(paused, Date.now()) / 1000);
      }
      setGraceCountdownSec(null);
      setIsRunning(false);
      if (isNativeAndroid()) void stopNativeDeepFocusSession();
      return;
    }

    // Unlock AudioContext on explicit user gesture so chime plays after long sessions
    unlockAudioContext();
    setCompletedBannerMode(null);

    const cur = sessionRef.current;
    if (cur && cur.status === "paused" && cur.mode === mode) {
      const resumed = resumePersistedSession(cur, Date.now());
      sessionRef.current = resumed;
      savePersistedTimerSession(resumed);
      setRemainingSeconds(computeSessionRemainingMs(resumed, Date.now()) / 1000);
      setIsRunning(true);
      if (resumed.mode === "focus" && resumed.deepFocusEnabled && isNativeAndroid()) {
        void startNativeDeepFocusSession({
          sessionId: resumed.sessionId,
          expectedEndAtMs: resumed.expectedEndAtMs,
          blockedPackages: deepFocusConfigRef.current.blockedPackages,
          blockedDomains: deepFocusConfigRef.current.blockedDomains,
        });
      }
      return;
    }

    launchFreshSession(mode);
  };

  const handleReset = () => {
    const duration = (mode === "focus" ? focusMinutes : breakMinutes) * 60;
    clearPersistedTimerSession();
    if (isNativeAndroid()) void stopNativeDeepFocusSession();
    sessionRef.current = null;
    setCompletedBannerMode(null);
    setGraceCountdownSec(null);
    setIsRunning(false);
    setTotalSeconds(duration);
    setRemainingSeconds(duration);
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
            onClick={() => switchMode("rest")}
            className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
              mode === "rest"
                ? "bg-[#4ADE80] text-[#0E0F12]"
                : "text-[#9CA3AF] hover:text-[#F4F5F7]"
            }`}
          >
            {isAr ? "راحة" : "Rest"}
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {/* Deep Focus Toggle / Manager Button */}
          <button
            type="button"
            onClick={() => setShowDeepFocusModal(true)}
            title={isAr ? "وضع التركيز العميق" : "Deep Focus & Blocklist"}
            aria-label={isAr ? "وضع التركيز العميق" : "Deep Focus"}
            className={`inline-flex h-8 items-center gap-1 rounded-full border px-2.5 text-[11px] font-bold transition-colors ${
              deepFocusConfig.enabled
                ? "border-[#E5A93C]/60 bg-[#E5A93C]/15 text-[#E5A93C]"
                : "border-[#262A33] bg-[#0E0F12] text-[#9CA3AF] hover:text-[#F4F5F7]"
            }`}
          >
            <Shield className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">
              {isAr ? "عميق" : "Deep"}
            </span>
          </button>

          {/* Quick Mute/Unmute */}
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

          {/* Timer Settings (Audio Preview + Auto-Start Chaining) */}
          <button
            type="button"
            onClick={() => setShowSettingsModal(true)}
            title={isAr ? "إعدادات المؤقت والصوت" : "Timer & Sound Settings"}
            aria-label={isAr ? "إعدادات المؤقت والصوت" : "Timer settings"}
            className="flex h-8 w-8 items-center justify-center rounded-full border border-[#262A33] bg-[#0E0F12] text-[#9CA3AF] transition-colors hover:border-[#E5A93C] hover:text-[#E5A93C]"
          >
            <Settings2 className="h-3.5 w-3.5" />
          </button>

          {/* Rules Info */}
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

      {/* Completion Transition Banner (Focus -> Start Rest, Rest -> Start Focus) */}
      {completedBannerMode && !isRunning && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#4ADE80]/40 bg-[#0E0F12] px-3.5 py-2.5">
          <p className="text-xs font-bold text-[#F4F5F7]">
            {completedBannerMode === "focus"
              ? isAr
                ? "اكتملت جلسة التركيز! خذ استراحة الآن؟"
                : "Focus session complete! Ready for a rest?"
              : isAr
                ? "انتهت الاستراحة! مستعد لجلسة تركيز؟"
                : "Rest finished! Ready to focus again?"}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                launchFreshSession(
                  completedBannerMode === "focus" ? "rest" : "focus"
                )
              }
              className={`rounded-lg px-3 py-1.5 text-xs font-extrabold text-[#0E0F12] ${
                completedBannerMode === "focus"
                  ? "bg-[#4ADE80]"
                  : "bg-[#E5A93C]"
              }`}
            >
              {completedBannerMode === "focus"
                ? isAr
                  ? `ابدأ الراحة (${breakMinutes}د)`
                  : `Start Rest (${breakMinutes}m)`
                : isAr
                  ? `ابدأ التركيز (${focusMinutes}د)`
                  : `Start Focus (${focusMinutes}m)`}
            </button>
            <button
              type="button"
              onClick={() => setCompletedBannerMode(null)}
              aria-label={isAr ? "إخفاء" : "Dismiss"}
              className="text-[#6B7280] hover:text-[#F4F5F7]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Active Deep Focus Grace Alert Strip */}
      {graceCountdownSec !== null && (
        <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-[#EF4444]/50 bg-[#EF4444]/10 px-3.5 py-2 text-xs font-bold text-[#EF4444]">
          <span className="flex items-center gap-1.5">
            <Bell className="h-3.5 w-3.5" />
            {isAr
              ? `عُد إلى Levelia Focus خلال ${graceCountdownSec} ثانية`
              : `Return to Levelia Focus within ${graceCountdownSec}s`}
          </span>
        </div>
      )}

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

      {/* Centered Circular Timer + Compact Side Rail */}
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

        {/* Side Progress Rail */}
        <div className="flex w-full items-center justify-center gap-3 rounded-xl border border-[#262A33] bg-[#0E0F12] px-3 py-2.5 sm:w-24 sm:flex-col sm:gap-3 sm:py-3">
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
              <Check
                className="h-3 w-3 text-[#4ADE80]"
                aria-label={t.pomodoro.dailyStreakSecured}
              />
            )}
          </div>

          <div className="h-6 w-px bg-[#262A33] sm:h-px sm:w-full" aria-hidden="true" />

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
      <div className="flex flex-wrap items-center justify-center gap-2.5">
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
              {remainingSeconds < totalSeconds - 0.1 && remainingSeconds > 0
                ? t.pomodoro.resume
                : mode === "rest"
                  ? isAr
                    ? "ابدأ الراحة"
                    : "Start Rest"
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

      {/* Timer & Sound Settings Modal */}
      {showSettingsModal &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-[#0E0F12]/92 p-4"
            role="dialog"
            aria-modal="true"
            aria-label={isAr ? "إعدادات المؤقت والصوت" : "Timer & Sound Settings"}
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowSettingsModal(false);
            }}
          >
            <div className="w-full max-w-sm space-y-4 rounded-2xl border border-[#262A33] bg-[#16181D] p-5">
              <div className="flex items-center justify-between border-b border-[#262A33] pb-3">
                <h3 className="text-sm font-extrabold text-[#F4F5F7]">
                  {isAr ? "إعدادات المؤقت والصوت" : "Timer & Sound Settings"}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowSettingsModal(false)}
                  aria-label={t.common.close}
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-[#262A33] bg-[#0E0F12] text-[#9CA3AF] hover:text-[#F4F5F7]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-3 text-xs">
                <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[#262A33] bg-[#0E0F12] px-3.5 py-3">
                  <div>
                    <p className="font-bold text-[#F4F5F7]">
                      {isAr ? "صوت انتهاء الجلسة" : "Completion Sound"}
                    </p>
                    <p className="text-[11px] text-[#6B7280]">
                      {isAr
                        ? "نغمة هادئة عند 00:00"
                        : "Warm harmonic chime at 00:00"}
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={soundEnabled}
                    onChange={(e) => setSoundEnabled(e.target.checked)}
                    className="h-4 w-4 accent-[#E5A93C]"
                  />
                </label>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => previewCompletionChime("focus")}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#262A33] bg-[#0E0F12] px-3 py-2 text-[11px] font-bold text-[#E5A93C] hover:border-[#E5A93C]/60"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                    {isAr ? "تجربة صوت التركيز" : "Preview Focus"}
                  </button>
                  <button
                    type="button"
                    onClick={() => previewCompletionChime("rest")}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#262A33] bg-[#0E0F12] px-3 py-2 text-[11px] font-bold text-[#4ADE80] hover:border-[#4ADE80]/60"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                    {isAr ? "تجربة صوت الراحة" : "Preview Rest"}
                  </button>
                </div>

                <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[#262A33] bg-[#0E0F12] px-3.5 py-3">
                  <div>
                    <p className="font-bold text-[#F4F5F7]">
                      {isAr ? "بدء الراحة تلقائياً" : "Auto-start Rest"}
                    </p>
                    <p className="text-[11px] text-[#6B7280]">
                      {isAr
                        ? "بعد انتهاء جلسة التركيز"
                        : "Automatically chain into Rest after Focus"}
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={autoStartRest}
                    onChange={(e) => setAutoStartRest(e.target.checked)}
                    className="h-4 w-4 accent-[#4ADE80]"
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[#262A33] bg-[#0E0F12] px-3.5 py-3">
                  <div>
                    <p className="font-bold text-[#F4F5F7]">
                      {isAr ? "بدء التركيز تلقائياً" : "Auto-start Focus"}
                    </p>
                    <p className="text-[11px] text-[#6B7280]">
                      {isAr
                        ? "بعد انتهاء الاستراحة"
                        : "Automatically return to Focus after Rest"}
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={autoStartFocus}
                    onChange={(e) => setAutoStartFocus(e.target.checked)}
                    className="h-4 w-4 accent-[#E5A93C]"
                  />
                </label>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Focus Timer Rules & Rewards Info Modal */}
      {showInfoModal &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="safe-modal-pad fixed inset-0 z-[100] flex items-center justify-center bg-[#0E0F12]/92 p-4"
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
                    Focus: {MIN_FOCUS_MINUTES}–{MAX_FOCUS_MINUTES}m · Rest:{" "}
                    {MIN_BREAK_MINUTES}–{MAX_BREAK_MINUTES}m
                  </p>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Deep Focus Blocklist & Permissions Modal */}
      <DeepFocusModal
        open={showDeepFocusModal}
        onClose={() => setShowDeepFocusModal(false)}
        config={deepFocusConfig}
        onChangeConfig={handleDeepFocusConfigChange}
      />

      {/* Web / Android Deep Focus Return Modal */}
      <DeepFocusReturnModal
        open={returnModalState.open}
        awaySeconds={returnModalState.awaySeconds}
        violations={returnModalState.violations}
        onContinue={() =>
          setReturnModalState((prev) => ({ ...prev, open: false }))
        }
        onReset={() => {
          setReturnModalState((prev) => ({ ...prev, open: false }));
          handleReset();
        }}
      />
    </section>
  );
});
