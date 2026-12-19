import { encodeCosmeticIdWithCount } from "./items-catalog";
import { createInitialGameState, getItemCopyCount } from "./rpg-engine";
import { getCurrentWeekSeasonId, supabase } from "./supabase";
import type { GameState, UserRole } from "@/types/game";
import type { StudyHubState } from "@/types/study";

export const STORAGE_KEY = "levelia_focus_state_v1";
export const STUDY_HUB_STORAGE_KEY = "levelia_focus_hub_v1";
export const GUEST_MODE_KEY = "levelia_focus_guest_mode_v1";
export const LAST_RESET_NONCE_KEY = "levelia_focus_reset_nonce_v1";

/**
 * Clean persistence interface keeping localStorage as instant cache & guest
 * fallback alongside Supabase cloud sync.
 */
export interface StorageAdapter {
  load(): GameState | null;
  save(state: GameState): void;
  clear(): void;
}

export interface StudyHubStorageAdapter {
  load(): StudyHubState | null;
  save(state: StudyHubState): void;
  clear(): void;
}

export interface CloudProfileRow {
  id: string;
  username: string;
  general_level: number;
  general_exp: number;
  boost_count: number;
  season_level: number;
  season_exp: number;
  season_id: string;
  equipped_title: string | null;
  equipped_frame: string | null;
  equipped_name_color: string | null;
  role: UserRole;
  is_promoter: boolean;
  is_first_trial: boolean;
  top3_finishes: number;
  reset_nonce: number;
  updated_at?: string;
}

export interface AwardedSeasonWinner {
  rank: number;
  user_id: string;
  username: string;
  season_level: number;
  season_exp: number;
  new_top3_finishes: number;
}

export interface AwardedSeasonRow {
  season_id: string;
  winners: AwardedSeasonWinner[];
  awarded_at: string;
}

export const PROFILE_SELECT_COLS =
  "id, username, general_level, general_exp, boost_count, season_level, season_exp, season_id, equipped_title, equipped_frame, equipped_name_color, role, is_promoter, is_first_trial, top3_finishes, reset_nonce, updated_at";

export function isValidGameState(value: unknown): value is GameState {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<GameState>;
  return (
    candidate.version === 1 &&
    Boolean(candidate.profile) &&
    Boolean(candidate.general) &&
    Boolean(candidate.season) &&
    Boolean(candidate.streaks) &&
    Boolean(candidate.dailyHistory) &&
    Array.isArray(candidate.unopenedCrates) &&
    Boolean(candidate.inventory) &&
    Boolean(candidate.equipped) &&
    Boolean(candidate.dev)
  );
}

export function isValidStudyHubState(value: unknown): value is StudyHubState {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<StudyHubState>;
  return (
    candidate.version === 1 &&
    Array.isArray(candidate.folders) &&
    Array.isArray(candidate.files)
  );
}

export function createInitialStudyHubState(
  now: number = Date.now()
): StudyHubState {
  return {
    version: 1,
    folders: [
      {
        id: "folder-mcq-part-1",
        section: "mcq",
        name: "Part 1",
        createdAt: now,
      },
      {
        id: "folder-study-part-1",
        section: "study",
        name: "Part 1",
        createdAt: now,
      },
    ],
    files: [],
  };
}

export function getGuestPreference(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(GUEST_MODE_KEY) === "1";
  } catch {
    return false;
  }
}

