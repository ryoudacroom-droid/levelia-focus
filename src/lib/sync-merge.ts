import {
  LEGACY_AVATAR_ID_MAP,
  normalizeAvatarId,
  normalizeEquippedAuraTier,
} from "./avatars";
import {
  awardGeneralExp,
  createEmptyDailyLog,
  formatDateKey,
  getEffectiveNow,
} from "./rpg-engine";
import type {
  Crate,
  DailyLog,
  DailyTask,
  FocusSessionLog,
  GameState,
  InventoryEntry,
  StreakState,
  SubscriptionState,
} from "@/types/game";
import type {
  StudyFileRecord,
  StudyFolder,
  StudyHubState,
} from "@/types/study";

export const TOMBSTONE_TTL_MS = 120 * 24 * 60 * 60 * 1000;
export const STUDY_HUB_TOMBSTONE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const SESSION_OVERLAP_TOLERANCE_MS = 60_000;

export function getSessionBounds(session: FocusSessionLog): {
  startedAt: number;
  endedAt: number;
} {
  const endedAt =
    typeof session.endedAt === "number" && Number.isFinite(session.endedAt)
      ? session.endedAt
      : session.completedAt;
  const startedAt =
    typeof session.startedAt === "number" && Number.isFinite(session.startedAt)
      ? session.startedAt
      : endedAt - session.minutes * 60_000;
  return { startedAt, endedAt };
}

export function sessionsOverlap(
  a: FocusSessionLog,
  b: FocusSessionLog
): boolean {
  const ba = getSessionBounds(a);
  const bb = getSessionBounds(b);
  return (
    Math.min(ba.endedAt, bb.endedAt) - Math.max(ba.startedAt, bb.startedAt) >
    SESSION_OVERLAP_TOLERANCE_MS
  );
}

/**
 * Deterministically deduplicates overlapping focus sessions (anti-farming for
 * simultaneous timers on laptop + mobile). Input-order independent:
 *  1. Longer `minutes`, then longer interval duration (`endedAt - startedAt`)
 *  2. Earlier `startedAt`
 *  3. Lexicographically smaller `id`
 */
export function deduplicateOverlappingSessions(
  sessions: FocusSessionLog[]
): {
  kept: FocusSessionLog[];
  droppedByWinner: Map<string, FocusSessionLog[]>;
} {
  const sorted = [...sessions].sort((a, b) => {
    if ((b.minutes ?? 0) !== (a.minutes ?? 0)) {
      return (b.minutes ?? 0) - (a.minutes ?? 0);
    }
    const ba = getSessionBounds(a);
    const bb = getSessionBounds(b);
    const durDiff = bb.endedAt - bb.startedAt - (ba.endedAt - ba.startedAt);
    if (durDiff !== 0) return durDiff;
    if (ba.startedAt !== bb.startedAt) return ba.startedAt - bb.startedAt;
    return a.id.localeCompare(b.id);
  });

  const kept: FocusSessionLog[] = [];
  const droppedByWinner = new Map<string, FocusSessionLog[]>();

  for (const candidate of sorted) {
    const winner = kept.find((existing) => sessionsOverlap(candidate, existing));
    if (winner) {
      const list = droppedByWinner.get(winner.id) ?? [];
      list.push(candidate);
      droppedByWinner.set(winner.id, list);
    } else {
      kept.push(candidate);
    }
  }

  kept.sort((a, b) => a.completedAt - b.completedAt || a.id.localeCompare(b.id));
  return { kept, droppedByWinner };
}

/**
 * Deterministic JSON serialization with recursively sorted object keys.
 * Required for comparing local state with Postgres jsonb snapshots, which
 * do not preserve object key order.
 */
export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => (item === undefined ? "null" : stableStringify(item))).join(",")}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort();
  const parts: string[] = [];
  for (const key of keys) {
    parts.push(`${JSON.stringify(key)}:${stableStringify(obj[key])}`);
  }
  return `{${parts.join(",")}}`;
}

function pruneTombstones(
  map: Record<string, number> | undefined,
  now: number,
  ttlMs: number = TOMBSTONE_TTL_MS
): Record<string, number> | undefined {
  if (!map) return undefined;
  const cutoff = now - ttlMs;
  const out: Record<string, number> = {};
  let hasAny = false;
  for (const [id, ts] of Object.entries(map)) {
    if (typeof ts === "number" && Number.isFinite(ts) && ts >= cutoff) {
      out[id] = ts;
      hasAny = true;
    }
  }
  return hasAny ? out : undefined;
}

function mergeTombstones(
  a: Record<string, number> | undefined,
  b: Record<string, number> | undefined,
  now: number,
  ttlMs: number = TOMBSTONE_TTL_MS
): Record<string, number> | undefined {
  if (!a && !b) return undefined;
  const combined: Record<string, number> = {};
  if (a) {
    for (const [id, ts] of Object.entries(a)) {
      if (typeof ts === "number" && Number.isFinite(ts)) {
        combined[id] = Math.max(combined[id] ?? 0, ts);
      }
    }
  }
  if (b) {
    for (const [id, ts] of Object.entries(b)) {
      if (typeof ts === "number" && Number.isFinite(ts)) {
        combined[id] = Math.max(combined[id] ?? 0, ts);
      }
    }
  }
  return pruneTombstones(combined, now, ttlMs);
}

function stripTaskUpdatedAt(task: DailyTask): Omit<DailyTask, "updatedAt"> {
  const copy = { ...task };
  delete copy.updatedAt;
  return copy;
}

function stripFolderUpdatedAt(
  folder: StudyFolder
): Omit<StudyFolder, "updatedAt"> {
  const copy = { ...folder };
  delete copy.updatedAt;
  return copy;
}

function stripFileUpdatedAt(
  file: StudyFileRecord
): Omit<StudyFileRecord, "updatedAt"> {
  const copy = { ...file };
  delete copy.updatedAt;
  return copy;
}

/**
 * Stamps item-level `updatedAt`, tombstones for deleted tasks/consumed crates,
 * and `lastModifiedAt` when local game state changes.
 */
export function stampGameChange(
  prev: GameState,
  next: GameState,
  now: number
): GameState {
  if (next === prev) return prev;

  const prevTaskMap = new Map<string, DailyTask>();
  for (const list of Object.values(prev.tasksByDate)) {
    for (const task of list) {
      prevTaskMap.set(task.id, task);
    }
  }

  const nextTaskIds = new Set<string>();
  const stampedTasksByDate: Record<string, DailyTask[]> = {};
  for (const [dateKey, list] of Object.entries(next.tasksByDate)) {
    stampedTasksByDate[dateKey] = list.map((task) => {
      nextTaskIds.add(task.id);
      const prevTask = prevTaskMap.get(task.id);
      if (!prevTask) {
        return { ...task, updatedAt: now };
      }
      const changed =
        stableStringify(stripTaskUpdatedAt(prevTask)) !==
        stableStringify(stripTaskUpdatedAt(task));
      return changed ? { ...task, updatedAt: now } : task;
    });
  }

  let deletedTaskIds: Record<string, number> | undefined =
    next.deletedTaskIds || prev.deletedTaskIds
      ? { ...(prev.deletedTaskIds ?? {}), ...(next.deletedTaskIds ?? {}) }
      : undefined;

  for (const id of prevTaskMap.keys()) {
    if (!nextTaskIds.has(id)) {
      deletedTaskIds = deletedTaskIds ?? {};
      deletedTaskIds[id] = now;
    }
  }

  const nextCrateIds = new Set(next.unopenedCrates.map((c) => c.id));
  let consumedCrateIds: Record<string, number> | undefined =
    next.consumedCrateIds || prev.consumedCrateIds
      ? { ...(prev.consumedCrateIds ?? {}), ...(next.consumedCrateIds ?? {}) }
      : undefined;

  for (const crate of prev.unopenedCrates) {
    if (!nextCrateIds.has(crate.id)) {
      consumedCrateIds = consumedCrateIds ?? {};
      consumedCrateIds[crate.id] = now;
    }
  }

  return {
    ...next,
    tasksByDate: stampedTasksByDate,
    lastModifiedAt: now,
    ...(deletedTaskIds ? { deletedTaskIds } : {}),
    ...(consumedCrateIds ? { consumedCrateIds } : {}),
  };
}

/**
 * Appends a completed Pomodoro focus session (deduplicated by unique `id`).
 */
export function appendFocusSession(
  state: GameState,
  session: FocusSessionLog
): GameState {
  const existing = state.focusSessions ?? [];
  if (existing.some((s) => s.id === session.id)) {
    return state;
  }
  return {
    ...state,
    focusSessions: [...existing, session],
  };
}

/**
 * Stamps item-level `updatedAt`, tombstones for deleted folders/files, and
 * `lastModifiedAt` when local Study Hub state changes.
 */
