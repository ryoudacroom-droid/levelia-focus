import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";
import { getCurrentSeason, getCurrentWeek } from "./season";

const DEFAULT_PUBLIC_SUPABASE_URL = "https://vhyhoqfuxmtoybivwetg.supabase.co";
const DEFAULT_PUBLIC_SUPABASE_ANON_KEY = "sb_publishable_kHtSkKszZjBqW_SYoMfX-w_43XnX9UF";

const supabaseUrl =
  process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || DEFAULT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() || DEFAULT_PUBLIC_SUPABASE_ANON_KEY;

// Snapshot the initial URL BEFORE createClient() so GoTrueClient's automatic
// hash clearing never hides #access_token=, #error=, #message=, ?token_hash=,
// or ?code= from AuthProvider's callback processor.
let initialAuthCallbackUrl: string | null =
  typeof window !== "undefined" ? window.location.href : null;

export function consumeInitialAuthCallbackUrl(): string | null {
  const value = initialAuthCallbackUrl;
  initialAuthCallbackUrl = null;
  return value;
}

export const isSupabaseConfigured: boolean = Boolean(
  supabaseUrl && supabaseAnonKey
);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

// Capture PASSWORD_RECOVERY eagerly at module load so cold-start ?resetPassword=1
// redirects never miss the event before AuthProvider mounts.
let pendingPasswordRecoveryUid: string | null = null;
if (supabase && typeof window !== "undefined") {
  supabase.auth.onAuthStateChange((event, session) => {
    if (event === "PASSWORD_RECOVERY" && session?.user) {
      pendingPasswordRecoveryUid = session.user.id;
    } else if (event === "SIGNED_OUT" || event === "USER_UPDATED") {
      pendingPasswordRecoveryUid = null;
    }
  });
}

export function getPendingPasswordRecoveryUid(): string | null {
  return pendingPasswordRecoveryUid;
}

export function setPendingPasswordRecoveryUid(uid: string | null): void {
  pendingPasswordRecoveryUid = uid;
}

export function clearPendingPasswordRecoveryUid(): void {
  pendingPasswordRecoveryUid = null;
}

export const USERNAME_REGEX = /^[a-zA-Z0-9_]{3,20}$/;

export function validateUsername(raw: string): string | null {
  const trimmed = raw.trim();
  if (!USERNAME_REGEX.test(trimmed)) {
    return "Username must be 3–20 characters using letters, numbers, or underscores only.";
  }
  return null;
}

export function validatePassword(raw: string): string | null {
  if (raw.length < 6) {
    return "Password must be at least 6 characters long.";
  }
  return null;
}

/**
 * Maps a username to a synthetic email so users sign in/up with
 * Username + Password only (zero email friction).
 */
export function usernameToAuthEmail(username: string): string {
  return `${username.trim().toLowerCase()}@leveliafocus.app`;
}

export function extractUsernameFromUser(user: User | null): string {
  if (!user) return "";
  const metaName = user.user_metadata?.username;
  if (typeof metaName === "string" && metaName.trim().length > 0) {
    return metaName.trim();
  }
  return "player_"+user.id.slice(0,6);
}

/**
 * Canonical ISO Weekly UTC Season ID (e.g. "2026-W51", Monday 00:00:00 UTC start)
 * shared by Season, Season Leaderboard (`weekly_season`), and Season/Rank Rewards.
 */
export function getCurrentSeasonId(timestamp: number = Date.now()): string {
  return getCurrentSeason(timestamp).seasonId;
}

/**
 * Standard ISO week identifier (e.g. "2026-W51", Monday 00:00:00 UTC start),
 * reserved strictly for explicitly weekly metrics.
 */
export function getCurrentWeekSeasonId(timestamp: number = Date.now()): string {
  return getCurrentWeek(timestamp).periodKey;
}
