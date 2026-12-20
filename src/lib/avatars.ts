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
  /** Optional future cartoon/event .glb URL (procedural low-poly used when omitted). */
  glbUrl?: string;
  /** Optional store package ID for shop avatars purchasable with EGP/USD/Points. */
  packageId?: TopUpPackageId;
  /** Default Focus Points price (overridden live by store_settings.pricing_config). */
  defaultPointsPrice?: number;
  /** Default admin/owner-only flag (live-toggleable by Owner via store_settings.pricing_config). */
  adminOnly?: boolean;
  /** Lock camera rotation to front-facing (yaw = 0) with no drag or auto-spin. */
  lockRotation?: boolean;
}

export const DEFAULT_AVATAR_ID = "male_scholar";
export const AVATAR_SWITCH_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;
export const MAX_BOOST_AURA_TIER = 10;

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

export const AVATAR_CATALOG: readonly AvatarCatalogItem[] = [
  // Male Starters (unlocked by default)
  {
    id: "male_scholar",
    gender: "male",
    archetype: "scholar",
    nameEn: "The Scholar",
    nameAr: "الباحث",
    roleEn: "Layered indigo scholar coat · Cyan clasp",
    roleAr: "معطف الباحث النيلي المتدرج · مشبك سماوي",
    tier: "starter",
    glbUrl: "/models/male_scholar.glb",
    palette: {
      cloak: "#3e3f63",
      cloakInner: "#3b5073",
      trim: "#6aa0bd",
      accent: "#7ec0d8",
      head: "#e3bea0",
      prop: "#6aa0bd",
      glow: "#38bdf8",
    },
  },
  {
    id: "male_guardian",
    gender: "male",
    archetype: "guardian",
    nameEn: "Focus Knight",
    nameAr: "فارس التركيز",
    roleEn: "Navy layered mantle · Geometric pauldrons",
    roleAr: "رداء كحلي متدرج · أكتاف هندسية فضية",
    tier: "starter",
    glbUrl: "/models/male_guardian.glb",
    palette: {
      cloak: "#303752",
      cloakInner: "#22283d",
      trim: "#a0aab8",
      accent: "#438591",
      head: "#e3bea0",
      prop: "#438591",
      glow: "#2dd4bf",
    },
  },
  {
    id: "male_sage",
    gender: "male",
    archetype: "sage",
    nameEn: "Knowledge Sage",
    nameAr: "حارس المعرفة",
    roleEn: "Charcoal & gold scholarly coat · Geometric trim",
    roleAr: "معطف فحمي مزخرف بالذهبي · حواف هندسية",
    tier: "starter",
    glbUrl: "/models/male_sage.glb",
    palette: {
      cloak: "#424146",
      cloakInner: "#242328",
      trim: "#b89f64",
      accent: "#cfb574",
      head: "#e3bea0",
      prop: "#b89f64",
      glow: "#fbbf24",
    },
  },
  // Female Starters (unlocked by default — full modest hijab + wide A-line abaya/cloak, zero contours)
  {
    id: "female_scholar",
    gender: "female",
    archetype: "scholar",
    nameEn: "The Scholar",
    nameAr: "الباحثة",
    roleEn: "Modest indigo hijab & flowing abaya · Gold trim",
    roleAr: "حجاب نيلي ساتر وعباءة واسعة · حواف ذهبية",
    tier: "starter",
    glbUrl: "/models/female_scholar.glb",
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
    id: "female_guardian",
    gender: "female",
    archetype: "guardian",
    nameEn: "Focus Guardian",
    nameAr: "حارسة التركيز",
    roleEn: "Modest deep-teal hijab & draped abaya · Silver-cyan trim",
    roleAr: "حجاب فيروزي داكن وعباءة متدرجة · حواف فضية",
    tier: "starter",
    glbUrl: "/models/female_guardian.glb",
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
    id: "female_sage",
    gender: "female",
    archetype: "sage",
    nameEn: "Knowledge Sage",
    nameAr: "حارسة المعرفة",
    roleEn: "Modest plum-mauve hijab & gold abaya · Flowing cape",
    roleAr: "حجاب بنفسجي هادئ وعباءة ذهبية · رداء واسع",
    tier: "starter",
    glbUrl: "/models/female_sage.glb",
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
  // Owner-toggleable Admin Exclusive 3D Avatar (custom GLB)
  {
    id: "character_01",
    gender: "male",
    archetype: "guardian",
    nameEn: "Character 01",
    nameAr: "الشخصية 01",
    roleEn: "Exclusive custom 3D model · Admin only (Owner toggleable)",
    roleAr: "مجسم 3D حصري · للإدارة فقط (قابل للتعديل من الأونر)",
    tier: "admin",
    adminOnly: true,
    glbUrl: "/models/character_01.glb",
    packageId: "avatar_character_01",
    defaultPointsPrice: 5000,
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
  // 17 Bulk-Imported Shop 3D Avatars
  {
    id: "arcane_mage",
    gender: "male",
    archetype: "sage",
    nameEn: "Arcane Mage",
    nameAr: "ساحر الأركان",
    roleEn: "Mystic violet robes · Arcane focus",
    roleAr: "رداء أرجواني غامض · طاقة الأركان",
    tier: "shop",
    glbUrl: "/models/arcane_mage.glb",
    packageId: "avatar_arcane_mage",
    defaultPointsPrice: 1800,
    palette: { cloak: "#3b2e5e", cloakInner: "#1e1633", trim: "#c084fc", accent: "#e9d5ff", head: "#e3bea0", prop: "#c084fc", glow: "#a855f7" },
  },
  {
    id: "azure_sentinel",
    gender: "male",
    archetype: "guardian",
    nameEn: "Azure Sentinel",
    nameAr: "الحارس اللازوردي",
    roleEn: "Cobalt armor & silver trim · Steadfast guard",
    roleAr: "درع أزرق لازوردي بحواف فضية",
    tier: "shop",
    glbUrl: "/models/azure_sentinel.glb",
    packageId: "avatar_azure_sentinel",
    defaultPointsPrice: 1800,
    palette: { cloak: "#1d4ed8", cloakInner: "#172554", trim: "#93c5fd", accent: "#e2e8f0", head: "#e3bea0", prop: "#38bdf8", glow: "#3b82f6" },
  },
  {
    id: "hooded_mage",
    gender: "male",
    archetype: "scholar",
    nameEn: "Hooded Mage",
    nameAr: "الساحر المقنّع",
    roleEn: "Hooded dark mantle · Quiet concentration",
    roleAr: "عباءة داكنة بغطاء رأس · تركيز هادئ",
    tier: "shop",
    glbUrl: "/models/hooded_mage.glb",
    packageId: "avatar_hooded_mage",
    defaultPointsPrice: 1800,
    palette: { cloak: "#334155", cloakInner: "#0f172a", trim: "#2dd4bf", accent: "#99f6e4", head: "#e3bea0", prop: "#2dd4bf", glow: "#14b8a6" },
  },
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
    gender: "male",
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
    glbUrl: "/models/captain_america.glb",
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
    glbUrl: "/models/loki.glb",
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
    glbUrl: "/models/spider_man.glb",
    packageId: "avatar_spider_man",
    defaultPointsPrice: 3800,
    palette: { cloak: "#dc2626", cloakInner: "#1e3a8a", trim: "#38bdf8", accent: "#f8fafc", head: "#dc2626", prop: "#ef4444", glow: "#ef4444" },
  },
  {
    id: "naruto_sage_mode",
    gender: "male",
    archetype: "sage",
    nameEn: "Naruto Sage Mode",
    nameAr: "ناروتو طور الناسك",
    roleEn: "Crimson & black sage cloak · Golden aura",
    roleAr: "عباءة الناسك القرمزية والسوداء",
    tier: "shop",
    glbUrl: "/models/naruto_sage_mode.glb",
    packageId: "avatar_naruto_sage_mode",
    defaultPointsPrice: 4000,
    palette: { cloak: "#b91c1c", cloakInner: "#18181b", trim: "#f59e0b", accent: "#fde047", head: "#e3bea0", prop: "#f59e0b", glow: "#f59e0b" },
  },
  {
    id: "sasuke_uchiha",
    gender: "male",
    archetype: "guardian",
    nameEn: "Sasuke Uchiha",
    nameAr: "ساسكي أوتشيها",
    roleEn: "Indigo rope cloak · Lightning-sharp discipline",
    roleAr: "رداء نيلي داكن بحزام بنفسجي وعزيمة حادة",
    tier: "shop",
    glbUrl: "/models/sasuke_uchiha.glb",
    packageId: "avatar_sasuke_uchiha",
    defaultPointsPrice: 4000,
    palette: { cloak: "#312e81", cloakInner: "#0f172a", trim: "#a855f7", accent: "#38bdf8", head: "#e3bea0", prop: "#818cf8", glow: "#a855f7" },
  },
  {
    id: "madara_uchiha",
    gender: "male",
    archetype: "sage",
    nameEn: "Madara Uchiha",
    nameAr: "مادارا أوتشيها",
    roleEn: "Legendary crimson battle armor · Absolute command",
    roleAr: "درع المعركة القرمزي الأسطوري",
    tier: "shop",
    glbUrl: "/models/madara_uchiha.glb",
    packageId: "avatar_madara_uchiha",
    defaultPointsPrice: 4500,
    palette: { cloak: "#7f1d1d", cloakInner: "#18181b", trim: "#f8fafc", accent: "#ef4444", head: "#e3bea0", prop: "#dc2626", glow: "#ef4444" },
  },
  {
    id: "luffy_gear_5",
    gender: "male",
    archetype: "sage",
    nameEn: "Luffy Gear 5",
    nameAr: "لوفي جير 5",
    roleEn: "Cloud-white mythic form · Joyful peak power",
    roleAr: "الطاقة السحابية البيضاء الأسطورية",
    tier: "shop",
    glbUrl: "/models/luffy_gear_5.glb",
    packageId: "avatar_luffy_gear_5",
    defaultPointsPrice: 5000,
    palette: { cloak: "#f8fafc", cloakInner: "#cbd5e1", trim: "#c084fc", accent: "#fde047", head: "#f8fafc", prop: "#e879f9", glow: "#e879f9" },
  },
];

const AVATAR_MAP = new Map<string, AvatarCatalogItem>(
  AVATAR_CATALOG.map((item) => [item.id, item])
);

export function createDefaultAvatarState(): AvatarState {
  return {
    selectedId: null,
    hasPickedInitial: false,
    lastChangedAt: null,
    ownedIds: [],
    lowPowerMode: false,
  };
}

export function getAvatarById(
  id: string | null | undefined
): AvatarCatalogItem {
  if (id) {
    const found = AVATAR_MAP.get(id);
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

export function isAvatarUnlocked(
  avatar: AvatarState | undefined,
  id: string,
  options?: { isAdminOrOwner?: boolean; pricing?: StorePricingConfig }
): boolean {
  const item = AVATAR_MAP.get(id);
  if (!item) return false;
  if (isAvatarAdminOnly(item, options?.pricing)) {
    return Boolean(options?.isAdminOrOwner);
  }
  if (item.tier === "starter") return true;
  return Boolean(avatar?.ownedIds?.includes(id));
}

export function getAvatarSwitchCooldownStatus(
  avatar: AvatarState | undefined,
  now: number = Date.now()
): {
  canSwitch: boolean;
  isFirstPick: boolean;
  remainingMs: number;
  nextAllowedAt: number | null;
} {
  if (!avatar || !avatar.hasPickedInitial) {
    return {
      canSwitch: true,
      isFirstPick: true,
      remainingMs: 0,
      nextAllowedAt: null,
    };
  }
  const last = avatar.lastChangedAt;
  if (typeof last !== "number" || !Number.isFinite(last) || last <= 0) {
    return {
      canSwitch: true,
      isFirstPick: false,
      remainingMs: 0,
      nextAllowedAt: null,
    };
  }
  const nextAllowedAt = last + AVATAR_SWITCH_COOLDOWN_MS;
  const remainingMs = Math.max(0, nextAllowedAt - now);
  return {
    canSwitch: remainingMs === 0,
    isFirstPick: false,
    remainingMs,
    nextAllowedAt,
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
  avatarId: string,
  now: number = Date.now(),
  options?: { isAdminOrOwner?: boolean; pricing?: StorePricingConfig }
): {
  ok: boolean;
  state: GameState;
  reason?: "NOT_FOUND" | "LOCKED" | "SAME_AVATAR" | "COOLDOWN";
  remainingMs?: number;
} {
  const item = AVATAR_MAP.get(avatarId);
  if (!item) {
    return { ok: false, state, reason: "NOT_FOUND" };
  }
  const current = state.avatar ?? createDefaultAvatarState();
  if (!isAvatarUnlocked(current, avatarId, options)) {
    return { ok: false, state, reason: "LOCKED" };
  }

  // Initial pick is free with NO cooldown
  if (!current.hasPickedInitial) {
    return {
      ok: true,
      state: {
        ...state,
        avatar: {
          ...current,
          selectedId: avatarId,
          hasPickedInitial: true,
          lastChangedAt: null,
        },
      },
    };
  }

  if (current.selectedId === avatarId) {
    return { ok: false, state, reason: "SAME_AVATAR" };
  }

  const cooldown = getAvatarSwitchCooldownStatus(current, now);
  if (!cooldown.canSwitch) {
    return {
      ok: false,
      state,
      reason: "COOLDOWN",
      remainingMs: cooldown.remainingMs,
    };
  }

  return {
    ok: true,
    state: {
      ...state,
      avatar: {
        ...current,
        selectedId: avatarId,
        hasPickedInitial: true,
        lastChangedAt: now,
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
