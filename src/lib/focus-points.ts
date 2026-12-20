import type {
  FocusPointsDailyLedger,
  FocusPointsWeeklyLedger,
  GameState,
} from "@/types/game";

// ── Focus Points Constants & Exact Caps ──────────────────────────────────────
export const POMODORO_MINUTES_PER_POINT = 5;
export const POMODORO_BONUS_MIN_MINUTES = 25;
export const POMODORO_BONUS_POINTS = 10;
export const POMODORO_MAX_BONUS_SESSIONS = 3;
export const POMODORO_DAILY_POINTS_CAP = 100;

export const STUDY_HUB_UPLOAD_POINTS = 10;
export const STUDY_HUB_COMPLETE_POINTS = 15;
export const STUDY_HUB_BASE_CAP = 50;
export const STUDY_HUB_OVERLIMIT_CAP = 5;

export const DAILY_5STAR_BONUS_POINTS = 50;
export const DAILY_BASE_POINTS_CAP = 200;
export const DAILY_TRUE_POINTS_CAP = 205; // 200 base + 5 Study Hub over-limit

export const WEEKLY_STREAK_MIN_DAYS = 7;
export const WEEKLY_STREAK_TRACK_POINTS = 50;
export const WEEKLY_SEASON_COMPLETION_POINTS = 75;

export const CRATE_FOCUS_POINTS: Record<1 | 2 | 3, number> = {
  1: 2,
  2: 4,
  3: 7,
};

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
    daily5StarAwarded: false,
  };
}

export function createEmptyFocusPointsWeeklyLedger(): FocusPointsWeeklyLedger {
  return {
    claimedStreakTracks: [],
    seasonCompletionClaimed: false,
  };
}

function getDailyLedger(state: GameState, dateKey: string): FocusPointsDailyLedger {
  return state.focusPointsDaily?.[dateKey] ?? createEmptyFocusPointsDailyLedger();
}

function getWeeklyLedger(state: GameState, isoWeekKey: string): FocusPointsWeeklyLedger {
  return state.focusPointsWeekly?.[isoWeekKey] ?? createEmptyFocusPointsWeeklyLedger();
}

