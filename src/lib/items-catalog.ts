import type {
  AccountBadges,
  CatalogItem,
  ExclusiveGroup,
  InventoryEntry,
  ItemSlot,
  Rarity,
} from "@/types/game";

export const STARTER_ITEM_IDS = {
  titleId: "title-novice",
  frameId: "frame-iron",
  nameColorId: "color-silver",
} as const;

export const EXCLUSIVE_ITEM_IDS = {
  owner: {
    titleId: "ex-owner-title",
    frameId: "ex-owner-frame",
    nameColorId: "ex-owner-color",
  },
  admin: {
    titleId: "ex-admin-title",
    frameId: "ex-admin-frame",
    nameColorId: "ex-admin-color",
  },
  promoter: {
    titleId: "ex-promoter-title",
    frameId: "ex-promoter-frame",
    nameColorId: "ex-promoter-color",
  },
  top3: {
    titleId: "ex-top3-title",
    frameId: "ex-top3-frame",
    nameColorId: "ex-top3-color",
  },
  firstTrial: {
    titleId: "ex-first-trial-title",
    frameId: "ex-first-trial-frame",
    nameColorId: "ex-first-trial-color",
  },
} as const;

export const DEFAULT_ACCOUNT_BADGES: AccountBadges = {
  role: "user",
  isPromoter: false,
  isFirstTrial: false,
  top3Finishes: 0,
  resetNonce: 0,
};

