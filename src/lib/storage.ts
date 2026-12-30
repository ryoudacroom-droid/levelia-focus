import { encodeCosmeticIdWithCount } from "./items-catalog";
import {
  createInitialGameState,
  getCurrentSeason,
  getItemCopyCount,
  getUtcMonthPeriodId,
  getUtcYearPeriodId,
} from "./rpg-engine";
import { stableStringify, mergeGameStates, mergeStudyHubStates } from "./sync-merge";
import { deleteStudyBody, resetStudyBodyCache } from "./study-content-db";
import { supabase } from "./supabase";
import type {
  GameState,
  InboxMessage,
  InboxRewardPayload,
  LeaderboardSettlementRow,
  LeaderboardType,
  LiveLeaderboardResponse,
  OwnerTopUpOrderRecord,
  PromoCodeRecord,
  PromoRedeemErrorCode,
  StoreCurrency,
  StorePricingConfig,
  StoreSettings,
  SubscriptionTier,
  TopUpOrderRecord,
  TopUpPackageId,
  UserRole,
} from "@/types/game";
import type { StudyHubState } from "@/types/study";

export const STORAGE_KEY = "levelia_focus_state_v1";
export const STUDY_HUB_STORAGE_KEY = "levelia_focus_hub_v1";
export const STORAGE_SCHEMA_VERSION_KEY = "levelia_storage_schema_v";
export const STORAGE_SCHEMA_VERSION = "2";
export const ACTIVE_STORAGE_OWNER_KEY = "levelia_active_storage_owner_v2";
export const NAMESPACED_STATE_PREFIX = "levelia_state_v2_";
export const NAMESPACED_HUB_PREFIX = "levelia_hub_v2_";
export const GUEST_MODE_KEY = "levelia_focus_guest_mode_v1";
export const LAST_RESET_NONCE_KEY = "levelia_focus_reset_nonce_v1";
export const ACTIVE_TIMER_SESSION_KEY = "levelia_active_timer_v1";
export const PERSISTED_TIMER_SESSION_KEY = "levelia_focus_timer_session_v2";
export const CACHED_AUTH_USER_KEY = "levelia_cached_auth_user_v1";

// Account-scoped keys that MUST be wiped on sign-out and schema migration.
// Non-account keys (levelia_focus_language_v1, levelia_focus_onboarding_seen,
// 3D GLB/thumbnail caches, levelia_storage_schema_v) are intentionally preserved.
const LEGACY_ACCOUNT_STORAGE_KEYS = [
  STORAGE_KEY,
  STUDY_HUB_STORAGE_KEY,
  LAST_RESET_NONCE_KEY,
  PERSISTED_TIMER_SESSION_KEY,
  CACHED_AUTH_USER_KEY,
  "levelia_completed_timer_ids_v2",
  "levelia_deep_focus_config_v1",
  "levelia_deep_focus_cancelled_v1",
  "levelia_focus_locker_seen_v1",
  "levelia_focus_todo_view",
  "levelia_reader_prefs_v1",
  "levelia_focus_pomodoro_prefs_v1",
  "levelia_focus_pomodoro_prefs_v2",
] as const;

export function getGameStorageKey(uid?: string | null): string {
  const bucket = uid && uid.trim() ? uid.trim() : "guest";
  return `${NAMESPACED_STATE_PREFIX}${bucket}`;
}

export function getStudyHubStorageKey(uid?: string | null): string {
  const bucket = uid && uid.trim() ? uid.trim() : "guest";
  return `${NAMESPACED_HUB_PREFIX}${bucket}`;
}

// A storage event in another tab cannot change this tab's hydrated identity.
let tabOwner: string | undefined;
export function getActiveStorageOwner(): string {
  if (typeof window === "undefined") return "guest";
  try {
    if (tabOwner) return tabOwner;
    const val = window.localStorage.getItem(ACTIVE_STORAGE_OWNER_KEY);
    return val && val.trim() ? val.trim() : "guest";
  } catch {
    return "guest";
  }
}

export function setActiveStorageOwner(owner: string | null): void {
  if (typeof window === "undefined") return;
  try {
    const bucket = owner && owner.trim() ? owner.trim() : "guest";
    if (tabOwner !== bucket) resetStudyBodyCache();
    tabOwner = bucket;
    window.localStorage.setItem(ACTIVE_STORAGE_OWNER_KEY, bucket);
  } catch {
    // Ignore storage errors
  }
}

/**
 * Migrate recognized guest data before authentication changes its ownership hints.
 * Require identical readback for both destinations before retiring either source.
 */
export function ensureStorageSchemaVersion(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const current = window.localStorage.getItem(STORAGE_SCHEMA_VERSION_KEY);
    if (current !== null && current !== "1" && current !== "0") return false;
    const store = window.localStorage;
    const guest = store.getItem(GUEST_MODE_KEY) === "1" && !store.getItem(CACHED_AUTH_USER_KEY);
    if (guest) {
      for (const [oldKey, newKey, valid] of [
        [STORAGE_KEY, getGameStorageKey("guest"), isValidGameState],
        [STUDY_HUB_STORAGE_KEY, getStudyHubStorageKey("guest"), isValidStudyHubState],
      ] as const) {
        const raw = store.getItem(oldKey);
        if (raw === null) continue;
        if (!valid(JSON.parse(raw))) return false;
        if (store.getItem(newKey) === null) store.setItem(newKey, raw);
        if (store.getItem(newKey) !== raw) return false;
      }
    }
    for (const key of LEGACY_ACCOUNT_STORAGE_KEYS) {
      if (!guest && (key === STORAGE_KEY || key === STUDY_HUB_STORAGE_KEY)) {
        // An interrupted upgrade may have lost its guest flag during sign-in.
        const raw = store.getItem(key);
        if (raw !== null) {
          const value = JSON.parse(raw);
          if (record(value) && "version" in value) continue;
        }
      }
      window.localStorage.removeItem(key);
    }
    window.sessionStorage.removeItem(ACTIVE_TIMER_SESSION_KEY);
    setActiveStorageOwner("guest");
    window.localStorage.setItem(
      STORAGE_SCHEMA_VERSION_KEY,
      STORAGE_SCHEMA_VERSION
    );
    // Never clear shared IndexedDB on upgrade. Namespaced metadata controls body access.
    return true;
  } catch {
    return false;
  }
}

