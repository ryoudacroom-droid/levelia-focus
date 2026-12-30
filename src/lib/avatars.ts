import { characterFiles, getBaseCharacter, type BaseCharacterId } from "./base-characters";
import type {
  AvatarState,
  GameState,
  StorePricingConfig,
  TopUpPackageId,
} from "@/types/game";

export type AvatarGender = "male" | "female";
export type AvatarTier = "starter" | "shop" | "event" | "admin";
export type AvatarArchetype = "scholar" | "guardian" | "sage";

export interface AvatarPalette {
  cloak: string;
  cloakInner: string;
  trim: string;
  accent: string;
  head: string;
  hijab?: string;
  prop: string;
  glow: string;
}

export interface AvatarCatalogItem {
  id: string;
  gender: AvatarGender;
  archetype: AvatarArchetype;
  nameEn: string;
  nameAr: string;
  roleEn: string;
  roleAr: string;
  tier: AvatarTier;
  palette: AvatarPalette;
  posterUrl?: string;
  baseId?: BaseCharacterId;
  glbUrl?: string;
  /** Optional store package ID for shop avatars purchasable with EGP/USD/Points. */
  packageId?: TopUpPackageId;
  /** Default Focus Points price (overridden live by store_settings.pricing_config). */
  defaultPointsPrice?: number;
  /** Default admin/owner-only flag (live-toggleable by Owner via store_settings.pricing_config). */
  adminOnly?: boolean;
  /** Lock camera rotation to front-facing (yaw = 0) with no drag or auto-spin. */
  lockRotation?: boolean;
  /** Tag anime characters so the Character Drawer can group them under the Anime tab. */
  isAnime?: boolean;
}

export const DEFAULT_AVATAR_ID = "arcane_mage";
export const LEGACY_AVATAR_ID_MAP: Readonly<Record<string, string>> = {
  male_scholar: "arcane_mage",
  male_guardian: "azure_sentinel",
  male_sage: "hooded_mage",
};

export function normalizeAvatarId(id: string | null | undefined): string | null {
  if (!id) return null;
  return Object.hasOwn(LEGACY_AVATAR_ID_MAP, id) ? LEGACY_AVATAR_ID_MAP[id] : id;
}

export const AVATAR_SWITCH_COOLDOWN_MS = 3 * 24 * 60 * 60 * 1000;
export const MAX_BOOST_AURA_TIER = 10;
export const EXP_PER_BOOST_AURA = 1000;

export type AuraSelection = number | null;

export interface BoostAuraMeta {
  tier: number;
  nameEn: string;
  nameAr: string;
  descEn: string;
  descAr: string;
  accentHex: string;
}

export const BOOST_AURAS: readonly BoostAuraMeta[] = [
  { tier: 1, nameEn: "Awakened", nameAr: "شرارة البداية", descEn: "Glowing cyan pedestal ring & rising embers", descAr: "حلقة قاعدة سماوية مضيئة وشرارات صاعدة", accentHex: "#22d3ee" },
  { tier: 2, nameEn: "Focused", nameAr: "تركيز مزدوج", descEn: "Dual counter-rotating blue rings & crystal shards", descAr: "حلقتان زرقاوان متعاكستان وشظايا كريستال", accentHex: "#3b82f6" },
  { tier: 3, nameEn: "Ascended", nameAr: "الارتقاء", descEn: "Indigo & gold aura with spotlight light column", descAr: "هالة نيلية وذهبية مع عمود ضوء سماوي", accentHex: "#818cf8" },
  { tier: 4, nameEn: "Knowledge Keeper", nameAr: "حارس المعرفة", descEn: "Warm gold & sapphire aura with orbiting luminous tome", descAr: "هالة ذهبية وياقوتية مع كتاب مضيء دائر", accentHex: "#fbbf24" },
  { tier: 5, nameEn: "Blue Tempest", nameAr: "الرعد الأزرق", descEn: "Tilted electric-blue orbital arcs & pedestal ripple", descAr: "أقواس طاقة كهربائية مائلة وموجة قاعدة نابضة", accentHex: "#38bdf8" },
  { tier: 6, nameEn: "Solar Lotus", nameAr: "اللوتس الذهبي", descEn: "Radiant amber-gold sacred-geometry lotus halo", descAr: "هالة لوتس هندسية ذهبية مشعّة خلف الشخصية", accentHex: "#f59e0b" },
  { tier: 7, nameEn: "Astral Void", nameAr: "البُعد الكوني", descEn: "Violet & magenta galactic swirl with 3D starfield", descAr: "دوامة مجرية بنفسجية ونجوم ثلاثية الأبعاد", accentHex: "#c084fc" },
  { tier: 8, nameEn: "Polar Star", nameAr: "النجم القطبي", descEn: "Frost-white crystalline halo & floating ice prisms", descAr: "هالة جليدية بلورية ومناشير ثلجية عائمة", accentHex: "#e0f2fe" },
  { tier: 9, nameEn: "Royal Ember", nameAr: "اللهب الملكي", descEn: "Crimson & molten-gold crown halo with dual shockwaves", descAr: "تاج لهب قرمزي وذهبي مع موجات صدمية مزدوجة", accentHex: "#f43f5e" },
  { tier: 10, nameEn: "Mythic Sovereign", nameAr: "الأسطوري", descEn: "Tri-color celestial concentric halos & stardust vortex", descAr: "هالات سماوية ثلاثية الألوان ودوامة غبار نجمي", accentHex: "#fde047" },
];

