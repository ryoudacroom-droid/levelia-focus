"use client";

import { memo, useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  Award,
  Check,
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
import { LiveCountdown } from "@/components/LiveCountdown";
import { getNameColorClass } from "@/components/NameColorText";
import { TitleBadge } from "@/components/TitleBadge";
import { CosmeticPreviewModal } from "@/components/views/CosmeticPreviewModal";
import { CrateRevealModal } from "@/components/views/CrateRevealModal";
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
  getSubscriptionDaysRemaining,
  MAX_ITEM_STACK,
  MAX_LEVEL,
} from "@/lib/rpg-engine";
import { fetchFirstTrialOpen } from "@/lib/storage";
import { useAuth } from "@/store/useAuthStore";
import { useGameStore } from "@/store/useGameStore";
import { useInbox } from "@/store/useInboxStore";
import { useLanguage } from "@/store/useLanguageStore";
import type {
  CatalogItem,
  CrateDropResult,
  ExclusiveGroup,
  ItemSlot,
  NavView,
} from "@/types/game";

const MILESTONE_TRACK = [
  { level: 1, tier: 1 as const, badge: "1★" },
  { level: 25, tier: 2 as const, badge: "2★" },
  { level: 50, tier: 2 as const, badge: "2★" },
  { level: 75, tier: 2 as const, badge: "2★" },
  { level: 100, tier: 3 as const, badge: "3★" },
];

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
  owned: boolean;
  copyCount: number;
  equipped: boolean;
  rarityLabel: string;
  tierLabel: string;
  copiesCounterText: string;
  inspectBtnLabel: string;
  equippedLabel: string;
  equipLabel: string;
  onInspect: (id: string) => void;
  onToggleEquip: (id: string, slot: ItemSlot, currentlyEquipped: boolean) => void;
}

const LockerItemCard = memo(function LockerItemCard({
  item,
  owned,
  copyCount,
  equipped,
  rarityLabel,
  tierLabel,
  copiesCounterText,
  inspectBtnLabel,
  equippedLabel,
  equipLabel,
  onInspect,
  onToggleEquip,
}: LockerItemCardProps) {
  const rarityMeta = RARITY_CONFIG[item.rarity];
  const evo = getCosmeticEvolutionProgress(copyCount);

  return (
    <div
      className={`flex flex-col justify-between rounded-xl border p-3.5 transition-colors ${
        equipped
          ? "border-[#E5A93C] bg-[#1D2028]"
          : owned
          ? "border-[#262A33] bg-[#0E0F12] hover:border-[#6B7280]"
          : "border-[#262A33]/70 bg-[#0E0F12]/60 opacity-75"
      }`}
    >
      <div>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p
              dir="ltr"
              className="truncate text-start text-xs font-extrabold text-[#F4F5F7]"
            >
              {item.name}
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              <span
                className={`rounded-full border px-2 py-0.5 font-mono text-[9px] font-bold uppercase ${rarityMeta.borderClass} ${rarityMeta.textClass}`}
              >
                {rarityLabel}
              </span>
              {owned && (
                <span className="font-mono text-[9px] text-[#9CA3AF]">
                  {tierLabel} · {copiesCounterText}
                </span>
              )}
            </div>
          </div>
          {!owned && (
            <Lock className="h-3.5 w-3.5 shrink-0 text-[#6B7280]" />
          )}
          {equipped && (
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#E5A93C] text-[#0E0F12]">
              <Check className="h-3 w-3 stroke-[3]" />
            </span>
          )}
        </div>

        {/* Visual Preview */}
        <div className="mt-3 flex min-h-12 items-center justify-center rounded-lg border border-[#262A33] bg-[#16181D] px-3 py-2">
          {item.slot === "title" && (
            <TitleBadge item={item} count={Math.max(1, copyCount)} size="sm" />
          )}
          {item.slot === "frame" && (
            <AvatarFrame
              item={item}
              count={Math.max(1, copyCount)}
              size="sm"
            />
          )}
          {item.slot === "nameColor" && (
            <span
              dir="ltr"
              className={`text-sm font-extrabold ${getNameColorClass(
                item,
                Math.max(1, copyCount)
              )}`}
            >
              {item.name}
            </span>
          )}
        </div>

        {/* Evolution progress bar for owned items */}
        {owned && (
          <div className="mt-2.5 h-1 overflow-hidden rounded-full bg-[#262A33]">
            <div
              className="h-full rounded-full bg-[#E5A93C]"
              style={{ width: `${evo.progressPct}%` }}
            />
          </div>
        )}
      </div>

      {/* Actions */}
      <div className="mt-3 flex items-center gap-2">
        <button
          type="button"
          onClick={() => onInspect(item.id)}
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#262A33] bg-[#16181D] text-[#9CA3AF] transition-colors hover:border-[#6B7280] hover:text-[#F4F5F7]"
          aria-label={`${inspectBtnLabel} — ${item.name}`}
          title={inspectBtnLabel}
        >
          <Eye className="h-3.5 w-3.5" />
        </button>
        {owned ? (
          <button
            type="button"
            onClick={() => onToggleEquip(item.id, item.slot, equipped)}
            className={`flex h-8 flex-1 items-center justify-center rounded-lg text-[11px] font-bold transition-colors ${
              equipped
                ? "border border-[#4ADE80]/40 bg-[#4ADE80]/15 text-[#4ADE80]"
                : "bg-[#E5A93C] text-[#0E0F12] hover:opacity-90"
            }`}
          >
            {equipped ? equippedLabel : equipLabel}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onInspect(item.id)}
            className="flex h-8 flex-1 items-center justify-center gap-1 rounded-lg border border-[#262A33] bg-[#16181D] text-[11px] font-semibold text-[#9CA3AF] transition-colors hover:text-[#F4F5F7]"
          >
            <Eye className="h-3 w-3" />
            {inspectBtnLabel}
          </button>
        )}
      </div>
    </div>
  );
});

