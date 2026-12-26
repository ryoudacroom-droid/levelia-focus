import type {
  FocusPointsDailyLedger,
  FocusPointsWeeklyLedger,
  GameState,
  StudyRewardRegistry,
} from "@/types/game";

// ── Focus Points Constants & Exact Caps ──────────────────────────────────────
export function rewardCount(value: number | undefined, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? Math.floor(value)
    : fallback;
}

export const POMODORO_MINUTES_PER_POINT = 5;
export const POMODORO_BONUS_MIN_MINUTES = 25;
export const POMODORO_BONUS_POINTS = 10;
export const POMODORO_MAX_BONUS_SESSIONS = 3;
export const POMODORO_DAILY_POINTS_CAP = 100;

// Phase 5 — Study Focus Points Economy 2.0
export const STUDY_HUB_PLANNING_NORMAL_POINTS = 10;
export const STUDY_HUB_PLANNING_LARGE_POINTS = 20;
export const STUDY_HUB_PLANNING_CAP = 20;

export const STUDY_HUB_COMPLETION_NORMAL_POINTS = 15;
export const STUDY_HUB_COMPLETION_LARGE_POINTS = 30;
export const STUDY_HUB_COMPLETION_CAP = 30;

export const STUDY_HUB_LARGE_PAGE_THRESHOLD = 21;
export const STUDY_HUB_LARGE_QUESTION_THRESHOLD = 41;

export const STUDY_HUB_BASE_CAP = 50; // 20 Planning + 30 Completion (inside 200 global base cap)
export const STUDY_HUB_OVERLIMIT_CAP = 10; // Independent Extra Effort Bonus (replaces legacy +5)

export const STUDY_EFFORT_UNITS_PER_PAGE = 2;
export const STUDY_EFFORT_UNITS_PER_QUESTION = 1;
export const STUDY_EFFORT_UNITS_PER_POINT = 20;

// Legacy aliases kept solely for backward compatibility of external imports
export const STUDY_HUB_UPLOAD_POINTS = STUDY_HUB_PLANNING_NORMAL_POINTS;
export const STUDY_HUB_COMPLETE_POINTS = STUDY_HUB_COMPLETION_NORMAL_POINTS;

export const DAILY_5STAR_BONUS_POINTS = 50;
export const DAILY_BASE_POINTS_CAP = 200;
export const DAILY_TRUE_POINTS_CAP = 210; // 200 base + 10 independent Study Extra Effort Bonus

export const WEEKLY_STREAK_MIN_DAYS = 7;
export const WEEKLY_STREAK_TRACK_POINTS = 50;
export const WEEKLY_SEASON_COMPLETION_POINTS = 75;

export const CRATE_FOCUS_POINTS: Record<1 | 2 | 3, number> = {
  1: 2,
  2: 4,
  3: 7,
};

export const GENERAL_LEVEL_UP_FP = 1;
export const CHARACTER_BOOST_FP = 10;
export const GENERAL_LEVELS_PER_CYCLE = 99; // Lv. 2 -> Lv. 100

/**
 * Pure monotonic Focus Points delta calculator for General Level-Ups (+1 FP per
 * level in 2..100, repeating every cycle reset) and Character Boost unlock/level-ups
 * (+10 FP each).
 */
export function computeProgressionFpDelta(params: {
  prevCycle: number;
  prevLevel: number;
  prevBoostRewarded: number;
  nextCycle: number;
  nextLevel: number;
}): {
  levelFp: number;
  boostFp: number;
  nextRewardedCycle: number;
  nextRewardedLevel: number;
  nextRewardedBoost: number;
} {
  const safePrevCycle = rewardCount(params.prevCycle);
  const safePrevLevel = Math.max(1, Math.min(100, rewardCount(params.prevLevel, 1)));
  const safePrevBoost = rewardCount(params.prevBoostRewarded);
  const safeNextCycle = rewardCount(params.nextCycle);
  const safeNextLevel = Math.max(1, Math.min(100, rewardCount(params.nextLevel, 1)));

  const prevCumLevels = safePrevCycle * GENERAL_LEVELS_PER_CYCLE + (safePrevLevel - 1);
  const nextCumLevels = safeNextCycle * GENERAL_LEVELS_PER_CYCLE + (safeNextLevel - 1);
  const levelDelta = Math.max(0, nextCumLevels - prevCumLevels);
  const levelFp = levelDelta * GENERAL_LEVEL_UP_FP;

  const boostDelta = Math.max(0, safeNextCycle - safePrevBoost);
  const boostFp = boostDelta * CHARACTER_BOOST_FP;

  return {
    levelFp,
    boostFp,
    nextRewardedCycle: levelDelta > 0 ? safeNextCycle : safePrevCycle,
    nextRewardedLevel: levelDelta > 0 ? safeNextLevel : safePrevLevel,
    nextRewardedBoost: Math.max(safePrevBoost, safeNextCycle),
  };
}