export function getMaxUnlockedBoostAuraTier(
  boost: number | null | undefined
): number {
  if (typeof boost !== "number" || !Number.isFinite(boost)) return 0;
  return Math.min(MAX_BOOST_AURA_TIER, Math.max(0, Math.floor(boost)));
}

export function getBoostAuraMeta(
  tier: number | null | undefined
): BoostAuraMeta | undefined {
  if (typeof tier !== "number" || !Number.isInteger(tier)) return undefined;
  return BOOST_AURAS.find((a) => a.tier === tier);
}

/**
 * Normalizes a persisted equippedAuraTier value:
 * - `null` / `undefined` / invalid -> `null` (Auto: highest unlocked)
 * - `0` -> `0` (Off / None)
 * - integer `1..MAX_BOOST_AURA_TIER` -> that tier
 */
export function normalizeEquippedAuraTier(raw: unknown): AuraSelection {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== "number" || !Number.isFinite(raw)) return null;
  const floored = Math.floor(raw);
  if (floored >= 0 && floored <= MAX_BOOST_AURA_TIER) {
    return floored;
  }
  return null;
}

export function getEquippedAuraSelection(
  state: Pick<GameState, "avatar">
): AuraSelection {
  return normalizeEquippedAuraTier(state.avatar?.equippedAuraTier);
}

export function isBoostAuraUnlocked(
  boost: number | null | undefined,
  tier: AuraSelection
): boolean {
  if (tier === null || tier === 0) return true;
  if (!Number.isInteger(tier) || tier < 1 || tier > MAX_BOOST_AURA_TIER) {
    return false;
  }
  return getMaxUnlockedBoostAuraTier(boost) >= tier;
}

/**
 * Resolves the effective visual Aura tier (0..10) to render on 3D stages & previews:
 * - Legacy saves (`equippedAuraTier === undefined`) and explicit Auto (`null`): highest unlocked tier
 * - Explicit `0`: hidden (0)
 * - Explicit `1..10`: clamped safely to `maxUnlocked` so locked tiers never render
 */
export function getEffectiveBoostAuraTier(
  state: Pick<GameState, "general" | "avatar">
): number {
  const maxUnlocked = getMaxUnlockedBoostAuraTier(state.general?.boost);
  const selection = getEquippedAuraSelection(state);
  if (selection === null) return maxUnlocked;
  if (selection === 0) return 0;
  return Math.min(selection, maxUnlocked);
}

export function equipBoostAuraState(
  state: GameState,
  targetTier: AuraSelection,
  now: number = Date.now()
): {
  ok: boolean;
  state: GameState;
  reason?: "INVALID_TIER" | "LOCKED" | "ALREADY_EQUIPPED";
  effectiveTier: number;
} {
  const currentEffective = getEffectiveBoostAuraTier(state);

  if (
    targetTier !== null &&
    (typeof targetTier !== "number" ||
      !Number.isInteger(targetTier) ||
      targetTier < 0 ||
      targetTier > MAX_BOOST_AURA_TIER)
  ) {
    return {
      ok: false,
      state,
      reason: "INVALID_TIER",
      effectiveTier: currentEffective,
    };
  }

  if (!isBoostAuraUnlocked(state.general?.boost, targetTier)) {
    return {
      ok: false,
      state,
      reason: "LOCKED",
      effectiveTier: currentEffective,
    };
  }

  const currentSelection = getEquippedAuraSelection(state);
  if (currentSelection === targetTier) {
    return {
      ok: false,
      state,
      reason: "ALREADY_EQUIPPED",
      effectiveTier: currentEffective,
    };
  }

  const currentAvatar = state.avatar ?? createDefaultAvatarState();
  const safeNow = Number.isFinite(now) ? now : Date.now();
  const nextState: GameState = {
    ...state,
    avatar: {
      ...currentAvatar,
      equippedAuraTier: targetTier,
      auraUpdatedAt: safeNow,
    },
  };

  return {
    ok: true,
    state: nextState,
    effectiveTier: getEffectiveBoostAuraTier(nextState),
  };
}

function starter(id: string, baseId: BaseCharacterId, archetype: AvatarArchetype) {
  const hero = getBaseCharacter(baseId)!;
  const files = characterFiles(hero);
  return {
    id, baseId, archetype, gender: hero.gender, tier: "starter" as const,
    nameAr: hero.ar, nameEn: hero.en,
    roleAr: "شخصية أساسية", roleEn: "Base character",
    glbUrl: files.model, posterUrl: files.poster,
  };
}

