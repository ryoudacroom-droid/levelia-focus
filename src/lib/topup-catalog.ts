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
  avatar_formal_girl: { egp: 120, usd: 2.5, points: 2500 },
  avatar_cyber_runner: { egp: 150, usd: 3, points: 3000 },
  avatar_sung_jinwoo: { egp: 220, usd: 4.5, points: 4500 },
  avatar_yamato_hybrid: { egp: 250, usd: 5, points: 5000 },
  avatar_kaido_hybrid: { egp: 300, usd: 6, points: 6000 },
  avatar_character_01: { egp: 350, usd: 7, points: 5000, adminOnly: true },
  avatar_kaito: { egp: 120, usd: 2.5, points: 2500 },
  avatar_arcane_mage: { egp: 90, usd: 2, points: 1800 },
  avatar_azure_sentinel: { egp: 90, usd: 2, points: 1800 },
  avatar_hooded_mage: { egp: 90, usd: 2, points: 1800 },
  avatar_flower_girl: { egp: 100, usd: 2, points: 2000 },
  avatar_royal_butler: { egp: 110, usd: 2.5, points: 2200 },
  avatar_hinata: { egp: 120, usd: 2.5, points: 2500 },
  avatar_rem: { egp: 120, usd: 2.5, points: 2500 },
  avatar_mikasa_ackerman: { egp: 140, usd: 3, points: 2800 },
  avatar_violet_evergarden: { egp: 140, usd: 3, points: 2800 },
  avatar_yor_forger: { egp: 150, usd: 3, points: 3000 },
  avatar_captain_america: { egp: 160, usd: 3.5, points: 3200 },
  avatar_loki: { egp: 175, usd: 3.5, points: 3500 },
  avatar_spider_man: { egp: 190, usd: 4, points: 3800 },
  avatar_naruto_sage_mode: { egp: 200, usd: 4, points: 4000 },
  avatar_sasuke_uchiha: { egp: 200, usd: 4, points: 4000 },
  avatar_madara_uchiha: { egp: 225, usd: 4.5, points: 4500 },
  avatar_luffy_gear_5: { egp: 250, usd: 5, points: 5000 },
};

