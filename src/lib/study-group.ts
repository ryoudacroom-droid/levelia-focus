import { clampFocusMinutes, MAX_FOCUS_MINUTES, MIN_FOCUS_MINUTES } from "./rpg-engine";
import { supabase } from "./supabase";

export type StudyGroupStatus = "lobby" | "running" | "completed" | "cancelled";
export type StudyGroupMode = "focus" | "deep_focus";

export interface StudyGroupRow {
  id: string;
  code: string;
  host_id: string;
  status: StudyGroupStatus;
  mode: StudyGroupMode;
  duration_minutes: number;
  max_members: number;
  started_at: string | null;
  ends_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface StudyGroupMemberRow {
  id: string;
  group_id: string;
  user_id: string;
  username: string;
  avatar_id: string;
  joined_at: string;
}

export interface StudyGroupSnapshot {
  group: StudyGroupRow;
  members: StudyGroupMemberRow[];
}

export const STUDY_GROUP_MIN_MEMBERS = 2;
export const STUDY_GROUP_MAX_MEMBERS = 20;
export const STUDY_GROUP_DURATION_PRESETS = [15, 25, 50, 90] as const;
export const STUDY_GROUP_DURATIONS = STUDY_GROUP_DURATION_PRESETS;
export const STUDY_GROUP_MIN_MINUTES = MIN_FOCUS_MINUTES;
export const STUDY_GROUP_MAX_MINUTES = MAX_FOCUS_MINUTES;
export const STUDY_GROUP_INVITE_BASE_URL = "https://levelia-focus.pages.dev";
export const PENDING_JOIN_GROUP_KEY = "levelia_pending_join_group_v1";

export function buildStudyGroupInviteUrl(code: string): string {
  const clean = normalizeRoomCode(code);
  return `${STUDY_GROUP_INVITE_BASE_URL}/?joinGroup=${encodeURIComponent(clean)}`;
}

const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

// ── Pure Unit-Testable Domain Rules ──────────────────────────────────────────

export function normalizeRoomCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
}

export function generateRoomCode(length = 6): string {
  let code = "";
  for (let i = 0; i < length; i += 1) {
    const idx = Math.floor(Math.random() * ROOM_CODE_ALPHABET.length);
    code += ROOM_CODE_ALPHABET[idx];
  }
  return code;
}

export function isStudyGroupReadyRoom(status: StudyGroupStatus): boolean {
  return status === "lobby" || status === "completed";
}

export function getStudyGroupRoundKey(
  groupId: string,
  startedAt: string | null
): string | null {
  if (!groupId || !startedAt) return null;
  return `sg_${groupId}_${startedAt}`;
}

export function evaluateStudyGroupCompletion(params: {
  group: Pick<
    StudyGroupRow,
    "id" | "status" | "duration_minutes" | "started_at" | "ends_at"
  >;
  memberJoinedAt: string | null;
  nowMs?: number;
  alreadyClaimed: boolean;
}): {
  shouldCredit: boolean;
  roundKey: string | null;
  shouldHostMarkCompleted: boolean;
  startedAtMs: number;
  endsAtMs: number;
} {
  const { group, memberJoinedAt, alreadyClaimed } = params;
  const nowMs = params.nowMs ?? Date.now();
  const empty = {
    shouldCredit: false,
    roundKey: null,
    shouldHostMarkCompleted: false,
    startedAtMs: 0,
    endsAtMs: 0,
  };

  if (group.status !== "running" && group.status !== "completed") {
    return empty;
  }
  if (!group.started_at || !Number.isFinite(group.duration_minutes)) {
    return empty;
  }
  const startedAtMs = Date.parse(group.started_at);
  if (!Number.isFinite(startedAtMs) || group.duration_minutes < STUDY_GROUP_MIN_MINUTES) {
    return empty;
  }
  const parsedEndsAt = group.ends_at ? Date.parse(group.ends_at) : NaN;
  const endsAtMs = Number.isFinite(parsedEndsAt)
    ? parsedEndsAt
    : startedAtMs + group.duration_minutes * 60_000;

  const roundKey = getStudyGroupRoundKey(group.id, group.started_at);
  if (!roundKey) return empty;

  const joinedMs = memberJoinedAt ? Date.parse(memberJoinedAt) : NaN;
  const memberEligible = !Number.isFinite(joinedMs) || joinedMs <= endsAtMs;

  if (group.status === "running") {
    if (nowMs < endsAtMs) {
      return {
        shouldCredit: false,
        roundKey,
        shouldHostMarkCompleted: false,
        startedAtMs,
        endsAtMs,
      };
    }
    return {
      shouldCredit: !alreadyClaimed && memberEligible,
      roundKey,
      shouldHostMarkCompleted: true,
      startedAtMs,
      endsAtMs,
    };
  }

  // group.status === "completed"
  return {
    shouldCredit: !alreadyClaimed && memberEligible,
    roundKey,
    shouldHostMarkCompleted: false,
    startedAtMs,
    endsAtMs,
  };
}