export const AVATAR_CATALOG: readonly AvatarCatalogItem[] = [
  {
    ...starter("arcane_mage", "mage-male", "sage"),
    palette: {
      cloak: "#3b2e5e",
      cloakInner: "#1e1633",
      trim: "#c084fc",
      accent: "#e9d5ff",
      head: "#e3bea0",
      prop: "#c084fc",
      glow: "#a855f7",
    },
  },
  {
    ...starter("azure_sentinel", "knight-male", "guardian"),
    palette: {
      cloak: "#1d4ed8",
      cloakInner: "#172554",
      trim: "#93c5fd",
      accent: "#e2e8f0",
      head: "#e3bea0",
      prop: "#38bdf8",
      glow: "#3b82f6",
    },
  },
  {
    ...starter("hooded_mage", "hunter-male", "scholar"),
    palette: {
      cloak: "#334155",
      cloakInner: "#0f172a",
      trim: "#2dd4bf",
      accent: "#99f6e4",
      head: "#e3bea0",
      prop: "#2dd4bf",
      glow: "#14b8a6",
    },
  },
  {
    ...starter("female_scholar", "hunter-female", "scholar"),
    palette: {
      cloak: "#45476e",
      cloakInner: "#363a5c",
      trim: "#bfa673",
      accent: "#d6bf8a",
      head: "#e3bea0",
      hijab: "#655e8a",
      prop: "#bfa673",
      glow: "#fbbf24",
    },
  },
  {
    ...starter("female_guardian", "knight-female", "guardian"),
    palette: {
      cloak: "#2f4f5e",
      cloakInner: "#253c4a",
      trim: "#9ab8c2",
      accent: "#cbd5e1",
      head: "#e3bea0",
      hijab: "#3d6370",
      prop: "#9ab8c2",
      glow: "#22d3ee",
    },
  },
  {
    ...starter("female_sage", "mage-female", "sage"),
    palette: {
      cloak: "#4d4066",
      cloakInner: "#3b3252",
      trim: "#bfa673",
      accent: "#e9d5ff",
      head: "#e3bea0",
      hijab: "#705b7d",
      prop: "#bfa673",
      glow: "#f59e0b",
    },
  },
  // Exclusive Shop 3D Avatars (unlockable with Focus Points or Store purchase)
  {
    id: "formal_girl",
    gender: "female",
    archetype: "scholar",
    nameEn: "Formal Girl",
    nameAr: "الفتاة الرسمية",
    roleEn: "Modest formal blazer & pleated skirt · Gold brooch",
    roleAr: "إطلالة رسمية محتشمة وتنورة طويلة · دبوس ذهبي",
    tier: "shop",
    glbUrl: "/models/formal_girl.glb",
    packageId: "avatar_formal_girl",
    defaultPointsPrice: 2500,
    palette: {
      cloak: "#252938",
      cloakInner: "#1d202e",
      trim: "#d4af6a",
      accent: "#f1f5f9",
      head: "#e3bea0",
      hijab: "#382c2a",
      prop: "#d4af6a",
      glow: "#d4af6a",
    },
  },
  {
    id: "cyber_runner",
    gender: "male",
    archetype: "guardian",
    nameEn: "Cyber Runner",
    nameAr: "سايبر رانر",
    roleEn: "Neon-green cyberpunk hoodie · Cargo pants",
    roleAr: "سترة سايبر سوداء بلمسات نيون خضراء",
    tier: "shop",
    glbUrl: "/models/cyber_runner.glb",
    packageId: "avatar_cyber_runner",
    defaultPointsPrice: 3000,
    palette: {
      cloak: "#1f2026",
      cloakInner: "#5c5e66",
      trim: "#39ff14",
      accent: "#22d3ee",
      head: "#e3bea0",
      prop: "#39ff14",
      glow: "#39ff14",
    },
  },
  {
    id: "sung_jinwoo",
    gender: "male",
    isAnime: true,
    archetype: "guardian",
    nameEn: "Sung Jinwoo",
    nameAr: "سونغ جينوو",
    roleEn: "Billowing shadow coat · Venom dagger & cyan flame",
    roleAr: "معطف الظل المنسدل · خنجر السم ولهب سماوي",
    tier: "shop",
    glbUrl: "/models/sung_jinwoo.glb",
    packageId: "avatar_sung_jinwoo",
    defaultPointsPrice: 4500,
    palette: {
      cloak: "#1f2940",
      cloakInner: "#131a2b",
      trim: "#22d3ee",
      accent: "#dc2626",
      head: "#e3bea0",
      prop: "#dc2626",
      glow: "#0ea5e9",
    },
  },
  {
    id: "yamato_hybrid",
    gender: "female",
    isAnime: true,
    archetype: "guardian",
    nameEn: "Yamato",
    nameAr: "ياماتو",
    roleEn: "Ice-flame halo & crimson hakama · Kanabo club",
    roleAr: "هالة الجليد وهاكاما قرمزية · هراوة كانابو",
    tier: "shop",
    glbUrl: "/models/yamato_hybrid.glb",
    packageId: "avatar_yamato_hybrid",
    defaultPointsPrice: 5000,
    palette: {
      cloak: "#d4202a",
      cloakInner: "#f1f5f9",
      trim: "#38bdf8",
      accent: "#a855f7",
      head: "#f8fafc",
      hijab: "#f1f5f9",
      prop: "#38bdf8",
      glow: "#38bdf8",
    },
  },
  {
    id: "kaido_hybrid",
    gender: "male",
    isAnime: true,
    archetype: "sage",
    nameEn: "Kaido",
    nameAr: "كايدو",
    roleEn: "Azure dragon hybrid · Feathered cloak & Kanabo",
    roleAr: "تنين أزرق مهيب · عباءة ريش وهراوة كانابو",
    tier: "shop",
    glbUrl: "/models/kaido_hybrid.glb",
    packageId: "avatar_kaido_hybrid",
    defaultPointsPrice: 6000,
    palette: {
      cloak: "#2a2845",
      cloakInner: "#6d88b5",
      trim: "#eab308",
      accent: "#7e22ce",
      head: "#7c96c2",
      prop: "#eab308",
      glow: "#7e22ce",
    },
  },
  // Shop 3D Avatar — Owen (publicly purchasable for 4,500 Focus Points)
  {
    id: "character_01",
    gender: "male",
    archetype: "guardian",
    nameEn: "Owen",
    nameAr: "أوين",
    roleEn: "Custom 3D avatar · Focus Points Shop",
    roleAr: "شخصية 3D مميزة · متجر نقاط التركيز",
    tier: "shop",
    glbUrl: "/models/character_01.glb",
    packageId: "avatar_character_01",
    defaultPointsPrice: 4500,
    palette: {
      cloak: "#1f2436",
      cloakInner: "#121521",
      trim: "#f59e0b",
      accent: "#fb7185",
      head: "#e3bea0",
      prop: "#f59e0b",
      glow: "#f43f5e",
    },
  },
  // Shop 3D Avatar (2,500 Focus Points or direct purchase)
  {
    id: "kaito",
    gender: "male",
    archetype: "guardian",
    nameEn: "Kaito",
    nameAr: "كايتو",
    roleEn: "Exclusive custom 3D avatar · 2,500 pts or Store",
    roleAr: "مجسم 3D حصري · 2,500 نقطة أو شراء مباشر",
    tier: "shop",
    glbUrl: "/models/kaito.glb",
    packageId: "avatar_kaito",
    defaultPointsPrice: 2500,
    palette: {
      cloak: "#1e293b",
      cloakInner: "#0f172a",
      trim: "#38bdf8",
      accent: "#7dd3fc",
      head: "#e3bea0",
      prop: "#38bdf8",
      glow: "#38bdf8",
    },
  },
  // 14 Shop 3D Avatars (arcane_mage, azure_sentinel, hooded_mage promoted to free male starters)
  {
    id: "flower_girl",
    gender: "female",
    archetype: "scholar",
    nameEn: "Flower Girl",
    nameAr: "فتاة الزهور",
    roleEn: "Soft pastel floral dress · Gentle aura",
    roleAr: "إطلالة ربيعية ناعمة بألوان الباستيل",
    tier: "shop",
    glbUrl: "/models/flower_girl.glb",
    packageId: "avatar_flower_girl",
    defaultPointsPrice: 2000,
    palette: { cloak: "#ec4899", cloakInner: "#831843", trim: "#fbcfe8", accent: "#fde68a", head: "#e3bea0", hijab: "#9d174d", prop: "#f9a8d4", glow: "#f472b6" },
  },
  {
    id: "royal_butler",
    gender: "female",
    archetype: "sage",
    nameEn: "Royal Butler",
    nameAr: "النادل الملكي",
    roleEn: "Crisp dark tailcoat · Silver lapel elegance",
    roleAr: "معطف رسمي ملكي داكن بأناقة فضية",
    tier: "shop",
    glbUrl: "/models/royal_butler.glb",
    packageId: "avatar_royal_butler",
    defaultPointsPrice: 2200,
    palette: { cloak: "#18181b", cloakInner: "#09090b", trim: "#e4e4e7", accent: "#fbbf24", head: "#e3bea0", prop: "#e4e4e7", glow: "#94a3b8" },
  },
  {
    id: "hinata",
    gender: "female",
    isAnime: true,
    archetype: "guardian",
    nameEn: "Hinata",
    nameAr: "هيناتا",
    roleEn: "Lavender & indigo ninja attire · Calm resolve",
    roleAr: "إطلالة نينجا بنفسجية هادئة",
    tier: "shop",
    glbUrl: "/models/hinata.glb",
    packageId: "avatar_hinata",
    defaultPointsPrice: 2500,
    palette: { cloak: "#4f46e5", cloakInner: "#1e1b4b", trim: "#c4b5fd", accent: "#e9d5ff", head: "#e3bea0", hijab: "#312e81", prop: "#a78bfa", glow: "#818cf8" },
  },
  {
    id: "rem",
    gender: "female",
    isAnime: true,
    archetype: "scholar",
    nameEn: "Rem",
    nameAr: "ريم",
    roleEn: "Classic sky-blue & white attire · Loyal spirit",
    roleAr: "إطلالة سماوية وبيضاء أنيقة",
    tier: "shop",
    glbUrl: "/models/rem.glb",
    packageId: "avatar_rem",
    defaultPointsPrice: 2500,
    palette: { cloak: "#0284c7", cloakInner: "#0c4a6e", trim: "#f8fafc", accent: "#7dd3fc", head: "#e3bea0", hijab: "#0369a1", prop: "#38bdf8", glow: "#38bdf8" },
  },
  {
    id: "mikasa_ackerman",
    gender: "female",
    isAnime: true,
    archetype: "guardian",
    nameEn: "Mikasa Ackerman",
    nameAr: "ميكاسا أكرمان",
    roleEn: "Scout jacket & crimson scarf · Unbreakable focus",
    roleAr: "سترة الاستطلاع والوشاح القرمزي",
    tier: "shop",
    glbUrl: "/models/mikasa_ackerman.glb",
    packageId: "avatar_mikasa_ackerman",
    defaultPointsPrice: 2800,
    palette: { cloak: "#78350f", cloakInner: "#27272a", trim: "#dc2626", accent: "#f8fafc", head: "#e3bea0", hijab: "#991b1b", prop: "#dc2626", glow: "#ef4444" },
  },
  {
    id: "violet_evergarden",
    gender: "female",
    isAnime: true,
    archetype: "sage",
    nameEn: "Violet Evergarden",
    nameAr: "فايوليت إيفرغاردن",
    roleEn: "Royal blue coat & golden brooch · Graceful letter",
    roleAr: "معطف أزرق ملكي وبروش زمردي ذهبي",
    tier: "shop",
    glbUrl: "/models/violet_evergarden.glb",
    packageId: "avatar_violet_evergarden",
    defaultPointsPrice: 2800,
    palette: { cloak: "#1e3a8a", cloakInner: "#172554", trim: "#fbbf24", accent: "#10b981", head: "#e3bea0", hijab: "#1d4ed8", prop: "#10b981", glow: "#38bdf8" },
  },
  {
    id: "yor_forger",
    gender: "female",
    isAnime: true,
    archetype: "guardian",
    nameEn: "Yor Forger",
    nameAr: "يور فورجر",
    roleEn: "Crimson & obsidian elegance · Front view showcase",
    roleAr: "أناقة قرمزية وسوداء · عرض أمامي ثابت",
    tier: "shop",
    lockRotation: true,
    glbUrl: "/models/yor_forger.glb",
    packageId: "avatar_yor_forger",
    defaultPointsPrice: 3000,
    palette: { cloak: "#18181b", cloakInner: "#7f1d1d", trim: "#ef4444", accent: "#fbbf24", head: "#e3bea0", hijab: "#09090b", prop: "#ef4444", glow: "#f43f5e" },
  },
  {
    id: "captain_america",
    gender: "male",
    archetype: "guardian",
    nameEn: "Captain America",
    nameAr: "كابتن أمريكا",
    roleEn: "Star-spangled tactical suit · Shield bearer",
    roleAr: "بدلة تكتيكية زرقاء بحامل الدرع",
    tier: "shop",
    glbUrl: "/models/captain_america.glb?v=2",
    packageId: "avatar_captain_america",
    defaultPointsPrice: 3200,
    palette: { cloak: "#1e40af", cloakInner: "#172554", trim: "#ef4444", accent: "#f8fafc", head: "#e3bea0", prop: "#ef4444", glow: "#3b82f6" },
  },
  {
    id: "loki",
    gender: "male",
    archetype: "sage",
    nameEn: "Loki",
    nameAr: "لوكي",
    roleEn: "Emerald & gold horned regalia · Master tactician",
    roleAr: "رداء زمردي وذهبي ملكي · داهية التخطيط",
    tier: "shop",
    glbUrl: "/models/loki.glb?v=2",
    packageId: "avatar_loki",
    defaultPointsPrice: 3500,
    palette: { cloak: "#065f46", cloakInner: "#022c22", trim: "#fbbf24", accent: "#34d399", head: "#e3bea0", prop: "#fbbf24", glow: "#10b981" },
  },
  {
    id: "spider_man",
    gender: "male",
    archetype: "guardian",
    nameEn: "Spider-Man",
    nameAr: "سبايدرمان",
    roleEn: "Crimson & cobalt acrobatic suit · Heroic spirit",
    roleAr: "بدلة حمراء وزرقاء بطولية",
    tier: "shop",
    glbUrl: "/models/spider_man.glb?v=2",
    packageId: "avatar_spider_man",
    defaultPointsPrice: 3800,
    palette: { cloak: "#dc2626", cloakInner: "#1e3a8a", trim: "#38bdf8", accent: "#f8fafc", head: "#dc2626", prop: "#ef4444", glow: "#ef4444" },
  },
  {
    id: "naruto_sage_mode",
    gender: "male",
    isAnime: true,
    archetype: "sage",
    nameEn: "Naruto Sage Mode",
    nameAr: "ناروتو طور الناسك",
    roleEn: "Crimson & black sage cloak · Golden aura",
    roleAr: "عباءة الناسك القرمزية والسوداء",
    tier: "shop",
    glbUrl: "/models/naruto_sage_mode.glb?v=2",
    packageId: "avatar_naruto_sage_mode",
    defaultPointsPrice: 4000,
    palette: { cloak: "#b91c1c", cloakInner: "#18181b", trim: "#f59e0b", accent: "#fde047", head: "#e3bea0", prop: "#f59e0b", glow: "#f59e0b" },
  },
  {
    id: "sasuke_uchiha",
    gender: "male",
    isAnime: true,
    archetype: "guardian",
    nameEn: "Sasuke Uchiha",
    nameAr: "ساسكي أوتشيها",
    roleEn: "Indigo rope cloak · Lightning-sharp discipline",
    roleAr: "رداء نيلي داكن بحزام بنفسجي وعزيمة حادة",
    tier: "shop",
    glbUrl: "/models/sasuke_uchiha.glb?v=2",
    packageId: "avatar_sasuke_uchiha",
    defaultPointsPrice: 4000,
    palette: { cloak: "#312e81", cloakInner: "#0f172a", trim: "#a855f7", accent: "#38bdf8", head: "#e3bea0", prop: "#818cf8", glow: "#a855f7" },
  },
  {
    id: "madara_uchiha",
    gender: "male",
    isAnime: true,
    archetype: "sage",
    nameEn: "Madara Uchiha",
    nameAr: "مادارا أوتشيها",
    roleEn: "Legendary crimson battle armor · Absolute command",
    roleAr: "درع المعركة القرمزي الأسطوري",
    tier: "shop",
    glbUrl: "/models/madara_uchiha.glb?v=2",
    packageId: "avatar_madara_uchiha",
    defaultPointsPrice: 4500,
    palette: { cloak: "#7f1d1d", cloakInner: "#18181b", trim: "#f8fafc", accent: "#ef4444", head: "#e3bea0", prop: "#dc2626", glow: "#ef4444" },
  },
  {
    id: "luffy_gear_5",
    gender: "male",
    isAnime: true,
    archetype: "sage",
    nameEn: "Luffy Gear 5",
    nameAr: "لوفي جير 5",
    roleEn: "Cloud-white mythic form · Joyful peak power",
    roleAr: "الطاقة السحابية البيضاء الأسطورية",
    tier: "shop",
    glbUrl: "/models/luffy_gear_5.glb?v=2",
    packageId: "avatar_luffy_gear_5",
    defaultPointsPrice: 5000,
    palette: { cloak: "#f8fafc", cloakInner: "#cbd5e1", trim: "#c084fc", accent: "#fde047", head: "#f8fafc", prop: "#e879f9", glow: "#e879f9" },
  },
];