/**
 * Pure, unit-testable hydration policy preventing cross-account contamination:
 * - Cloud row exists + same uid cached locally -> monotonic same-uid merge.
 * - Cloud row exists + different uid or "guest" -> NEVER merge; hydrate strictly from cloud.
 * - Cloud row missing (brand-new uid) -> NEVER migrate localStorage; initialize clean defaults.
 */
export function resolveSignInHydrationPlan(params: {
  cloudExists: boolean;
  targetUid: string;
  localOwnerUid: string | null;
  serverResetDetected?: boolean;
}): "reset_from_cloud" | "init_new_clean" | "hydrate_cloud_only" | "merge_same_uid" {
  if (params.cloudExists && params.serverResetDetected) {
    return "reset_from_cloud";
  }
  if (!params.cloudExists) {
    return "init_new_clean";
  }
  if (
    params.localOwnerUid &&
    params.localOwnerUid !== "guest" &&
    params.localOwnerUid === params.targetUid
  ) {
    return "merge_same_uid";
  }
  return "hydrate_cloud_only";
}

/**
 * Clean persistence interface keeping localStorage as instant cache & guest
 * fallback alongside Supabase cloud sync.
 */
export interface StorageAdapter {
  load(uid?: string | null): GameState | null;
  save(state: GameState, uid?: string | null): void;
  clear(uid?: string | null): void;
}

export interface StudyHubStorageAdapter {
  load(uid?: string | null): StudyHubState | null;
  save(state: StudyHubState, uid?: string | null): void;
  clear(uid?: string | null): void;
}

