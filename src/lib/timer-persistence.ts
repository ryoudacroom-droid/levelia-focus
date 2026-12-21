import {
  clampBreakMinutes,
  clampFocusMinutes,
  DEFAULT_BREAK_MINUTES,
  DEFAULT_FOCUS_MINUTES,
} from "./rpg-engine";
import { PERSISTED_TIMER_SESSION_KEY } from "./storage";
import type { DeepFocusConfig } from "@/types/game";

export type TimerMode = "focus" | "rest";
export type TimerStatus = "running" | "paused" | "completed";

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
  deepFocusViolations?: number;
  graceStartedAtMs?: number | null;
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
export const DEEP_FOCUS_GRACE_MS = 30_000;

export const COMMON_BLOCKED_DOMAIN_PRESETS = [
  "youtube.com",
  "instagram.com",
  "tiktok.com",
  "x.com",
  "facebook.com",
  "reddit.com",
] as const;

export interface AndroidAppPreset {
  packageName: string;
  labelEn: string;
  labelAr: string;
}

export const COMMON_ANDROID_APP_PRESETS: readonly AndroidAppPreset[] = [
  { packageName: "com.instagram.android", labelEn: "Instagram", labelAr: "إنستغرام" },
  { packageName: "com.zhiliaoapp.musically", labelEn: "TikTok", labelAr: "تيك توك" },
  { packageName: "com.google.android.youtube", labelEn: "YouTube", labelAr: "يوتيوب" },
  { packageName: "com.twitter.android", labelEn: "X (Twitter)", labelAr: "إكس (تويتر)" },
  { packageName: "com.facebook.katana", labelEn: "Facebook", labelAr: "فيسبوك" },
  { packageName: "com.snapchat.android", labelEn: "Snapchat", labelAr: "سناب شات" },
  { packageName: "com.reddit.frontpage", labelEn: "Reddit", labelAr: "ريديت" },
  { packageName: "tv.twitch.android.app", labelEn: "Twitch", labelAr: "تويتش" },
];

export const DEFAULT_DEEP_FOCUS_CONFIG: DeepFocusConfig = {
  enabled: false,
  blockedDomains: ["youtube.com", "instagram.com", "tiktok.com"],
  blockedPackages: [
    "com.instagram.android",
    "com.zhiliaoapp.musically",
    "com.google.android.youtube",
  ],
  updatedAt: 0,
};

// ── Wall-Clock Timer Session Math (Pure & Unit-Testable) ─────────────────────

export function generateTimerSessionId(now: number = Date.now()): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `tm_${now}_${rand}`;
}

export function createRunningSession(params: {
  mode: TimerMode;
  durationMs: number;
  now?: number;
  deepFocusEnabled: boolean;
  linkedTaskId?: string | null;
}): PersistedTimerSession {
  const now = params.now ?? Date.now();
  const safeDuration = Math.max(1000, Math.round(params.durationMs));
  return {
    sessionId: generateTimerSessionId(now),
    mode: params.mode,
    status: "running",
    durationMs: safeDuration,
    startedAtMs: now,
    expectedEndAtMs: now + safeDuration,
    pausedAtMs: null,
    totalPausedMs: 0,
    deepFocusEnabled: params.deepFocusEnabled,
    linkedTaskId: params.linkedTaskId ?? null,
    deepFocusViolations: 0,
    graceStartedAtMs: null,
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
    graceStartedAtMs: null,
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
    expectedEndAtMs: session.startedAtMs + session.durationMs + nextTotalPaused,
    graceStartedAtMs: null,
  };
}

// ── localStorage Persistence (Refresh-Proof Across Full Reloads) ─────────────

