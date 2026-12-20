"use client";

import { memo } from "react";
import { Sparkles, Star } from "lucide-react";
import { getCosmeticEvolutionTier } from "@/lib/rpg-engine";
import { RARITY_CONFIG } from "@/lib/rarity";
import type { CatalogItem, EvolutionTier } from "@/types/game";

interface TitleBadgeProps {
  item: CatalogItem;
  count?: number;
  tierOverride?: EvolutionTier;
  size?: "sm" | "md";
  className?: string;
}

function getCrateTierBadgeClasses(
  rarity: CatalogItem["rarity"],
  tier: EvolutionTier
): string {
  if (tier === 5) {
    if (rarity === "common") return "evo-t5-common evo-shimmer-v";
    if (rarity === "rare") return "evo-t5-rare evo-shimmer-v";
    if (rarity === "epic") return "evo-t5-epic evo-shimmer-v";
    return "evo-t5-legendary evo-shimmer-v";
  }
  if (tier === 4) {
    if (rarity === "common") return "evo-t4-common evo-shimmer";
    if (rarity === "rare") return "evo-t4-rare evo-shimmer";
    if (rarity === "epic") return "evo-t4-epic evo-shimmer";
    return "evo-t4-legendary evo-shimmer";
  }
  if (tier === 3) {
    if (rarity === "common") return "evo-t3-common";
    if (rarity === "rare") return "evo-t3-rare";
    if (rarity === "epic") return "evo-t3-epic";
    return "evo-t3-legendary";
  }
  if (tier === 2) {
    if (rarity === "common") return "evo-t2-common";
    if (rarity === "rare") return "evo-t2-rare";
    if (rarity === "epic") return "evo-t2-epic";
    return "evo-t2-legendary";
  }
  if (rarity === "common") return "evo-t1-common";
  if (rarity === "rare") return "evo-t1-rare";
  if (rarity === "epic") return "evo-t1-epic";
  return "evo-t1-legendary";
}

function getTierVTextClass(rarity: CatalogItem["rarity"]): string {
  if (rarity === "common") return "evo-text-v-common";
  if (rarity === "rare") return "evo-text-v-rare";
  if (rarity === "epic") return "evo-text-v-epic";
  return "evo-text-v-legendary";
}

function getTierEmblem(tier: EvolutionTier): string | null {
  if (tier === 2) return "II";
  if (tier === 3) return "◆ III";
  if (tier === 4) return "IV";
  if (tier === 5) return "V ★";
  return null;
}

export const TitleBadge = memo(function TitleBadge({
  item,
  count = 1,
  tierOverride,
  size = "md",
  className = "",
}: TitleBadgeProps) {
  const isFirstTrial = item.exclusiveGroup === "firstTrial";
  const isExclusive = Boolean(item.exclusive);

  const sizeClass =
    size === "sm"
      ? "px-2 py-0.5 text-[10px] gap-1"
      : "px-2.5 py-0.5 text-xs gap-1.5";
  const iconClass = size === "sm" ? "h-2.5 w-2.5" : "h-3 w-3";

  // Exclusive titles use their bespoke prestige styling (First Trial stays calm with NO aura)
  if (isExclusive) {
    return (
      <span
        dir="ltr"
        className={`inline-flex max-w-full items-center rounded-full font-bold ${sizeClass} ${
          item.badgeClass ?? RARITY_CONFIG[item.rarity].badgeClass
        } ${className}`}
      >
        {!isFirstTrial && (
          <Sparkles className={`${iconClass} shrink-0`} />
        )}
        <span className="relative z-10 truncate">{item.name}</span>
      </span>
    );
  }

  // Standard crate Titles evolve dramatically across Tiers I -> V (1..100 copies)
  const tier = tierOverride ?? getCosmeticEvolutionTier(count);
  const badgeClasses = getCrateTierBadgeClasses(item.rarity, tier);
  const emblem = getTierEmblem(tier);

  return (
    <span
      dir="ltr"
      className={`inline-flex max-w-full items-center rounded-full font-bold transition-all ${sizeClass} ${badgeClasses} ${className}`}
    >
      {tier === 5 && (
        <Star
          className={`${iconClass} relative z-10 shrink-0 fill-current text-white drop-shadow-[0_0_6px_rgba(255,255,255,0.9)]`}
        />
      )}
      {tier === 4 && (
        <Sparkles className={`${iconClass} relative z-10 shrink-0 opacity-95`} />
      )}
      <span
        className={`relative z-10 truncate ${
          tier === 5 ? getTierVTextClass(item.rarity) : ""
        }`}
      >
        {item.name}
      </span>
      {emblem && (
        <span
          className={`relative z-10 shrink-0 rounded-full px-1.5 py-px font-mono leading-none ${
            size === "sm" ? "text-[8px]" : "text-[9px]"
          } ${
            tier === 5
              ? "bg-white/25 text-white ring-1 ring-white/60 shadow-[0_0_8px_rgba(255,255,255,0.7)]"
              : tier === 4
              ? "bg-white/20 text-white ring-1 ring-white/40"
              : tier === 3
              ? "bg-black/25 text-white/95"
              : "bg-black/20 text-white/85"
          }`}
        >
          {emblem}
        </span>
      )}
    </span>
  );
});