const AVATAR_MAP = new Map<string, AvatarCatalogItem>(
  AVATAR_CATALOG.map((item) => [item.id, item])
);

export function avatarPoster(id: string | null | undefined) {
  const item = getAvatarById(id);
  return item.posterUrl ?? "/thumbnails/" + item.id + ".webp";
}

// The old catalog classified hooded_mage as female despite its historical
// male_sage alias. Never silently assign the new male hunter to that save.
export function needsStarterChoice(avatar?: AvatarState): boolean {
  const id = normalizeAvatarId(avatar?.selectedId);
  return Boolean(id && (!AVATAR_MAP.has(id) || (id === "hooded_mage" && avatar?.starterRoster !== 2)));
}

export function createDefaultAvatarState(): AvatarState {
  return {
    selectedId: null,
    hasPickedInitial: false,
    lastChangedAt: null,
    lockedFreeAvatarId: null,
    freeAvatarCooldownUntil: null,
    ownedIds: [],
    lowPowerMode: false,
  };
}

export function isFreeAvatar(item: AvatarCatalogItem): boolean {
  return item.tier === "starter";
}

function resolveFreeCooldownFields(
  avatar: AvatarState | undefined
): { lockedFreeAvatarId: string | null; cooldownUntil: number | null } {
  if (!avatar) {
    return { lockedFreeAvatarId: null, cooldownUntil: null };
  }
  const hasExplicitUntil = avatar.freeAvatarCooldownUntil !== undefined;
  const explicitUntil =
    typeof avatar.freeAvatarCooldownUntil === "number" &&
    Number.isFinite(avatar.freeAvatarCooldownUntil) &&
    avatar.freeAvatarCooldownUntil > 0
      ? avatar.freeAvatarCooldownUntil
      : null;

  const hasExplicitLocked = avatar.lockedFreeAvatarId !== undefined;
  const explicitLocked = normalizeAvatarId(avatar.lockedFreeAvatarId);

  if (hasExplicitUntil || hasExplicitLocked) {
    return {
      lockedFreeAvatarId: explicitLocked,
      cooldownUntil: explicitUntil,
    };
  }

  // Legacy migration fallback (before Phase 2 explicit fields existed):
  // derive 3-day lock from lastChangedAt if selected avatar is a starter.
  if (
    avatar.hasPickedInitial &&
    typeof avatar.lastChangedAt === "number" &&
    Number.isFinite(avatar.lastChangedAt) &&
    avatar.lastChangedAt > 0
  ) {
    const selectedItem = avatar.selectedId ? AVATAR_MAP.get(normalizeAvatarId(avatar.selectedId) ?? "") : undefined;
    return {
      lockedFreeAvatarId: selectedItem && isFreeAvatar(selectedItem) ? selectedItem.id : null,
      cooldownUntil: avatar.lastChangedAt + AVATAR_SWITCH_COOLDOWN_MS,
    };
  }

  return { lockedFreeAvatarId: null, cooldownUntil: null };
}