export function stampHubChange(
  prev: StudyHubState,
  next: StudyHubState,
  now: number
): StudyHubState {
  if (next === prev) return prev;

  const prevFolderMap = new Map<string, StudyFolder>();
  for (const folder of prev.folders) {
    prevFolderMap.set(folder.id, folder);
  }
  const nextFolderIds = new Set<string>();
  const stampedFolders = next.folders.map((folder) => {
    nextFolderIds.add(folder.id);
    const prevFolder = prevFolderMap.get(folder.id);
    if (!prevFolder) {
      return { ...folder, updatedAt: now };
    }
    const changed =
      stableStringify(stripFolderUpdatedAt(prevFolder)) !==
      stableStringify(stripFolderUpdatedAt(folder));
    return changed ? { ...folder, updatedAt: now } : folder;
  });

  let deletedFolderIds: Record<string, number> | undefined =
    next.deletedFolderIds || prev.deletedFolderIds
      ? { ...(prev.deletedFolderIds ?? {}), ...(next.deletedFolderIds ?? {}) }
      : undefined;
  for (const id of prevFolderMap.keys()) {
    if (!nextFolderIds.has(id)) {
      deletedFolderIds = deletedFolderIds ?? {};
      deletedFolderIds[id] = now;
    }
  }

  const prevFileMap = new Map<string, StudyFileRecord>();
  for (const file of prev.files) {
    prevFileMap.set(file.id, file);
  }
  const nextFileIds = new Set<string>();
  const stampedFiles = next.files.map((file) => {
    nextFileIds.add(file.id);
    const prevFile = prevFileMap.get(file.id);
    if (!prevFile) {
      return { ...file, updatedAt: now };
    }
    const changed =
      stableStringify(stripFileUpdatedAt(prevFile)) !==
      stableStringify(stripFileUpdatedAt(file));
    return changed ? { ...file, updatedAt: now } : file;
  });

  let deletedFileIds: Record<string, number> | undefined =
    next.deletedFileIds || prev.deletedFileIds
      ? { ...(prev.deletedFileIds ?? {}), ...(next.deletedFileIds ?? {}) }
      : undefined;
  for (const id of prevFileMap.keys()) {
    if (!nextFileIds.has(id)) {
      deletedFileIds = deletedFileIds ?? {};
      deletedFileIds[id] = now;
    }
  }

  return {
    ...next,
    folders: stampedFolders,
    files: stampedFiles,
    lastModifiedAt: now,
    ...(deletedFolderIds ? { deletedFolderIds } : {}),
    ...(deletedFileIds ? { deletedFileIds } : {}),
  };
}

function progressKey(s: GameState): number[] {
  return [
    s.general.allTimeExp ?? 0,
    s.seasonTrackExp ?? 0,
    s.season.totalExp ?? 0,
    s.focusSessions?.length ?? 0,
    s.lastModifiedAt ?? 0,
  ];
}

function isStrictlyGreaterTuple(a: number[], b: number[]): boolean {
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i += 1) {
    const av = a[i] ?? 0;
    const bv = b[i] ?? 0;
    if (av !== bv) return av > bv;
  }
  return false;
}

function mergeStreak(a: StreakState, b: StreakState): StreakState {
  const aDate = a.lastCompletedDate ?? "";
  const bDate = b.lastCompletedDate ?? "";
  let chosen: StreakState;
  if (aDate !== bDate) {
    chosen = aDate > bDate ? a : b;
  } else {
    chosen = a.current >= b.current ? a : b;
  }
  return {
    current: chosen.current,
    best: Math.max(a.best ?? 0, b.best ?? 0, chosen.current),
    lastCompletedDate: chosen.lastCompletedDate,
  };
}

function mergePausedPasses(
  a: SubscriptionState["pausedPasses"],
  b: SubscriptionState["pausedPasses"]
): SubscriptionState["pausedPasses"] {
  const combined = [
    ...(Array.isArray(a) ? a : []),
    ...(Array.isArray(b) ? b : []),
  ];
  if (combined.length === 0) return undefined;

  const tierRank: Record<SubscriptionState["tier"], number> = {
    none: 0,
    standard: 1,
    premium: 2,
    legendary: 3,
  };
  const deduped = new Map<string, NonNullable<SubscriptionState["pausedPasses"]>[number]>();
  for (const p of combined) {
    if (
      !p ||
      (p.tier !== "standard" && p.tier !== "premium" && p.tier !== "legendary") ||
      !(p.remainingMs > 0)
    ) continue;
    const key = `${p.tier}|${p.source ?? "gift"}|${p.pausedAt ?? ""}`;
    const existing = deduped.get(key);
    if (!existing || p.remainingMs < existing.remainingMs) {
      deduped.set(key, { ...p });
    }
  }
  const result = Array.from(deduped.values()).sort((x, y) => {
    const rDiff = tierRank[y.tier] - tierRank[x.tier];
    if (rDiff !== 0) return rDiff;
    return (x.pausedAt ?? "").localeCompare(y.pausedAt ?? "");
  });
  return result.length > 0 ? result : undefined;
}

function mergeSubscription(
  a: SubscriptionState | undefined,
  b: SubscriptionState | undefined
): SubscriptionState | undefined {
  if (!a && !b) return undefined;
  if (!a) return b;
  if (!b) return a;
  const pausedPasses = mergePausedPasses(a.pausedPasses, b.pausedPasses);
  const aExp = a.expiresAt ?? "";
  const bExp = b.expiresAt ?? "";
  const tierRank: Record<SubscriptionState["tier"], number> = {
    none: 0,
    standard: 1,
    premium: 2,
    legendary: 3,
  };

  let base: SubscriptionState;
  if (aExp !== bExp) {
    base = aExp > bExp ? a : b;
  } else if (tierRank[a.tier] !== tierRank[b.tier]) {
    base = tierRank[a.tier] > tierRank[b.tier] ? a : b;
  } else {
    const winner = (b.paidEgp ?? 0) >= (a.paidEgp ?? 0) ? b : a;
    const other = winner === b ? a : b;
    base = {
      ...other,
      ...winner,
      ...(winner.startedAt || other.startedAt
        ? { startedAt: winner.startedAt ?? other.startedAt }
        : {}),
      ...(winner.durationDays || other.durationDays
        ? {
            durationDays: Math.max(
              winner.durationDays ?? 0,
              other.durationDays ?? 0
            ),
          }
        : {}),
    };
  }

  if (pausedPasses) {
    return { ...base, pausedPasses };
  }
  const clean = { ...base };
  delete clean.pausedPasses;
  return clean;
}

function maxOptionalNumber(
  a: number | undefined,
  b: number | undefined
): number | undefined {
  if (a === undefined && b === undefined) return undefined;
  return Math.max(a ?? 0, b ?? 0);
}

function mergeDailyLog(
  date: string,
  primaryLog: DailyLog | undefined,
  secondaryLog: DailyLog | undefined,
  primarySessionMinutes: number,
  primarySessionCount: number,
  secondarySessionMinutes: number,
  secondarySessionCount: number,
  dedupedSessionMinutes: number,
  dedupedSessionCount: number
): DailyLog {
  const base = createEmptyDailyLog(date);
  const logA = primaryLog ?? base;
  const logB = secondaryLog ?? base;
  const todoRawStars = maxOptionalNumber(logA.todoRawStars, logB.todoRawStars);
  const seasonTrackExpEarned = maxOptionalNumber(
    logA.seasonTrackExpEarned,
    logB.seasonTrackExpEarned
  );
  const legacyMinutes = Math.max(
    0,
    (logA.focusedMinutes ?? 0) - primarySessionMinutes,
    (logB.focusedMinutes ?? 0) - secondarySessionMinutes
  );
  const legacySessions = Math.max(
    0,
    (logA.pomodoroSessions ?? 0) - primarySessionCount,
    (logB.pomodoroSessions ?? 0) - secondarySessionCount
  );
  return {
    date,
    generalExpEarned: Math.max(
      logA.generalExpEarned ?? 0,
      logB.generalExpEarned ?? 0
    ),
    seasonExpEarned: Math.max(
      logA.seasonExpEarned ?? 0,
      logB.seasonExpEarned ?? 0
    ),
    focusedMinutes: legacyMinutes + dedupedSessionMinutes,
    pomodoroSessions: legacySessions + dedupedSessionCount,
    pomodoroStreakDone: Boolean(
      logA.pomodoroStreakDone || logB.pomodoroStreakDone
    ),
    tasksStreakDone: Boolean(logA.tasksStreakDone || logB.tasksStreakDone),
    studyStars: Math.max(logA.studyStars ?? 0, logB.studyStars ?? 0),
    studyStreakDone: Boolean(logA.studyStreakDone || logB.studyStreakDone),
    ...(todoRawStars !== undefined ? { todoRawStars } : {}),
    ...(seasonTrackExpEarned !== undefined ? { seasonTrackExpEarned } : {}),
  };
}

