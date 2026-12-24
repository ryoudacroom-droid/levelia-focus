import { createDefaultAvatarState } from "./avatars";
import {
  awardPomodoroFocusPoints,
  checkSeasonCompletionFocusPoints,
  computeProgressionFpDelta,
  CRATE_FOCUS_POINTS,
  rewardCount,
  syncDaily5StarFocusPoints,
} from "./focus-points";
import {
  DEFAULT_ACCOUNT_BADGES,
  getCrateDropPool,
  getItemById,
  isItemUnlocked,
  ITEMS_CATALOG,
  STARTER_ITEM_IDS,
} from "./items-catalog";
import {
  getCurrentMonth,
  getCurrentSeason,
  getCurrentWeek,
  getCurrentYearPeriodId,
  getPreviousMonthId,
  getPreviousSeasonId,
  getPreviousWeekId,
  isMonthlySeasonId,
  isWeeklySeasonId,
  type PeriodScheduleInfo,
} from "./season";
import { resolveActiveSubscription } from "./prestige-upgrade";
import { SUBSCRIPTION_TIER_RANK } from "./topup-catalog";

export { resolveActiveSubscription };

export {
  getCurrentMonth,
  getCurrentSeason,
  getCurrentWeek,
  getCurrentYearPeriodId,
  getPreviousMonthId,
  getPreviousSeasonId,
  getPreviousWeekId,
  isMonthlySeasonId,
  isWeeklySeasonId,
  type PeriodScheduleInfo,
};
import type {
  AccountBadges,
  CatalogItem,
  Crate,
  CrateDropResult,
  CrateItemAllocation,
  CrateStarTier,
  CrateType,
  DailyLog,
  DailyTask,
  EvolutionTier,
  ExpGrantSummary,
  GameState,
  InboxRewardPayload,
  ItemRarity,
  ItemSlot,
  LeaderboardRewardBracket,
  LeaderboardType,
  PromoCodeRecord,
  PromoValidationStatus,
  Rarity,
  StreakState,
  SubscriptionGrant,
  SubscriptionState,
  SubscriptionTier,
  TaskCompletionStatus,
  TaskPriority,
} from "@/types/game";

export const EXP_PER_LEVEL = 10;
export const MAX_LEVEL = 100;
export const EXP_PER_PRESTIGE = MAX_LEVEL * EXP_PER_LEVEL; // 1,000
export const DAILY_GENERAL_EXP_CAP = 100;
export const DAILY_SEASON_LEADERBOARD_CAP = 200;
export const DAILY_SEASON_TRACK_CAP_BASE = 200;
export const DAILY_SEASON_TRACK_CAP_2X = 400;
export const SEASON_EXP_MULTIPLIER = 2;
export const SEASON_DURATION_MS = 7 * 24 * 60 * 60 * 1000;
export const DAY_MS = 24 * 60 * 60 * 1000;

// ============================================================================
// UTC Period Helpers, Standard Competition Ranking (RANK()) & Reward Brackets
// ============================================================================

export function getUtcWeekSeasonId(timestamp: number = Date.now()): string {
  return getCurrentWeek(timestamp).periodKey;
}

export function getUtcPreviousWeekSeasonId(timestamp: number = Date.now()): string {
  return getPreviousWeekId(timestamp);
}

export function getUtcMonthPeriodId(timestamp: number = Date.now()): string {
  return getCurrentMonth(timestamp).periodKey;
}

export function getUtcPreviousMonthPeriodId(timestamp: number = Date.now()): string {
  return getPreviousMonthId(timestamp);
}

export function getUtcYearPeriodId(timestamp: number = Date.now()): string {
  return getCurrentYearPeriodId(timestamp);
}

export function getUtcWeekCountdown(nowMs: number): {
  remainingMs: number;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  formatted: string;
} {
  const info = getCurrentWeek(nowMs);
  return {
    remainingMs: info.remainingMs,
    days: info.days,
    hours: info.hours,
    minutes: info.minutes,
    seconds: info.seconds,
    formatted: info.formatted,
  };
}

export function getUtcMonthCountdown(nowMs: number): {
  remainingMs: number;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  formatted: string;
} {
  const info = getCurrentMonth(nowMs);
  return {
    remainingMs: info.remainingMs,
    days: info.days,
    hours: info.hours,
    minutes: info.minutes,
    seconds: info.seconds,
    formatted: info.formatted,
  };
}

/**
 * Standard Competition Ranking (SQL RANK()):
 * - Tied scores share the exact same rank.
 * - Next lower score skips ranks equal to the number of tied players above it.
 *   Example: scores [3000 (×10), 2990 (×20), 2980] -> ranks [1 (×10), 11 (×20), 31].
 */
export function assignStandardCompetitionRanks<T>(
  items: readonly T[],
  getScore: (item: T) => number
): Array<T & { rank: number; score: number }> {
  const enriched = items.map((item) => ({
    item,
    score: Math.max(0, Math.floor(getScore(item) || 0)),
  }));
  enriched.sort((a, b) => b.score - a.score);

  const result: Array<T & { rank: number; score: number }> = [];
  for (let i = 0; i < enriched.length; i += 1) {
    const cur = enriched[i];
    const rank =
      i > 0 && cur.score === enriched[i - 1].score ? result[i - 1].rank : i + 1;
    result.push({
      ...cur.item,
      rank,
      score: cur.score,
    });
  }
  return result;
}

export const MONTHLY_GENERAL_REWARD_BRACKETS: readonly LeaderboardRewardBracket[] = [
  {
    id: "m_r1",
    minRank: 1,
    maxRank: 1,
    minExp: 1000,
    subscriptionGrant: { tier: "legendary", days: 30 },
    star1Crates: 0,
    labelEn: "2× Legendary Sub (30d)",
    labelAr: "باقة 2× الأسطورية (30 يوماً)",
    rankRangeLabel: "#1",
  },
  {
    id: "m_r2",
    minRank: 2,
    maxRank: 2,
    minExp: 800,
    subscriptionGrant: { tier: "premium", days: 30 },
    star1Crates: 0,
    labelEn: "2× Premium Sub (30d)",
    labelAr: "باقة 2× المميزة (30 يوماً)",
    rankRangeLabel: "#2",
  },
  {
    id: "m_r3",
    minRank: 3,
    maxRank: 3,
    minExp: 600,
    subscriptionGrant: { tier: "standard", days: 30 },
    star1Crates: 100,
    labelEn: "2× Standard (30d) + 100× 1★ Crates",
    labelAr: "باقة 2× العادية (30 يوماً) + 100 صندوق 1★",
    rankRangeLabel: "#3",
  },
  {
    id: "m_r4_10",
    minRank: 4,
    maxRank: 10,
    minExp: 500,
    star1Crates: 75,
    labelEn: "75× 1★ Crates",
    labelAr: "75 صندوق 1★",
    rankRangeLabel: "#4 – #10",
  },
  {
    id: "m_r11_50",
    minRank: 11,
    maxRank: 50,
    minExp: 400,
    star1Crates: 60,
    labelEn: "60× 1★ Crates",
    labelAr: "60 صندوق 1★",
    rankRangeLabel: "#11 – #50",
  },
  {
    id: "m_r51_100",
    minRank: 51,
    maxRank: 100,
    minExp: 400,
    star1Crates: 50,
    labelEn: "50× 1★ Crates",
    labelAr: "50 صندوق 1★",
    rankRangeLabel: "#51 – #100",
  },
  {
    id: "m_r101_1000",
    minRank: 101,
    maxRank: 1000,
    minExp: 300,
    star1Crates: 30,
    labelEn: "30× 1★ Crates",
    labelAr: "30 صندوق 1★",
    rankRangeLabel: "#101 – #1,000",
  },
  {
    id: "m_r1001_5000",
    minRank: 1001,
    maxRank: 5000,
    minExp: 250,
    star1Crates: 20,
    labelEn: "20× 1★ Crates",
    labelAr: "20 صندوق 1★",
    rankRangeLabel: "#1,001 – #5,000",
  },
  {
    id: "m_r5001_10000",
    minRank: 5001,
    maxRank: 10000,
    minExp: 200,
    star1Crates: 10,
    labelEn: "10× 1★ Crates",
    labelAr: "10 صناديق 1★",
    rankRangeLabel: "#5,001 – #10,000",
  },
];

export const WEEKLY_SEASON_REWARD_BRACKETS: readonly LeaderboardRewardBracket[] = [
  {
    id: "w_r1",
    minRank: 1,
    maxRank: 1,
    minExp: 500,
    star1Crates: 0,
    focusPoints: 300,
    top3BadgeOnly: true,
    labelEn: "300 Focus Points + Top 3 Badge",
    labelAr: "300 نقطة تركيز + شارة Top 3",
    rankRangeLabel: "#1",
  },
  {
    id: "w_r2",
    minRank: 2,
    maxRank: 2,
    minExp: 400,
    star1Crates: 0,
    focusPoints: 200,
    top3BadgeOnly: true,
    labelEn: "200 Focus Points + Top 3 Badge",
    labelAr: "200 نقطة تركيز + شارة Top 3",
    rankRangeLabel: "#2",
  },
  {
    id: "w_r3",
    minRank: 3,
    maxRank: 3,
    minExp: 300,
    star1Crates: 0,
    focusPoints: 150,
    top3BadgeOnly: true,
    labelEn: "150 Focus Points + Top 3 Badge",
    labelAr: "150 نقطة تركيز + شارة Top 3",
    rankRangeLabel: "#3",
  },
  {
    id: "w_r4_100",
    minRank: 4,
    maxRank: 100,
    minExp: 150,
    star1Crates: 0,
    focusPoints: 75,
    labelEn: "+75 Focus Points",
    labelAr: "+75 نقطة تركيز",
    rankRangeLabel: "#4 – #100",
  },
];

export function resolveLeaderboardBracket(
  brackets: readonly LeaderboardRewardBracket[],
  rank: number,
  exp: number
): LeaderboardRewardBracket | null {
  if (!Number.isFinite(rank) || rank < 1 || rank > 10000) return null;
  if (!Number.isFinite(exp) || exp < 0) return null;
  for (const bracket of brackets) {
    if (rank <= bracket.maxRank && exp >= bracket.minExp) {
      return bracket;
    }
  }
  return null;
}

export function resolveMonthlyGeneralReward(
  rank: number,
  exp: number
): LeaderboardRewardBracket | null {
  return resolveLeaderboardBracket(MONTHLY_GENERAL_REWARD_BRACKETS, rank, exp);
}

export function resolveWeeklySeasonReward(
  rank: number,
  exp: number
): LeaderboardRewardBracket | null {
  return resolveLeaderboardBracket(WEEKLY_SEASON_REWARD_BRACKETS, rank, exp);
}

export function getNextBracketHint(
  boardType: Exclude<LeaderboardType, "yearly_general">,
  rank: number,
  exp: number
): { target: LeaderboardRewardBracket; expNeeded: number; rankNeeded: number } | null {
  const brackets =
    boardType === "monthly_general"
      ? MONTHLY_GENERAL_REWARD_BRACKETS
      : WEEKLY_SEASON_REWARD_BRACKETS;
  const current = resolveLeaderboardBracket(brackets, rank, exp);
  const currentIdx = current ? brackets.findIndex((b) => b.id === current.id) : brackets.length;
  if (currentIdx === 0) return null;
  const target = brackets[currentIdx - 1];
  return {
    target,
    expNeeded: Math.max(0, target.minExp - exp),
    rankNeeded: Math.max(0, rank - target.maxRank),
  };
}

