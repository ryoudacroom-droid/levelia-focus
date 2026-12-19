import {
  DEFAULT_ACCOUNT_BADGES,
  getCrateDropPool,
  getItemById,
  isItemUnlocked,
  ITEMS_CATALOG,
  STARTER_ITEM_IDS,
} from "./items-catalog";
import { RARITY_CONFIG } from "./rarity";
import type {
  AccountBadges,
  Crate,
  CrateDropResult,
  DailyLog,
  DailyTask,
  EvolutionTier,
  ExpGrantSummary,
  GameState,
  ItemRarity,
  ItemSlot,
  Rarity,
  StreakState,
  TaskCompletionStatus,
  TaskPriority,
} from "@/types/game";

export const EXP_PER_LEVEL = 10;
export const MAX_LEVEL = 100;
export const EXP_PER_PRESTIGE = MAX_LEVEL * EXP_PER_LEVEL; // 1,000
export const DAILY_GENERAL_EXP_CAP = 100;
export const SEASON_EXP_MULTIPLIER = 2;
export const SEASON_DURATION_MS = 7 * 24 * 60 * 60 * 1000;
export const DAY_MS = 24 * 60 * 60 * 1000;

export const MILESTONE_LEVELS = new Set<number>([25, 50, 75, 100]);

export const MAX_ITEM_STACK = 100;

export const OVERFLOW_DUPLICATE_EXP: Record<ItemRarity, number> = {
  common: 1,
  rare: 2,
  epic: 3,
  legendary: 5,
};

export function getOverflowDuplicateExp(rarity: ItemRarity): number {
  return OVERFLOW_DUPLICATE_EXP[rarity];
}

/**
 * Exact 5-Tier Cosmetic Evolution curve for ALL crate cosmetics (capped at 100 copies):
 * Tier I: 1–9 | Tier II: 10–24 | Tier III: 25–50 | Tier IV: 51–99 | Tier V: 100
 */
export function getCosmeticEvolutionTier(count: number): EvolutionTier {
  const safe = Math.max(0, Math.floor(count));
  if (safe >= 100) return 5;
  if (safe >= 51) return 4;
  if (safe >= 25) return 3;
  if (safe >= 10) return 2;
  return 1;
}

export function getCosmeticEvolutionProgress(count: number): {
  tier: EvolutionTier;
  count: number;
  maxStack: number;
  nextThreshold: number | null;
  progressPct: number;
} {
  const clamped = Math.min(MAX_ITEM_STACK, Math.max(0, Math.floor(count)));
  const tier = getCosmeticEvolutionTier(clamped);
  if (tier === 5) {
    return {
      tier: 5,
      count: clamped,
      maxStack: MAX_ITEM_STACK,
      nextThreshold: null,
      progressPct: 100,
    };
  }
  const bounds: Record<1 | 2 | 3 | 4, { start: number; next: number }> = {
    1: { start: 1, next: 10 },
    2: { start: 10, next: 25 },
    3: { start: 25, next: 51 },
    4: { start: 51, next: 100 },
  };
  const { start, next } = bounds[tier];
  const progressPct = Math.min(
    100,
    Math.max(0, Math.round(((clamped - start) / (next - start)) * 100))
  );
  return {
    tier,
    count: clamped,
    maxStack: MAX_ITEM_STACK,
    nextThreshold: next,
    progressPct,
  };
}

export function getItemCopyCount(
  state: Pick<GameState, "inventory" | "itemCounts">,
  itemId: string
): number {
  const entry = state.inventory[itemId];
  const fromCounts = state.itemCounts?.[itemId];
  const raw =
    typeof fromCounts === "number" && Number.isFinite(fromCounts)
      ? Math.max(fromCounts, entry?.count ?? 0)
      : entry?.count ?? 0;
  if (!entry && raw <= 0) return 0;
  return Math.min(MAX_ITEM_STACK, Math.max(1, Math.floor(raw)));
}

export const MIN_FOCUS_MINUTES = 10;
export const MAX_FOCUS_MINUTES = 120;
export const DEFAULT_FOCUS_MINUTES = 25;

export const MIN_BREAK_MINUTES = 5;
export const MAX_BREAK_MINUTES = 60;
export const DEFAULT_BREAK_MINUTES = 5;

export function clampFocusMinutes(minutes: number): number {
  if (!Number.isFinite(minutes)) return DEFAULT_FOCUS_MINUTES;
  return Math.min(MAX_FOCUS_MINUTES, Math.max(MIN_FOCUS_MINUTES, Math.floor(minutes)));
}

export function clampBreakMinutes(minutes: number): number {
  if (!Number.isFinite(minutes)) return DEFAULT_BREAK_MINUTES;
  return Math.min(MAX_BREAK_MINUTES, Math.max(MIN_BREAK_MINUTES, Math.floor(minutes)));
}