/**
 * Monotonic, deterministic, idempotent merge of two GameState snapshots.
 * Never loses completed focus sessions, EXP, streaks, crates, or newer task edits.
 */
export function mergeGameStates(
  local: GameState,
  remote: GameState,
  now: number
): GameState {
  const localNonce = local.rollbackNonce ?? 0;
  const remoteNonce = remote.rollbackNonce ?? 0;
  const hasRollbackWinner = localNonce !== remoteNonce;

  let localWinsPrimary: boolean;
  if (hasRollbackWinner) {
    localWinsPrimary = localNonce > remoteNonce;
  } else {
    const localKey = progressKey(local);
    const remoteKey = progressKey(remote);
    if (isStrictlyGreaterTuple(localKey, remoteKey)) {
      localWinsPrimary = true;
    } else if (isStrictlyGreaterTuple(remoteKey, localKey)) {
      localWinsPrimary = false;
    } else {
      localWinsPrimary =
        stableStringify(local.focusSessions ?? []) >
        stableStringify(remote.focusSessions ?? []);
    }
  }
  const primary = localWinsPrimary ? local : remote;
  const secondary = localWinsPrimary ? remote : local;

  const localMod = local.lastModifiedAt ?? 0;
  const remoteMod = remote.lastModifiedAt ?? 0;
  const newer = localMod > remoteMod ? local : remote;

  // Profile: keep newer non-Wanderer username, earliest createdAt
  const username =
    newer.profile.username && newer.profile.username !== "Wanderer"
      ? newer.profile.username
      : primary.profile.username;
  const createdAt = Math.min(
    local.profile.createdAt ?? now,
    remote.profile.createdAt ?? now
  );

  // Tombstones (pruned)
  const deletedTaskIds = mergeTombstones(
    local.deletedTaskIds,
    remote.deletedTaskIds,
    now
  );
  const consumedCrateIds = mergeTombstones(
    local.consumedCrateIds,
    remote.consumedCrateIds,
    now
  );

  // Focus sessions: union by unique id, pruned, then deduplicate overlapping intervals
  const hasAnySessions =
    local.focusSessions !== undefined || remote.focusSessions !== undefined;
  const cutoff = now - TOMBSTONE_TTL_MS;
  const hasExplicitBounds = (s: FocusSessionLog) =>
    (typeof s.startedAt === "number" && Number.isFinite(s.startedAt) ? 1 : 0) +
    (typeof s.endedAt === "number" && Number.isFinite(s.endedAt) ? 1 : 0);

  const primaryMinutesByDate = new Map<string, number>();
  const primaryCountByDate = new Map<string, number>();
  const secondaryMinutesByDate = new Map<string, number>();
  const secondaryCountByDate = new Map<string, number>();

  const sessionMap = new Map<string, FocusSessionLog>();
  const primarySessionIds = new Set<string>();
  for (const s of primary.focusSessions ?? []) {
    if (s && s.id && s.completedAt >= cutoff) {
      const existing = sessionMap.get(s.id);
      if (!existing) {
        sessionMap.set(s.id, s);
        primarySessionIds.add(s.id);
        primaryMinutesByDate.set(
          s.date,
          (primaryMinutesByDate.get(s.date) ?? 0) + s.minutes
        );
        primaryCountByDate.set(
          s.date,
          (primaryCountByDate.get(s.date) ?? 0) + 1
        );
      } else if (hasExplicitBounds(s) > hasExplicitBounds(existing)) {
        sessionMap.set(s.id, s);
      }
    }
  }
  const seenSecondaryIds = new Set<string>();
  for (const s of secondary.focusSessions ?? []) {
    if (s && s.id && s.completedAt >= cutoff) {
      if (!seenSecondaryIds.has(s.id)) {
        seenSecondaryIds.add(s.id);
        secondaryMinutesByDate.set(
          s.date,
          (secondaryMinutesByDate.get(s.date) ?? 0) + s.minutes
        );
        secondaryCountByDate.set(
          s.date,
          (secondaryCountByDate.get(s.date) ?? 0) + 1
        );
      }
      const existing = sessionMap.get(s.id);
      if (!existing || hasExplicitBounds(s) > hasExplicitBounds(existing)) {
        sessionMap.set(s.id, s);
      }
    }
  }
  const { kept: mergedSessions, droppedByWinner } =
    deduplicateOverlappingSessions(Array.from(sessionMap.values()));

  // Session minutes & counts per date from deduplicated history
  const sessionMinutesByDate = new Map<string, number>();
  const sessionCountByDate = new Map<string, number>();
  for (const s of mergedSessions) {
    sessionMinutesByDate.set(
      s.date,
      (sessionMinutesByDate.get(s.date) ?? 0) + s.minutes
    );
    sessionCountByDate.set(s.date, (sessionCountByDate.get(s.date) ?? 0) + 1);
  }

  // Daily history: union of date keys.
  // - Same rollbackNonce: monotonic max / OR, reconciled with deduped sessions.
  // - Rollback winner (higher rollbackNonce): winner's task/star/EXP fields are
  //   authoritative; Pomodoro fields still reconcile from deduplicated sessions.
  const dateKeys = new Set<string>([
    ...Object.keys(primary.dailyHistory ?? {}),
    ...Object.keys(secondary.dailyHistory ?? {}),
    ...sessionMinutesByDate.keys(),
  ]);
  const mergedDailyHistory: Record<string, DailyLog> = {};
  for (const date of Array.from(dateKeys).sort()) {
    if (hasRollbackWinner) {
      const winnerLog = primary.dailyHistory?.[date];
      const loserLog = secondary.dailyHistory?.[date];
      const authLog = winnerLog ?? loserLog ?? createEmptyDailyLog(date);
      const legacyMinutes = Math.max(
        0,
        (winnerLog?.focusedMinutes ?? 0) - (primaryMinutesByDate.get(date) ?? 0),
        (loserLog?.focusedMinutes ?? 0) - (secondaryMinutesByDate.get(date) ?? 0)
      );
      const legacySessions = Math.max(
        0,
        (winnerLog?.pomodoroSessions ?? 0) - (primaryCountByDate.get(date) ?? 0),
        (loserLog?.pomodoroSessions ?? 0) - (secondaryCountByDate.get(date) ?? 0)
      );
      mergedDailyHistory[date] = {
        ...authLog,
        date,
        focusedMinutes: legacyMinutes + (sessionMinutesByDate.get(date) ?? 0),
        pomodoroSessions: legacySessions + (sessionCountByDate.get(date) ?? 0),
        pomodoroStreakDone: Boolean(
          winnerLog?.pomodoroStreakDone || loserLog?.pomodoroStreakDone
        ),
      };
    } else {
      mergedDailyHistory[date] = mergeDailyLog(
        date,
        primary.dailyHistory?.[date],
        secondary.dailyHistory?.[date],
        primaryMinutesByDate.get(date) ?? 0,
        primaryCountByDate.get(date) ?? 0,
        secondaryMinutesByDate.get(date) ?? 0,
        secondaryCountByDate.get(date) ?? 0,
        sessionMinutesByDate.get(date) ?? 0,
        sessionCountByDate.get(date) ?? 0
      );
    }
  }

  // Tasks by date:
  // - Rollback winner: authoritative from winner (minus tombstones) so unchecked/deleted tasks stay rolled back.
  // - Same rollbackNonce: union by id minus tombstones; conflict winner by updatedAt ?? createdAt (tie -> primary).
  const taskDateKeys = hasRollbackWinner
    ? new Set<string>(Object.keys(primary.tasksByDate ?? {}))
    : new Set<string>([
        ...Object.keys(primary.tasksByDate ?? {}),
        ...Object.keys(secondary.tasksByDate ?? {}),
      ]);
  const mergedTasksByDate: Record<string, DailyTask[]> = {};
  for (const date of Array.from(taskDateKeys).sort()) {
    const pList = primary.tasksByDate?.[date] ?? [];
    if (hasRollbackWinner) {
      mergedTasksByDate[date] = pList.filter(
        (task) => !(deletedTaskIds && deletedTaskIds[task.id] !== undefined)
      );
      continue;
    }
    const sList = secondary.tasksByDate?.[date] ?? [];
    const chosen = new Map<string, DailyTask>();
    const order: string[] = [];

    for (const task of pList) {
      if (deletedTaskIds && deletedTaskIds[task.id] !== undefined) continue;
      if (!chosen.has(task.id)) {
        chosen.set(task.id, task);
        order.push(task.id);
      }
    }

    const secondaryOnly: DailyTask[] = [];
    for (const task of sList) {
      if (deletedTaskIds && deletedTaskIds[task.id] !== undefined) continue;
      const existing = chosen.get(task.id);
      if (!existing) {
        chosen.set(task.id, task);
        secondaryOnly.push(task);
      } else {
        const existingTs = existing.updatedAt ?? existing.createdAt ?? 0;
        const candTs = task.updatedAt ?? task.createdAt ?? 0;
        if (candTs > existingTs) {
          chosen.set(task.id, task);
        }
      }
    }

    secondaryOnly.sort(
      (a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0) || a.id.localeCompare(b.id)
    );

    const orderedIds = [...order, ...secondaryOnly.map((t) => t.id)];
    mergedTasksByDate[date] = orderedIds.map((id) => chosen.get(id)!);
  }

  // Unopened crates: union by id minus consumed tombstones
  const crateMap = new Map<string, Crate>();
  for (const crate of primary.unopenedCrates ?? []) {
    if (consumedCrateIds && consumedCrateIds[crate.id] !== undefined) continue;
    if (!crateMap.has(crate.id)) crateMap.set(crate.id, crate);
  }
  for (const crate of secondary.unopenedCrates ?? []) {
    if (consumedCrateIds && consumedCrateIds[crate.id] !== undefined) continue;
    if (!crateMap.has(crate.id)) crateMap.set(crate.id, crate);
  }
  const mergedCrates = Array.from(crateMap.values()).sort(
    (a, b) => (a.earnedAt ?? 0) - (b.earnedAt ?? 0) || a.id.localeCompare(b.id)
  );

  // Inventory: union by key; count = max, unlockedAt = min
  const inventoryKeys = new Set<string>([
    ...Object.keys(primary.inventory ?? {}),
    ...Object.keys(secondary.inventory ?? {}),
  ]);
  const mergedInventory: Record<string, InventoryEntry> = {};
  for (const key of Array.from(inventoryKeys).sort()) {
    const pEntry = primary.inventory?.[key];
    const sEntry = secondary.inventory?.[key];
    if (pEntry && sEntry) {
      mergedInventory[key] = {
        itemId: pEntry.itemId,
        count: Math.max(pEntry.count ?? 0, sEntry.count ?? 0),
        unlockedAt: Math.min(pEntry.unlockedAt ?? now, sEntry.unlockedAt ?? now),
      };
    } else {
      mergedInventory[key] = (pEntry ?? sEntry)!;
    }
  }

  // itemCounts: per-key max
  const hasItemCounts =
    primary.itemCounts !== undefined || secondary.itemCounts !== undefined;
  let mergedItemCounts: Record<string, number> | undefined;
  if (hasItemCounts) {
    mergedItemCounts = {};
    const countKeys = new Set<string>([
      ...Object.keys(primary.itemCounts ?? {}),
      ...Object.keys(secondary.itemCounts ?? {}),
    ]);
    for (const key of Array.from(countKeys).sort()) {
      mergedItemCounts[key] = Math.max(
        primary.itemCounts?.[key] ?? 0,
        secondary.itemCounts?.[key] ?? 0
      );
    }
  }

  // Subscription: later expiresAt wins
  const subscription = mergeSubscription(
    primary.subscription,
    secondary.subscription
  );

  // Period leaderboard totals:
  // - Rollback winner: authoritative from winner so deducted EXP isn't resurrected.
  // - Same rollbackNonce: max when period matches, else primary's.
  const monthlyGeneralExp = hasRollbackWinner
    ? primary.monthlyGeneralExp
    : primary.monthlyPeriodId &&
      primary.monthlyPeriodId === secondary.monthlyPeriodId
    ? Math.max(primary.monthlyGeneralExp ?? 0, secondary.monthlyGeneralExp ?? 0)
    : primary.monthlyGeneralExp;
  const yearlyGeneralExp = hasRollbackWinner
    ? primary.yearlyGeneralExp
    : primary.yearlyPeriodId &&
      primary.yearlyPeriodId === secondary.yearlyPeriodId
    ? Math.max(primary.yearlyGeneralExp ?? 0, secondary.yearlyGeneralExp ?? 0)
    : primary.yearlyGeneralExp;
  const seasonLeaderboardExp = hasRollbackWinner
    ? primary.seasonLeaderboardExp
    : primary.seasonPeriodId &&
      primary.seasonPeriodId === secondary.seasonPeriodId
    ? Math.max(
        primary.seasonLeaderboardExp ?? 0,
        secondary.seasonLeaderboardExp ?? 0
      )
    : primary.seasonLeaderboardExp;

  const loop1MaxCrateLevelAwarded = maxOptionalNumber(
    primary.loop1MaxCrateLevelAwarded,
    secondary.loop1MaxCrateLevelAwarded
  );
  const loop2MaxCrateLevelAwarded = maxOptionalNumber(
    primary.loop2MaxCrateLevelAwarded,
    secondary.loop2MaxCrateLevelAwarded
  );
  const highestRewardedGeneralLevel = maxOptionalNumber(
    primary.general.highestRewardedGeneralLevel,
    secondary.general.highestRewardedGeneralLevel
  );
  const highestRewardedSeasonLevel = maxOptionalNumber(
    primary.season.highestRewardedSeasonLevel,
    secondary.season.highestRewardedSeasonLevel
  );

  // Monotonic progression FP watermarks (General Level-Up +1 FP & Character Boost +10 FP)
  const hasRewardedLevelPair =
    primary.general.rewardedGeneralLevelCycle !== undefined ||
    secondary.general.rewardedGeneralLevelCycle !== undefined ||
    primary.general.rewardedGeneralLevel !== undefined ||
    secondary.general.rewardedGeneralLevel !== undefined;
  let mergedRewardedGeneralLevelCycle: number | undefined;
  let mergedRewardedGeneralLevel: number | undefined;
  if (hasRewardedLevelPair) {
    const pCycle = Math.max(
      0,
      Math.floor(primary.general.rewardedGeneralLevelCycle ?? primary.general.boost ?? 0)
    );
    const pLevel = Math.max(
      1,
      Math.min(100, Math.floor(primary.general.rewardedGeneralLevel ?? primary.general.level ?? 1))
    );
    const sCycle = Math.max(
      0,
      Math.floor(secondary.general.rewardedGeneralLevelCycle ?? secondary.general.boost ?? 0)
    );
    const sLevel = Math.max(
      1,
      Math.min(100, Math.floor(secondary.general.rewardedGeneralLevel ?? secondary.general.level ?? 1))
    );
    const pCum = pCycle * 99 + (pLevel - 1);
    const sCum = sCycle * 99 + (sLevel - 1);
    if (pCum >= sCum) {
      mergedRewardedGeneralLevelCycle = pCycle;
      mergedRewardedGeneralLevel = pLevel;
    } else {
      mergedRewardedGeneralLevelCycle = sCycle;
      mergedRewardedGeneralLevel = sLevel;
    }
  }
  const hasRewardedBoost =
    primary.general.rewardedBoostCount !== undefined ||
    secondary.general.rewardedBoostCount !== undefined;
  const mergedRewardedBoostCount = hasRewardedBoost
    ? Math.max(
        Math.max(0, Math.floor(primary.general.rewardedBoostCount ?? primary.general.boost ?? 0)),
        Math.max(0, Math.floor(secondary.general.rewardedBoostCount ?? secondary.general.boost ?? 0))
      )
    : undefined;

  const hasLastModified =
    local.lastModifiedAt !== undefined || remote.lastModifiedAt !== undefined;
  const maxLastModified = hasLastModified
    ? Math.max(local.lastModifiedAt ?? 0, remote.lastModifiedAt ?? 0)
    : undefined;

  // Avatar merge:
  // - ownedIds: sorted set union
  // - hasPickedInitial: OR
  // - lastChangedAt: monotonic max (prevents cooldown bypass across devices)
  // - selectedId: side with greater lastChangedAt (tie -> hasPickedInitial -> newer)
  // - lowPowerMode: local per-device preference
  let mergedAvatar: GameState["avatar"] | undefined;
  if (local.avatar !== undefined || remote.avatar !== undefined) {
    const la = local.avatar;
    const ra = remote.avatar;
    const ownedSet = new Set<string>(
      [...(la?.ownedIds ?? []), ...(ra?.ownedIds ?? [])]
        .filter((id) => !Object.prototype.hasOwnProperty.call(LEGACY_AVATAR_ID_MAP, id))
    );
    const hasPickedInitial = Boolean(
      la?.hasPickedInitial || ra?.hasPickedInitial
    );
    const lChanged =
      typeof la?.lastChangedAt === "number" && Number.isFinite(la.lastChangedAt)
        ? la.lastChangedAt
        : null;
    const rChanged =
      typeof ra?.lastChangedAt === "number" && Number.isFinite(ra.lastChangedAt)
        ? ra.lastChangedAt
        : null;
    const lastChangedAt =
      lChanged !== null && rChanged !== null
        ? Math.max(lChanged, rChanged)
        : lChanged ?? rChanged;

    let selectedId: string | null;
    if ((lChanged ?? -1) > (rChanged ?? -1)) {
      selectedId = la?.selectedId ?? ra?.selectedId ?? null;
    } else if ((rChanged ?? -1) > (lChanged ?? -1)) {
      selectedId = ra?.selectedId ?? la?.selectedId ?? null;
    } else if (la?.hasPickedInitial && !ra?.hasPickedInitial) {
      selectedId = la.selectedId ?? null;
    } else if (ra?.hasPickedInitial && !la?.hasPickedInitial) {
      selectedId = ra.selectedId ?? null;
    } else {
      selectedId = newer.avatar?.selectedId ?? primary.avatar?.selectedId ?? null;
    }

    // Merge free avatar 3-day cooldown pair monotonically (strictly later cooldown wins)
    const lUntil =
      typeof la?.freeAvatarCooldownUntil === "number" &&
      Number.isFinite(la.freeAvatarCooldownUntil)
        ? la.freeAvatarCooldownUntil
        : null;
    const rUntil =
      typeof ra?.freeAvatarCooldownUntil === "number" &&
      Number.isFinite(ra.freeAvatarCooldownUntil)
        ? ra.freeAvatarCooldownUntil
        : null;
    let lockedFreeAvatarId: string | null | undefined;
    let freeAvatarCooldownUntil: number | null | undefined;
    if (lUntil !== null || rUntil !== null) {
      if ((lUntil ?? -1) > (rUntil ?? -1)) {
        freeAvatarCooldownUntil = lUntil;
        lockedFreeAvatarId = normalizeAvatarId(la?.lockedFreeAvatarId);
      } else if ((rUntil ?? -1) > (lUntil ?? -1)) {
        freeAvatarCooldownUntil = rUntil;
        lockedFreeAvatarId = normalizeAvatarId(ra?.lockedFreeAvatarId);
      } else {
        freeAvatarCooldownUntil = lUntil;
        lockedFreeAvatarId =
          normalizeAvatarId(la?.lockedFreeAvatarId) ??
          normalizeAvatarId(ra?.lockedFreeAvatarId);
      }
    }

    // Merge equipped Boost Aura preference deterministically by auraUpdatedAt
    // (preserves explicit `0` = Off and `null` = Auto, backward-compatible with legacy saves)
    const lAuraTs =
      typeof la?.auraUpdatedAt === "number" && Number.isFinite(la.auraUpdatedAt)
        ? la.auraUpdatedAt
        : null;
    const rAuraTs =
      typeof ra?.auraUpdatedAt === "number" && Number.isFinite(ra.auraUpdatedAt)
        ? ra.auraUpdatedAt
        : null;
    const lHasAura = la?.equippedAuraTier !== undefined;
    const rHasAura = ra?.equippedAuraTier !== undefined;
    const hasAuraChoice =
      lHasAura || rHasAura || lAuraTs !== null || rAuraTs !== null;

    let equippedAuraTier: number | null | undefined;
    let auraUpdatedAt: number | null | undefined;
    if (hasAuraChoice) {
      if ((lAuraTs ?? -1) > (rAuraTs ?? -1)) {
        equippedAuraTier = normalizeEquippedAuraTier(la?.equippedAuraTier);
        auraUpdatedAt = lAuraTs;
      } else if ((rAuraTs ?? -1) > (lAuraTs ?? -1)) {
        equippedAuraTier = normalizeEquippedAuraTier(ra?.equippedAuraTier);
        auraUpdatedAt = rAuraTs;
      } else {
        if (lHasAura && !rHasAura) {
          equippedAuraTier = normalizeEquippedAuraTier(la?.equippedAuraTier);
        } else if (rHasAura && !lHasAura) {
          equippedAuraTier = normalizeEquippedAuraTier(ra?.equippedAuraTier);
        } else if (localMod !== remoteMod) {
          equippedAuraTier = normalizeEquippedAuraTier(
            newer.avatar?.equippedAuraTier
          );
        } else {
          // Exact millisecond tie: deterministic symmetric comparison
          const lNorm = normalizeEquippedAuraTier(la?.equippedAuraTier);
          const rNorm = normalizeEquippedAuraTier(ra?.equippedAuraTier);
          equippedAuraTier = (lNorm ?? -1) >= (rNorm ?? -1) ? lNorm : rNorm;
        }
        auraUpdatedAt = lAuraTs ?? rAuraTs;
      }
    }

    mergedAvatar = {
      selectedId: normalizeAvatarId(selectedId),
      ...([la, ra].some(a => a?.starterRoster === 2 && a.selectedId === selectedId &&
        a.lastChangedAt === lastChangedAt) ? { starterRoster: 2 as const } : {}),
      hasPickedInitial,
      lastChangedAt,
      ...(freeAvatarCooldownUntil !== undefined
        ? {
            freeAvatarCooldownUntil,
            lockedFreeAvatarId: lockedFreeAvatarId ?? null,
          }
        : {}),
      ownedIds: Array.from(ownedSet).sort(),
      ...(la?.lowPowerMode !== undefined ? { lowPowerMode: la.lowPowerMode } : {}),
      ...(hasAuraChoice
        ? {
            equippedAuraTier: equippedAuraTier ?? null,
            ...(auraUpdatedAt !== null && auraUpdatedAt !== undefined
              ? { auraUpdatedAt }
              : {}),
          }
        : {}),
    };
  }

  // Claimed achievements: monotonic union (never re-claimable)
  const hasClaimedAch =
    local.claimedAchievementIds !== undefined ||
    remote.claimedAchievementIds !== undefined;
  const mergedClaimedAchievements = hasClaimedAch
    ? Array.from(
        new Set<string>([
          ...(local.claimedAchievementIds ?? []),
          ...(remote.claimedAchievementIds ?? []),
        ])
      ).sort()
    : undefined;

  // Daily Focus Points ledgers
  const hasDailyPts =
    local.focusPointsDaily !== undefined || remote.focusPointsDaily !== undefined;
  let mergedFocusPointsDaily: GameState["focusPointsDaily"] | undefined;
  if (hasDailyPts) {
    const ld = local.focusPointsDaily ?? {};
    const rd = remote.focusPointsDaily ?? {};
    const allDates = new Set<string>([...Object.keys(ld), ...Object.keys(rd)]);
    mergedFocusPointsDaily = {};
    for (const dk of allDates) {
      const a = ld[dk];
      const b = rd[dk];
      if (a && !b) {
        mergedFocusPointsDaily[dk] = a;
      } else if (b && !a) {
        mergedFocusPointsDaily[dk] = b;
      } else if (a && b) {
        const primaryDay = hasRollbackWinner
          ? primary.focusPointsDaily?.[dk] ?? a
          : a;
        const secondaryDay = primaryDay === a ? b : a;
        const rewardedIds = Array.from(
          new Set<string>([
            ...(a.studyHubRewardedFileIds ?? []),
            ...(b.studyHubRewardedFileIds ?? []),
          ])
        ).sort();
        mergedFocusPointsDaily[dk] = {
          pomodoroMinutes: Math.max(a.pomodoroMinutes, b.pomodoroMinutes),
          pomodoroBonusSessions: Math.max(
            a.pomodoroBonusSessions,
            b.pomodoroBonusSessions
          ),
          pomodoroPoints: Math.max(a.pomodoroPoints, b.pomodoroPoints),
          studyUploadDone: Boolean(a.studyUploadDone || b.studyUploadDone),
          mcqUploadDone: Boolean(a.mcqUploadDone || b.mcqUploadDone),
          studyCompleteDone: Boolean(a.studyCompleteDone || b.studyCompleteDone),
          mcqCompleteDone: Boolean(a.mcqCompleteDone || b.mcqCompleteDone),
          studyHubBasePoints: Math.min(
            50,
            Math.max(a.studyHubBasePoints, b.studyHubBasePoints)
          ),
          studyHubOverLimitPoints: Math.min(
            10,
            Math.max(a.studyHubOverLimitPoints, b.studyHubOverLimitPoints)
          ),
          studyHubRewardedFileIds: rewardedIds,
          ...(a.studyPlanningPoints !== undefined ||
          b.studyPlanningPoints !== undefined
            ? {
                studyPlanningPoints: Math.min(
                  20,
                  Math.max(a.studyPlanningPoints ?? 0, b.studyPlanningPoints ?? 0)
                ),
              }
            : {}),
          ...(a.studyCompletionPoints !== undefined ||
          b.studyCompletionPoints !== undefined
            ? {
                studyCompletionPoints: Math.min(
                  30,
                  Math.max(
                    a.studyCompletionPoints ?? 0,
                    b.studyCompletionPoints ?? 0
                  )
                ),
              }
            : {}),
          ...(a.studyEffortUnits !== undefined || b.studyEffortUnits !== undefined
            ? {
                studyEffortUnits: Math.max(
                  a.studyEffortUnits ?? 0,
                  b.studyEffortUnits ?? 0
                ),
              }
            : {}),
          ...(a.studyBonusPages !== undefined || b.studyBonusPages !== undefined
            ? {
                studyBonusPages: Math.max(
                  a.studyBonusPages ?? 0,
                  b.studyBonusPages ?? 0
                ),
              }
            : {}),
          ...(a.studyBonusQuestions !== undefined ||
          b.studyBonusQuestions !== undefined
            ? {
                studyBonusQuestions: Math.max(
                  a.studyBonusQuestions ?? 0,
                  b.studyBonusQuestions ?? 0
                ),
              }
            : {}),
          daily5StarAwarded: hasRollbackWinner
            ? Boolean(primaryDay.daily5StarAwarded)
            : Boolean(primaryDay.daily5StarAwarded || secondaryDay.daily5StarAwarded),
        };
      }
    }
  }

  // Weekly Focus Points ledgers
  const hasWeeklyPts =
    local.focusPointsWeekly !== undefined || remote.focusPointsWeekly !== undefined;
  let mergedFocusPointsWeekly: GameState["focusPointsWeekly"] | undefined;
  if (hasWeeklyPts) {
    const lw = local.focusPointsWeekly ?? {};
    const rw = remote.focusPointsWeekly ?? {};
    const allWeeks = new Set<string>([...Object.keys(lw), ...Object.keys(rw)]);
    mergedFocusPointsWeekly = {};
    for (const wk of allWeeks) {
      const a = lw[wk];
      const b = rw[wk];
      if (a && !b) mergedFocusPointsWeekly[wk] = a;
      else if (b && !a) mergedFocusPointsWeekly[wk] = b;
      else if (a && b) {
        mergedFocusPointsWeekly[wk] = {
          claimedStreakTracks: Array.from(
            new Set<"pomodoro" | "tasks" | "studyHub">([
              ...(a.claimedStreakTracks ?? []),
              ...(b.claimedStreakTracks ?? []),
            ])
          ).sort(),
          seasonCompletionClaimed: Boolean(
            a.seasonCompletionClaimed || b.seasonCompletionClaimed
          ),
        };
      }
    }
  }

  // Focus Points balance merge using lifetimeEarned - totalSpent identity
  // (prevents resurrecting spent points OR losing concurrent earnings across devices,
  // while honoring rollbackWinner when a 5/5★ bonus is intentionally revoked)
  const localPoints = Math.max(0, Math.floor(local.focusPoints ?? 0));
  const remotePoints = Math.max(0, Math.floor(remote.focusPoints ?? 0));
  const localSpent = Math.max(0, Math.floor(local.focusPointsSpent ?? 0));
  const remoteSpent = Math.max(0, Math.floor(remote.focusPointsSpent ?? 0));
  const mergedSpent = Math.max(localSpent, remoteSpent);

  let mergedFocusPoints: number | undefined;
  let mergedFocusPointsSpent: number | undefined;
  if (
    local.focusPoints !== undefined ||
    remote.focusPoints !== undefined ||
    local.focusPointsSpent !== undefined ||
    remote.focusPointsSpent !== undefined
  ) {
    if (hasRollbackWinner) {
      const primaryPoints = Math.max(0, Math.floor(primary.focusPoints ?? 0));
      const primarySpent = Math.max(0, Math.floor(primary.focusPointsSpent ?? 0));
      const extraSpent = Math.max(0, mergedSpent - primarySpent);
      mergedFocusPoints = Math.max(0, primaryPoints - extraSpent);
    } else {
      const lifetimeEarned = Math.max(
        localPoints + localSpent,
        remotePoints + remoteSpent
      );
      mergedFocusPoints = Math.max(0, lifetimeEarned - mergedSpent);
    }
    mergedFocusPointsSpent = mergedSpent;
  }

  // Phase 5 durable Study Hub reward idempotency registry: monotonic union
  const hasStudyRegistry =
    local.studyRewardRegistry !== undefined ||
    remote.studyRewardRegistry !== undefined;
  const mergedStudyRewardRegistry: GameState["studyRewardRegistry"] =
    hasStudyRegistry
      ? {
          plannedHashes: Array.from(
            new Set<string>([
              ...(local.studyRewardRegistry?.plannedHashes ?? []),
              ...(remote.studyRewardRegistry?.plannedHashes ?? []),
            ])
          ).sort(),
          completedHashes: Array.from(
            new Set<string>([
              ...(local.studyRewardRegistry?.completedHashes ?? []),
              ...(remote.studyRewardRegistry?.completedHashes ?? []),
            ])
          ).sort(),
          effortUnitHashes: Array.from(
            new Set<string>([
              ...(local.studyRewardRegistry?.effortUnitHashes ?? []),
              ...(remote.studyRewardRegistry?.effortUnitHashes ?? []),
            ])
          ).sort(),
        }
      : undefined;

  // Merge Deep Focus configuration (newer updatedAt wins; strip legacy blocklist fields)
  const sanitizeDeepFocusCfg = (
    raw: GameState["deepFocusConfig"]
  ): GameState["deepFocusConfig"] => {
    if (!raw || typeof raw !== "object") return undefined;
    const obj = raw as { enabled?: unknown; updatedAt?: unknown };
    return {
      enabled: Boolean(obj.enabled),
      updatedAt:
        typeof obj.updatedAt === "number" && Number.isFinite(obj.updatedAt)
          ? obj.updatedAt
          : 0,
    };
  };
  const ldcfg = sanitizeDeepFocusCfg(local.deepFocusConfig);
  const rdcfg = sanitizeDeepFocusCfg(remote.deepFocusConfig);
  const mergedDeepFocusConfig: GameState["deepFocusConfig"] =
    ldcfg && rdcfg
      ? (ldcfg.updatedAt ?? 0) >= (rdcfg.updatedAt ?? 0)
        ? ldcfg
        : rdcfg
      : ldcfg ?? rdcfg;

  let merged: GameState = {
    ...primary,
    journey:{
      ...secondary.journey,...primary.journey,
      dashboardTutorialCompleted:Boolean(primary.journey?.dashboardTutorialCompleted||secondary.journey?.dashboardTutorialCompleted||primary.general.level>1),
      studyHubTutorialCompleted:Boolean(primary.journey?.studyHubTutorialCompleted||secondary.journey?.studyHubTutorialCompleted),
      ...(remote.journey?.studyHubTutorialRewardClaimed?{claim:"confirmed" as const,study:undefined}:{}),
      studyHubTutorialRewardClaimed:remote.journey?.studyHubTutorialRewardClaimed,
      recoveryEmailRewardClaimed:remote.journey?.recoveryEmailRewardClaimed,
    },
    ...(mergedAvatar !== undefined ? { avatar: mergedAvatar } : {}),
    ...(mergedDeepFocusConfig !== undefined
      ? { deepFocusConfig: mergedDeepFocusConfig }
      : {}),
    ...(mergedFocusPoints !== undefined ? { focusPoints: mergedFocusPoints } : {}),
    ...(mergedFocusPointsSpent !== undefined
      ? { focusPointsSpent: mergedFocusPointsSpent }
      : {}),
    ...(mergedFocusPointsDaily !== undefined
      ? { focusPointsDaily: mergedFocusPointsDaily }
      : {}),
    ...(mergedFocusPointsWeekly !== undefined
      ? { focusPointsWeekly: mergedFocusPointsWeekly }
      : {}),
    ...(mergedStudyRewardRegistry !== undefined
      ? { studyRewardRegistry: mergedStudyRewardRegistry }
      : {}),
    ...(mergedClaimedAchievements !== undefined
      ? { claimedAchievementIds: mergedClaimedAchievements }
      : {}),
    general: {
      ...primary.general,
      ...(highestRewardedGeneralLevel !== undefined
        ? { highestRewardedGeneralLevel }
        : {}),
      ...(mergedRewardedGeneralLevelCycle !== undefined
        ? { rewardedGeneralLevelCycle: mergedRewardedGeneralLevelCycle }
        : {}),
      ...(mergedRewardedGeneralLevel !== undefined
        ? { rewardedGeneralLevel: mergedRewardedGeneralLevel }
        : {}),
      ...(mergedRewardedBoostCount !== undefined
        ? { rewardedBoostCount: mergedRewardedBoostCount }
        : {}),
    },
    season: {
      ...primary.season,
      ...(highestRewardedSeasonLevel !== undefined
        ? { highestRewardedSeasonLevel }
        : {}),
    },
    profile: {
      username,
      createdAt,
    },
    equipped: { ...newer.equipped },
    dev: { ...local.dev },
    streaks: {
      pomodoro: mergeStreak(local.streaks.pomodoro, remote.streaks.pomodoro),
      tasks: hasRollbackWinner
        ? { ...primary.streaks.tasks }
        : mergeStreak(local.streaks.tasks, remote.streaks.tasks),
      studyHub: hasRollbackWinner
        ? { ...primary.streaks.studyHub }
        : mergeStreak(local.streaks.studyHub, remote.streaks.studyHub),
    },
    tasksByDate: mergedTasksByDate,
    dailyHistory: mergedDailyHistory,
    unopenedCrates: mergedCrates,
    inventory: mergedInventory,
  };

  if (mergedItemCounts !== undefined) {
    merged.itemCounts = mergedItemCounts;
  }
  if (subscription !== undefined) {
    merged.subscription = subscription;
  }
  if (loop1MaxCrateLevelAwarded !== undefined) {
    merged.loop1MaxCrateLevelAwarded = loop1MaxCrateLevelAwarded;
  }
  if (loop2MaxCrateLevelAwarded !== undefined) {
    merged.loop2MaxCrateLevelAwarded = loop2MaxCrateLevelAwarded;
  }
  if (monthlyGeneralExp !== undefined) {
    merged.monthlyGeneralExp = monthlyGeneralExp;
  }
  if (yearlyGeneralExp !== undefined) {
    merged.yearlyGeneralExp = yearlyGeneralExp;
  }
  if (seasonLeaderboardExp !== undefined) {
    merged.seasonLeaderboardExp = seasonLeaderboardExp;
  }

  const hasRollbackNonce =
    local.rollbackNonce !== undefined || remote.rollbackNonce !== undefined;
  delete merged.rollbackNonce;
  if (hasRollbackNonce) {
    merged.rollbackNonce = Math.max(localNonce, remoteNonce);
  }

  // Delete stale optional fields before conditionally setting merged ones
  delete merged.lastModifiedAt;
  delete merged.deletedTaskIds;
  delete merged.consumedCrateIds;
  delete merged.focusSessions;

  if (maxLastModified !== undefined) {
    merged.lastModifiedAt = maxLastModified;
  }
  if (deletedTaskIds) {
    merged.deletedTaskIds = deletedTaskIds;
  }
  if (consumedCrateIds) {
    merged.consumedCrateIds = consumedCrateIds;
  }
  if (hasAnySessions) {
    merged.focusSessions = mergedSessions;
  }

  // Session reconcile: if both sides track focusSessions, award EXP delta for
  // today's winning secondary sessions so non-overlapping offline sessions keep
  // full EXP and overlapping simultaneous sessions never double-count.
  if (
    local.focusSessions !== undefined &&
    remote.focusSessions !== undefined
  ) {
    const todayKey = formatDateKey(getEffectiveNow(merged, now));
    const winningSecondaryToday = mergedSessions.filter(
      (s) =>
        s &&
        s.id &&
        !primarySessionIds.has(s.id) &&
        s.date === todayKey &&
        s.completedAt >= cutoff
    );
    for (const s of winningSecondaryToday) {
      const droppedPrimaryExp = (droppedByWinner.get(s.id) ?? [])
        .filter((d) => primarySessionIds.has(d.id) && d.date === todayKey)
        .reduce((sum, d) => sum + Math.floor((d.minutes ?? 0) / 10), 0);
      const deltaExp = Math.max(
        0,
        Math.floor((s.minutes ?? 0) / 10) - droppedPrimaryExp
      );
      if (deltaExp > 0) {
        merged = awardGeneralExp(merged, deltaExp, now).state;
      }
    }
    // Re-ensure merged focusSessions & dailyHistory stayed intact after awardGeneralExp
    merged = {
      ...merged,
      focusSessions: mergedSessions,
    };
    if (maxLastModified !== undefined) {
      merged.lastModifiedAt = maxLastModified;
    }
    if (deletedTaskIds) {
      merged.deletedTaskIds = deletedTaskIds;
    } else {
      delete merged.deletedTaskIds;
    }
    if (consumedCrateIds) {
      merged.consumedCrateIds = consumedCrateIds;
    } else {
      delete merged.consumedCrateIds;
    }
  }

  return merged;
}