export interface SeasonsDeepLinkTarget {
  section: "exclusive" | "titles" | "frames";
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
  const { redeemCode, openInbox } = useInbox();
  const { isAr, t } = useLanguage();
  const sc = t.seasonCrates;

  const nowForSub = effectiveNow || state.season.startTimestamp;
  const activeSubTier = useMemo(
    () => getActiveSubscriptionTier(state, nowForSub),
    [state, nowForSub]
  );
  const activeSubDays = useMemo(
    () => getSubscriptionDaysRemaining(state, nowForSub),
    [state, nowForSub]
  );
  const trackInfo = useMemo(
    () => getSeasonTrackInfo(state, nowForSub),
    [state, nowForSub]
  );

  // Accurate Loop 2 Prestige Gating:
  // ONLY Premium (up to Lv. 50) and Legendary (up to Lv. 100) unlock Loop 2.
  // Standard does NOT unlock Loop 2.
  const hasLoop2Pass =
    activeSubTier === "premium" || activeSubTier === "legendary";
  const isInLoop2 = trackInfo.loop === 2;
  const loop1Completed =
    trackInfo.loop === 2 || state.season.level >= MAX_LEVEL;

  const [selectedLoop, setSelectedLoop] = useState<1 | 2>(isInLoop2 ? 2 : 1);
  const [showDropRates, setShowDropRates] = useState(false);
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

  // Catalog lists for the 2x2 Wardrobe & Packs Locker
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

  const [seenMap, setSeenMap] = useState<LockerSeenMap | null>(null);