export const ITEMS_CATALOG: CatalogItem[] = [
  // ======================== TITLES (12) ========================
  {
    id: "title-novice",
    name: "Novice Adventurer",
    slot: "title",
    rarity: "common",
    description: "Every legend begins with a single focused session.",
    previewClass: "text-slate-300",
    badgeClass: "bg-slate-800/90 text-slate-300 border border-slate-600/70",
  },
  {
    id: "title-note-taker",
    name: "Steady Scribe",
    slot: "title",
    rarity: "common",
    description: "Reliable with a quill and checklist.",
    previewClass: "text-slate-300",
    badgeClass: "bg-slate-800/90 text-slate-200 border border-slate-500/70",
  },
  {
    id: "title-apprentice",
    name: "Iron Apprentice",
    slot: "title",
    rarity: "common",
    description: "Forging daily habits one block at a time.",
    previewClass: "text-slate-300",
    badgeClass: "bg-slate-800/80 text-slate-300 border border-slate-600/80",
  },
  {
    id: "title-early-bird",
    name: "Dawn Runner",
    slot: "title",
    rarity: "common",
    description: "Wins the morning before the tavern wakes.",
    previewClass: "text-slate-200",
    badgeClass: "bg-slate-700/80 text-slate-200 border border-slate-500/70",
  },
  {
    id: "title-night-owl",
    name: "Night Owl",
    slot: "title",
    rarity: "rare",
    description: "Sharpest mind when the lantern burns late.",
    previewClass: "text-sky-300",
    badgeClass:
      "bg-sky-500/15 text-sky-300 border border-sky-400/60 shadow-[0_0_12px_-4px_rgba(56,189,248,0.5)]",
  },
  {
    id: "title-focus-warden",
    name: "Focus Warden",
    slot: "title",
    rarity: "rare",
    description: "Guards deep work from every distraction.",
    previewClass: "text-sky-300",
    badgeClass:
      "bg-blue-500/15 text-blue-300 border border-blue-400/60 shadow-[0_0_12px_-4px_rgba(96,165,250,0.45)]",
  },
  {
    id: "title-streak-keeper",
    name: "Streak Keeper",
    slot: "title",
    rarity: "rare",
    description: "Refuses to let the flame go cold.",
    previewClass: "text-cyan-300",
    badgeClass:
      "bg-cyan-500/15 text-cyan-300 border border-cyan-400/60 shadow-[0_0_12px_-4px_rgba(34,211,238,0.45)]",
  },
  {
    id: "title-pomodoro-knight",
    name: "Chrono Knight",
    slot: "title",
    rarity: "epic",
    description: "Commands 25-minute blocks with ruthless precision.",
    previewClass: "text-purple-300",
    badgeClass:
      "bg-purple-500/20 text-purple-200 border border-purple-400/70 shadow-[0_0_16px_-4px_rgba(168,85,247,0.55)]",
  },
  {
    id: "title-arcane-mind",
    name: "Arcane Strategist",
    slot: "title",
    rarity: "epic",
    description: "Maps entire syllabi like battle plans.",
    previewClass: "text-fuchsia-300",
    badgeClass:
      "bg-fuchsia-500/20 text-fuchsia-200 border border-fuchsia-400/70 shadow-[0_0_16px_-4px_rgba(217,70,239,0.5)]",
  },
  {
    id: "title-grand-scholar",
    name: "Grand Scholar",
    slot: "title",
    rarity: "legendary",
    description: "A sovereign of knowledge and relentless discipline.",
    previewClass: "text-amber-300",
    badgeClass:
      "bg-gradient-to-r from-amber-500/25 via-yellow-500/20 to-orange-500/25 text-amber-200 border border-amber-400/80 shadow-[0_0_18px_-3px_rgba(251,191,36,0.65)]",
  },
  {
    id: "title-timeless",
    name: "Immortal Tactician",
    slot: "title",
    rarity: "legendary",
    description: "Conquers weekly seasons and never drops a day.",
    previewClass: "text-amber-200",
    badgeClass:
      "bg-gradient-to-r from-amber-500/30 to-rose-500/25 text-amber-100 border border-amber-300/80 shadow-[0_0_20px_-3px_rgba(251,191,36,0.7)]",
  },
  {
    id: "title-archmage",
    name: "Archmage of Focus",
    slot: "title",
    rarity: "epic",
    description: "Turns silence into pure experience points.",
    previewClass: "text-violet-300",
    badgeClass:
      "bg-violet-500/20 text-violet-200 border border-violet-400/70 shadow-[0_0_16px_-4px_rgba(139,92,246,0.55)]",
  },

  // ======================== AVATAR FRAMES (12) ========================
  {
    id: "frame-iron",
    name: "Iron Border",
    slot: "frame",
    rarity: "common",
    description: "Standard-issue slate iron bezel.",
    previewClass: "border-slate-500",
    ringClass: "border-2 border-slate-500 ring-2 ring-slate-700/60",
  },
  {
    id: "frame-stone",
    name: "Ashen Stone",
    slot: "frame",
    rarity: "common",
    description: "Carved from quiet citadel granite.",
    previewClass: "border-zinc-400",
    ringClass: "border-2 border-zinc-400/80 ring-2 ring-zinc-700/70",
  },
  {
    id: "frame-copper",
    name: "Weathered Bronze",
    slot: "frame",
    rarity: "common",
    description: "Simple ring warmed by daily effort.",
    previewClass: "border-stone-400",
    ringClass: "border-2 border-stone-400/80 ring-2 ring-stone-700/70",
  },
  {
    id: "frame-scout",
    name: "Scout Trim",
    slot: "frame",
    rarity: "common",
    description: "Clean, light, and ready for the field.",
    previewClass: "border-slate-400",
    ringClass: "border-2 border-slate-400/80 ring-1 ring-slate-500/40",
  },
  {
    id: "frame-frost",
    name: "Frostbite Ring",
    slot: "frame",
    rarity: "rare",
    description: "Cool sapphire glow for steady concentration.",
    previewClass: "border-sky-400",
    ringClass:
      "border-2 border-sky-400 ring-2 ring-sky-500/35 shadow-[0_0_20px_-2px_rgba(56,189,248,0.55)]",
  },
  {
    id: "frame-cobalt",
    name: "Cobalt Vanguard",
    slot: "frame",
    rarity: "rare",
    description: "Tempered blue alloy etched with runes.",
    previewClass: "border-blue-400",
    ringClass:
      "border-2 border-blue-400 ring-2 ring-blue-500/35 shadow-[0_0_20px_-2px_rgba(59,130,246,0.55)]",
  },
  {
    id: "frame-prism",
    name: "Tidal Prism",
    slot: "frame",
    rarity: "rare",
    description: "Crystalline cyan border humming with calm.",
    previewClass: "border-cyan-400",
    ringClass:
      "border-2 border-cyan-300 ring-2 ring-cyan-500/35 shadow-[0_0_22px_-2px_rgba(34,211,238,0.55)]",
  },
  {
    id: "frame-amethyst",
    name: "Amethyst Relic",
    slot: "frame",
    rarity: "epic",
    description: "Floating violet crest pulsing with arcane energy.",
    previewClass: "border-purple-400",
    ringClass:
      "border-2 border-purple-400 ring-3 ring-purple-500/40 shadow-[0_0_26px_0px_rgba(168,85,247,0.65)]",
  },
  {
    id: "frame-void",
    name: "Void Halo",
    slot: "frame",
    rarity: "epic",
    description: "A dark-fuchsia eclipse surrounding the avatar.",
    previewClass: "border-fuchsia-400",
    ringClass:
      "border-2 border-fuchsia-400 ring-3 ring-purple-600/45 shadow-[0_0_26px_0px_rgba(217,70,239,0.6)]",
  },
  {
    id: "frame-nebula",
    name: "Starlight Seal",
    slot: "frame",
    rarity: "epic",
    description: "Woven from indigo dusk and disciplined hours.",
    previewClass: "border-indigo-400",
    ringClass:
      "border-2 border-indigo-300 ring-3 ring-violet-500/45 shadow-[0_0_26px_0px_rgba(129,140,248,0.65)]",
  },
  {
    id: "frame-sovereign",
    name: "Solar Sovereign",
    slot: "frame",
    rarity: "legendary",
    description: "Blazing gilded crown granted only to champions.",
    previewClass: "border-amber-400",
    ringClass:
      "border-2 border-amber-300 ring-4 ring-amber-500/45 shadow-[0_0_32px_2px_rgba(251,191,36,0.75)]",
  },
  {
    id: "frame-phoenix",
    name: "Aurelia Crest",
    slot: "frame",
    rarity: "legendary",
    description: "Radiant gold-and-ember halo that never fades.",
    previewClass: "border-yellow-300",
    ringClass:
      "border-2 border-yellow-300 ring-4 ring-orange-500/45 shadow-[0_0_34px_2px_rgba(245,158,11,0.8)]",
  },

  // ======================== NAME COLORS (12) ========================
  {
    id: "color-silver",
    name: "Silver Mist",
    slot: "nameColor",
    rarity: "common",
    description: "Crisp neutral slate white.",
    previewClass: "text-slate-100",
  },
  {
    id: "color-fog",
    name: "Citadel Fog",
    slot: "nameColor",
    rarity: "common",
    description: "Subtle cool gray tone.",
    previewClass: "text-slate-300",
  },
  {
    id: "color-pebble",
    name: "Warm Ash",
    slot: "nameColor",
    rarity: "common",
    description: "Muted stone silver.",
    previewClass: "text-zinc-200",
  },
  {
    id: "color-emerald-tint",
    name: "Moss Slate",
    slot: "nameColor",
    rarity: "common",
    description: "A hint of quiet sage.",
    previewClass: "text-emerald-200",
  },
  {
    id: "color-glacial",
    name: "Glacial Blue",
    slot: "nameColor",
    rarity: "rare",
    description: "Bright sky-blue ink.",
    previewClass: "text-sky-400",
  },
  {
    id: "color-cyan-pulse",
    name: "Cyan Surge",
    slot: "nameColor",
    rarity: "rare",
    description: "Electric aqua gradient.",
    previewClass:
      "bg-gradient-to-r from-cyan-300 to-sky-400 bg-clip-text text-transparent",
  },
  {
    id: "color-cobalt",
    name: "Azure Blade",
    slot: "nameColor",
    rarity: "rare",
    description: "Sharp royal blue shine.",
    previewClass:
      "bg-gradient-to-r from-sky-300 to-indigo-400 bg-clip-text text-transparent",
  },
  {
    id: "color-violet-flux",
    name: "Amethyst Flux",
    slot: "nameColor",
    rarity: "epic",
    description: "Arcane purple-to-fuchsia shimmer.",
    previewClass:
      "bg-gradient-to-r from-purple-300 via-fuchsia-400 to-violet-300 bg-clip-text text-transparent",
  },
  {
    id: "color-royal-indigo",
    name: "Nebula Dusk",
    slot: "nameColor",
    rarity: "epic",
    description: "Deep twilight indigo-cyan glow.",
    previewClass:
      "bg-gradient-to-r from-indigo-300 via-purple-400 to-sky-300 bg-clip-text text-transparent",
  },
  {
    id: "color-crimson-orchid",
    name: "Orchid Flame",
    slot: "nameColor",
    rarity: "epic",
    description: "Vivid magenta-violet luminescence.",
    previewClass:
      "bg-gradient-to-r from-fuchsia-300 via-pink-400 to-purple-400 bg-clip-text text-transparent",
  },
  {
    id: "color-molten-gold",
    name: "Molten Gold",
    slot: "nameColor",
    rarity: "legendary",
    description: "Legendary forged gold gradient.",
    previewClass:
      "bg-gradient-to-r from-amber-200 via-yellow-300 to-orange-400 bg-clip-text text-transparent",
  },
  {
    id: "color-celestial-dawn",
    name: "Celestial Dawn",
    slot: "nameColor",
    rarity: "legendary",
    description: "Radiant gold, rose, and starlight.",
    previewClass:
      "bg-gradient-to-r from-amber-200 via-rose-300 to-sky-300 bg-clip-text text-transparent",
  },

  // ======================== EXCLUSIVE TRIOS (12 — NEVER IN CRATES) ========================
  // 1. Owner Trio (Royal Crimson & Gold Animated Aura)
  {
    id: "ex-owner-title",
    name: "Grand Architect",
    slot: "title",
    rarity: "legendary",
    description: "Forger of Levelia Focus and sovereign of the arena.",
    previewClass: "text-amber-200",
    badgeClass:
      "bg-gradient-to-r from-rose-600/35 via-amber-500/25 to-rose-600/35 text-amber-100 border border-amber-300/80 aura-owner-pulse",
    exclusive: true,
    exclusiveGroup: "owner",
    unlockCondition: "Exclusive to the Site Owner",
  },
  {
    id: "ex-owner-frame",
    name: "Sovereign Halo",
    slot: "frame",
    rarity: "legendary",
    description: "Pulsing royal crimson and forged gold halo.",
    previewClass: "border-rose-400",
    ringClass:
      "border-2 border-amber-300 ring-4 ring-rose-500/60 aura-owner-pulse",
    exclusive: true,
    exclusiveGroup: "owner",
    unlockCondition: "Exclusive to the Site Owner",
  },
  {
    id: "ex-owner-color",
    name: "Imperial Gold-Crimson",
    slot: "nameColor",
    rarity: "legendary",
    description: "Molten royal gold bleeding into imperial crimson.",
    previewClass:
      "bg-gradient-to-r from-amber-200 via-rose-400 to-amber-300 bg-clip-text text-transparent",
    exclusive: true,
    exclusiveGroup: "owner",
    unlockCondition: "Exclusive to the Site Owner",
  },

  // 2. Admin Trio (Electric Cyan & Obsidian)
  {
    id: "ex-admin-title",
    name: "System Warden",
    slot: "title",
    rarity: "epic",
    description: "Trusted guardian maintaining balance across Levelia Focus.",
    previewClass: "text-cyan-200",
    badgeClass:
      "bg-gradient-to-r from-slate-950 via-cyan-950/90 to-slate-950 text-cyan-200 border border-cyan-400/75 aura-admin-pulse",
    exclusive: true,
    exclusiveGroup: "admin",
    unlockCondition: "Be an Admin",
  },
  {
    id: "ex-admin-frame",
    name: "Aegis Circuit",
    slot: "frame",
    rarity: "epic",
    description: "Obsidian shield frame etched with electric cyan circuits.",
    previewClass: "border-cyan-400",
    ringClass:
      "border-2 border-cyan-300 ring-3 ring-slate-900 aura-admin-pulse",
    exclusive: true,
    exclusiveGroup: "admin",
    unlockCondition: "Be an Admin",
  },
  {
    id: "ex-admin-color",
    name: "Warden Cyan",
    slot: "nameColor",
    rarity: "epic",
    description: "Sharp electric cyan and icy silver gradient.",
    previewClass:
      "bg-gradient-to-r from-cyan-200 via-sky-300 to-teal-300 bg-clip-text text-transparent text-aura-admin",
    exclusive: true,
    exclusiveGroup: "admin",
    unlockCondition: "Be an Admin",
  },

  // 3. Promoter Trio (Neon Magenta & Gold Spotlight)
  {
    id: "ex-promoter-title",
    name: "Levelia Ambassador",
    slot: "title",
    rarity: "epic",
    description: "Spreads the Levelia Focus banner across the realm.",
    previewClass: "text-fuchsia-200",
    badgeClass:
      "bg-gradient-to-r from-fuchsia-600/30 via-pink-500/20 to-amber-500/25 text-fuchsia-100 border border-fuchsia-400/75 aura-promoter-pulse",
    exclusive: true,
    exclusiveGroup: "promoter",
    unlockCondition: "Official Site Promoter",
  },
  {
    id: "ex-promoter-frame",
    name: "Spotlight Crest",
    slot: "frame",
    rarity: "epic",
    description: "Radiant neon magenta and gold spotlight aura.",
    previewClass: "border-fuchsia-400",
    ringClass:
      "border-2 border-fuchsia-300 ring-3 ring-amber-400/45 aura-promoter-pulse",
    exclusive: true,
    exclusiveGroup: "promoter",
    unlockCondition: "Official Site Promoter",
  },
  {
    id: "ex-promoter-color",
    name: "Radiant Magenta",
    slot: "nameColor",
    rarity: "epic",
    description: "Spotlight magenta shifting into bright gold.",
    previewClass:
      "bg-gradient-to-r from-fuchsia-300 via-pink-300 to-amber-200 bg-clip-text text-transparent text-aura-promoter",
    exclusive: true,
    exclusiveGroup: "promoter",
    unlockCondition: "Official Site Promoter",
  },

  // 4. Evolving Top 3 Season Trio (Evolves Tiers I-IV based on top3_finishes)
  {
    id: "ex-top3-title",
    name: "Season Victor I",
    slot: "title",
    rarity: "legendary",
    description: "Evolves automatically as you collect Weekly Top 3 finishes.",
    previewClass: "text-amber-300",
    badgeClass:
      "bg-gradient-to-r from-amber-700/35 to-yellow-600/25 text-amber-200 border border-amber-400/70 shadow-[0_0_18px_-4px_rgba(245,158,11,0.6)]",
    exclusive: true,
    exclusiveGroup: "top3",
    unlockCondition:
      "Finish Top 3 in a Weekly Season — Evolves with each Top 3 finish",
  },
  {
    id: "ex-top3-frame",
    name: "Champion Crest I",
    slot: "frame",
    rarity: "legendary",
    description: "An evolving crown frame that intensifies with every Top 3 finish.",
    previewClass: "border-amber-400",
    ringClass:
      "border-2 border-amber-400 ring-3 ring-orange-500/45 shadow-[0_0_24px_0px_rgba(245,158,11,0.65)]",
    exclusive: true,
    exclusiveGroup: "top3",
    unlockCondition:
      "Finish Top 3 in a Weekly Season — Evolves with each Top 3 finish",
  },
  {
    id: "ex-top3-color",
    name: "Victor Bronze-Gold",
    slot: "nameColor",
    rarity: "legendary",
    description: "Dynamic champion ink evolving from Bronze-Gold to Prismatic Mythic.",
    previewClass:
      "bg-gradient-to-r from-orange-300 via-amber-300 to-yellow-200 bg-clip-text text-transparent",
    exclusive: true,
    exclusiveGroup: "top3",
    unlockCondition:
      "Finish Top 3 in a Weekly Season — Evolves with each Top 3 finish",
  },

  // 5. First Trial Exclusive Trio (Calm Frosted Platinum — NO pulsing aura, NEVER in crates)
  {
    id: "ex-first-trial-title",
    name: "First Trial",
    slot: "title",
    rarity: "rare",
    description: "Understated frosted-platinum mark reserved for early pioneers.",
    previewClass: "text-[#d8dee9]",
    badgeClass: "platinum-pearl-badge",
    exclusive: true,
    exclusiveGroup: "firstTrial",
    unlockCondition: "Join during the First Trial",
  },
  {
    id: "ex-first-trial-frame",
    name: "Trial Crest",
    slot: "frame",
    rarity: "rare",
    description: "Clean hairline frosted-platinum border. Calm and timeless.",
    previewClass: "border-[#d8dee9]",
    ringClass: "platinum-pearl-frame",
    exclusive: true,
    exclusiveGroup: "firstTrial",
    unlockCondition: "Join during the First Trial",
  },
  {
    id: "ex-first-trial-color",
    name: "Platinum Pearl",
    slot: "nameColor",
    rarity: "rare",
    description: "Refined satin silver-champagne lettering with zero glare.",
    previewClass: "platinum-pearl-text",
    exclusive: true,
    exclusiveGroup: "firstTrial",
    unlockCondition: "Join during the First Trial",
  },
];