export type StudyHubPointsEvent =
  | "upload_study"
  | "upload_mcq"
  | "complete_study"
  | "complete_mcq";

export type AchievementCategory = "active_days" | "pomodoros" | "tasks";

export interface AchievementDefinition {
  id: string;
  category: AchievementCategory;
  target: number;
  points: number;
  titleEn: string;
  titleAr: string;
  descEn: string;
  descAr: string;
}

export const ACHIEVEMENTS_CATALOG: readonly AchievementDefinition[] = [
  // Active Days (Non-Consecutive distinct active days)
  { id: "days_7", category: "active_days", target: 7, points: 50, titleEn: "First Week Active", titleAr: "أسبوع من النشاط", descEn: "Stay active on 7 distinct days", descAr: "سجّل نشاطاً في 7 أيام مختلفة" },
  { id: "days_30", category: "active_days", target: 30, points: 100, titleEn: "Monthly Habit", titleAr: "عادة الشهر", descEn: "Stay active on 30 distinct days", descAr: "سجّل نشاطاً في 30 يوماً مختلفاً" },
  { id: "days_90", category: "active_days", target: 90, points: 150, titleEn: "Quarter Dedicated", titleAr: "ثلاثة أشهر من الالتزام", descEn: "Stay active on 90 distinct days", descAr: "سجّل نشاطاً في 90 يوماً مختلفاً" },
  { id: "days_180", category: "active_days", target: 180, points: 200, titleEn: "Half-Year Scholar", titleAr: "نصف عام من الإنجاز", descEn: "Stay active on 180 distinct days", descAr: "سجّل نشاطاً في 180 يوماً مختلفاً" },
  { id: "days_365", category: "active_days", target: 365, points: 300, titleEn: "Year of Mastery", titleAr: "عام كامل من التفوق", descEn: "Stay active on 365 distinct days", descAr: "سجّل نشاطاً في 365 يوماً مختلفاً" },

  // Completed Pomodoro Sessions (cumulative)
  { id: "pomo_50", category: "pomodoros", target: 50, points: 50, titleEn: "50 Focus Sessions", titleAr: "50 جلسة تركيز", descEn: "Complete 50 Pomodoro sessions", descAr: "أكمل 50 جلسة بومودورو" },
  { id: "pomo_150", category: "pomodoros", target: 150, points: 100, titleEn: "150 Focus Sessions", titleAr: "150 جلسة تركيز", descEn: "Complete 150 Pomodoro sessions", descAr: "أكمل 150 جلسة بومودورو" },
  { id: "pomo_350", category: "pomodoros", target: 350, points: 150, titleEn: "350 Focus Sessions", titleAr: "350 جلسة تركيز", descEn: "Complete 350 Pomodoro sessions", descAr: "أكمل 350 جلسة بومودورو" },
  { id: "pomo_700", category: "pomodoros", target: 700, points: 200, titleEn: "700 Focus Sessions", titleAr: "700 جلسة تركيز", descEn: "Complete 700 Pomodoro sessions", descAr: "أكمل 700 جلسة بومودورو" },
  { id: "pomo_1200", category: "pomodoros", target: 1200, points: 300, titleEn: "1,200 Focus Sessions", titleAr: "1,200 جلسة تركيز", descEn: "Complete 1,200 Pomodoro sessions", descAr: "أكمل 1,200 جلسة بومودورو" },

  // Completed Self-Created Daily Tasks (cumulative)
  { id: "tasks_50", category: "tasks", target: 50, points: 50, titleEn: "50 Tasks Done", titleAr: "إنجاز 50 مهمة", descEn: "Complete 50 daily tasks", descAr: "أنجز 50 مهمة يومية" },
  { id: "tasks_150", category: "tasks", target: 150, points: 100, titleEn: "150 Tasks Done", titleAr: "إنجاز 150 مهمة", descEn: "Complete 150 daily tasks", descAr: "أنجز 150 مهمة يومية" },
  { id: "tasks_350", category: "tasks", target: 350, points: 150, titleEn: "350 Tasks Done", titleAr: "إنجاز 350 مهمة", descEn: "Complete 350 daily tasks", descAr: "أنجز 350 مهمة يومية" },
  { id: "tasks_700", category: "tasks", target: 700, points: 200, titleEn: "700 Tasks Done", titleAr: "إنجاز 700 مهمة", descEn: "Complete 700 daily tasks", descAr: "أنجز 700 مهمة يومية" },
  { id: "tasks_1200", category: "tasks", target: 1200, points: 300, titleEn: "1,200 Tasks Done", titleAr: "إنجاز 1,200 مهمة", descEn: "Complete 1,200 daily tasks", descAr: "أنجز 1,200 مهمة يومية" },
];

const ACHIEVEMENT_MAP = new Map<string, AchievementDefinition>(
  ACHIEVEMENTS_CATALOG.map((a) => [a.id, a])
);