export function getAvatarById(
  id: string | null | undefined
): AvatarCatalogItem {
  const normalized = normalizeAvatarId(id);
  if (normalized) {
    const found = AVATAR_MAP.get(normalized);
    if (found) return found;
  }
  return AVATAR_MAP.get(DEFAULT_AVATAR_ID)!;
}

export function isAvatarAdminOnly(
  item: AvatarCatalogItem,
  pricing?: StorePricingConfig
): boolean {
  if (item.packageId && pricing?.[item.packageId]?.adminOnly !== undefined) {
    return Boolean(pricing[item.packageId].adminOnly);
  }
  return Boolean(item.adminOnly || item.tier === "admin");
}

// Never persist this projection. Save/import data may contain historical
// claims, but only a response for the active account authorizes paid items.
export type AvatarAccess = { uid: string; items: readonly string[] };
export function visibleAvatar(avatar: AvatarState | undefined, uid: string | null, access: AvatarAccess | null): AvatarState {
  const raw = avatar ?? createDefaultAvatarState();
  const ownedIds = uid && access?.uid === uid ? [...access.items] : [];
  const selected = getAvatarById(raw.selectedId);
  return {
    ...raw, ownedIds,
    selectedId: isFreeAvatar(selected) || ownedIds.includes(selected.id)
      ? raw.selectedId : DEFAULT_AVATAR_ID,
  };
}

