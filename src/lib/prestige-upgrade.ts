import { getPackagePrice, SUBSCRIPTION_TIER_RANK } from "./topup-catalog";
import type {
  StoreCurrency,
  StorePricingConfig,
  SubscriptionState,
  SubscriptionTier,
  TopUpPackageId,
} from "@/types/game";

const DAY_MS = 24 * 60 * 60 * 1000;

export const PRESTIGE_TIER_RANK: Record<SubscriptionTier, number> =
  SUBSCRIPTION_TIER_RANK;

export const PRESTIGE_DURATION_DAYS: Record<"monthly" | "yearly", number> = {
  monthly: 30,
  yearly: 365,
};

export type PrestigePackageStatus =
  | "buy"
  | "current"
  | "included"
  | "upgrade"
  | "unavailable";

export interface PrestigePackageEvaluation {
  packageId: TopUpPackageId;
  status: PrestigePackageStatus;
  originalPrice: number;
  creditedAmount: number;
  finalPrice: number;
  isUpgrade: boolean;
  reason?:
    | "current"
    | "included"
    | "incompatible_duration"
    | "incompatible_tier"
    | "non_positive_upgrade_price";
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

export function getActivePrestigeTier(
  subscription: SubscriptionState | undefined,
  nowMs: number = Date.now()
): SubscriptionTier {
  if (
    !subscription ||
    !subscription.tier ||
    subscription.tier === "none" ||
    !subscription.expiresAt
  ) {
    return "none";
  }
  const expMs = Date.parse(subscription.expiresAt);
  if (!Number.isFinite(expMs) || expMs <= nowMs) return "none";
  return subscription.tier;
}

/**
 * Infers the normalized duration class (30 = monthly, 365 = yearly) of an
 * active subscription while handling legacy records missing `durationDays`.
 */
export function inferActiveSubscriptionDurationDays(
  sub: SubscriptionState | undefined,
  nowMs: number = Date.now()
): number {
  if (!sub || !sub.expiresAt) return 30;
  if (typeof sub.durationDays === "number" && sub.durationDays > 0) {
    return sub.durationDays >= 180 ? 365 : 30;
  }
  if (sub.startedAt) {
    const startMs = Date.parse(sub.startedAt);
    const expMs = Date.parse(sub.expiresAt);
    if (Number.isFinite(startMs) && Number.isFinite(expMs) && expMs > startMs) {
      const spanDays = Math.round((expMs - startMs) / DAY_MS);
      return spanDays >= 180 ? 365 : 30;
    }
  }
  const remMs = Date.parse(sub.expiresAt) - nowMs;
  if (Number.isFinite(remMs) && remMs > 35 * DAY_MS) {
    return 365;
  }
  return 30;
}

export function getSubscriptionPaidCredit(
  subscription: SubscriptionState | undefined,
  currency: StoreCurrency
): number {
  if (!subscription) return 0;
  // Promo, gift, admin, and legacy grants without snapshots lock tier/duration with 0 credit.
  if (subscription.source !== "purchase") {
    return 0;
  }
  const raw =
    currency === "EGP" ? subscription.paidEgp : subscription.paidUsd;
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw <= 0) {
    return 0;
  }
  return roundMoney(raw);
}

/**
 * Pure Prestige Pass eligibility & price-difference evaluator (mirrored in SQL).
 *
 * Matrix against highest active plan (tierRank, durationDays):
 * - Identical -> "current" (disabled)
 * - targetTier <= activeTier && targetDays <= activeDays -> "included" (disabled)
 * - targetTier >= activeTier && targetDays >= activeDays && strictly greater in >= 1 -> "upgrade"
 *   (upgradePrice = listPrice - creditedAmount; if <= 0, returns "unavailable" so it is never free!)
 * - Anything else (higher tier + shorter duration, OR lower tier + longer duration) -> "unavailable"
 * - No active plan -> "buy" at full price
 */
export function evaluatePrestigePackage(params: {
  subscription?: SubscriptionState;
  targetTier: Exclude<SubscriptionTier, "none">;
  targetBilling: "monthly" | "yearly";
  packageId: TopUpPackageId;
  pricingConfig: StorePricingConfig;
  currency: StoreCurrency;
  nowMs?: number;
}): PrestigePackageEvaluation {
  const nowMs = params.nowMs ?? Date.now();
  const row = getPackagePrice(params.pricingConfig, params.packageId);
  const listPrice = roundMoney(
    params.currency === "EGP" ? row.egp : row.usd
  );
  const activeTier = getActivePrestigeTier(params.subscription, nowMs);

  if (activeTier === "none") {
    return {
      packageId: params.packageId,
      status: "buy",
      originalPrice: listPrice,
      creditedAmount: 0,
      finalPrice: listPrice,
      isUpgrade: false,
    };
  }

  const activeRank = PRESTIGE_TIER_RANK[activeTier];
  const targetRank = PRESTIGE_TIER_RANK[params.targetTier];
  const activeDays = inferActiveSubscriptionDurationDays(
    params.subscription,
    nowMs
  );
  const targetDays = PRESTIGE_DURATION_DAYS[params.targetBilling];

  if (targetRank === activeRank && targetDays === activeDays) {
    return {
      packageId: params.packageId,
      status: "current",
      originalPrice: listPrice,
      creditedAmount: 0,
      finalPrice: listPrice,
      isUpgrade: false,
      reason: "current",
    };
  }

  if (targetRank <= activeRank && targetDays <= activeDays) {
    return {
      packageId: params.packageId,
      status: "included",
      originalPrice: listPrice,
      creditedAmount: 0,
      finalPrice: listPrice,
      isUpgrade: false,
      reason: "included",
    };
  }

  if (
    targetRank >= activeRank &&
    targetDays >= activeDays &&
    (targetRank > activeRank || targetDays > activeDays)
  ) {
    const creditedAmount = getSubscriptionPaidCredit(
      params.subscription,
      params.currency
    );
    const upgradePrice = roundMoney(listPrice - creditedAmount);
    if (upgradePrice <= 0) {
      return {
        packageId: params.packageId,
        status: "unavailable",
        originalPrice: listPrice,
        creditedAmount,
        finalPrice: listPrice,
        isUpgrade: false,
        reason: "non_positive_upgrade_price",
      };
    }
    return {
      packageId: params.packageId,
      status: "upgrade",
      originalPrice: listPrice,
      creditedAmount,
      finalPrice: upgradePrice,
      isUpgrade: true,
    };
  }

  return {
    packageId: params.packageId,
    status: "unavailable",
    originalPrice: listPrice,
    creditedAmount: 0,
    finalPrice: listPrice,
    isUpgrade: false,
    reason:
      targetDays < activeDays
        ? "incompatible_duration"
        : "incompatible_tier",
  };
}

/**
 * Duration rule for upgrades: never shorten remaining time.
 */
export function computeUpgradedSubscriptionEndMs(params: {
  currentExpiresAtMs: number;
  originalStartedAtMs: number;
  targetDays: number;
}): number {
  const safeDays = Math.max(0, Math.floor(params.targetDays));
  return Math.max(
    params.currentExpiresAtMs,
    params.originalStartedAtMs + safeDays * DAY_MS
  );
}