export function createEmptyFocusPointsDailyLedger(): FocusPointsDailyLedger {
  return {
    pomodoroMinutes: 0,
    pomodoroBonusSessions: 0,
    pomodoroPoints: 0,
    studyUploadDone: false,
    mcqUploadDone: false,
    studyCompleteDone: false,
    mcqCompleteDone: false,
    studyHubBasePoints: 0,
    studyHubOverLimitPoints: 0,
    studyHubRewardedFileIds: [],
    studyPlanningPoints: 0,
    studyCompletionPoints: 0,
    studyEffortUnits: 0,
    studyBonusPages: 0,
    studyBonusQuestions: 0,
    daily5StarAwarded: false,
  };
}

export function createEmptyStudyRewardRegistry(): StudyRewardRegistry {
  return {
    plannedHashes: [],
    completedHashes: [],
    effortUnitHashes: [],
  };
}

function getStudyRewardRegistry(state: GameState): StudyRewardRegistry {
  const raw = state.studyRewardRegistry;
  return {
    plannedHashes: raw?.plannedHashes ?? [],
    completedHashes: raw?.completedHashes ?? [],
    effortUnitHashes: raw?.effortUnitHashes ?? [],
  };
}

export function getStudyRewardSizeTier(
  type: "study" | "mcq",
  eligibleCount: number
): "normal" | "large" {
  if (type === "study") {
    return eligibleCount >= STUDY_HUB_LARGE_PAGE_THRESHOLD ? "large" : "normal";
  }
  return eligibleCount >= STUDY_HUB_LARGE_QUESTION_THRESHOLD ? "large" : "normal";
}

export function createEmptyFocusPointsWeeklyLedger(): FocusPointsWeeklyLedger {
  return {
    claimedStreakTracks: [],
    seasonCompletionClaimed: false,
  };
}

function getDailyLedger(state: GameState, dateKey: string): FocusPointsDailyLedger {
  const ledger = state.focusPointsDaily?.[dateKey];
  if (!ledger) return createEmptyFocusPointsDailyLedger();
  const clean = { ...ledger };
  for (const key of ["pomodoroMinutes", "pomodoroBonusSessions", "pomodoroPoints",
    "studyHubBasePoints", "studyHubOverLimitPoints", "studyEffortUnits",
    "studyBonusPages", "studyBonusQuestions"] as const) {
    clean[key] = rewardCount(ledger[key]);
  }
  // Missing split totals use the legacy completion flags.
  for (const key of ["studyPlanningPoints", "studyCompletionPoints"] as const) {
    const value = ledger[key];
    if (value == null || !Number.isFinite(value) || value < 0) delete clean[key];
  }
  return clean;
}

function getWeeklyLedger(state: GameState, isoWeekKey: string): FocusPointsWeeklyLedger {
  return state.focusPointsWeekly?.[isoWeekKey] ?? createEmptyFocusPointsWeeklyLedger();
}

export function getDailyFocusPointsSummary(state: GameState, dateKey: string) {
  const ledger = getDailyLedger(state, dateKey);
  const pomodoro = Math.min(POMODORO_DAILY_POINTS_CAP, Math.max(0, ledger.pomodoroPoints));
  const legacyPlanning =
    (ledger.studyUploadDone ? 10 : 0) + (ledger.mcqUploadDone ? 10 : 0);
  const legacyCompletion =
    (ledger.studyCompleteDone ? 15 : 0) + (ledger.mcqCompleteDone ? 15 : 0);
  const studyPlanning = Math.min(
    STUDY_HUB_PLANNING_CAP,
    Math.max(0, ledger.studyPlanningPoints ?? legacyPlanning)
  );
  const studyCompletion = Math.min(
    STUDY_HUB_COMPLETION_CAP,
    Math.max(0, ledger.studyCompletionPoints ?? legacyCompletion)
  );
  const studyBase = Math.min(
    STUDY_HUB_BASE_CAP,
    Math.max(0, ledger.studyHubBasePoints, studyPlanning + studyCompletion)
  );
  const studyOver = Math.min(
    STUDY_HUB_OVERLIMIT_CAP,
    Math.max(0, ledger.studyHubOverLimitPoints)
  );
  const studyEffortUnits = Math.max(0, Math.floor(ledger.studyEffortUnits ?? 0));
  const daily5Star = ledger.daily5StarAwarded ? DAILY_5STAR_BONUS_POINTS : 0;
  const baseTotalEarned = Math.min(
    DAILY_BASE_POINTS_CAP,
    pomodoro + studyBase + daily5Star
  );
  return {
    pomodoro,
    pomodoroCap: POMODORO_DAILY_POINTS_CAP,
    pomodoroBonusSessions: Math.min(POMODORO_MAX_BONUS_SESSIONS, ledger.pomodoroBonusSessions),
    pomodoroMinutes: ledger.pomodoroMinutes,
    studyPlanning,
    studyPlanningCap: STUDY_HUB_PLANNING_CAP,
    studyCompletion,
    studyCompletionCap: STUDY_HUB_COMPLETION_CAP,
    studyBase,
    studyBaseCap: STUDY_HUB_BASE_CAP,
    studyOver,
    studyOverCap: STUDY_HUB_OVERLIMIT_CAP,
    studyEffortUnits,
    studyBonusPages: Math.max(0, Math.floor(ledger.studyBonusPages ?? 0)),
    studyBonusQuestions: Math.max(0, Math.floor(ledger.studyBonusQuestions ?? 0)),
    daily5Star,
    daily5StarCap: DAILY_5STAR_BONUS_POINTS,
    baseTotalEarned,
    baseCap: DAILY_BASE_POINTS_CAP,
    totalEarned: baseTotalEarned + studyOver,
    totalCap: DAILY_TRUE_POINTS_CAP,
  };
}