export function isAvatarUnlocked(
  avatar: AvatarState | undefined,
  id: string,
  options?: { isAdminOrOwner?: boolean; pricing?: StorePricingConfig }
): boolean {
  const normalized = normalizeAvatarId(id) ?? id;
  const item = AVATAR_MAP.get(normalized);
  if (!item) return false;
  if (isAvatarAdminOnly(item, options?.pricing)) {
    return Boolean(options?.isAdminOrOwner);
  }
  if (item.tier === "starter") return true;
  return Boolean(avatar?.ownedIds?.includes(normalized));
}

export function getAvatarSwitchCooldownStatus(
  avatar: AvatarState | undefined,
  now: number = Date.now()
): {
  canSwitch: boolean;
  isFirstPick: boolean;
  remainingMs: number;
  nextAllowedAt: number | null;
  lockedFreeAvatarId: string | null;
} {
  if (!avatar || !avatar.hasPickedInitial || needsStarterChoice(avatar)) {
    return {
      canSwitch: true,
      isFirstPick: true,
      remainingMs: 0,
      nextAllowedAt: null,
      lockedFreeAvatarId: null,
    };
  }
  const { lockedFreeAvatarId, cooldownUntil } = resolveFreeCooldownFields(avatar);
  if (!cooldownUntil || cooldownUntil <= now) {
    return {
      canSwitch: true,
      isFirstPick: false,
      remainingMs: 0,
      nextAllowedAt: null,
      lockedFreeAvatarId,
    };
  }
  const remainingMs = Math.max(0, cooldownUntil - now);
  return {
    canSwitch: remainingMs === 0,
    isFirstPick: false,
    remainingMs,
    nextAllowedAt: cooldownUntil,
    lockedFreeAvatarId,
  };
}