export interface CloudProfileRow {
  id: string;
  username: string;
  display_name?: string | null;
  general_level: number;
  general_exp: number;
  boost_count: number;
  season_level: number;
  season_exp: number;
  season_id: string;
  season_leaderboard_exp?: number;
  monthly_general_exp?: number;
  monthly_period_id?: string;
  yearly_general_exp?: number;
  yearly_period_id?: string;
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
  "id, username, general_level, general_exp, boost_count, season_level, season_exp, season_id, season_leaderboard_exp, monthly_general_exp, monthly_period_id, yearly_general_exp, yearly_period_id, equipped_title, equipped_frame, equipped_name_color, role, is_promoter, is_first_trial, top3_finishes, reset_nonce, updated_at";

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export function isValidGameState(value: unknown): value is GameState {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<GameState>;
  return (
    candidate.version === 1 &&
    record(candidate.profile) && typeof candidate.profile.username === "string" &&
    Number.isFinite(candidate.profile.createdAt) &&
    record(candidate.general) && Number.isFinite(candidate.general.level) &&
    Number.isFinite(candidate.general.exp) && Number.isFinite(candidate.general.allTimeExp) &&
    Number.isFinite(candidate.general.boost) &&
    record(candidate.season) && Number.isFinite(candidate.season.number) &&
    Number.isFinite(candidate.season.exp) && Number.isFinite(candidate.season.startTimestamp) &&
    Number.isFinite(candidate.season.totalExp) && Number.isFinite(candidate.season.level) &&
    record(candidate.streaks) && record(candidate.streaks.tasks) &&
    record(candidate.streaks.pomodoro) && record(candidate.streaks.studyHub) &&
    record(candidate.tasksByDate) && Object.values(candidate.tasksByDate).every(
      list => Array.isArray(list) && list.every(record)
    ) &&
    record(candidate.dailyHistory) && Object.values(candidate.dailyHistory).every(record) &&
    Array.isArray(candidate.unopenedCrates) && candidate.unopenedCrates.every(record) &&
    record(candidate.inventory) && record(candidate.equipped) && record(candidate.dev) &&
    Number.isFinite(candidate.dev.simulatedDayOffset) &&
    (candidate.journey === undefined || record(candidate.journey)) &&
    (candidate.focusSessions === undefined || (Array.isArray(candidate.focusSessions) && candidate.focusSessions.every(record)))
  );
}

export function isValidStudyHubState(value: unknown): value is StudyHubState {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<StudyHubState>;
  return (
    candidate.version === 1 &&
    (candidate.todayPlanByDate === undefined || (record(candidate.todayPlanByDate) &&
      Object.values(candidate.todayPlanByDate).every(list => Array.isArray(list) && list.every(id => typeof id === "string")))) &&
    Array.isArray(candidate.folders) &&
    candidate.folders.every(f => record(f) && typeof f.id === "string") &&
    Array.isArray(candidate.files) &&
    candidate.files.every(f => record(f) && typeof f.id === "string" &&
      ((f.type === "study" && Array.isArray(f.pages)) ||
       (f.type === "mcq" && Array.isArray(f.questions))))
  );
}

export function createInitialStudyHubState(
  _now: number = Date.now()
): StudyHubState {
  void _now;
  return {
    version: 1,
    folders: [],
    files: [],
    todayPlanByDate: {},
    todayPlanUpdatedAt: {},
    dismissedRecoveryForDate: null,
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
  const nonLegacyFolders = studyHubState.folders.filter(
    (f) => f.id !== "folder-mcq-part-1" && f.id !== "folder-study-part-1"
  );
  return (
    gameState.general.allTimeExp > 0 ||
    gameState.general.boost > 0 ||
    gameState.season.totalExp > 0 ||
    gameState.bankedMinutes > 0 ||
    gameState.unopenedCrates.some((c) => c.sourceLevel !== 1) ||
    hasTasks ||
    studyHubState.files.length > 0 ||
    nonLegacyFolders.length > 0
  );
}

// Raw strings isolate callers from mutations. Only a verified local write
// retires pending data. Cloud acknowledgements never touch this cache.
const readable = new Map<string, string>();
const pending = new Map<string, string>();

function createAdapter<T>(
  keyFor: (uid: string) => string,
  valid: (value: unknown) => value is T,
  merge: (local: T, remote: T, now: number) => T,
) {
  const keyOf = (uid?: string | null) =>
    keyFor(uid === undefined ? getActiveStorageOwner() : uid ?? "guest");

  function changed(uid: string) {
    const key = keyOf(uid);
    try {
      const raw = window.localStorage.getItem(key);
      if (raw === null || raw === readable.get(key)) return null;
      const value: unknown = JSON.parse(raw);
      if (!valid(value)) return null;
      readable.set(key, raw);
      return value;
    } catch {
      return null;
    }
  }

  function load(uid?: string | null): T | null {
    if (typeof window === "undefined") return null;
    const key = keyOf(uid);
    const dirty = pending.get(key);
    try {
      const raw = window.localStorage.getItem(key);
      if (raw === null) readable.delete(key);
      else {
        const value: unknown = JSON.parse(raw);
        if (valid(value)) {
          if (dirty && readable.get(key) !== raw) {
            pending.set(key, JSON.stringify(merge(JSON.parse(dirty), value, Date.now())));
          }
          readable.set(key, raw);
        }
      }
    } catch {
      // Keep the last readable snapshot on transient read or decode failure.
    }
    const cached = pending.get(key) ?? readable.get(key);
    return cached ? JSON.parse(cached) : null;
  }

  function save(state: T, uid?: string | null, retainOnFailure = true): boolean {
    if (typeof window === "undefined" || !valid(state)) return false;
    const key = keyOf(uid);
    try {
      const raw = JSON.stringify(state);
      if (!valid(JSON.parse(raw))) return false;
      // A staged import must never replace an earlier pending snapshot on failure.
      if (retainOnFailure) pending.set(key, raw);
      const store = window.localStorage;
      const schema = store.getItem(STORAGE_SCHEMA_VERSION_KEY);
      if (schema !== null && schema !== STORAGE_SCHEMA_VERSION) return false;
      if (schema === null && key === keyFor("guest") &&
          (store.getItem(STORAGE_KEY) !== null || store.getItem(STUDY_HUB_STORAGE_KEY) !== null)) return false;
      const before = store.getItem(key);
      // A changed baseline must be read and merged first, including after a failed read.
      if (before !== raw && before !== (readable.get(key) ?? null)) return false;
      if (before !== raw) store.setItem(key, raw);
      if (store.getItem(key) !== raw) return false;
      readable.set(key, raw);
      pending.delete(key);
      return true;
    } catch {
      return false;
    }
  }

  function clear(uid?: string | null) {
    const key = keyOf(uid);
    readable.delete(key);
    pending.delete(key);
    try { window.localStorage.removeItem(key); } catch { /* unavailable */ }
  }
  return { load, save, clear, changed };
}

export const localStorageAdapter = createAdapter(getGameStorageKey, isValidGameState, mergeGameStates);
export const studyHubStorageAdapter = createAdapter(getStudyHubStorageKey, isValidStudyHubState, mergeStudyHubStates);

// A failed readback can follow a successful setItem. Never discard the staged
// body unless the durable snapshot confirms it has no reference to that ID.
export function isStudyImportUnpublished(owner: string, fileId: string): boolean {
  try {
    const raw = window.localStorage.getItem(getStudyHubStorageKey(owner));
    if (raw === null) return true;
    const snapshot: unknown = JSON.parse(raw);
    return isValidStudyHubState(snapshot) && !snapshot.files.some(file => file.id === fileId);
  } catch {
    return false;
  }
}

export function hasPendingStorage(uid?: string) {
  if (uid === undefined) return pending.size > 0;
  return pending.has(getGameStorageKey(uid)) || pending.has(getStudyHubStorageKey(uid));
}

export function retryPendingStorage(uid: string) {
  const game = pending.get(getGameStorageKey(uid));
  const hub = pending.get(getStudyHubStorageKey(uid));
  if (game) localStorageAdapter.save(JSON.parse(game), uid);
  if (hub) studyHubStorageAdapter.save(JSON.parse(hub), uid);
}

export function takeStorageUpdate(uid: string) {
  return { game: localStorageAdapter.changed(uid), hub: studyHubStorageAdapter.changed(uid) };
}

export function snapshotIsCurrent(game: GameState, hub: StudyHubState, current: GameState, currentHub: StudyHubState) {
  return stableStringify({ g: game, h: hub }) === stableStringify({ g: current, h: currentHub });
}

export function clearActiveTimerSession() {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(ACTIVE_TIMER_SESSION_KEY);
    window.localStorage.removeItem(PERSISTED_TIMER_SESSION_KEY);
  } catch {
    // Ignore storage errors gracefully
  }
}

export function saveCachedAuthUser(user: {
  id: string;
  email?: string;
  user_metadata?: Record<string, unknown>;
  app_metadata?: Record<string, unknown>;
  aud?: string;
  created_at?: string;
}): void {
  if (typeof window === "undefined" || !user?.id) return;
  try {
    window.localStorage.setItem(
      CACHED_AUTH_USER_KEY,
      JSON.stringify({
        id: user.id,
        email: user.email ?? "",
        user_metadata: user.user_metadata ?? {},
        app_metadata: user.app_metadata ?? {},
        aud: user.aud ?? "authenticated",
        created_at: user.created_at ?? "",
      })
    );
  } catch {
    // Ignore storage errors
  }
}

export function loadCachedAuthUser(): {
  id: string;
  email: string;
  user_metadata: Record<string, unknown>;
  app_metadata: Record<string, unknown>;
  aud: string;
  created_at: string;
} | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(CACHED_AUTH_USER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (typeof parsed.id !== "string" || !parsed.id.trim()) return null;
    return {
      id: parsed.id,
      email: typeof parsed.email === "string" ? parsed.email : "",
      user_metadata:
        parsed.user_metadata && typeof parsed.user_metadata === "object"
          ? (parsed.user_metadata as Record<string, unknown>)
          : {},
      app_metadata:
        parsed.app_metadata && typeof parsed.app_metadata === "object"
          ? (parsed.app_metadata as Record<string, unknown>)
          : {},
      aud: typeof parsed.aud === "string" ? parsed.aud : "authenticated",
      created_at: typeof parsed.created_at === "string" ? parsed.created_at : "",
    };
  } catch {
    return null;
  }
}

export function clearCachedAuthUser(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(CACHED_AUTH_USER_KEY);
  } catch {
    // Ignore
  }
}