export interface Top3TierInfo {
  tier: 1 | 2 | 3 | 4 | 5;
  tierLabel: string;
  rangeLabel: string;
  nextThreshold: number | null;
  progressPct: number;
  titleName: string;
  titleBadgeClass: string;
  frameName: string;
  frameRingClass: string;
  colorName: string;
  colorPreviewClass: string;
  cardBorderClass: string;
}

export function getTop3Tier(top3Finishes: number): 0 | 1 | 2 | 3 | 4 | 5 {
  const count = Math.max(0, Math.floor(top3Finishes));
  if (count <= 0) return 0;
  if (count >= 101) return 5;
  if (count >= 51) return 4;
  if (count >= 25) return 3;
  if (count >= 10) return 2;
  return 1;
}

export function formatTop3CountLabel(top3Finishes: number): string {
  const count = Math.max(0, Math.floor(top3Finishes));
  return count >= 101 ? "100+" : String(count);
}

export function getTop3TierInfo(top3Finishes: number): Top3TierInfo {
  const count = Math.max(0, Math.floor(top3Finishes));
  if (count >= 101) {
    return {
      tier: 5,
      tierLabel: "Tier V • Celestial Apex",
      rangeLabel: "100+ finishes",
      nextThreshold: null,
      progressPct: 100,
      titleName: "Celestial Sovereign V",
      titleBadgeClass: "badge-celestial-apex evo-shimmer-v text-white",
      frameName: "Celestial Apex Halo",
      frameRingClass:
        "border-2 border-amber-100 ring-4 ring-sky-300/75 aura-celestial-apex",
      colorName: "Celestial Astral Gold",
      colorPreviewClass: "text-celestial-apex",
      cardBorderClass: "border-amber-200/90 aura-celestial-apex",
    };
  }
  if (count >= 51) {
    return {
      tier: 4,
      tierLabel: "Tier IV • Mythic",
      rangeLabel: "51–100 finishes",
      nextThreshold: 101,
      progressPct: Math.min(100, Math.round(((count - 51) / 50) * 100)),
      titleName: "Eternal Apex IV",
      titleBadgeClass:
        "badge-prismatic-mythic evo-shimmer text-white border border-sky-300/80 aura-prismatic-mythic",
      frameName: "Prismatic Mythic Halo",
      frameRingClass:
        "border-2 border-white/90 ring-4 ring-purple-400/60 aura-prismatic-mythic",
      colorName: "Prismatic Mythic",
      colorPreviewClass: "text-prismatic-mythic",
      cardBorderClass: "border-sky-300/75 aura-prismatic-mythic",
    };
  }
  if (count >= 25) {
    return {
      tier: 3,
      tierLabel: "Tier III • Plasma",
      rangeLabel: "25–50 finishes",
      nextThreshold: 51,
      progressPct: Math.min(100, Math.round(((count - 25) / 26) * 100)),
      titleName: "Season Sovereign III",
      titleBadgeClass:
        "bg-gradient-to-r from-violet-600/35 via-fuchsia-500/30 to-indigo-500/30 text-fuchsia-100 border border-purple-300/80 shadow-[0_0_22px_-3px_rgba(168,85,247,0.75)]",
      frameName: "Plasma Sovereign Ring",
      frameRingClass:
        "border-2 border-purple-300 ring-4 ring-fuchsia-500/50 shadow-[0_0_30px_2px_rgba(168,85,247,0.75)]",
      colorName: "Imperial Plasma Violet",
      colorPreviewClass:
        "bg-gradient-to-r from-violet-200 via-fuchsia-300 to-purple-300 bg-clip-text text-transparent",
      cardBorderClass:
        "border-purple-400/70 shadow-[0_0_28px_-8px_rgba(168,85,247,0.65)]",
    };
  }
  if (count >= 10) {
    return {
      tier: 2,
      tierLabel: "Tier II • Sapphire",
      rangeLabel: "10–24 finishes",
      nextThreshold: 25,
      progressPct: Math.min(100, Math.round(((count - 10) / 15) * 100)),
      titleName: "Season Vanguard II",
      titleBadgeClass:
        "bg-gradient-to-r from-sky-600/30 via-blue-500/25 to-cyan-500/25 text-sky-100 border border-sky-300/80 shadow-[0_0_20px_-4px_rgba(56,189,248,0.7)]",
      frameName: "Sapphire Vanguard Halo",
      frameRingClass:
        "border-2 border-sky-300 ring-3 ring-blue-500/50 shadow-[0_0_26px_0px_rgba(56,189,248,0.72)]",
      colorName: "Radiant Sapphire",
      colorPreviewClass:
        "bg-gradient-to-r from-sky-200 via-cyan-300 to-blue-400 bg-clip-text text-transparent",
      cardBorderClass:
        "border-sky-400/65 shadow-[0_0_24px_-8px_rgba(56,189,248,0.6)]",
    };
  }
  return {
    tier: 1,
    tierLabel: "Tier I • Champion",
    rangeLabel: "1–9 finishes",
    nextThreshold: 10,
    progressPct: Math.min(100, Math.round((count / 10) * 100)),
    titleName: "Season Victor I",
    titleBadgeClass:
      "bg-gradient-to-r from-amber-700/35 to-yellow-600/25 text-amber-200 border border-amber-400/75 shadow-[0_0_18px_-4px_rgba(245,158,11,0.65)]",
    frameName: "Champion Bronze-Gold",
    frameRingClass:
      "border-2 border-amber-400 ring-3 ring-orange-500/45 shadow-[0_0_24px_0px_rgba(245,158,11,0.65)]",
    colorName: "Bronze-Gold Champion",
    colorPreviewClass:
      "bg-gradient-to-r from-orange-300 via-amber-300 to-yellow-200 bg-clip-text text-transparent",
    cardBorderClass:
      "border-amber-400/60 shadow-[0_0_22px_-8px_rgba(245,158,11,0.55)]",
  };
}