function sumDailyHistoryPeriodExp(
  dailyHistory: Record<string, DailyLog>,
  prefix: string,
  field: "generalExpEarned" | "seasonExpEarned",
  dailyCap: number
): number {
  let sum = 0;
  for (const [dateKey, log] of Object.entries(dailyHistory)) {
    if (!dateKey.startsWith(prefix)) continue;
    const raw = typeof log?.[field] === "number" ? log[field] : 0;
    sum += Math.min(dailyCap, rewardCount(raw));
  }
  return sum;
}

export function getActiveSubscriptionTier(
  state: Pick<GameState, "subscription">,
  nowMs: number = Date.now()
): SubscriptionTier {
  const sub = resolveActiveSubscription(state.subscription, nowMs);
  if (!sub || !sub.tier || sub.tier === "none" || !sub.expiresAt) return "none";
  const expMs = Date.parse(sub.expiresAt);
  if (!Number.isFinite(expMs) || expMs <= nowMs) return "none";
  return sub.tier;
}

export function getSubscriptionDaysRemaining(
  state: Pick<GameState, "subscription">,
  nowMs: number = Date.now()
): number {
  const sub = resolveActiveSubscription(state.subscription, nowMs);
  if (!sub || sub.tier === "none" || !sub.expiresAt) return 0;
  const diffMs = Date.parse(sub.expiresAt) - nowMs;
  if (diffMs <= 0) return 0;
  return Math.max(1, Math.ceil(diffMs / DAY_MS));
}

/**
 * Applies a subscription grant with strict separate-tier pass queuing:
 * - Different tiers NEVER merge days (fixes the 365d + 7d = 372d bug).
 * - Only the SAME tier stacks/extends.
 * - Higher tier (non-upgrade) pauses the active lower pass with its exact remainingMs
 *   and activates the higher pass with ONLY its own duration.
 * - Lower tier received while a higher pass is active is stored directly as paused
 *   with its full duration (never discarded, never merged into the higher pass).
 * - Paid price-difference upgrade (`grant.isUpgrade === true`) replaces the credited
 *   paid chain (`newEnd = max(currentEnd, originalStart + targetDays)`) without pausing
 *   the credited chain; any separate pre-existing paused passes are preserved.
 */
export function applySubscriptionGrant(
  current: SubscriptionState | undefined,
  grant: SubscriptionGrant,
  nowMs: number = Date.now()
): SubscriptionState {
  const days = Math.max(0, Math.floor(grant.days));
  if (days <= 0) {
    return resolveActiveSubscription(current, nowMs);
  }

  const cur = resolveActiveSubscription(current, nowMs);
  const existingPaused = Array.isArray(cur.pausedPasses)
    ? cur.pausedPasses.map((p) => ({ ...p }))
    : [];
  const curExpMs = cur.expiresAt ? Date.parse(cur.expiresAt) : 0;
  const isActive =
    Boolean(cur.tier && cur.tier !== "none") &&
    Number.isFinite(curExpMs) &&
    curExpMs > nowMs;

  const paidEgpDelta =
    typeof grant.paidEgpDelta === "number" && Number.isFinite(grant.paidEgpDelta)
      ? Math.max(0, grant.paidEgpDelta)
      : 0;
  const paidUsdDelta =
    typeof grant.paidUsdDelta === "number" && Number.isFinite(grant.paidUsdDelta)
      ? Math.max(0, grant.paidUsdDelta)
      : 0;
  const grantSource = grant.source ?? "gift";

  // 1. No active pass -> activate grant directly with its own duration
  if (!isActive) {
    return {
      tier: grant.tier,
      expiresAt: new Date(nowMs + days * DAY_MS).toISOString(),
      startedAt: new Date(nowMs).toISOString(),
      durationDays: days,
      paidEgp: paidEgpDelta,
      paidUsd: paidUsdDelta,
      source: grantSource,
      ...(existingPaused.length > 0 ? { pausedPasses: existingPaused } : {}),
    };
  }

  const curRank = SUBSCRIPTION_TIER_RANK[cur.tier];
  const grantRank = SUBSCRIPTION_TIER_RANK[grant.tier];

  // 2. Same tier -> stack / extend duration
  if (grantRank === curRank) {
    const nextExpiresAt = new Date(curExpMs + days * DAY_MS).toISOString();
    const nextSource =
      grant.source === "purchase" ? "purchase" : cur.source ?? grantSource;
    const nextPaidEgp =
      grant.source === "purchase"
        ? Math.round(((cur.paidEgp ?? 0) + paidEgpDelta) * 100) / 100
        : cur.paidEgp;
    const nextPaidUsd =
      grant.source === "purchase"
        ? Math.round(((cur.paidUsd ?? 0) + paidUsdDelta) * 100) / 100
        : cur.paidUsd;

    return {
      tier: cur.tier,
      expiresAt: nextExpiresAt,
      ...(cur.startedAt ? { startedAt: cur.startedAt } : {}),
      durationDays: Math.max(cur.durationDays ?? 0, days),
      ...(nextPaidEgp !== undefined ? { paidEgp: nextPaidEgp } : {}),
      ...(nextPaidUsd !== undefined ? { paidUsd: nextPaidUsd } : {}),
      source: nextSource,
      ...(existingPaused.length > 0 ? { pausedPasses: existingPaused } : {}),
    };
  }

  // 3. Higher tier than active pass
  if (grantRank > curRank) {
    // 3a. Real paid price-difference upgrade replaces the credited paid chain
    if (grant.isUpgrade) {
      const inferredPriorDays =
        cur.durationDays && cur.durationDays > 0 ? cur.durationDays : 30;
      const origStartMs =
        cur.startedAt && Number.isFinite(Date.parse(cur.startedAt))
          ? Date.parse(cur.startedAt)
          : Math.max(0, curExpMs - inferredPriorDays * DAY_MS);
      const nextEndMs = Math.max(curExpMs, origStartMs + days * DAY_MS);
      const nextPaidEgp =
        cur.source === "purchase" ? (cur.paidEgp ?? 0) + paidEgpDelta : paidEgpDelta;
      const nextPaidUsd =
        cur.source === "purchase" ? (cur.paidUsd ?? 0) + paidUsdDelta : paidUsdDelta;
      return {
        tier: grant.tier,
        expiresAt: new Date(nextEndMs).toISOString(),
        startedAt: new Date(origStartMs).toISOString(),
        durationDays: Math.max(cur.durationDays ?? 0, days),
        paidEgp: Math.round(nextPaidEgp * 100) / 100,
        paidUsd: Math.round(nextPaidUsd * 100) / 100,
        source: "purchase",
        ...(existingPaused.length > 0 ? { pausedPasses: existingPaused } : {}),
      };
    }

    // 3b. Non-upgrade higher tier -> pause lower pass with exact remainingMs; higher gets ONLY its own days
    const pausedEntry = {
      tier: cur.tier as Exclude<SubscriptionTier, "none">,
      remainingMs: Math.max(0, curExpMs - nowMs),
      source: cur.source ?? "gift",
      pausedAt: new Date(nowMs).toISOString(),
      ...(typeof cur.durationDays === "number" && cur.durationDays > 0
        ? { durationDays: cur.durationDays }
        : {}),
    };
    const nextPaused =
      pausedEntry.remainingMs > 0
        ? [...existingPaused, pausedEntry]
        : existingPaused;

    return {
      tier: grant.tier,
      expiresAt: new Date(nowMs + days * DAY_MS).toISOString(),
      startedAt: new Date(nowMs).toISOString(),
      durationDays: days,
      paidEgp: paidEgpDelta,
      paidUsd: paidUsdDelta,
      source: grantSource,
      ...(nextPaused.length > 0 ? { pausedPasses: nextPaused } : {}),
    };
  }

  // 4. Lower tier than active pass -> store directly as paused with full duration (never merge!)
  const pausedLower = {
    tier: grant.tier,
    remainingMs: days * DAY_MS,
    source: grantSource,
    pausedAt: new Date(nowMs).toISOString(),
    durationDays: days,
  };
  return {
    ...cur,
    pausedPasses: [...existingPaused, pausedLower],
  };
}

export function getSeasonTrackMaxLoop2Level(tier: SubscriptionTier): number {
  if (tier === "legendary") return 100;
  if (tier === "premium") return 50;
  return 0;
}

export function getSeasonTrackInfo(
  state: Pick<
    GameState,
    | "season"
    | "subscription"
    | "seasonTrackExp"
    | "seasonLoop"
    | "seasonTrackLevel"
    | "seasonTrackLevelExp"
    | "loop1MaxCrateLevelAwarded"
    | "loop2MaxCrateLevelAwarded"
  >,
  nowMs: number = Date.now()
): {
  tier: SubscriptionTier;
  totalTrackExp: number;
  loop: 1 | 2;
  level: number;
  levelExp: number;
  maxLoop2Level: number;
  maxWeeklyCrates: number;
} {
  const tier = getActiveSubscriptionTier(state, nowMs);
  const maxLoop2Level = getSeasonTrackMaxLoop2Level(tier);
  const totalTrackExp =
    typeof state.seasonTrackExp === "number" && Number.isFinite(state.seasonTrackExp)
      ? Math.max(0, state.seasonTrackExp)
      : Math.max(0, state.season.totalExp);

  if (totalTrackExp >= EXP_PER_PRESTIGE && maxLoop2Level > 0) {
    const loop2Exp = totalTrackExp - EXP_PER_PRESTIGE;
    const rawLoop2Lvl = 1 + Math.floor(loop2Exp / EXP_PER_LEVEL);
    const level = Math.min(maxLoop2Level, rawLoop2Lvl);
    const levelExp =
      level >= maxLoop2Level && rawLoop2Lvl >= maxLoop2Level
        ? Math.min(EXP_PER_LEVEL, loop2Exp - (maxLoop2Level - 1) * EXP_PER_LEVEL)
        : loop2Exp % EXP_PER_LEVEL;
    return {
      tier,
      totalTrackExp,
      loop: 2,
      level,
      levelExp,
      maxLoop2Level,
      maxWeeklyCrates: 100 + maxLoop2Level,
    };
  }

  const rawLoop1Lvl = 1 + Math.floor(totalTrackExp / EXP_PER_LEVEL);
  const level = Math.min(MAX_LEVEL, rawLoop1Lvl);
  const levelExp =
    level >= MAX_LEVEL
      ? Math.min(EXP_PER_LEVEL, totalTrackExp - (MAX_LEVEL - 1) * EXP_PER_LEVEL)
      : totalTrackExp % EXP_PER_LEVEL;
  return {
    tier,
    totalTrackExp,
    loop: 1,
    level,
    levelExp,
    maxLoop2Level,
    maxWeeklyCrates: 100 + maxLoop2Level,
  };
}

/**
 * Advances the Season Crate Track by `addedTrackExp` and spawns all Loop 1 (Lv. 2–100)
 * and Loop 2 (Premium: 1–50, Legendary: 1–100) crates without touching the Weekly
 * Leaderboard Season score.
 */
