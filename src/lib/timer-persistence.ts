import {
  clampBreakMinutes,
  clampFocusMinutes,
  DEFAULT_BREAK_MINUTES,
  DEFAULT_FOCUS_MINUTES,
} from "./rpg-engine";
import { ACTIVE_TIMER_SESSION_KEY, PERSISTED_TIMER_SESSION_KEY } from "./storage";
import type { DeepFocusConfig } from "@/types/game";

export type TimerMode = "focus" | "rest";
export type TimerStatus = "running" | "paused" | "completed";
export type DeepFocusReturnDecision = "resume" | "cancel" | "complete";

/**
 * Local-only timer session record.
 * - All Focus sessions (`mode === "focus"`, both Normal Focus and Deep Focus)
 *   are persisted locally so they survive hard refreshes and reloads.
 * - Rest sessions (`mode === "rest"`) stay strictly in memory and are NEVER
 *   persisted to localStorage.
 * - Only Deep Focus sessions (`mode === "focus" && deepFocusEnabled === true`)
 *   enforce the 30-second leave-to-cancel lifecycle.
 * - `deepFocusLeftAtMs` and `deepFocusHeartbeatAtMs` are local-only and must
 *   NEVER be synced to Supabase.
 */
export type PersistedTimerSession = {
  sessionId: string;
  mode: TimerMode;
  status: TimerStatus;
  durationMs: number;
  startedAtMs: number; // Date.now() when started
  expectedEndAtMs: number; // startedAtMs + durationMs + totalPausedMs
  pausedAtMs: number | null;
  totalPausedMs: number;
  deepFocusEnabled: boolean;
  linkedTaskId?: string | null;
  deepFocusLeftAtMs: number | null;
  deepFocusHeartbeatAtMs: number;
};

export interface TimerPrefs {
  focusMinutes: number;
  breakMinutes: number;
  soundEnabled: boolean;
  autoStartRest: boolean;
  autoStartFocus: boolean;
}

export const COMPLETED_TIMER_IDS_KEY = "levelia_completed_timer_ids_v2";
export const POMODORO_PREFS_V1_KEY = "levelia_focus_pomodoro_prefs_v1";
export const POMODORO_PREFS_V2_KEY = "levelia_focus_pomodoro_prefs_v2";
export const DEEP_FOCUS_CONFIG_KEY = "levelia_deep_focus_config_v1";
export const DEEP_FOCUS_CANCELLED_FLAG_KEY = "levelia_deep_focus_cancelled_v1";
export const DEEP_FOCUS_GRACE_MS = 30_000;
export const DEEP_FOCUS_HEARTBEAT_INTERVAL_MS = 5_000;

export const DEFAULT_DEEP_FOCUS_CONFIG: DeepFocusConfig = {
  enabled: false,
  updatedAt: 0,
};

// ── Wall-Clock Timer Session Math (Pure & Unit-Testable) ─────────────────────

export function generateTimerSessionId(now: number = Date.now()): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `tm_${now}_${rand}`;
}

export function isPersistableTimerSession(
  session: Pick<PersistedTimerSession, "mode">
): boolean {
  return session.mode === "focus";
}

export function isDeepFocusPersistedSession(
  session: Pick<PersistedTimerSession, "mode" | "deepFocusEnabled">
): boolean {
  return session.mode === "focus" && session.deepFocusEnabled === true;
}

export function createRunningSession(params: {
  mode: TimerMode;
  durationMs: number;
  now?: number;
  deepFocusEnabled: boolean;
  linkedTaskId?: string | null;
}): PersistedTimerSession {
  const now = params.now ?? Date.now();
  const safeDuration = Number.isFinite(params.durationMs) && params.durationMs > 0
    ? Math.max(1000, Math.round(params.durationMs))
    : (params.mode === "focus" ? DEFAULT_FOCUS_MINUTES : DEFAULT_BREAK_MINUTES) * 60_000;
  const deepOn = params.mode === "focus" && Boolean(params.deepFocusEnabled);
  return {
    sessionId: generateTimerSessionId(now),
    mode: params.mode,
    status: "running",
    durationMs: safeDuration,
    startedAtMs: now,
    expectedEndAtMs: now + safeDuration,
    pausedAtMs: null,
    totalPausedMs: 0,
    deepFocusEnabled: deepOn,
    linkedTaskId: params.mode === "focus" ? (params.linkedTaskId ?? null) : null,
    deepFocusLeftAtMs: null,
    deepFocusHeartbeatAtMs: now,
  };
}