function mergeStudyFile(
  winner: StudyFileRecord,
  loser: StudyFileRecord
): StudyFileRecord {
  if (winner.type !== loser.type) {
    return winner;
  }
  const loserTs = loser.updatedAt ?? loser.createdAt ?? 0;
  const resetTakesPrecedence =
    winner.progressResetAt !== undefined && winner.progressResetAt >= loserTs;
  const lastOpenedAt = maxOptionalNumber(winner.lastOpenedAt, loser.lastOpenedAt);
  const completedOnce = Boolean(winner.completedOnce || loser.completedOnce);
  const completedAt = maxOptionalNumber(winner.completedAt, loser.completedAt);
  const contentHash = winner.contentHash ?? loser.contentHash;

  if (winner.type === "mcq" && loser.type === "mcq") {
    const attempts = resetTakesPrecedence
      ? { ...winner.attempts }
      : { ...loser.attempts, ...winner.attempts };
    const progressResetAt = maxOptionalNumber(
      winner.progressResetAt,
      loser.progressResetAt
    );
    const questions =
      winner.questions.length > 0 ? winner.questions : loser.questions;
    const questionCount =
      winner.questionCount ?? loser.questionCount ?? questions.length;
    const flaggedQuestionIds = Array.from(
      new Set([
        ...(winner.flaggedQuestionIds ?? []),
        ...(loser.flaggedQuestionIds ?? []),
      ])
    );
    return {
      ...winner,
      questions,
      ...(questionCount > 0 ? { questionCount } : {}),
      ...(questions.length > 0 ? { bodyStoredInIdb: winner.bodyStoredInIdb && loser.bodyStoredInIdb } : {}),
      attempts,
      ...(flaggedQuestionIds.length > 0 ? { flaggedQuestionIds } : {}),
      ...(contentHash ? { contentHash } : {}),
      ...(lastOpenedAt !== undefined ? { lastOpenedAt } : {}),
      ...(completedOnce ? { completedOnce: true } : {}),
      ...(completedAt !== undefined ? { completedAt } : {}),
      ...(progressResetAt !== undefined ? { progressResetAt } : {}),
    };
  }

  if (winner.type === "study" && loser.type === "study") {
    const completedSet = new Set<string>(
      resetTakesPrecedence
        ? winner.completedPageIds
        : [...winner.completedPageIds, ...loser.completedPageIds]
    );
    const completedPageIds = Array.from(completedSet);
    const progressResetAt = maxOptionalNumber(
      winner.progressResetAt,
      loser.progressResetAt
    );
    const pages = winner.pages.length > 0 ? winner.pages : loser.pages;
    const pageCount = winner.pageCount ?? loser.pageCount ?? pages.length;
    const bookmarkedPageIds = Array.from(
      new Set([
        ...(winner.bookmarkedPageIds ?? []),
        ...(loser.bookmarkedPageIds ?? []),
      ])
    );
    return {
      ...winner,
      pages,
      ...(pageCount > 0 ? { pageCount } : {}),
      ...(pages.length > 0 ? { bodyStoredInIdb: winner.bodyStoredInIdb && loser.bodyStoredInIdb } : {}),
      completedPageIds,
      ...(bookmarkedPageIds.length > 0 ? { bookmarkedPageIds } : {}),
      ...(contentHash ? { contentHash } : {}),
      ...(lastOpenedAt !== undefined ? { lastOpenedAt } : {}),
      ...(completedOnce ? { completedOnce: true } : {}),
      ...(completedAt !== undefined ? { completedAt } : {}),
      ...(progressResetAt !== undefined ? { progressResetAt } : {}),
    };
  }

  return winner;
}