export interface ExclusiveTrioMeta {
  group: ExclusiveGroup;
  name: string;
  tagline: string;
  unlockCondition: string;
  titleId: string;
  frameId: string;
  nameColorId: string;
  accentBorderClass: string;
  accentBgClass: string;
}

export const EXCLUSIVE_TRIOS: ExclusiveTrioMeta[] = [
  {
    group: "owner",
    name: "Owner Trio",
    tagline: "Royal crimson & forged gold animated prestige aura.",
    unlockCondition: "Exclusive to the Site Owner",
    ...EXCLUSIVE_ITEM_IDS.owner,
    accentBorderClass: "border-rose-400/65 aura-owner-pulse",
    accentBgClass: "bg-gradient-to-br from-rose-950/45 via-slate-950/90 to-amber-950/35",
  },
  {
    group: "admin",
    name: "Admin Trio",
    tagline: "Electric cyan & obsidian moderator identity suite.",
    unlockCondition: "Be an Admin",
    ...EXCLUSIVE_ITEM_IDS.admin,
    accentBorderClass: "border-cyan-400/60 aura-admin-pulse",
    accentBgClass: "bg-gradient-to-br from-cyan-950/35 via-slate-950/90 to-slate-900/90",
  },
  {
    group: "promoter",
    name: "Promoter Trio",
    tagline: "Neon magenta & gold spotlight aesthetic for ambassadors.",
    unlockCondition: "Official Site Promoter",
    ...EXCLUSIVE_ITEM_IDS.promoter,
    accentBorderClass: "border-fuchsia-400/60 aura-promoter-pulse",
    accentBgClass: "bg-gradient-to-br from-fuchsia-950/35 via-slate-950/90 to-amber-950/25",
  },
  {
    group: "top3",
    name: "Evolving Top 3 Season Trio",
    tagline: "Evolving champion cosmetics across 5 apex tiers (up to 100+).",
    unlockCondition:
      "Finish Top 3 in a Weekly Season — Evolves across 5 tiers (up to 100+)",
    ...EXCLUSIVE_ITEM_IDS.top3,
    accentBorderClass:
      "border-amber-400/60 shadow-[0_0_24px_-8px_rgba(251,191,36,0.55)]",
    accentBgClass: "bg-gradient-to-br from-amber-950/30 via-slate-950/90 to-purple-950/25",
  },
  {
    group: "firstTrial",
    name: "First Trial Trio",
    tagline: "Calm frosted-platinum pioneer set. Understated, no aura.",
    unlockCondition: "Join during the First Trial",
    ...EXCLUSIVE_ITEM_IDS.firstTrial,
    accentBorderClass: "",
    accentBgClass: "platinum-pearl-card",
  },
];