export function loadPersistedTimerSession(): PersistedTimerSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(PERSISTED_TIMER_SESSION_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as Partial<PersistedTimerSession>;
    if (
      typeof p.sessionId !== "string" ||
      (p.mode !== "focus" && p.mode !== "rest") ||
      (p.status !== "running" && p.status !== "paused" && p.status !== "completed") ||
      typeof p.durationMs !== "number" ||
      !Number.isFinite(p.durationMs) ||
      typeof p.startedAtMs !== "number" ||
      !Number.isFinite(p.startedAtMs) ||
      typeof p.expectedEndAtMs !== "number" ||
      !Number.isFinite(p.expectedEndAtMs)
    ) {
      return null;
    }
    return {
      sessionId: p.sessionId,
      mode: p.mode,
      status: p.status,
      durationMs: p.durationMs,
      startedAtMs: p.startedAtMs,
      expectedEndAtMs: p.expectedEndAtMs,
      pausedAtMs:
        typeof p.pausedAtMs === "number" && Number.isFinite(p.pausedAtMs)
          ? p.pausedAtMs
          : null,
      totalPausedMs:
        typeof p.totalPausedMs === "number" && Number.isFinite(p.totalPausedMs)
          ? Math.max(0, p.totalPausedMs)
          : 0,
      deepFocusEnabled: Boolean(p.deepFocusEnabled),
      linkedTaskId: typeof p.linkedTaskId === "string" ? p.linkedTaskId : null,
      deepFocusViolations:
        typeof p.deepFocusViolations === "number" &&
        Number.isFinite(p.deepFocusViolations)
          ? Math.max(0, Math.floor(p.deepFocusViolations))
          : 0,
      graceStartedAtMs:
        typeof p.graceStartedAtMs === "number" &&
        Number.isFinite(p.graceStartedAtMs)
          ? p.graceStartedAtMs
          : null,
    };
  } catch {
    return null;
  }
}

export function savePersistedTimerSession(session: PersistedTimerSession): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      PERSISTED_TIMER_SESSION_KEY,
      JSON.stringify(session)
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

// ── Deep Focus Config & Domain Matching Helpers ──────────────────────────────

export function normalizeDomain(input: string): string | null {
  const raw = input.trim().toLowerCase();
  if (!raw) return null;
  let host = raw;
  try {
    const candidate = /^https?:\/\//.test(raw) ? raw : `https://${raw}`;
    host = new URL(candidate).hostname.toLowerCase();
  } catch {
    host = raw.replace(/^https?:\/\//, "").split(/[/?#]/)[0] ?? "";
  }
  host = host.replace(/^www\./, "").replace(/\.$/, "");
  if (!host || !host.includes(".") || /\s/.test(host)) return null;
  return host;
}

export function isDomainBlocked(
  urlOrHost: string,
  blockedDomains: string[]
): boolean {
  if (!urlOrHost || blockedDomains.length === 0) return false;
  const normalizedTarget = normalizeDomain(urlOrHost);
  if (!normalizedTarget) return false;
  for (const entry of blockedDomains) {
    const normalizedRule = normalizeDomain(entry);
    if (!normalizedRule) continue;
    if (
      normalizedTarget === normalizedRule ||
      normalizedTarget.endsWith(`.${normalizedRule}`)
    ) {
      return true;
    }
  }
  return false;
}

export function loadDeepFocusConfig(): DeepFocusConfig {
  if (typeof window === "undefined") return { ...DEFAULT_DEEP_FOCUS_CONFIG };
  try {
    const raw = window.localStorage.getItem(DEEP_FOCUS_CONFIG_KEY);
    if (!raw) return { ...DEFAULT_DEEP_FOCUS_CONFIG };
    const p = JSON.parse(raw) as Partial<DeepFocusConfig>;
    return {
      enabled: Boolean(p.enabled),
      blockedDomains: Array.isArray(p.blockedDomains)
        ? Array.from(
            new Set(
              p.blockedDomains
                .filter((d): d is string => typeof d === "string")
                .map((d) => normalizeDomain(d))
                .filter((d): d is string => Boolean(d))
            )
          )
        : [...DEFAULT_DEEP_FOCUS_CONFIG.blockedDomains],
      blockedPackages: Array.isArray(p.blockedPackages)
        ? Array.from(
            new Set(
              p.blockedPackages
                .filter((d): d is string => typeof d === "string")
                .map((d) => d.trim())
                .filter(Boolean)
            )
          )
        : [...DEFAULT_DEEP_FOCUS_CONFIG.blockedPackages],
      updatedAt:
        typeof p.updatedAt === "number" && Number.isFinite(p.updatedAt)
          ? p.updatedAt
          : 0,
    };
  } catch {
    return { ...DEFAULT_DEEP_FOCUS_CONFIG };
  }
}

export function saveDeepFocusConfig(config: DeepFocusConfig): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(DEEP_FOCUS_CONFIG_KEY, JSON.stringify(config));
  } catch {
    // Ignore
  }
}