/**
 * Monotonic, deterministic, idempotent merge of two StudyHubState snapshots.
 */
export function mergeStudyHubStates(
  local: StudyHubState,
  remote: StudyHubState,
  now: number
): StudyHubState {
  const deletedFolderIds = mergeTombstones(
    local.deletedFolderIds,
    remote.deletedFolderIds,
    now,
    STUDY_HUB_TOMBSTONE_TTL_MS
  );
  const deletedFileIds = mergeTombstones(
    local.deletedFileIds,
    remote.deletedFileIds,
    now,
    STUDY_HUB_TOMBSTONE_TTL_MS
  );

  const isTombstoned = (
    map: Record<string, number> | undefined,
    id: string | null | undefined,
    itemTs: number
  ): boolean => {
    if (!map || !id) return false;
    const deletedAt = map[id];
    return typeof deletedAt === "number" && deletedAt >= itemTs;
  };

  // Folders: union by id minus tombstones (deletedAt >= updatedAt ?? createdAt); winner = larger timestamp
  const folderMap = new Map<string, StudyFolder>();
  const folderOrder: string[] = [];
  for (const folder of remote.folders ?? []) {
    const folderTs = folder.updatedAt ?? folder.createdAt ?? 0;
    if (isTombstoned(deletedFolderIds, folder.id, folderTs)) continue;
    if (!folderMap.has(folder.id)) {
      folderMap.set(folder.id, folder);
      folderOrder.push(folder.id);
    }
  }
  for (const folder of local.folders ?? []) {
    const folderTs = folder.updatedAt ?? folder.createdAt ?? 0;
    if (isTombstoned(deletedFolderIds, folder.id, folderTs)) continue;
    const existing = folderMap.get(folder.id);
    if (!existing) {
      folderMap.set(folder.id, folder);
      folderOrder.push(folder.id);
    } else {
      const existingTs = existing.updatedAt ?? existing.createdAt ?? 0;
      if (folderTs > existingTs) {
        folderMap.set(folder.id, folder);
      }
    }
  }
  const mergedFolders = folderOrder.map((id) => folderMap.get(id)!);

  // Files: union by id minus tombstones (deletedAt >= updatedAt ?? createdAt); winner = larger timestamp
  const fileMap = new Map<string, StudyFileRecord>();
  const fileOrder: string[] = [];
  for (const file of remote.files ?? []) {
    const fileTs = file.updatedAt ?? file.createdAt ?? 0;
    if (isTombstoned(deletedFileIds, file.id, fileTs)) continue;
    if (isTombstoned(deletedFolderIds, file.folderId, fileTs)) continue;
    if (!fileMap.has(file.id)) {
      fileMap.set(file.id, file);
      fileOrder.push(file.id);
    }
  }
  for (const file of local.files ?? []) {
    const fileTs = file.updatedAt ?? file.createdAt ?? 0;
    if (isTombstoned(deletedFileIds, file.id, fileTs)) continue;
    if (isTombstoned(deletedFolderIds, file.folderId, fileTs)) continue;
    const existing = fileMap.get(file.id);
    if (!existing) {
      fileMap.set(file.id, file);
      fileOrder.push(file.id);
    } else {
      const existingTs = existing.updatedAt ?? existing.createdAt ?? 0;
      const candTs = fileTs;
      const winner = candTs > existingTs ? file : existing;
      const loser = candTs > existingTs ? existing : file;
      fileMap.set(file.id, mergeStudyFile(winner, loser));
    }
  }
  const mergedFiles = fileOrder.map((id) => fileMap.get(id)!);
  const validMergedFileIds = new Set(mergedFiles.map((f) => f.id));

  // Smart collection: Today's Study plan references per dateKey
  const hasTodayPlan =
    local.todayPlanByDate !== undefined || remote.todayPlanByDate !== undefined;
  let mergedTodayPlanByDate: Record<string, string[]> | undefined;
  let mergedTodayPlanUpdatedAt: Record<string, number> | undefined;
  if (hasTodayPlan) {
    mergedTodayPlanByDate = {};
    mergedTodayPlanUpdatedAt = {};
    const lp = local.todayPlanByDate ?? {};
    const rp = remote.todayPlanByDate ?? {};
    const lu = local.todayPlanUpdatedAt ?? {};
    const ru = remote.todayPlanUpdatedAt ?? {};
    const dateKeys = new Set([...Object.keys(lp), ...Object.keys(rp)]);
    for (const dk of dateKeys) {
      const lTs = lu[dk];
      const rTs = ru[dk];
      let chosen: string[];
      if (lTs !== undefined || rTs !== undefined) {
        chosen = (lTs ?? -1) > (rTs ?? -1) ? lp[dk] ?? [] : rp[dk] ?? [];
        mergedTodayPlanUpdatedAt[dk] = Math.max(lTs ?? 0, rTs ?? 0);
      } else {
        chosen = Array.from(new Set([...(rp[dk] ?? []), ...(lp[dk] ?? [])]));
      }
      const cleaned = Array.from(
        new Set(chosen.filter((id) => validMergedFileIds.has(id)))
      );
      if (cleaned.length > 0 || lTs !== undefined || rTs !== undefined) {
        mergedTodayPlanByDate[dk] = cleaned;
      }
    }
  }

  const dismissedLocal = local.dismissedRecoveryForDate ?? null;
  const dismissedRemote = remote.dismissedRecoveryForDate ?? null;
  const dismissedRecoveryForDate =
    dismissedLocal && dismissedRemote
      ? dismissedLocal >= dismissedRemote
        ? dismissedLocal
        : dismissedRemote
      : dismissedLocal ?? dismissedRemote;

  const hasLastModified =
    local.lastModifiedAt !== undefined || remote.lastModifiedAt !== undefined;
  const maxLastModified = hasLastModified
    ? Math.max(local.lastModifiedAt ?? 0, remote.lastModifiedAt ?? 0)
    : undefined;

  return {
    version: 1,
    folders: mergedFolders,
    files: mergedFiles,
    ...(mergedTodayPlanByDate ? { todayPlanByDate: mergedTodayPlanByDate } : {}),
    ...(mergedTodayPlanUpdatedAt && Object.keys(mergedTodayPlanUpdatedAt).length > 0
      ? { todayPlanUpdatedAt: mergedTodayPlanUpdatedAt }
      : {}),
    ...(dismissedRecoveryForDate !== null
      ? { dismissedRecoveryForDate }
      : {}),
    ...(deletedFolderIds ? { deletedFolderIds } : {}),
    ...(deletedFileIds ? { deletedFileIds } : {}),
    ...(maxLastModified !== undefined ? { lastModifiedAt: maxLastModified } : {}),
  };
}