export function computeSessionRemainingMs(
  session: PersistedTimerSession,
  now: number = Date.now()
): number {
  if (session.status === "completed") return 0;
  if (session.status === "paused") {
    const pausedAt = session.pausedAtMs ?? now;
    return Math.max(0, session.expectedEndAtMs - pausedAt);
  }
  return Math.max(0, session.expectedEndAtMs - now);
}

export function pausePersistedSession(
  session: PersistedTimerSession,
  now: number = Date.now()
): PersistedTimerSession {
  if (session.status !== "running") return session;
  return {
    ...session,
    status: "paused",
    pausedAtMs: now,
    deepFocusLeftAtMs: null,
  };
}

export function resumePersistedSession(
  session: PersistedTimerSession,
  now: number = Date.now()
): PersistedTimerSession {
  if (session.status !== "paused") return session;
  const pausedAt = session.pausedAtMs ?? now;
  const pauseDelta = Math.max(0, now - pausedAt);
  const nextTotalPaused = session.totalPausedMs + pauseDelta;
  return {
    ...session,
    status: "running",
    pausedAtMs: null,
    totalPausedMs: nextTotalPaused,
    expectedEndAtMs: now + computeSessionRemainingMs(session, pausedAt),
    // Always clear leave stamp & refresh heartbeat BEFORE the session resumes
    deepFocusLeftAtMs: null,
    deepFocusHeartbeatAtMs: now,
  };
}

/**
 * Authoritative wall-clock return decision for Deep Focus sessions.
 *
 * Rules:
 * - Only evaluates active running Deep Focus Focus sessions (`mode === 'focus'`,
 *   `deepFocusEnabled === true`, `status === 'running'`).
 * - Paused sessions are NEVER cancelled by leave/heartbeat logic.
 * - `awayMs = max(0, nowMs - (deepFocusLeftAtMs ?? deepFocusHeartbeatAtMs))`.
 * - Strict boundary: `awayMs >= 30_000` -> `'cancel'` (regardless of end time!).
 * - `awayMs < 30_000`: `'complete'` if `nowMs >= expectedEndAtMs`, else `'resume'`.
 */
export function resolveDeepFocusReturn(
  nowMs: number,
  session: Pick<
    PersistedTimerSession,
    | "mode"
    | "status"
    | "deepFocusEnabled"
    | "expectedEndAtMs"
    | "deepFocusLeftAtMs"
    | "deepFocusHeartbeatAtMs"
  >
): DeepFocusReturnDecision {
  if (
    session.mode !== "focus" ||
    !session.deepFocusEnabled ||
    session.status !== "running"
  ) {
    return "resume";
  }
  const referenceMs =
    typeof session.deepFocusLeftAtMs === "number" &&
    Number.isFinite(session.deepFocusLeftAtMs)
      ? session.deepFocusLeftAtMs
      : session.deepFocusHeartbeatAtMs;
  const awayMs = Math.max(0, nowMs - referenceMs);
  if (awayMs >= DEEP_FOCUS_GRACE_MS) {
    return "cancel";
  }
  if (nowMs >= session.expectedEndAtMs) {
    return "complete";
  }
  return "resume";
}

// ── localStorage Persistence (All Focus Sessions; Rest stays in-memory) ───────

