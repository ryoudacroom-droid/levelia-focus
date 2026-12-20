import type {
  StoreCurrency,
  StorePricingConfig,
  SubscriptionTier,
  TopUpPackageId,
} from "@/types/game";

export const SUBSCRIPTION_TIER_RANK: Record<SubscriptionTier, number> = {
  none: 0,
  standard: 1,
  premium: 2,
  legendary: 3,
};

export const DEFAULT_STORE_PRICING: StorePricingConfig = {
  sub_standard_monthly: { egp: 60, usd: 1 },
  sub_standard_yearly: { egp: 550, usd: 10 },
  sub_premium_monthly: { egp: 180, usd: 3 },
  sub_premium_yearly: { egp: 1650, usd: 30 },
  sub_legendary_monthly: { egp: 300, usd: 5 },
  sub_legendary_yearly: { egp: 2800, usd: 50 },
  crates_3star_2: { egp: 60, usd: 1 },
  crates_3star_10: { egp: 250, usd: 5 },
  crates_3star_100: { egp: 2000, usd: 40 },
};

export interface TopUpPackageMeta {
  id: TopUpPackageId;
  kind: "subscription" | "crates";
  tier?: Exclude<SubscriptionTier, "none">;
  billing?: "monthly" | "yearly";
  days?: number;
  star3Crates?: number;
  maxWeeklyCrates?: number;
  loop2MaxLevel?: number;
  nameEn: string;
  nameAr: string;
  accentClass: string;
  badgeEn?: string;
  badgeAr?: string;
}

export const TOPUP_PACKAGES: TopUpPackageMeta[] = [
  {
    id: "sub_standard_monthly",
    kind: "subscription",
    tier: "standard",
    billing: "monthly",
    days: 30,
    maxWeeklyCrates: 100,
    loop2MaxLevel: 0,
    nameEn: "2× Standard EXP",
    nameAr: "باقة 2× العادية",
    accentClass: "border-sky-400/50 bg-sky-950/20",
  },
  {
    id: "sub_standard_yearly",
    kind: "subscription",
    tier: "standard",
    billing: "yearly",
    days: 365,
    maxWeeklyCrates: 100,
    loop2MaxLevel: 0,
    nameEn: "2× Standard EXP",
    nameAr: "باقة 2× العادية",
    accentClass: "border-sky-400/50 bg-sky-950/20",
  },
  {
    id: "sub_premium_monthly",
    kind: "subscription",
    tier: "premium",
    billing: "monthly",
    days: 30,
    maxWeeklyCrates: 150,
    loop2MaxLevel: 50,
    nameEn: "2× Premium EXP",
    nameAr: "باقة 2× المميزة",
    accentClass: "border-purple-400/60 bg-purple-950/25",
    badgeEn: "Loop 2 · +50 Crates",
    badgeAr: "دورة ثانية · +50 صندوق",
  },
  {
    id: "sub_premium_yearly",
    kind: "subscription",
    tier: "premium",
    billing: "yearly",
    days: 365,
    maxWeeklyCrates: 150,
    loop2MaxLevel: 50,
    nameEn: "2× Premium EXP",
    nameAr: "باقة 2× المميزة",
    accentClass: "border-purple-400/60 bg-purple-950/25",
    badgeEn: "Loop 2",
    badgeAr: "دورة ثانية",
  },
  {
    id: "sub_legendary_monthly",
    kind: "subscription",
    tier: "legendary",
    billing: "monthly",
    days: 30,
    maxWeeklyCrates: 200,
    loop2MaxLevel: 100,
    nameEn: "2× Legendary EXP",
    nameAr: "باقة 2× الأسطورية",
    accentClass: "border-amber-300/70 bg-amber-950/25",
    badgeEn: "Best Value · 200 Crates",
    badgeAr: "الأقوى · 200 صندوق",
  },
  {
    id: "sub_legendary_yearly",
    kind: "subscription",
    tier: "legendary",
    billing: "yearly",
    days: 365,
    maxWeeklyCrates: 200,
    loop2MaxLevel: 100,
    nameEn: "2× Legendary EXP",
    nameAr: "باقة 2× الأسطورية",
    accentClass: "border-amber-300/70 bg-amber-950/25",
    badgeEn: "Best Value",
    badgeAr: "الأقوى",
  },
  {
    id: "crates_3star_2",
    kind: "crates",
    star3Crates: 2,
    nameEn: "2× 3★ Jackpot Crates",
    nameAr: "2× صندوق 3★ جاكبوت",
    accentClass: "border-amber-400/45 bg-amber-950/15",
  },
  {
    id: "crates_3star_10",
    kind: "crates",
    star3Crates: 10,
    nameEn: "10× 3★ Jackpot Crates",
    nameAr: "10× صندوق 3★ جاكبوت",
    accentClass: "border-amber-400/60 bg-amber-950/20",
    badgeEn: "Popular",
    badgeAr: "الأكثر طلباً",
  },
  {
    id: "crates_3star_100",
    kind: "crates",
    star3Crates: 100,
    nameEn: "100× 3★ Jackpot Crates",
    nameAr: "100× صندوق 3★ جاكبوت",
    accentClass: "border-amber-300/80 bg-gradient-to-br from-amber-950/35 via-fuchsia-950/20 to-slate-950",
    badgeEn: "Mega Bundle",
    badgeAr: "باقة عملاقة",
  },
];