export function canJoinStudyGroup(params: {
  status: StudyGroupStatus;
  memberCount: number;
  maxMembers: number;
  alreadyMember?: boolean;
}): { ok: true } | { ok: false; reason: "NOT_LOBBY" | "ROOM_FULL" } {
  if (params.alreadyMember) return { ok: true };
  if (!isStudyGroupReadyRoom(params.status)) return { ok: false, reason: "NOT_LOBBY" };
  const cap = Math.max(
    STUDY_GROUP_MIN_MEMBERS,
    Math.min(STUDY_GROUP_MAX_MEMBERS, params.maxMembers || STUDY_GROUP_MAX_MEMBERS)
  );
  if (params.memberCount >= cap) return { ok: false, reason: "ROOM_FULL" };
  return { ok: true };
}

export function canStartStudyGroup(params: {
  hostId: string;
  currentUserId: string;
  status: StudyGroupStatus;
  memberCount: number;
}):
  | { ok: true }
  | { ok: false; reason: "NOT_HOST" | "NOT_LOBBY" | "NEED_MORE_MEMBERS" } {
  if (params.hostId !== params.currentUserId) {
    return { ok: false, reason: "NOT_HOST" };
  }
  if (!isStudyGroupReadyRoom(params.status)) {
    return { ok: false, reason: "NOT_LOBBY" };
  }
  if (params.memberCount < STUDY_GROUP_MIN_MEMBERS) {
    return { ok: false, reason: "NEED_MORE_MEMBERS" };
  }
  return { ok: true };
}

export function canSwapAvatarInGroup(status: StudyGroupStatus): boolean {
  return isStudyGroupReadyRoom(status);
}

export function computeGroupRemainingMs(
  endsAtIso: string | null,
  nowMs: number = Date.now()
): number {
  if (!endsAtIso) return 0;
  const endMs = Date.parse(endsAtIso);
  if (!Number.isFinite(endMs)) return 0;
  return Math.max(0, endMs - nowMs);
}

// ── Supabase CRUD Helpers ────────────────────────────────────────────────────

export async function fetchStudyGroupSnapshot(
  groupId: string
): Promise<{ snapshot: StudyGroupSnapshot | null; error?: string }> {
  if (!supabase) return { snapshot: null, error: "Supabase not configured" };
  try {
    const [gRes, mRes] = await Promise.all([
      supabase.from("study_groups").select("*").eq("id", groupId).maybeSingle(),
      supabase
        .from("study_group_members")
        .select("*")
        .eq("group_id", groupId)
        .order("joined_at", { ascending: true }),
    ]);
    if (gRes.error) return { snapshot: null, error: gRes.error.message };
    if (!gRes.data) return { snapshot: null };
    if (mRes.error) return { snapshot: null, error: mRes.error.message };
    return {
      snapshot: {
        group: gRes.data as StudyGroupRow,
        members: (mRes.data ?? []) as StudyGroupMemberRow[],
      },
    };
  } catch (err) {
    return {
      snapshot: null,
      error: err instanceof Error ? err.message : "Failed to load group",
    };
  }
}

export async function fetchMyActiveStudyGroup(
  userId: string
): Promise<{ snapshot: StudyGroupSnapshot | null; error?: string }> {
  if (!supabase || !userId) return { snapshot: null };
  try {
    const memRes = await supabase
      .from("study_group_members")
      .select("group_id")
      .eq("user_id", userId)
      .order("joined_at", { ascending: false })
      .limit(5);
    if (memRes.error) return { snapshot: null, error: memRes.error.message };
    const groupIds = (memRes.data ?? []).map((r) => String(r.group_id));
    if (groupIds.length === 0) return { snapshot: null };

    const gRes = await supabase
      .from("study_groups")
      .select("*")
      .in("id", groupIds)
      .in("status", ["lobby", "running", "completed"])
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (gRes.error) return { snapshot: null, error: gRes.error.message };
    if (!gRes.data) return { snapshot: null };
    return fetchStudyGroupSnapshot(String(gRes.data.id));
  } catch (err) {
    return {
      snapshot: null,
      error: err instanceof Error ? err.message : "Failed to load active group",
    };
  }
}

export async function createStudyGroup(params: {
  hostId: string;
  username: string;
  avatarId: string;
  durationMinutes?: number;
  mode?: StudyGroupMode;
}): Promise<{ snapshot: StudyGroupSnapshot | null; error?: string }> {
  if (!supabase) return { snapshot: null, error: "Supabase not configured" };
  const duration = clampFocusMinutes(params.durationMinutes ?? 25);
  const mode: StudyGroupMode = params.mode === "deep_focus" ? "deep_focus" : "focus";

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const code = generateRoomCode(6);
    const ins = await supabase
      .from("study_groups")
      .insert({
        code,
        host_id: params.hostId,
        status: "lobby",
        mode,
        duration_minutes: duration,
        max_members: STUDY_GROUP_MAX_MEMBERS,
      })
      .select("*")
      .single();

    if (ins.error) {
      if (ins.error.code === "23505" && attempt < 3) continue;
      return { snapshot: null, error: ins.error.message };
    }

    const group = ins.data as StudyGroupRow;
    const memIns = await supabase
      .from("study_group_members")
      .insert({
        group_id: group.id,
        user_id: params.hostId,
        username: params.username.trim() || "Wanderer",
        avatar_id: params.avatarId,
      })
      .select("*")
      .single();

    if (memIns.error) {
      await supabase.from("study_groups").delete().eq("id", group.id);
      return { snapshot: null, error: memIns.error.message };
    }

    return {
      snapshot: {
        group,
        members: [memIns.data as StudyGroupMemberRow],
      },
    };
  }

  return { snapshot: null, error: "Could not allocate a unique room code." };
}

