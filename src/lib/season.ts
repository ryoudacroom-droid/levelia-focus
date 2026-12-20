/**
 * Canonical single source of truth for Season, Leaderboard, and Reward period
 * schedules in Levelia Focus.
 *
 * - Unified Season / Season Leaderboard (`weekly_season`) / Season Rank Rewards:
 *   ISO Week UTC cycle (Monday 00:00:00.000 UTC -> next Monday 00:00:00.000 UTC, `YYYY-Www`).
 * - Monthly General Leaderboard (`monthly_general`):
 *   Calendar Month UTC cycle (1st of month 00:00:00.000 UTC -> 1st of next month 00:00:00.000 UTC, `YYYY-MM`).
 * - Yearly General Leaderboard (`yearly_general`): UTC calendar year (`YYYY`).
 */

export interface PeriodScheduleInfo {
  /** Canonical ID (e.g. "2026-W51" for weekly season, "2026-12" for monthly general). */
  seasonId: string;
  /** Alias matching `seasonId` for period-keyed storage and RPCs. */
  periodKey: string;
  /** Inclusive period start timestamp (epoch ms, UTC 00:00:00.000). */
  startsAt: number;
  /** Exclusive period end timestamp (epoch ms, next period start UTC 00:00:00.000). */
  endsAt: number;
  remainingMs: number;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  formatted: string;
}

export function formatCountdownParts(remainingMs: number): {
  remainingMs: number;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  formatted: string;
} {
  const safeRemainingMs = Math.max(0, remainingMs);
  const totalSeconds = Math.floor(safeRemainingMs / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return {
    remainingMs: safeRemainingMs,
    days,
    hours,
    minutes,
    seconds,
    formatted: `${days}d ${String(hours).padStart(2, "0")}h ${String(minutes).padStart(2, "0")}m ${String(seconds).padStart(2, "0")}s`,
  };
}

/**
 * Standard ISO Week schedule (Monday 00:00:00.000 UTC -> next Monday 00:00:00.000 UTC).
 */
export function getCurrentWeek(now: number = Date.now()): PeriodScheduleInfo {
  const date = new Date(now);
  const dayNum = date.getUTCDay() || 7; // Mon=1 .. Sun=7
  const startsAt = Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate() - (dayNum - 1),
    0,
    0,
    0,
    0
  );
  const endsAt = Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate() + (8 - dayNum),
    0,
    0,
    0,
    0
  );

  // ISO week number via Thursday of the current week
  const thursday = new Date(
    Date.UTC(
      date.getUTCFullYear(),
      date.getUTCMonth(),
      date.getUTCDate() + 4 - dayNum
    )
  );
  const yearStart = new Date(Date.UTC(thursday.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(
    ((thursday.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7
  );
  const key = `${thursday.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;

  return {
    seasonId: key,
    periodKey: key,
    startsAt,
    endsAt,
    ...formatCountdownParts(endsAt - now),
  };
}

/**
 * Previous ISO Week ID ("YYYY-Www").
 */
export function getPreviousWeekId(now: number = Date.now()): string {
  return getCurrentWeek(now - 7 * 86_400_000).periodKey;
}

/**
 * Unified ISO Weekly UTC Season schedule shared by Season, Season Leaderboard
 * (`weekly_season`), and Season/Rank Rewards.
 */
export function getCurrentSeason(now: number = Date.now()): PeriodScheduleInfo {
  return getCurrentWeek(now);
}

/**
 * Previous unified ISO Weekly Season ID ("YYYY-Www").
 */
export function getPreviousSeasonId(now: number = Date.now()): string {
  return getPreviousWeekId(now);
}

/**
 * Calendar Month UTC schedule strictly for Monthly General Leaderboard (`monthly_general`).
 */
export function getCurrentMonth(now: number = Date.now()): PeriodScheduleInfo {
  const d = new Date(now);
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth();
  const startsAt = Date.UTC(year, month, 1, 0, 0, 0, 0);
  const endsAt = Date.UTC(year, month + 1, 1, 0, 0, 0, 0);
  const key = `${year}-${String(month + 1).padStart(2, "0")}`;
  return {
    seasonId: key,
    periodKey: key,
    startsAt,
    endsAt,
    ...formatCountdownParts(endsAt - now),
  };
}

/**
 * Previous UTC calendar month ID ("YYYY-MM").
 */
export function getPreviousMonthId(now: number = Date.now()): string {
  const d = new Date(now);
  const prevEnd = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 0, 0, 0, 0, 0);
  return getCurrentMonth(prevEnd).periodKey;
}

/**
 * UTC calendar year ID ("YYYY").
 */
export function getCurrentYearPeriodId(now: number = Date.now()): string {
  return String(new Date(now).getUTCFullYear());
}

/**
 * Returns true if the given ID matches the unified ISO Weekly Season format ("YYYY-Www").
 */
export function isWeeklySeasonId(id: string | undefined | null): boolean {
  return typeof id === "string" && /^\d{4}-W\d{2}$/.test(id);
}

/**
 * Returns true if the given ID matches the UTC calendar month format ("YYYY-MM").
 */
export function isMonthlySeasonId(id: string | undefined | null): boolean {
  return typeof id === "string" && /^\d{4}-\d{2}$/.test(id);
}