export const STUDY_STAR_EXP: Record<number, number> = {
  0: 0,
  1: 10,
  2: 13,
  3: 15,
  4: 18,
  5: 20,
};

const TODO_STAR_WEIGHTS: Record<number, number[]> = {
  1: [1],
  2: [1, 2],
  3: [1, 2, 2],
  4: [1, 1, 1, 2],
  5: [1, 1, 1, 1, 1],
  6: [1, 1, 0.5, 0.5, 1, 1],
  7: [1, 0.5, 0.5, 0.5, 0.5, 1, 1],
  8: [1, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 1],
  9: [1, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5],
};

/**
 * Pure Daily To-Do raw star calculator (steps of 0.5, capped at 5.0).
 */
export function calculateTodoRawStars(
  totalTasks: number,
  completedTasks: number
): number {
  const total = Math.max(0, Math.floor(totalTasks));
  const done = Math.min(total, Math.max(0, Math.floor(completedTasks)));
  if (total === 0 || done === 0) return 0;

  if (total >= 10) {
    return Math.min(5, Math.floor((done * 10) / total) * 0.5);
  }

  const weights = TODO_STAR_WEIGHTS[total];
  if (!weights) return 0;
  let sum = 0;
  for (let i = 0; i < done; i += 1) {
    sum += weights[i] ?? 0;
  }
  // Normalize to clean 0.5 increments
  return Math.min(5, Math.round(sum * 2) / 2);
}

export function calculateDailyTasksRawStars(tasks: DailyTask[]): {
  rawStars: number;
  maxPossibleStars: number;
  coreCount: number;
  isIfFreeOnlyDay: boolean;
} {
  if (tasks.length === 0) {
    return {
      rawStars: 0,
      maxPossibleStars: 0,
      coreCount: 0,
      isIfFreeOnlyDay: false,
    };
  }

  const coreTasks: DailyTask[] = [];
  const ifFreeTasks: DailyTask[] = [];
  for (const task of tasks) {
    if (getTaskPriority(task) === "eliminate") {
      ifFreeTasks.push(task);
    } else {
      coreTasks.push(task);
    }
  }

  if (coreTasks.length > 0) {
    const completedCoreCount = coreTasks.filter((t) => t.completed).length;
    return {
      rawStars: calculateTodoRawStars(coreTasks.length, completedCoreCount),
      maxPossibleStars: calculateTodoRawStars(coreTasks.length, coreTasks.length),
      coreCount: coreTasks.length,
      isIfFreeOnlyDay: false,
    };
  }

  // #IfFree-only day: capped at 1★ max regardless of task count
  const completedIfFreeCount = ifFreeTasks.filter((t) => t.completed).length;
  return {
    rawStars: completedIfFreeCount >= 1 ? 1 : 0,
    maxPossibleStars: 1,
    coreCount: 0,
    isIfFreeOnlyDay: true,
  };
}

export function getTodoStarStatus(
  tasks: DailyTask[],
  bankedHalfStar: 0 | 0.5 = 0
): {
  totalTasks: number;
  completedTasks: number;
  coreCount: number;
  isIfFreeOnlyDay: boolean;
  rawStars: number;
  combinedStars: number;
  unclampedCombined: number;
  effectiveWholeStars: 0 | 1 | 2 | 3 | 4 | 5;
  pendingCarryoverHalfStar: 0 | 0.5;
  maxPossibleRawStars: number;
} {
  const totalTasks = tasks.length;
  const completedTasks = tasks.filter((t) => t.completed).length;
  const rawInfo = calculateDailyTasksRawStars(tasks);
  const rawStars = rawInfo.rawStars;
  const maxPossibleRawStars = rawInfo.maxPossibleStars;
  const safeBanked: 0 | 0.5 = bankedHalfStar === 0.5 ? 0.5 : 0;
  const unclampedCombined = Math.round((safeBanked + rawStars) * 2) / 2;
  const combinedStars = Math.min(5, unclampedCombined);
  const effectiveWholeStars = Math.min(
    5,
    Math.floor(unclampedCombined)
  ) as 0 | 1 | 2 | 3 | 4 | 5;
  const pendingCarryoverHalfStar: 0 | 0.5 =
    Math.round(unclampedCombined * 2) % 2 === 1 ? 0.5 : 0;

  return {
    totalTasks,
    completedTasks,
    coreCount: rawInfo.coreCount,
    isIfFreeOnlyDay: rawInfo.isIfFreeOnlyDay,
    rawStars,
    combinedStars,
    unclampedCombined,
    effectiveWholeStars,
    pendingCarryoverHalfStar,
    maxPossibleRawStars,
  };
}