export function advanceSeasonCrateTrack(
  state: GameState,
  addedTrackExp: number,
  effectiveNow: number,
  nowMsForTier: number = effectiveNow
): { state: GameState; cratesEarned: Crate[]; seasonTrackLevelsGained: number } {
  const safeAdd = rewardCount(addedTrackExp);
  const tier = getActiveSubscriptionTier(state, nowMsForTier);
  const maxLoop2Level = getSeasonTrackMaxLoop2Level(tier);
  const prevTrackExp =
    typeof state.seasonTrackExp === "number" && Number.isFinite(state.seasonTrackExp)
      ? Math.max(0, state.seasonTrackExp)
      : Math.max(0, state.season.totalExp);
  const nextTrackExp = prevTrackExp + safeAdd;

  const prevLoop1Max = Math.max(
    1,
    state.loop1MaxCrateLevelAwarded ??
      state.season.highestRewardedSeasonLevel ??
      state.season.level ??
      1
  );
  const prevLoop2Max = Math.max(0, state.loop2MaxCrateLevelAwarded ?? 0);

  const cratesEarned: Crate[] = [];
  let nextLoop1Max = prevLoop1Max;
  let nextLoop2Max = prevLoop2Max;

  // Loop 1 crates (Lv. 2..100; Lv. 1 is the free starter gift)
  const targetLoop1Level = Math.min(
    MAX_LEVEL,
    1 + Math.floor(nextTrackExp / EXP_PER_LEVEL)
  );
  for (let lvl = prevLoop1Max + 1; lvl <= targetLoop1Level; lvl += 1) {
    const type = getCrateTypeForSeasonLevel(lvl);
    cratesEarned.push({
      id: createId(`l1_${type}`),
      type,
      sourceLevel: lvl,
      earnedAt: effectiveNow,
    });
    nextLoop1Max = lvl;
  }

  // Loop 2 crates (Premium: Lv. 1..50; Legendary: Lv. 1..100)
  if (nextTrackExp >= EXP_PER_PRESTIGE && maxLoop2Level > 0) {
    const loop2Exp = nextTrackExp - EXP_PER_PRESTIGE;
    const targetLoop2Level = Math.min(
      maxLoop2Level,
      1 + Math.floor(loop2Exp / EXP_PER_LEVEL)
    );
    for (let lvl = prevLoop2Max + 1; lvl <= targetLoop2Level; lvl += 1) {
      const type = getCrateTypeForSeasonLevel(lvl);
      cratesEarned.push({
        id: createId(`l2_${type}`),
        type,
        sourceLevel: 100 + lvl,
        earnedAt: effectiveNow,
      });
      nextLoop2Max = lvl;
    }
  }

  const nextInfo = getSeasonTrackInfo(
    {
      ...state,
      seasonTrackExp: nextTrackExp,
      loop1MaxCrateLevelAwarded: nextLoop1Max,
      loop2MaxCrateLevelAwarded: nextLoop2Max,
    },
    nowMsForTier
  );
  const seasonTrackLevelsGained =
    nextLoop1Max - prevLoop1Max + (nextLoop2Max - prevLoop2Max);

  const nextState: GameState = {
    ...state,
    seasonTrackExp: nextTrackExp,
    seasonLoop: nextInfo.loop,
    seasonTrackLevel: nextInfo.level,
    seasonTrackLevelExp: nextInfo.levelExp,
    loop1MaxCrateLevelAwarded: nextLoop1Max,
    loop2MaxCrateLevelAwarded: nextLoop2Max,
    unopenedCrates:
      cratesEarned.length > 0
        ? [...state.unopenedCrates, ...cratesEarned]
        : state.unopenedCrates,
  };

  return { state: nextState, cratesEarned, seasonTrackLevelsGained };
}

export const STAR2_MILESTONE_LEVELS = new Set<number>([25, 50, 75]);
export const STAR3_MILESTONE_LEVEL = 100;
export const MILESTONE_LEVELS = new Set<number>([25, 50, 75, 100]);

export const MAX_ITEM_STACK = 100;

export const OVERFLOW_DUPLICATE_EXP: Record<ItemRarity, number> = {
  common: 2,
  rare: 3,
  epic: 5,
  legendary: 10,
};

export function getOverflowDuplicateExp(rarity: ItemRarity): number {
  return OVERFLOW_DUPLICATE_EXP[rarity];
}

export const CRATE_STAR_COPY_COUNTS: Record<CrateStarTier, Record<Rarity, number>> = {
  1: { common: 1, rare: 1, epic: 1, legendary: 1 },
  2: { common: 7, rare: 4, epic: 2, legendary: 1 },
  3: { common: 30, rare: 18, epic: 9, legendary: 4 },
};

const STAR1_RARITY_WEIGHTS: Record<Rarity, number> = {
  common: 60,
  rare: 25,
  epic: 12,
  legendary: 3,
};

const STAR2_RARITY_WEIGHTS: Record<Rarity, number> = {
  common: 30,
  rare: 30,
  epic: 30,
  legendary: 10,
};

const STAR3_BASE_RARITY_WEIGHTS: Record<Rarity, number> = {
  common: 15,
  rare: 15,
  epic: 15,
  legendary: 55,
};

const ALL_RARITIES: Rarity[] = ["common", "rare", "epic", "legendary"];

export function normalizeCrateType(raw: string | undefined | null): CrateType {
  if (raw === "star3") return "star3";
  if (raw === "star2" || raw === "golden") return "star2";
  return "star1";
}

export function getCrateTypeForSeasonLevel(level: number): CrateType {
  if (level >= STAR3_MILESTONE_LEVEL) return "star3";
  if (STAR2_MILESTONE_LEVELS.has(level)) return "star2";
  return "star1";
}

export function getBaseCrateStar(type: CrateType): CrateStarTier {
  if (type === "star3") return 3;
  if (type === "star2") return 2;
  return 1;
}

/**
 * Rolls final crate star tier based on base crate type:
 * - Standard (star1): 80% 1★ / 18% 2★ / 2% 3★
 * - Guaranteed 2★ (star2): 90% 2★ / 10% 3★
 * - Guaranteed 3★ (star3): 100% 3★
 */
export function rollCrateFinalStar(
  type: CrateType,
  rng: () => number = Math.random
): CrateStarTier {
  if (type === "star3") return 3;
  const roll = rng() * 100;
  if (type === "star2") {
    return roll < 90 ? 2 : 3;
  }
  if (roll < 80) return 1;
  if (roll < 98) return 2;
  return 3;
}

export function isRarityFullyMaxed(
  state: Pick<GameState, "inventory" | "itemCounts">,
  rarity: Rarity
): boolean {
  const pool = getCrateDropPool(rarity);
  if (pool.length === 0) return true;
  return pool.every((item) => getItemCopyCount(state, item.id) >= MAX_ITEM_STACK);
}

/**
 * Strict Anti-Max & Equal Redistribution weights for 3★ Crates:
 * - Base: Common 15% / Rare 15% / Epic 15% / Legendary 55%
 * - If ALL items in Common, Rare, or Epic are 100/100, set its weight to 0%
 *   and divide the removed weight equally among all remaining eligible rarities
 *   (including Legendary).
 */
export function getStar3RarityWeights(
  state: Pick<GameState, "inventory" | "itemCounts">
): Record<Rarity, number> {
  const weights: Record<Rarity, number> = { ...STAR3_BASE_RARITY_WEIGHTS };
  const nonLegendary: Rarity[] = ["common", "rare", "epic"];
  let removedWeight = 0;
  const remaining: Rarity[] = [];

  for (const r of nonLegendary) {
    if (isRarityFullyMaxed(state, r)) {
      removedWeight += weights[r];
      weights[r] = 0;
    } else {
      remaining.push(r);
    }
  }
  remaining.push("legendary");

  if (removedWeight > 0 && remaining.length > 0) {
    const share = removedWeight / remaining.length;
    for (const r of remaining) {
      weights[r] += share;
    }
  }
  return weights;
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

export const FIRST_FOCUS_XP=10, MINUTES_PER_XP=10;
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
  const log = state.dailyHistory[dateKey];
  if (!log) return createEmptyDailyLog(dateKey);
  return {
    ...log,
    generalExpEarned: rewardCount(log.generalExpEarned),
    seasonExpEarned: rewardCount(log.seasonExpEarned),
    seasonTrackExpEarned: rewardCount(log.seasonTrackExpEarned, rewardCount(log.seasonExpEarned)),
    focusedMinutes: rewardCount(log.focusedMinutes),
    pomodoroSessions: rewardCount(log.pomodoroSessions),
    studyStars: rewardCount(log.studyStars),
  };
}

export function getDisplayStreak(
  streak: StreakState,
  todayKey: string
): number {
  if (!streak.lastCompletedDate) return 0;
  const diff = daysBetweenDateKeys(streak.lastCompletedDate, todayKey);
  if (diff === 0 || diff === 1) return rewardCount(streak.current);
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
  const nextCurrent = diff === 1 ? rewardCount(streak.current) + 1 : 1;
  return {
    current: nextCurrent,
    best: Math.max(rewardCount(streak.best), nextCurrent),
    lastCompletedDate: todayKey,
  };
}

