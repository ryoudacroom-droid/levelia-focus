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
  ExpGrantSummary,
  GameState,
  ItemSlot,
  Rarity,
  StreakState,
} from "@/types/game";

export const EXP_PER_LEVEL = 10;
export const MAX_LEVEL = 100;
export const EXP_PER_PRESTIGE = MAX_LEVEL * EXP_PER_LEVEL; // 1,000
export const DAILY_GENERAL_EXP_CAP = 100;
export const SEASON_EXP_MULTIPLIER = 2;
export const SEASON_DURATION_MS = 7 * 24 * 60 * 60 * 1000;
export const DAY_MS = 24 * 60 * 60 * 1000;

export const MILESTONE_LEVELS = new Set<number>([25, 50, 75, 100]);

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

  if (!seasonReset && !streaksChanged && hasTodayLog) {
    return { state, seasonReset: false };
  }

  return {
    seasonReset,
    state: {
      ...state,
      season: nextSeason,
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
  realNow: number = Date.now()
): {
  state: GameState;
  summary: ExpGrantSummary;
  streakAwarded: boolean;
  studyExpRequested: number;
  newBankedMinutes: number;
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

  const preAwardState: GameState = {
    ...state,
    bankedMinutes: newBankedMinutes,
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
  const effectiveNow = getEffectiveNow(state, realNow);

  const nextState: GameState = {
    ...state,
    unopenedCrates: remainingCrates,
    inventory: {
      ...state.inventory,
      [item.id]: {
        itemId: item.id,
        count: existing ? existing.count + 1 : 1,
        unlockedAt: existing ? existing.unlockedAt : effectiveNow,
      },
    },
  };

  return {
    state: nextState,
    drop: {
      crate,
      item,
      isDuplicate,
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

  while (current.unopenedCrates.length > 0) {
    const result = openCrate(current, undefined, rng, realNow);
    if (!result.drop) break;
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
