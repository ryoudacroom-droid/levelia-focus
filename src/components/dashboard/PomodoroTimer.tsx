"use client";
import {useTour} from "../guide/LiveTour";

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
import { DeepFocusModal } from "@/components/dashboard/DeepFocusModal";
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
  clearDeepFocusCancelledFlag,
  clearPersistedTimerSession,
  computeSessionRemainingMs,
  createRunningSession,
  DEEP_FOCUS_GRACE_MS,
  DEEP_FOCUS_HEARTBEAT_INTERVAL_MS,
  DEFAULT_DEEP_FOCUS_CONFIG,
  hasDeepFocusCancelledFlag,
  hasSessionCompleted,
  loadDeepFocusConfig,
  loadPersistedTimerSession,
  loadTimerPrefs,
  markSessionCompleted,
  pausePersistedSession,
  resolveDeepFocusReturn,
  resumePersistedSession,
  sanitizeDeepFocusConfig,
  saveDeepFocusConfig,
  savePersistedTimerSession,
  saveTimerPrefs,
  setDeepFocusCancelledFlag,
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
  locked:boolean;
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
  const tour=useTour();
  const [seconds, tick] = useState(5);
  const [running, run] = useState(false);
  useEffect(() => {
    if (tour.step !== "pause") {
      run(false);
      tick(5);
      return;
    }
    if (!running) return;
    const started = performance.now();
    const previousMs = (5 - seconds) * 1000;
    const handle = setInterval(() => {
      const elapsed = previousMs + performance.now() - started;
      tick(Math.max(0, 5 - elapsed / 1000));
      if (elapsed >= 5000) {
        clearInterval(handle);
        run(false);
        tour.completeDemo(elapsed);
      }
    }, 100);
    return () => clearInterval(handle);
  }, [tour.step, running]);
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
  const [showCancelledModal, setShowCancelledModal] = useState(false);
  const [hasActiveFocusSession, setHasActiveFocusSession] = useState(false);
  const [notifPerm, setNotifPerm] = useState<
    NotificationPermission | "unsupported"
  >("unsupported");

  // Completion transition prompt ("Start Rest" after Focus, "Start Focus" after Rest)
  const [completedBannerMode, setCompletedBannerMode] =
    useState<TimerMode | null>(null);

  // Deep Focus config (enabled flag only; no blocklist)
  const [deepFocusConfig, setDeepFocusConfig] = useState<DeepFocusConfig>(
    DEFAULT_DEEP_FOCUS_CONFIG
  );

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
  const isArRef = useRef(isAr);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
    autoStartRestRef.current = autoStartRest;
    autoStartFocusRef.current = autoStartFocus;
    focusMinutesRef.current = focusMinutes;
    breakMinutesRef.current = breakMinutes;
    deepFocusConfigRef.current = deepFocusConfig;
    activeTaskIdRef.current = activeTaskId;
    isArRef.current = isAr;
  }, [
    soundEnabled,
    autoStartRest,
    autoStartFocus,
    focusMinutes,
    breakMinutes,
    deepFocusConfig,
    activeTaskId,
    isAr,
  ]);

  useEffect(() => {
    if (!onTimerStatusChange) return;
    onTimerStatusChange({
      locked:isRunning||remainingSeconds<totalSeconds-0.1,
      isRunning,
      formatted: formatTimer(remainingSeconds),
      mode: mode === "focus" ? "focus" : "break",
    });
  }, [isRunning, remainingSeconds,totalSeconds, mode, onTimerStatusChange]);

  // Clear active grace fallback timeout helper
  const clearGraceTimeout = useCallback(() => {
    if (graceTimerRef.current) {
      clearTimeout(graceTimerRef.current);
      graceTimerRef.current = null;
    }
  }, []);

  // Cancel active Deep Focus session (0 EXP / 0 Focus Points, wipe storage, reset to idle, show modal once)
  const cancelDeepFocusSession = useCallback(
    (opts?: { showModal?: boolean }) => {
      clearGraceTimeout();
      clearPersistedTimerSession();
      sessionRef.current = null;
      setHasActiveFocusSession(false);
      setActiveTaskId(null);
      setCompletedBannerMode(null);
      setIsRunning(false);
      setMode("focus");
      const fullSec = focusMinutesRef.current * 60;
      setTotalSeconds(fullSec);
      setRemainingSeconds(fullSec);
      setDeepFocusCancelledFlag();
      if (opts?.showModal !== false) {
        setShowCancelledModal(true);
      }
    },
    [clearGraceTimeout, setActiveTaskId]
  );

  // Helper to start a fresh wall-clock session for either Focus or Rest
  const launchFreshSession = useCallback(
    (targetMode: TimerMode, durationMins?: number) => {
      unlockAudioContext();
      clearGraceTimeout();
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
      // Focus sessions (Normal & Deep Focus) persist locally; Rest stays in-memory only.
      savePersistedTimerSession(nextSession);

      setHasActiveFocusSession(targetMode === "focus");
      setCompletedBannerMode(null);
      setMode(targetMode);
      setTotalSeconds(mins * 60);
      setRemainingSeconds(mins * 60);
      setIsRunning(true);
    },
    [clearGraceTimeout]
  );

  // Unified session completion handler (idempotent via sessionId)
  const completeActiveSession = useCallback(
    (finished: PersistedTimerSession, opts?: { fromHydration?: boolean }) => {
      if (sessionRef.current && sessionRef.current.sessionId !== finished.sessionId) return;
      if (completedGuardRef.current.has(finished.sessionId)) return;
      if (hasSessionCompleted(finished.sessionId)) {
        setIsRunning(false);
        clearGraceTimeout();
        clearPersistedTimerSession();
        sessionRef.current = null;
        setHasActiveFocusSession(false);
        return;
      }
      completedGuardRef.current.add(finished.sessionId);
      markSessionCompleted(finished.sessionId);
      clearPersistedTimerSession();
      sessionRef.current = null;
      setHasActiveFocusSession(false);
      clearGraceTimeout();
      setIsRunning(false);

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
    [completePomodoro, launchFreshSession, clearGraceTimeout]
  );

  // Hydrate prefs, Deep Focus config, cancelled flag, and persisted Focus session (Normal or Deep Focus)
  useEffect(() => {
    if (!isHydrated || hasInitializedRef.current) return;
    hasInitializedRef.current = true;

    const prefs = loadTimerPrefs();
    const localDeep = sanitizeDeepFocusConfig(loadDeepFocusConfig());
    const cloudDeep = state.deepFocusConfig
      ? sanitizeDeepFocusConfig(state.deepFocusConfig)
      : null;
    const mergedDeep =
      cloudDeep && (cloudDeep.updatedAt ?? 0) > (localDeep.updatedAt ?? 0)
        ? cloudDeep
        : localDeep;
    saveDeepFocusConfig(mergedDeep);

    // Deletes any stale/legacy Rest, completed, or corrupt session automatically
    const saved = loadPersistedTimerSession();
    const wasCancelled = hasDeepFocusCancelledFlag();
    const now = Date.now();

    queueMicrotask(() => {
      if (typeof window !== "undefined" && "Notification" in window) {
        setNotifPerm(Notification.permission);
      } else {
        setNotifPerm("unsupported");
      }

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

      if (wasCancelled) {
        setShowCancelledModal(true);
      }

      if (!saved) {
        setHasActiveFocusSession(false);
        setMode("focus");
        setTotalSeconds(prefs.focusMinutes * 60);
        setRemainingSeconds(prefs.focusMinutes * 60);
        return;
      }

      // Paused Focus sessions (Normal or Deep Focus) must NEVER be cancelled by leave/heartbeat rules
      if (saved.status === "paused") {
        const remMs = computeSessionRemainingMs(saved, now);
        const totalSec = Math.max(1, Math.round(saved.durationMs / 1000));
        sessionRef.current = saved;
        setHasActiveFocusSession(true);
        setMode("focus");
        setTotalSeconds(totalSec);
        setRemainingSeconds(remMs / 1000);
        setIsRunning(false);
        if (saved.linkedTaskId) setActiveTaskId(saved.linkedTaskId);
        return;
      }

      // Running Normal Focus session: refresh-safe wall-clock resume, ZERO 30s cancel rule
      if (!saved.deepFocusEnabled) {
        const remMs = computeSessionRemainingMs(saved, now);
        if (remMs <= 0) {
          completeActiveSession(saved, { fromHydration: true });
          return;
        }
        const totalSec = Math.max(1, Math.round(saved.durationMs / 1000));
        sessionRef.current = saved;
        setHasActiveFocusSession(true);
        setMode("focus");
        setTotalSeconds(totalSec);
        setRemainingSeconds(remMs / 1000);
        setIsRunning(true);
        if (saved.linkedTaskId) setActiveTaskId(saved.linkedTaskId);
        return;
      }

      // Running Deep Focus session: authoritative wall-clock return check
      const decision = resolveDeepFocusReturn(now, saved);
      if (decision === "cancel") {
        cancelDeepFocusSession({ showModal: true });
        return;
      }
      if (decision === "complete") {
        completeActiveSession(saved, { fromHydration: true });
        return;
      }

      // decision === "resume"
      const refreshed: PersistedTimerSession = {
        ...saved,
        deepFocusLeftAtMs: null,
        deepFocusHeartbeatAtMs: now,
      };
      savePersistedTimerSession(refreshed);
      const remMs = computeSessionRemainingMs(refreshed, now);
      const totalSec = Math.max(1, Math.round(refreshed.durationMs / 1000));
      sessionRef.current = refreshed;
      setHasActiveFocusSession(true);
      setMode("focus");
      setTotalSeconds(totalSec);
      setRemainingSeconds(remMs / 1000);
      setIsRunning(true);
      if (refreshed.linkedTaskId) setActiveTaskId(refreshed.linkedTaskId);
    });
  }, [
    isHydrated,
    state.deepFocusConfig,
    completeActiveSession,
    cancelDeepFocusSession,
    setActiveTaskId,
  ]);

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

  // Toggle Deep Focus (locked while a Focus session is running or paused)
  const handleToggleDeepFocus = useCallback(
    (enabled: boolean) => {
      if (hasActiveFocusSession) return;
      const next: DeepFocusConfig = {
        enabled: Boolean(enabled),
        updatedAt: Date.now(),
      };
      setDeepFocusConfig(next);
      deepFocusConfigRef.current = next;
      saveDeepFocusConfig(next);
      updateDeepFocusConfig(next);
    },
    [hasActiveFocusSession, updateDeepFocusConfig]
  );

  // Optional non-blocking browser notification permission request
  const handleRequestNotifications = useCallback(async () => {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    try {
      const res = await Notification.requestPermission();
      setNotifPerm(res);
    } catch {
      // Ignore
    }
  }, []);

  // Sync linkedTaskId into active persisted Focus session (Normal or Deep Focus)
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

    clearGraceTimeout();
    clearActiveTimerSession();
    clearPersistedTimerSession();
    clearDeepFocusCancelledFlag();
    sessionRef.current = null;
    queueMicrotask(() => {
      setHasActiveFocusSession(false);
      setIsRunning(false);
      setCompletedBannerMode(null);
      setShowCancelledModal(false);
      setMode("focus");
      setTotalSeconds(focusMinutes * 60);
      setRemainingSeconds(focusMinutes * 60);
    });
  }, [user?.id, accountBadges.resetNonce, focusMinutes, clearGraceTimeout]);

  // Anti-drift wall-clock countdown (Normal Focus, Rest & Deep Focus)
  useEffect(() => {
    if (!isRunning) return;

    const reconcile = () => {
      const cur = sessionRef.current;
      if (!cur || cur.status !== "running") return;
      // Only the return handler knows how long a background absence lasted.
      if (cur.deepFocusEnabled && cur.deepFocusLeftAtMs !== null) return;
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

  // Deep Focus 5s heartbeat (ONLY while visible & running in Deep Focus; stopped while paused)
  useEffect(() => {
    if (!isRunning) return;
    const cur = sessionRef.current;
    if (!cur || cur.mode !== "focus" || !cur.deepFocusEnabled) return;

    const heartbeat = setInterval(() => {
      const active = sessionRef.current;
      if (
        !active ||
        active.status !== "running" ||
        active.mode !== "focus" ||
        !active.deepFocusEnabled
      ) {
        return;
      }
      if (typeof document !== "undefined" && document.hidden) return;
      const updated: PersistedTimerSession = {
        ...active,
        deepFocusHeartbeatAtMs: Date.now(),
      };
      sessionRef.current = updated;
      savePersistedTimerSession(updated);
    }, DEEP_FOCUS_HEARTBEAT_INTERVAL_MS);

    return () => clearInterval(heartbeat);
  }, [isRunning, mode]);

  // Deep Focus leave/return lifecycle (visibilitychange + pagehide + beforeunload + Capacitor App.appStateChange)
  useEffect(() => {
    if (!isRunning) return;

    const handleLeave = () => {
      const cur = sessionRef.current;
      if (
        !cur ||
        cur.status !== "running" ||
        cur.mode !== "focus" ||
        !cur.deepFocusEnabled
      ) {
        return;
      }
      const now = Date.now();
      const alreadyLeft = cur.deepFocusLeftAtMs !== null;
      const updated: PersistedTimerSession = {
        ...cur,
        deepFocusLeftAtMs: alreadyLeft ? cur.deepFocusLeftAtMs : now,
      };
      sessionRef.current = updated;
      savePersistedTimerSession(updated);

      if (!alreadyLeft) {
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
              isArRef.current ? "تنبيه التركيز العميق" : "Deep Focus Active",
              {
                body: isArRef.current
                  ? "التركيز العميق مفعل — عُد خلال 30 ثانية وإلا سيتم إلغاء الجلسة."
                  : "Deep Focus active — return within 30 seconds or your session will be cancelled.",
              }
            );
          } catch {
            // Best-effort only
          }
        }
      }

      clearGraceTimeout();
      const remainingGrace = Math.max(
        0,
        DEEP_FOCUS_GRACE_MS - (Date.now() - (updated.deepFocusLeftAtMs ?? now))
      );
      graceTimerRef.current = setTimeout(() => {
        const latest = sessionRef.current;
        if (!latest || latest.status !== "running" || latest.mode !== "focus" || !latest.deepFocusEnabled) {
          return;
        }
        if (resolveDeepFocusReturn(Date.now(), latest) === "cancel") {
          cancelDeepFocusSession({ showModal: true });
        }
      }, remainingGrace);
    };

    const handleReturn = () => {
      clearGraceTimeout();
      const cur = sessionRef.current;
      if (!cur || cur.status !== "running") return;

      // Normal Focus & Rest just reconcile wall-clock time
      if (cur.mode !== "focus" || !cur.deepFocusEnabled) {
        const remMs = computeSessionRemainingMs(cur, Date.now());
        setRemainingSeconds(remMs / 1000);
        if (remMs <= 0) completeActiveSession(cur);
        return;
      }

      if (cur.deepFocusLeftAtMs === null) {
        const remMs = computeSessionRemainingMs(cur, Date.now());
        setRemainingSeconds(remMs / 1000);
        if (remMs <= 0) completeActiveSession(cur);
        return;
      }

      const now = Date.now();
      const decision = resolveDeepFocusReturn(now, cur);
      if (decision === "cancel") {
        cancelDeepFocusSession({ showModal: true });
        return;
      }
      if (decision === "complete") {
        completeActiveSession(cur);
        return;
      }

      // decision === "resume" — zero penalty, clear leave stamp & refresh heartbeat
      const resumed: PersistedTimerSession = {
        ...cur,
        deepFocusLeftAtMs: null,
        deepFocusHeartbeatAtMs: now,
      };
      sessionRef.current = resumed;
      savePersistedTimerSession(resumed);
      setRemainingSeconds(computeSessionRemainingMs(resumed, now) / 1000);
    };

    const onVisibilityChange = () => {
      if (document.hidden) handleLeave();
      else handleReturn();
    };

    window.addEventListener("focus", handleReturn);
    window.addEventListener("pageshow", handleReturn);
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pagehide", handleLeave);
    window.addEventListener("beforeunload", handleLeave);

    let disposed = false;
    let appListenerHandle: { remove: () => Promise<void> } | null = null;
    void (async () => {
      try {
        const { Capacitor } = await import("@capacitor/core");
        if (!Capacitor.isNativePlatform()) return;
        const { App } = await import("@capacitor/app");
        const handle = await App.addListener("appStateChange", ({ isActive }) => {
          if (disposed) return;
          if (!isActive) handleLeave();
          else handleReturn();
        });
        if (disposed) {
          void handle.remove().catch(() => {});
        } else {
          appListenerHandle = handle;
        }
      } catch {
        // Not running in native Capacitor environment
      }
    })();

    return () => {
      disposed = true;
      window.removeEventListener("focus", handleReturn);
      window.removeEventListener("pageshow", handleReturn);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pagehide", handleLeave);
      window.removeEventListener("beforeunload", handleLeave);
      clearGraceTimeout();
      if (appListenerHandle) {
        void appListenerHandle.remove().catch(() => {});
      }
    };
  }, [isRunning, completeActiveSession, cancelDeepFocusSession, clearGraceTimeout]);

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
    clearGraceTimeout();
    clearPersistedTimerSession();
    sessionRef.current = null;
    setHasActiveFocusSession(false);
    setCompletedBannerMode(null);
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
      clearGraceTimeout();
      const cur = sessionRef.current;
      if (cur) {
        const now = Date.now();
        if (cur.deepFocusEnabled && cur.deepFocusLeftAtMs !== null &&
            resolveDeepFocusReturn(now, cur) === "cancel") {
          cancelDeepFocusSession({ showModal: true });
          return;
        }
        if (computeSessionRemainingMs(cur, now) === 0) {
          completeActiveSession(cur);
          return;
        }
        const paused = pausePersistedSession(cur, now);
        sessionRef.current = paused;
        savePersistedTimerSession(paused);
        setRemainingSeconds(computeSessionRemainingMs(paused, Date.now()) / 1000);
      }
      setIsRunning(false);
      return;
    }

    // Unlock AudioContext on explicit user gesture so chime plays after long sessions
    unlockAudioContext();
    setCompletedBannerMode(null);

    const cur = sessionRef.current;
    if (cur && cur.status === "paused" && cur.mode === mode) {
      const now = Date.now();
      const resumed = resumePersistedSession(cur, now);
      sessionRef.current = resumed;
      // Persist cleared deepFocusLeftAtMs + fresh deepFocusHeartbeatAtMs BEFORE running
      savePersistedTimerSession(resumed);
      setRemainingSeconds(computeSessionRemainingMs(resumed, now) / 1000);
      setIsRunning(true);
      return;
    }

    launchFreshSession(mode);
  };

  const handleReset = () => {
    const duration = (mode === "focus" ? focusMinutes : breakMinutes) * 60;
    clearGraceTimeout();
    clearPersistedTimerSession();
    sessionRef.current = null;
    setHasActiveFocusSession(false);
    setCompletedBannerMode(null);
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

  const progress =tour.demo?1-seconds/5:
    totalSeconds > 0
      ? Math.min(1, Math.max(0, 1 - remainingSeconds / totalSeconds))
      : 0;
  const radius = 104;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference * (1 - progress);
  const ringColor = mode === "focus" ? "#F5B942" : "#34D399";

  return (
    <section className="rounded-2xl border border-border-subtle bg-surface p-4 sm:p-5">
      {/* Compact Top Control Bar */}
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex rounded-xl border border-border-subtle bg-background p-0.5">
          <button
            type="button"
            data-tutorial-id="focus" onClick={() => switchMode("focus")}
            className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
              mode === "focus"
                ? "bg-accent-primary text-background"
                : "text-text-secondary hover:text-foreground"
            }`}
          >
            {isAr ? "تركيز" : "Focus"}
          </button>
          <button
            type="button"
            data-tutorial-id="rest" onClick={() => switchMode("rest")}
            className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
              mode === "rest"
                ? "bg-accent-positive text-background"
                : "text-text-secondary hover:text-foreground"
            }`}
          >
            {isAr ? "راحة" : "Rest"}
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {/* Quick Mute/Unmute */}
          <button
            type="button"
            data-tutorial-id="mute" onClick={() => setSoundEnabled((v) => !v)}
            title={soundEnabled ? t.pomodoro.muteChime : t.pomodoro.enableChime}
            aria-label={soundEnabled ? t.pomodoro.muteChime : t.pomodoro.enableChime}
            className="flex h-8 w-8 items-center justify-center rounded-full border border-border-subtle bg-background text-text-secondary transition-colors hover:border-text-muted hover:text-foreground"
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
            data-tutorial-id="settings" onClick={() => setShowSettingsModal(true)}
            title={isAr ? "إعدادات المؤقت والصوت" : "Timer & Sound Settings"}
            aria-label={isAr ? "إعدادات المؤقت والصوت" : "Timer settings"}
            className="flex h-8 w-8 items-center justify-center rounded-full border border-border-subtle bg-background text-text-secondary transition-colors hover:border-accent-primary hover:text-accent-primary"
          >
            <Settings2 className="h-3.5 w-3.5" />
          </button>

          {/* Rules Info */}
          <button
            type="button"
            onClick={() => setShowInfoModal(true)}
            title={isAr ? "قواعد التركيز والمكافآت" : "Focus Timer rules & rewards"}
            aria-label={isAr ? "معلومات مؤقت التركيز" : "Focus Timer info"}
            className="flex h-8 w-8 items-center justify-center rounded-full border border-border-subtle bg-background text-text-secondary transition-colors hover:border-accent-primary hover:text-accent-primary"
          >
            <Info className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Completion Transition Banner (Focus -> Start Rest, Rest -> Start Focus) */}
      {completedBannerMode && !isRunning && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-accent-positive/40 bg-background px-3.5 py-2.5">
          <p className="text-xs font-bold text-foreground">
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
              className={`rounded-lg px-3 py-1.5 text-xs font-extrabold text-background ${
                completedBannerMode === "focus"
                  ? "bg-accent-positive"
                  : "bg-accent-primary"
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
              className="text-text-muted hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Clean Deep Focus Toggle (locked while a Focus session is running or paused) */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border-subtle bg-background px-3 py-2.5">
        <label
          className={`flex min-w-0 flex-1 items-start gap-2.5 ${
            hasActiveFocusSession ? "cursor-not-allowed opacity-75" : "cursor-pointer"
          }`}
        >
          <Shield
            className={`mt-0.5 h-4 w-4 shrink-0 ${
              deepFocusConfig.enabled ? "text-accent-primary" : "text-text-muted"
            }`}
          />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold text-foreground">
                {isAr ? "التركيز العميق" : "Deep Focus"}
              </span>
              {hasActiveFocusSession && (
                <Lock
                  className="h-3 w-3 shrink-0 text-text-muted"
                  aria-label={isAr ? "مقفول أثناء الجلسة" : "Locked during session"}
                />
              )}
            </div>
            <p className="mt-0.5 text-xs leading-snug text-text-secondary">
              {isAr
                ? "الخروج من التطبيق لأكثر من 30 ثانية يلغي الجلسة بالكامل."
                : "Leaving the app for more than 30s cancels the entire session."}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={deepFocusConfig.enabled}
            aria-label={isAr ? "تفعيل التركيز العميق" : "Toggle Deep Focus"}
            disabled={hasActiveFocusSession}
            data-tutorial-id="deep" onClick={() => handleToggleDeepFocus(!deepFocusConfig.enabled)}
            className={`relative mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
              deepFocusConfig.enabled
                ? "border-accent-primary bg-accent-primary"
                : "border-border-subtle bg-surface"
            }`}
          >
            <span
              className={`inline-block h-3.5 w-3.5 rounded-full transition-transform ${
                deepFocusConfig.enabled
                  ? isAr
                    ? "-translate-x-4 bg-background"
                    : "translate-x-4 bg-background"
                  : isAr
                    ? "-translate-x-0.5 bg-text-secondary"
                    : "translate-x-0.5 bg-text-secondary"
              }`}
            />
          </button>
        </label>
        {notifPerm === "default" && (
          <button
            type="button"
            data-tutorial-id="notifications" onClick={() => void handleRequestNotifications()}
            className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border border-border-subtle bg-surface px-2.5 text-xs font-bold text-text-secondary transition-colors hover:border-accent-primary/50 hover:text-accent-primary"
          >
            <Bell className="h-3 w-3" />
            <span>{isAr ? "تفعيل الإشعارات" : "Enable Notifications"}</span>
          </button>
        )}
      </div>

      {/* Compact Single-Line Linked Task Selector */}
      <div className="mt-3 flex items-center gap-2 rounded-xl border border-border-subtle bg-background px-3 py-1.5">
        <Link2 className="h-3.5 w-3.5 shrink-0 text-accent-primary" />
        <select
          id="pomodoro-active-task"
          aria-label={t.pomodoro.linkedTaskLabel}
          value={activeTask?.id ?? ""}
          onChange={(e) => setActiveTaskId(e.target.value || null)}
          className="min-w-0 flex-1 bg-transparent text-xs font-medium text-foreground outline-none"
        >
          <option value="" className="bg-surface">
            {t.pomodoro.freeFocusOption}
          </option>
          {incompleteTasks.map((task) => {
            const done = task.completedSessions ?? 0;
            const est = task.estimatedSessions ?? 1;
            const remaining = Math.max(0, est - done);
            return (
              <option key={task.id} value={task.id} className="bg-surface">
                {task.title} •{" "}
                {t.pomodoro.optionSessionsLeft(done, est, remaining, done > est)}
              </option>
            );
          })}
        </select>
        {activeTask && (
          <span
            dir="ltr"
            className="shrink-0 rounded-full bg-accent-primary/15 px-2 py-0.5 font-mono text-xs font-bold text-accent-primary"
          >
            {activeTask.completedSessions ?? 0}/{activeTask.estimatedSessions ?? 1}
          </span>
        )}
      </div>

      {/* Centered Circular Timer + Compact Side Rail */}
      <div className="my-2 flex flex-col items-center justify-center gap-2 sm:my-5 sm:flex-row sm:gap-6">
        <div data-tutorial-id="timer" className="relative flex h-44 w-44 shrink-0 items-center justify-center sm:h-60 sm:w-60">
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
              stroke="#232836"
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
              className={`rounded-full px-2.5 py-0.5 font-mono text-xs font-bold uppercase tracking-widest ${
                mode === "focus"
                  ? "bg-accent-primary/15 text-accent-primary"
                  : "bg-accent-positive/15 text-accent-positive"
              }`}
            >
              {mode === "focus"
                ? deepFocusConfig.enabled
                  ? isAr
                    ? "تركيز عميق"
                    : "Deep Focus"
                  : isAr
                    ? "تركيز"
                    : "Focus"
                : t.pomodoro.restMode}
            </span>
            <span
              dir="ltr"
              className="mt-2 font-mono text-4xl sm:text-5xl font-bold tracking-tight text-foreground"
            >
              {formatTimer(tour.demo?seconds:remainingSeconds)}
            </span>
            {isSessionLocked && (
              <span className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-text-muted">
                <Lock className="h-2.5 w-2.5" />
                {isAr ? "مقفول" : "Locked"}
              </span>
            )}
          </div>
        </div>

        {/* Side Progress Rail */}
        <div className="flex w-full items-center justify-center gap-3 rounded-xl border border-border-subtle bg-background px-3 py-2.5 sm:w-24 sm:flex-col sm:gap-3 sm:py-3">
          <div data-tutorial-id="streak" className="flex items-center gap-1.5 sm:flex-col sm:gap-1 sm:text-center">
            <Flame
              className={`h-4 w-4 ${
                todayLog.pomodoroStreakDone ? "text-accent-positive" : "text-accent-primary"
              }`}
            />
            <span dir="ltr" className="font-mono text-sm font-extrabold text-foreground">
              {state.streaks.pomodoro.current}
            </span>
            <span className="hidden text-xs font-semibold uppercase tracking-wide text-text-muted sm:block">
              {isAr ? "ستريك" : "Streak"}
            </span>
            {todayLog.pomodoroStreakDone && (
              <Check
                className="h-3 w-3 text-accent-positive"
                aria-label={t.pomodoro.dailyStreakSecured}
              />
            )}
          </div>

          <div className="h-6 w-px bg-border-subtle sm:h-px sm:w-full" aria-hidden="true" />

          <div className="flex items-center gap-2 sm:flex-col sm:gap-1.5 sm:text-center">
            <div
              className="flex flex-row gap-0.5 sm:flex-col-reverse"
              data-tutorial-id="bank" aria-label={t.pomodoro.bankedCounter(state.bankedMinutes)}
            >
              {Array.from({ length: 10 }, (_, idx) => {
                const filled = idx < state.bankedMinutes;
                return (
                  <span
                    key={idx}
                    className={`h-2.5 w-1.5 rounded-[2px] sm:h-1 sm:w-6 ${
                      filled ? "bg-accent-primary" : "bg-border-subtle"
                    }`}
                  />
                );
              })}
            </div>
            <span dir="ltr" className="font-mono text-xs font-bold text-text-secondary">
              {state.bankedMinutes}/10m
            </span>
            <span className="hidden text-xs font-semibold uppercase tracking-wide text-text-muted sm:block">
              {isAr ? "مدّخرة" : "Banked"}
            </span>
          </div>

          <div className="h-6 w-px bg-border-subtle sm:h-px sm:w-full" aria-hidden="true" />

          <div data-tutorial-id="minutes" className="flex items-center gap-1 sm:flex-col sm:gap-0.5 sm:text-center">
            <span dir="ltr" className="font-mono text-xs font-bold text-foreground">
              {todayLog.focusedMinutes}m
            </span>
            <span className="hidden text-xs font-semibold uppercase tracking-wide text-text-muted sm:block">
              {t.common.today}
            </span>
          </div>
        </div>
      </div>

      {tour.demo&&<p className="text-center text-sm text-accent-primary">{tour.c.demo}</p>}
      {/* Primary Timer Actions */}
      <div className="flex flex-wrap items-center justify-center gap-2.5">
        <button
          type="button"
          data-tutorial-id="start" onClick={()=>{if(!tour.demo)return handleStartPause();if(tour.step==="start")tour.go("pause");run(!running)}}
          className={`inline-flex h-11 min-w-36 items-center justify-center gap-2 rounded-xl px-6 text-sm font-extrabold text-background transition-opacity hover:opacity-90 active:scale-[0.98] ${
            mode === "focus" ? "bg-accent-primary" : "bg-accent-positive"
          }`}
        >
          {(tour.demo?running:isRunning) ? (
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
          data-tutorial-id="reset" onClick={handleReset}
          className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-border-subtle bg-surface-elevated px-4 text-sm font-semibold text-foreground transition-colors hover:border-text-muted"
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
              data-tutorial-id={preset===presets[0]?"preset":undefined} onClick={() => applyDuration(mode, preset)}
              className={`h-8 rounded-lg border px-3 font-mono text-xs font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                active
                  ? mode === "focus"
                    ? "border-accent-primary bg-accent-primary text-background"
                    : "border-accent-positive bg-accent-positive text-background"
                  : "border-border-subtle bg-background text-text-secondary hover:border-text-muted hover:text-foreground"
              }`}
            >
              {preset}m
            </button>
          );
        })}
        <button
          type="button"
          data-tutorial-id="custom" onClick={() => setShowCustomDuration((v) => !v)}
          aria-expanded={showCustomDuration}
          className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-semibold transition-colors ${
            showCustomDuration
              ? "border-accent-primary bg-surface-elevated text-accent-primary"
              : "border-border-subtle bg-background text-text-secondary hover:text-foreground"
          }`}
        >
          <SlidersHorizontal className="h-3 w-3" />
          <span>{isAr ? "مخصص" : "Custom"}</span>
        </button>
      </div>

      {/* Expandable Custom Duration Slider & Stepper */}
      {showCustomDuration && (
        <div className="mt-3 rounded-xl border border-border-subtle bg-background p-3">
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="font-semibold text-text-secondary">
              {mode === "focus" ? t.pomodoro.focusDuration : t.pomodoro.breakDuration}{" "}
              <span dir="ltr" className="font-mono text-text-muted">
                ({minMins}–{maxMins}m)
              </span>
            </span>
            {isSessionLocked && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-accent-primary">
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
              className={`h-2 min-w-0 flex-1 cursor-pointer appearance-none rounded-full bg-border-subtle disabled:cursor-not-allowed disabled:opacity-45 ${
                mode === "focus" ? "accent-accent-primary" : "accent-accent-positive"
              }`}
            />

            <div className="flex shrink-0 items-center rounded-lg border border-border-subtle bg-surface p-0.5">
              <button
                type="button"
                disabled={isSessionLocked || currentMins <= minMins}
                onClick={() => applyDuration(mode, currentMins - 5)}
                aria-label="Decrease duration by 5 minutes"
                className="rounded-md p-1.5 text-text-secondary transition-colors hover:bg-surface-elevated hover:text-foreground disabled:cursor-not-allowed disabled:opacity-35"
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
                className="w-12 bg-transparent text-center font-mono text-xs font-bold text-foreground outline-none disabled:opacity-50"
              />
              <button
                type="button"
                disabled={isSessionLocked || currentMins >= maxMins}
                onClick={() => applyDuration(mode, currentMins + 5)}
                aria-label="Increase duration by 5 minutes"
                className="rounded-md p-1.5 text-text-secondary transition-colors hover:bg-surface-elevated hover:text-foreground disabled:cursor-not-allowed disabled:opacity-35"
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
            className="fixed inset-0 z-[100] flex items-center justify-center bg-background/92 p-4"
            role="dialog"
            aria-modal="true"
            aria-label={isAr ? "إعدادات المؤقت والصوت" : "Timer & Sound Settings"}
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowSettingsModal(false);
            }}
          >
            <div className="w-full max-w-sm space-y-4 rounded-2xl border border-border-subtle bg-surface p-5">
              <div className="flex items-center justify-between border-b border-border-subtle pb-3">
                <h3 className="text-sm font-extrabold text-foreground">
                  {isAr ? "إعدادات المؤقت والصوت" : "Timer & Sound Settings"}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowSettingsModal(false)}
                  aria-label={t.common.close}
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-border-subtle bg-background text-text-secondary hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-3 text-xs">
                <label className="flex cursor-pointer items-center justify-between rounded-xl border border-border-subtle bg-background px-3.5 py-3">
                  <div>
                    <p className="font-bold text-foreground">
                      {isAr ? "صوت انتهاء الجلسة" : "Completion Sound"}
                    </p>
                    <p className="text-xs text-text-muted">
                      {isAr
                        ? "نغمة هادئة عند 00:00"
                        : "Warm harmonic chime at 00:00"}
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={soundEnabled}
                    onChange={(e) => setSoundEnabled(e.target.checked)}
                    className="h-4 w-4 accent-accent-primary"
                  />
                </label>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => previewCompletionChime("focus")}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-border-subtle bg-background px-3 py-2 text-xs font-bold text-accent-primary hover:border-accent-primary/60"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                    {isAr ? "تجربة صوت التركيز" : "Preview Focus"}
                  </button>
                  <button
                    type="button"
                    onClick={() => previewCompletionChime("rest")}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-border-subtle bg-background px-3 py-2 text-xs font-bold text-accent-positive hover:border-accent-positive/60"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                    {isAr ? "تجربة صوت الراحة" : "Preview Rest"}
                  </button>
                </div>

                <label className="flex cursor-pointer items-center justify-between rounded-xl border border-border-subtle bg-background px-3.5 py-3">
                  <div>
                    <p className="font-bold text-foreground">
                      {isAr ? "بدء الراحة تلقائياً" : "Auto-start Rest"}
                    </p>
                    <p className="text-xs text-text-muted">
                      {isAr
                        ? "بعد انتهاء جلسة التركيز"
                        : "Automatically chain into Rest after Focus"}
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={autoStartRest}
                    onChange={(e) => setAutoStartRest(e.target.checked)}
                    className="h-4 w-4 accent-accent-positive"
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-between rounded-xl border border-border-subtle bg-background px-3.5 py-3">
                  <div>
                    <p className="font-bold text-foreground">
                      {isAr ? "بدء التركيز تلقائياً" : "Auto-start Focus"}
                    </p>
                    <p className="text-xs text-text-muted">
                      {isAr
                        ? "بعد انتهاء الاستراحة"
                        : "Automatically return to Focus after Rest"}
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={autoStartFocus}
                    onChange={(e) => setAutoStartFocus(e.target.checked)}
                    className="h-4 w-4 accent-accent-primary"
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
            className="safe-modal-pad fixed inset-0 z-[100] flex items-center justify-center bg-background/92 p-4"
            role="dialog"
            aria-modal="true"
            aria-label={isAr ? "قواعد مؤقت التركيز" : "Focus Timer Rules"}
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowInfoModal(false);
            }}
          >
            <div className="w-full max-w-md rounded-2xl border border-border-subtle bg-surface p-5">
              <div className="flex items-center justify-between border-b border-border-subtle pb-3">
                <h3 className="text-sm font-extrabold text-foreground">
                  {t.pomodoro.title}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowInfoModal(false)}
                  aria-label={t.common.close}
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-border-subtle bg-background text-text-secondary hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="mt-4 space-y-2.5 text-xs leading-relaxed text-text-secondary">
                <div className="rounded-xl border border-border-subtle bg-background p-3">
                  <p className="font-bold text-accent-primary">
                    {t.pomodoro.subtitleFocus}
                  </p>
                  <p className="mt-1">
                    {t.pomodoro.previewExp(focusMinutes, previewStudyExp, previewRemainder)}
                  </p>
                </div>
                <div className="rounded-xl border border-border-subtle bg-background p-3">
                  <p className="font-bold text-accent-positive">
                    {t.pomodoro.firstFocusLocks}
                  </p>
                  <p className="mt-1">{t.pomodoro.breakNoExp}</p>
                </div>
                <div className="rounded-xl border border-border-subtle bg-background p-3">
                  <p className="font-bold text-foreground">
                    {t.pomodoro.bankedTitle}
                  </p>
                  <p className="mt-1">{t.pomodoro.bankedSubtitle}</p>
                  <p className="mt-1 font-mono text-xs text-accent-primary">
                    {t.pomodoro.bankedCounter(state.bankedMinutes)} ·{" "}
                    {t.pomodoro.todaySummary(
                      todayLog.focusedMinutes,
                      todayLog.pomodoroSessions
                    )}
                  </p>
                </div>
                <div className="rounded-xl border border-border-subtle bg-background p-3">
                  <p className="font-bold text-foreground">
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

      {/* Deep Focus Session Cancelled Modal */}
      <DeepFocusModal
        open={showCancelledModal}
        onDismiss={() => {
          clearDeepFocusCancelledFlag();
          setShowCancelledModal(false);
        }}
      />
    </section>
  );
});