/**
 * Clear only the departing identity and session-specific preferences.
 */
export async function clearAllAccountStorage(uidToClear?: string | null, preserveSaves = false): Promise<void> {
  if (preserveSaves) {
    // Ordinary logout leaves UID-scoped offline progress and reset nonces recoverable.
    setActiveStorageOwner("guest");
    for (const key of LEGACY_ACCOUNT_STORAGE_KEYS) {
      if (key === STORAGE_KEY || key === STUDY_HUB_STORAGE_KEY || key === LAST_RESET_NONCE_KEY) continue;
      try { window.localStorage.removeItem(key); } catch { /* unavailable */ }
    }
    clearActiveTimerSession();
    return;
  }
  const owned = uidToClear ? studyHubStorageAdapter.load(uidToClear)?.files.map(f=>f.id) ?? [] : [];
  if (typeof window !== "undefined") {
    try {
      for (let i=0;i<window.localStorage.length;i++){
        const key=window.localStorage.key(i);
        if(!key?.startsWith(NAMESPACED_HUB_PREFIX)||key===getStudyHubStorageKey(uidToClear))continue;
        for(const f of studyHubStorageAdapter.load(key.slice(NAMESPACED_HUB_PREFIX.length))?.files??[]){
          const j=owned.indexOf(f.id); if(j>=0) owned.splice(j,1);
        }
      }
      for (const key of LEGACY_ACCOUNT_STORAGE_KEYS) {
        if (key === STORAGE_KEY || key === STUDY_HUB_STORAGE_KEY) continue;
        window.localStorage.removeItem(key);
      }
      if (uidToClear) {
        localStorageAdapter.clear(uidToClear);
        studyHubStorageAdapter.clear(uidToClear);
      }
      setActiveStorageOwner("guest");
      window.sessionStorage.removeItem(ACTIVE_TIMER_SESSION_KEY);
    } catch {
      // Ignore storage errors
    }
  }
  // Study bodies use shared file IDs. Only remove bodies belonging exclusively to this UID.
  await Promise.all(owned.map(id=>deleteStudyBody(id)));
}

export function clearAllStorage() {
  localStorageAdapter.clear();
  studyHubStorageAdapter.clear();
  clearActiveTimerSession();
}

export function loadOrCreateInitialState(
  now: number = Date.now(),
  uid?: string | null
): GameState {
  return localStorageAdapter.load(uid) ?? createInitialGameState(now);
}

export function loadOrCreateStudyHubState(
  now: number = Date.now(),
  uid?: string | null
): StudyHubState {
  return studyHubStorageAdapter.load(uid) ?? createInitialStudyHubState(now);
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
  updatedAt: string | null;
  exists: boolean;
  error?: string;
}> {
  if (!supabase) {
    return {
      profile: null,
      gameState: null,
      studyHubState: null,
      updatedAt: null,
      exists: false,
      error: "Supabase is not configured.",
    };
  }

  const [saveRes, profileRes] = await Promise.all([
    supabase
      .from("user_saves")
      .select("game_state, study_hub_state, updated_at")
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
      updatedAt: null,
      exists: false,
      error: saveRes.error.message,
    };
  }

  if (profileRes.error) {
    return {
      profile: null,
      gameState: null,
      studyHubState: null,
      updatedAt: null,
      exists: false,
      error: profileRes.error.message,
    };
  }

  if (!saveRes.data) {
    return {
      profile: (profileRes.data as CloudProfileRow | null) ?? null,
      gameState: null,
      studyHubState: null,
      updatedAt: null,
      exists: false,
    };
  }

  const { game_state: game, study_hub_state: hub, updated_at: timestamp } = saveRes.data;
  const profile = (profileRes.data as CloudProfileRow | null) ?? null;
  if (!isValidGameState(game) || !isValidStudyHubState(hub) ||
      typeof timestamp !== "string" || !timestamp) {
    return {
      profile, gameState: null, studyHubState: null, updatedAt: null, exists: true,
      error: "Unsupported or incomplete cloud save.",
    };
  }
  return { profile, gameState: game, studyHubState: hub, updatedAt: timestamp, exists: true };
}