/**
 * Returns true only when remote genuinely contributed newer/different state
 * beyond the client's own rollback or local snapshot (prevents false
 * "Progress synced from another device ✓" toasts after a local rollback).
 */
export function didRemoteContributeChanges(
  localGameBefore: GameState,
  remoteGame: GameState | null,
  mergedGame: GameState,
  localHubBefore: StudyHubState,
  mergedHub: StudyHubState
): boolean {
  const hubChanged =
    stableStringify(localHubBefore) !== stableStringify(mergedHub);
  if (hubChanged) return true;

  const localNonce = localGameBefore.rollbackNonce ?? 0;
  const remoteNonce = remoteGame?.rollbackNonce ?? 0;
  if (localNonce > remoteNonce) {
    // Only report remote contribution if remote actually added a new session
    // (or increased crates/inventory/pomodoro streak), never for metadata echoes.
    const localSessionIds = new Set(
      (localGameBefore.focusSessions ?? []).map((s) => s.id)
    );
    const addedSession = (mergedGame.focusSessions ?? []).some(
      (s) => !localSessionIds.has(s.id)
    );
    if (addedSession) return true;
    const localCrateIds = new Set(
      localGameBefore.unopenedCrates.map((c) => c.id)
    );
    if (mergedGame.unopenedCrates.some((c) => !localCrateIds.has(c.id))) {
      return true;
    }
    return false;
  }

  const stripMeta = (g: GameState) => {
    const copy: Partial<GameState> = { ...g };
    delete copy.lastModifiedAt;
    return copy;
  };
  return (
    stableStringify(stripMeta(localGameBefore)) !==
    stableStringify(stripMeta(mergedGame))
  );
}