/**
 * Checks if a weekly streak track reached its 7-day milestone and awards +50 pts once per isoWeekKey.
 */
function maybeAwardWeeklyStreakTrack(
  state: GameState,
  track: "pomodoro" | "tasks" | "studyHub",
  isoWeekKey: string
): { state: GameState; granted: number } {
  const streakCount = rewardCount(state.streaks[track]?.current);
  if (streakCount < WEEKLY_STREAK_MIN_DAYS) return { state, granted: 0 };

  const weekly = getWeeklyLedger(state, isoWeekKey);
  if (weekly.claimedStreakTracks.includes(track)) {
    return { state, granted: 0 };
  }

  return {
    granted: WEEKLY_STREAK_TRACK_POINTS,
    state: {
      ...state,
      focusPoints: rewardCount(state.focusPoints) + WEEKLY_STREAK_TRACK_POINTS,
      focusPointsWeekly: {
        ...(state.focusPointsWeekly ?? {}),
        [isoWeekKey]: {
          ...weekly,
          claimedStreakTracks: [...weekly.claimedStreakTracks, track],
        },
      },
    },
  };
}

/**
 * Pomodoro Focus Points:
 * - 1 pt per 5 completed minutes (accumulated daily so no fractional drift)
 * - First 3 qualifying sessions (>= 25 min) per day get +10 bonus pts each
 * - Clamped strictly to <= 100 pts/day
 */
export function awardPomodoroFocusPoints(
  inputState: GameState,
  minutes: number,
  dateKey: string,
  isoWeekKey: string
): { state: GameState; pointsEarned: number; bonusAwarded: boolean; streakWeeklyPoints: number } {
  const safeMin = rewardCount(minutes);
  const ledger = getDailyLedger(inputState, dateKey);

  const prevMinutes = Math.max(0, ledger.pomodoroMinutes);
  const nextMinutes = prevMinutes + safeMin;
  const baseDelta =
    Math.floor(nextMinutes / POMODORO_MINUTES_PER_POINT) -
    Math.floor(prevMinutes / POMODORO_MINUTES_PER_POINT);

  const qualifiesForBonus =
    safeMin >= POMODORO_BONUS_MIN_MINUTES &&
    ledger.pomodoroBonusSessions < POMODORO_MAX_BONUS_SESSIONS;
  const bonusDelta = qualifiesForBonus ? POMODORO_BONUS_POINTS : 0;

  const rawTotal = ledger.pomodoroPoints + baseDelta + bonusDelta;
  const clampedTotal = Math.min(POMODORO_DAILY_POINTS_CAP, rawTotal);
  const pointsEarned = Math.max(0, clampedTotal - ledger.pomodoroPoints);

  const nextLedger: FocusPointsDailyLedger = {
    ...ledger,
    pomodoroMinutes: nextMinutes,
    pomodoroBonusSessions: ledger.pomodoroBonusSessions + (qualifiesForBonus ? 1 : 0),
    pomodoroPoints: clampedTotal,
  };

  let nextState: GameState = {
    ...inputState,
    focusPoints: rewardCount(inputState.focusPoints) + pointsEarned,
    focusPointsDaily: {
      ...(inputState.focusPointsDaily ?? {}),
      [dateKey]: nextLedger,
    },
  };

  const streakRes = maybeAwardWeeklyStreakTrack(nextState, "pomodoro", isoWeekKey);
  nextState = streakRes.state;

  return {
    state: nextState,
    pointsEarned,
    bonusAwarded: qualifiesForBonus && pointsEarned > 0,
    streakWeeklyPoints: streakRes.granted,
  };
}

// ── Phase 5: Study Focus Points Economy 2.0 ──────────────────────────────────

export type PlanningProjectionReason =
  | "eligible"
  | "partial_cap"
  | "planning_cap_reached"
  | "global_base_cap_reached"
  | "already_rewarded"
  | "sample"
  | "invalid";

export interface StudyPlanningProjection {
  projectedPoints: number;
  tierAmount: number;
  reason: PlanningProjectionReason;
}