export interface AvatarEquipEligibility {
  canEquip: boolean;
  reason?: "NOT_FOUND" | "LOCKED" | "SAME_AVATAR" | "COOLDOWN";
  isFreeAvatar: boolean;
  /** True when equipping this free avatar starts a fresh 3-day cooldown */
  startsCooldown: boolean;
  remainingMs: number;
  nextAllowedAt: number | null;
  lockedFreeAvatarId: string | null;
}

/**
 * Authoritative equip eligibility check enforcing:
 * 1. Focus Points / Paid / Admin avatars: ALWAYS equippable immediately; never modify free cooldown.
 * 2. Free avatar with NO active cooldown: equippable immediately; starts 3-day lock on selected avatar.
 * 3. Free avatar WHILE cooldown is active:
 *    - target === lockedFreeAvatarId -> ALLOWED immediately (does NOT extend/reset lock).
 *    - target !== lockedFreeAvatarId -> BLOCKED until cooldown expires.
 */
export function getAvatarEquipEligibility(
  avatar: AvatarState | undefined,
  rawAvatarId: string,
  now: number = Date.now(),
  options?: { isAdminOrOwner?: boolean; pricing?: StorePricingConfig }
): AvatarEquipEligibility {
  const avatarId = normalizeAvatarId(rawAvatarId) ?? rawAvatarId;
  const item = AVATAR_MAP.get(avatarId);
  const { lockedFreeAvatarId, cooldownUntil } = resolveFreeCooldownFields(avatar);
  const activeUntil = cooldownUntil && cooldownUntil > now ? cooldownUntil : null;
  const remainingMs = activeUntil ? Math.max(0, activeUntil - now) : 0;

  if (!item) {
    return {
      canEquip: false,
      reason: "NOT_FOUND",
      isFreeAvatar: false,
      startsCooldown: false,
      remainingMs,
      nextAllowedAt: activeUntil,
      lockedFreeAvatarId,
    };
  }

  const free = isFreeAvatar(item);

  if (!isAvatarUnlocked(avatar, avatarId, options)) {
    return {
      canEquip: false,
      reason: "LOCKED",
      isFreeAvatar: free,
      startsCooldown: false,
      remainingMs,
      nextAllowedAt: activeUntil,
      lockedFreeAvatarId,
    };
  }

  if (free && needsStarterChoice(avatar)) {
    return { canEquip: true, isFreeAvatar: true, startsCooldown: true,
      remainingMs: 0, nextAllowedAt: null, lockedFreeAvatarId: null };
  }

  const currentSelected = normalizeAvatarId(avatar?.selectedId);
  if (avatar?.hasPickedInitial && currentSelected === avatarId) {
    return {
      canEquip: false,
      reason: "SAME_AVATAR",
      isFreeAvatar: free,
      startsCooldown: false,
      remainingMs,
      nextAllowedAt: activeUntil,
      lockedFreeAvatarId,
    };
  }

  // Rule 1: Focus Points / Paid / Admin avatars are ALWAYS immediately equippable
  if (!free) {
    return {
      canEquip: true,
      isFreeAvatar: false,
      startsCooldown: false,
      remainingMs: 0,
      nextAllowedAt: activeUntil,
      lockedFreeAvatarId,
    };
  }

  // Rule 2: Free avatar when NO cooldown is active -> allowed & starts 3-day cooldown
  if (!activeUntil) {
    return {
      canEquip: true,
      isFreeAvatar: true,
      startsCooldown: true,
      remainingMs: 0,
      nextAllowedAt: null,
      lockedFreeAvatarId,
    };
  }

  // Rule 3a: Returning to the locked free avatar during active cooldown -> ALLOWED without resetting lock
  if (lockedFreeAvatarId && avatarId === lockedFreeAvatarId) {
    return {
      canEquip: true,
      isFreeAvatar: true,
      startsCooldown: false,
      remainingMs: 0,
      nextAllowedAt: activeUntil,
      lockedFreeAvatarId,
    };
  }

  // Rule 3b: Different free avatar while cooldown is active -> BLOCKED
  return {
    canEquip: false,
    reason: "COOLDOWN",
    isFreeAvatar: true,
    startsCooldown: false,
    remainingMs,
    nextAllowedAt: activeUntil,
    lockedFreeAvatarId,
  };
}