const ITEM_MAP = new Map<string, CatalogItem>(
  ITEMS_CATALOG.map((item) => [item.id, item])
);

export function getItemById(id: string | null | undefined): CatalogItem | undefined {
  if (!id) return undefined;
  return ITEM_MAP.get(id);
}

/**
 * Parses an optionally encoded crate cosmetic id (e.g. "title-night-owl::c42",
 * "frame-frost::c100", "color-cyan-pulse::c25") used to transport evolved copy
 * counts on public leaderboard rows without requiring a database schema change.
 */
export function parseEncodedCosmeticId(rawId: string | null | undefined): {
  baseId: string | null;
  encodedCount: number;
} {
  if (!rawId) return { baseId: null, encodedCount: 1 };
  const idx = rawId.indexOf("::c");
  if (idx === -1) return { baseId: rawId, encodedCount: 1 };
  const baseId = rawId.slice(0, idx);
  const parsed = Number.parseInt(rawId.slice(idx + 3), 10);
  const encodedCount =
    Number.isFinite(parsed) && parsed >= 1 ? Math.min(100, parsed) : 1;
  return { baseId: baseId || null, encodedCount };
}

export function encodeCosmeticIdWithCount(
  itemId: string | null | undefined,
  count: number
): string | null {
  if (!itemId) return null;
  const item = getItemById(itemId);
  if (!item || item.exclusive) return itemId;
  const safeCount = Math.min(100, Math.max(1, Math.floor(count)));
  return safeCount > 1 ? `${itemId}::c${safeCount}` : itemId;
}