export function projectStudyPlanningFocusPoints(
  state: GameState,
  dateKey: string,
  params: {
    type: "study" | "mcq";
    eligibleCount: number;
    contentHash?: string | null;
    isSample?: boolean;
  }
): StudyPlanningProjection {
  if (params.isSample) {
    return { projectedPoints: 0, tierAmount: 0, reason: "sample" };
  }
  const safeCount = Math.floor(params.eligibleCount);
  if (!Number.isFinite(safeCount) || safeCount <= 0) {
    return { projectedPoints: 0, tierAmount: 0, reason: "invalid" };
  }

  const tier = getStudyRewardSizeTier(params.type, safeCount);
  const tierAmount =
    tier === "large"
      ? STUDY_HUB_PLANNING_LARGE_POINTS
      : STUDY_HUB_PLANNING_NORMAL_POINTS;

  const cleanHash = params.contentHash?.trim() ?? "";
  if (cleanHash) {
    const registry = getStudyRewardRegistry(state);
    if (registry.plannedHashes.includes(cleanHash)) {
      return { projectedPoints: 0, tierAmount, reason: "already_rewarded" };
    }
  }

  const summary = getDailyFocusPointsSummary(state, dateKey);
  const planningRemaining = Math.max(0, STUDY_HUB_PLANNING_CAP - summary.studyPlanning);
  const studyBaseRemaining = Math.max(0, STUDY_HUB_BASE_CAP - summary.studyBase);
  const globalBaseRemaining = Math.max(0, DAILY_BASE_POINTS_CAP - summary.baseTotalEarned);

  if (globalBaseRemaining <= 0) {
    return { projectedPoints: 0, tierAmount, reason: "global_base_cap_reached" };
  }
  if (planningRemaining <= 0 || studyBaseRemaining <= 0) {
    return { projectedPoints: 0, tierAmount, reason: "planning_cap_reached" };
  }

  const projectedPoints = Math.min(
    tierAmount,
    planningRemaining,
    studyBaseRemaining,
    globalBaseRemaining
  );
  return {
    projectedPoints,
    tierAmount,
    reason: projectedPoints < tierAmount ? "partial_cap" : "eligible",
  };
}

/**
 * Grants Planning Focus Points on the first eligible addition to Today's Study.
 * Raw library imports NEVER call this.
 * Restoring yesterday's unfinished materials passes isRecoveryRestore: true -> 0 pts.
 */
export function awardStudyPlanningFocusPoints(
  inputState: GameState,
  dateKey: string,
  isoWeekKey: string,
  params: {
    type: "study" | "mcq";
    eligibleCount: number;
    contentHash: string;
    isSample?: boolean;
    isRecoveryRestore?: boolean;
  }
): {
  state: GameState;
  pointsEarned: number;
  streakWeeklyPoints: number;
  reason: PlanningProjectionReason | "recovery_restore";
} {
  if (params.isRecoveryRestore) {
    return {
      state: inputState,
      pointsEarned: 0,
      streakWeeklyPoints: 0,
      reason: "recovery_restore",
    };
  }
  const cleanHash = params.contentHash?.trim() ?? "";
  if (!cleanHash) {
    return {
      state: inputState,
      pointsEarned: 0,
      streakWeeklyPoints: 0,
      reason: "invalid",
    };
  }

  const projection = projectStudyPlanningFocusPoints(inputState, dateKey, {
    type: params.type,
    eligibleCount: params.eligibleCount,
    contentHash: cleanHash,
    isSample: params.isSample,
  });

  if (projection.projectedPoints <= 0) {
    return {
      state: inputState,
      pointsEarned: 0,
      streakWeeklyPoints: 0,
      reason: projection.reason,
    };
  }

  const ledger = getDailyLedger(inputState, dateKey);
  const summary = getDailyFocusPointsSummary(inputState, dateKey);
  const registry = getStudyRewardRegistry(inputState);
  const nextPlannedHashes = registry.plannedHashes.includes(cleanHash)
    ? registry.plannedHashes
    : [...registry.plannedHashes, cleanHash];

  const nextPlanning = Math.min(
    STUDY_HUB_PLANNING_CAP,
    summary.studyPlanning + projection.projectedPoints
  );
  const nextBase = Math.min(
    STUDY_HUB_BASE_CAP,
    summary.studyBase + projection.projectedPoints
  );

  const nextLedger: FocusPointsDailyLedger = {
    ...ledger,
    studyPlanningPoints: nextPlanning,
    studyCompletionPoints: summary.studyCompletion,
    studyHubBasePoints: nextBase,
  };

  let nextState: GameState = {
    ...inputState,
    focusPoints:
      rewardCount(inputState.focusPoints) +
      projection.projectedPoints,
    focusPointsDaily: {
      ...(inputState.focusPointsDaily ?? {}),
      [dateKey]: nextLedger,
    },
    studyRewardRegistry: {
      ...registry,
      plannedHashes: nextPlannedHashes,
    },
  };

  const streakRes = maybeAwardWeeklyStreakTrack(nextState, "studyHub", isoWeekKey);
  nextState = streakRes.state;

  return {
    state: nextState,
    pointsEarned: projection.projectedPoints,
    streakWeeklyPoints: streakRes.granted,
    reason: projection.reason,
  };
}