export function createInitialGameState(now: number = Date.now()): GameState {
  const todayKey = formatDateKey(now);
  const curSeason = getCurrentSeason(now);
  const curMonth = getCurrentMonth(now);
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
      rewardedGeneralLevelCycle: 0,
      rewardedGeneralLevel: 1,
      rewardedBoostCount: 0,
    },
    season: {
      number: 1,
      level: 1,
      exp: 0,
      totalExp: 0,
      startTimestamp: curSeason.startsAt,
      starterGiftSeasonNumber: 1,
    },
    bankedMinutes: 0,
    bankedHalfStar: 0,
    halfStarRolloverDate: todayKey,
    focusPoints: 0,
    focusPointsSpent: 0,
    focusPointsDaily: {},
    focusPointsWeekly: {},
    claimedAchievementIds: [],
    streaks: {
      pomodoro: { current: 0, best: 0, lastCompletedDate: null },
      tasks: { current: 0, best: 0, lastCompletedDate: null },
      studyHub: { current: 0, best: 0, lastCompletedDate: null },
    },
    tasksByDate: {},
    dailyHistory: {
      [todayKey]: createEmptyDailyLog(todayKey),
    },
    unopenedCrates: [
      {
        id: "starter_s1_lv1",
        type: "star1",
        sourceLevel: 1,
        earnedAt: now,
      },
    ],
    subscription: {
      tier: "none",
      expiresAt: null,
    },
    seasonTrackExp: 0,
    seasonLoop: 1,
    seasonTrackLevel: 1,
    seasonTrackLevelExp: 0,
    loop1MaxCrateLevelAwarded: 1,
    loop2MaxCrateLevelAwarded: 0,
    monthlyGeneralExp: 0,
    monthlyPeriodId: curMonth.periodKey,
    yearlyGeneralExp: 0,
    yearlyPeriodId: getCurrentYearPeriodId(now),
    seasonLeaderboardExp: 0,
    seasonPeriodId: curSeason.seasonId,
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
    avatar: createDefaultAvatarState(),
    rollbackNonce: 0,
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
  const season = state.season;
  if (!(season.level >= 1 && Number.isFinite(season.level)) ||
      season.totalExp !== rewardCount(season.totalExp) || season.exp !== rewardCount(season.exp)) {
    nextSeason = { ...season, level: Math.max(1, rewardCount(season.level)),
      totalExp: rewardCount(season.totalExp), exp: rewardCount(season.exp) };
  }

  let nextSeasonTrackExp =
    typeof state.seasonTrackExp === "number" && Number.isFinite(state.seasonTrackExp)
      ? Math.max(0, state.seasonTrackExp)
      : nextSeason.totalExp;
  let nextSeasonLoop: 1 | 2 = state.seasonLoop === 2 ? 2 : 1;
  let nextSeasonTrackLevel = state.seasonTrackLevel ?? state.season.level;
  let nextSeasonTrackLevelExp = state.seasonTrackLevelExp ?? state.season.exp;
  let nextLoop1Max = state.loop1MaxCrateLevelAwarded ?? state.season.level;
  let nextLoop2Max = state.loop2MaxCrateLevelAwarded ?? 0;

  const curSeason = getCurrentSeason(effectiveNow);
  const curMonthId = getCurrentMonth(effectiveNow).periodKey;
  const curYearId = getCurrentYearPeriodId(effectiveNow);
  let periodFieldsChanged = nextSeason !== state.season || nextSeasonTrackExp !== state.seasonTrackExp;

  // Unified ISO Weekly UTC Season rollover (Season + Season Leaderboard + Rank Rewards)
  if (isWeeklySeasonId(state.seasonPeriodId)) {
    if (state.seasonPeriodId !== curSeason.seasonId) {
      nextSeason = {
        number: state.season.number + 1,
        level: 1,
        exp: 0,
        totalExp: 0,
        startTimestamp: curSeason.startsAt,
      };
      nextSeasonTrackExp = 0;
      nextSeasonLoop = 1;
      nextSeasonTrackLevel = 1;
      nextSeasonTrackLevelExp = 0;
      nextLoop1Max = 1;
      nextLoop2Max = 0;
      seasonReset = true;
    } else if (state.season.startTimestamp !== curSeason.startsAt) {
      nextSeason = {
        ...nextSeason,
        startTimestamp: curSeason.startsAt,
      };
      periodFieldsChanged = true;
    }
  } else if (state.seasonPeriodId === curMonthId) {
    // Safe in-place migration from current calendar month ("YYYY-MM") to active ISO week ("YYYY-Www")
    // without resetting season level, EXP, track progress, or crates.
    if (state.season.startTimestamp !== curSeason.startsAt) {
      nextSeason = {
        ...nextSeason,
        startTimestamp: curSeason.startsAt,
      };
    }
    periodFieldsChanged = true;
  } else {
    // Legacy state (older month or missing seasonPeriodId):
    // Roll over if started before the current ISO week, otherwise migrate in place.
    if (state.season.startTimestamp < curSeason.startsAt) {
      nextSeason = {
        number: state.season.number + 1,
        level: 1,
        exp: 0,
        totalExp: 0,
        startTimestamp: curSeason.startsAt,
      };
      nextSeasonTrackExp = 0;
      nextSeasonLoop = 1;
      nextSeasonTrackLevel = 1;
      nextSeasonTrackLevelExp = 0;
      nextLoop1Max = 1;
      nextLoop2Max = 0;
      seasonReset = true;
    } else {
      if (state.season.startTimestamp !== curSeason.startsAt) {
        nextSeason = {
          ...nextSeason,
          startTimestamp: curSeason.startsAt,
        };
      }
      periodFieldsChanged = true;
    }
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

  // Migrate legacy crate types ("golden" -> "star2", "normal" -> "star1")
  let cratesChanged = false;
  let nextUnopenedCrates: Crate[] = state.unopenedCrates.map((crate) => {
    const normalized = normalizeCrateType(crate.type as string);
    if (normalized !== (crate.type as string)) {
      cratesChanged = true;
      return { ...crate, type: normalized };
    }
    return crate;
  });
  if (!cratesChanged) {
    nextUnopenedCrates = state.unopenedCrates;
  }

  // Grant 1 free Lv. 1 Standard (1★) starter crate once per season cycle
  if (nextSeason.starterGiftSeasonNumber !== nextSeason.number) {
    nextSeason = {
      ...nextSeason,
      starterGiftSeasonNumber: nextSeason.number,
    };
    nextUnopenedCrates = [
      {
        id: `starter_s${nextSeason.number}_lv1`,
        type: "star1",
        sourceLevel: 1,
        earnedAt: effectiveNow,
      },
      ...nextUnopenedCrates,
    ];
    cratesChanged = true;
  }

  // Period-scoped leaderboard counters (unified ISO weekly season + UTC month/year)
  let nextMonthlyPeriodId = state.monthlyPeriodId ?? curMonthId;
  let nextMonthlyGeneralExp =
    typeof state.monthlyGeneralExp === "number" && Number.isFinite(state.monthlyGeneralExp)
      ? Math.max(0, Math.floor(state.monthlyGeneralExp))
      : sumDailyHistoryPeriodExp(state.dailyHistory, curMonthId, "generalExpEarned", DAILY_GENERAL_EXP_CAP);
  if (state.monthlyPeriodId === undefined || state.monthlyGeneralExp !== nextMonthlyGeneralExp) {
    periodFieldsChanged = true;
  }
  if (nextMonthlyPeriodId !== curMonthId) {
    nextMonthlyPeriodId = curMonthId;
    nextMonthlyGeneralExp = 0;
    periodFieldsChanged = true;
  }

  let nextYearlyPeriodId = state.yearlyPeriodId ?? curYearId;
  let nextYearlyGeneralExp =
    typeof state.yearlyGeneralExp === "number" && Number.isFinite(state.yearlyGeneralExp)
      ? Math.max(0, Math.floor(state.yearlyGeneralExp))
      : sumDailyHistoryPeriodExp(state.dailyHistory, curYearId, "generalExpEarned", DAILY_GENERAL_EXP_CAP);
  if (state.yearlyPeriodId === undefined || state.yearlyGeneralExp !== nextYearlyGeneralExp) {
    periodFieldsChanged = true;
  }
  if (nextYearlyPeriodId !== curYearId) {
    nextYearlyPeriodId = curYearId;
    nextYearlyGeneralExp = 0;
    periodFieldsChanged = true;
  }

  let nextSeasonPeriodId = state.seasonPeriodId ?? curSeason.seasonId;
  let nextSeasonLeaderboardExp = seasonReset
    ? 0
    : typeof state.seasonLeaderboardExp === "number" && Number.isFinite(state.seasonLeaderboardExp)
      ? Math.max(0, Math.floor(state.seasonLeaderboardExp))
      : nextSeason.totalExp;
  if (state.seasonPeriodId === undefined || state.seasonLeaderboardExp !== nextSeasonLeaderboardExp) {
    periodFieldsChanged = true;
  }
  if (nextSeasonPeriodId !== curSeason.seasonId) {
    nextSeasonPeriodId = curSeason.seasonId;
    if (seasonReset) {
      nextSeasonLeaderboardExp = 0;
    }
    periodFieldsChanged = true;
  }

  // Lazy auto-resume for paused lower-tier passes when the active pass expires
  const resolvedSub = state.subscription
    ? resolveActiveSubscription(state.subscription, realNow)
    : undefined;
  const subChanged = Boolean(
    state.subscription &&
      resolvedSub &&
      (resolvedSub.tier !== state.subscription.tier ||
        resolvedSub.expiresAt !== state.subscription.expiresAt ||
        (resolvedSub.pausedPasses?.length ?? 0) !==
          (state.subscription.pausedPasses?.length ?? 0))
  );

  // Pre-v1.2.2 baseline migration: initialize Level-Up & Character Boost FP
  // watermarks to current progression with ZERO local payout (retroactive FP
  // for existing players is delivered once via user_inbox).
  const g = state.general;
  const boost = rewardCount(g.boost);
  const level = Math.max(1, rewardCount(g.level));
  const nextGeneral = {
    ...g, boost, level,
    exp: rewardCount(g.exp),
    allTimeExp: rewardCount(g.allTimeExp),
    rewardedGeneralLevelCycle: rewardCount(g.rewardedGeneralLevelCycle, boost),
    rewardedGeneralLevel: rewardCount(g.rewardedGeneralLevel, level) || level,
    rewardedBoostCount: rewardCount(g.rewardedBoostCount, boost),
  };
  const needsProgressionFpBaseline = (Object.keys(nextGeneral) as (keyof typeof nextGeneral)[])
    .some(key => nextGeneral[key] !== g[key]);

  if (
    !seasonReset &&
    !streaksChanged &&
    hasTodayLog &&
    !halfStarChanged &&
    !tasksNormalized &&
    !itemCountsChanged &&
    !cratesChanged &&
    !periodFieldsChanged &&
    !subChanged &&
    !needsProgressionFpBaseline
  ) {
    return { state, seasonReset: false };
  }

  return {
    seasonReset,
    state: {
      ...state,
      ...(subChanged && resolvedSub ? { subscription: resolvedSub } : {}),
      ...(needsProgressionFpBaseline ? { general: nextGeneral } : {}),
      season: nextSeason,
      bankedHalfStar: nextBankedHalfStar,
      halfStarRolloverDate: nextRolloverDate,
      tasksByDate: nextTasksByDate,
      itemCounts: nextItemCounts,
      unopenedCrates: nextUnopenedCrates,
      seasonTrackExp: nextSeasonTrackExp,
      seasonLoop: nextSeasonLoop,
      seasonTrackLevel: nextSeasonTrackLevel,
      seasonTrackLevelExp: nextSeasonTrackLevelExp,
      loop1MaxCrateLevelAwarded: nextLoop1Max,
      loop2MaxCrateLevelAwarded: nextLoop2Max,
      monthlyGeneralExp: nextMonthlyGeneralExp,
      monthlyPeriodId: nextMonthlyPeriodId,
      yearlyGeneralExp: nextYearlyGeneralExp,
      yearlyPeriodId: nextYearlyPeriodId,
      seasonLeaderboardExp: nextSeasonLeaderboardExp,
      seasonPeriodId: nextSeasonPeriodId,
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
  _seasonStartTimestamp: number,
  effectiveNow: number
): {
  remainingMs: number;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  formatted: string;
} {
  const info = getCurrentSeason(effectiveNow);
  return {
    remainingMs: info.remainingMs,
    days: info.days,
    hours: info.hours,
    minutes: info.minutes,
    seconds: info.seconds,
    formatted: info.formatted,
  };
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

  const safeRequested = rewardCount(requestedGeneralExp);
  const activeTier = getActiveSubscriptionTier(state, realNow);
  const has2xSub = activeTier !== "none";

  // 1. General EXP (active 2x hits 100/day cap with 50 base effort)
  const rawGenReq = has2xSub ? safeRequested * 2 : safeRequested;
  const remainingGenCap = options.bypassDailyCap
    ? rawGenReq
    : Math.max(0, DAILY_GENERAL_EXP_CAP - todayLog.generalExpEarned);
  const grantedGeneralExp = Math.min(rawGenReq, remainingGenCap);

  // 2. Weekly Leaderboard Season EXP (STRICTLY capped at 200/day for ALL users)
  const rawBoardReq = safeRequested * SEASON_EXP_MULTIPLIER;
  const remainingBoardCap = options.bypassDailyCap
    ? rawBoardReq
    : Math.max(0, DAILY_SEASON_LEADERBOARD_CAP - todayLog.seasonExpEarned);
  const grantedSeasonExp = Math.min(rawBoardReq, remainingBoardCap);

  // 3. Season Crate Track EXP (active 2x runs at 400/day = 2x speed, finishes Lv. 100 in 2.5 days)
  const rawTrackReq = has2xSub
    ? safeRequested * SEASON_EXP_MULTIPLIER * 2
    : safeRequested * SEASON_EXP_MULTIPLIER;
  const dailyTrackCap = has2xSub
    ? DAILY_SEASON_TRACK_CAP_2X
    : DAILY_SEASON_TRACK_CAP_BASE;
  const todayTrackEarned =
    typeof todayLog.seasonTrackExpEarned === "number"
      ? todayLog.seasonTrackExpEarned
      : todayLog.seasonExpEarned;
  const remainingTrackCap = options.bypassDailyCap
    ? rawTrackReq
    : Math.max(0, dailyTrackCap - todayTrackEarned);
  const grantedTrackExp = Math.min(rawTrackReq, remainingTrackCap);

  const capped = !options.bypassDailyCap && grantedGeneralExp < rawGenReq;

  // General Level & Boost Prestige (1,000 EXP per cycle -> reset to Lv 1 + Boost +1)
  const prevCycleExp =
    (Math.max(1, rewardCount(state.general.level)) - 1) * EXP_PER_LEVEL + rewardCount(state.general.exp);
  let newCycleExp = prevCycleExp + grantedGeneralExp;
  const boostsGained = Math.floor(newCycleExp / EXP_PER_PRESTIGE);
  newCycleExp %= EXP_PER_PRESTIGE;

  const newGeneralLevel = 1 + Math.floor(newCycleExp / EXP_PER_LEVEL);
  const newGeneralExp = newCycleExp % EXP_PER_LEVEL;
  const generalLevelsGained =
    boostsGained * MAX_LEVEL + (newGeneralLevel - state.general.level);

  // Weekly Season Leaderboard Level (fair 200/day cap)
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

  const updatedLog: DailyLog = {
    ...todayLog,
    generalExpEarned: options.bypassDailyCap
      ? todayLog.generalExpEarned
      : todayLog.generalExpEarned + grantedGeneralExp,
    seasonExpEarned: options.bypassDailyCap
      ? todayLog.seasonExpEarned
      : todayLog.seasonExpEarned + grantedSeasonExp,
    seasonTrackExpEarned: options.bypassDailyCap
      ? todayTrackEarned
      : todayTrackEarned + grantedTrackExp,
  };

  const curMonthId = getUtcMonthPeriodId(effectiveNow);
  const curYearId = getUtcYearPeriodId(effectiveNow);
  const curWeekId = getUtcWeekSeasonId(effectiveNow);
  const prevMonthly =
    state.monthlyPeriodId === curMonthId ? state.monthlyGeneralExp ?? 0 : 0;
  const prevYearly =
    state.yearlyPeriodId === curYearId ? state.yearlyGeneralExp ?? 0 : 0;
  const prevSeasonLb =
    state.seasonPeriodId === curWeekId ? state.seasonLeaderboardExp ?? state.season.totalExp : 0;

  const prevHighestGeneral =
    state.general.highestRewardedGeneralLevel ?? state.general.level;
  const nextHighestGeneral = Math.max(
    prevHighestGeneral,
    boostsGained > 0 ? MAX_LEVEL : newGeneralLevel
  );
  const prevHighestSeason =
    state.season.highestRewardedSeasonLevel ?? state.season.level;
  const nextHighestSeason = Math.max(prevHighestSeason, newSeasonLevel);

  const nextBoost = state.general.boost + boostsGained;
  const fpDelta = computeProgressionFpDelta({
    prevCycle: state.general.rewardedGeneralLevelCycle ?? state.general.boost,
    prevLevel: state.general.rewardedGeneralLevel ?? state.general.level,
    prevBoostRewarded: state.general.rewardedBoostCount ?? state.general.boost,
    nextCycle: nextBoost,
    nextLevel: newGeneralLevel,
  });
  const totalProgressionFp = fpDelta.levelFp + fpDelta.boostFp;

  const preTrackState: GameState = {
    ...state,
    ...(totalProgressionFp > 0
      ? {
          focusPoints:
            rewardCount(state.focusPoints) + totalProgressionFp,
        }
      : {}),
    general: {
      level: newGeneralLevel,
      exp: newGeneralExp,
      boost: nextBoost,
      allTimeExp: state.general.allTimeExp + grantedGeneralExp,
      highestRewardedGeneralLevel: nextHighestGeneral,
      rewardedGeneralLevelCycle: fpDelta.nextRewardedCycle,
      rewardedGeneralLevel: fpDelta.nextRewardedLevel,
      rewardedBoostCount: fpDelta.nextRewardedBoost,
    },
    season: {
      ...state.season,
      level: newSeasonLevel,
      exp: newSeasonExp,
      totalExp: state.season.totalExp + grantedSeasonExp,
      highestRewardedSeasonLevel: nextHighestSeason,
    },
    monthlyPeriodId: curMonthId,
    monthlyGeneralExp: options.bypassDailyCap ? prevMonthly : prevMonthly + grantedGeneralExp,
    yearlyPeriodId: curYearId,
    yearlyGeneralExp: options.bypassDailyCap ? prevYearly : prevYearly + grantedGeneralExp,
    seasonPeriodId: curWeekId,
    seasonLeaderboardExp: options.bypassDailyCap ? prevSeasonLb : prevSeasonLb + grantedSeasonExp,
    dailyHistory: {
      ...state.dailyHistory,
      [todayKey]: updatedLog,
    },
  };

  const trackRes = advanceSeasonCrateTrack(
    preTrackState,
    grantedTrackExp,
    effectiveNow,
    realNow
  );

  return {
    state: trackRes.state,
    summary: {
      requestedGeneralExp: safeRequested,
      grantedGeneralExp,
      grantedSeasonExp,
      capped,
      generalLevelsGained,
      boostsGained,
      seasonLevelsGained,
      cratesEarned: trackRes.cratesEarned,
      generalLevelFpEarned: fpDelta.levelFp,
      boostFpEarned: fpDelta.boostFp,
    },
  };
}

/**
 * Reverses previously granted Daily To-Do EXP when a completed task is
 * unchecked or deleted. Recomputes General, Season, and Track levels downward
 * cleanly while NEVER lowering anti-farming high-water marks or removing
 * already-claimed crates/inventory.
 */
export function revokeGeneralExp(
  inputState: GameState,
  deduct: { general: number; season: number; track: number },
  realNow: number = Date.now()
): GameState {
  const safeGen = rewardCount(deduct.general);
  const safeSea = rewardCount(deduct.season);
  const safeTrk = rewardCount(deduct.track);
  if (safeGen === 0 && safeSea === 0 && safeTrk === 0) {
    return inputState;
  }

  const effectiveNow = getEffectiveNow(inputState, realNow);
  const todayKey = formatDateKey(effectiveNow);
  const todayLog = getOrCreateDailyLog(inputState, todayKey);

  // Preserve anti-farming high-water marks (never lower!)
  const preservedHighestGen = Math.max(
    inputState.general.highestRewardedGeneralLevel ?? inputState.general.level,
    inputState.general.level
  );
  const preservedHighestSea = Math.max(
    inputState.season.highestRewardedSeasonLevel ?? inputState.season.level,
    inputState.season.level
  );
  const preservedLoop1Max = Math.max(
    1,
    inputState.loop1MaxCrateLevelAwarded ?? preservedHighestSea
  );
  const preservedLoop2Max = Math.max(
    0,
    inputState.loop2MaxCrateLevelAwarded ?? 0
  );

  // 1. General EXP / Level / Boost downward recalculation
  const totalGenCycleExp =
    inputState.general.boost * EXP_PER_PRESTIGE +
    (inputState.general.level - 1) * EXP_PER_LEVEL +
    inputState.general.exp;
  const nextGenCycleExp = Math.max(0, totalGenCycleExp - safeGen);
  const nextBoost = Math.floor(nextGenCycleExp / EXP_PER_PRESTIGE);
  const remGenCycleExp = nextGenCycleExp % EXP_PER_PRESTIGE;
  const nextGeneralLevel = 1 + Math.floor(remGenCycleExp / EXP_PER_LEVEL);
  const nextGeneralExp = remGenCycleExp % EXP_PER_LEVEL;

  // 2. Weekly Season EXP / Level downward recalculation
  const prevSeasonTotal = Math.max(0, inputState.season.totalExp);
  const nextSeasonTotal = Math.max(0, prevSeasonTotal - safeSea);
  const nextSeasonLevel = Math.min(
    MAX_LEVEL,
    1 + Math.floor(nextSeasonTotal / EXP_PER_LEVEL)
  );
  const nextSeasonExp =
    nextSeasonLevel >= MAX_LEVEL
      ? Math.min(EXP_PER_LEVEL, nextSeasonTotal - (MAX_LEVEL - 1) * EXP_PER_LEVEL)
      : nextSeasonTotal % EXP_PER_LEVEL;

  // 3. Season Crate Track EXP downward recalculation (high-water marks preserved!)
  const prevTrackExp =
    typeof inputState.seasonTrackExp === "number" &&
    Number.isFinite(inputState.seasonTrackExp)
      ? Math.max(0, inputState.seasonTrackExp)
      : prevSeasonTotal;
  const nextTrackExp = Math.max(0, prevTrackExp - safeTrk);

  const curMonthId = getUtcMonthPeriodId(effectiveNow);
  const curYearId = getUtcYearPeriodId(effectiveNow);
  const curWeekId = getUtcWeekSeasonId(effectiveNow);

  const prevTrackEarned =
    typeof todayLog.seasonTrackExpEarned === "number"
      ? todayLog.seasonTrackExpEarned
      : todayLog.seasonExpEarned;

  const updatedLog: DailyLog = {
    ...todayLog,
    generalExpEarned: Math.max(0, todayLog.generalExpEarned - safeGen),
    seasonExpEarned: Math.max(0, todayLog.seasonExpEarned - safeSea),
    seasonTrackExpEarned: Math.max(0, prevTrackEarned - safeTrk),
  };

  const baseState: GameState = {
    ...inputState,
    general: {
      level: nextGeneralLevel,
      exp: nextGeneralExp,
      boost: nextBoost,
      allTimeExp: Math.max(0, inputState.general.allTimeExp - safeGen),
      highestRewardedGeneralLevel: preservedHighestGen,
      rewardedGeneralLevelCycle:
        inputState.general.rewardedGeneralLevelCycle ?? inputState.general.boost,
      rewardedGeneralLevel:
        inputState.general.rewardedGeneralLevel ?? inputState.general.level,
      rewardedBoostCount:
        inputState.general.rewardedBoostCount ?? inputState.general.boost,
    },
    season: {
      ...inputState.season,
      level: nextSeasonLevel,
      exp: nextSeasonExp,
      totalExp: nextSeasonTotal,
      highestRewardedSeasonLevel: preservedHighestSea,
    },
    seasonTrackExp: nextTrackExp,
    loop1MaxCrateLevelAwarded: preservedLoop1Max,
    loop2MaxCrateLevelAwarded: preservedLoop2Max,
    monthlyPeriodId: inputState.monthlyPeriodId ?? curMonthId,
    monthlyGeneralExp:
      inputState.monthlyPeriodId === curMonthId
        ? Math.max(0, (inputState.monthlyGeneralExp ?? 0) - safeGen)
        : inputState.monthlyGeneralExp,
    yearlyPeriodId: inputState.yearlyPeriodId ?? curYearId,
    yearlyGeneralExp:
      inputState.yearlyPeriodId === curYearId
        ? Math.max(0, (inputState.yearlyGeneralExp ?? 0) - safeGen)
        : inputState.yearlyGeneralExp,
    seasonPeriodId: inputState.seasonPeriodId ?? curWeekId,
    seasonLeaderboardExp:
      inputState.seasonPeriodId === curWeekId
        ? Math.max(
            0,
            (inputState.seasonLeaderboardExp ?? prevSeasonTotal) - safeSea
          )
        : inputState.seasonLeaderboardExp,
    dailyHistory: {
      ...inputState.dailyHistory,
      [todayKey]: updatedLog,
    },
  };

  const trackInfo = getSeasonTrackInfo(baseState, realNow);
  return {
    ...baseState,
    seasonLoop: trackInfo.loop,
    seasonTrackLevel: trackInfo.level,
    seasonTrackLevelExp: trackInfo.levelExp,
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
  pomodoroPointsEarned: number;
} {
  const { state } = syncSeasonAndStreaks(inputState, realNow);
  const effectiveNow = getEffectiveNow(state, realNow);
  const todayKey = formatDateKey(effectiveNow);
  const todayLog = getOrCreateDailyLog(state, todayKey);

  const safeMinutes = clampFocusMinutes(focusedMinutes);
  const totalMinutes = rewardCount(state.bankedMinutes) + safeMinutes;
  const studyExpRequested = Math.floor(totalMinutes / MINUTES_PER_XP);
  const newBankedMinutes = totalMinutes % MINUTES_PER_XP;

  let streakAwarded = false;
  let nextPomodoroStreak = state.streaks.pomodoro;
  if (!todayLog.pomodoroStreakDone && safeMinutes >= MIN_FOCUS_MINUTES) {
    streakAwarded = true;
    nextPomodoroStreak = recordStreakCompletion(state.streaks.pomodoro, todayKey);
  }

  const streakExpRequested = streakAwarded ? FIRST_FOCUS_XP : 0;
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
            completedSessions: rewardCount(t.completedSessions) + 1,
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

  const isoWeekKey = getCurrentSeason(effectiveNow).seasonId;
  const ptsRes = awardPomodoroFocusPoints(
    awardedState,
    safeMinutes,
    todayKey,
    isoWeekKey
  );
  const seasonPtsRes = checkSeasonCompletionFocusPoints(ptsRes.state, isoWeekKey);

  return {
    state: seasonPtsRes.state,
    summary,
    streakAwarded,
    studyExpRequested,
    newBankedMinutes,
    incrementedTaskTitle,
    pomodoroPointsEarned: ptsRes.pointsEarned,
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
  const status = getTodoStarStatus(todayTasks, state.bankedHalfStar ?? 0);

  const allCompleted =
    todayTasks.length >= 1 &&
    todayTasks.every((task) => task.completed) &&
    status.effectiveWholeStars >= 1;

  if (!allCompleted || todayLog.tasksStreakDone) {
    return { state, summary: null, streakLockedNow: false };
  }

  const prevTasksStreak: StreakState = { ...state.streaks.tasks };
  const prevTrackEarned =
    typeof todayLog.seasonTrackExpEarned === "number"
      ? todayLog.seasonTrackExpEarned
      : todayLog.seasonExpEarned;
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
        prevTasksStreak,
      },
    },
  };

  const { state: awardedState, summary } = awardGeneralExp(
    preAwardState,
    10,
    realNow
  );
  const afterLog = getOrCreateDailyLog(awardedState, todayKey);
  const afterTrackEarned =
    typeof afterLog.seasonTrackExpEarned === "number"
      ? afterLog.seasonTrackExpEarned
      : afterLog.seasonExpEarned;

  return {
    state: {
      ...awardedState,
      dailyHistory: {
        ...awardedState.dailyHistory,
        [todayKey]: {
          ...afterLog,
          tasksStreakExpGranted: {
            general: summary.grantedGeneralExp,
            season: summary.grantedSeasonExp,
            track: Math.max(0, afterTrackEarned - prevTrackEarned),
          },
        },
      },
    },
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

  if (!Number.isInteger(stars) || stars < 1 || stars > 5 || stars <= todayLog.studyStars) {
    return { state, summary: null, deltaRequested: 0, streakAwarded: false };
  }

  const prevReward = STUDY_STAR_EXP[todayLog.studyStars] ?? 0;
  const nextReward = STUDY_STAR_EXP[stars] ?? 0;
  const deltaRequested = Math.max(0, nextReward - prevReward);
  const streakAwarded = !todayLog.studyStreakDone;
  const prevStudyStreak: StreakState | undefined = streakAwarded
    ? { ...state.streaks.studyHub }
    : todayLog.prevStudyStreak;
  const prevTrackEarned =
    typeof todayLog.seasonTrackExpEarned === "number"
      ? todayLog.seasonTrackExpEarned
      : todayLog.seasonExpEarned;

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
        ...(prevStudyStreak ? { prevStudyStreak } : {}),
      },
    },
  };

  const { state: awardedState, summary } = awardGeneralExp(
    preAwardState,
    deltaRequested,
    realNow
  );
  const afterLog = getOrCreateDailyLog(awardedState, todayKey);
  const afterTrackEarned =
    typeof afterLog.seasonTrackExpEarned === "number"
      ? afterLog.seasonTrackExpEarned
      : afterLog.seasonExpEarned;

  const nextGrants = {
    ...(afterLog.todoStarTierGrants ?? {}),
    [stars]: {
      general: summary.grantedGeneralExp,
      season: summary.grantedSeasonExp,
      track: Math.max(0, afterTrackEarned - prevTrackEarned),
    },
  };

  return {
    state: {
      ...awardedState,
      dailyHistory: {
        ...awardedState.dailyHistory,
        [todayKey]: {
          ...afterLog,
          todoStarTierGrants: nextGrants,
        },
      },
    },
    summary,
    deltaRequested,
    streakAwarded,
  };
}

