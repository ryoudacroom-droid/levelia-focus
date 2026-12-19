"use client";

import { getCosmeticEvolutionTier } from "@/lib/rpg-engine";
import type { CatalogItem, EvolutionTier } from "@/types/game";

export function getNameColorClass(
  item?: CatalogItem,
  count: number = 1,
  tierOverride?: EvolutionTier
): string {
  if (!item) return "text-slate-100";
  if (item.exclusive) return item.previewClass;

  const tier = tierOverride ?? getCosmeticEvolutionTier(count);
  if (tier === 1) return item.previewClass;

  if (tier === 2) {
    if (item.rarity === "common") return "evo-name-t2-common";
    if (item.rarity === "rare") return "evo-name-t2-rare";
    if (item.rarity === "epic") return "evo-name-t2-epic";
    return "evo-name-t2-legendary";
  }
  if (tier === 3) {
    if (item.rarity === "common") return "evo-name-t3-common";
    if (item.rarity === "rare") return "evo-name-t3-rare";
    if (item.rarity === "epic") return "evo-name-t3-epic";
    return "evo-name-t3-legendary";
  }
  if (tier === 4) {
    if (item.rarity === "common") return "evo-name-t4-common";
    if (item.rarity === "rare") return "evo-name-t4-rare";
    if (item.rarity === "epic") return "evo-name-t4-epic";
    return "evo-name-t4-legendary";
  }
  if (item.rarity === "common") return "evo-name-t5-common";
  if (item.rarity === "rare") return "evo-name-t5-rare";
  if (item.rarity === "epic") return "evo-name-t5-epic";
  return "evo-name-t5-legendary";
}

interface NameColorTextProps {
  text: string;
  item?: CatalogItem;
  count?: number;
  tierOverride?: EvolutionTier;
  className?: string;
}

export function NameColorText({
  text,
  item,
  count = 1,
  tierOverride,
  className = "",
}: NameColorTextProps) {
  const colorClass = getNameColorClass(item, count, tierOverride);
  return (
    <span dir="ltr" className={`${colorClass} ${className}`}>
      {text}
    </span>
  );
}
