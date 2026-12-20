import type { AvatarState, GameState } from "@/types/game";

export type AvatarGender = "male" | "female";
export type AvatarTier = "starter" | "shop" | "event";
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
}

export const DEFAULT_AVATAR_ID = "male_scholar";
export const AVATAR_SWITCH_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;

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

export function isAvatarUnlocked(
  avatar: AvatarState | undefined,
  id: string
): boolean {
  const item = AVATAR_MAP.get(id);
  if (!item) return false;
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
  now: number = Date.now()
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
  if (!isAvatarUnlocked(current, avatarId)) {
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