export function getDailyFocusPointsSummary(state: GameState, dateKey: string) {
  const ledger = getDailyLedger(state, dateKey);
  const pomodoro = Math.min(POMODORO_DAILY_POINTS_CAP, Math.max(0, ledger.pomodoroPoints));
  const studyBase = Math.min(STUDY_HUB_BASE_CAP, Math.max(0, ledger.studyHubBasePoints));
  const studyOver = Math.min(STUDY_HUB_OVERLIMIT_CAP, Math.max(0, ledger.studyHubOverLimitPoints));
  const daily5Star = ledger.daily5StarAwarded ? DAILY_5STAR_BONUS_POINTS : 0;
  return {
    pomodoro,
    pomodoroCap: POMODORO_DAILY_POINTS_CAP,
    pomodoroBonusSessions: Math.min(POMODORO_MAX_BONUS_SESSIONS, ledger.pomodoroBonusSessions),
    pomodoroMinutes: ledger.pomodoroMinutes,
    studyBase,
    studyBaseCap: STUDY_HUB_BASE_CAP,
    studyOver,
    studyOverCap: STUDY_HUB_OVERLIMIT_CAP,
    daily5Star,
    daily5StarCap: DAILY_5STAR_BONUS_POINTS,
    totalEarned: pomodoro + studyBase + studyOver + daily5Star,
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
  const streakCount = state.streaks[track]?.current ?? 0;
  if (streakCount < WEEKLY_STREAK_MIN_DAYS) return { state, granted: 0 };

  const weekly = getWeeklyLedger(state, isoWeekKey);
  if (weekly.claimedStreakTracks.includes(track)) {
    return { state, granted: 0 };
  }

  return {
    granted: WEEKLY_STREAK_TRACK_POINTS,
    state: {
      ...state,
      focusPoints: Math.max(0, Math.floor(state.focusPoints ?? 0)) + WEEKLY_STREAK_TRACK_POINTS,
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
  const safeMin = Math.max(0, Math.floor(minutes));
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
    focusPoints: Math.max(0, Math.floor(inputState.focusPoints ?? 0)) + pointsEarned,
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

/**
 * Study Hub Focus Points:
 * - Base (50 pts/day): Upload Study (+10), Upload MCQs (+10), Complete Study (+15), Complete MCQs (+15)
 * - Over-limit (+5 pts/day ABOVE caps): each additional UNIQUE completed file earns +1 pt up to +5/day
 */
export function awardStudyHubFocusPoints(
  inputState: GameState,
  event: StudyHubPointsEvent,
  dateKey: string,
  isoWeekKey: string,
  fileId?: string
): { state: GameState; pointsEarned: number; overLimit: boolean; streakWeeklyPoints: number } {
  const ledger = getDailyLedger(inputState, dateKey);
  const rewardedIds = new Set(ledger.studyHubRewardedFileIds ?? []);
  const cleanFileId = typeof fileId === "string" && fileId.trim() ? fileId.trim() : null;

  let baseEarned = 0;
  let overEarned = 0;
  let nextLedger: FocusPointsDailyLedger = { ...ledger };

  if (event === "upload_study" && !ledger.studyUploadDone) {
    baseEarned = Math.min(STUDY_HUB_UPLOAD_POINTS, STUDY_HUB_BASE_CAP - ledger.studyHubBasePoints);
    nextLedger.studyUploadDone = true;
    nextLedger.studyHubBasePoints = Math.min(STUDY_HUB_BASE_CAP, ledger.studyHubBasePoints + baseEarned);
  } else if (event === "upload_mcq" && !ledger.mcqUploadDone) {
    baseEarned = Math.min(STUDY_HUB_UPLOAD_POINTS, STUDY_HUB_BASE_CAP - ledger.studyHubBasePoints);
    nextLedger.mcqUploadDone = true;
    nextLedger.studyHubBasePoints = Math.min(STUDY_HUB_BASE_CAP, ledger.studyHubBasePoints + baseEarned);
  } else if (event === "complete_study" || event === "complete_mcq") {
    const isStudy = event === "complete_study";
    const slotDone = isStudy ? ledger.studyCompleteDone : ledger.mcqCompleteDone;

    if (!slotDone && ledger.studyHubBasePoints < STUDY_HUB_BASE_CAP) {
      baseEarned = Math.min(STUDY_HUB_COMPLETE_POINTS, STUDY_HUB_BASE_CAP - ledger.studyHubBasePoints);
      if (isStudy) nextLedger.studyCompleteDone = true;
      else nextLedger.mcqCompleteDone = true;
      nextLedger.studyHubBasePoints = Math.min(STUDY_HUB_BASE_CAP, ledger.studyHubBasePoints + baseEarned);
      if (cleanFileId) rewardedIds.add(cleanFileId);
    } else if (
      ledger.studyHubBasePoints >= STUDY_HUB_BASE_CAP &&
      ledger.studyHubOverLimitPoints < STUDY_HUB_OVERLIMIT_CAP &&
      (!cleanFileId || !rewardedIds.has(cleanFileId))
    ) {
      overEarned = 1;
      nextLedger.studyHubOverLimitPoints = Math.min(
        STUDY_HUB_OVERLIMIT_CAP,
        ledger.studyHubOverLimitPoints + 1
      );
      if (cleanFileId) rewardedIds.add(cleanFileId);
    }
  }

  nextLedger = {
    ...nextLedger,
    studyHubRewardedFileIds: Array.from(rewardedIds),
  };

  const pointsEarned = Math.max(0, baseEarned + overEarned);
  let nextState: GameState = {
    ...inputState,
    focusPoints: Math.max(0, Math.floor(inputState.focusPoints ?? 0)) + pointsEarned,
    focusPointsDaily: {
      ...(inputState.focusPointsDaily ?? {}),
      [dateKey]: nextLedger,
    },
  };

  const streakRes = maybeAwardWeeklyStreakTrack(nextState, "studyHub", isoWeekKey);
  nextState = streakRes.state;

  return {
    state: nextState,
    pointsEarned,
    overLimit: overEarned > 0,
    streakWeeklyPoints: streakRes.granted,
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
  const allowAward = options.allowAward !== false;
  const ledger = getDailyLedger(inputState, dateKey);
  let delta = 0;
  let revoked = false;
  let nextLedger = ledger;
  let nextPoints = Math.max(0, Math.floor(inputState.focusPoints ?? 0));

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
      focusPoints: Math.max(0, Math.floor(inputState.focusPoints ?? 0)) + WEEKLY_SEASON_COMPLETION_POINTS,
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
      focusPoints: Math.max(0, Math.floor(state.focusPoints ?? 0)) + def.points,
      claimedAchievementIds: [...claimed, achievementId],
    },
  };
}
