"use client";

import { characterBoostEnabled } from "@/lib/base-characters";
import { BoostComingSoon, BoostLabel } from "@/components/avatar/BoostComingSoon";
import { RewardDot } from "../oasis/Rewards";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Award,
  Check,
  ChevronRight,
  Clock,
  Crown,
  Eye,
  Gift,
  Info,
  Loader2,
  Lock,
  Mail,
  Megaphone,
  PackageOpen,
  Palette,
  Shield,
  ShieldCheck,
  Sparkles,
  Tag,
  Ticket,
  Trophy,
  User,
  X,
} from "lucide-react";
import { AvatarFrame } from "@/components/AvatarFrame";
import { AuraShowcaseModal } from "@/components/avatar/AuraShowcasePanel";
import { LiveCountdown } from "@/components/LiveCountdown";
import { getNameColorClass } from "@/components/NameColorText";
import { TitleBadge } from "@/components/TitleBadge";
import { CosmeticPreviewModal } from "@/components/views/CosmeticPreviewModal";
import { CrateRevealModal } from "@/components/views/CrateRevealModal";
import { SeasonPassTrack } from "@/components/views/SeasonPassTrack";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import {
  getBoostAuraMeta,
  getEffectiveBoostAuraTier,
  getEquippedAuraSelection,
  getMaxUnlockedBoostAuraTier,
  MAX_BOOST_AURA_TIER,
} from "@/lib/avatars";
import {
  EXCLUSIVE_TRIOS,
  formatTop3CountLabel,
  getCrateItemsBySlot,
  getItemById,
  getTop3TierInfo,
  isExclusiveGroupUnlocked,
  resolveCatalogItem,
} from "@/lib/items-catalog";
import { RARITY_CONFIG, toRoman } from "@/lib/rarity";
import {
  DAY_MS,
  EXP_PER_LEVEL,
  getActiveSubscriptionTier,
  getCosmeticEvolutionProgress,
  getItemCopyCount,
  getSeasonTrackInfo,
  MAX_ITEM_STACK,
  MAX_LEVEL,
  SEASON_EXP_MULTIPLIER,
} from "@/lib/rpg-engine";
import { fetchFirstTrialOpen } from "@/lib/storage";
import { useAuth } from "@/store/useAuthStore";
import { useGameStore } from "@/store/useGameStore";
import { useInbox } from "@/store/useInboxStore";
import { useLanguage } from "@/store/useLanguageStore";
import type {
  CatalogItem,
  Crate,
  CrateDropResult,
  EvolutionTier,
  ExclusiveGroup,
  ItemSlot,
  NavView,
} from "@/types/game";

const EVO_TIERS: EvolutionTier[] = [1, 2, 3, 4, 5];
const EVO_ROMAN: Record<EvolutionTier, string> = {
  1: "I",
  2: "II",
  3: "III",
  4: "IV",
  5: "V",
};

const TOP3_PREVIEW_TIERS: Array<{
  tier: 1 | 2 | 3 | 4 | 5;
  sampleCount: number;
  label: string;
}> = [
  { tier: 1, sampleCount: 1, label: "I (1–9)" },
  { tier: 2, sampleCount: 10, label: "II (10–24)" },
  { tier: 3, sampleCount: 25, label: "III (25–50)" },
  { tier: 4, sampleCount: 51, label: "IV (51–100)" },
  { tier: 5, sampleCount: 101, label: "V (100+)" },
];

const LOCKER_SEEN_STORAGE_KEY = "levelia_focus_locker_seen_v1";

type LockerCategory = "titles" | "frames" | "nameColors" | "exclusive";

interface LockerSeenMap {
  titles: string[];
  frames: string[];
  nameColors: string[];
  exclusive: string[];
}

function getTrioIcon(group: ExclusiveGroup) {
  if (group === "owner") return Crown;
  if (group === "admin") return ShieldCheck;
  if (group === "promoter") return Megaphone;
  if (group === "firstTrial") return Award;
  return Trophy;
}

function loadSeenMap(): LockerSeenMap | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(LOCKER_SEEN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LockerSeenMap>;
    return {
      titles: Array.isArray(parsed.titles) ? parsed.titles : [],
      frames: Array.isArray(parsed.frames) ? parsed.frames : [],
      nameColors: Array.isArray(parsed.nameColors) ? parsed.nameColors : [],
      exclusive: Array.isArray(parsed.exclusive) ? parsed.exclusive : [],
    };
  } catch {
    return null;
  }
}

function saveSeenMap(map: LockerSeenMap) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LOCKER_SEEN_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage errors
  }
}

interface LockerItemCardProps {
  item: CatalogItem;
  username: string;
  owned: boolean;
  copyCount: number;
  equipped: boolean;
  rarityLabel: string;
  copiesCounterText: string;
  previewingTierLabel: (roman: string) => string;
  livePreviewAria: string;
  equippedLabel: string;
  equipLabel: string;
  onInspect: (id: string) => void;
  onToggleEquip: (id: string, slot: ItemSlot, currentlyEquipped: boolean) => void;
}