export function setGuestPreference(isGuest: boolean) {
  if (typeof window === "undefined") return;
  try {
    if (isGuest) {
      window.localStorage.setItem(GUEST_MODE_KEY, "1");
    } else {
      window.localStorage.removeItem(GUEST_MODE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function getLocalResetNonce(userId: string): number {
  if (typeof window === "undefined" || !userId) return 0;
  try {
    const raw = window.localStorage.getItem(LAST_RESET_NONCE_KEY);
    if (!raw) return 0;
    const map = JSON.parse(raw) as Record<string, number>;
    const val = map[userId];
    return typeof val === "number" && Number.isFinite(val) ? val : 0;
  } catch {
    return 0;
  }
}

export function setLocalResetNonce(userId: string, nonce: number) {
  if (typeof window === "undefined" || !userId) return;
  try {
    const raw = window.localStorage.getItem(LAST_RESET_NONCE_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, number>) : {};
    map[userId] = Math.max(0, Math.floor(nonce));
    window.localStorage.setItem(LAST_RESET_NONCE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage errors
  }
}

export function hasMeaningfulLocalProgress(
  gameState: GameState,
  studyHubState: StudyHubState
): boolean {
  const hasTasks = Object.values(gameState.tasksByDate).some(
    (list) => list.length > 0
  );
  return (
    gameState.general.allTimeExp > 0 ||
    gameState.general.boost > 0 ||
    gameState.season.totalExp > 0 ||
    gameState.bankedMinutes > 0 ||
    gameState.unopenedCrates.some((c) => c.sourceLevel > 1) ||
    hasTasks ||
    studyHubState.files.length > 0 ||
    studyHubState.folders.length > 2
  );
}

export const localStorageAdapter: StorageAdapter = {
  load() {
    if (typeof window === "undefined") return null;
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed: unknown = JSON.parse(raw);
      if (!isValidGameState(parsed)) return null;
      return parsed;
    } catch {
      return null;
    }
  },
  save(state: GameState) {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore quota or private-mode errors gracefully
    }
  },
  clear() {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore
    }
  },
};

export const studyHubStorageAdapter: StudyHubStorageAdapter = {
  load() {
    if (typeof window === "undefined") return null;
    try {
      const raw = window.localStorage.getItem(STUDY_HUB_STORAGE_KEY);
      if (!raw) return null;
      const parsed: unknown = JSON.parse(raw);
      if (!isValidStudyHubState(parsed)) return null;
      return parsed;
    } catch {
      return null;
    }
  },
  save(state: StudyHubState) {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(STUDY_HUB_STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore quota or private-mode errors gracefully
    }
  },
  clear() {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.removeItem(STUDY_HUB_STORAGE_KEY);
    } catch {
      // Ignore
    }
  },
};

export function clearAllStorage() {
  localStorageAdapter.clear();
  studyHubStorageAdapter.clear();
}

export function loadOrCreateInitialState(now: number = Date.now()): GameState {
  return localStorageAdapter.load() ?? createInitialGameState(now);
}

export function loadOrCreateStudyHubState(
  now: number = Date.now()
): StudyHubState {
  return studyHubStorageAdapter.load() ?? createInitialStudyHubState(now);
}

// ============================================================================
// Supabase Cloud Sync, Badges, Live Leaderboard & Owner RPCs
// ============================================================================

export async function fetchCloudProfile(userId: string): Promise<{
  profile: CloudProfileRow | null;
  error?: string;
}> {
  if (!supabase) {
    return { profile: null, error: "Supabase is not configured." };
  }

  const { data, error } = await supabase
    .from("profiles")
    .select(PROFILE_SELECT_COLS)
    .eq("id", userId)
    .maybeSingle();

  if (error) {
    return { profile: null, error: error.message };
  }

  return { profile: (data as CloudProfileRow | null) ?? null };
}

export async function fetchCloudSave(userId: string): Promise<{
  profile: CloudProfileRow | null;
  gameState: GameState | null;
  studyHubState: StudyHubState | null;
  exists: boolean;
  error?: string;
}> {
  if (!supabase) {
    return {
      profile: null,
      gameState: null,
      studyHubState: null,
      exists: false,
      error: "Supabase is not configured.",
    };
  }

  const [saveRes, profileRes] = await Promise.all([
    supabase
      .from("user_saves")
      .select("game_state, study_hub_state")
      .eq("user_id", userId)
      .maybeSingle(),
    supabase
      .from("profiles")
      .select(PROFILE_SELECT_COLS)
      .eq("id", userId)
      .maybeSingle(),
  ]);

  if (saveRes.error) {
    return {
      profile: (profileRes.data as CloudProfileRow | null) ?? null,
      gameState: null,
      studyHubState: null,
      exists: false,
      error: saveRes.error.message,
    };
  }

  if (profileRes.error) {
    return {
      profile: null,
      gameState: null,
      studyHubState: null,
      exists: false,
      error: profileRes.error.message,
    };
  }

  if (!saveRes.data) {
    return {
      profile: (profileRes.data as CloudProfileRow | null) ?? null,
      gameState: null,
      studyHubState: null,
      exists: false,
    };
  }

  return {
    profile: (profileRes.data as CloudProfileRow | null) ?? null,
    gameState: isValidGameState(saveRes.data.game_state)
      ? saveRes.data.game_state
      : null,
    studyHubState: isValidStudyHubState(saveRes.data.study_hub_state)
      ? saveRes.data.study_hub_state
      : null,
    exists: true,
  };
}

export async function saveCloudSnapshot(
  userId: string,
  authUsername: string,
  gameState: GameState,
  studyHubState: StudyHubState,
  expectedResetNonce?: number
): Promise<{
  ok: boolean;
  error?: string;
  staleResetNonce?: boolean;
  remoteResetNonce?: number;
  profile?: CloudProfileRow | null;
}> {
  if (!supabase) {
    return { ok: false, error: "Supabase is not configured." };
  }

  // Anti-overwrite guard: never overwrite a server-initiated account reset
  if (typeof expectedResetNonce === "number") {
    const { data: remoteProfile } = await supabase
      .from("profiles")
      .select("reset_nonce")
      .eq("id", userId)
      .maybeSingle();

    const remoteNonce =
      typeof remoteProfile?.reset_nonce === "number"
        ? remoteProfile.reset_nonce
        : 0;
    if (remoteNonce > expectedResetNonce) {
      return {
        ok: false,
        staleResetNonce: true,
        remoteResetNonce: remoteNonce,
        error: "Server account reset detected. Reloading fresh cloud save.",
      };
    }
  }

  const { error: saveError } = await supabase.from("user_saves").upsert(
    {
      user_id: userId,
      game_state: gameState,
      study_hub_state: studyHubState,
    },
    { onConflict: "user_id" }
  );

  if (saveError) {
    return { ok: false, error: saveError.message };
  }

  const desiredUsername =
    gameState.profile.username && gameState.profile.username !== "Wanderer"
      ? gameState.profile.username.trim().slice(0, 24)
      : authUsername;

  const baseProfile = {
    id: userId,
    username: desiredUsername || authUsername || `player_${userId.slice(0, 6)}`,
    general_level: gameState.general.level,
    general_exp: gameState.general.exp,
    boost_count: gameState.general.boost,
    season_level: gameState.season.level,
    season_exp: gameState.season.exp,
    season_id: getCurrentWeekSeasonId(),
    equipped_title: encodeCosmeticIdWithCount(
      gameState.equipped.titleId,
      gameState.equipped.titleId
        ? getItemCopyCount(gameState, gameState.equipped.titleId)
        : 0
    ),
    equipped_frame: encodeCosmeticIdWithCount(
      gameState.equipped.frameId,
      gameState.equipped.frameId
        ? getItemCopyCount(gameState, gameState.equipped.frameId)
        : 0
    ),
    equipped_name_color: encodeCosmeticIdWithCount(
      gameState.equipped.nameColorId,
      gameState.equipped.nameColorId
        ? getItemCopyCount(gameState, gameState.equipped.nameColorId)
        : 0
    ),
  };

  let { data: upsertedProfile, error: profileError } = await supabase
    .from("profiles")
    .upsert(baseProfile, { onConflict: "id" })
    .select(PROFILE_SELECT_COLS)
    .maybeSingle();

  // Retry with the unique auth username if display name collides with another player
  if (profileError && profileError.code === "23505" && authUsername) {
    const retry = await supabase
      .from("profiles")
      .upsert(
        { ...baseProfile, username: authUsername },
        { onConflict: "id" }
      )
      .select(PROFILE_SELECT_COLS)
      .maybeSingle();
    upsertedProfile = retry.data;
    profileError = retry.error;
  }

  if (profileError) {
    return { ok: false, error: profileError.message };
  }

  return {
    ok: true,
    profile: (upsertedProfile as CloudProfileRow | null) ?? null,
  };
}

export async function fetchLiveLeaderboard(
  mode: "season" | "all-time",
  seasonId: string
): Promise<{ rows: CloudProfileRow[]; error?: string }> {
  if (!supabase) {
    return { rows: [], error: "Supabase is not configured." };
  }

  let query = supabase.from("profiles").select(PROFILE_SELECT_COLS);

  if (mode === "season") {
    query = query
      .eq("season_id", seasonId)
      .order("season_level", { ascending: false })
      .order("season_exp", { ascending: false })
      .limit(50);
  } else {
    query = query
      .order("boost_count", { ascending: false })
      .order("general_level", { ascending: false })
      .order("general_exp", { ascending: false })
      .limit(50);
  }

  const { data, error } = await query;
  if (error) {
    return { rows: [], error: error.message };
  }

  return { rows: (data as CloudProfileRow[]) ?? [] };
}

// ============================================================================
// Owner-Only Management Helpers (Backed by SECURITY DEFINER RPCs)
// ============================================================================

export async function fetchAllProfilesForOwner(): Promise<{
  rows: CloudProfileRow[];
  error?: string;
}> {
  if (!supabase) return { rows: [], error: "Supabase is not configured." };
  const { data, error } = await supabase
    .from("profiles")
    .select(PROFILE_SELECT_COLS)
    .order("username", { ascending: true });
  if (error) return { rows: [], error: error.message };
  return { rows: (data as CloudProfileRow[]) ?? [] };
}

export async function fetchAwardedSeasons(): Promise<{
  rows: AwardedSeasonRow[];
  error?: string;
}> {
  if (!supabase) return { rows: [], error: "Supabase is not configured." };
  const { data, error } = await supabase
    .from("awarded_seasons")
    .select("season_id, winners, awarded_at")
    .order("awarded_at", { ascending: false })
    .limit(12);
  if (error) return { rows: [], error: error.message };
  return { rows: (data as AwardedSeasonRow[]) ?? [] };
}

export async function fetchFirstTrialOpen(): Promise<boolean> {
  if (!supabase) return true;
  const { data, error } = await supabase
    .from("app_settings")
    .select("value")
    .eq("key", "first_trial_open")
    .maybeSingle();
  if (error || !data) return true;
  return Boolean(data.value);
}

export async function rpcOwnerSetFirstTrialOpen(
  isOpen: boolean
): Promise<{ isOpen: boolean | null; error?: string }> {
  if (!supabase) return { isOpen: null, error: "Supabase is not configured." };
  const { data, error } = await supabase.rpc("owner_set_first_trial_open", {
    is_open: isOpen,
  });
  if (error) return { isOpen: null, error: error.message };
  const parsed = data as { is_open?: boolean } | null;
  return { isOpen: Boolean(parsed?.is_open) };
}

export async function rpcOwnerSetUserBadges(
  targetUserId: string,
  newRole: UserRole,
  newIsPromoter: boolean,
  newTop3Finishes: number,
  newIsFirstTrial?: boolean
): Promise<{ profile: CloudProfileRow | null; error?: string }> {
  if (!supabase) return { profile: null, error: "Supabase is not configured." };
  const { data, error } = await supabase.rpc("owner_set_user_badges", {
    target_user_id: targetUserId,
    new_role: newRole,
    new_is_promoter: newIsPromoter,
    new_top3_finishes: newTop3Finishes,
    new_is_first_trial: newIsFirstTrial ?? null,
  });
  if (error) return { profile: null, error: error.message };
  return { profile: (data as CloudProfileRow) ?? null };
}

export async function rpcOwnerAwardSeasonTop3(
  seasonId?: string
): Promise<{
  data: { season_id: string; winners: AwardedSeasonWinner[] } | null;
  error?: string;
}> {
  if (!supabase) return { data: null, error: "Supabase is not configured." };
  const { data, error } = await supabase.rpc(
    "owner_award_current_season_top3",
    { p_season_id: seasonId ?? null }
  );
  if (error) return { data: null, error: error.message };
  return {
    data:
      (data as { season_id: string; winners: AwardedSeasonWinner[] }) ?? null,
  };
}

export async function rpcOwnerResetUser(targetUserId: string): Promise<{
  data: { user_id: string; username: string; reset_nonce: number } | null;
  error?: string;
}> {
  if (!supabase) return { data: null, error: "Supabase is not configured." };
  const { data, error } = await supabase.rpc("owner_reset_user", {
    target_user_id: targetUserId,
  });
  if (error) return { data: null, error: error.message };
  return {
    data:
      (data as { user_id: string; username: string; reset_nonce: number }) ??
      null,
  };
}
