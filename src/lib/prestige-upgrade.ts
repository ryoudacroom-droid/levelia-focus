import { getPackagePrice, SUBSCRIPTION_TIER_RANK } from "./topup-catalog";
import type {
  PausedPass,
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

/** Minimal approved order shape mirroring public.topup_orders for server-credit unit tests. */
export interface ServerApprovedSubOrder {
  id: string;
  package_id: string;
  currency: StoreCurrency;
  status: "approved" | "pending" | "rejected";
  amount: number;
  credited_amount?: number | null;
  net_amount_charged?: number | null;
  reviewed_at: string | null;
  chain_started_at?: string | null;
  target_days?: number | null;
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Pure, deterministic, idempotent lazy auto-resume for paused lower-tier passes.
 * Chains strictly from the previous pass's expiry (`prevEndMs + remainingMs`),
 * never from `nowMs`, and consumes each paused entry at most once in a bounded loop.
 */
export function resolveActiveSubscription(
  subscription: SubscriptionState | undefined,
  nowMs: number = Date.now()
): SubscriptionState {
  if (!subscription) {
    return { tier: "none", expiresAt: null };
  }

  const queue: PausedPass[] = Array.isArray(subscription.pausedPasses)
    ? subscription.pausedPasses
        .filter(
          (p) =>
            p &&
            (p.tier === "standard" || p.tier === "premium" || p.tier === "legendary") &&
            typeof p.remainingMs === "number" &&
            Number.isFinite(p.remainingMs) &&
            p.remainingMs > 0
        )
        .map((p) => ({ ...p }))
    : [];

  const curExpMs = subscription.expiresAt ? Date.parse(subscription.expiresAt) : NaN;
  const hasTier = Boolean(subscription.tier && subscription.tier !== "none");

  // Active pass still valid -> return cleanly with filtered queue (omit key when empty)
  if (hasTier && Number.isFinite(curExpMs) && curExpMs > nowMs) {
    if (queue.length > 0) {
      return { ...subscription, pausedPasses: queue };
    }
    const clean = { ...subscription };
    delete clean.pausedPasses;
    return clean;
  }

  // Active pass expired (or none) -> bounded lazy resume loop
  let prevEndMs =
    hasTier && Number.isFinite(curExpMs) && curExpMs > 0 ? curExpMs : nowMs;
  const maxIterations = queue.length;

  for (let i = 0; i < maxIterations; i += 1) {
    if (queue.length === 0) break;

    // Pick highest-tier paused entry; tie-break by earliest pausedAt then largest remainingMs
    let bestIdx = 0;
    for (let j = 1; j < queue.length; j += 1) {
      const cand = queue[j];
      const best = queue[bestIdx];
      const candRank = PRESTIGE_TIER_RANK[cand.tier];
      const bestRank = PRESTIGE_TIER_RANK[best.tier];
      if (candRank > bestRank) {
        bestIdx = j;
      } else if (candRank === bestRank) {
        const candAt = Date.parse(cand.pausedAt) || 0;
        const bestAt = Date.parse(best.pausedAt) || 0;
        if (candAt < bestAt || (candAt === bestAt && cand.remainingMs > best.remainingMs)) {
          bestIdx = j;
        }
      }
    }

    const [next] = queue.splice(bestIdx, 1);
    const resumedEndMs = prevEndMs + next.remainingMs;

    if (resumedEndMs > nowMs) {
      return {
        tier: next.tier,
        startedAt: new Date(prevEndMs).toISOString(),
        expiresAt: new Date(resumedEndMs).toISOString(),
        durationDays:
          typeof next.durationDays === "number" && next.durationDays > 0
            ? next.durationDays
            : Math.max(1, Math.round(next.remainingMs / DAY_MS)),
        paidEgp: 0,
        paidUsd: 0,
        source: next.source,
        ...(queue.length > 0 ? { pausedPasses: queue } : {}),
      };
    }

    // Already expired while app was closed -> chain next from this pass's end
    prevEndMs = resumedEndMs;
  }

  return { tier: "none", expiresAt: null };
}

export function getActivePrestigeTier(
  subscription: SubscriptionState | undefined,
  nowMs: number = Date.now()
): SubscriptionTier {
  const resolved = resolveActiveSubscription(subscription, nowMs);
  if (!resolved.tier || resolved.tier === "none" || !resolved.expiresAt) {
    return "none";
  }
  const expMs = Date.parse(resolved.expiresAt);
  if (!Number.isFinite(expMs) || expMs <= nowMs) return "none";
  return resolved.tier;
}

/**
 * Returns the pass's REAL plan length in days (NO rounding to 30 or 365!).
 * A 7-day gifted pass returns 7, so it never blocks a same-tier 30d/365d purchase.
 */
export function inferActiveSubscriptionDurationDays(
  sub: SubscriptionState | undefined,
  nowMs: number = Date.now()
): number {
  if (!sub || !sub.expiresAt) return 0;
  if (typeof sub.durationDays === "number" && Number.isFinite(sub.durationDays) && sub.durationDays > 0) {
    return Math.floor(sub.durationDays);
  }
  const expMs = Date.parse(sub.expiresAt);
  if (sub.startedAt) {
    const startMs = Date.parse(sub.startedAt);
    if (Number.isFinite(startMs) && Number.isFinite(expMs) && expMs > startMs) {
      return Math.max(1, Math.ceil((expMs - startMs) / DAY_MS));
    }
  }
  if (Number.isFinite(expMs) && expMs > nowMs) {
    return Math.max(1, Math.ceil((expMs - nowMs) / DAY_MS));
  }
  return 0;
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
 * Pure mirror of the server-authoritative SQL credit chain in `submit_topup_order`.
 * - Ignores client-written `user_saves.game_state -> subscription` completely.
 * - Reads ONLY the latest active approved `sub_%` order (NEVER sums multiple orders).
 * - Uses `credited_amount + coalesce(net_amount_charged, amount)` of that latest order.
 * - Cross-currency = 0 credit (no FX conversion). Expired = 0 credit.
 */
export function computeServerOrderCreditChain(params: {
  approvedSubOrders: readonly ServerApprovedSubOrder[];
  newCurrency: StoreCurrency;
  nowMs: number;
}): {
  creditedAmount: number;
  chainStartedAtMs: number | null;
  sourceOrderId: string | null;
} {
  const candidates = params.approvedSubOrders
    .filter(
      (o) =>
        o.status === "approved" &&
        o.package_id.startsWith("sub_") &&
        Boolean(o.reviewed_at) &&
        Number.isFinite(Date.parse(o.reviewed_at!))
    )
    .sort((a, b) => Date.parse(b.reviewed_at!) - Date.parse(a.reviewed_at!));

  const latest = candidates[0];
  if (!latest) {
    return { creditedAmount: 0, chainStartedAtMs: null, sourceOrderId: null };
  }

  const prevDays =
    typeof latest.target_days === "number" && latest.target_days > 0
      ? Math.floor(latest.target_days)
      : latest.package_id.endsWith("_yearly")
      ? 365
      : 30;
  const anchorMs =
    latest.chain_started_at && Number.isFinite(Date.parse(latest.chain_started_at))
      ? Date.parse(latest.chain_started_at)
      : Date.parse(latest.reviewed_at!);
  const prevEndMs = anchorMs + prevDays * DAY_MS;

  if (
    prevEndMs <= params.nowMs ||
    latest.currency.toUpperCase() !== params.newCurrency.toUpperCase()
  ) {
    return { creditedAmount: 0, chainStartedAtMs: null, sourceOrderId: null };
  }

  const chainValue = roundMoney(
    Math.max(0, latest.credited_amount ?? 0) +
      Math.max(0, latest.net_amount_charged ?? latest.amount ?? 0)
  );
  if (chainValue <= 0) {
    return { creditedAmount: 0, chainStartedAtMs: null, sourceOrderId: null };
  }

  return {
    creditedAmount: chainValue,
    chainStartedAtMs: anchorMs,
    sourceOrderId: latest.id,
  };
}

/**
 * Pure mirror of approval-time upgrade re-validation in `owner_approve_topup_order`.
 * Rejects discounted upgrades if the user no longer has an active subscription or
 * if the server-side credit basis no longer exists.
 */
export function validateApprovalUpgradeOrder(params: {
  order: {
    id: string;
    currency: StoreCurrency;
    is_upgrade?: boolean;
    credited_amount?: number | null;
    target_tier: Exclude<SubscriptionTier, "none">;
    target_days: number;
  };
  activeSubscription: SubscriptionState | undefined;
  approvedSubOrders: readonly ServerApprovedSubOrder[];
  nowMs: number;
}): { ok: boolean; reason?: "PRESTIGE_ORDER_NO_LONGER_VALID" } {
  const active = resolveActiveSubscription(params.activeSubscription, params.nowMs);
  const activeRank = PRESTIGE_TIER_RANK[active.tier];
  const targetRank = PRESTIGE_TIER_RANK[params.order.target_tier];
  const activeDays = inferActiveSubscriptionDurationDays(active, params.nowMs);

  if (
    activeRank > 0 &&
    !(
      targetRank >= activeRank &&
      params.order.target_days >= activeDays &&
      (targetRank > activeRank || params.order.target_days > activeDays)
    )
  ) {
    return { ok: false, reason: "PRESTIGE_ORDER_NO_LONGER_VALID" };
  }

  const isRealUpgrade = (params.order.credited_amount ?? 0) > 0;
  if (Boolean(params.order.is_upgrade) || isRealUpgrade) {
    if (activeRank <= 0) {
      return { ok: false, reason: "PRESTIGE_ORDER_NO_LONGER_VALID" };
    }
    const otherApproved = params.approvedSubOrders.filter(
      (o) => o.id !== params.order.id
    );
    const chain = computeServerOrderCreditChain({
      approvedSubOrders: otherApproved,
      newCurrency: params.order.currency,
      nowMs: params.nowMs,
    });
    if (
      !chain.sourceOrderId ||
      chain.creditedAmount < (params.order.credited_amount ?? 0)
    ) {
      return { ok: false, reason: "PRESTIGE_ORDER_NO_LONGER_VALID" };
    }
  }

  return { ok: true };
}

/**
 * Pure Prestige Pass eligibility & price-difference evaluator (UI single source of truth).
 * Mirrors SQL lock rules using real plan length (NO 30/365 rounding).
 * - Identical tier & real plan length -> "current" (disabled)
 * - targetTier <= activeTier && targetDays <= activeDays -> "included" (disabled)
 * - Step up (higher tier and/or longer real plan length):
 *     - creditedAmount > 0 -> "upgrade" (`isUpgrade = true`, net = listPrice - credited; <=0 -> "unavailable")
 *     - creditedAmount === 0 (gift/promo/legacy/cross-currency) -> "buy" (`isUpgrade = false`, full list price)
 * - Anything else (e.g. higher tier + shorter duration, or lower tier + longer duration) -> "unavailable"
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
  const resolved = resolveActiveSubscription(params.subscription, nowMs);
  const activeTier = getActivePrestigeTier(resolved, nowMs);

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
  const activeDays = inferActiveSubscriptionDurationDays(resolved, nowMs);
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
    const creditedAmount = getSubscriptionPaidCredit(resolved, params.currency);
    // Full-price purchase on top of a gift/promo/legacy pass is NOT an upgrade.
    if (creditedAmount <= 0) {
      return {
        packageId: params.packageId,
        status: "buy",
        originalPrice: listPrice,
        creditedAmount: 0,
        finalPrice: listPrice,
        isUpgrade: false,
      };
    }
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