/**
 * Grants Completion Focus Points on the first eligible genuine completion of a material.
 * Always records contentHash in durable completedHashes upon first genuine completion
 * so resetting/re-completing later NEVER repeats the first-completion reward.
 */
export function awardStudyCompletionFocusPoints(
  inputState: GameState,
  dateKey: string,
  isoWeekKey: string,
  params: {
    type: "study" | "mcq";
    eligibleCount: number;
    contentHash: string;
    isSample?: boolean;
  }
): {
  state: GameState;
  pointsEarned: number;
  streakWeeklyPoints: number;
  alreadyRewarded: boolean;
} {
  if (params.isSample) {
    return {
      state: inputState,
      pointsEarned: 0,
      streakWeeklyPoints: 0,
      alreadyRewarded: false,
    };
  }
  const safeCount = Math.floor(params.eligibleCount);
  const cleanHash = params.contentHash?.trim() ?? "";
  if (!cleanHash || !Number.isFinite(safeCount) || safeCount <= 0) {
    return {
      state: inputState,
      pointsEarned: 0,
      streakWeeklyPoints: 0,
      alreadyRewarded: false,
    };
  }

  const registry = getStudyRewardRegistry(inputState);
  if (registry.completedHashes.includes(cleanHash)) {
    return {
      state: inputState,
      pointsEarned: 0,
      streakWeeklyPoints: 0,
      alreadyRewarded: true,
    };
  }

  const tier = getStudyRewardSizeTier(params.type, safeCount);
  const tierAmount =
    tier === "large"
      ? STUDY_HUB_COMPLETION_LARGE_POINTS
      : STUDY_HUB_COMPLETION_NORMAL_POINTS;

  const ledger = getDailyLedger(inputState, dateKey);
  const summary = getDailyFocusPointsSummary(inputState, dateKey);
  const completionRemaining = Math.max(
    0,
    STUDY_HUB_COMPLETION_CAP - summary.studyCompletion
  );
  const studyBaseRemaining = Math.max(0, STUDY_HUB_BASE_CAP - summary.studyBase);
  const globalBaseRemaining = Math.max(
    0,
    DAILY_BASE_POINTS_CAP - summary.baseTotalEarned
  );

  const granted = Math.min(
    tierAmount,
    completionRemaining,
    studyBaseRemaining,
    globalBaseRemaining
  );

  const nextCompletedHashes = [...registry.completedHashes, cleanHash];
  const nextCompletion = Math.min(
    STUDY_HUB_COMPLETION_CAP,
    summary.studyCompletion + granted
  );
  const nextBase = Math.min(STUDY_HUB_BASE_CAP, summary.studyBase + granted);

  const nextLedger: FocusPointsDailyLedger = {
    ...ledger,
    studyPlanningPoints: summary.studyPlanning,
    studyCompletionPoints: nextCompletion,
    studyHubBasePoints: nextBase,
  };

  let nextState: GameState = {
    ...inputState,
    focusPoints: rewardCount(inputState.focusPoints) + granted,
    focusPointsDaily: {
      ...(inputState.focusPointsDaily ?? {}),
      [dateKey]: nextLedger,
    },
    studyRewardRegistry: {
      ...registry,
      completedHashes: nextCompletedHashes,
    },
  };

  const streakRes = maybeAwardWeeklyStreakTrack(nextState, "studyHub", isoWeekKey);
  nextState = streakRes.state;

  return {
    state: nextState,
    pointsEarned: granted,
    streakWeeklyPoints: streakRes.granted,
    alreadyRewarded: false,
  };
}

/**
 * Independent Extra Effort Bonus (+1 FP per 10 eligible Study pages OR 20 MCQ questions, max +10/day).
 * Completely independent of the 200 global base cap and the 50 Study base cap.
 * Order of earning activities never affects entitlement.
 * Durable effortUnitHashes prevent retrying identical pages/questions for duplicate units.
 */