  useEffect(() => {
    const stored = loadSeenMap();
    if (stored) {
      setSeenMap(stored);
    } else {
      // Seed existing owned items so returning users don't get spurious red dots
      setSeenMap(ownedIdsByCategory);
      saveSeenMap(ownedIdsByCategory);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
        saveSeenMap(next);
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

  // Smart deep-link from Home (Title -> titles / exclusive, Frame -> frames / exclusive)
  useEffect(() => {
    if (!initialTarget) return;
    handleOpenLocker(initialTarget.section);
    onConsumeTarget?.();
  }, [initialTarget, handleOpenLocker, onConsumeTarget]);

  // Escape key & scroll lock for Drop Rates and Locker modals
  useEffect(() => {
    if (!showDropRates && !openLocker) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (inspectedItemId) return;
        if (showDropRates) setShowDropRates(false);
        else if (openLocker) setOpenLocker(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [showDropRates, openLocker, inspectedItemId]);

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

  // Loop 1 & Loop 2 computed progress
  const loop1Level = isInLoop2 ? MAX_LEVEL : state.season.level;
  const loop1Exp = isInLoop2 ? EXP_PER_LEVEL : state.season.exp;
  const loop1Pct = Math.min(100, ((loop1Level - 1) / (MAX_LEVEL - 1)) * 100);

  const loop2MaxForUser = activeSubTier === "legendary" ? 100 : 50;
  const loop2Level = isInLoop2 ? trackInfo.level : 0;
  const loop2Exp = isInLoop2 ? trackInfo.levelExp : 0;
  const loop2Pct = isInLoop2
    ? Math.min(100, (loop2Level / MAX_LEVEL) * 100)
    : 0;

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
      const drop = openSingleCrate(crateId);
      if (drop) {
        setHaulDrops(null);
        setRecentDrop(drop);
      }
    },
    [openSingleCrate]
  );

  const handleOpenAll = useCallback(() => {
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
    <div className="space-y-4 animate-float-in">
      {/* 1. Compact Seasons Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-2.5">
          <h1 className="text-xl font-extrabold tracking-tight text-[#F4F5F7] sm:text-2xl">
            {t.nav.seasonCrates}
          </h1>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#262A33] bg-[#16181D] px-2.5 py-1 font-mono text-[11px] font-semibold text-[#9CA3AF]">
            <span>{sc.seasonBadge(state.season.number)}</span>
            <span className="text-[#6B7280]">·</span>
            <Clock className="h-3 w-3 text-[#E5A93C]" />
            <LiveCountdown
              kind="season"
              offsetMs={state.dev.simulatedDayOffset * DAY_MS}
              fallbackTimestamp={state.season.startTimestamp}
              className="text-[#F4F5F7]"
            />
          </span>
          {activeSubTier !== "none" && (
            <span className="inline-flex items-center gap-1 rounded-full border border-[#E5A93C]/40 bg-[#E5A93C]/10 px-2.5 py-1 font-mono text-[10px] font-bold text-[#E5A93C]">
              <Sparkles className="h-3 w-3" />
              {t.topUp.activeSubLabel(activeSubTier, activeSubDays)}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => setShowDropRates(true)}
          aria-label={sc.dropRatesModalTitle}
          title={sc.dropRatesModalTitle}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#262A33] bg-[#16181D] text-[#9CA3AF] transition-colors hover:border-[#E5A93C] hover:text-[#E5A93C]"
        >
          <Info className="h-4 w-4" />
        </button>
      </div>

      {/* Crisp Unclaimed Crates Action Banner */}
      {state.unopenedCrates.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E5A93C]/50 bg-[#16181D] px-4 py-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#E5A93C]/15 text-[#E5A93C]">
              <Gift className="h-4.5 w-4.5" />
            </span>
            <div>
              <p className="text-sm font-extrabold text-[#F4F5F7]">
                {sc.unclaimedCratesBanner(state.unopenedCrates.length)}
              </p>
              <p className="text-[11px] text-[#9CA3AF]">
                {sc.openNext}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleOpenSingle()}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#E5A93C] px-4 text-xs font-extrabold text-[#0E0F12] transition-opacity hover:opacity-90"
            >
              <PackageOpen className="h-3.5 w-3.5" />
              {sc.openSingleShort}
            </button>
            {state.unopenedCrates.length > 1 && (
              <button
                type="button"
                onClick={handleOpenAll}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#262A33] bg-[#1D2028] px-3.5 text-xs font-bold text-[#F4F5F7] transition-colors hover:border-[#E5A93C]/60 hover:text-[#E5A93C]"
              >
                {sc.openAllShort}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Bulk Open All Summary (shown only right after opening multiple crates) */}
      {haulDrops && haulDrops.length > 0 && (
        <div className="rounded-2xl border border-[#262A33] bg-[#16181D] p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#F4F5F7]">
              {sc.haulTitle(haulDrops.length)}
            </h3>
            <button
              type="button"
              onClick={() => setHaulDrops(null)}
              className="rounded-lg p-1 text-[#9CA3AF] hover:bg-[#1D2028] hover:text-[#F4F5F7]"
              aria-label={t.common.close}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="mt-3 grid max-h-60 gap-2 overflow-y-auto pe-1 sm:grid-cols-2 lg:grid-cols-3">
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
                  className="flex items-center justify-between gap-2 rounded-xl border border-[#262A33] bg-[#0E0F12] p-2.5"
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
                      className="text-start text-[10px] text-[#9CA3AF]"
                    >
                      {parts.join(" · ")}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => equipCosmetic(drop.item.id, drop.item.slot)}
                    disabled={equipped || drop.allocations.length === 0}
                    className={`shrink-0 rounded-lg px-2 py-1 text-[10px] font-bold transition-colors ${
                      equipped
                        ? "bg-[#4ADE80]/15 text-[#4ADE80]"
                        : "bg-[#E5A93C] text-[#0E0F12] disabled:opacity-40"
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

      {/* 2. Clean 1–100 Progress Track & Accurate Loop 2 Prestige Gating */}
      <section className="rounded-2xl border border-[#262A33] bg-[#16181D] p-4 sm:p-5">
        {/* Loop Switcher */}
        <div
          role="tablist"
          aria-label="Season Loops"
          className="grid grid-cols-2 gap-1 rounded-xl border border-[#262A33] bg-[#0E0F12] p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={selectedLoop === 1}
            onClick={() => setSelectedLoop(1)}
            className={`rounded-lg py-2 text-xs font-bold transition-colors ${
              selectedLoop === 1
                ? "bg-[#E5A93C] text-[#0E0F12]"
                : "text-[#9CA3AF] hover:text-[#F4F5F7]"
            }`}
          >
            {sc.loop1Toggle}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={selectedLoop === 2}
            onClick={() => setSelectedLoop(2)}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition-colors ${
              selectedLoop === 2
                ? "bg-[#E5A93C] text-[#0E0F12]"
                : "text-[#9CA3AF] hover:text-[#F4F5F7]"
            }`}
          >
            {!hasLoop2Pass && <Lock className="h-3.5 w-3.5" />}
            <span>{sc.loop2Toggle}</span>
          </button>
        </div>

        {/* Loop 1 Content */}
        {selectedLoop === 1 && (
          <div className="mt-4 space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div className="flex items-baseline gap-2">
                <span
                  dir="ltr"
                  className="font-mono text-xl font-extrabold text-[#F4F5F7]"
                >
                  Lv. {loop1Level}
                </span>
                <span dir="ltr" className="font-mono text-xs text-[#6B7280]">
                  / {MAX_LEVEL}
                </span>
                {isInLoop2 && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#4ADE80]/15 px-2 py-0.5 text-[10px] font-bold text-[#4ADE80]">
                    <Check className="h-3 w-3" />
                    {t.character.done}
                  </span>
                )}
              </div>
              <span dir="ltr" className="font-mono text-xs text-[#9CA3AF]">
                {loop1Exp}/{EXP_PER_LEVEL} EXP
              </span>
            </div>

            <div className="h-2.5 overflow-hidden rounded-full bg-[#262A33]">
              <div
                className="h-full rounded-full bg-[#E5A93C] transition-all duration-300"
                style={{ width: `${Math.max(2, loop1Pct)}%` }}
              />
            </div>

            <div className="grid grid-cols-5 gap-1.5 sm:gap-2">
              {MILESTONE_TRACK.map((m) => {
                const reached = loop1Level >= m.level;
                const isJackpot = m.tier === 3;
                return (
                  <div
                    key={m.level}
                    className={`flex flex-col items-center justify-center rounded-xl border px-1.5 py-2.5 text-center transition-colors ${
                      reached
                        ? "border-[#4ADE80]/50 bg-[#4ADE80]/10 text-[#4ADE80]"
                        : isJackpot
                        ? "border-[#E5A93C]/65 bg-[#0E0F12] text-[#E5A93C]"
                        : "border-[#262A33] bg-[#0E0F12] text-[#9CA3AF]"
                    }`}
                  >
                    <span dir="ltr" className="font-mono text-xs font-extrabold">
                      {m.badge}
                    </span>
                    <span
                      dir="ltr"
                      className="mt-0.5 font-mono text-[10px] opacity-85"
                    >
                      Lv.{m.level}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Loop 2 Content */}
        {selectedLoop === 2 && !hasLoop2Pass && (
          <div className="mt-4 flex flex-col items-center rounded-xl border border-[#262A33] bg-[#0E0F12] px-5 py-7 text-center">
            <span className="flex h-11 w-11 items-center justify-center rounded-full border border-[#262A33] bg-[#16181D] text-[#E5A93C]">
              <Lock className="h-5 w-5" />
            </span>
            <p className="mt-3 max-w-md text-sm font-medium leading-relaxed text-[#F4F5F7]">
              {sc.loop2LockedMsg}
            </p>
            <button
              type="button"
              onClick={goToTreasury}
              className="mt-4 inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-[#E5A93C] px-5 text-xs font-extrabold text-[#0E0F12] transition-opacity hover:opacity-90"
            >
              {sc.goToTreasuryBtn}
            </button>
          </div>
        )}

        {selectedLoop === 2 && hasLoop2Pass && (
          <div className="mt-4 space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div className="flex items-baseline gap-2">
                <span
                  dir="ltr"
                  className="font-mono text-xl font-extrabold text-[#F4F5F7]"
                >
                  Lv. {loop2Level}
                </span>
                <span dir="ltr" className="font-mono text-xs text-[#6B7280]">
                  / {loop2MaxForUser}
                </span>
                <span className="rounded-full border border-[#E5A93C]/40 bg-[#E5A93C]/10 px-2 py-0.5 text-[10px] font-bold uppercase text-[#E5A93C]">
                  {activeSubTier}
                </span>
              </div>
              <span dir="ltr" className="font-mono text-xs text-[#9CA3AF]">
                {loop2Exp}/{EXP_PER_LEVEL} EXP
              </span>
            </div>

            {!loop1Completed && (
              <p className="rounded-lg border border-[#262A33] bg-[#0E0F12] px-3 py-2 text-xs text-[#9CA3AF]">
                {sc.loop2CompleteLoop1First}
              </p>
            )}

            <div className="h-2.5 overflow-hidden rounded-full bg-[#262A33]">
              <div
                className="h-full rounded-full bg-[#E5A93C] transition-all duration-300"
                style={{ width: `${loop2Pct}%` }}
              />
            </div>

            <div className="grid grid-cols-5 gap-1.5 sm:gap-2">
              {MILESTONE_TRACK.map((m) => {
                const isLockedForPremium =
                  activeSubTier === "premium" && m.level > 50;
                const reached = !isLockedForPremium && loop2Level >= m.level;
                const isJackpot = m.tier === 3;

                if (isLockedForPremium) {
                  return (
                    <button
                      key={m.level}
                      type="button"
                      onClick={goToTreasury}
                      title={sc.legendaryPassBadge}
                      className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#262A33] bg-[#0E0F12] px-1.5 py-2.5 text-center text-[#6B7280] transition-colors hover:border-[#E5A93C]/60 hover:text-[#E5A93C]"
                    >
                      <Lock className="h-3.5 w-3.5" />
                      <span
                        dir="ltr"
                        className="mt-0.5 font-mono text-[10px] font-bold"
                      >
                        Lv.{m.level}
                      </span>
                    </button>
                  );
                }

                return (
                  <div
                    key={m.level}
                    className={`flex flex-col items-center justify-center rounded-xl border px-1.5 py-2.5 text-center transition-colors ${
                      reached
                        ? "border-[#4ADE80]/50 bg-[#4ADE80]/10 text-[#4ADE80]"
                        : isJackpot
                        ? "border-[#E5A93C]/65 bg-[#0E0F12] text-[#E5A93C]"
                        : "border-[#262A33] bg-[#0E0F12] text-[#9CA3AF]"
                    }`}
                  >
                    <span dir="ltr" className="font-mono text-xs font-extrabold">
                      {m.badge}
                    </span>
                    <span
                      dir="ltr"
                      className="mt-0.5 font-mono text-[10px] opacity-85"
                    >
                      Lv.{m.level}
                    </span>
                  </div>
                );
              })}
            </div>

            {activeSubTier === "premium" && (
              <button
                type="button"
                onClick={goToTreasury}
                className="flex w-full items-center justify-between gap-2 rounded-xl border border-[#262A33] bg-[#0E0F12] px-3.5 py-2.5 text-xs transition-colors hover:border-[#E5A93C]/60"
              >
                <span className="inline-flex items-center gap-2 font-semibold text-[#9CA3AF]">
                  <Lock className="h-3.5 w-3.5 text-[#E5A93C]" />
                  <span>Lv. 51–100 · {sc.legendaryPassBadge}</span>
                </span>
                <span className="font-bold text-[#E5A93C]">
                  {sc.goToTreasuryBtn} →
                </span>
              </button>
            )}
          </div>
        )}
      </section>

      {/* 3. Clean 2x2 Wardrobe & Packs Locker */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-extrabold text-[#F4F5F7]">
            {sc.wardrobeAndPacksTitle}
          </h2>

          {/* Compact Live Equipped Preview */}
          <div className="inline-flex items-center gap-2.5 rounded-full border border-[#262A33] bg-[#16181D] py-1 pe-3 ps-1.5">
            <AvatarFrame
              item={equippedFrame}
              count={equippedFrameCount}
              size="sm"
            />
            <div className="flex items-center gap-1.5">
              <span
                dir="ltr"
                className={`text-xs font-extrabold ${getNameColorClass(
                  equippedNameColor,
                  equippedNameColorCount
                )}`}
              >
                {state.profile.username}
              </span>
              {state.general.boost > 0 && (
                <span className="rounded bg-[#E5A93C]/15 px-1.5 py-0.5 font-mono text-[9px] font-bold text-[#E5A93C]">
                  {toRoman(state.general.boost)}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          {lockerCards.map(({ key, label, owned, total, Icon }) => {
            const hasUnseen = unseenByCategory[key];
            return (
              <button
                key={key}
                type="button"
                onClick={() => handleOpenLocker(key)}
                className="relative flex flex-col items-start justify-between rounded-2xl border border-[#262A33] bg-[#16181D] p-4 text-start transition-colors hover:border-[#E5A93C]/60 hover:bg-[#1D2028]"
              >
                {hasUnseen && (
                  <span
                    className="absolute end-3 top-3 h-2.5 w-2.5 rounded-full bg-[#EF4444]"
                    aria-label={t.common.newBadge}
                  />
                )}
                <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#262A33] bg-[#0E0F12] text-[#E5A93C]">
                  <Icon className="h-5 w-5" />
                </span>
                <div className="mt-4 w-full">
                  <p className="truncate text-sm font-extrabold text-[#F4F5F7]">
                    {label}
                  </p>
                  <p
                    dir="ltr"
                    className="mt-0.5 font-mono text-xs text-[#9CA3AF]"
                  >
                    {owned} / {total}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 4. Compact Promo Code Card */}
      <section className="rounded-2xl border border-[#262A33] bg-[#16181D] p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <Ticket className="h-4.5 w-4.5 shrink-0 text-[#E5A93C]" />
            <div>
              <h3 className="text-sm font-bold text-[#F4F5F7]">
                {t.redeemCode.title}
              </h3>
              <p className="text-[11px] text-[#6B7280]">
                {t.redeemCode.subtitle}
              </p>
            </div>
          </div>

          <form
            onSubmit={(e) => void handleRedeem(e)}
            className="flex w-full gap-2 sm:w-auto sm:min-w-[300px]"
          >
            <input
              type="text"
              dir="ltr"
              value={promoInput}
              onChange={(e) => {
                setPromoInput(e.target.value.toUpperCase().replace(/\s+/g, ""));
                if (redeemFeedback) setRedeemFeedback(null);
              }}
              placeholder={t.redeemCode.placeholder}
              className="min-w-0 flex-1 rounded-xl border border-[#262A33] bg-[#0E0F12] px-3 py-2 font-mono text-xs font-bold uppercase text-[#F4F5F7] placeholder:font-sans placeholder:font-normal placeholder:text-[#6B7280] outline-none focus:border-[#E5A93C]"
            />
            <button
              type="submit"
              disabled={
                redeeming || (mode === "authenticated" && !promoInput.trim())
              }
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#E5A93C] px-4 py-2 text-xs font-extrabold text-[#0E0F12] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {redeeming ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                t.redeemCode.redeemBtn
              )}
            </button>
          </form>
        </div>

        {redeemFeedback && (
          <div
            className={`mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
              redeemFeedback.ok
                ? "border-[#4ADE80]/40 bg-[#4ADE80]/10 text-[#4ADE80]"
                : "border-rose-500/40 bg-rose-500/10 text-rose-300"
            }`}
          >
            <p className="font-semibold">{redeemFeedback.message}</p>
            {redeemFeedback.ok && (
              <button
                type="button"
                onClick={openInbox}
                className="inline-flex items-center gap-1 rounded-lg bg-[#4ADE80] px-2.5 py-1 text-[11px] font-extrabold text-[#0E0F12]"
              >
                <Mail className="h-3 w-3" />
                {t.redeemCode.openInboxBtn}
              </button>
            )}
          </div>
        )}
      </section>

      {/* Drop Rates Modal (No backdrop-blur) */}
      {showDropRates &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="safe-modal-pad fixed inset-0 z-[90] flex items-center justify-center bg-[#0E0F12]/90 p-4"
            role="dialog"
            aria-modal="true"
            aria-label={sc.dropRatesModalTitle}
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowDropRates(false);
            }}
          >
            <div className="w-full max-w-md rounded-2xl border border-[#262A33] bg-[#16181D] p-5">
              <div className="flex items-center justify-between gap-2 border-b border-[#262A33] pb-3">
                <h2 className="text-base font-extrabold text-[#F4F5F7]">
                  {sc.dropRatesModalTitle}
                </h2>
                <button
                  type="button"
                  onClick={() => setShowDropRates(false)}
                  aria-label={t.common.close}
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-[#262A33] bg-[#0E0F12] text-[#9CA3AF] hover:text-[#F4F5F7]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-4 space-y-2.5 font-mono text-[11px]">
                <div
                  dir="ltr"
                  className="rounded-xl border border-[#262A33] bg-[#0E0F12] p-3 text-start text-[#F4F5F7]"
                >
                  {sc.star1OddsLine}
                </div>
                <div
                  dir="ltr"
                  className="rounded-xl border border-[#262A33] bg-[#0E0F12] p-3 text-start text-[#F4F5F7]"
                >
                  {sc.star2OddsLine}
                </div>
                <div
                  dir="ltr"
                  className="rounded-xl border border-[#E5A93C]/50 bg-[#0E0F12] p-3 text-start text-[#E5A93C]"
                >
                  {sc.star3OddsLine}
                </div>
              </div>

              <p className="mt-3 text-[11px] leading-relaxed text-[#9CA3AF]">
                {sc.antiMaxOddsNote}
              </p>

              <p className="mt-3 rounded-xl border border-[#262A33] bg-[#0E0F12] px-3 py-2 text-[11px] text-[#9CA3AF]">
                {isAr
                  ? "الصناديق تُمنح عند كل مستوى موسمي. Loop 2 متاح لمشتركي المميز (Lv. 1–50) والأسطوري (Lv. 1–100)."
                  : "Crates drop at every Season Level. Loop 2 is available for Premium (Lv. 1–50) and Legendary (Lv. 1–100) pass subscribers."}
              </p>
            </div>
          </div>,
          document.body
        )}

      {/* Focused Locker Category Modal (2-Column Grid, No backdrop-blur) */}
      {openLocker &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="safe-modal-pad fixed inset-0 z-[80] flex items-end justify-center bg-[#0E0F12]/90 sm:items-center sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-label={activeLockerMeta?.label ?? sc.wardrobeAndPacksTitle}
            onClick={(e) => {
              if (e.target === e.currentTarget) setOpenLocker(null);
            }}
          >
            <div className="flex max-h-[86dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-2xl border border-[#262A33] bg-[#16181D] sm:rounded-2xl">
              {/* Modal Header */}
              <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[#262A33] px-4 py-3.5 sm:px-5">
                <div className="flex items-center gap-2.5">
                  {activeLockerMeta && (
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#262A33] bg-[#0E0F12] text-[#E5A93C]">
                      <activeLockerMeta.Icon className="h-4 w-4" />
                    </span>
                  )}
                  <div>
                    <h2 className="text-sm font-extrabold text-[#F4F5F7] sm:text-base">
                      {activeLockerMeta?.label}
                    </h2>
                    {activeLockerMeta && (
                      <p dir="ltr" className="font-mono text-[10px] text-[#9CA3AF]">
                        {activeLockerMeta.owned} / {activeLockerMeta.total}
                      </p>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setOpenLocker(null)}
                  aria-label={t.common.close}
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-[#262A33] bg-[#0E0F12] text-[#9CA3AF] hover:text-[#F4F5F7]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Modal Content */}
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
                              ? "border-[#E5A93C]/50 bg-[#0E0F12]"
                              : "border-[#262A33] bg-[#0E0F12]"
                          }`}
                        >
                          <div>
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#262A33] bg-[#16181D] text-[#E5A93C]">
                                  <TrioIcon className="h-4 w-4" />
                                </span>
                                <div>
                                  <h3 className="text-xs font-extrabold text-[#F4F5F7]">
                                    {trio.name}
                                  </h3>
                                  <p className="text-[10px] text-[#9CA3AF]">
                                    {trioCopy.tagline}
                                  </p>
                                </div>
                              </div>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => setInspectedItemId(trio.titleId)}
                                  className="rounded-full border border-[#262A33] bg-[#16181D] p-1 text-[#9CA3AF] hover:text-[#F4F5F7]"
                                  aria-label={`${t.cosmeticInspector.inspectBtn} — ${trio.name}`}
                                >
                                  <Eye className="h-3 w-3" />
                                </button>
                                <span
                                  className={`rounded-full px-2 py-0.5 font-mono text-[9px] font-bold uppercase ${
                                    unlocked
                                      ? "bg-[#4ADE80]/15 text-[#4ADE80]"
                                      : "bg-[#1D2028] text-[#6B7280]"
                                  }`}
                                >
                                  {unlocked ? t.common.unlocked : t.common.locked}
                                </span>
                              </div>
                            </div>

                            <div className="mt-3 flex items-center gap-3 rounded-lg border border-[#262A33] bg-[#16181D] p-2.5">
                              <div
                                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#0E0F12] ${
                                  frameItem?.ringClass ??
                                  "border border-[#262A33]"
                                }`}
                              >
                                <User className="h-5 w-5 text-[#F4F5F7]" />
                              </div>
                              <div className="min-w-0">
                                <p
                                  className={`truncate text-sm font-extrabold ${
                                    colorItem?.previewClass ?? "text-[#F4F5F7]"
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
                              <div className="mt-2.5 space-y-1.5 rounded-lg border border-[#262A33] bg-[#16181D] p-2.5">
                                <div className="flex flex-wrap items-center justify-between gap-1 text-[10px]">
                                  <span className="font-semibold text-[#E5A93C]">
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
                                    <span dir="ltr" className="font-mono text-[#E5A93C]">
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
                                        className={`rounded border px-1 py-1 font-mono text-[8px] font-bold ${
                                          selected
                                            ? "border-[#E5A93C] bg-[#E5A93C] text-[#0E0F12]"
                                            : "border-[#262A33] bg-[#0E0F12] text-[#9CA3AF]"
                                        }`}
                                      >
                                        {pt.label}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            )}

                            <div className="mt-2.5 grid grid-cols-3 gap-1.5 text-[10px]">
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
                                      ? "border-[#4ADE80]/50 bg-[#4ADE80]/10 text-[#4ADE80]"
                                      : "border-[#262A33] bg-[#16181D] text-[#9CA3AF]"
                                  }`}
                                >
                                  <p className="font-mono text-[8px] uppercase opacity-75">
                                    {label} {on ? "✓" : ""}
                                  </p>
                                  <p
                                    dir="ltr"
                                    className="mt-0.5 truncate font-semibold text-[#F4F5F7]"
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
                                    ? "border border-[#4ADE80]/40 bg-[#4ADE80]/15 text-[#4ADE80]"
                                    : "bg-[#E5A93C] text-[#0E0F12] hover:opacity-90"
                                }`}
                              >
                                {fullTrioOn
                                  ? sc.fullTrioEquipped
                                  : sc.equipFullTrio}
                              </button>
                            ) : (
                              <div className="flex flex-wrap items-center justify-center gap-1.5 rounded-xl border border-[#262A33] bg-[#16181D] px-2.5 py-2 text-center text-[10px] font-semibold text-[#9CA3AF]">
                                <Lock className="h-3 w-3 shrink-0 text-[#E5A93C]" />
                                <span>{trioCopy.unlockCondition}</span>
                                {isFirstTrial && !firstTrialOpen && (
                                  <span className="rounded-full bg-[#1D2028] px-1.5 py-0.5 font-mono text-[9px] text-rose-400">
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
                      const evo = getCosmeticEvolutionProgress(copyCount);
                      const equipped = isEquipped(item.id, item.slot);
                      return (
                        <LockerItemCard
                          key={item.id}
                          item={item}
                          owned={owned}
                          copyCount={copyCount}
                          equipped={equipped}
                          rarityLabel={sc.rarities[item.rarity]}
                          tierLabel={sc.tierLabel(evo.tier)}
                          copiesCounterText={sc.copiesCounter(
                            copyCount,
                            MAX_ITEM_STACK
                          )}
                          inspectBtnLabel={t.cosmeticInspector.inspectBtn}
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
    </div>
  );
}