export function loadPersistedTimerSession(): PersistedTimerSession | null {
  if (typeof window === "undefined") return null;
  // Always clean up ONLY the legacy sessionStorage timer entry — NEVER wipe localStorage here!
  try {
    window.sessionStorage.removeItem(ACTIVE_TIMER_SESSION_KEY);
  } catch {
    // Ignore storage errors gracefully
  }
  try {
    const raw = window.localStorage.getItem(PERSISTED_TIMER_SESSION_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as Partial<PersistedTimerSession> & {
      graceStartedAtMs?: number | null;
    };
    if (
      typeof p.sessionId !== "string" ||
      (p.mode !== "focus" && p.mode !== "rest") ||
      (p.status !== "running" && p.status !== "paused" && p.status !== "completed") ||
      typeof p.durationMs !== "number" ||
      !Number.isFinite(p.durationMs) || p.durationMs <= 0 ||
      typeof p.startedAtMs !== "number" ||
      !Number.isFinite(p.startedAtMs) || p.startedAtMs < 0 ||
      typeof p.expectedEndAtMs !== "number" ||
      !Number.isFinite(p.expectedEndAtMs) || p.expectedEndAtMs < 0
    ) {
      clearPersistedTimerSession();
      return null;
    }

    // Strict guard: delete stale/legacy Rest, completed, or corrupt sessions
    // (Valid Normal Focus and Deep Focus sessions both persist across reloads.)
    if (p.mode !== "focus" || p.status === "completed") {
      clearPersistedTimerSession();
      return null;
    }

    const deepOn = p.deepFocusEnabled === true;
    const legacyLeft =
      typeof p.graceStartedAtMs === "number" && Number.isFinite(p.graceStartedAtMs)
        ? p.graceStartedAtMs
        : null;
    const leftAt =
      typeof p.deepFocusLeftAtMs === "number" && Number.isFinite(p.deepFocusLeftAtMs)
        ? p.deepFocusLeftAtMs
        : p.deepFocusLeftAtMs === null
          ? null
          : legacyLeft;
    const heartbeatAt =
      typeof p.deepFocusHeartbeatAtMs === "number" &&
      Number.isFinite(p.deepFocusHeartbeatAtMs)
        ? p.deepFocusHeartbeatAtMs
        : p.startedAtMs;

    return {
      sessionId: p.sessionId,
      mode: "focus",
      status: p.status,
      durationMs: p.durationMs,
      startedAtMs: p.startedAtMs,
      expectedEndAtMs: p.expectedEndAtMs,
      pausedAtMs:
        typeof p.pausedAtMs === "number" && Number.isFinite(p.pausedAtMs) && p.pausedAtMs >= 0
          ? p.pausedAtMs
          : null,
      totalPausedMs:
        typeof p.totalPausedMs === "number" && Number.isFinite(p.totalPausedMs)
          ? Math.max(0, p.totalPausedMs)
          : 0,
      deepFocusEnabled: deepOn,
      linkedTaskId: typeof p.linkedTaskId === "string" ? p.linkedTaskId : null,
      deepFocusLeftAtMs: deepOn ? leftAt : null,
      deepFocusHeartbeatAtMs: heartbeatAt,
    };
  } catch {
    clearPersistedTimerSession();
    return null;
  }
}

export function savePersistedTimerSession(session: PersistedTimerSession): void {
  if (typeof window === "undefined") return;
  // Rest is strictly in-memory — never persist it (and never keep completed sessions).
  if (!isPersistableTimerSession(session) || session.status === "completed") {
    clearPersistedTimerSession();
    return;
  }
  try {
    const deepOn = Boolean(session.deepFocusEnabled);
    const clean: PersistedTimerSession = {
      sessionId: session.sessionId,
      mode: "focus",
      status: session.status,
      durationMs: session.durationMs,
      startedAtMs: session.startedAtMs,
      expectedEndAtMs: session.expectedEndAtMs,
      pausedAtMs: session.pausedAtMs,
      totalPausedMs: session.totalPausedMs,
      deepFocusEnabled: deepOn,
      linkedTaskId: session.linkedTaskId ?? null,
      deepFocusLeftAtMs: deepOn ? session.deepFocusLeftAtMs : null,
      deepFocusHeartbeatAtMs: session.deepFocusHeartbeatAtMs,
    };
    window.localStorage.setItem(
      PERSISTED_TIMER_SESSION_KEY,
      JSON.stringify(clean)
    );
  } catch {
    // Ignore storage errors gracefully
  }
}

export function clearPersistedTimerSession(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(PERSISTED_TIMER_SESSION_KEY);
  } catch {
    // Ignore
  }
}

// ── Deep Focus Cancelled Flag (shows modal once on return/reload) ────────────