/**
 * Computes today's live Daily To-Do raw stars + banked half-star carryover,
 * writes live `todoRawStars`, upgrades earned whole stars when `allowAward` is
 * true, and cleanly rolls back stars, EXP, levels, and streaks when live stars
 * drop (e.g. unchecking or deleting a completed task). Anti-farming high-water
 * marks ensure re-crossing a level never grants duplicate crates/rewards.
 */
export function syncTodoStarsForToday(
  inputState: GameState,
  realNow: number = Date.now(),
  options: { allowAward?: boolean } = {}
): {
  state: GameState;
  summary: ExpGrantSummary | null;
  newStarTier: number;
  streakAwarded: boolean;
  rawStars: number;
  combinedStars: number;
} {
  const allowAward = options.allowAward !== false;
  const { state } = syncSeasonAndStreaks(inputState, realNow);
  const effectiveNow = getEffectiveNow(state, realNow);
  const todayKey = formatDateKey(effectiveNow);
  const todayLog = getOrCreateDailyLog(state, todayKey);
  const todayTasks = state.tasksByDate[todayKey] ?? [];

  const status = getTodoStarStatus(todayTasks, state.bankedHalfStar ?? 0);

  let workingState: GameState = {
    ...state,
    dailyHistory: {
      ...state.dailyHistory,
      [todayKey]: {
        ...todayLog,
        todoRawStars: status.rawStars,
      },
    },
  };

  const isoWeekKey = getCurrentSeason(effectiveNow).seasonId;

  // Upgrade path (only when explicitly allowed, never on task creation/edit)
  if (
    allowAward &&
    status.effectiveWholeStars > todayLog.studyStars &&
    status.effectiveWholeStars >= 1
  ) {
    const res = applyStudyHubStars(
      workingState,
      status.effectiveWholeStars as 1 | 2 | 3 | 4 | 5,
      realNow
    );
    const ptsRes = syncDaily5StarFocusPoints(
      res.state,
      status.effectiveWholeStars,
      todayKey,
      isoWeekKey,
      { allowAward: true }
    );
    const seasonPtsRes = checkSeasonCompletionFocusPoints(ptsRes.state, isoWeekKey);
    return {
      state: seasonPtsRes.state,
      summary: res.summary,
      newStarTier: status.effectiveWholeStars,
      streakAwarded: res.streakAwarded,
      rawStars: status.rawStars,
      combinedStars: status.combinedStars,
    };
  }

  // Rollback path (when live stars drop below previously awarded stars/streaks or 5/5★ bonus)
  const prevStars = todayLog.studyStars;
  const shouldRevokeStars = status.effectiveWholeStars < prevStars;
  const shouldRevokeStudyStreak =
    status.effectiveWholeStars < 1 && todayLog.studyStreakDone;
  const shouldRevokeTasksStreak =
    status.effectiveWholeStars < 1 && todayLog.tasksStreakDone;
  const shouldRevoke5StarBonus =
    status.effectiveWholeStars < 5 &&
    Boolean(workingState.focusPointsDaily?.[todayKey]?.daily5StarAwarded);

  if (
    shouldRevokeStars ||
    shouldRevokeStudyStreak ||
    shouldRevokeTasksStreak ||
    shouldRevoke5StarBonus
  ) {
    let deductGeneral = 0;
    let deductSeason = 0;
    let deductTrack = 0;

    const currentLog = getOrCreateDailyLog(workingState, todayKey);
    const remainingGrants: Record<
      number,
      { general: number; season: number; track: number }
    > = { ...(currentLog.todoStarTierGrants ?? {}) };

    if (shouldRevokeStars) {
      let foundRecorded = false;
      for (const [tierStr, grant] of Object.entries(remainingGrants)) {
        const tier = Number(tierStr);
        if (tier > status.effectiveWholeStars && grant) {
          deductGeneral += Math.max(0, grant.general ?? 0);
          deductSeason += Math.max(0, grant.season ?? 0);
          deductTrack += Math.max(0, grant.track ?? 0);
          delete remainingGrants[tier];
          foundRecorded = true;
        }
      }
      if (!foundRecorded) {
        const fallbackGen = Math.max(
          0,
          (STUDY_STAR_EXP[prevStars] ?? 0) -
            (STUDY_STAR_EXP[status.effectiveWholeStars] ?? 0)
        );
        deductGeneral += fallbackGen;
        deductSeason += fallbackGen * SEASON_EXP_MULTIPLIER;
        deductTrack += fallbackGen * SEASON_EXP_MULTIPLIER;
      }
    }

    if (shouldRevokeTasksStreak) {
      const granted = currentLog.tasksStreakExpGranted;
      if (granted) {
        deductGeneral += Math.max(0, granted.general ?? 0);
        deductSeason += Math.max(0, granted.season ?? 0);
        deductTrack += Math.max(0, granted.track ?? 0);
      } else {
        deductGeneral += 10;
        deductSeason += 20;
        deductTrack += 20;
      }
    }

    workingState = revokeGeneralExp(
      workingState,
      { general: deductGeneral, season: deductSeason, track: deductTrack },
      realNow
    );

    const postRevokeLog = getOrCreateDailyLog(workingState, todayKey);
    const nextLog: DailyLog = {
      ...postRevokeLog,
      todoRawStars: status.rawStars,
      studyStars: status.effectiveWholeStars,
    };

    if (Object.keys(remainingGrants).length > 0) {
      nextLog.todoStarTierGrants = remainingGrants;
    } else {
      delete nextLog.todoStarTierGrants;
    }

    let nextStreaks = workingState.streaks;
    if (shouldRevokeStudyStreak) {
      nextLog.studyStreakDone = false;
      const restoredStudy: StreakState = postRevokeLog.prevStudyStreak
        ? { ...postRevokeLog.prevStudyStreak }
        : {
            current: Math.max(0, workingState.streaks.studyHub.current - 1),
            best: workingState.streaks.studyHub.best,
            lastCompletedDate: null,
          };
      delete nextLog.prevStudyStreak;
      nextStreaks = { ...nextStreaks, studyHub: restoredStudy };
    }

    if (shouldRevokeTasksStreak) {
      nextLog.tasksStreakDone = false;
      const restoredTasks: StreakState = postRevokeLog.prevTasksStreak
        ? { ...postRevokeLog.prevTasksStreak }
        : {
            current: Math.max(0, workingState.streaks.tasks.current - 1),
            best: workingState.streaks.tasks.best,
            lastCompletedDate: null,
          };
      delete nextLog.prevTasksStreak;
      delete nextLog.tasksStreakExpGranted;
      nextStreaks = { ...nextStreaks, tasks: restoredTasks };
    }

    workingState = {
      ...workingState,
      rollbackNonce: (workingState.rollbackNonce ?? 0) + 1,
      streaks: nextStreaks,
      dailyHistory: {
        ...workingState.dailyHistory,
        [todayKey]: nextLog,
      },
    };

    const ptsRevoke = syncDaily5StarFocusPoints(
      workingState,
      status.effectiveWholeStars,
      todayKey,
      isoWeekKey,
      { allowAward: false }
    );

    return {
      state: ptsRevoke.state,
      summary: null,
      newStarTier: status.effectiveWholeStars,
      streakAwarded: false,
      rawStars: status.rawStars,
      combinedStars: status.combinedStars,
    };
  }

  const ptsCheck = syncDaily5StarFocusPoints(
    workingState,
    status.effectiveWholeStars,
    todayKey,
    isoWeekKey,
    { allowAward }
  );

  return {
    state: ptsCheck.state,
    summary: null,
    newStarTier: todayLog.studyStars,
    streakAwarded: false,
    rawStars: status.rawStars,
    combinedStars: status.combinedStars,
  };
}