export async function joinStudyGroupByCode(params: {
  code: string;
  userId: string;
  username: string;
  avatarId: string;
}): Promise<{ snapshot: StudyGroupSnapshot | null; error?: string }> {
  if (!supabase) return { snapshot: null, error: "Supabase not configured" };
  const cleanCode = normalizeRoomCode(params.code);
  if (cleanCode.length !== 6) {
    return { snapshot: null, error: "INVALID_CODE" };
  }

  const gRes = await supabase
    .from("study_groups")
    .select("*")
    .eq("code", cleanCode)
    .maybeSingle();
  if (gRes.error) return { snapshot: null, error: gRes.error.message };
  if (!gRes.data) return { snapshot: null, error: "ROOM_NOT_FOUND" };

  const group = gRes.data as StudyGroupRow;
  const membersRes = await supabase
    .from("study_group_members")
    .select("*")
    .eq("group_id", group.id)
    .order("joined_at", { ascending: true });
  if (membersRes.error) return { snapshot: null, error: membersRes.error.message };
  const existingMembers = (membersRes.data ?? []) as StudyGroupMemberRow[];
  const alreadyMember = existingMembers.some((m) => m.user_id === params.userId);

  const check = canJoinStudyGroup({
    status: group.status,
    memberCount: existingMembers.length,
    maxMembers: group.max_members,
    alreadyMember,
  });
  if (!check.ok) {
    return { snapshot: null, error: check.reason };
  }

  if (!alreadyMember) {
    const ins = await supabase
      .from("study_group_members")
      .insert({
        group_id: group.id,
        user_id: params.userId,
        username: params.username.trim() || "Wanderer",
        avatar_id: params.avatarId,
      });
    if (ins.error) {
      if (ins.error.code === "42501") {
        return { snapshot: null, error: "ROOM_FULL" };
      }
      return { snapshot: null, error: ins.error.message };
    }
  }

  return fetchStudyGroupSnapshot(group.id);
}

export async function updateStudyGroupAvatar(params: {
  groupId: string;
  userId: string;
  avatarId: string;
}): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Supabase not configured" };
  const { error } = await supabase
    .from("study_group_members")
    .update({ avatar_id: params.avatarId })
    .eq("group_id", params.groupId)
    .eq("user_id", params.userId);
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function updateStudyGroupSettings(params: {
  groupId: string;
  durationMinutes: number;
  mode: StudyGroupMode;
}): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Supabase not configured" };
  const duration = clampFocusMinutes(params.durationMinutes);
  const { error } = await supabase
    .from("study_groups")
    .update({ duration_minutes: duration, mode: params.mode })
    .eq("id", params.groupId);
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function startStudyGroupSession(params: {
  groupId: string;
  durationMinutes: number;
  mode: StudyGroupMode;
}): Promise<{ group: StudyGroupRow | null; error?: string }> {
  if (!supabase) return { group: null, error: "Supabase not configured" };
  const duration = clampFocusMinutes(params.durationMinutes);
  const startedAt = new Date();
  const endsAt = new Date(startedAt.getTime() + duration * 60_000);
  const { data, error } = await supabase
    .from("study_groups")
    .update({
      status: "running",
      duration_minutes: duration,
      mode: params.mode,
      started_at: startedAt.toISOString(),
      ends_at: endsAt.toISOString(),
    })
    .eq("id", params.groupId)
    .select("*")
    .single();
  if (error) return { group: null, error: error.message };
  return { group: data as StudyGroupRow };
}

export async function cancelStudyGroupSession(
  groupId: string
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Supabase not configured" };
  const { error } = await supabase
    .from("study_groups")
    .update({ status: "cancelled" })
    .eq("id", groupId);
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function completeStudyGroupSession(
  groupId: string
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Supabase not configured" };
  const { error } = await supabase
    .from("study_groups")
    .update({ status: "completed" })
    .eq("id", groupId);
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function resetStudyGroupToLobby(
  groupId: string
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Supabase not configured" };
  const { error } = await supabase
    .from("study_groups")
    .update({ status: "lobby", started_at: null, ends_at: null })
    .eq("id", groupId);
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function leaveStudyGroup(params: {
  groupId: string;
  userId: string;
  isHost: boolean;
}): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Supabase not configured" };
  if (params.isHost) {
    const { error } = await supabase
      .from("study_groups")
      .delete()
      .eq("id", params.groupId);
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  }
  const { error } = await supabase
    .from("study_group_members")
    .delete()
    .eq("group_id", params.groupId)
    .eq("user_id", params.userId);
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}