export function setDeepFocusCancelledFlag(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(DEEP_FOCUS_CANCELLED_FLAG_KEY, "1");
  } catch {
    // Ignore
  }
}

export function hasDeepFocusCancelledFlag(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(DEEP_FOCUS_CANCELLED_FLAG_KEY) === "1";
  } catch {
    return false;
  }
}

export function clearDeepFocusCancelledFlag(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(DEEP_FOCUS_CANCELLED_FLAG_KEY);
  } catch {
    // Ignore
  }
}

// ── Completed Session Idempotency Guard ──────────────────────────────────────

export function hasSessionCompleted(sessionId: string): boolean {
  if (typeof window === "undefined" || !sessionId) return false;
  try {
    const raw = window.localStorage.getItem(COMPLETED_TIMER_IDS_KEY);
    if (!raw) return false;
    const arr = JSON.parse(raw) as unknown;
    return Array.isArray(arr) && arr.includes(sessionId);
  } catch {
    return false;
  }
}

export function markSessionCompleted(sessionId: string): void {
  if (typeof window === "undefined" || !sessionId) return;
  try {
    const raw = window.localStorage.getItem(COMPLETED_TIMER_IDS_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    const list = Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === "string")
      : [];
    if (!list.includes(sessionId)) {
      const next = [...list.slice(-49), sessionId];
      window.localStorage.setItem(COMPLETED_TIMER_IDS_KEY, JSON.stringify(next));
    }
  } catch {
    // Ignore
  }
}

// ── Timer Preferences (Durations, Sound, Auto-Start Chaining) ────────────────

export function loadTimerPrefs(): TimerPrefs {
  const defaults: TimerPrefs = {
    focusMinutes: DEFAULT_FOCUS_MINUTES,
    breakMinutes: DEFAULT_BREAK_MINUTES,
    soundEnabled: true,
    autoStartRest: false,
    autoStartFocus: false,
  };
  if (typeof window === "undefined") return defaults;
  try {
    const rawV2 = window.localStorage.getItem(POMODORO_PREFS_V2_KEY);
    const rawV1 = !rawV2 ? window.localStorage.getItem(POMODORO_PREFS_V1_KEY) : null;
    const raw = rawV2 ?? rawV1;
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<TimerPrefs>;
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
      soundEnabled: parsed.soundEnabled !== false,
      autoStartRest: Boolean(parsed.autoStartRest),
      autoStartFocus: Boolean(parsed.autoStartFocus),
    };
  } catch {
    return defaults;
  }
}

export function saveTimerPrefs(prefs: TimerPrefs): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(POMODORO_PREFS_V2_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore
  }
}

// ── Deep Focus Config (Legacy blocklist fields ignored & dropped on write) ───

export function sanitizeDeepFocusConfig(raw: unknown): DeepFocusConfig {
  if (!raw || typeof raw !== "object") {
    return { ...DEFAULT_DEEP_FOCUS_CONFIG };
  }
  const p = raw as { enabled?: unknown; updatedAt?: unknown };
  return {
    enabled: Boolean(p.enabled),
    updatedAt:
      typeof p.updatedAt === "number" && Number.isFinite(p.updatedAt)
        ? p.updatedAt
        : 0,
  };
}

export function loadDeepFocusConfig(): DeepFocusConfig {
  if (typeof window === "undefined") return { ...DEFAULT_DEEP_FOCUS_CONFIG };
  try {
    const raw = window.localStorage.getItem(DEEP_FOCUS_CONFIG_KEY);
    if (!raw) return { ...DEFAULT_DEEP_FOCUS_CONFIG };
    const parsed = JSON.parse(raw) as unknown;
    return sanitizeDeepFocusConfig(parsed);
  } catch {
    return { ...DEFAULT_DEEP_FOCUS_CONFIG };
  }
}

export function saveDeepFocusConfig(config: DeepFocusConfig): void {
  if (typeof window === "undefined") return;
  try {
    const clean = sanitizeDeepFocusConfig(config);
    window.localStorage.setItem(DEEP_FOCUS_CONFIG_KEY, JSON.stringify(clean));
  } catch {
    // Ignore
  }
}