export async function saveCloudSnapshot(
  userId: string,
  authUsername: string,
  gameState: GameState,
  studyHubState: StudyHubState,
  expectedResetNonce?: number,
  expectedUpdatedAt?: string | null
): Promise<{
  ok: boolean;
  error?: string;
  conflict?: boolean;
  staleResetNonce?: boolean;
  remoteResetNonce?: number;
  updatedAt?: string | null;
  profile?: CloudProfileRow | null;
}> {
  if (!supabase) {
    return { ok: false, error: "Supabase is not configured." };
  }

  if (!isValidGameState(gameState) || !isValidStudyHubState(studyHubState)) {
    return { ok: false, error: "Incomplete snapshot." };
  }
  // Direct callers (inbox rewards) do not have the bridge's read timestamp.
  if (expectedUpdatedAt === undefined) {
    const existing = await fetchCloudSave(userId);
    if (existing.error) return { ok: false, error: existing.error };
    expectedUpdatedAt = existing.updatedAt;
  }

  // Anti-overwrite guard: never overwrite a server-initiated account reset
  if (typeof expectedResetNonce === "number") {
    const { data: remoteProfile, error: nonceError } = await supabase
      .from("profiles")
      .select("reset_nonce")
      .eq("id", userId)
      .maybeSingle();

    if (nonceError) return { ok: false, error: nonceError.message };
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

  let savedUpdatedAt: string | null = null;
  if (typeof expectedUpdatedAt === "string") {
    // Optimistic concurrency guard: only update if no other device wrote in the meantime
    const { data: updatedRows, error: saveError } = await supabase
      .from("user_saves")
      .update({
        game_state: gameState,
        study_hub_state: studyHubState,
      })
      .eq("user_id", userId)
      .eq("updated_at", expectedUpdatedAt)
      .select("updated_at");

    if (saveError) {
      return { ok: false, error: saveError.message };
    }
    if (!updatedRows || updatedRows.length === 0) {
      return {
        ok: false,
        conflict: true,
        error: "Cloud save updated on another device; retrying merge.",
      };
    }
    savedUpdatedAt =
      typeof updatedRows[0]?.updated_at === "string"
        ? updatedRows[0].updated_at
        : null;
  } else {
    const { data: inserted, error: saveError } = await supabase
      .from("user_saves")
      .insert({ user_id: userId, game_state: gameState, study_hub_state: studyHubState })
      .select("updated_at")
      .maybeSingle();

    if (saveError) {
      return { ok: false, conflict: saveError.code === "23505", error: saveError.message };
    }
    if (!inserted) return { ok: false, error: "Cloud insert not confirmed." };
    savedUpdatedAt = inserted.updated_at ?? null;
  }

  const desiredUsername =
    gameState.profile.username && gameState.profile.username !== "Wanderer"
      ? gameState.profile.username.trim().slice(0, 24)
      : authUsername;

  const nowMs = Date.now();
  const curSeason = getCurrentSeason(nowMs);
  const curMonthId = getUtcMonthPeriodId(nowMs);
  const curYearId = getUtcYearPeriodId(nowMs);

  const syncedSeasonLbExp =
    gameState.seasonPeriodId === curSeason.seasonId
      ? Math.max(0, Math.floor(gameState.seasonLeaderboardExp ?? gameState.season.totalExp))
      : gameState.season.totalExp;
  const syncedMonthlyExp =
    gameState.monthlyPeriodId === curMonthId
      ? Math.max(0, Math.floor(gameState.monthlyGeneralExp ?? 0))
      : 0;
  const syncedYearlyExp =
    gameState.yearlyPeriodId === curYearId
      ? Math.max(0, Math.floor(gameState.yearlyGeneralExp ?? 0))
      : 0;

  const baseProfile = {
    id: userId,
    username: desiredUsername || authUsername || `player_${userId.slice(0, 6)}`,
    general_level: gameState.general.level,
    general_exp: gameState.general.exp,
    boost_count: gameState.general.boost,
    season_level: gameState.season.level,
    season_exp: gameState.season.exp,
    season_id: curSeason.seasonId,
    season_leaderboard_exp: syncedSeasonLbExp,
    monthly_general_exp: syncedMonthlyExp,
    monthly_period_id: curMonthId,
    yearly_general_exp: syncedYearlyExp,
    yearly_period_id: curYearId,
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
    updatedAt: savedUpdatedAt,
    profile: (upsertedProfile as CloudProfileRow | null) ?? null,
  };
}

/**
 * Immediately persists a player's display name rename to `public.profiles`.
 * Updates `display_name` (when migration 20261233 is applied) and `username`
 * (falling back gracefully if `display_name` doesn't exist yet or collides with
 * another user's unique `username`), WITHOUT affecting auth login credentials.
 */
export async function updateProfileDisplayName(
  userId: string,
  displayName: string
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase || !userId) return { ok: false, error: "not_configured" };
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return { ok: false, error: "offline" };
  }
  const clean = displayName.trim().slice(0, 24);
  if (!clean) return { ok: false, error: "empty" };

  try {
    // 1. Try updating both display_name and username (preferred once 20261233 is applied)
    const first = await supabase
      .from("profiles")
      .update({ display_name: clean, username: clean })
      .eq("id", userId);
    if (!first.error) return { ok: true };

    // 2. If display_name exists but username collided (23505), update display_name only
    if (first.error.code === "23505") {
      const onlyDisplay = await supabase
        .from("profiles")
        .update({ display_name: clean })
        .eq("id", userId);
      if (!onlyDisplay.error) return { ok: true };
      return { ok: false, error: onlyDisplay.error.message };
    }

    // 3. If display_name column is not yet migrated, update username directly
    const msg = first.error.message.toLowerCase();
    if (msg.includes("display_name") || first.error.code === "42703" || first.error.code === "PGRST204") {
      const onlyUsername = await supabase
        .from("profiles")
        .update({ username: clean })
        .eq("id", userId);
      if (!onlyUsername.error) return { ok: true };
      return { ok: false, error: onlyUsername.error.message };
    }

    return { ok: false, error: first.error.message };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Update failed",
    };
  }
}

export interface RankedCloudProfileRow extends Omit<CloudProfileRow, "reset_nonce"> {
  /** Absent on older leaderboard RPCs. Never write a display fallback to a save. */
  avatar_id?: string | null;
  equipped_avatar?: string | null;
  rank: number;
  score: number;
}

export async function fetchLiveLeaderboard(
  boardType: LeaderboardType
): Promise<{
  response: LiveLeaderboardResponse<RankedCloudProfileRow> | null;
  error?: string;
}> {
  if (!supabase) {
    return { response: null, error: "Supabase is not configured." };
  }

  const { data, error } = await supabase.rpc("get_leaderboard", {
    p_board_type: boardType,
  });

  if (error) {
    return { response: null, error: error.message };
  }

  return {
    response: (data as LiveLeaderboardResponse<RankedCloudProfileRow>) ?? null,
  };
}

export async function rpcSettleMonthlyLeaderboard(
  monthId?: string
): Promise<{
  ok: boolean;
  alreadySettled?: boolean;
  monthId?: string;
  rewardedCount?: number;
  error?: string;
}> {
  if (!supabase) {
    return { ok: false, error: "Supabase is not configured." };
  }
  const { data, error } = await supabase.rpc("settle_monthly_leaderboard_rewards", {
    p_month_id: monthId ?? null,
  });
  if (error) {
    return { ok: false, error: error.message };
  }
  const payload = data as {
    ok?: boolean;
    already_settled?: boolean;
    month_id?: string;
    rewarded_count?: number;
  };
  return {
    ok: Boolean(payload?.ok),
    alreadySettled: Boolean(payload?.already_settled),
    monthId: payload?.month_id,
    rewardedCount: payload?.rewarded_count ?? 0,
  };
}