export function formatAvatarCooldown(
  remainingMs: number,
  isAr: boolean
): string {
  const totalSec = Math.max(0, Math.ceil(remainingMs / 1000));
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  if (isAr) {
    if (days > 0) return `${days}ي ${hours}س`;
    if (hours > 0) return `${hours}س ${minutes}د`;
    return `${Math.max(1, minutes)}د`;
  }
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${Math.max(1, minutes)}m`;
}

export function selectAvatarState(
  state: GameState,
  rawAvatarId: string,
  now: number = Date.now(),
  options?: { isAdminOrOwner?: boolean; pricing?: StorePricingConfig }
): {
  ok: boolean;
  state: GameState;
  reason?: "NOT_FOUND" | "LOCKED" | "SAME_AVATAR" | "COOLDOWN";
  remainingMs?: number;
  lockedFreeAvatarId?: string | null;
} {
  const avatarId = normalizeAvatarId(rawAvatarId) ?? rawAvatarId;
  const item = AVATAR_MAP.get(avatarId);
  if (!item) {
    return { ok: false, state, reason: "NOT_FOUND" };
  }
  const current = state.avatar ?? createDefaultAvatarState();
  const { lockedFreeAvatarId, cooldownUntil } = resolveFreeCooldownFields(current);

  const elig = getAvatarEquipEligibility(current, avatarId, now, options);
  if (!elig.canEquip) {
    return {
      ok: false,
      state,
      reason: elig.reason,
      remainingMs: elig.remainingMs,
      lockedFreeAvatarId: elig.lockedFreeAvatarId,
    };
  }

  // Rule 1: Focus Points / Paid / Admin avatars NEVER touch free cooldown fields
  if (!isFreeAvatar(item)) {
    return {
      ok: true,
      state: {
        ...state,
        avatar: {
          ...current,
          selectedId: avatarId,
          hasPickedInitial: true,
          lockedFreeAvatarId: lockedFreeAvatarId,
          freeAvatarCooldownUntil: cooldownUntil,
          lastChangedAt: now,
        },
      },
    };
  }

  // Rule 2: Free avatar when NO cooldown is active -> start 3-day lock on this free avatar
  if (elig.startsCooldown) {
    return {
      ok: true,
      state: {
        ...state,
        avatar: {
          ...current,
          selectedId: avatarId,
          starterRoster: 2,
          hasPickedInitial: true,
          lockedFreeAvatarId: avatarId,
          freeAvatarCooldownUntil: now + AVATAR_SWITCH_COOLDOWN_MS,
          lastChangedAt: now,
        },
      },
    };
  }

  // Rule 3a: Returning to lockedFreeAvatarId during active cooldown -> preserve lock unchanged
  return {
    ok: true,
    state: {
      ...state,
      avatar: {
        ...current,
        selectedId: avatarId,
        starterRoster: 2,
        hasPickedInitial: true,
        lockedFreeAvatarId: lockedFreeAvatarId,
        freeAvatarCooldownUntil: cooldownUntil,
        lastChangedAt: current.lastChangedAt ?? now,
      },
    },
  };
}

export function toggleAvatarLowPowerState(
  state: GameState,
  enabled?: boolean
): GameState {
  const current = state.avatar ?? createDefaultAvatarState();
  const nextVal = typeof enabled === "boolean" ? enabled : !current.lowPowerMode;
  return {
    ...state,
    avatar: {
      ...current,
      lowPowerMode: nextVal,
    },
  };
}

export function purchaseAvatarWithPointsState(
  state: GameState,
  avatarId: string,
  pointsCost: number,
  options?: { pricing?: StorePricingConfig }
): {
  ok: boolean;
  state: GameState;
  reason?:
    | "NOT_FOUND"
    | "ADMIN_ONLY"
    | "ALREADY_OWNED"
    | "INSUFFICIENT_POINTS"
    | "INVALID_PRICE";
} {
  const item = AVATAR_MAP.get(avatarId);
  if (!item) return { ok: false, state, reason: "NOT_FOUND" };

  if (isAvatarAdminOnly(item, options?.pricing)) {
    return { ok: false, state, reason: "ADMIN_ONLY" };
  }

  const current = state.avatar ?? createDefaultAvatarState();
  if (isAvatarUnlocked(current, avatarId, options)) {
    return { ok: false, state, reason: "ALREADY_OWNED" };
  }

  const cost = Math.floor(pointsCost);
  if (!Number.isFinite(cost) || cost <= 0) {
    return { ok: false, state, reason: "INVALID_PRICE" };
  }

  const balance = Math.max(0, Math.floor(state.focusPoints ?? 0));
  if (balance < cost) {
    return { ok: false, state, reason: "INSUFFICIENT_POINTS" };
  }

  const nextOwned = current.ownedIds.includes(avatarId)
    ? current.ownedIds
    : [...current.ownedIds, avatarId];

  return {
    ok: true,
    state: {
      ...state,
      focusPoints: balance - cost,
      focusPointsSpent: Math.max(0, Math.floor(state.focusPointsSpent ?? 0)) + cost,
      avatar: {
        ...current,
        ownedIds: nextOwned,
      },
    },
  };
}