export interface TopUpPackageMeta {
  id: TopUpPackageId;
  kind: "subscription" | "crates" | "avatar";
  tier?: Exclude<SubscriptionTier, "none">;
  billing?: "monthly" | "yearly";
  days?: number;
  star3Crates?: number;
  avatarId?: string;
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
  {
    id: "avatar_formal_girl",
    kind: "avatar",
    avatarId: "formal_girl",
    nameEn: "Formal Girl (3D)",
    nameAr: "الفتاة الرسمية (3D)",
    accentClass: "border-amber-300/40 bg-slate-950/60",
    badgeEn: "Exclusive 3D",
    badgeAr: "شخصية 3D",
  },
  {
    id: "avatar_cyber_runner",
    kind: "avatar",
    avatarId: "cyber_runner",
    nameEn: "Cyber Runner (3D)",
    nameAr: "سايبر رانر (3D)",
    accentClass: "border-emerald-400/45 bg-emerald-950/15",
    badgeEn: "Exclusive 3D",
    badgeAr: "شخصية 3D",
  },
  {
    id: "avatar_sung_jinwoo",
    kind: "avatar",
    avatarId: "sung_jinwoo",
    nameEn: "Sung Jinwoo (3D)",
    nameAr: "سونغ جينوو (3D)",
    accentClass: "border-sky-400/55 bg-sky-950/20",
    badgeEn: "Shadow 3D",
    badgeAr: "شخصية الظل",
  },
  {
    id: "avatar_yamato_hybrid",
    kind: "avatar",
    avatarId: "yamato_hybrid",
    nameEn: "Yamato (3D)",
    nameAr: "ياماتو (3D)",
    accentClass: "border-cyan-400/55 bg-rose-950/20",
    badgeEn: "Mythic 3D",
    badgeAr: "أسطورية",
  },
  {
    id: "avatar_kaido_hybrid",
    kind: "avatar",
    avatarId: "kaido_hybrid",
    nameEn: "Kaido (3D)",
    nameAr: "كايدو (3D)",
    accentClass: "border-purple-400/60 bg-indigo-950/25",
    badgeEn: "Mythic 3D",
    badgeAr: "أسطورية",
  },
  {
    id: "avatar_character_01",
    kind: "avatar",
    avatarId: "character_01",
    nameEn: "Character 01 (3D)",
    nameAr: "الشخصية 01 (3D)",
    accentClass: "border-amber-400/65 bg-rose-950/25",
    badgeEn: "Admin Exclusive",
    badgeAr: "حصري للإدارة",
  },
  {
    id: "avatar_kaito",
    kind: "avatar",
    avatarId: "kaito",
    nameEn: "Kaito (3D)",
    nameAr: "كايتو (3D)",
    accentClass: "border-sky-400/55 bg-slate-950/70",
    badgeEn: "Exclusive 3D",
    badgeAr: "شخصية 3D",
  },
  { id: "avatar_arcane_mage", kind: "avatar", avatarId: "arcane_mage", nameEn: "Arcane Mage (3D)", nameAr: "ساحر الأركان (3D)", accentClass: "border-purple-400/45 bg-purple-950/15", badgeEn: "3D Avatar", badgeAr: "شخصية 3D" },
  { id: "avatar_azure_sentinel", kind: "avatar", avatarId: "azure_sentinel", nameEn: "Azure Sentinel (3D)", nameAr: "الحارس اللازوردي (3D)", accentClass: "border-blue-400/45 bg-blue-950/15", badgeEn: "3D Avatar", badgeAr: "شخصية 3D" },
  { id: "avatar_hooded_mage", kind: "avatar", avatarId: "hooded_mage", nameEn: "Hooded Mage (3D)", nameAr: "الساحر المقنّع (3D)", accentClass: "border-teal-400/45 bg-teal-950/15", badgeEn: "3D Avatar", badgeAr: "شخصية 3D" },
  { id: "avatar_flower_girl", kind: "avatar", avatarId: "flower_girl", nameEn: "Flower Girl (3D)", nameAr: "فتاة الزهور (3D)", accentClass: "border-pink-400/45 bg-pink-950/15", badgeEn: "3D Avatar", badgeAr: "شخصية 3D" },
  { id: "avatar_royal_butler", kind: "avatar", avatarId: "royal_butler", nameEn: "Royal Butler (3D)", nameAr: "النادل الملكي (3D)", accentClass: "border-slate-400/45 bg-slate-900/60", badgeEn: "3D Avatar", badgeAr: "شخصية 3D" },
  { id: "avatar_hinata", kind: "avatar", avatarId: "hinata", nameEn: "Hinata (3D)", nameAr: "هيناتا (3D)", accentClass: "border-indigo-400/50 bg-indigo-950/20", badgeEn: "Anime 3D", badgeAr: "أنمي 3D" },
  { id: "avatar_rem", kind: "avatar", avatarId: "rem", nameEn: "Rem (3D)", nameAr: "ريم (3D)", accentClass: "border-sky-400/50 bg-sky-950/20", badgeEn: "Anime 3D", badgeAr: "أنمي 3D" },
  { id: "avatar_mikasa_ackerman", kind: "avatar", avatarId: "mikasa_ackerman", nameEn: "Mikasa Ackerman (3D)", nameAr: "ميكاسا أكرمان (3D)", accentClass: "border-rose-400/50 bg-stone-950/40", badgeEn: "Anime 3D", badgeAr: "أنمي 3D" },
  { id: "avatar_violet_evergarden", kind: "avatar", avatarId: "violet_evergarden", nameEn: "Violet Evergarden (3D)", nameAr: "فايوليت إيفرغاردن (3D)", accentClass: "border-amber-300/50 bg-blue-950/20", badgeEn: "Anime 3D", badgeAr: "أنمي 3D" },
  { id: "avatar_yor_forger", kind: "avatar", avatarId: "yor_forger", nameEn: "Yor Forger (3D)", nameAr: "يور فورجر (3D)", accentClass: "border-rose-500/55 bg-rose-950/20", badgeEn: "Front View", badgeAr: "عرض أمامي" },
  { id: "avatar_captain_america", kind: "avatar", avatarId: "captain_america", nameEn: "Captain America (3D)", nameAr: "كابتن أمريكا (3D)", accentClass: "border-blue-500/55 bg-blue-950/25", badgeEn: "Hero 3D", badgeAr: "بطل 3D" },
  { id: "avatar_loki", kind: "avatar", avatarId: "loki", nameEn: "Loki (3D)", nameAr: "لوكي (3D)", accentClass: "border-emerald-400/55 bg-emerald-950/25", badgeEn: "Mythic 3D", badgeAr: "أسطورية" },
  { id: "avatar_spider_man", kind: "avatar", avatarId: "spider_man", nameEn: "Spider-Man (3D)", nameAr: "سبايدرمان (3D)", accentClass: "border-red-500/55 bg-red-950/20", badgeEn: "Hero 3D", badgeAr: "بطل 3D" },
  { id: "avatar_naruto_sage_mode", kind: "avatar", avatarId: "naruto_sage_mode", nameEn: "Naruto Sage Mode (3D)", nameAr: "ناروتو طور الناسك (3D)", accentClass: "border-amber-400/60 bg-orange-950/25", badgeEn: "Legend 3D", badgeAr: "أسطورية" },
  { id: "avatar_sasuke_uchiha", kind: "avatar", avatarId: "sasuke_uchiha", nameEn: "Sasuke Uchiha (3D)", nameAr: "ساسكي أوتشيها (3D)", accentClass: "border-violet-400/60 bg-indigo-950/25", badgeEn: "Legend 3D", badgeAr: "أسطورية" },
  { id: "avatar_madara_uchiha", kind: "avatar", avatarId: "madara_uchiha", nameEn: "Madara Uchiha (3D)", nameAr: "مادارا أوتشيها (3D)", accentClass: "border-red-500/65 bg-red-950/25", badgeEn: "Mythic 3D", badgeAr: "أسطورية" },
  { id: "avatar_luffy_gear_5", kind: "avatar", avatarId: "luffy_gear_5", nameEn: "Luffy Gear 5 (3D)", nameAr: "لوفي جير 5 (3D)", accentClass: "border-fuchsia-300/75 bg-gradient-to-br from-slate-900 via-purple-950/35 to-amber-950/25", badgeEn: "Peak 3D", badgeAr: "القمة 3D" },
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
): { egp: number; usd: number; points?: number; adminOnly?: boolean } {
  const row = pricing?.[id];
  const fallback = DEFAULT_STORE_PRICING[id];
  if (row && typeof row.egp === "number" && typeof row.usd === "number") {
    const adminOnly =
      typeof row.adminOnly === "boolean"
        ? row.adminOnly
        : typeof fallback.adminOnly === "boolean"
        ? fallback.adminOnly
        : undefined;
    return {
      egp: row.egp,
      usd: row.usd,
      ...(typeof row.points === "number"
        ? { points: row.points }
        : typeof fallback.points === "number"
        ? { points: fallback.points }
        : {}),
      ...(adminOnly !== undefined ? { adminOnly } : {}),
    };
  }
  return fallback;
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
