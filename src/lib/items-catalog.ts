import type { CatalogItem, ItemSlot } from "@/types/game";

export const STARTER_ITEM_IDS = {
  titleId: "title-novice",
  frameId: "frame-iron",
  nameColorId: "color-silver",
} as const;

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
];

const ITEM_MAP = new Map<string, CatalogItem>(
  ITEMS_CATALOG.map((item) => [item.id, item])
);

export function getItemById(id: string | null | undefined): CatalogItem | undefined {
  if (!id) return undefined;
  return ITEM_MAP.get(id);
}

export function getItemsBySlot(slot: ItemSlot): CatalogItem[] {
  return ITEMS_CATALOG.filter((item) => item.slot === slot);
}