/**
 * High-value progress fingerprint used to trigger immediate (non-debounced) sync
 * on Pomodoro completion, EXP/level/crate changes, rollbacks, and MCQ/study progress.
 */
export function progressFingerprint(
  game: GameState,
  hub: StudyHubState,
  now: number = Date.now()
): string {
  const todayKey = formatDateKey(getEffectiveNow(game, now));
  const todayLog = game.dailyHistory[todayKey];
  let inventorySum = 0;
  for (const entry of Object.values(game.inventory ?? {})) {
    inventorySum += entry.count ?? 0;
  }
  let mcqAttemptsCount = 0;
  let completedPagesCount = 0;
  for (const file of hub.files ?? []) {
    if (file.type === "mcq") {
      mcqAttemptsCount += Object.keys(file.attempts ?? {}).length;
    } else {
      completedPagesCount += file.completedPageIds?.length ?? 0;
    }
  }
  return stableStringify({
    displayName: game.profile.username ?? "",
    rollbackNonce: game.rollbackNonce ?? 0,
    allTimeExp: game.general.allTimeExp ?? 0,
    boost: game.general.boost ?? 0,
    seasonTotalExp: game.season.totalExp ?? 0,
    seasonTrackExp: game.seasonTrackExp ?? 0,
    journey:game.journey,
    crateCount: game.unopenedCrates.length,
    inventorySum,
    focusSessions: game.focusSessions?.length ?? 0,
    todayPomodoroSessions: todayLog?.pomodoroSessions ?? 0,
    todayStudyStars: todayLog?.studyStars ?? 0,
    todayGeneralExp: todayLog?.generalExpEarned ?? 0,
    mcqAttemptsCount,
    completedPagesCount,
  });
}