export function getYesterdayDateKey(effectiveNow: number): string {
  const yesterday = new Date(effectiveNow);
  yesterday.setDate(yesterday.getDate() - 1);
  return formatDateKey(yesterday.getTime());
}

function normalizedTaskDedupKey(task: DailyTask): string {
  return `${task.title.trim().toLowerCase()}::${getTaskPriority(task)}`;
}

/**
 * Returns unfinished tasks from yesterday that are not already present today
 * (deduplicated by `carriedFromId` and normalized `title + priority`).
 */
export function getEligibleCarryOverTasks(
  state: GameState,
  realNow: number = Date.now()
): { yesterdayKey: string; todayKey: string; tasks: DailyTask[] } {
  const effectiveNow = getEffectiveNow(state, realNow);
  const todayKey = formatDateKey(effectiveNow);
  const yesterdayKey = getYesterdayDateKey(effectiveNow);
  const yesterdayTasks = state.tasksByDate[yesterdayKey] ?? [];
  const todayTasks = state.tasksByDate[todayKey] ?? [];

  const carriedIds = new Set<string>();
  const existingKeys = new Set<string>();
  for (const t of todayTasks) {
    if (t.carriedFromId) carriedIds.add(t.carriedFromId);
    existingKeys.add(normalizedTaskDedupKey(t));
  }

  const eligible = yesterdayTasks.filter(
    (t) =>
      !t.completed &&
      !carriedIds.has(t.id) &&
      !existingKeys.has(normalizedTaskDedupKey(t))
  );
  return { yesterdayKey, todayKey, tasks: eligible };
}