export function awardStudyEffortUnitsFocusPoints(
  inputState: GameState,
  dateKey: string,
  isoWeekKey: string,
  params: {
    type: "study" | "mcq" | "flashcard";
    unitHashes: string[];
    isSample?: boolean;
  }
): {
  state: GameState;
  pointsEarned: number;
  newUnitsAdded: number;
  totalDailyUnits: number;
  streakWeeklyPoints: number;
} {
  if (params.isSample || !Array.isArray(params.unitHashes) || params.unitHashes.length === 0) {
    const ledger = getDailyLedger(inputState, dateKey);
    return {
      state: inputState,
      pointsEarned: 0,
      newUnitsAdded: 0,
      totalDailyUnits: Math.max(0, Math.floor(ledger.studyEffortUnits ?? 0)),
      streakWeeklyPoints: 0,
    };
  }

  const registry = getStudyRewardRegistry(inputState);
  const existingSet = new Set(registry.effortUnitHashes);
  const uniqueNew: string[] = [];
  for (const raw of params.unitHashes) {
    const h = raw?.trim();
    if (!h || existingSet.has(h)) continue;
    existingSet.add(h);
    uniqueNew.push(h);
  }

  const ledger = getDailyLedger(inputState, dateKey);
  const prevUnits = Math.max(0, Math.floor(ledger.studyEffortUnits ?? 0));
  if (uniqueNew.length === 0) {
    return {
      state: inputState,
      pointsEarned: 0,
      newUnitsAdded: 0,
      totalDailyUnits: prevUnits,
      streakWeeklyPoints: 0,
    };
  }

  const unitWeight =
    params.type === "study"
      ? STUDY_EFFORT_UNITS_PER_PAGE
      : STUDY_EFFORT_UNITS_PER_QUESTION;
  const addedUnits = uniqueNew.length * unitWeight;
  const nextUnits = prevUnits + addedUnits;

  const entitledBonus = Math.min(
    STUDY_HUB_OVERLIMIT_CAP,
    Math.floor(nextUnits / STUDY_EFFORT_UNITS_PER_POINT)
  );
  const prevBonus = Math.min(
    STUDY_HUB_OVERLIMIT_CAP,
    Math.max(0, ledger.studyHubOverLimitPoints)
  );
  const bonusDelta = Math.max(0, entitledBonus - prevBonus);
  const nextBonus = Math.max(prevBonus, entitledBonus);

  const nextLedger: FocusPointsDailyLedger = {
    ...ledger,
    studyEffortUnits: nextUnits,
    studyBonusPages:
      Math.max(0, Math.floor(ledger.studyBonusPages ?? 0)) +
      (params.type === "study" ? uniqueNew.length : 0),
    studyBonusQuestions:
      Math.max(0, Math.floor(ledger.studyBonusQuestions ?? 0)) +
      (params.type === "study" ? 0 : uniqueNew.length),
    studyHubOverLimitPoints: nextBonus,
  };

  let nextState: GameState = {
    ...inputState,
    focusPoints: rewardCount(inputState.focusPoints) + bonusDelta,
    focusPointsDaily: {
      ...(inputState.focusPointsDaily ?? {}),
      [dateKey]: nextLedger,
    },
    studyRewardRegistry: {
      ...registry,
      effortUnitHashes: [...registry.effortUnitHashes, ...uniqueNew],
    },
  };

  const streakRes = maybeAwardWeeklyStreakTrack(nextState, "studyHub", isoWeekKey);
  nextState = streakRes.state;

  return {
    state: nextState,
    pointsEarned: bonusDelta,
    newUnitsAdded: addedUnits,
    totalDailyUnits: nextUnits,
    streakWeeklyPoints: streakRes.granted,
  };
}

/**
 * Legacy compatibility wrapper — delegates to Economy 2.0 caps so NO caller can
 * ever re-enable legacy +5 stacking or produce a 215 daily total.
 */
export function awardStudyHubFocusPoints(
  inputState: GameState,
  event: StudyHubPointsEvent,
  dateKey: string,
  isoWeekKey: string,
  fileId?: string
): { state: GameState; pointsEarned: number; overLimit: boolean; streakWeeklyPoints: number } {
  const cleanId =
    typeof fileId === "string" && fileId.trim()
      ? fileId.trim()
      : `legacy_${event}_${dateKey}`;
  if (event === "upload_study" || event === "upload_mcq") {
    const res = awardStudyPlanningFocusPoints(inputState, dateKey, isoWeekKey, {
      type: event === "upload_study" ? "study" : "mcq",
      eligibleCount: 1,
      contentHash: cleanId,
    });
    return {
      state: res.state,
      pointsEarned: res.pointsEarned,
      overLimit: false,
      streakWeeklyPoints: res.streakWeeklyPoints,
    };
  }
  const res = awardStudyCompletionFocusPoints(inputState, dateKey, isoWeekKey, {
    type: event === "complete_study" ? "study" : "mcq",
    eligibleCount: 1,
    contentHash: cleanId,
  });
  return {
    state: res.state,
    pointsEarned: res.pointsEarned,
    overLimit: false,
    streakWeeklyPoints: res.streakWeeklyPoints,
  };
}

/**
 * Daily 5/5★ Completion Bonus (+50 pts/day, strictly reversible with rollback).
 */