const LockerItemCard = memo(function LockerItemCard({
  item,
  username,
  owned,
  copyCount,
  equipped,
  rarityLabel,
  copiesCounterText,
  previewingTierLabel,
  livePreviewAria,
  equippedLabel,
  equipLabel,
  onInspect,
  onToggleEquip,
}: LockerItemCardProps) {
  const rarityMeta = RARITY_CONFIG[item.rarity];
  const evo = getCosmeticEvolutionProgress(copyCount);
  const actualTier: EvolutionTier = owned ? evo.tier : 1;
  const [previewTier, setPreviewTier] = useState<EvolutionTier>(actualTier);
  const isPreviewingHigher = !owned || previewTier > actualTier;

  return (
    <div
      className={`flex flex-col justify-between rounded-xl border p-3 transition-colors sm:p-3.5 ${
        equipped
          ? "border-accent-primary bg-surface-elevated"
          : "border-border-subtle bg-background hover:border-[#3E4452]"
      }`}
    >
      <div>
        {/* Header: Name + Rarity + single Live Profile Preview eye icon + status */}
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p
              dir="ltr"
              className="truncate text-start text-xs font-extrabold text-foreground"
            >
              {item.name}
            </p>
            <span
              className={`mt-1 inline-flex rounded-full border px-2 py-0.5 font-mono text-xs font-bold uppercase ${rarityMeta.borderClass} ${rarityMeta.textClass}`}
            >
              {rarityLabel}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => onInspect(item.id)}
              aria-label={`${livePreviewAria} — ${item.name}`}
              title={livePreviewAria}
              className="flex h-6 w-6 items-center justify-center rounded-full border border-border-subtle bg-surface text-text-secondary transition-colors hover:border-accent-primary hover:text-accent-primary"
            >
              <Eye className="h-3 w-3" />
            </button>
            {equipped ? (
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-accent-positive/20 text-accent-positive">
                <Check className="h-3 w-3 stroke-[3]" />
              </span>
            ) : !owned ? (
              <span className="flex h-5 w-5 items-center justify-center text-text-muted">
                <Lock className="h-3 w-3" />
              </span>
            ) : null}
          </div>
        </div>

        {/* Centerpiece Authentic Cosmetic Preview (only selected tier rendered) */}
        <div className="mt-2.5 flex min-h-[76px] items-center justify-center rounded-xl border border-border-subtle bg-surface px-3 py-3">
          {item.slot === "title" && (
            <TitleBadge
              item={item}
              count={Math.max(1, copyCount)}
              tierOverride={previewTier}
              size="md"
            />
          )}
          {item.slot === "frame" && (
            <AvatarFrame
              item={item}
              count={Math.max(1, copyCount)}
              tierOverride={previewTier}
              size="md"
            />
          )}
          {item.slot === "nameColor" && (
            <span
              dir="ltr"
              className={`max-w-full truncate text-base font-extrabold ${getNameColorClass(
                item,
                Math.max(1, copyCount),
                previewTier
              )}`}
            >
              {username}
            </span>
          )}
        </div>

        {/* Inline Evolution Tier Selector [ I ] [ II ] [ III ] [ IV ] [ V ] */}
        <div
          role="group"
          aria-label={`Evolution tiers for ${item.name}`}
          className="mt-2.5 grid grid-cols-5 gap-1"
          dir="ltr"
        >
          {EVO_TIERS.map((tier) => {
            const selected = previewTier === tier;
            const achieved = owned && tier <= actualTier;
            return (
              <button
                key={tier}
                type="button"
                aria-pressed={selected}
                onClick={() => setPreviewTier(tier)}
                className={`inline-flex h-7 items-center justify-center gap-0.5 rounded-lg border font-mono text-xs font-bold transition-colors ${
                  selected
                    ? "border-accent-primary bg-accent-primary text-background"
                    : achieved
                    ? "border-accent-positive/35 bg-accent-positive/10 text-accent-positive hover:border-accent-positive/60"
                    : "border-border-subtle bg-surface text-text-muted hover:border-text-muted hover:text-foreground"
                }`}
              >
                {!achieved && !selected && (
                  <Lock className="h-2 w-2 shrink-0 opacity-70" />
                )}
                <span>{EVO_ROMAN[tier]}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Compact Progression & Equipment Footer */}
      <div className="mt-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2 font-mono text-xs">
          <span
            className={
              isPreviewingHigher ? "text-accent-primary" : "text-text-secondary"
            }
          >
            {isPreviewingHigher
              ? previewingTierLabel(EVO_ROMAN[previewTier])
              : `Tier ${EVO_ROMAN[actualTier]}`}
          </span>
          <span dir="ltr" className="text-text-muted">
            {owned ? copiesCounterText : `0 / ${MAX_ITEM_STACK}`}
          </span>
        </div>

        <div className="h-1 overflow-hidden rounded-full bg-border-subtle">
          <div
            className="h-full rounded-full bg-accent-primary"
            style={{ width: `${owned ? evo.progressPct : 0}%` }}
          />
        </div>

        {owned && (
          <button
            type="button"
            onClick={() => onToggleEquip(item.id, item.slot, equipped)}
            className={`flex h-8 w-full items-center justify-center rounded-lg text-xs font-bold transition-colors ${
              equipped
                ? "border border-accent-positive/40 bg-accent-positive/15 text-accent-positive"
                : "bg-accent-primary text-background hover:opacity-90"
            }`}
          >
            {equipped ? equippedLabel : equipLabel}
          </button>
        )}
      </div>
    </div>
  );
});

export interface SeasonsDeepLinkTarget {
  section: "exclusive" | "titles" | "frames" | "odds";
  nonce: number;
}

interface SeasonCratesViewProps {
  onNavigate?: (view: NavView) => void;
  onOpenStore?: (section: "treasury") => void;
  initialTarget?: SeasonsDeepLinkTarget | null;
  onConsumeTarget?: () => void;
}

export function SeasonCratesView({
  onNavigate,
  onOpenStore,
  initialTarget,
  onConsumeTarget,
}: SeasonCratesViewProps = {}) {
  const {
    state,
    effectiveNow,
    openSingleCrate,
    openAllUnopenedCrates,
    equipCosmetic,
  } = useGameStore();
  const { accountBadges, mode, openAuthModal } = useAuth();
  const isOnline = useOnlineStatus();
  const { redeemCode, openInbox } = useInbox();
  const { isAr, t } = useLanguage();
  const sc = t.seasonCrates;

  const nowForSub = effectiveNow || state.season.startTimestamp;
  const activeSubTier = useMemo(
    () => getActiveSubscriptionTier(state, nowForSub),
    [state, nowForSub]
  );
  const trackInfo = useMemo(
    () => getSeasonTrackInfo(state, nowForSub),
    [state, nowForSub]
  );

  // Authoritative Loop 2 eligibility:
  // ONLY Premium (Lv. 1–50) and Legendary (Lv. 1–100) unlock Loop 2.
  // Standard does NOT unlock Loop 2.
  const hasLoop2Pass =
    activeSubTier === "premium" || activeSubTier === "legendary";
  const isInLoop2 = trackInfo.loop === 2;
  const loop1Completed =
    trackInfo.loop === 2 || state.season.level >= MAX_LEVEL;

  const [selectedLoop, setSelectedLoop] = useState<1 | 2>(isInLoop2 ? 2 : 1);
  const [showDropRates, setShowDropRates] = useState(false);
  const [showEvolutionGuide, setShowEvolutionGuide] = useState(false);
  const [showRedeemModal, setShowRedeemModal] = useState(false);
  const [showCrateMenu, setShowCrateMenu] = useState(false);
  const [showAurasModal, setShowAurasModal] = useState(false);
  const [openLocker, setOpenLocker] = useState<LockerCategory | null>(null);
  const [recentDrop, setRecentDrop] = useState<CrateDropResult | null>(null);
  const [haulDrops, setHaulDrops] = useState<CrateDropResult[] | null>(null);
  const [top3PreviewCount, setTop3PreviewCount] = useState<number | null>(null);
  const [firstTrialOpen, setFirstTrialOpen] = useState<boolean>(true);
  const [inspectedItemId, setInspectedItemId] = useState<string | null>(null);
  const [promoInput, setPromoInput] = useState("");
  const [redeeming, setRedeeming] = useState(false);
  const [redeemFeedback, setRedeemFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  const crateMenuRef = useRef<HTMLDivElement | null>(null);

  // Map pending unopened crates by their authoritative sourceLevel (Loop 1: 1..100, Loop 2: 101..200)
  const pendingBySourceLevel = useMemo(() => {
    const map = new Map<number, Crate>();
    for (const crate of state.unopenedCrates) {
      if (typeof crate.sourceLevel === "number" && crate.sourceLevel > 0) {
        if (!map.has(crate.sourceLevel)) {
          map.set(crate.sourceLevel, crate);
        }
      }
    }
    return map;
  }, [state.unopenedCrates]);

  const loop1MaxAwarded = Math.max(
    1,
    state.loop1MaxCrateLevelAwarded ??
      state.season.highestRewardedSeasonLevel ??
      state.season.level ??
      1
  );
  const loop2MaxAwarded = Math.max(0, state.loop2MaxCrateLevelAwarded ?? 0);

  // Close Open Crates popover on outside click / Escape
  useEffect(() => {
    if (!showCrateMenu) return;
    const onPointerDown = (e: PointerEvent) => {
      if (
        crateMenuRef.current &&
        !crateMenuRef.current.contains(e.target as Node)
      ) {
        setShowCrateMenu(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowCrateMenu(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [showCrateMenu]);

  // Wardrobe catalog lists
  const allTitles = useMemo(() => getCrateItemsBySlot("title"), []);
  const allFrames = useMemo(() => getCrateItemsBySlot("frame"), []);
  const allColors = useMemo(() => getCrateItemsBySlot("nameColor"), []);

  const ownedIdsByCategory = useMemo<LockerSeenMap>(() => {
    return {
      titles: allTitles
        .filter((i) => Boolean(state.inventory[i.id]))
        .map((i) => i.id),
      frames: allFrames
        .filter((i) => Boolean(state.inventory[i.id]))
        .map((i) => i.id),
      nameColors: allColors
        .filter((i) => Boolean(state.inventory[i.id]))
        .map((i) => i.id),
      exclusive: EXCLUSIVE_TRIOS.filter((tr) =>
        isExclusiveGroupUnlocked(tr.group, accountBadges)
      ).map((tr) => tr.group),
    };
  }, [allTitles, allFrames, allColors, state.inventory, accountBadges]);

  const [seenMap, setSeenMap] = useState<LockerSeenMap>(() => loadSeenMap() ?? ownedIdsByCategory);
  useEffect(() => { saveSeenMap(seenMap); }, [seenMap]);

  const markCategorySeen = useCallback(
    (category: LockerCategory) => {
      setSeenMap((prev) => {
        const base: LockerSeenMap = prev ?? {
          titles: [],
          frames: [],
          nameColors: [],
          exclusive: [],
        };
        const merged = Array.from(
          new Set([...base[category], ...ownedIdsByCategory[category]])
        );
        const next: LockerSeenMap = { ...base, [category]: merged };
        return next;
      });
    },
    [ownedIdsByCategory]
  );

  const unseenByCategory = useMemo<Record<LockerCategory, boolean>>(() => {
    if (!seenMap) {
      return {
        titles: false,
        frames: false,
        nameColors: false,
        exclusive: false,
      };
    }
    return {
      titles: ownedIdsByCategory.titles.some(
        (id) => !seenMap.titles.includes(id)
      ),
      frames: ownedIdsByCategory.frames.some(
        (id) => !seenMap.frames.includes(id)
      ),
      nameColors: ownedIdsByCategory.nameColors.some(
        (id) => !seenMap.nameColors.includes(id)
      ),
      exclusive: ownedIdsByCategory.exclusive.some(
        (id) => !seenMap.exclusive.includes(id)
      ),
    };
  }, [seenMap, ownedIdsByCategory]);

  const handleOpenLocker = useCallback(
    (cat: LockerCategory) => {
      setOpenLocker(cat);
      markCategorySeen(cat);
    },
    [markCategorySeen]
  );

  // Smart deep-link from Home
  useEffect(() => {
    if (!initialTarget) return;
    const frame = requestAnimationFrame(() => {
      if (initialTarget.section === "odds") setShowDropRates(true);
      else handleOpenLocker(initialTarget.section);
      onConsumeTarget?.();
    });
    return () => cancelAnimationFrame(frame);
  }, [initialTarget, handleOpenLocker, onConsumeTarget]);

  // Escape key & scroll lock for modals
  useEffect(() => {
    if (!showDropRates && !showEvolutionGuide && !showRedeemModal && !openLocker)
      return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (inspectedItemId) return;
        if (showDropRates) setShowDropRates(false);
        else if (showEvolutionGuide) setShowEvolutionGuide(false);
        else if (showRedeemModal) setShowRedeemModal(false);
        else if (openLocker) setOpenLocker(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [showDropRates, showEvolutionGuide, showRedeemModal, openLocker, inspectedItemId]);

  useEffect(() => {
    let active = true;
    void fetchFirstTrialOpen().then((isOpen) => {
      if (active) setFirstTrialOpen(isOpen);
    });
    return () => {
      active = false;
    };
  }, []);

  const goToTreasury = useCallback(() => {
    if (onOpenStore) {
      onOpenStore("treasury");
    } else {
      onNavigate?.("top-up");
    }
  }, [onOpenStore, onNavigate]);

  const handleRedeem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mode !== "authenticated") {
      setRedeemFeedback({ ok: false, message: t.redeemCode.signInRequired });
      openAuthModal("signin");
      return;
    }
    const clean = promoInput.trim().toUpperCase();
    if (!clean) return;
    setRedeeming(true);
    setRedeemFeedback(null);
    const res = await redeemCode(clean);
    setRedeeming(false);
    if (res.ok) {
      setPromoInput("");
      setRedeemFeedback({ ok: true, message: t.redeemCode.successTitle });
    } else {
      const msg = res.errorCode
        ? t.redeemCode.errors[res.errorCode]
        : res.error ?? t.redeemCode.errors.INVALID_CODE;
      setRedeemFeedback({ ok: false, message: msg });
    }
  };

  // Authoritative Loop 1 & Loop 2 overview metrics
  const loop1Level = isInLoop2 ? MAX_LEVEL : state.season.level;
  const loop1Exp = isInLoop2 ? EXP_PER_LEVEL : state.season.exp;
  const loop2MaxForUser = activeSubTier === "legendary" ? 100 : 50;
  const loop2Level = isInLoop2 ? trackInfo.level : 0;
  const loop2Exp = isInLoop2 ? trackInfo.levelExp : 0;

  const overviewLevel = selectedLoop === 1 ? loop1Level : loop2Level;
  const overviewMaxLevel =
    selectedLoop === 1 ? MAX_LEVEL : hasLoop2Pass ? loop2MaxForUser : MAX_LEVEL;
  const overviewExp = selectedLoop === 1 ? loop1Exp : loop2Exp;
  const overviewExpPct = Math.min(
    100,
    Math.round((overviewExp / EXP_PER_LEVEL) * 100)
  );
  const overviewBarPct =
    selectedLoop === 1
      ? Math.min(100, ((loop1Level - 1) / Math.max(1, MAX_LEVEL - 1)) * 100)
      : Math.min(100, (loop2Level / Math.max(1, loop2MaxForUser)) * 100);

  const equippedTitle = resolveCatalogItem(
    state.equipped.titleId,
    accountBadges.top3Finishes
  );
  const equippedTitleCount = state.equipped.titleId
    ? getItemCopyCount(state, state.equipped.titleId)
    : 1;
  const equippedFrame = resolveCatalogItem(
    state.equipped.frameId,
    accountBadges.top3Finishes
  );
  const equippedFrameCount = state.equipped.frameId
    ? getItemCopyCount(state, state.equipped.frameId)
    : 1;
  const equippedNameColor = resolveCatalogItem(
    state.equipped.nameColorId,
    accountBadges.top3Finishes
  );
  const equippedNameColorCount = state.equipped.nameColorId
    ? getItemCopyCount(state, state.equipped.nameColorId)
    : 1;

  const isEquipped = useCallback(
    (itemId: string, slot: ItemSlot): boolean => {
      if (slot === "title") return state.equipped.titleId === itemId;
      if (slot === "frame") return state.equipped.frameId === itemId;
      return state.equipped.nameColorId === itemId;
    },
    [state.equipped.titleId, state.equipped.frameId, state.equipped.nameColorId]
  );

  const handleOpenSingle = useCallback(
    (crateId?: string) => {
      setShowCrateMenu(false);
      const drop = openSingleCrate(crateId);
      if (drop) {
        setHaulDrops(null);
        setRecentDrop(drop);
      }
    },
    [openSingleCrate]
  );

  const handleOpenAll = useCallback(() => {
    setShowCrateMenu(false);
    const drops = openAllUnopenedCrates();
    if (drops.length > 0) {
      const sorted = [...drops].sort(
        (a, b) =>
          RARITY_CONFIG[b.item.rarity].rank - RARITY_CONFIG[a.item.rarity].rank
      );
      setRecentDrop(null);
      setHaulDrops(sorted);
    }
  }, [openAllUnopenedCrates]);

  const handleOpenCratesBtn = () => {
    if (state.unopenedCrates.length === 1) {
      handleOpenSingle();
    } else if (state.unopenedCrates.length > 1) {
      setShowCrateMenu((v) => !v);
    }
  };

  const equipFullTrio = useCallback(
    (titleId: string, frameId: string, nameColorId: string) => {
      equipCosmetic(titleId, "title");
      equipCosmetic(frameId, "frame");
      equipCosmetic(nameColorId, "nameColor");
    },
    [equipCosmetic]
  );

  const handleInspect = useCallback((itemId: string) => {
    setInspectedItemId(itemId);
  }, []);

  const handleToggleEquip = useCallback(
    (itemId: string, slot: ItemSlot, currentlyEquipped: boolean) => {
      equipCosmetic(currentlyEquipped ? null : itemId, slot);
    },
    [equipCosmetic]
  );

  const userTop3Tier = getTop3TierInfo(accountBadges.top3Finishes);
  const activePreviewTop3Tier = getTop3TierInfo(
    top3PreviewCount ?? Math.max(1, accountBadges.top3Finishes)
  );

  const lockerCards: Array<{
    key: LockerCategory;
    label: string;
    owned: number;
    total: number;
    Icon: typeof Tag;
  }> = [
    {
      key: "titles",
      label: sc.tabTitles,
      owned: ownedIdsByCategory.titles.length,
      total: allTitles.length,
      Icon: Tag,
    },
    {
      key: "frames",
      label: sc.tabFrames,
      owned: ownedIdsByCategory.frames.length,
      total: allFrames.length,
      Icon: Shield,
    },
    {
      key: "nameColors",
      label: sc.tabColors,
      owned: ownedIdsByCategory.nameColors.length,
      total: allColors.length,
      Icon: Palette,
    },
    {
      key: "exclusive",
      label: sc.exclusivePacksLabel,
      owned: ownedIdsByCategory.exclusive.length,
      total: EXCLUSIVE_TRIOS.length,
      Icon: Crown,
    },
  ];

  const activeLockerItems = useMemo(() => {
    if (!openLocker || openLocker === "exclusive") return [];
    const base =
      openLocker === "titles"
        ? allTitles
        : openLocker === "frames"
        ? allFrames
        : allColors;
    return [...base].sort((a, b) => {
      const aOwned = state.inventory[a.id] ? 1 : 0;
      const bOwned = state.inventory[b.id] ? 1 : 0;
      if (aOwned !== bOwned) return bOwned - aOwned;
      return RARITY_CONFIG[b.rarity].rank - RARITY_CONFIG[a.rarity].rank;
    });
  }, [openLocker, allTitles, allFrames, allColors, state.inventory]);

  const activeLockerMeta = lockerCards.find((c) => c.key === openLocker);

  return (
    <div className="mx-auto max-w-4xl space-y-5 animate-float-in">
      {/* 1. Unified Season Overview Card */}
      <section className="rounded-2xl border border-border-subtle bg-surface p-4 sm:p-5">
        {/* Row 1: Season Identity & Compact Redeem Code Trigger */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center rounded-full border border-border-subtle bg-background px-2.5 py-1 text-xs font-extrabold text-foreground">
              {isAr
                ? `الموسم #${state.season.number}`
                : `Season #${state.season.number}`}
            </span>
            {SEASON_EXP_MULTIPLIER > 1 && (
              <span
                dir="ltr"
                className="inline-flex items-center rounded-full border border-accent-primary/40 bg-accent-primary/10 px-2 py-0.5 font-mono text-xs font-bold text-accent-primary"
              >
                {SEASON_EXP_MULTIPLIER}x EXP
              </span>
            )}
            {activeSubTier !== "none" && (
              <span className="inline-flex items-center gap-1 rounded-full border border-accent-positive/35 bg-accent-positive/10 px-2 py-0.5 font-mono text-xs font-bold uppercase text-accent-positive">
                {activeSubTier}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              setRedeemFeedback(null);
              setShowRedeemModal(true);
            }}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-border-subtle bg-background px-3 text-xs font-bold text-foreground transition-colors hover:border-accent-primary hover:text-accent-primary"
          >
            <Ticket className="h-3.5 w-3.5 text-accent-primary" />
            <span>{sc.redeemCodeShort}</span>
          </button>
        </div>

        {/* Row 2: Compact Live Countdown */}
        <div className="mt-2.5 flex items-center gap-1.5 text-xs text-text-secondary">
          <Clock className="h-3.5 w-3.5 shrink-0 text-accent-primary" />
          <span>{sc.resetsInLabel}</span>
          <LiveCountdown
            kind="season"
            offsetMs={state.dev.simulatedDayOffset * DAY_MS}
            fallbackTimestamp={state.season.startTimestamp}
            className="font-mono font-bold text-foreground"
          />
        </div>

        {/* Row 3: Level & EXP */}
        <div className="mt-4 flex flex-wrap items-baseline justify-between gap-2">
          <div className="flex items-baseline gap-1.5">
            <span
              dir="ltr"
              className="font-mono text-xl font-extrabold text-foreground"
            >
              Lv. {overviewLevel}
            </span>
            <span dir="ltr" className="font-mono text-xs text-text-muted">
              / {overviewMaxLevel}
            </span>
          </div>
          <span dir="ltr" className="font-mono text-xs font-semibold text-text-secondary">
            {overviewExp} / {EXP_PER_LEVEL} EXP ({overviewExpPct}%)
          </span>
        </div>

        {/* Row 4: Slim Horizontal Progress Bar */}
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-border-subtle">
          <div
            className="h-full rounded-full bg-accent-primary transition-all duration-300"
            style={{ width: `${Math.max(overviewBarPct > 0 ? 2 : 0, overviewBarPct)}%` }}
          />
        </div>

        {/* Row 5: Loop Switcher */}
        <div
          role="tablist"
          aria-label="Season Loops"
          className="mt-4 grid grid-cols-2 gap-1 rounded-xl border border-border-subtle bg-background p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={selectedLoop === 1}
            onClick={() => setSelectedLoop(1)}
            className={`h-9 rounded-lg text-xs font-bold transition-colors ${
              selectedLoop === 1
                ? "bg-accent-primary text-background"
                : "text-text-secondary hover:text-foreground"
            }`}
          >
            {sc.loop1Toggle}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={selectedLoop === 2}
            onClick={() => setSelectedLoop(2)}
            className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition-colors ${
              selectedLoop === 2
                ? "bg-accent-primary text-background"
                : "text-text-secondary hover:text-foreground"
            }`}
          >
            {!hasLoop2Pass && <Lock className="h-3.5 w-3.5" />}
            <span>{sc.loop2Toggle}</span>
          </button>
        </div>
      </section>

      {/* 2. Season Pass Section Header + Compact Actions */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-extrabold uppercase tracking-[0.14em] text-accent-primary">
            {sc.seasonPassHeading}
          </h2>

          <div className="flex items-center gap-2">
            {state.unopenedCrates.length > 0 && (
              <div className="relative" ref={crateMenuRef}>
                <button
                  type="button"
                  onClick={handleOpenCratesBtn}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full bg-accent-primary px-3 text-xs font-extrabold text-background transition-opacity hover:opacity-90"
                >
                  <Gift className="h-3.5 w-3.5" />
                  <span>{sc.openCratesCount(state.unopenedCrates.length)}</span><RewardDot />
                </button>

                {showCrateMenu && state.unopenedCrates.length > 1 && (
                  <div
                    role="menu"
                    className="absolute end-0 top-10 z-40 w-44 rounded-xl border border-border-subtle bg-surface p-1.5 shadow-xl"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => handleOpenSingle()}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-bold text-foreground transition-colors hover:bg-surface-elevated"
                    >
                      <PackageOpen className="h-3.5 w-3.5 text-accent-primary" />
                      <span>{sc.openNext}</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleOpenAll}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-bold text-accent-primary transition-colors hover:bg-surface-elevated"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>{sc.openAll(state.unopenedCrates.length)}</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowDropRates(true)}
              aria-label={sc.dropRatesModalTitle}
              title={sc.dropRatesModalTitle}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border-subtle bg-surface text-text-secondary transition-colors hover:border-accent-primary hover:text-accent-primary"
            >
              <Info className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Dismissible Bulk Open All Haul Summary */}
        {haulDrops && haulDrops.length > 0 && (
          <div className="rounded-2xl border border-border-subtle bg-surface p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-foreground">
                {sc.haulTitle(haulDrops.length)}
              </h3>
              <button
                type="button"
                onClick={() => setHaulDrops(null)}
                className="rounded-lg p-1 text-text-secondary hover:bg-surface-elevated hover:text-foreground"
                aria-label={t.common.close}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-3 grid max-h-56 gap-2 overflow-y-auto pe-1 sm:grid-cols-2 lg:grid-cols-3">
              {haulDrops.map((drop) => {
                const rarityMeta = RARITY_CONFIG[drop.effectiveRarity];
                const equipped = isEquipped(drop.item.id, drop.item.slot);
                const parts: string[] = [
                  `${drop.finalStar}★${drop.upgraded ? "↑" : ""}`,
                  sc.rarities[drop.effectiveRarity],
                ];
                if (drop.copiesGranted > 0) parts.push(`+${drop.copiesGranted}`);
                if (drop.overflowBonusExp > 0) {
                  parts.push(`+${drop.overflowBonusExp} GEN`);
                }
                return (
                  <div
                    key={drop.crate.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-border-subtle bg-background p-2.5"
                  >
                    <div className="min-w-0">
                      <p
                        dir="ltr"
                        className={`truncate text-start text-xs font-bold ${rarityMeta.textClass}`}
                      >
                        {drop.item.name}
                      </p>
                      <p
                        dir="ltr"
                        className="text-start text-xs text-text-secondary"
                      >
                        {parts.join(" · ")}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => equipCosmetic(drop.item.id, drop.item.slot)}
                      disabled={equipped || drop.allocations.length === 0}
                      className={`shrink-0 rounded-lg px-2 py-1 text-xs font-bold transition-colors ${
                        equipped
                          ? "bg-accent-positive/15 text-accent-positive"
                          : "bg-accent-primary text-background disabled:opacity-40"
                      }`}
                    >
                      {equipped ? sc.equippedShort : sc.equip}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* 3. Interactive Horizontal 1–100 Crate Journey (or Loop 2 Locked State) */}
        {selectedLoop === 1 ? (
          <SeasonPassTrack
            loop={1}
            currentLevel={loop1Level}
            maxAwardedLevel={loop1MaxAwarded}
            pendingBySourceLevel={pendingBySourceLevel}
            activeSubTier={activeSubTier}
            onOpenCrate={handleOpenSingle}
            onGoToTreasury={goToTreasury}
          />
        ) : !hasLoop2Pass ? (
          <div className="flex flex-col items-center rounded-2xl border border-border-subtle bg-surface px-5 py-8 text-center">
            <span className="flex h-11 w-11 items-center justify-center rounded-full border border-border-subtle bg-background text-accent-primary">
              <Lock className="h-5 w-5" />
            </span>
            <p className="mt-3 max-w-md text-sm font-medium leading-relaxed text-foreground">
              {sc.loop2LockedMsg}
            </p>
            <button
              type="button"
              onClick={goToTreasury}
              className="mt-4 inline-flex h-10 items-center justify-center rounded-xl bg-accent-primary px-5 text-xs font-extrabold text-background transition-opacity hover:opacity-90"
            >
              {sc.goToTreasuryBtn}
            </button>
          </div>
        ) : (
          <div className="space-y-2.5">
            {!loop1Completed && (
              <p className="rounded-xl border border-border-subtle bg-surface px-3.5 py-2 text-xs text-text-secondary">
                {sc.loop2CompleteLoop1First}
              </p>
            )}
            <SeasonPassTrack
              loop={2}
              currentLevel={loop2Level}
              maxAwardedLevel={loop2MaxAwarded}
              pendingBySourceLevel={pendingBySourceLevel}
              activeSubTier={activeSubTier}
              onOpenCrate={handleOpenSingle}
              onGoToTreasury={goToTreasury}
            />
          </div>
        )}
      </section>

      {/* 4. Polished 2×2 Wardrobe & Packs Locker */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-extrabold uppercase tracking-[0.14em] text-text-secondary">
            {sc.wardrobeAndPacksTitle}
          </h2>
          <button
            type="button"
            onClick={() => setShowEvolutionGuide(true)}
            aria-label={sc.evolutionGuideTitle}
            title={sc.evolutionGuideTitle}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-border-subtle bg-surface text-text-secondary transition-colors hover:border-accent-primary hover:text-accent-primary"
          >
            <Info className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3">
          {lockerCards.map(({ key, label, owned, total, Icon }) => {
            const hasUnseen = unseenByCategory[key];
            const pct = total > 0 ? Math.min(100, (owned / total) * 100) : 0;
            return (
              <button
                key={key}
                type="button"
                onClick={() => handleOpenLocker(key)}
                className="group relative flex flex-col justify-between rounded-2xl border border-border-subtle bg-surface p-3.5 text-start transition-colors hover:border-accent-primary/55 hover:bg-surface-elevated sm:p-4"
              >
                {hasUnseen && (
                  <span
                    className="absolute end-3 top-3 h-2 w-2 rounded-full bg-danger"
                    aria-label={t.common.newBadge}
                  />
                )}

                <div className="flex w-full items-center justify-between gap-2">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border-subtle bg-background text-accent-primary">
                    <Icon className="h-4.5 w-4.5" />
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-text-muted transition-colors group-hover:text-foreground rtl:rotate-180" />
                </div>

                <div className="mt-3 w-full">
                  <p className="truncate text-sm font-extrabold text-foreground">
                    {label}
                  </p>
                  <p className="mt-0.5 text-xs font-medium text-text-secondary">
                    {sc.unlockedFraction(owned, total)}
                  </p>
                  <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-border-subtle">
                    <div
                      className="h-full rounded-full bg-accent-primary transition-all duration-300"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              </button>
            );
          })}

          {/* Dedicated Boost Auras Wardrobe Card */}
          {(() => {
            if (!characterBoostEnabled) return (
              <button type="button" aria-haspopup="dialog" onClick={() => setShowAurasModal(true)}
                className="col-span-2 flex items-center gap-2 rounded-2xl border border-border-subtle bg-surface p-4 text-sm font-bold">
                <Sparkles size={18} /><BoostLabel />
              </button>
            );
            const maxUnlockedAuras = getMaxUnlockedBoostAuraTier(
              state.general.boost
            );
            const equippedSelection = getEquippedAuraSelection(state);
            const effectiveAura = getEffectiveBoostAuraTier(state);
            const effectiveMeta = getBoostAuraMeta(effectiveAura);
            const auraPct = Math.min(
              100,
              (maxUnlockedAuras / MAX_BOOST_AURA_TIER) * 100
            );
            const activeStatusText =
              maxUnlockedAuras <= 0
                ? t.avatar.auraStatusLocked
                : effectiveMeta
                ? `${
                    equippedSelection === null
                      ? `${t.avatar.auraStatusActiveAuto} · `
                      : ""
                  }Boost ${toRoman(effectiveMeta.tier)} · ${
                    isAr ? effectiveMeta.nameAr : effectiveMeta.nameEn
                  }`
                : `${t.avatar.auraPillLabel} · ${t.avatar.auraOffShort}`;

            return (
              <button
                type="button"
                onClick={() => setShowAurasModal(true)}
                className="group relative col-span-2 flex flex-col justify-between rounded-2xl border border-border-subtle bg-surface p-3.5 text-start transition-colors hover:border-accent-primary/55 hover:bg-surface-elevated sm:p-4"
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border-subtle bg-background text-accent-primary"
                      style={
                        effectiveMeta
                          ? {
                              borderColor: `${effectiveMeta.accentHex}66`,
                              backgroundImage: `radial-gradient(circle at center, ${effectiveMeta.accentHex}29 0%, transparent 72%)`,
                            }
                          : undefined
                      }
                    >
                      <Sparkles
                        className="h-4.5 w-4.5"
                        style={
                          effectiveMeta
                            ? { color: effectiveMeta.accentHex }
                            : undefined
                        }
                      />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-extrabold text-foreground">
                        {t.avatar.auraSectionTitle}
                      </p>
                      <p className="mt-0.5 truncate text-xs font-medium text-text-secondary">
                        {sc.unlockedFraction(
                          maxUnlockedAuras,
                          MAX_BOOST_AURA_TIER
                        )}
                        <span className="mx-1.5 text-text-muted">·</span>
                        <span className="text-accent-primary">
                          {activeStatusText}
                        </span>
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0 text-text-muted transition-colors group-hover:text-foreground rtl:rotate-180" />
                </div>

                <div className="mt-3 h-1 w-full overflow-hidden rounded-full bg-border-subtle">
                  <div
                    className="h-full rounded-full bg-accent-primary transition-all duration-300"
                    style={{ width: `${auraPct}%` }}
                  />
                </div>
              </button>
            );
          })()}
        </div>
      </section>

      {/* Redeem Code Modal */}
      {showRedeemModal &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="safe-modal-pad fixed inset-0 z-[90] flex items-center justify-center bg-background/90 p-4"
            role="dialog"
            aria-modal="true"
            aria-label={sc.redeemCodeShort}
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowRedeemModal(false);
            }}
          >
            <div className="w-full max-w-md rounded-2xl border border-border-subtle bg-surface p-5 shadow-2xl">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border-subtle bg-background text-accent-primary">
                    <Ticket className="h-4.5 w-4.5" />
                  </span>
                  <div>
                    <h2 className="text-sm font-extrabold text-foreground">
                      {sc.redeemCodeShort}
                    </h2>
                    <p className="text-xs text-text-secondary">
                      {t.redeemCode.subtitle}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowRedeemModal(false)}
                  aria-label={t.common.close}
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-border-subtle bg-background text-text-secondary hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <form
                onSubmit={(e) => void handleRedeem(e)}
                className="mt-4 space-y-3"
              >
                <input
                  type="text"
                  autoFocus
                  dir="ltr"
                  value={promoInput}
                  onChange={(e) => {
                    setPromoInput(
                      e.target.value.toUpperCase().replace(/\s+/g, "")
                    );
                    if (redeemFeedback) setRedeemFeedback(null);
                  }}
                  placeholder={t.redeemCode.placeholder}
                  className="h-11 w-full rounded-xl border border-border-subtle bg-background px-3.5 font-mono text-sm font-bold uppercase text-foreground placeholder:font-sans placeholder:font-normal placeholder:text-text-muted outline-none focus:border-accent-primary"
                />

                {redeemFeedback && (
                  <div
                    className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
                      redeemFeedback.ok
                        ? "border-accent-positive/40 bg-accent-positive/10 text-accent-positive"
                        : "border-danger/40 bg-danger/10 text-rose-200"
                    }`}
                  >
                    <p className="font-semibold">{redeemFeedback.message}</p>
                    {redeemFeedback.ok && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowRedeemModal(false);
                          openInbox();
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-accent-positive px-2.5 py-1 text-xs font-extrabold text-background"
                      >
                        <Mail className="h-3 w-3" />
                        {t.redeemCode.openInboxBtn}
                      </button>
                    )}
                  </div>
                )}

                {!isOnline && (
                  <p className="rounded-xl border border-accent-primary/40 bg-background px-3 py-2 text-xs font-semibold text-accent-primary">
                    {isAr
                      ? "اتصل بالإنترنت لإتمام عمليات الشراء أو استلام المكافآت."
                      : "Connect to the internet to complete purchases or claim rewards."}
                  </p>
                )}

                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowRedeemModal(false)}
                    className="h-10 rounded-xl border border-border-subtle bg-background px-4 text-xs font-semibold text-text-secondary hover:text-foreground"
                  >
                    {t.common.cancel}
                  </button>
                  <button
                    type="submit"
                    disabled={
                      redeeming ||
                      !isOnline ||
                      (mode === "authenticated" && !promoInput.trim())
                    }
                    className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-accent-primary px-5 text-xs font-extrabold text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    {redeeming ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      t.redeemCode.redeemBtn
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}

      {/* Drop Rates Modal */}
      {showDropRates &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="safe-modal-pad fixed inset-0 z-[90] flex items-center justify-center bg-background/90 p-4"
            role="dialog"
            aria-modal="true"
            aria-label={sc.dropRatesModalTitle}
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowDropRates(false);
            }}
          >
            <div className="w-full max-w-md rounded-2xl border border-border-subtle bg-surface p-5 shadow-2xl">
              <div className="flex items-center justify-between gap-2 border-b border-border-subtle pb-3">
                <h2 className="text-base font-extrabold text-foreground">
                  {sc.dropRatesModalTitle}
                </h2>
                <button
                  type="button"
                  onClick={() => setShowDropRates(false)}
                  aria-label={t.common.close}
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-border-subtle bg-background text-text-secondary hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-4 space-y-2.5 font-mono text-xs">
                <div
                  dir="ltr"
                  className="rounded-xl border border-border-subtle bg-background p-3 text-start text-foreground"
                >
                  {sc.star1OddsLine}
                </div>
                <div
                  dir="ltr"
                  className="rounded-xl border border-border-subtle bg-background p-3 text-start text-foreground"
                >
                  {sc.star2OddsLine}
                </div>
                <div
                  dir="ltr"
                  className="rounded-xl border border-accent-primary/50 bg-background p-3 text-start text-accent-primary"
                >
                  {sc.star3OddsLine}
                </div>
              </div>

              <p className="mt-3 text-xs leading-relaxed text-text-secondary">
                {sc.antiMaxOddsNote}
              </p>

              <p className="mt-3 rounded-xl border border-border-subtle bg-background px-3 py-2 text-xs text-text-secondary">
                {isAr
                  ? "الصناديق تُمنح عند كل مستوى موسمي. Loop 2 متاح لمشتركي المميز (Lv. 1–50) والأسطوري (Lv. 1–100)."
                  : "Crates drop at every Season Level. Loop 2 is available for Premium (Lv. 1–50) and Legendary (Lv. 1–100) pass subscribers."}
              </p>
            </div>
          </div>,
          document.body
        )}

      {/* Focused Locker Category Modal (2-Column Grid) */}
      {openLocker &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="safe-modal-pad fixed inset-0 z-[80] flex items-end justify-center bg-background/90 sm:items-center sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-label={activeLockerMeta?.label ?? sc.wardrobeAndPacksTitle}
            onClick={(e) => {
              if (e.target === e.currentTarget) setOpenLocker(null);
            }}
          >
            <div className="flex max-h-[86dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-2xl border border-border-subtle bg-surface sm:rounded-2xl">
              <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border-subtle px-4 py-3.5 sm:px-5">
                <div className="flex items-center gap-2.5">
                  {activeLockerMeta && (
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-border-subtle bg-background text-accent-primary">
                      <activeLockerMeta.Icon className="h-4 w-4" />
                    </span>
                  )}
                  <div>
                    <h2 className="text-sm font-extrabold text-foreground sm:text-base">
                      {activeLockerMeta?.label}
                    </h2>
                    {activeLockerMeta && (
                      <p dir="ltr" className="font-mono text-xs text-text-secondary">
                        {activeLockerMeta.owned} / {activeLockerMeta.total}
                      </p>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setOpenLocker(null)}
                  aria-label={t.common.close}
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-border-subtle bg-background text-text-secondary hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
                {openLocker === "exclusive" ? (
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {EXCLUSIVE_TRIOS.map((trio) => {
                      const TrioIcon = getTrioIcon(trio.group);
                      const trioCopy = sc.trios[trio.group];
                      const unlocked = isExclusiveGroupUnlocked(
                        trio.group,
                        accountBadges
                      );
                      const isTop3 = trio.group === "top3";
                      const isFirstTrial = trio.group === "firstTrial";
                      const previewCount = isTop3
                        ? top3PreviewCount ??
                          Math.max(1, accountBadges.top3Finishes)
                        : 0;

                      const titleItem = resolveCatalogItem(
                        trio.titleId,
                        previewCount
                      );
                      const frameItem = resolveCatalogItem(
                        trio.frameId,
                        previewCount
                      );
                      const colorItem = resolveCatalogItem(
                        trio.nameColorId,
                        previewCount
                      );

                      const titleOn = isEquipped(trio.titleId, "title");
                      const frameOn = isEquipped(trio.frameId, "frame");
                      const colorOn = isEquipped(trio.nameColorId, "nameColor");
                      const fullTrioOn = titleOn && frameOn && colorOn;

                      return (
                        <div
                          key={trio.group}
                          className={`flex flex-col justify-between rounded-xl border p-4 ${
                            unlocked
                              ? "border-accent-primary/50 bg-background"
                              : "border-border-subtle bg-background"
                          }`}
                        >
                          <div>
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-border-subtle bg-surface text-accent-primary">
                                  <TrioIcon className="h-4 w-4" />
                                </span>
                                <div>
                                  <h3 className="text-xs font-extrabold text-foreground">
                                    {trio.name}
                                  </h3>
                                  <p className="text-xs text-text-secondary">
                                    {trioCopy.tagline}
                                  </p>
                                </div>
                              </div>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => setInspectedItemId(trio.titleId)}
                                  className="rounded-full border border-border-subtle bg-surface p-1 text-text-secondary hover:text-foreground"
                                  aria-label={`${t.cosmeticInspector.inspectBtn} — ${trio.name}`}
                                >
                                  <Eye className="h-3 w-3" />
                                </button>
                                <span
                                  className={`rounded-full px-2 py-0.5 font-mono text-xs font-bold uppercase ${
                                    unlocked
                                      ? "bg-accent-positive/15 text-accent-positive"
                                      : "bg-surface-elevated text-text-muted"
                                  }`}
                                >
                                  {unlocked ? t.common.unlocked : t.common.locked}
                                </span>
                              </div>
                            </div>

                            <div className="mt-3 flex items-center gap-3 rounded-lg border border-border-subtle bg-surface p-2.5">
                              <div
                                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-background ${
                                  frameItem?.ringClass ??
                                  "border border-border-subtle"
                                }`}
                              >
                                <User className="h-5 w-5 text-foreground" />
                              </div>
                              <div className="min-w-0">
                                <p
                                  className={`truncate text-sm font-extrabold ${
                                    colorItem?.previewClass ?? "text-foreground"
                                  }`}
                                >
                                  {state.profile.username}
                                </p>
                                {titleItem && (
                                  <div className="mt-0.5">
                                    <TitleBadge item={titleItem} size="sm" />
                                  </div>
                                )}
                              </div>
                            </div>

                            {isTop3 && (
                              <div className="mt-2.5 space-y-1.5 rounded-lg border border-border-subtle bg-surface p-2.5">
                                <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
                                  <span className="font-semibold text-accent-primary">
                                    {accountBadges.top3Finishes > 0
                                      ? sc.yourTier(
                                          userTop3Tier.tierLabel,
                                          accountBadges.top3Finishes
                                        )
                                      : sc.previewing(
                                          activePreviewTop3Tier.tierLabel
                                        )}
                                  </span>
                                  {accountBadges.top3Finishes >= 101 && (
                                    <span dir="ltr" className="font-mono text-accent-primary">
                                      {formatTop3CountLabel(
                                        accountBadges.top3Finishes
                                      )}{" "}
                                      APEX
                                    </span>
                                  )}
                                </div>
                                <div className="grid grid-cols-5 gap-1">
                                  {TOP3_PREVIEW_TIERS.map((pt) => {
                                    const selected =
                                      activePreviewTop3Tier.tier === pt.tier;
                                    return (
                                      <button
                                        key={pt.tier}
                                        type="button"
                                        onClick={() =>
                                          setTop3PreviewCount(pt.sampleCount)
                                        }
                                        className={`rounded border px-1 py-1 font-mono text-xs font-bold ${
                                          selected
                                            ? "border-accent-primary bg-accent-primary text-background"
                                            : "border-border-subtle bg-background text-text-secondary"
                                        }`}
                                      >
                                        {pt.label}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            )}

                            <div className="mt-2.5 grid grid-cols-3 gap-1.5 text-xs">
                              {[
                                {
                                  label: sc.slotTitle,
                                  item: titleItem,
                                  slot: "title" as const,
                                  on: titleOn,
                                },
                                {
                                  label: sc.slotFrame,
                                  item: frameItem,
                                  slot: "frame" as const,
                                  on: frameOn,
                                },
                                {
                                  label: sc.slotColor,
                                  item: colorItem,
                                  slot: "nameColor" as const,
                                  on: colorOn,
                                },
                              ].map(({ label, item, slot, on }) => (
                                <button
                                  key={slot}
                                  type="button"
                                  disabled={!item}
                                  onClick={() =>
                                    item && setInspectedItemId(item.id)
                                  }
                                  className={`rounded-lg border px-2 py-1.5 text-start ${
                                    unlocked && on
                                      ? "border-accent-positive/50 bg-accent-positive/10 text-accent-positive"
                                      : "border-border-subtle bg-surface text-text-secondary"
                                  }`}
                                >
                                  <p className="font-mono text-xs uppercase opacity-75">
                                    {label} {on ? "✓" : ""}
                                  </p>
                                  <p
                                    dir="ltr"
                                    className="mt-0.5 truncate font-semibold text-foreground"
                                  >
                                    {item?.name ?? "—"}
                                  </p>
                                </button>
                              ))}
                            </div>
                          </div>

                          <div className="mt-3">
                            {unlocked ? (
                              <button
                                type="button"
                                disabled={fullTrioOn}
                                onClick={() =>
                                  equipFullTrio(
                                    trio.titleId,
                                    trio.frameId,
                                    trio.nameColorId
                                  )
                                }
                                className={`h-9 w-full rounded-xl text-xs font-extrabold transition-colors ${
                                  fullTrioOn
                                    ? "border border-accent-positive/40 bg-accent-positive/15 text-accent-positive"
                                    : "bg-accent-primary text-background hover:opacity-90"
                                }`}
                              >
                                {fullTrioOn
                                  ? sc.fullTrioEquipped
                                  : sc.equipFullTrio}
                              </button>
                            ) : (
                              <div className="flex flex-wrap items-center justify-center gap-1.5 rounded-xl border border-border-subtle bg-surface px-2.5 py-2 text-center text-xs font-semibold text-text-secondary">
                                <Lock className="h-3 w-3 shrink-0 text-accent-primary" />
                                <span>{trioCopy.unlockCondition}</span>
                                {isFirstTrial && !firstTrialOpen && (
                                  <span className="rounded-full bg-surface-elevated px-1.5 py-0.5 font-mono text-xs text-danger">
                                    {sc.eventClosed}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {activeLockerItems.map((item) => {
                      const owned = Boolean(state.inventory[item.id]);
                      const copyCount = owned
                        ? getItemCopyCount(state, item.id)
                        : 0;
                      const equipped = isEquipped(item.id, item.slot);
                      return (
                        <LockerItemCard
                          key={item.id}
                          item={item}
                          username={state.profile.username}
                          owned={owned}
                          copyCount={copyCount}
                          equipped={equipped}
                          rarityLabel={sc.rarities[item.rarity]}
                          copiesCounterText={sc.copiesCounter(
                            copyCount,
                            MAX_ITEM_STACK
                          )}
                          previewingTierLabel={sc.previewingTierBadge}
                          livePreviewAria={sc.liveProfilePreviewAria}
                          equippedLabel={sc.equipped}
                          equipLabel={sc.equip}
                          onInspect={handleInspect}
                          onToggleEquip={handleToggleEquip}
                        />
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* ONE Shared Evolution Guide Modal */}
      {showEvolutionGuide &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="safe-modal-pad fixed inset-0 z-[95] flex items-center justify-center bg-background/90 p-4"
            role="dialog"
            aria-modal="true"
            aria-label={sc.evolutionGuideTitle}
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowEvolutionGuide(false);
            }}
          >
            <div className="w-full max-w-md rounded-2xl border border-border-subtle bg-surface p-5 shadow-2xl">
              <div className="flex items-start justify-between gap-3 border-b border-border-subtle pb-3">
                <div>
                  <h2 className="text-base font-extrabold text-foreground">
                    {sc.evolutionGuideTitle}
                  </h2>
                  <p className="mt-0.5 text-xs text-text-secondary">
                    {sc.evolutionGuideSubtitle}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowEvolutionGuide(false)}
                  aria-label={t.common.close}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border-subtle bg-background text-text-secondary hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Compact Tier I–V Roadmap (authoritative thresholds from rpg-engine.ts) */}
              <div className="mt-4 divide-y divide-border-subtle overflow-hidden rounded-xl border border-border-subtle bg-background">
                {[
                  {
                    tier: "I",
                    req: isAr ? "1–9 نسخ" : "1–9 copies",
                  },
                  {
                    tier: "II",
                    req: isAr ? "10–24 نسخة" : "10–24 copies",
                  },
                  {
                    tier: "III",
                    req: isAr ? "25–50 نسخة" : "25–50 copies",
                  },
                  {
                    tier: "IV",
                    req: isAr ? "51–99 نسخة" : "51–99 copies",
                  },
                  {
                    tier: "V · MAX",
                    req: isAr ? "100 نسخة" : "100 copies",
                  },
                ].map((row, idx) => (
                  <div
                    key={row.tier}
                    className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs"
                  >
                    <span
                      dir="ltr"
                      className={`rounded-md px-2 py-0.5 font-mono text-xs font-bold ${
                        idx === 4
                          ? "bg-accent-primary text-background"
                          : "bg-surface-elevated text-accent-primary"
                      }`}
                    >
                      Tier {row.tier}
                    </span>
                    <span className="shrink-0 font-mono text-xs font-bold text-foreground">
                      {row.req}
                    </span>
                  </div>
                ))}
              </div>

              <div className="mt-3 rounded-xl border border-accent-primary/35 bg-accent-primary/10 px-3.5 py-2.5 text-xs leading-relaxed text-accent-primary">
                {sc.evolutionPreviewNote}
              </div>

              <div className="mt-3 rounded-xl border border-border-subtle bg-background px-3.5 py-2.5 text-xs leading-relaxed text-text-secondary">
                <p className="font-bold text-foreground">
                  {sc.evolutionExceptionsTitle}
                </p>
                <p className="mt-1">{sc.evolutionExceptionsBody}</p>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Interactive 3-Star Crate Reveal Modal */}
      {recentDrop && (
        <CrateRevealModal
          key={recentDrop.crate.id}
          drop={recentDrop}
          remainingCrates={state.unopenedCrates.length}
          isEquipped={isEquipped}
          onEquip={equipCosmetic}
          onOpenNext={() => handleOpenSingle()}
          onClose={() => setRecentDrop(null)}
        />
      )}

      {/* Interactive Cosmetic Inspector & Live Tier Preview Modal */}
      {(() => {
        const inspectedItem = getItemById(inspectedItemId);
        if (!inspectedItem) return null;
        const unlocked =
          inspectedItem.exclusive && inspectedItem.exclusiveGroup
            ? isExclusiveGroupUnlocked(
                inspectedItem.exclusiveGroup,
                accountBadges
              )
            : Boolean(state.inventory[inspectedItem.id]);
        const equipped = isEquipped(inspectedItem.id, inspectedItem.slot);
        const copyCount = state.inventory[inspectedItem.id]
          ? getItemCopyCount(state, inspectedItem.id)
          : 0;
        return (
          <CosmeticPreviewModal
            key={inspectedItem.id}
            item={inspectedItem}
            isUnlocked={unlocked}
            isEquipped={equipped}
            copyCount={copyCount}
            top3Finishes={accountBadges.top3Finishes}
            firstTrialOpen={firstTrialOpen}
            username={state.profile.username}
            boost={state.general.boost}
            auraTier={getEffectiveBoostAuraTier(state)}
            equippedTitle={equippedTitle}
            equippedTitleCount={equippedTitleCount}
            equippedFrame={equippedFrame}
            equippedFrameCount={equippedFrameCount}
            equippedNameColor={equippedNameColor}
            equippedNameColorCount={equippedNameColorCount}
            onEquip={(id) => equipCosmetic(id, inspectedItem.slot)}
            onClose={() => setInspectedItemId(null)}
          />
        );
      })()}

      {/* Dedicated Boost Auras Showcase & Equip Modal */}
      {characterBoostEnabled ? <AuraShowcaseModal
        open={showAurasModal}
        onClose={() => setShowAurasModal(false)}
      /> : showAurasModal && <BoostComingSoon onClose={() => setShowAurasModal(false)} />}
    </div>
  );
}