/**
 * Copies eligible unfinished tasks from yesterday into today with fresh IDs
 * and `completed: false`. Leaves yesterday's archive intact and NEVER awards
 * stars, EXP, or Tasks Streak.
 */
export function carryOverYesterdayTasksState(
  inputState: GameState,
  realNow: number = Date.now()
): { state: GameState; carriedCount: number } {
  const effectiveNow = getEffectiveNow(inputState, realNow);
  const { todayKey, tasks: eligible } = getEligibleCarryOverTasks(
    inputState,
    realNow
  );
  if (eligible.length === 0) {
    return { state: inputState, carriedCount: 0 };
  }

  const existingToday = inputState.tasksByDate[todayKey] ?? [];
  const copied: DailyTask[] = eligible.map((task) => ({
    id: createId("task"),
    title: task.title,
    completed: false,
    createdAt: effectiveNow,
    estimatedSessions: task.estimatedSessions ?? 1,
    completedSessions: 0,
    completionStatus: null,
    priority: getTaskPriority(task),
    carriedFromId: task.id,
  }));

  const withCarried: GameState = {
    ...inputState,
    tasksByDate: {
      ...inputState.tasksByDate,
      [todayKey]: [...existingToday, ...copied],
    },
  };

  return {
    state: syncTodoStarsForToday(withCarried, realNow, { allowAward: false })
      .state,
    carriedCount: copied.length,
  };
}

/**
 * Credits STRICTLY General EXP / General Level (with Lv. 100 -> Boost +1 prestige).
 * Used for Crate Overflow EXP compensation so veterans never gain Season EXP,
 * Season Levels, crates, or Weekly Leaderboard advantage from duplicates.
 * Always bypasses the daily study EXP cap and leaves dailyHistory untouched.
 */
export function awardGeneralExpOnly(
  inputState: GameState,
  generalExp: number
): { state: GameState; grantedGeneralExp: number; boostsGained: number } {
  const safeExp = rewardCount(generalExp);
  if (safeExp === 0) {
    return { state: inputState, grantedGeneralExp: 0, boostsGained: 0 };
  }

  const prevCycleExp =
    (Math.max(1, rewardCount(inputState.general.level)) - 1) * EXP_PER_LEVEL + rewardCount(inputState.general.exp);
  let newCycleExp = prevCycleExp + safeExp;
  const boostsGained = Math.floor(newCycleExp / EXP_PER_PRESTIGE);
  newCycleExp %= EXP_PER_PRESTIGE;

  const newGeneralLevel = 1 + Math.floor(newCycleExp / EXP_PER_LEVEL);
  const newGeneralExp = newCycleExp % EXP_PER_LEVEL;

  return {
    grantedGeneralExp: safeExp,
    boostsGained,
    state: {
      ...inputState,
      general: {
        level: newGeneralLevel,
        exp: newGeneralExp,
        boost: rewardCount(inputState.general.boost) + boostsGained,
        allTimeExp: rewardCount(inputState.general.allTimeExp) + safeExp,
      },
    },
  };
}

function rollWeightedRarity(
  weights: Record<Rarity, number>,
  rng: () => number
): Rarity {
  const total = ALL_RARITIES.reduce((sum, r) => sum + Math.max(0, weights[r] ?? 0), 0);
  if (total <= 0) return "legendary";
  let roll = rng() * total;
  for (const r of ALL_RARITIES) {
    const w = Math.max(0, weights[r] ?? 0);
    if (w <= 0) continue;
    if (roll < w) return r;
    roll -= w;
  }
  for (let i = ALL_RARITIES.length - 1; i >= 0; i -= 1) {
    if ((weights[ALL_RARITIES[i]] ?? 0) > 0) return ALL_RARITIES[i];
  }
  return "common";
}