export function syncDaily5StarFocusPoints(
  inputState: GameState,
  effectiveWholeStars: number,
  dateKey: string,
  isoWeekKey: string,
  options: { allowAward?: boolean } = {}
): { state: GameState; delta: number; revoked: boolean; streakWeeklyPoints: number } {
  if (!Number.isFinite(effectiveWholeStars) || effectiveWholeStars < 0 || effectiveWholeStars > 5) {
    return { state: inputState, delta: 0, revoked: false, streakWeeklyPoints: 0 };
  }
  const allowAward = options.allowAward !== false;
  const ledger = getDailyLedger(inputState, dateKey);
  let delta = 0;
  let revoked = false;
  let nextLedger = ledger;
  let nextPoints = rewardCount(inputState.focusPoints);

  if (allowAward && effectiveWholeStars >= 5 && !ledger.daily5StarAwarded) {
    delta = DAILY_5STAR_BONUS_POINTS;
    nextPoints += DAILY_5STAR_BONUS_POINTS;
    nextLedger = { ...ledger, daily5StarAwarded: true };
  } else if (effectiveWholeStars < 5 && ledger.daily5StarAwarded) {
    delta = -DAILY_5STAR_BONUS_POINTS;
    nextPoints = Math.max(0, nextPoints - DAILY_5STAR_BONUS_POINTS);
    nextLedger = { ...ledger, daily5StarAwarded: false };
    revoked = true;
  }

  let nextState: GameState =
    delta !== 0
      ? {
          ...inputState,
          focusPoints: nextPoints,
          focusPointsDaily: {
            ...(inputState.focusPointsDaily ?? {}),
            [dateKey]: nextLedger,
          },
        }
      : inputState;

  const streakRes = maybeAwardWeeklyStreakTrack(nextState, "tasks", isoWeekKey);
  nextState = streakRes.state;

  return {
    state: nextState,
    delta,
    revoked,
    streakWeeklyPoints: streakRes.granted,
  };
}

/**
 * Grants +75 Focus Points once per ISO week when the weekly season hits Lv. 100.
 */
export function checkSeasonCompletionFocusPoints(
  inputState: GameState,
  isoWeekKey: string
): { state: GameState; granted: number } {
  if ((inputState.season?.level ?? 1) < 100) {
    return { state: inputState, granted: 0 };
  }
  const weekly = getWeeklyLedger(inputState, isoWeekKey);
  if (weekly.seasonCompletionClaimed) {
    return { state: inputState, granted: 0 };
  }
  return {
    granted: WEEKLY_SEASON_COMPLETION_POINTS,
    state: {
      ...inputState,
      focusPoints: rewardCount(inputState.focusPoints) + WEEKLY_SEASON_COMPLETION_POINTS,
      focusPointsWeekly: {
        ...(inputState.focusPointsWeekly ?? {}),
        [isoWeekKey]: {
          ...weekly,
          seasonCompletionClaimed: true,
        },
      },
    },
  };
}

export function getAchievementCounters(state: GameState): Record<AchievementCategory, number> {
  // Distinct non-consecutive active days
  let activeDays = 0;
  for (const log of Object.values(state.dailyHistory ?? {})) {
    if (
      (log.focusedMinutes ?? 0) > 0 ||
      (log.pomodoroSessions ?? 0) > 0 ||
      (log.studyStars ?? 0) > 0 ||
      log.pomodoroStreakDone ||
      log.tasksStreakDone ||
      log.studyStreakDone
    ) {
      activeDays += 1;
    }
  }

  // Cumulative completed Pomodoro sessions
  const logSessions = Object.values(state.dailyHistory ?? {}).reduce(
    (sum, log) => sum + Math.max(0, log.pomodoroSessions ?? 0),
    0
  );
  const focusSessionsCount = Array.isArray(state.focusSessions)
    ? state.focusSessions.length
    : 0;
  const pomodoros = Math.max(logSessions, focusSessionsCount);

  // Cumulative completed self-created daily tasks
  let tasks = 0;
  for (const dayTasks of Object.values(state.tasksByDate ?? {})) {
    for (const t of dayTasks) {
      if (t.completed) tasks += 1;
    }
  }

  return {
    active_days: activeDays,
    pomodoros,
    tasks,
  };
}

export function claimAchievementState(
  state: GameState,
  achievementId: string
): {
  ok: boolean;
  state: GameState;
  pointsAwarded: number;
  reason?: "NOT_FOUND" | "ALREADY_CLAIMED" | "NOT_REACHED";
} {
  const def = ACHIEVEMENT_MAP.get(achievementId);
  if (!def) return { ok: false, state, pointsAwarded: 0, reason: "NOT_FOUND" };

  const claimed = state.claimedAchievementIds ?? [];
  if (claimed.includes(achievementId)) {
    return { ok: false, state, pointsAwarded: 0, reason: "ALREADY_CLAIMED" };
  }

  const counters = getAchievementCounters(state);
  if (counters[def.category] < def.target) {
    return { ok: false, state, pointsAwarded: 0, reason: "NOT_REACHED" };
  }

  return {
    ok: true,
    pointsAwarded: def.points,
    state: {
      ...state,
      focusPoints: rewardCount(state.focusPoints) + def.points,
      claimedAchievementIds: [...claimed, achievementId],
    },
  };
}
