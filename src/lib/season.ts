/**
 * Canonical single source of truth for Season, Leaderboard, and Reward period
 * schedules in Levelia Focus.
 *
 * - Unified Season / Main Leaderboard / Rank Rewards: Monthly UTC calendar cycle
 *   (1st of month 00:00:00.000 UTC -> 1st of next month 00:00:00.000 UTC).
 * - Weekly metrics (only for explicitly weekly views): ISO Week starting
 *   Monday 00:00:00.000 UTC -> next Monday 00:00:00.000 UTC.
 */

export interface PeriodScheduleInfo {
  /** Canonical ID (e.g. "2026-12" for monthly season, "2026-W51" for ISO week). */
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
 * Unified monthly UTC Season schedule shared by Season, Season Leaderboard,
 * Monthly Leaderboard, and Season/Rank Rewards.
 */
export function getCurrentSeason(now: number = Date.now()): PeriodScheduleInfo {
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
 * Previous UTC monthly Season ID ("YYYY-MM").
 */
export function getPreviousSeasonId(now: number = Date.now()): string {
  const d = new Date(now);
  const prevEnd = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 0, 0, 0, 0, 0);
  return getCurrentSeason(prevEnd).seasonId;
}

/**
 * Standard ISO Week schedule (Monday 00:00:00.000 UTC -> next Monday 00:00:00.000 UTC).
 * Reserved strictly for explicitly weekly views/metrics.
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
 * UTC calendar year ID ("YYYY").
 */
export function getCurrentYearPeriodId(now: number = Date.now()): string {
  return String(new Date(now).getUTCFullYear());
}

/**
 * Returns true if the given ID matches the unified monthly Season format ("YYYY-MM").
 */
export function isMonthlySeasonId(id: string | undefined | null): boolean {
  return typeof id === "string" && /^\d{4}-\d{2}$/.test(id);
}