export function getTaskCompletionStatus(
  completedSessions: number,
  estimatedSessions: number
): TaskCompletionStatus {
  const done = Math.max(0, Math.floor(completedSessions));
  const est = Math.max(1, Math.floor(estimatedSessions));
  if (done < est) return "early";
  if (done === est) return "on-target";
  return "overtime";
}

export const NEXT_TASK_PRIORITY: Record<TaskPriority, TaskPriority> = {
  do: "schedule",
  schedule: "delegate",
  delegate: "eliminate",
  eliminate: "do",
};

export function getTaskPriority(
  task: Pick<DailyTask, "priority">
): TaskPriority {
  if (
    task.priority === "do" ||
    task.priority === "schedule" ||
    task.priority === "delegate" ||
    task.priority === "eliminate"
  ) {
    return task.priority;
  }
  return "schedule";
}

let uidCounter = 0;
export function createId(prefix: string): string {
  uidCounter += 1;
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${uidCounter}_${rand}`;
}

export function getEffectiveNow(
  state: Pick<GameState, "dev">,
  realNow: number = Date.now()
): number {
  return realNow + state.dev.simulatedDayOffset * DAY_MS;
}

export function formatDateKey(timestamp: number): string {
  const date = new Date(timestamp);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function daysBetweenDateKeys(a: string, b: string): number {
  const [ay, am, ad] = a.split("-").map(Number);
  const [by, bm, bd] = b.split("-").map(Number);
  const utcA = Date.UTC(ay, (am || 1) - 1, ad || 1);
  const utcB = Date.UTC(by, (bm || 1) - 1, bd || 1);
  return Math.round((utcB - utcA) / DAY_MS);
}

export function createEmptyDailyLog(date: string): DailyLog {
  return {
    date,
    generalExpEarned: 0,
    seasonExpEarned: 0,
    focusedMinutes: 0,
    pomodoroSessions: 0,
    pomodoroStreakDone: false,
    tasksStreakDone: false,
    studyStars: 0,
    studyStreakDone: false,
    todoRawStars: 0,
  };
}

export function getOrCreateDailyLog(
  state: GameState,
  dateKey: string
): DailyLog {
  return state.dailyHistory[dateKey] ?? createEmptyDailyLog(dateKey);
}

export function getDisplayStreak(
  streak: StreakState,
  todayKey: string
): number {
  if (!streak.lastCompletedDate) return 0;
  const diff = daysBetweenDateKeys(streak.lastCompletedDate, todayKey);
  if (diff === 0 || diff === 1) return streak.current;
  return 0;
}

export function recordStreakCompletion(
  streak: StreakState,
  todayKey: string
): StreakState {
  if (streak.lastCompletedDate === todayKey) {
    return streak;
  }
  const diff = streak.lastCompletedDate
    ? daysBetweenDateKeys(streak.lastCompletedDate, todayKey)
    : Infinity;
  const nextCurrent = diff === 1 ? streak.current + 1 : 1;
  return {
    current: nextCurrent,
    best: Math.max(streak.best, nextCurrent),
    lastCompletedDate: todayKey,
  };
}

export function createInitialGameState(now: number = Date.now()): GameState {
  const todayKey = formatDateKey(now);
  return {
    version: 1,
    profile: {
      username: "Wanderer",
      createdAt: now,
    },
    general: {
      level: 1,
      exp: 0,
      boost: 0,
      allTimeExp: 0,
    },
    season: {
      number: 1,
      level: 1,
      exp: 0,
      totalExp: 0,
      startTimestamp: now,
    },
    bankedMinutes: 0,
    bankedHalfStar: 0,
    halfStarRolloverDate: todayKey,
    streaks: {
      pomodoro: { current: 0, best: 0, lastCompletedDate: null },
      tasks: { current: 0, best: 0, lastCompletedDate: null },
      studyHub: { current: 0, best: 0, lastCompletedDate: null },
    },
    tasksByDate: {},
    dailyHistory: {
      [todayKey]: createEmptyDailyLog(todayKey),
    },
    unopenedCrates: [],
    inventory: {
      [STARTER_ITEM_IDS.titleId]: {
        itemId: STARTER_ITEM_IDS.titleId,
        count: 1,
        unlockedAt: now,
      },
      [STARTER_ITEM_IDS.frameId]: {
        itemId: STARTER_ITEM_IDS.frameId,
        count: 1,
        unlockedAt: now,
      },
      [STARTER_ITEM_IDS.nameColorId]: {
        itemId: STARTER_ITEM_IDS.nameColorId,
        count: 1,
        unlockedAt: now,
      },
    },
    itemCounts: {
      [STARTER_ITEM_IDS.titleId]: 1,
      [STARTER_ITEM_IDS.frameId]: 1,
      [STARTER_ITEM_IDS.nameColorId]: 1,
    },
    equipped: {
      titleId: STARTER_ITEM_IDS.titleId,
      frameId: STARTER_ITEM_IDS.frameId,
      nameColorId: STARTER_ITEM_IDS.nameColorId,
    },
    dev: {
      simulatedDayOffset: 0,
    },
  };
}

export function syncSeasonAndStreaks(
  state: GameState,
  realNow: number = Date.now()
): { state: GameState; seasonReset: boolean } {
  const effectiveNow = getEffectiveNow(state, realNow);
  const todayKey = formatDateKey(effectiveNow);
  let seasonReset = false;
  let nextSeason = state.season;

  if (effectiveNow >= state.season.startTimestamp + SEASON_DURATION_MS) {
    const elapsed = effectiveNow - state.season.startTimestamp;
    const cyclesPassed = Math.floor(elapsed / SEASON_DURATION_MS);
    nextSeason = {
      number: state.season.number + cyclesPassed,
      level: 1,
      exp: 0,
      totalExp: 0,
      startTimestamp: state.season.startTimestamp + cyclesPassed * SEASON_DURATION_MS,
    };
    seasonReset = true;
  }

  const nextPomodoroCurrent = getDisplayStreak(state.streaks.pomodoro, todayKey);
  const nextTasksCurrent = getDisplayStreak(state.streaks.tasks, todayKey);
  const nextStudyCurrent = getDisplayStreak(state.streaks.studyHub, todayKey);

  const streaksChanged =
    nextPomodoroCurrent !== state.streaks.pomodoro.current ||
    nextTasksCurrent !== state.streaks.tasks.current ||
    nextStudyCurrent !== state.streaks.studyHub.current;

  const hasTodayLog = Boolean(state.dailyHistory[todayKey]);

  // Normalize legacy tasks missing Eisenhower priority -> "schedule"
  let tasksNormalized = false;
  let nextTasksByDate = state.tasksByDate;
  for (const [dateKey, list] of Object.entries(state.tasksByDate)) {
    if (!Array.isArray(list)) continue;
    const needsNorm = list.some(
      (t) =>
        t.priority !== "do" &&
        t.priority !== "schedule" &&
        t.priority !== "delegate" &&
        t.priority !== "eliminate"
    );
    if (needsNorm) {
      if (!tasksNormalized) {
        nextTasksByDate = { ...state.tasksByDate };
        tasksNormalized = true;
      }
      nextTasksByDate[dateKey] = list.map((t) => ({
        ...t,
        priority: getTaskPriority(t),
      }));
    }
  }

  // Half-star rollover when calendar date advances
  const currentBanked: 0 | 0.5 = state.bankedHalfStar === 0.5 ? 0.5 : 0;
  let nextBankedHalfStar: 0 | 0.5 = currentBanked;
  let nextRolloverDate: string = state.halfStarRolloverDate ?? todayKey;
  let halfStarChanged = state.bankedHalfStar === undefined || !state.halfStarRolloverDate;

  if (state.halfStarRolloverDate && state.halfStarRolloverDate !== todayKey) {
    const prevRaw =
      state.dailyHistory[state.halfStarRolloverDate]?.todoRawStars ?? 0;
    const prevCombined = Math.round((currentBanked + prevRaw) * 2) / 2;
    nextBankedHalfStar = Math.round(prevCombined * 2) % 2 === 1 ? 0.5 : 0;
    nextRolloverDate = todayKey;
    halfStarChanged = true;
  }

  // Hydrate & normalize itemCounts from inventory (defaulting legacy owned items to 1, capped at MAX_ITEM_STACK)
  let itemCountsChanged = !state.itemCounts;
  const nextItemCounts: Record<string, number> = state.itemCounts
    ? { ...state.itemCounts }
    : {};
  for (const [itemId, entry] of Object.entries(state.inventory)) {
    if (!entry) continue;
    const desired = Math.min(
      MAX_ITEM_STACK,
      Math.max(1, Math.floor(Math.max(entry.count || 1, nextItemCounts[itemId] || 1)))
    );
    if (nextItemCounts[itemId] !== desired) {
      nextItemCounts[itemId] = desired;
      itemCountsChanged = true;
    }
  }

  if (
    !seasonReset &&
    !streaksChanged &&
    hasTodayLog &&
    !halfStarChanged &&
    !tasksNormalized &&
    !itemCountsChanged
  ) {
    return { state, seasonReset: false };
  }

  return {
    seasonReset,
    state: {
      ...state,
      season: nextSeason,
      bankedHalfStar: nextBankedHalfStar,
      halfStarRolloverDate: nextRolloverDate,
      tasksByDate: nextTasksByDate,
      itemCounts: nextItemCounts,
      streaks: streaksChanged
        ? {
            pomodoro: {
              ...state.streaks.pomodoro,
              current: nextPomodoroCurrent,
            },
            tasks: {
              ...state.streaks.tasks,
              current: nextTasksCurrent,
            },
            studyHub: {
              ...state.streaks.studyHub,
              current: nextStudyCurrent,
            },
          }
        : state.streaks,
      dailyHistory: hasTodayLog
        ? state.dailyHistory
        : {
            ...state.dailyHistory,
            [todayKey]: createEmptyDailyLog(todayKey),
          },
    },
  };
}

export function getSeasonCountdown(
  seasonStartTimestamp: number,
  effectiveNow: number
): {
  remainingMs: number;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  formatted: string;
} {
  const end = seasonStartTimestamp + SEASON_DURATION_MS;
  const remainingMs = Math.max(0, end - effectiveNow);
  const totalSeconds = Math.floor(remainingMs / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const formatted = `${days}d ${String(hours).padStart(2, "0")}h ${String(
    minutes
  ).padStart(2, "0")}m ${String(seconds).padStart(2, "0")}s`;
  return { remainingMs, days, hours, minutes, seconds, formatted };
}

export function awardGeneralExp(
  inputState: GameState,
  requestedGeneralExp: number,
  realNow: number = Date.now(),
  options: { bypassDailyCap?: boolean } = {}
): { state: GameState; summary: ExpGrantSummary } {
  const { state } = syncSeasonAndStreaks(inputState, realNow);
  const effectiveNow = getEffectiveNow(state, realNow);
  const todayKey = formatDateKey(effectiveNow);
  const todayLog = getOrCreateDailyLog(state, todayKey);

  const safeRequested = Math.max(0, Math.floor(requestedGeneralExp));
  const remainingCap = options.bypassDailyCap
    ? safeRequested
    : Math.max(0, DAILY_GENERAL_EXP_CAP - todayLog.generalExpEarned);
  const grantedGeneralExp = Math.min(safeRequested, remainingCap);
  const grantedSeasonExp = grantedGeneralExp * SEASON_EXP_MULTIPLIER;
  const capped = !options.bypassDailyCap && grantedGeneralExp < safeRequested;

  // General Level & Boost Prestige (1,000 EXP per cycle -> reset to Lv 1 + Boost +1)
  const prevCycleExp =
    (state.general.level - 1) * EXP_PER_LEVEL + state.general.exp;
  let newCycleExp = prevCycleExp + grantedGeneralExp;
  let boostsGained = 0;

  while (newCycleExp >= EXP_PER_PRESTIGE) {
    newCycleExp -= EXP_PER_PRESTIGE;
    boostsGained += 1;
  }

  const newGeneralLevel = 1 + Math.floor(newCycleExp / EXP_PER_LEVEL);
  const newGeneralExp = newCycleExp % EXP_PER_LEVEL;
  const generalLevelsGained =
    boostsGained * MAX_LEVEL + (newGeneralLevel - state.general.level);

  // Weekly Season Level (2x EXP, max Lv 100, crates on every level-up)
  const prevSeasonLevel = state.season.level;
  const prevSeasonCycleExp =
    (state.season.level - 1) * EXP_PER_LEVEL + state.season.exp;
  const newSeasonCycleExp = prevSeasonCycleExp + grantedSeasonExp;
  const rawSeasonLevel = 1 + Math.floor(newSeasonCycleExp / EXP_PER_LEVEL);
  const newSeasonLevel = Math.min(MAX_LEVEL, rawSeasonLevel);
  const newSeasonExp =
    newSeasonLevel >= MAX_LEVEL
      ? Math.min(EXP_PER_LEVEL, newSeasonCycleExp - (MAX_LEVEL - 1) * EXP_PER_LEVEL)
      : newSeasonCycleExp % EXP_PER_LEVEL;
  const seasonLevelsGained = Math.max(0, newSeasonLevel - prevSeasonLevel);

  const cratesEarned: Crate[] = [];
  for (let lvl = prevSeasonLevel + 1; lvl <= newSeasonLevel; lvl += 1) {
    cratesEarned.push({
      id: createId(MILESTONE_LEVELS.has(lvl) ? "golden" : "crate"),
      type: MILESTONE_LEVELS.has(lvl) ? "golden" : "normal",
      sourceLevel: lvl,
      earnedAt: effectiveNow,
    });
  }

  const updatedLog: DailyLog = {
    ...todayLog,
    generalExpEarned: options.bypassDailyCap
      ? todayLog.generalExpEarned
      : todayLog.generalExpEarned + grantedGeneralExp,
    seasonExpEarned: options.bypassDailyCap
      ? todayLog.seasonExpEarned
      : todayLog.seasonExpEarned + grantedSeasonExp,
  };

  const nextState: GameState = {
    ...state,
    general: {
      level: newGeneralLevel,
      exp: newGeneralExp,
      boost: state.general.boost + boostsGained,
      allTimeExp: state.general.allTimeExp + grantedGeneralExp,
    },
    season: {
      ...state.season,
      level: newSeasonLevel,
      exp: newSeasonExp,
      totalExp: state.season.totalExp + grantedSeasonExp,
    },
    dailyHistory: {
      ...state.dailyHistory,
      [todayKey]: updatedLog,
    },
    unopenedCrates:
      cratesEarned.length > 0
        ? [...state.unopenedCrates, ...cratesEarned]
        : state.unopenedCrates,
  };

  return {
    state: nextState,
    summary: {
      requestedGeneralExp: safeRequested,
      grantedGeneralExp,
      grantedSeasonExp,
      capped,
      generalLevelsGained,
      boostsGained,
      seasonLevelsGained,
      cratesEarned,
    },
  };
}

export function completePomodoroSession(
  inputState: GameState,
  focusedMinutes: number = DEFAULT_FOCUS_MINUTES,
  realNow: number = Date.now(),
  linkedTaskId: string | null = null
): {
  state: GameState;
  summary: ExpGrantSummary;
  streakAwarded: boolean;
  studyExpRequested: number;
  newBankedMinutes: number;
  incrementedTaskTitle: string | null;
} {
  const { state } = syncSeasonAndStreaks(inputState, realNow);
  const effectiveNow = getEffectiveNow(state, realNow);
  const todayKey = formatDateKey(effectiveNow);
  const todayLog = getOrCreateDailyLog(state, todayKey);

  const safeMinutes = clampFocusMinutes(focusedMinutes);
  const totalMinutes = state.bankedMinutes + safeMinutes;
  const studyExpRequested = Math.floor(totalMinutes / 10);
  const newBankedMinutes = totalMinutes % 10;

  let streakAwarded = false;
  let nextPomodoroStreak = state.streaks.pomodoro;
  if (!todayLog.pomodoroStreakDone && safeMinutes >= MIN_FOCUS_MINUTES) {
    streakAwarded = true;
    nextPomodoroStreak = recordStreakCompletion(state.streaks.pomodoro, todayKey);
  }

  const streakExpRequested = streakAwarded ? 10 : 0;
  const totalRequested = streakExpRequested + studyExpRequested;

  // Increment linked To-Do task's completedSessions (never force-locked at estimate)
  let incrementedTaskTitle: string | null = null;
  let nextTasksByDate = state.tasksByDate;
  if (linkedTaskId) {
    const existingTasks = state.tasksByDate[todayKey] ?? [];
    const targetExists = existingTasks.some((t) => t.id === linkedTaskId);
    if (targetExists) {
      nextTasksByDate = {
        ...state.tasksByDate,
        [todayKey]: existingTasks.map((t) => {
          if (t.id !== linkedTaskId) return t;
          incrementedTaskTitle = t.title;
          return {
            ...t,
            completedSessions: (t.completedSessions ?? 0) + 1,
          };
        }),
      };
    }
  }

  const preAwardState: GameState = {
    ...state,
    bankedMinutes: newBankedMinutes,
    tasksByDate: nextTasksByDate,
    streaks: {
      ...state.streaks,
      pomodoro: nextPomodoroStreak,
    },
    dailyHistory: {
      ...state.dailyHistory,
      [todayKey]: {
        ...todayLog,
        focusedMinutes: todayLog.focusedMinutes + safeMinutes,
        pomodoroSessions: todayLog.pomodoroSessions + 1,
        pomodoroStreakDone: todayLog.pomodoroStreakDone || streakAwarded,
      },
    },
  };

  const { state: awardedState, summary } = awardGeneralExp(
    preAwardState,
    totalRequested,
    realNow
  );

  return {
    state: awardedState,
    summary,
    streakAwarded,
    studyExpRequested,
    newBankedMinutes,
    incrementedTaskTitle,
  };
}

export function checkAndLockDailyTasksStreak(
  inputState: GameState,
  realNow: number = Date.now()
): {
  state: GameState;
  summary: ExpGrantSummary | null;
  streakLockedNow: boolean;
} {
  const { state } = syncSeasonAndStreaks(inputState, realNow);
  const effectiveNow = getEffectiveNow(state, realNow);
  const todayKey = formatDateKey(effectiveNow);
  const todayLog = getOrCreateDailyLog(state, todayKey);
  const todayTasks = state.tasksByDate[todayKey] ?? [];

  const allCompleted =
    todayTasks.length >= 1 && todayTasks.every((task) => task.completed);

  if (!allCompleted || todayLog.tasksStreakDone) {
    return { state, summary: null, streakLockedNow: false };
  }

  const nextTasksStreak = recordStreakCompletion(state.streaks.tasks, todayKey);
  const preAwardState: GameState = {
    ...state,
    streaks: {
      ...state.streaks,
      tasks: nextTasksStreak,
    },
    dailyHistory: {
      ...state.dailyHistory,
      [todayKey]: {
        ...todayLog,
        tasksStreakDone: true,
      },
    },
  };

  const { state: awardedState, summary } = awardGeneralExp(
    preAwardState,
    10,
    realNow
  );
  return {
    state: awardedState,
    summary,
    streakLockedNow: true,
  };
}

export function applyStudyHubStars(
  inputState: GameState,
  stars: 1 | 2 | 3 | 4 | 5,
  realNow: number = Date.now()
): {
  state: GameState;
  summary: ExpGrantSummary | null;
  deltaRequested: number;
  streakAwarded: boolean;
} {
  const { state } = syncSeasonAndStreaks(inputState, realNow);
  const effectiveNow = getEffectiveNow(state, realNow);
  const todayKey = formatDateKey(effectiveNow);
  const todayLog = getOrCreateDailyLog(state, todayKey);

  if (stars <= todayLog.studyStars) {
    return { state, summary: null, deltaRequested: 0, streakAwarded: false };
  }

  const prevReward = STUDY_STAR_EXP[todayLog.studyStars] ?? 0;
  const nextReward = STUDY_STAR_EXP[stars] ?? 0;
  const deltaRequested = Math.max(0, nextReward - prevReward);
  const streakAwarded = !todayLog.studyStreakDone;

  const preAwardState: GameState = {
    ...state,
    streaks: {
      ...state.streaks,
      studyHub: streakAwarded
        ? recordStreakCompletion(state.streaks.studyHub, todayKey)
        : state.streaks.studyHub,
    },
    dailyHistory: {
      ...state.dailyHistory,
      [todayKey]: {
        ...todayLog,
        studyStars: stars,
        studyStreakDone: true,
      },
    },
  };

  const { state: awardedState, summary } = awardGeneralExp(
    preAwardState,
    deltaRequested,
    realNow
  );
  return {
    state: awardedState,
    summary,
    deltaRequested,
    streakAwarded,
  };
}

/**
 * Computes today's Daily To-Do raw stars + banked half-star carryover,
 * writes today's todoRawStars, and upgrades rewarded whole stars strictly
 * monotonically (anti-cheat: never double-grants or revokes earned EXP).
 */
export function syncTodoStarsForToday(
  inputState: GameState,
  realNow: number = Date.now()
): {
  state: GameState;
  summary: ExpGrantSummary | null;
  newStarTier: number;
  streakAwarded: boolean;
  rawStars: number;
  combinedStars: number;
} {
  const { state } = syncSeasonAndStreaks(inputState, realNow);
  const effectiveNow = getEffectiveNow(state, realNow);
  const todayKey = formatDateKey(effectiveNow);
  const todayLog = getOrCreateDailyLog(state, todayKey);
  const todayTasks = state.tasksByDate[todayKey] ?? [];

  const status = getTodoStarStatus(todayTasks, state.bankedHalfStar ?? 0);

  const stateWithRaw: GameState = {
    ...state,
    dailyHistory: {
      ...state.dailyHistory,
      [todayKey]: {
        ...todayLog,
        todoRawStars: status.rawStars,
      },
    },
  };

  if (
    status.effectiveWholeStars > todayLog.studyStars &&
    status.effectiveWholeStars >= 1
  ) {
    const res = applyStudyHubStars(
      stateWithRaw,
      status.effectiveWholeStars as 1 | 2 | 3 | 4 | 5,
      realNow
    );
    return {
      state: res.state,
      summary: res.summary,
      newStarTier: status.effectiveWholeStars,
      streakAwarded: res.streakAwarded,
      rawStars: status.rawStars,
      combinedStars: status.combinedStars,
    };
  }

  return {
    state: stateWithRaw,
    summary: null,
    newStarTier: todayLog.studyStars,
    streakAwarded: false,
    rawStars: status.rawStars,
    combinedStars: status.combinedStars,
  };
}

function rollCrateRarity(
  type: Crate["type"],
  rng: () => number
): Rarity {
  const roll = rng() * 100;
  if (type === "golden") {
    return roll < RARITY_CONFIG.legendary.goldenWeight ? "legendary" : "epic";
  }
  const legendCutoff = RARITY_CONFIG.legendary.normalWeight; // 3
  const epicCutoff = legendCutoff + RARITY_CONFIG.epic.normalWeight; // 15
  const rareCutoff = epicCutoff + RARITY_CONFIG.rare.normalWeight; // 40
  if (roll < legendCutoff) return "legendary";
  if (roll < epicCutoff) return "epic";
  if (roll < rareCutoff) return "rare";
  return "common";
}

export function openCrate(
  state: GameState,
  crateId?: string,
  rng: () => number = Math.random,
  realNow: number = Date.now()
): { state: GameState; drop: CrateDropResult | null } {
  if (state.unopenedCrates.length === 0) {
    return { state, drop: null };
  }

  const targetIndex = crateId
    ? state.unopenedCrates.findIndex((c) => c.id === crateId)
    : 0;
  if (targetIndex < 0) {
    return { state, drop: null };
  }

  const crate = state.unopenedCrates[targetIndex];
  const remainingCrates = [
    ...state.unopenedCrates.slice(0, targetIndex),
    ...state.unopenedCrates.slice(targetIndex + 1),
  ];

  const rarity = rollCrateRarity(crate.type, rng);
  // Strictly exclude all exclusive/prestige cosmetics from crate drops
  const pool = getCrateDropPool(rarity);
  const unownedPool = pool.filter((item) => !state.inventory[item.id]);
  const pickFrom = unownedPool.length > 0 ? unownedPool : pool;
  const chosenIndex = Math.min(
    pickFrom.length - 1,
    Math.floor(rng() * pickFrom.length)
  );
  const item = pickFrom[chosenIndex] ?? ITEMS_CATALOG.find((i) => !i.exclusive)!;

  const existing = state.inventory[item.id];
  const isDuplicate = Boolean(existing);
  const previousCount = getItemCopyCount(state, item.id);
  const previousTier: EvolutionTier | null = isDuplicate
    ? getCosmeticEvolutionTier(previousCount)
    : null;
  const isMaxOverflow = previousCount >= MAX_ITEM_STACK;
  const newCount = isMaxOverflow
    ? MAX_ITEM_STACK
    : Math.min(MAX_ITEM_STACK, previousCount + 1);
  const newTier = getCosmeticEvolutionTier(newCount);
  const tierUpgraded =
    !item.exclusive &&
    previousTier !== null &&
    newTier > previousTier;
  const effectiveNow = getEffectiveNow(state, realNow);

  let nextState: GameState = {
    ...state,
    unopenedCrates: remainingCrates,
    inventory: {
      ...state.inventory,
      [item.id]: {
        itemId: item.id,
        count: newCount,
        unlockedAt: existing ? existing.unlockedAt : effectiveNow,
      },
    },
    itemCounts: {
      ...(state.itemCounts ?? {}),
      [item.id]: newCount,
    },
  };

  let overflowBonusExp = 0;
  if (isMaxOverflow) {
    const bonusRequested = getOverflowDuplicateExp(item.rarity);
    const awarded = awardGeneralExp(nextState, bonusRequested, realNow);
    nextState = awarded.state;
    overflowBonusExp = awarded.summary.grantedGeneralExp;
  }

  return {
    state: nextState,
    drop: {
      crate,
      item,
      isDuplicate,
      previousCount,
      newCount,
      previousTier,
      newTier,
      tierUpgraded,
      isMaxOverflow,
      overflowBonusExp,
    },
  };
}

export function openAllCrates(
  inputState: GameState,
  rng: () => number = Math.random,
  realNow: number = Date.now()
): { state: GameState; drops: CrateDropResult[] } {
  let current = inputState;
  const drops: CrateDropResult[] = [];
  const targetCrateIds = inputState.unopenedCrates.map((c) => c.id);

  for (const crateId of targetCrateIds) {
    const result = openCrate(current, crateId, rng, realNow);
    if (!result.drop) continue;
    current = result.state;
    drops.push(result.drop);
  }

  return { state: current, drops };
}

export function equipItem(
  state: GameState,
  itemId: string | null,
  slot: ItemSlot,
  badges: AccountBadges = DEFAULT_ACCOUNT_BADGES
): GameState {
  if (itemId !== null) {
    const item = getItemById(itemId);
    if (
      !item ||
      item.slot !== slot ||
      !isItemUnlocked(item, state.inventory, badges)
    ) {
      return state;
    }
  }
  return {
    ...state,
    equipped: {
      ...state.equipped,
      titleId: slot === "title" ? itemId : state.equipped.titleId,
      frameId: slot === "frame" ? itemId : state.equipped.frameId,
      nameColorId: slot === "nameColor" ? itemId : state.equipped.nameColorId,
    },
  };
}

export function simulateNextDay(
  state: GameState,
  realNow: number = Date.now()
): { state: GameState; seasonReset: boolean; newDateKey: string } {
  const advanced: GameState = {
    ...state,
    dev: {
      ...state.dev,
      simulatedDayOffset: state.dev.simulatedDayOffset + 1,
    },
  };
  const { state: synced, seasonReset } = syncSeasonAndStreaks(advanced, realNow);
  const effectiveNow = getEffectiveNow(synced, realNow);
  const newDateKey = formatDateKey(effectiveNow);
  return {
    state: synced,
    seasonReset,
    newDateKey,
  };
}
