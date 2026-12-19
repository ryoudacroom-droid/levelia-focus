import type { Rarity } from "@/types/game";

export interface RarityMeta {
  id: Rarity;
  label: string;
  textClass: string;
  borderClass: string;
  bgClass: string;
  badgeClass: string;
  glowClass: string;
  barClass: string;
  dotClass: string;
  normalWeight: number;
  goldenWeight: number;
  rank: number;
}

export const RARITY_ORDER: Rarity[] = ["legendary", "epic", "rare", "common"];

export const RARITY_CONFIG: Record<Rarity, RarityMeta> = {
  common: {
    id: "common",
    label: "Common",
    textClass: "text-slate-300",
    borderClass: "border-slate-600/70",
    bgClass: "bg-slate-800/50",
    badgeClass: "bg-slate-700/70 text-slate-200 border border-slate-500/50",
    glowClass: "shadow-none",
    barClass: "bg-slate-400",
    dotClass: "bg-slate-400",
    normalWeight: 60,
    goldenWeight: 0,
    rank: 1,
  },
  rare: {
    id: "rare",
    label: "Rare",
    textClass: "text-sky-400",
    borderClass: "border-sky-500/60",
    bgClass: "bg-sky-950/35",
    badgeClass: "bg-sky-500/15 text-sky-300 border border-sky-400/50",
    glowClass: "shadow-[0_0_24px_-6px_rgba(56,189,248,0.45)]",
    barClass: "bg-sky-400",
    dotClass: "bg-sky-400",
    normalWeight: 25,
    goldenWeight: 0,
    rank: 2,
  },
  epic: {
    id: "epic",
    label: "Epic",
    textClass: "text-purple-400",
    borderClass: "border-purple-500/65",
    bgClass: "bg-purple-950/35",
    badgeClass: "bg-purple-500/15 text-purple-300 border border-purple-400/50",
    glowClass: "shadow-[0_0_28px_-6px_rgba(168,85,247,0.5)]",
    barClass: "bg-purple-400",
    dotClass: "bg-purple-400",
    normalWeight: 12,
    goldenWeight: 75,
    rank: 3,
  },
  legendary: {
    id: "legendary",
    label: "Legendary",
    textClass: "text-amber-300",
    borderClass: "border-amber-400/75",
    bgClass: "bg-amber-950/35",
    badgeClass: "bg-amber-500/20 text-amber-200 border border-amber-400/60",
    glowClass: "shadow-[0_0_32px_-4px_rgba(251,191,36,0.55)]",
    barClass: "bg-amber-400",
    dotClass: "bg-amber-400",
    normalWeight: 3,
    goldenWeight: 25,
    rank: 4,
  },
};

export function toRoman(num: number): string {
  if (num <= 0) return "";
  const numerals: Array<[number, string]> = [
    [1000, "M"],
    [900, "CM"],
    [500, "D"],
    [400, "CD"],
    [100, "C"],
    [90, "XC"],
    [50, "L"],
    [40, "XL"],
    [10, "X"],
    [9, "IX"],
    [5, "V"],
    [4, "IV"],
    [1, "I"],
  ];
  let remaining = Math.floor(num);
  let result = "";
  for (const [value, symbol] of numerals) {
    while (remaining >= value) {
      result += symbol;
      remaining -= value;
    }
  }
  return result;
}

export interface BoostAuraStyle {
  label: string;
  cardAuraClass: string;
  badgeClass: string;
  avatarGlowClass: string;
}

export function getBoostAuraStyle(boost: number): BoostAuraStyle {
  if (boost <= 0) {
    return {
      label: "Base",
      cardAuraClass: "border-slate-700/80 shadow-[0_0_40px_-20px_rgba(56,189,248,0.25)]",
      badgeClass: "bg-slate-800/80 text-slate-300 border border-slate-600/60",
      avatarGlowClass: "",
    };
  }
  if (boost === 1) {
    return {
      label: `Boost ${toRoman(boost)}`,
      cardAuraClass: "border-sky-400/60 shadow-[0_0_45px_-12px_rgba(56,189,248,0.4)]",
      badgeClass:
        "bg-gradient-to-r from-sky-500/25 to-cyan-500/25 text-sky-200 border border-sky-400/60 shadow-[0_0_16px_-4px_rgba(56,189,248,0.6)]",
      avatarGlowClass: "shadow-[0_0_24px_-2px_rgba(56,189,248,0.55)]",
    };
  }
  if (boost === 2) {
    return {
      label: `Boost ${toRoman(boost)}`,
      cardAuraClass: "border-purple-400/65 shadow-[0_0_50px_-10px_rgba(168,85,247,0.45)]",
      badgeClass:
        "bg-gradient-to-r from-purple-500/25 to-fuchsia-500/25 text-purple-200 border border-purple-400/60 shadow-[0_0_18px_-4px_rgba(168,85,247,0.65)]",
      avatarGlowClass: "shadow-[0_0_28px_-2px_rgba(168,85,247,0.6)]",
    };
  }
  if (boost === 3) {
    return {
      label: `Boost ${toRoman(boost)}`,
      cardAuraClass: "border-amber-400/70 shadow-[0_0_55px_-10px_rgba(251,191,36,0.45)]",
      badgeClass:
        "bg-gradient-to-r from-amber-500/30 to-orange-500/25 text-amber-100 border border-amber-300/70 shadow-[0_0_20px_-3px_rgba(251,191,36,0.65)]",
      avatarGlowClass: "shadow-[0_0_30px_0px_rgba(251,191,36,0.6)]",
    };
  }
  return {
    label: `Boost ${toRoman(boost)}`,
    cardAuraClass: "border-rose-400/70 shadow-[0_0_60px_-8px_rgba(244,63,94,0.5)]",
    badgeClass:
      "bg-gradient-to-r from-amber-500/30 via-rose-500/30 to-purple-500/30 text-amber-100 border border-rose-300/70 shadow-[0_0_22px_-2px_rgba(244,63,94,0.65)]",
    avatarGlowClass: "shadow-[0_0_34px_2px_rgba(244,63,94,0.55)]",
  };
}