export const parseEncodedTitleId = parseEncodedCosmeticId;
export const encodeTitleIdWithCount = encodeCosmeticIdWithCount;

/**
 * Resolves a catalog item including dynamic Top 3 tier evolution and optional
 * `::cN` suffix stripping for leaderboard display.
 */
export function resolveCatalogItem(
  id: string | null | undefined,
  top3Finishes: number = 0
): CatalogItem | undefined {
  const { baseId } = parseEncodedCosmeticId(id);
  const base = getItemById(baseId);
  if (!base) return undefined;
  if (base.exclusiveGroup !== "top3") return base;

  const tier = getTop3TierInfo(top3Finishes);
  if (base.slot === "title") {
    return { ...base, name: tier.titleName, badgeClass: tier.titleBadgeClass };
  }
  if (base.slot === "frame") {
    return { ...base, name: tier.frameName, ringClass: tier.frameRingClass };
  }
  return { ...base, name: tier.colorName, previewClass: tier.colorPreviewClass };
}

export function isExclusiveGroupUnlocked(
  group: ExclusiveGroup,
  badges: AccountBadges
): boolean {
  if (group === "owner") return badges.role === "owner";
  if (group === "admin") return badges.role === "admin";
  if (group === "promoter") return badges.isPromoter;
  if (group === "top3") return badges.top3Finishes >= 1;
  if (group === "firstTrial") return badges.isFirstTrial;
  return false;
}

export function isItemUnlocked(
  item: CatalogItem,
  inventory: Record<string, InventoryEntry>,
  badges: AccountBadges = DEFAULT_ACCOUNT_BADGES
): boolean {
  if (item.exclusive && item.exclusiveGroup) {
    return isExclusiveGroupUnlocked(item.exclusiveGroup, badges);
  }
  return Boolean(inventory[item.id]);
}

export function getItemsBySlot(slot: ItemSlot): CatalogItem[] {
  return ITEMS_CATALOG.filter((item) => item.slot === slot);
}

/** Strictly crate-eligible items (excludes all 4 Exclusive Trios) */
export function getCrateItemsBySlot(slot: ItemSlot): CatalogItem[] {
  return ITEMS_CATALOG.filter((item) => !item.exclusive && item.slot === slot);
}

export function getCrateDropPool(rarity: Rarity): CatalogItem[] {
  return ITEMS_CATALOG.filter((item) => !item.exclusive && item.rarity === rarity);
}
