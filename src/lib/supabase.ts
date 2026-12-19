import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "";
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? "";

export const isSupabaseConfigured: boolean = Boolean(
  supabaseUrl && supabaseAnonKey
);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
    })
  : null;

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
  const email = user.email ?? "";
  const atIndex = email.indexOf("@");
  return atIndex > 0 ? email.slice(0, atIndex) : email;
}

/**
 * Deterministic ISO week identifier (e.g. "2026-W51") so all signed-in
 * players compete in the same Weekly Season leaderboard cycle.
 */
export function getCurrentWeekSeasonId(timestamp: number = Date.now()): string {
  const date = new Date(timestamp);
  const utcDate = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
  );
  const dayNum = utcDate.getUTCDay() || 7;
  utcDate.setUTCDate(utcDate.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utcDate.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(
    ((utcDate.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7
  );
  return `${utcDate.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}