export async function rpcSettleWeeklyLeaderboard(
  seasonId?: string
): Promise<{
  ok: boolean;
  alreadySettled?: boolean;
  seasonId?: string;
  rewardedCount?: number;
  error?: string;
}> {
  if (!supabase) {
    return { ok: false, error: "Supabase is not configured." };
  }
  const { data, error } = await supabase.rpc("settle_weekly_leaderboard_rewards", {
    p_season_id: seasonId ?? null,
  });
  if (error) {
    return { ok: false, error: error.message };
  }
  const payload = data as {
    ok?: boolean;
    already_settled?: boolean;
    season_id?: string;
    rewarded_count?: number;
  };
  return {
    ok: Boolean(payload?.ok),
    alreadySettled: Boolean(payload?.already_settled),
    seasonId: payload?.season_id,
    rewardedCount: payload?.rewarded_count ?? 0,
  };
}

export async function fetchLeaderboardSettlements(): Promise<{
  monthly: LeaderboardSettlementRow[];
  weekly: LeaderboardSettlementRow[];
  error?: string;
}> {
  if (!supabase) {
    return { monthly: [], weekly: [], error: "Supabase is not configured." };
  }
  const [mRes, wRes] = await Promise.all([
    supabase
      .from("monthly_leaderboard_settlements")
      .select("month_id, rewarded_count, top3_summary, settled_at")
      .order("settled_at", { ascending: false })
      .limit(12),
    supabase
      .from("weekly_leaderboard_settlements")
      .select("season_id, rewarded_count, top3_summary, settled_at")
      .order("settled_at", { ascending: false })
      .limit(12),
  ]);
  if (mRes.error) return { monthly: [], weekly: [], error: mRes.error.message };
  if (wRes.error) return { monthly: [], weekly: [], error: wRes.error.message };
  return {
    monthly: ((mRes.data ?? []) as Array<{
      month_id: string;
      rewarded_count: number;
      top3_summary: LeaderboardSettlementRow["top3_summary"];
      settled_at: string;
    }>).map((r) => ({
      period_id: r.month_id,
      board_type: "monthly_general" as const,
      rewarded_count: r.rewarded_count,
      top3_summary: r.top3_summary ?? [],
      settled_at: r.settled_at,
    })),
    weekly: ((wRes.data ?? []) as Array<{
      season_id: string;
      rewarded_count: number;
      top3_summary: LeaderboardSettlementRow["top3_summary"];
      settled_at: string;
    }>).map((r) => ({
      period_id: r.season_id,
      board_type: "weekly_season" as const,
      rewarded_count: r.rewarded_count,
      top3_summary: r.top3_summary ?? [],
      settled_at: r.settled_at,
    })),
  };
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

// ============================================================================
// Rewards Inbox & Owner-Only Promo Code RPC Wrappers
// ============================================================================

export async function fetchUserInbox(userId: string): Promise<{
  messages: InboxMessage[];
  error?: string;
}> {
  if (!supabase) return { messages: [], error: "Supabase is not configured." };
  const { data, error } = await supabase
    .from("user_inbox")
    .select(
      "id, user_id, source_type, gift_key, title_en, title_ar, body_en, body_ar, reward_payload, claimed, claimed_at, created_at"
    )
    .eq("user_id", userId)
    .order("claimed", { ascending: true })
    .order("created_at", { ascending: false });
  if (error) return { messages: [], error: error.message };
  return { messages: (data as InboxMessage[]) ?? [] };
}

export async function rpcSyncFirstTrialInboxGift(
  hasFirstTrial: boolean,
  isExistingAccount: boolean
): Promise<{ ok: boolean; inserted: boolean; error?: string }> {
  if (!supabase) {
    return { ok: false, inserted: false, error: "Supabase is not configured." };
  }
  const { data, error } = await supabase.rpc("sync_first_trial_inbox_gift", {
    p_has_first_trial: hasFirstTrial,
    p_is_existing_account: isExistingAccount,
  });
  if (error) return { ok: false, inserted: false, error: error.message };
  const parsed = data as { ok?: boolean; inserted?: boolean } | null;
  return { ok: Boolean(parsed?.ok), inserted: Boolean(parsed?.inserted) };
}

export async function rpcRedeemPromoCode(code: string): Promise<{
  ok: boolean;
  message?: InboxMessage;
  errorCode?: PromoRedeemErrorCode;
  error?: string;
}> {
  if (!supabase) {
    return { ok: false, error: "Supabase is not configured." };
  }
  const { data, error } = await supabase.rpc("redeem_promo_code", {
    p_code: code,
  });
  if (error) return { ok: false, error: error.message };
  const parsed = data as {
    ok?: boolean;
    message?: InboxMessage;
    error_code?: PromoRedeemErrorCode;
  } | null;
  if (!parsed?.ok) {
    return { ok: false, errorCode: parsed?.error_code ?? "INVALID_CODE" };
  }
  return { ok: true, message: parsed.message };
}

export async function rpcClaimInboxMessage(messageId: string): Promise<{
  ok: boolean;
  message?: InboxMessage;
  rewardPayload?: InboxRewardPayload;
  grantedFirstTrial?: boolean;
  errorCode?: string;
  error?: string;
}> {
  if (!supabase) {
    return { ok: false, error: "Supabase is not configured." };
  }
  const { data, error } = await supabase.rpc("claim_inbox_message", {
    p_message_id: messageId,
  });
  if (error) return { ok: false, error: error.message };
  const parsed = data as {
    ok?: boolean;
    message?: InboxMessage;
    reward_payload?: InboxRewardPayload;
    granted_first_trial?: boolean;
    error_code?: string;
  } | null;
  if (!parsed?.ok) {
    return { ok: false, errorCode: parsed?.error_code };
  }
  return {
    ok: true,
    message: parsed.message,
    rewardPayload: parsed.reward_payload ?? {},
    grantedFirstTrial: Boolean(parsed.granted_first_trial),
  };
}

export async function rpcClaimAllInboxMessages(): Promise<{
  ok: boolean;
  claimedCount: number;
  messages: InboxMessage[];
  rewardPayload: InboxRewardPayload;
  grantedFirstTrial: boolean;
  error?: string;
}> {
  if (!supabase) {
    return {
      ok: false,
      claimedCount: 0,
      messages: [],
      rewardPayload: {},
      grantedFirstTrial: false,
      error: "Supabase is not configured.",
    };
  }
  const { data, error } = await supabase.rpc("claim_all_inbox_messages");
  if (error) {
    return {
      ok: false,
      claimedCount: 0,
      messages: [],
      rewardPayload: {},
      grantedFirstTrial: false,
      error: error.message,
    };
  }
  const parsed = data as {
    ok?: boolean;
    claimed_count?: number;
    messages?: InboxMessage[];
    reward_payload?: InboxRewardPayload;
    granted_first_trial?: boolean;
  } | null;
  return {
    ok: Boolean(parsed?.ok),
    claimedCount: parsed?.claimed_count ?? 0,
    messages: parsed?.messages ?? [],
    rewardPayload: parsed?.reward_payload ?? {},
    grantedFirstTrial: Boolean(parsed?.granted_first_trial),
  };
}

export async function rpcOwnerListPromoCodes(): Promise<{
  codes: PromoCodeRecord[];
  error?: string;
}> {
  if (!supabase) return { codes: [], error: "Supabase is not configured." };
  const { data, error } = await supabase.rpc("owner_list_promo_codes");
  if (error) return { codes: [], error: error.message };
  return { codes: (data as PromoCodeRecord[]) ?? [] };
}

export interface CreatePromoCodeInput {
  code: string;
  titleEn?: string;
  titleAr?: string;
  star1Crates: number;
  star2Crates: number;
  star3Crates: number;
  generalExpUnits: number;
  standardSubDays?: number;
  focusPoints?: number;
  avatarId?: string | null;
  startsAt?: string | null;
  expiresAt?: string | null;
  maxUses?: number | null;
}

export async function rpcOwnerCreatePromoCode(
  input: CreatePromoCodeInput
): Promise<{ record: PromoCodeRecord | null; error?: string }> {
  if (!supabase) return { record: null, error: "Supabase is not configured." };
  const rpcArgs: Record<string, unknown> = {
    p_code: input.code,
    p_title_en: input.titleEn ?? null,
    p_title_ar: input.titleAr ?? null,
    p_star1: input.star1Crates,
    p_star2: input.star2Crates,
    p_star3: input.star3Crates,
    p_general_exp_units: input.generalExpUnits,
    p_starts_at: input.startsAt ?? null,
    p_expires_at: input.expiresAt ?? null,
    p_max_uses: input.maxUses ?? null,
    p_standard_sub_days: input.standardSubDays ?? 0,
  };
  if ((input.focusPoints ?? 0) > 0) {
    rpcArgs.p_focus_points = Math.floor(input.focusPoints!);
  }
  if (input.avatarId && input.avatarId.trim()) {
    rpcArgs.p_avatar_id = input.avatarId.trim();
  }
  const { data, error } = await supabase.rpc("owner_create_promo_code", rpcArgs);
  if (error) return { record: null, error: error.message };
  return { record: (data as PromoCodeRecord) ?? null };
}

export async function rpcOwnerTogglePromoCode(
  codeId: string,
  isActive: boolean
): Promise<{ record: PromoCodeRecord | null; error?: string }> {
  if (!supabase) return { record: null, error: "Supabase is not configured." };
  const { data, error } = await supabase.rpc("owner_toggle_promo_code", {
    p_code_id: codeId,
    p_is_active: isActive,
  });
  if (error) return { record: null, error: error.message };
  return { record: (data as PromoCodeRecord) ?? null };
}

export async function rpcOwnerDeletePromoCode(
  codeId: string
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Supabase is not configured." };
  const { error } = await supabase.rpc("owner_delete_promo_code", {
    p_code_id: codeId,
  });
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

// ============================================================================
// Top-Up Store, Receipt Storage, Orders & Direct Gift RPC Wrappers
// ============================================================================

export async function fetchStoreSettings(): Promise<{
  settings: StoreSettings | null;
  error?: string;
}> {
  if (!supabase) return { settings: null, error: "Supabase is not configured." };
  const { data, error } = await supabase.rpc("get_store_settings");
  if (error) return { settings: null, error: error.message };
  return { settings: (data as StoreSettings) ?? null };
}

export async function uploadTopUpReceipt(
  userId: string,
  file: File
): Promise<{ path: string | null; error?: string }> {
  if (!supabase) return { path: null, error: "Supabase is not configured." };
  if (file.size > 5 * 1024 * 1024) {
    return { path: null, error: "Image must be 5 MB or smaller." };
  }
  const ext = (file.name.split(".").pop() || "png").toLowerCase().replace(/[^a-z0-9]/g, "");
  const safeExt = ["jpg", "jpeg", "png", "webp", "heic", "heif"].includes(ext) ? ext : "png";
  const path = `${userId}/${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${safeExt}`;

  const { error } = await supabase.storage
    .from("topup-receipts")
    .upload(path, file, {
      contentType: file.type || "image/png",
      upsert: false,
    });
  if (error) return { path: null, error: error.message };
  return { path };
}

export async function getSignedReceiptUrl(
  receiptPath: string
): Promise<string | null> {
  if (!supabase || !receiptPath) return null;
  const { data, error } = await supabase.storage
    .from("topup-receipts")
    .createSignedUrl(receiptPath, 300);
  if (error || !data?.signedUrl) return null;
  return data.signedUrl;
}

export async function rpcSubmitTopUpOrder(input: {
  packageId: TopUpPackageId;
  currency: StoreCurrency;
  instapayRef: string;
  receiptPath: string;
  generalExpNow: number;
  seasonTrackExpNow: number;
  seasonId: string;
}): Promise<{ order: TopUpOrderRecord | null; error?: string }> {
  if (!supabase) return { order: null, error: "Supabase is not configured." };
  const { data, error } = await supabase.rpc("submit_topup_order", {
    p_package_id: input.packageId,
    p_currency: input.currency,
    p_instapay_ref: input.instapayRef,
    p_receipt_path: input.receiptPath,
    p_general_exp_now: input.generalExpNow,
    p_season_track_exp_now: input.seasonTrackExpNow,
    p_season_id: input.seasonId,
  });
  if (error) return { order: null, error: error.message };
  return { order: (data as TopUpOrderRecord) ?? null };
}

export async function rpcGetMyTopUpOrders(): Promise<{
  orders: TopUpOrderRecord[];
  error?: string;
}> {
  if (!supabase) return { orders: [], error: "Supabase is not configured." };
  const { data, error } = await supabase.rpc("get_my_topup_orders");
  if (error) return { orders: [], error: error.message };
  return { orders: (data as TopUpOrderRecord[]) ?? [] };
}

export async function rpcOwnerUpdateStoreSettings(
  instapayLink: string,
  isStoreOpen: boolean,
  pricingConfig: StorePricingConfig
): Promise<{ settings: StoreSettings | null; error?: string }> {
  if (!supabase) return { settings: null, error: "Supabase is not configured." };
  const { data, error } = await supabase.rpc("owner_update_store_settings", {
    p_instapay_link: instapayLink,
    p_is_store_open: isStoreOpen,
    p_pricing_config: pricingConfig,
  });
  if (error) return { settings: null, error: error.message };
  return { settings: (data as StoreSettings) ?? null };
}

export async function rpcOwnerListTopUpOrders(): Promise<{
  orders: OwnerTopUpOrderRecord[];
  error?: string;
}> {
  if (!supabase) return { orders: [], error: "Supabase is not configured." };
  const { data, error } = await supabase.rpc("owner_list_topup_orders");
  if (error) return { orders: [], error: error.message };
  return { orders: (data as OwnerTopUpOrderRecord[]) ?? [] };
}

export async function rpcOwnerApproveTopUpOrder(orderId: string): Promise<{
  ok: boolean;
  rewardPayload?: InboxRewardPayload;
  error?: string;
}> {
  if (!supabase) return { ok: false, error: "Supabase is not configured." };
  const { data, error } = await supabase.rpc("owner_approve_topup_order", {
    p_order_id: orderId,
  });
  if (error) return { ok: false, error: error.message };
  const parsed = data as { ok?: boolean; reward_payload?: InboxRewardPayload } | null;
  return {
    ok: Boolean(parsed?.ok),
    rewardPayload: parsed?.reward_payload ?? {},
  };
}

export async function rpcOwnerRejectTopUpOrder(
  orderId: string,
  reason: string
): Promise<{ order: TopUpOrderRecord | null; error?: string }> {
  if (!supabase) return { order: null, error: "Supabase is not configured." };
  const { data, error } = await supabase.rpc("owner_reject_topup_order", {
    p_order_id: orderId,
    p_reason: reason,
  });
  if (error) return { order: null, error: error.message };
  return { order: (data as TopUpOrderRecord) ?? null };
}

export async function rpcOwnerSendDirectGift(input: {
  targetUserId: string;
  titleEn: string;
  titleAr: string;
  bodyEn: string;
  bodyAr: string;
  star1Crates: number;
  star2Crates: number;
  star3Crates: number;
  generalExpUnits: number;
  subTier?: Exclude<SubscriptionTier, "none"> | "none";
  subDays?: number;
  focusPoints?: number;
  avatarId?: string | null;
}): Promise<{ message: InboxMessage | null; error?: string }> {
  if (!supabase) return { message: null, error: "Supabase is not configured." };
  const rpcArgs: Record<string, unknown> = {
    p_target_user_id: input.targetUserId,
    p_title_en: input.titleEn,
    p_title_ar: input.titleAr,
    p_body_en: input.bodyEn,
    p_body_ar: input.bodyAr,
    p_star1: input.star1Crates,
    p_star2: input.star2Crates,
    p_star3: input.star3Crates,
    p_general_exp_units: input.generalExpUnits,
    p_sub_tier: input.subTier && input.subTier !== "none" ? input.subTier : null,
    p_sub_days: input.subDays ?? 0,
  };
  if ((input.focusPoints ?? 0) > 0) {
    rpcArgs.p_focus_points = Math.floor(input.focusPoints!);
  }
  if (input.avatarId && input.avatarId.trim()) {
    rpcArgs.p_avatar_id = input.avatarId.trim();
  }
  const { data, error } = await supabase.rpc("owner_send_direct_gift", rpcArgs);
  if (error) return { message: null, error: error.message };
  return { message: (data as InboxMessage) ?? null };
}

/**
 * Calls server-authoritative equip_avatar RPC to enforce the 3-day free avatar
 * cooldown vs. immediate Focus Points avatar switching on Supabase.
 * Gracefully degrades if offline or if the migration hasn't been executed yet.
 */
export async function fetchMyAvatarRights(uid: string): Promise<string[] | null> {
  if (!supabase) return null;
  try {
    const { data, error } = await supabase.rpc("my_avatar_access");
    if (error || data?.uid !== uid || !Array.isArray(data.items) ||
        !data.items.every((id: unknown) => typeof id === "string")) return null;
    return data.items;
  } catch {
    return null;
  }
}

export async function equipAvatarOnServer(avatarId: string): Promise<{
  ok: boolean;
  reason?: string;
  selectedId?: string;
  lockedFreeAvatarId?: string | null;
  freeAvatarCooldownUntil?: number | null;
  remainingMs?: number;
  unavailable?: boolean;
}> {
  if (!supabase) return { ok: false, unavailable: true };
  try {
    const { data, error } = await supabase.rpc("equip_avatar", {
      p_avatar_id: avatarId,
    });
    if (error) {
      // Missing function/migration or network error -> do not block optimistic local state
      return { ok: false, unavailable: true, reason: error.message };
    }
    const row = data as {
      ok?: boolean;
      reason?: string;
      selected_id?: string;
      locked_free_avatar_id?: string | null;
      free_avatar_cooldown_until?: string | null;
      remaining_ms?: number;
    } | null;
    if (!row) return { ok: false, unavailable: true };
    const untilMs = row.free_avatar_cooldown_until
      ? Date.parse(row.free_avatar_cooldown_until)
      : null;
    return {
      ok: Boolean(row.ok),
      reason: row.reason,
      selectedId: row.selected_id,
      lockedFreeAvatarId: row.locked_free_avatar_id ?? null,
      freeAvatarCooldownUntil:
        untilMs !== null && Number.isFinite(untilMs) ? untilMs : null,
      remainingMs: typeof row.remaining_ms === "number" ? row.remaining_ms : 0,
    };
  } catch {
    return { ok: false, unavailable: true };
  }
}
