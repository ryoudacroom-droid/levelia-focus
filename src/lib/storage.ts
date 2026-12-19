import { createInitialGameState } from "./rpg-engine";
import { getCurrentWeekSeasonId, supabase } from "./supabase";
import type { GameState } from "@/types/game";
import type { StudyHubState } from "@/types/study";

export const STORAGE_KEY = "study_os_state_v1";
export const STUDY_HUB_STORAGE_KEY = "study_os_hub_v1";
export const GUEST_MODE_KEY = "study_os_guest_mode_v1";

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
  updated_at?: string;
}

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
    gameState.unopenedCrates.length > 0 ||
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
// Supabase Cloud Sync & Live Leaderboard Adapters
// ============================================================================

export async function fetchCloudSave(userId: string): Promise<{
  gameState: GameState | null;
  studyHubState: StudyHubState | null;
  exists: boolean;
  error?: string;
}> {
  if (!supabase) {
    return {
      gameState: null,
      studyHubState: null,
      exists: false,
      error: "Supabase is not configured.",
    };
  }

  const { data, error } = await supabase
    .from("user_saves")
    .select("game_state, study_hub_state")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    return {
      gameState: null,
      studyHubState: null,
      exists: false,
      error: error.message,
    };
  }

  if (!data) {
    return { gameState: null, studyHubState: null, exists: false };
  }

  return {
    gameState: isValidGameState(data.game_state) ? data.game_state : null,
    studyHubState: isValidStudyHubState(data.study_hub_state)
      ? data.study_hub_state
      : null,
    exists: true,
  };
}

export async function saveCloudSnapshot(
  userId: string,
  authUsername: string,
  gameState: GameState,
  studyHubState: StudyHubState
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) {
    return { ok: false, error: "Supabase is not configured." };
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
    equipped_title: gameState.equipped.titleId,
    equipped_frame: gameState.equipped.frameId,
    equipped_name_color: gameState.equipped.nameColorId,
  };

  let { error: profileError } = await supabase
    .from("profiles")
    .upsert(baseProfile, { onConflict: "id" });

  // Retry with the unique auth username if display name collides with another player
  if (profileError && profileError.code === "23505" && authUsername) {
    const retry = await supabase
      .from("profiles")
      .upsert(
        { ...baseProfile, username: authUsername },
        { onConflict: "id" }
      );
    profileError = retry.error;
  }

  if (profileError) {
    return { ok: false, error: profileError.message };
  }

  return { ok: true };
}

export async function fetchLiveLeaderboard(
  mode: "season" | "all-time",
  seasonId: string
): Promise<{ rows: CloudProfileRow[]; error?: string }> {
  if (!supabase) {
    return { rows: [], error: "Supabase is not configured." };
  }

  const selectCols =
    "id, username, general_level, general_exp, boost_count, season_level, season_exp, season_id, equipped_title, equipped_frame, equipped_name_color, updated_at";

  let query = supabase.from("profiles").select(selectCols);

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