const PACKAGE_MAP = new Map<TopUpPackageId, TopUpPackageMeta>(
  TOPUP_PACKAGES.map((pkg) => [pkg.id, pkg])
);

export function getTopUpPackage(id: string): TopUpPackageMeta | undefined {
  return PACKAGE_MAP.get(id as TopUpPackageId);
}

export function getPackagePrice(
  pricing: StorePricingConfig | undefined,
  id: TopUpPackageId
): { egp: number; usd: number } {
  const row = pricing?.[id];
  if (row && typeof row.egp === "number" && typeof row.usd === "number") {
    return row;
  }
  return DEFAULT_STORE_PRICING[id];
}

const MONTHLY_COUNTERPART_ID: Record<
  Exclude<SubscriptionTier, "none">,
  TopUpPackageId
> = {
  standard: "sub_standard_monthly",
  premium: "sub_premium_monthly",
  legendary: "sub_legendary_monthly",
};

/**
 * Dynamically calculates yearly savings percentage vs. paying 12× monthly.
 * Returns 0 for invalid/zero prices or when yearly is not cheaper.
 */
export function getYearlySavingsPercent(
  monthlyPrice: number,
  yearlyPrice: number
): number {
  if (
    !Number.isFinite(monthlyPrice) ||
    !Number.isFinite(yearlyPrice) ||
    monthlyPrice <= 0 ||
    yearlyPrice <= 0
  ) {
    return 0;
  }
  const pct = Math.round((1 - yearlyPrice / (monthlyPrice * 12)) * 100);
  return pct > 0 ? pct : 0;
}

/**
 * Resolves a package badge using live pricing for the active currency on yearly
 * subscription cards while preserving any non-discount tier prefix.
 */
export function getPackageBadge(
  pkg: TopUpPackageMeta,
  pricing: StorePricingConfig | undefined,
  currency: StoreCurrency,
  isAr: boolean
): string | null {
  const base = (isAr ? pkg.badgeAr : pkg.badgeEn) ?? null;
  if (pkg.kind === "subscription" && pkg.billing === "yearly" && pkg.tier) {
    const monthlyRow = getPackagePrice(pricing, MONTHLY_COUNTERPART_ID[pkg.tier]);
    const yearlyRow = getPackagePrice(pricing, pkg.id);
    const monthlyPrice = currency === "EGP" ? monthlyRow.egp : monthlyRow.usd;
    const yearlyPrice = currency === "EGP" ? yearlyRow.egp : yearlyRow.usd;
    const pct = getYearlySavingsPercent(monthlyPrice, yearlyPrice);
    if (pct > 0) {
      const saveText = isAr ? `وفر ${pct}%` : `Save ${pct}%`;
      return base ? `${base} · ${saveText}` : saveText;
    }
  }
  return base;
}
