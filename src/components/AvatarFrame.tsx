"use client";

import { memo } from "react";
import { User } from "lucide-react";
import { toRoman } from "@/lib/rarity";
import { getCosmeticEvolutionTier } from "@/lib/rpg-engine";
import type { CatalogItem, EvolutionTier } from "@/types/game";

interface AvatarFrameProps {
  item?: CatalogItem;
  count?: number;
  tierOverride?: EvolutionTier;
  size?: "sm" | "md" | "lg";
  boost?: number;
  boostTitle?: string;
  avatarGlowClass?: string;
  className?: string;
}

function getCrateFrameClasses(
  rarity: CatalogItem["rarity"],
  tier: EvolutionTier
): string {
  if (tier === 5) {
    if (rarity === "common") return "evo-frame-t5-common evo-shimmer-v";
    if (rarity === "rare") return "evo-frame-t5-rare evo-shimmer-v";
    if (rarity === "epic") return "evo-frame-t5-epic evo-shimmer-v";
    return "evo-frame-t5-legendary evo-shimmer-v";
  }
  if (tier === 4) {
    if (rarity === "common") return "evo-frame-t4-common evo-shimmer";
    if (rarity === "rare") return "evo-frame-t4-rare evo-shimmer";
    if (rarity === "epic") return "evo-frame-t4-epic evo-shimmer";
    return "evo-frame-t4-legendary evo-shimmer";
  }
  if (tier === 3) {
    if (rarity === "common") return "evo-frame-t3-common";
    if (rarity === "rare") return "evo-frame-t3-rare";
    if (rarity === "epic") return "evo-frame-t3-epic";
    return "evo-frame-t3-legendary";
  }
  if (tier === 2) {
    if (rarity === "common") return "evo-frame-t2-common";
    if (rarity === "rare") return "evo-frame-t2-rare";
    if (rarity === "epic") return "evo-frame-t2-epic";
    return "evo-frame-t2-legendary";
  }
  if (rarity === "common") return "evo-frame-t1-common";
  if (rarity === "rare") return "evo-frame-t1-rare";
  if (rarity === "epic") return "evo-frame-t1-epic";
  return "evo-frame-t1-legendary";
}

function getFrameTierEmblem(tier: EvolutionTier): string | null {
  if (tier === 2) return "II";
  if (tier === 3) return "◆ III";
  if (tier === 4) return "IV";
  if (tier === 5) return "V ★";
  return null;
}

function getTierBadgeStyle(tier: EvolutionTier, rarity: CatalogItem["rarity"]): string {
  if (tier === 5) {
    if (rarity === "common") {
      return "border border-slate-100 bg-slate-900 text-white shadow-[0_0_10px_rgba(248,250,252,0.85)]";
    }
    if (rarity === "rare") {
      return "border border-sky-200 bg-sky-950 text-sky-100 shadow-[0_0_10px_rgba(56,189,248,0.9)]";
    }
    if (rarity === "epic") {
      return "border border-fuchsia-200 bg-purple-950 text-fuchsia-100 shadow-[0_0_10px_rgba(217,70,239,0.9)]";
    }
    return "border border-amber-200 bg-amber-950 text-amber-100 shadow-[0_0_12px_rgba(251,191,36,0.95)]";
  }
  if (tier === 4) {
    return "border border-white/50 bg-slate-900/95 text-white shadow-[0_0_8px_rgba(255,255,255,0.4)]";
  }
  if (tier === 3) {
    return "border border-slate-300/45 bg-slate-950/95 text-slate-100";
  }
  return "border border-slate-500/50 bg-slate-950/95 text-slate-200";
}

export const AvatarFrame = memo(function AvatarFrame({
  item,
  count = 1,
  tierOverride,
  size = "md",
  boost = 0,
  boostTitle,
  avatarGlowClass = "",
  className = "",
}: AvatarFrameProps) {
  const isExclusive = Boolean(item?.exclusive);
  const tier: EvolutionTier = item && !isExclusive
    ? tierOverride ?? getCosmeticEvolutionTier(count)
    : 1;

  const boxSizeClass =
    size === "sm"
      ? "h-10 w-10 rounded-xl"
      : size === "lg"
      ? "h-20 w-20 rounded-2xl"
      : "h-16 w-16 rounded-2xl sm:h-20 sm:w-20";

  const iconSizeClass =
    size === "sm"
      ? "h-5 w-5"
      : size === "lg"
      ? "h-9 w-9"
      : "h-8 w-8 sm:h-9 sm:w-9";

  const tierBadgeSize =
    size === "sm"
      ? "px-1 py-px text-[7px] -top-1.5 -end-1.5"
      : "px-1.5 py-0.5 text-[9px] -top-2 -end-2";

  const boostBadgeSize =
    size === "sm"
      ? "h-4 min-w-4 px-1 text-[8px] -bottom-1 -end-1"
      : "h-6 min-w-6 px-1.5 text-[10px] -bottom-1.5 -end-1.5";

  const frameClass = item
    ? isExclusive
      ? item.ringClass ?? "border-2 border-slate-500"
      : getCrateFrameClasses(item.rarity, tier)
    : "border-2 border-slate-500";

  const emblem = item && !isExclusive ? getFrameTierEmblem(tier) : null;

  return (
    <div className={`relative inline-block shrink-0 ${className}`}>
      <div
        className={`flex items-center justify-center bg-gradient-to-br from-slate-800 via-slate-900 to-slate-950 transition-all duration-300 ${boxSizeClass} ${frameClass} ${avatarGlowClass}`}
      >
        <User className={`relative z-10 text-slate-100 ${iconSizeClass}`} />
      </div>

      {emblem && item && (
        <span
          dir="ltr"
          className={`pointer-events-none absolute z-20 inline-flex items-center justify-center rounded-full font-mono font-extrabold leading-none ${tierBadgeSize} ${getTierBadgeStyle(
            tier,
            item.rarity
          )}`}
        >
          {emblem}
        </span>
      )}

      {boost > 0 && (
        <span
          title={boostTitle}
          className={`absolute z-20 flex items-center justify-center rounded-full border border-amber-300/80 bg-slate-950 font-mono font-bold text-amber-300 shadow-[0_0_12px_rgba(251,191,36,0.5)] ${boostBadgeSize}`}
        >
          {toRoman(boost)}
        </span>
      )}
    </div>
  );
});