function pickNextItemInPool(
  pool: CatalogItem[],
  inventory: GameState["inventory"],
  itemCounts: Record<string, number>,
  rng: () => number
): { item: CatalogItem; count: number } {
  const getCnt = (id: string) => {
    const entry = inventory[id];
    const fromCounts = itemCounts[id];
    const raw =
      typeof fromCounts === "number" && Number.isFinite(fromCounts)
        ? Math.max(fromCounts, entry?.count ?? 0)
        : entry?.count ?? 0;
    if (!entry && raw <= 0) return 0;
    return Math.min(MAX_ITEM_STACK, Math.max(1, Math.floor(raw)));
  };

  const nonMaxed = pool.filter((item) => getCnt(item.id) < MAX_ITEM_STACK);
  const pickFrom = nonMaxed.length > 0 ? nonMaxed : pool;
  const idx = Math.min(pickFrom.length - 1, Math.floor(rng() * pickFrom.length));
  const item = pickFrom[idx] ?? pool[0];
  return { item, count: getCnt(item.id) };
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

  const rawCrate = state.unopenedCrates[targetIndex];
  const normalizedType = normalizeCrateType(rawCrate.type as string);
  const crate: Crate =
    normalizedType !== (rawCrate.type as string)
      ? { ...rawCrate, type: normalizedType }
      : rawCrate;

  const remainingCrates = [
    ...state.unopenedCrates.slice(0, targetIndex),
    ...state.unopenedCrates.slice(targetIndex + 1),
  ];

  // 1. Star upgrade roll
  const baseStar = getBaseCrateStar(crate.type);
  const finalStar = rollCrateFinalStar(crate.type, rng);
  const upgraded = finalStar > baseStar;

  // 2. Roll rarity using exact star tier weights
  const rarityWeights =
    finalStar === 1
      ? STAR1_RARITY_WEIGHTS
      : finalStar === 2
      ? STAR2_RARITY_WEIGHTS
      : getStar3RarityWeights(state);

  const rolledRarity = rollWeightedRarity(rarityWeights, rng);
  let effectiveRarity: Rarity = rolledRarity;
  let fallbackTriggered = false;

  // 3. Strict 3★ Legendary Fallback Cascade (when all Legendaries are 100/100)
  if (
    finalStar === 3 &&
    rolledRarity === "legendary" &&
    isRarityFullyMaxed(state, "legendary")
  ) {
    const cascade: Rarity[] = ["epic", "rare", "common"];
    const fallback = cascade.find((r) => !isRarityFullyMaxed(state, r));
    if (fallback) {
      effectiveRarity = fallback;
      fallbackTriggered = true;
    }
  }

  const totalCopiesRolled = CRATE_STAR_COPY_COUNTS[finalStar][effectiveRarity];
  const pool = getCrateDropPool(effectiveRarity);
  const effectiveNow = getEffectiveNow(state, realNow);

  const nextInventory: GameState["inventory"] = { ...state.inventory };
  const nextItemCounts: Record<string, number> = { ...(state.itemCounts ?? {}) };

  let copiesRemaining = totalCopiesRolled;
  let copiesGranted = 0;
  const allocations: CrateItemAllocation[] = [];

  // 4. Distribute copies prioritizing items under 100 pieces (< MAX_ITEM_STACK) with multi-copy rollover
  while (copiesRemaining > 0 && pool.length > 0) {
    const hasEligible = pool.some((it) => {
      const entry = nextInventory[it.id];
      const cnt = nextItemCounts[it.id] ?? entry?.count ?? 0;
      return !entry || cnt < MAX_ITEM_STACK;
    });
    if (!hasEligible) break;

    const { item, count: prevCount } = pickNextItemInPool(
      pool,
      nextInventory,
      nextItemCounts,
      rng
    );
    const room = Math.max(0, MAX_ITEM_STACK - prevCount);
    if (room <= 0) break;

    const toAdd = Math.min(copiesRemaining, room);
    const newCount = Math.min(MAX_ITEM_STACK, prevCount + toAdd);
    const wasOwned = Boolean(nextInventory[item.id]);
    const previousTier: EvolutionTier | null = wasOwned
      ? getCosmeticEvolutionTier(prevCount)
      : null;
    const newTier = getCosmeticEvolutionTier(newCount);
    const tierUpgraded =
      !item.exclusive && previousTier !== null && newTier > previousTier;

    nextInventory[item.id] = {
      itemId: item.id,
      count: newCount,
      unlockedAt: wasOwned ? nextInventory[item.id].unlockedAt : effectiveNow,
    };
    nextItemCounts[item.id] = newCount;

    const existingAlloc = allocations.find((a) => a.item.id === item.id);
    if (existingAlloc) {
      existingAlloc.copiesAdded += toAdd;
      existingAlloc.newCount = newCount;
      existingAlloc.newTier = newTier;
      existingAlloc.tierUpgraded = existingAlloc.tierUpgraded || tierUpgraded;
    } else {
      allocations.push({
        item,
        copiesAdded: toAdd,
        isNew: !wasOwned,
        isDuplicate: wasOwned,
        previousCount: prevCount,
        newCount,
        previousTier,
        newTier,
        tierUpgraded,
      });
    }

    copiesRemaining -= toAdd;
    copiesGranted += toAdd;
  }

  // 5. Leftover copies convert strictly into General-EXP-only Overflow EXP
  const overflowCopies = copiesRemaining;
  const rawOverflowExp =
    overflowCopies > 0
      ? overflowCopies * getOverflowDuplicateExp(effectiveRarity)
      : 0;

  const focusPointsEarned = CRATE_FOCUS_POINTS[finalStar] ?? 2;
  let nextState: GameState = {
    ...state,
    focusPoints: rewardCount(state.focusPoints) + focusPointsEarned,
    unopenedCrates: remainingCrates,
    inventory: nextInventory,
    itemCounts: nextItemCounts,
  };

  let overflowBonusExp = 0;
  if (rawOverflowExp > 0) {
    const awarded = awardGeneralExpOnly(nextState, rawOverflowExp);
    nextState = awarded.state;
    overflowBonusExp = awarded.grantedGeneralExp;
  }

  // Determine representative item for compact summaries
  const fallbackItem =
    pool[Math.min(pool.length - 1, Math.floor(rng() * Math.max(1, pool.length)))] ??
    ITEMS_CATALOG.find((i) => !i.exclusive)!;
  const primary = allocations[0];
  const isMaxOverflow = allocations.length === 0 && overflowCopies > 0;

  return {
    state: nextState,
    drop: {
      crate,
      baseStar,
      finalStar,
      upgraded,
      rolledRarity,
      effectiveRarity,
      fallbackTriggered,
      totalCopiesRolled,
      allocations,
      copiesGranted,
      focusPointsEarned,
      overflowCopies,
      overflowBonusExp,
      item: primary ? primary.item : fallbackItem,
      isDuplicate: primary ? primary.isDuplicate : true,
      previousCount: primary ? primary.previousCount : MAX_ITEM_STACK,
      newCount: primary ? primary.newCount : MAX_ITEM_STACK,
      previousTier: primary ? primary.previousTier : 5,
      newTier: primary ? primary.newTier : 5,
      tierUpgraded: allocations.some((a) => a.tierUpgraded),
      isMaxOverflow,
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

/**
 * Pure promo code validator matching server-side `redeem_promo_code` checks
 * (for deterministic testing and UI status previews).
 */
export function validatePromoCodeRules(
  promo: Pick<
    PromoCodeRecord,
    "is_active" | "starts_at" | "expires_at" | "max_uses" | "used_count"
  > | null,
  nowMs: number,
  alreadyRedeemed: boolean = false
): PromoValidationStatus {
  if (!promo) return "INVALID_CODE";
  if (!promo.is_active) return "INACTIVE";
  if (promo.starts_at) {
    const startMs = Date.parse(promo.starts_at);
    if (Number.isFinite(startMs) && startMs > nowMs) return "NOT_STARTED";
  }
  if (promo.expires_at) {
    const endMs = Date.parse(promo.expires_at);
    if (Number.isFinite(endMs) && endMs < nowMs) return "EXPIRED";
  }
  if (alreadyRedeemed) return "ALREADY_REDEEMED";
  if (
    typeof promo.max_uses === "number" &&
    promo.max_uses > 0 &&
    promo.used_count >= promo.max_uses
  ) {
    return "MAX_USES_REACHED";
  }
  return "OK";
}

/**
 * Applies a claimed Rewards Inbox payload cleanly to GameState:
 * - Adds 1★ / 2★ / 3★ crates (sourceLevel: 0) to unopenedCrates.
 * - Credits generalExp STRICTLY to General EXP / General Level ONLY
 *   (bypasses daily study cap; 0 Season EXP, 0 Season Level, 0 spawned crates).
 * - Unlocks any non-exclusive cosmetic IDs into inventory & itemCounts without
 *   removing or downgrading existing items. Exclusive items (e.g. First Trial)
 *   are granted server-side via profiles.is_first_trial.
 */
export function applyInboxRewardPayload(
  inputState: GameState,
  payload: InboxRewardPayload,
  realNow: number = Date.now()
): {
  state: GameState;
  cratesAdded: number;
  generalExpGranted: number;
  focusPointsGranted: number;
  boostsGained: number;
  cosmeticsUnlocked: string[];
  avatarsUnlocked: string[];
  grantsFirstTrial: boolean;
  subscriptionGranted: SubscriptionState | null;
  seasonTrackCompCrates: number;
} {
  const effectiveNow = getEffectiveNow(inputState, realNow);
  const s1 = rewardCount(payload.star1Crates);
  const s2 = rewardCount(payload.star2Crates);
  const s3 = rewardCount(payload.star3Crates);
  const genExp =
    rewardCount(payload.generalExp) +
    rewardCount(payload.compensationGeneralExp);
  const compTrackExp = rewardCount(payload.compensationSeasonTrackExp);
  const cosmeticIds = Array.isArray(payload.unlockCosmeticIds)
    ? payload.unlockCosmeticIds
    : [];
  const avatarIds = Array.isArray(payload.unlockAvatarIds)
    ? payload.unlockAvatarIds
    : [];

  const allSubGrants: SubscriptionGrant[] = [];
  if (payload.subscriptionGrant) {
    allSubGrants.push(payload.subscriptionGrant);
  }
  if (Array.isArray(payload.subscriptionGrants)) {
    allSubGrants.push(...payload.subscriptionGrants);
  }

  let nextSub = inputState.subscription;
  let subscriptionGranted: SubscriptionState | null = null;
  for (const grant of allSubGrants) {
    if (grant && grant.tier && grant.days > 0) {
      nextSub = applySubscriptionGrant(nextSub, grant, realNow);
      subscriptionGranted = nextSub;
    }
  }

  const newCrates: Crate[] = [];
  for (let i = 0; i < s1; i += 1) {
    newCrates.push({
      id: createId("inbox_s1"),
      type: "star1",
      sourceLevel: 0,
      earnedAt: effectiveNow,
    });
  }
  for (let i = 0; i < s2; i += 1) {
    newCrates.push({
      id: createId("inbox_s2"),
      type: "star2",
      sourceLevel: 0,
      earnedAt: effectiveNow,
    });
  }
  for (let i = 0; i < s3; i += 1) {
    newCrates.push({
      id: createId("inbox_s3"),
      type: "star3",
      sourceLevel: 0,
      earnedAt: effectiveNow,
    });
  }

  let nextInventory = inputState.inventory;
  let nextItemCounts = inputState.itemCounts ?? {};
  let invChanged = false;
  const cosmeticsUnlocked: string[] = [];
  let grantsFirstTrial = false;

  for (const id of cosmeticIds) {
    if (id === "ex-first-trial-title" || id === "ex-first-trial-frame" || id === "ex-first-trial-color") {
      grantsFirstTrial = true;
      cosmeticsUnlocked.push(id);
      continue;
    }
    const item = getItemById(id);
    if (!item || item.exclusive) continue;
    if (!nextInventory[id]) {
      if (!invChanged) {
        nextInventory = { ...inputState.inventory };
        nextItemCounts = { ...(inputState.itemCounts ?? {}) };
        invChanged = true;
      }
      nextInventory[id] = {
        itemId: id,
        count: 1,
        unlockedAt: effectiveNow,
      };
      nextItemCounts[id] = Math.max(1, nextItemCounts[id] ?? 0);
      cosmeticsUnlocked.push(id);
    }
  }

  let nextAvatar = inputState.avatar;
  const avatarsUnlocked: string[] = [];
  if (avatarIds.length > 0) {
    const baseAvatar = inputState.avatar ?? {
      selectedId: null,
      hasPickedInitial: false,
      lastChangedAt: null,
      ownedIds: [],
      lowPowerMode: false,
    };
    const nextOwned = new Set(baseAvatar.ownedIds ?? []);
    let addedAny = false;
    for (const rawId of avatarIds) {
      const aid = typeof rawId === "string" ? rawId.trim() : "";
      if (!aid) continue;
      if (!nextOwned.has(aid)) {
        nextOwned.add(aid);
        avatarsUnlocked.push(aid);
        addedAny = true;
      }
    }
    if (addedAny) {
      nextAvatar = {
        ...baseAvatar,
        ownedIds: Array.from(nextOwned),
      };
    }
  }

  const focusPointsGranted = rewardCount(payload.focusPoints);
  let nextState: GameState = {
    ...inputState,
    focusPoints: rewardCount(inputState.focusPoints) + focusPointsGranted,
    subscription: nextSub,
    avatar: nextAvatar,
    unopenedCrates:
      newCrates.length > 0
        ? [...inputState.unopenedCrates, ...newCrates]
        : inputState.unopenedCrates,
    inventory: nextInventory,
    itemCounts: invChanged ? nextItemCounts : inputState.itemCounts,
  };

  let generalExpGranted = 0;
  let boostsGained = 0;
  if (genExp > 0) {
    const awarded = awardGeneralExpOnly(nextState, genExp);
    nextState = awarded.state;
    generalExpGranted = awarded.grantedGeneralExp;
    boostsGained = awarded.boostsGained;
  }

  let seasonTrackCompCrates = 0;
  if (compTrackExp > 0) {
    const trackRes = advanceSeasonCrateTrack(
      nextState,
      compTrackExp,
      effectiveNow,
      realNow
    );
    nextState = trackRes.state;
    seasonTrackCompCrates = trackRes.cratesEarned.length;
  }

  return {
    state: nextState,
    cratesAdded: newCrates.length + seasonTrackCompCrates,
    generalExpGranted,
    focusPointsGranted,
    boostsGained,
    cosmeticsUnlocked,
    avatarsUnlocked,
    grantsFirstTrial,
    subscriptionGranted,
    seasonTrackCompCrates,
  };
}
