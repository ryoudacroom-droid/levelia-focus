"use client";

import { memo, useCallback, useEffect, useMemo, useState } from "react";
import {
  Award,
  Clock,
  Crown,
  Eye,
  Gift,
  Loader2,
  Lock,
  Mail,
  Megaphone,
  Palette,
  PackageOpen,
  Shield,
  ShieldCheck,
  Sparkles,
  Store,
  Tag,
  Ticket,
  Trophy,
  User,
  X,
  Zap,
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
import {
  getBoostAuraStyle,
  RARITY_CONFIG,
  toRoman,
} from "@/lib/rarity";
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
  normalizeCrateType,
} from "@/lib/rpg-engine";
import { fetchFirstTrialOpen } from "@/lib/storage";
import { useAuth } from "@/store/useAuthStore";
import { useGameStore } from "@/store/useGameStore";
import { useInbox } from "@/store/useInboxStore";
import { useLanguage } from "@/store/useLanguageStore";
import type { CatalogItem, Crate, CrateDropResult, ExclusiveGroup, ItemSlot, NavView } from "@/types/game";

const MILESTONE_TRACK = [
  { level: 1, tier: 1 as const, badge: "1★" },
  { level: 25, tier: 2 as const, badge: "2★" },
  { level: 50, tier: 2 as const, badge: "2★" },
  { level: 75, tier: 2 as const, badge: "2★" },
  { level: 100, tier: 3 as const, badge: "3★" },
];

const TOP3_PREVIEW_TIERS: Array<{ tier: 1 | 2 | 3 | 4 | 5; sampleCount: number; label: string }> = [
  { tier: 1, sampleCount: 1, label: "I (1–9)" },
  { tier: 2, sampleCount: 10, label: "II (10–24)" },
  { tier: 3, sampleCount: 25, label: "III (25–50)" },
  { tier: 4, sampleCount: 51, label: "IV (51–100)" },
  { tier: 5, sampleCount: 101, label: "V (100+)" },
];

function getTrioIcon(group: ExclusiveGroup) {
  if (group === "owner") return Crown;
  if (group === "admin") return ShieldCheck;
  if (group === "promoter") return Megaphone;
  if (group === "firstTrial") return Award;
  return Trophy;
}

interface CrateQueueCardProps {
  crate: Crate;
  star3Label: string;
  star2Label: string;
  star1Label: string;
  inboxGiftLabel: string;
  starterGiftLabel: string;
  lvRewardLabel: (lv: number) => string;
  onOpen: (crateId: string) => void;
}

const CrateQueueCard = memo(function CrateQueueCard({
  crate,
  star3Label,
  star2Label,
  star1Label,
  inboxGiftLabel,
  starterGiftLabel,
  lvRewardLabel,
  onOpen,
}: CrateQueueCardProps) {
  const crateType = normalizeCrateType(crate.type as string);
  const isStar3 = crateType === "star3";
  const isStar2 = crateType === "star2";
  return (
    <button
      type="button"
      onClick={() => onOpen(crate.id)}
      className={`cv-auto-crate group flex flex-col items-center rounded-xl border p-4 text-center transition-transform hover:-translate-y-0.5 ${
        isStar3
          ? "border-amber-300/80 bg-gradient-to-b from-amber-500/25 via-fuchsia-950/30 to-slate-950/85 shadow-[0_0_26px_-6px_rgba(251,191,36,0.7)] hover:border-amber-200"
          : isStar2
          ? "border-sky-400/75 bg-gradient-to-b from-sky-500/20 to-slate-950/85 shadow-[0_0_22px_-8px_rgba(56,189,248,0.6)] hover:border-sky-300"
          : "border-slate-700/80 bg-gradient-to-b from-slate-800/40 to-slate-950/85 hover:border-sky-400/55"
      }`}
    >
      <div
        className={`flex h-12 w-12 items-center justify-center rounded-xl border transition-transform group-hover:scale-105 ${
          isStar3
            ? "border-amber-200/80 bg-amber-500/25 text-amber-200"
            : isStar2
            ? "border-sky-300/70 bg-sky-500/20 text-sky-200"
            : "border-slate-600/70 bg-slate-800/70 text-slate-200"
        }`}
      >
        {isStar3 ? (
          <Crown className="h-6 w-6" />
        ) : isStar2 ? (
          <Sparkles className="h-6 w-6" />
        ) : (
          <Gift className="h-6 w-6" />
        )}
      </div>
      <span
        className={`mt-2.5 text-xs font-bold ${
          isStar3
            ? "text-amber-200"
            : isStar2
            ? "text-sky-200"
            : "text-slate-200"
        }`}
      >
        {isStar3 ? star3Label : isStar2 ? star2Label : star1Label}
      </span>
      <span className="mt-0.5 font-mono text-[10px] text-slate-400">
        {crate.sourceLevel === 0
          ? inboxGiftLabel
          : crate.sourceLevel === 1
          ? starterGiftLabel
          : lvRewardLabel(crate.sourceLevel)}
      </span>
    </button>
  );
});

interface WardrobeItemCardProps {
  item: CatalogItem;
  owned: boolean;
  copyCount: number;
  equipped: boolean;
  rarityLabel: string;
  tierLabel: string;
  maxTierBadge: string;
  copiesCounterText: string;
  nextTierText: string;
  inspectBtnLabel: string;
  equippedLabel: string;
  equipLabel: string;
  onInspect: (itemId: string) => void;
  onToggleEquip: (itemId: string, slot: ItemSlot, currentlyEquipped: boolean) => void;
}

const WardrobeItemCard = memo(function WardrobeItemCard({
  item,
  owned,
  copyCount,
  equipped,
  rarityLabel,
  tierLabel,
  maxTierBadge,
  copiesCounterText,
  nextTierText,
  inspectBtnLabel,
  equippedLabel,
  equipLabel,
  onInspect,
  onToggleEquip,
}: WardrobeItemCardProps) {
  const evo = getCosmeticEvolutionProgress(copyCount);
  const isTitle = item.slot === "title";
  const rarityMeta = RARITY_CONFIG[item.rarity];

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onInspect(item.id)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onInspect(item.id);
        }
      }}
      className={`cv-auto-card group flex cursor-pointer flex-col justify-between rounded-xl border p-4 transition-transform hover:-translate-y-0.5 ${
        owned
          ? `${rarityMeta.borderClass} ${rarityMeta.bgClass} ${
              equipped ? rarityMeta.glowClass : ""
            } hover:brightness-110`
          : "border-slate-800/80 bg-slate-950/60 opacity-80 hover:border-sky-400/50 hover:opacity-100"
      }`}
    >
      <div>
        <div className="flex items-center justify-between gap-2">
          <span
            className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider ${rarityMeta.badgeClass}`}
          >
            {rarityLabel}
          </span>
          <div className="flex items-center gap-1.5">
            {owned ? (
              <span
                dir="ltr"
                className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                  evo.tier === 5
                    ? "border border-amber-300/70 bg-amber-500/20 text-amber-100"
                    : evo.tier >= 3
                    ? "border border-sky-400/50 bg-sky-500/15 text-sky-200"
                    : "bg-slate-800/80 text-slate-300"
                }`}
              >
                {evo.tier === 5 ? maxTierBadge : tierLabel}
              </span>
            ) : (
              <Lock className="h-3.5 w-3.5 text-slate-500" />
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onInspect(item.id);
              }}
              title={inspectBtnLabel}
              aria-label={`${inspectBtnLabel} — ${item.name}`}
              className="rounded-md border border-slate-700/70 bg-slate-900/80 p-1 text-slate-400 transition hover:border-sky-400/60 hover:text-sky-200"
            >
              <Eye className="h-3 w-3" />
            </button>
          </div>
        </div>

        <div className="mt-3 flex items-center gap-3">
          {item.slot === "frame" && (
            <AvatarFrame
              item={item}
              count={owned ? copyCount : 1}
              size="sm"
            />
          )}
          <div className="min-w-0 flex-1">
            {isTitle ? (
              <div className="mb-1">
                <TitleBadge
                  item={item}
                  count={owned ? copyCount : 1}
                  size="sm"
                />
              </div>
            ) : (
              <h3
                dir="ltr"
                className={`truncate text-sm font-extrabold text-start ${
                  item.slot === "nameColor"
                    ? getNameColorClass(item, owned ? copyCount : 1)
                    : rarityMeta.textClass
                }`}
              >
                {item.name}
              </h3>
            )}
            <p className="mt-0.5 text-[11px] leading-snug text-slate-400">
              {item.description}
            </p>
          </div>
        </div>

        {owned && (
          <div className="mt-3 space-y-1 rounded-lg border border-slate-800/90 bg-slate-950/60 px-2.5 py-2">
            <div className="flex items-center justify-between font-mono text-[10px]">
              <span className="text-slate-400">{copiesCounterText}</span>
              <span
                className={
                  evo.tier === 5 ? "font-bold text-amber-300" : "text-sky-300"
                }
              >
                {nextTierText}
              </span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  evo.tier === 5
                    ? "bg-gradient-to-r from-amber-300 via-sky-300 to-fuchsia-400"
                    : evo.tier === 4
                    ? "bg-gradient-to-r from-purple-400 to-amber-300"
                    : "bg-gradient-to-r from-sky-500 to-cyan-300"
                }`}
                style={{ width: `${evo.progressPct}%` }}
              />
            </div>
          </div>
        )}
      </div>

      <div className="mt-4">
        {owned ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleEquip(item.id, item.slot, equipped);
            }}
            className={`w-full rounded-lg px-3 py-1.5 text-xs font-bold transition ${
              equipped
                ? "border border-emerald-400/50 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30"
                : "bg-slate-800/90 text-slate-100 hover:bg-sky-500/25 hover:text-sky-100"
            }`}
          >
            {equipped ? `${equippedLabel} ✓` : equipLabel}
          </button>
        ) : (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onInspect(item.id);
            }}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-1.5 text-[11px] font-medium text-slate-400 transition hover:border-sky-400/50 hover:text-sky-200"
          >
            <Eye className="h-3 w-3" />
            {inspectBtnLabel}
          </button>
        )}
      </div>
    </div>
  );
});

export function SeasonCratesView({
  onNavigate,
}: {
  onNavigate?: (view: NavView) => void;
} = {}) {
  const {
    state,
    effectiveNow,
    openSingleCrate,
    openAllUnopenedCrates,
    equipCosmetic,
  } = useGameStore();
  const { accountBadges, mode, openAuthModal } = useAuth();
  const { redeemCode, openInbox } = useInbox();
  const { t } = useLanguage();

  const slotTabs: Array<{ id: ItemSlot; label: string; Icon: typeof Tag }> = [
    { id: "title", label: t.seasonCrates.tabTitles, Icon: Tag },
    { id: "frame", label: t.seasonCrates.tabFrames, Icon: Shield },
    { id: "nameColor", label: t.seasonCrates.tabColors, Icon: Palette },
  ];

  const [activeSlot, setActiveSlot] = useState<ItemSlot>("title");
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
      setRedeemFeedback({
        ok: true,
        message: t.redeemCode.successTitle,
      });
    } else {
      const msg = res.errorCode
        ? t.redeemCode.errors[res.errorCode]
        : res.error ?? t.redeemCode.errors.INVALID_CODE;
      setRedeemFeedback({ ok: false, message: msg });
    }
  };

  useEffect(() => {
    let active = true;
    void fetchFirstTrialOpen().then((isOpen) => {
      if (active) setFirstTrialOpen(isOpen);
    });
    return () => {
      active = false;
    };
  }, []);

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

  const seasonOverallPct = Math.min(
    100,
    ((state.season.level - 1) / (MAX_LEVEL - 1)) * 100
  );
  const seasonLevelPct = Math.min(
    100,
    (state.season.exp / EXP_PER_LEVEL) * 100
  );

  const { star1CrateCount, star2CrateCount, star3CrateCount } = useMemo(() => {
    let s1 = 0;
    let s2 = 0;
    let s3 = 0;
    for (const c of state.unopenedCrates) {
      const type = normalizeCrateType(c.type as string);
      if (type === "star3") s3 += 1;
      else if (type === "star2") s2 += 1;
      else s1 += 1;
    }
    return { star1CrateCount: s1, star2CrateCount: s2, star3CrateCount: s3 };
  }, [state.unopenedCrates]);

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
  const boostAura = getBoostAuraStyle(state.general.boost);

  // Crate Wardrobe shows strictly crate-eligible items (exclusive trios live in their own section below)
  const slotItems = useMemo(
    () =>
      getCrateItemsBySlot(activeSlot).sort((a, b) => {
        const aOwned = state.inventory[a.id] ? 1 : 0;
        const bOwned = state.inventory[b.id] ? 1 : 0;
        if (aOwned !== bOwned) return bOwned - aOwned;
        return RARITY_CONFIG[b.rarity].rank - RARITY_CONFIG[a.rarity].rank;
      }),
    [activeSlot, state.inventory]
  );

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

  const totalOwnedCount = useMemo(
    () => Object.keys(state.inventory).length,
    [state.inventory]
  );
  const userTop3Tier = getTop3TierInfo(accountBadges.top3Finishes);
  const activePreviewTop3Tier = getTop3TierInfo(
    top3PreviewCount ?? Math.max(1, accountBadges.top3Finishes)
  );

  return (
    <div className="space-y-5 animate-float-in">
      {/* Weekly Season Progress Card */}
      <section className="rpg-panel relative overflow-hidden rounded-2xl border border-purple-500/35 p-5 sm:p-6">
        <div className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full bg-[radial-gradient(circle,rgba(168,85,247,0.18),transparent_68%)]" />

        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-purple-400/40 bg-purple-500/15 px-3 py-1 font-mono text-[11px] font-semibold uppercase tracking-wider text-purple-200">
                <Zap className="h-3.5 w-3.5" />
                {t.seasonCrates.seasonBadge(state.season.number)}
              </span>
              {activeSubTier !== "none" && (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/50 bg-amber-500/15 px-2.5 py-1 font-mono text-[10px] font-bold text-amber-200">
                  <Sparkles className="h-3 w-3" />
                  {t.topUp.activeSubLabel(activeSubTier, activeSubDays)}
                </span>
              )}
              {trackInfo.maxLoop2Level > 0 && (
                <span
                  dir="ltr"
                  className="rounded-full border border-sky-400/45 bg-sky-500/15 px-2.5 py-1 font-mono text-[10px] font-bold text-sky-200"
                >
                  {t.topUp.loop2Badge(
                    trackInfo.loop,
                    trackInfo.level,
                    trackInfo.loop === 2 ? trackInfo.maxLoop2Level : MAX_LEVEL
                  )}
                </span>
              )}
              {onNavigate && (
                <button
                  type="button"
                  onClick={() => onNavigate("top-up")}
                  className="inline-flex items-center gap-1 rounded-full border border-emerald-400/45 bg-emerald-500/15 px-2.5 py-1 text-[10px] font-bold text-emerald-200 transition hover:bg-emerald-500/25"
                >
                  <Store className="h-3 w-3" />
                  {t.topUp.topUpShortcutBtn}
                </button>
              )}
            </div>
            <h1 className="mt-2.5 text-2xl font-extrabold tracking-tight text-slate-100 sm:text-3xl">
              {t.seasonCrates.title}
            </h1>
            <p className="mt-1 text-xs text-slate-400 sm:text-sm">
              {t.seasonCrates.subtitlePrefix}{" "}
              <span className="font-semibold text-amber-300">
                {t.seasonCrates.milestoneHighlight}
              </span>
              {t.seasonCrates.subtitleSuffix}
            </p>
          </div>

          <div className="rounded-xl border border-purple-400/35 bg-slate-950/70 px-4 py-3 text-end">
            <p className="flex items-center justify-end gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-purple-300">
              <Clock className="h-3.5 w-3.5" />
              {t.seasonCrates.weeklyResetIn}
            </p>
            <p className="mt-1 font-mono text-lg font-bold text-slate-100 sm:text-xl">
              <LiveCountdown
                kind="season"
                offsetMs={state.dev.simulatedDayOffset * DAY_MS}
                fallbackTimestamp={state.season.startTimestamp}
              />
            </p>
          </div>
        </div>

        {/* Season Level Bar + Milestones */}
        <div className="mt-5 rounded-xl border border-slate-700/60 bg-slate-950/60 p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div className="flex items-baseline gap-2">
              <span className="font-mono text-xl font-bold text-slate-100">
                {t.seasonCrates.seasonLv(state.season.level)}
              </span>
              <span dir="ltr" className="font-mono text-xs text-slate-500">
                / {MAX_LEVEL}
              </span>
            </div>
            <span className="font-mono text-xs text-purple-300">
              <span dir="ltr">
                {state.season.exp} / {EXP_PER_LEVEL} EXP ({Math.round(seasonLevelPct)}%)
              </span>{" "}
              • {t.seasonCrates.totalSznExp(state.season.totalExp)}
            </span>
          </div>

          <div className="relative mt-4">
            <div className="h-3 overflow-hidden rounded-full bg-slate-800/90">
              <div
                className="h-full rounded-full bg-gradient-to-r from-purple-500 via-fuchsia-400 to-amber-300 transition-all duration-500"
                style={{ width: `${Math.max(1, seasonOverallPct)}%` }}
              />
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
              {MILESTONE_TRACK.map((m) => {
                const reached = state.season.level >= m.level;
                const accentClass =
                  m.tier === 3
                    ? reached
                      ? "border-amber-300/80 bg-amber-500/20 text-amber-100 shadow-[0_0_20px_-6px_rgba(251,191,36,0.75)]"
                      : "border-amber-500/35 bg-amber-950/15 text-amber-200/60"
                    : m.tier === 2
                    ? reached
                      ? "border-sky-400/70 bg-sky-500/15 text-sky-200 shadow-[0_0_16px_-6px_rgba(56,189,248,0.6)]"
                      : "border-slate-700/70 bg-slate-900/50 text-slate-500"
                    : reached
                    ? "border-emerald-400/60 bg-emerald-500/15 text-emerald-200"
                    : "border-slate-700/70 bg-slate-900/50 text-slate-500";
                return (
                  <div
                    key={m.level}
                    className={`flex items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-center transition ${accentClass}`}
                  >
                    <span dir="ltr" className="font-mono text-xs font-extrabold">
                      {m.badge}
                    </span>
                    <span dir="ltr" className="font-mono text-[11px] font-bold">
                      Lv. {m.level}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Redeem Promo Code Card */}
      <section className="rpg-panel rounded-2xl border border-purple-500/35 p-5 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-100">
              <Ticket className="h-4.5 w-4.5 text-purple-300" />
              {t.redeemCode.title}
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              {t.redeemCode.subtitle}
            </p>
          </div>

          <form
            onSubmit={(e) => void handleRedeem(e)}
            className="flex w-full flex-col gap-2 sm:flex-row lg:w-auto lg:min-w-[380px]"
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
              className="flex-1 rounded-xl border border-slate-700/80 bg-slate-950/80 px-3.5 py-2.5 font-mono text-xs font-bold uppercase text-slate-100 placeholder:font-sans placeholder:font-normal placeholder:text-slate-500 outline-none transition focus:border-purple-400"
            />
            <button
              type="submit"
              disabled={redeeming || (mode === "authenticated" && !promoInput.trim())}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-purple-400 to-sky-400 px-5 py-2.5 text-xs font-extrabold text-slate-950 transition hover:from-purple-300 hover:to-sky-300 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {redeeming ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Ticket className="h-3.5 w-3.5" />
              )}
              {redeeming ? t.redeemCode.redeeming : t.redeemCode.redeemBtn}
            </button>
          </form>
        </div>

        {redeemFeedback && (
          <div
            className={`mt-3.5 flex flex-wrap items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-xs ${
              redeemFeedback.ok
                ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-100"
                : "border-rose-400/50 bg-rose-500/10 text-rose-200"
            }`}
          >
            <div>
              <p className="font-bold">{redeemFeedback.message}</p>
              {redeemFeedback.ok && (
                <p className="mt-0.5 text-[11px] text-emerald-200/85">
                  {t.redeemCode.successBody}
                </p>
              )}
            </div>
            {redeemFeedback.ok && (
              <button
                type="button"
                onClick={openInbox}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-400 px-3 py-1.5 text-xs font-extrabold text-slate-950 transition hover:bg-emerald-300"
              >
                <Mail className="h-3.5 w-3.5" />
                {t.redeemCode.openInboxBtn}
              </button>
            )}
          </div>
        )}
      </section>

      {/* Unopened Crates Queue */}
      <section className="rpg-panel rounded-2xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-amber-400/40 bg-amber-500/15 text-amber-300">
              <Gift className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-100 sm:text-lg">
                {t.seasonCrates.queueTitle}
              </h2>
              <p className="text-xs text-slate-400">
                {t.seasonCrates.queueSubtitle(
                  state.unopenedCrates.length,
                  star1CrateCount,
                  star2CrateCount,
                  star3CrateCount
                )}
              </p>
            </div>
          </div>

          {state.unopenedCrates.length > 0 && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handleOpenSingle()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-sky-400 to-cyan-300 px-4 py-2 text-xs font-bold text-slate-950 shadow-[0_0_20px_-4px_rgba(56,189,248,0.6)] transition hover:from-sky-300 hover:to-cyan-200"
              >
                <PackageOpen className="h-4 w-4" />
                {t.seasonCrates.openNext}
              </button>
              <button
                type="button"
                onClick={handleOpenAll}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/60 bg-amber-500/20 px-4 py-2 text-xs font-bold text-amber-200 transition hover:bg-amber-500/30"
              >
                <Sparkles className="h-4 w-4" />
                {t.seasonCrates.openAll(state.unopenedCrates.length)}
              </button>
            </div>
          )}
        </div>

        {/* Bulk "Open All" Haul Summary */}
        {haulDrops && haulDrops.length > 0 && (
          <div className="animate-float-in mt-5 rounded-2xl border border-purple-400/45 bg-slate-950/75 p-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-100">
                {t.seasonCrates.haulTitle(haulDrops.length)}
              </h3>
              <button
                type="button"
                onClick={() => setHaulDrops(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
                aria-label={t.common.close}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-3 grid max-h-64 gap-2 overflow-y-auto pe-1 sm:grid-cols-2 lg:grid-cols-3">
              {haulDrops.map((drop) => {
                const rarityMeta = RARITY_CONFIG[drop.effectiveRarity];
                const equipped = isEquipped(drop.item.id, drop.item.slot);
                const summaryParts: string[] = [
                  `${drop.finalStar}★${drop.upgraded ? "↑" : ""}`,
                  t.seasonCrates.rarities[drop.effectiveRarity],
                ];
                if (drop.copiesGranted > 0) {
                  summaryParts.push(`+${drop.copiesGranted}`);
                }
                if (drop.allocations.length > 1) {
                  summaryParts.push(`(${drop.allocations.length} items)`);
                }
                if (drop.overflowBonusExp > 0) {
                  summaryParts.push(`+${drop.overflowBonusExp} GEN`);
                }
                return (
                  <div
                    key={drop.crate.id}
                    className={`flex items-center justify-between gap-2 rounded-xl border p-2.5 ${rarityMeta.borderClass} ${rarityMeta.bgClass}`}
                  >
                    <div className="min-w-0">
                      <p
                        dir="ltr"
                        className={`truncate text-start text-xs font-bold ${rarityMeta.textClass}`}
                      >
                        {drop.item.name}
                      </p>
                      <p dir="ltr" className="text-start text-[10px] text-slate-300">
                        {summaryParts.join(" · ")}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        equipCosmetic(drop.item.id, drop.item.slot)
                      }
                      disabled={equipped || drop.allocations.length === 0}
                      className={`shrink-0 rounded-lg px-2 py-1 text-[10px] font-bold transition ${
                        equipped
                          ? "bg-emerald-500/20 text-emerald-300"
                          : "bg-slate-800 text-slate-200 hover:bg-slate-700 disabled:opacity-40"
                      }`}
                    >
                      {equipped ? t.seasonCrates.equippedShort : t.seasonCrates.equip}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Crate Cards List */}
        {state.unopenedCrates.length === 0 ? (
          <div className="mt-5 flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-700/80 bg-slate-950/35 px-4 py-10 text-center">
            <Gift className="h-9 w-9 text-slate-600" />
            <p className="mt-2 text-sm font-medium text-slate-400">
              {t.seasonCrates.noCratesTitle}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {t.seasonCrates.noCratesBody}
            </p>
          </div>
        ) : (
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {state.unopenedCrates.map((crate) => (
              <CrateQueueCard
                key={crate.id}
                crate={crate}
                star3Label={t.seasonCrates.star3Crate}
                star2Label={t.seasonCrates.star2Crate}
                star1Label={t.seasonCrates.star1Crate}
                inboxGiftLabel={t.seasonCrates.inboxGiftLabel}
                starterGiftLabel={t.seasonCrates.starterGiftLabel}
                lvRewardLabel={t.seasonCrates.lvReward}
                onOpen={handleOpenSingle}
              />
            ))}
          </div>
        )}

        {/* 3-Star Drop Odds & Anti-Max Legend */}
        <div className="mt-5 space-y-2 border-t border-slate-800/80 pt-4 text-[11px] text-slate-400">
          <p className="font-bold text-slate-200">{t.seasonCrates.oddsTitle}</p>
          <div className="grid gap-1.5 font-mono text-[10px] sm:grid-cols-3">
            <div dir="ltr" className="rounded-lg border border-slate-700/70 bg-slate-950/60 px-2.5 py-2 text-start text-slate-300">
              {t.seasonCrates.star1OddsLine}
            </div>
            <div dir="ltr" className="rounded-lg border border-sky-500/35 bg-sky-950/20 px-2.5 py-2 text-start text-sky-200">
              {t.seasonCrates.star2OddsLine}
            </div>
            <div dir="ltr" className="rounded-lg border border-amber-400/40 bg-amber-950/20 px-2.5 py-2 text-start text-amber-200">
              {t.seasonCrates.star3OddsLine}
            </div>
          </div>
          <p className="text-[10px] leading-relaxed text-amber-200/85">
            {t.seasonCrates.antiMaxOddsNote}
          </p>
        </div>
      </section>

      {/* EXCLUSIVE & PRESTIGE TRIOS (NEVER IN CRATES — VISIBLE TO ALL) */}
      <section className="rpg-panel rounded-2xl border border-amber-400/35 p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/50 bg-amber-500/15 px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-amber-200">
              <Crown className="h-3.5 w-3.5" />
              {t.seasonCrates.exclusiveBadge}
            </span>
            <h2 className="mt-2.5 text-lg font-extrabold text-slate-100 sm:text-xl">
              {t.seasonCrates.exclusiveTitle}
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              {t.seasonCrates.exclusiveSubtitle}
            </p>
          </div>
        </div>

        <div className="mt-5 grid gap-4 md:grid-cols-2">
          {EXCLUSIVE_TRIOS.map((trio) => {
            const TrioIcon = getTrioIcon(trio.group);
            const trioCopy = t.seasonCrates.trios[trio.group];
            const unlocked = isExclusiveGroupUnlocked(trio.group, accountBadges);
            const isTop3 = trio.group === "top3";
            const isFirstTrial = trio.group === "firstTrial";
            const previewCount = isTop3
              ? top3PreviewCount ?? Math.max(1, accountBadges.top3Finishes)
              : 0;

            const titleItem = resolveCatalogItem(trio.titleId, previewCount);
            const frameItem = resolveCatalogItem(trio.frameId, previewCount);
            const colorItem = resolveCatalogItem(trio.nameColorId, previewCount);

            const titleOn = isEquipped(trio.titleId, "title");
            const frameOn = isEquipped(trio.frameId, "frame");
            const colorOn = isEquipped(trio.nameColorId, "nameColor");
            const fullTrioOn = titleOn && frameOn && colorOn;

            const borderStyle = isTop3
              ? activePreviewTop3Tier.cardBorderClass
              : trio.accentBorderClass;

            return (
              <div
                key={trio.group}
                className={`cv-auto-trio flex flex-col justify-between rounded-2xl border p-4 transition sm:p-5 ${trio.accentBgClass} ${borderStyle}`}
              >
                <div>
                  {/* Trio Header */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/15 bg-slate-950/70 text-slate-100">
                        <TrioIcon className="h-4 w-4" />
                      </span>
                      <div>
                        <h3 className="text-sm font-extrabold text-slate-100">
                          {trio.name}
                        </h3>
                        <p className="text-[11px] text-slate-400">
                          {trioCopy.tagline}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setInspectedItemId(trio.titleId)}
                        title={t.cosmeticInspector.inspectBtn}
                        aria-label={`${t.cosmeticInspector.inspectBtn} — ${trio.name}`}
                        className="rounded-full border border-slate-600/70 bg-slate-950/75 p-1.5 text-slate-300 transition hover:border-sky-400/60 hover:text-sky-200"
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </button>
                      {unlocked ? (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-400/50 bg-emerald-500/15 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-emerald-300">
                          {t.common.unlocked}
                        </span>
                      ) : (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-slate-600/80 bg-slate-950/80 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-slate-400">
                          <Lock className="h-3 w-3" />
                          {t.common.locked}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Live Preview Banner */}
                  <div className="mt-4 flex items-center gap-3.5 rounded-xl border border-white/10 bg-slate-950/75 p-3.5">
                    <div
                      className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-slate-900 ${
                        frameItem?.ringClass ?? "border-2 border-slate-600"
                      }`}
                    >
                      <User className="h-6 w-6 text-slate-100" />
                    </div>
                    <div className="min-w-0">
                      <p
                        className={`truncate text-base font-extrabold ${
                          colorItem?.previewClass ?? "text-slate-100"
                        }`}
                      >
                        {state.profile.username}
                      </p>
                      {titleItem && (
                        <div className="mt-1">
                          <TitleBadge item={titleItem} size="sm" />
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Top 3 Evolution Tier Switcher & Progress */}
                  {isTop3 && (
                    <div className="mt-3.5 space-y-2 rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span className="font-semibold text-amber-200">
                          {accountBadges.top3Finishes > 0
                            ? t.seasonCrates.yourTier(
                                userTop3Tier.tierLabel,
                                accountBadges.top3Finishes
                              )
                            : t.seasonCrates.previewing(activePreviewTop3Tier.tierLabel)}
                        </span>
                        {accountBadges.top3Finishes > 0 &&
                          userTop3Tier.nextThreshold !== null && (
                            <span dir="ltr" className="font-mono text-[10px] text-slate-400">
                              {t.seasonCrates.toNextTier(
                                accountBadges.top3Finishes,
                                userTop3Tier.nextThreshold
                              )}
                            </span>
                          )}
                        {accountBadges.top3Finishes >= 101 && (
                          <span dir="ltr" className="rounded-full border border-amber-300/70 bg-amber-500/20 px-2 py-0.5 font-mono text-[9px] font-extrabold text-amber-100">
                            {formatTop3CountLabel(accountBadges.top3Finishes)} APEX
                          </span>
                        )}
                      </div>

                      {accountBadges.top3Finishes > 0 && (
                        <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-amber-400 via-sky-400 to-purple-400 transition-all duration-300"
                            style={{ width: `${userTop3Tier.progressPct}%` }}
                          />
                        </div>
                      )}

                      <div className="grid grid-cols-5 gap-1 pt-1">
                        {TOP3_PREVIEW_TIERS.map((pt) => {
                          const selected = activePreviewTop3Tier.tier === pt.tier;
                          return (
                            <button
                              key={pt.tier}
                              type="button"
                              onClick={() => setTop3PreviewCount(pt.sampleCount)}
                              className={`rounded-lg border px-1 py-1 font-mono text-[9px] font-bold transition ${
                                selected
                                  ? pt.tier === 5
                                    ? "border-amber-200 bg-amber-500/30 text-amber-50"
                                    : "border-amber-300/70 bg-amber-500/20 text-amber-100"
                                  : "border-slate-800 bg-slate-900/70 text-slate-400 hover:border-slate-600"
                              }`}
                            >
                              {pt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Trio Pieces Summary */}
                  <div className="mt-3 grid grid-cols-3 gap-2 text-[10px]">
                    {[
                      { label: t.seasonCrates.slotTitle, item: titleItem, slot: "title" as const, on: titleOn },
                      { label: t.seasonCrates.slotFrame, item: frameItem, slot: "frame" as const, on: frameOn },
                      { label: t.seasonCrates.slotColor, item: colorItem, slot: "nameColor" as const, on: colorOn },
                    ].map(({ label, item, slot, on }) => (
                      <button
                        key={slot}
                        type="button"
                        disabled={!item}
                        onClick={() => item && setInspectedItemId(item.id)}
                        title={t.cosmeticInspector.inspectBtn}
                        className={`group rounded-lg border px-2 py-2 text-start transition ${
                          unlocked
                            ? on
                              ? "border-emerald-400/60 bg-emerald-500/15 text-emerald-200 hover:border-emerald-300"
                              : "border-slate-700/80 bg-slate-950/70 text-slate-200 hover:border-sky-400/60"
                            : "border-slate-800/80 bg-slate-950/40 text-slate-400 hover:border-sky-400/45 hover:text-slate-200"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <p className="font-mono text-[9px] uppercase opacity-75">
                            {label} {on ? "✓" : ""}
                          </p>
                          <Eye className="h-2.5 w-2.5 shrink-0 opacity-60 transition group-hover:text-sky-300 group-hover:opacity-100" />
                        </div>
                        <p dir="ltr" className="mt-0.5 truncate text-start font-semibold">
                          {item?.name ?? "—"}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Unlock Condition or Equip Full Trio Button */}
                <div className="mt-4">
                  {unlocked ? (
                    <button
                      type="button"
                      disabled={fullTrioOn}
                      onClick={() =>
                        equipFullTrio(trio.titleId, trio.frameId, trio.nameColorId)
                      }
                      className={`w-full rounded-xl px-4 py-2 text-xs font-bold transition ${
                        fullTrioOn
                          ? "border border-emerald-400/50 bg-emerald-500/15 text-emerald-200"
                          : "bg-slate-100 text-slate-950 hover:bg-white"
                      }`}
                    >
                      {fullTrioOn
                        ? t.seasonCrates.fullTrioEquipped
                        : t.seasonCrates.equipFullTrio}
                    </button>
                  ) : (
                    <div className="flex flex-wrap items-center justify-center gap-2 rounded-xl border border-slate-700/80 bg-slate-950/80 px-3 py-2 text-center text-[11px] font-semibold text-slate-300">
                      <Lock className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                      <span>{trioCopy.unlockCondition}</span>
                      {isFirstTrial && !firstTrialOpen && (
                        <span className="rounded-full border border-rose-500/40 bg-rose-500/10 px-2 py-0.5 font-mono text-[9px] font-bold uppercase text-rose-300">
                          {t.seasonCrates.eventClosed}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Standard Crate Equipment & Wardrobe */}
      <section className="rpg-panel rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-100 sm:text-lg">
              {t.seasonCrates.wardrobeTitle}
            </h2>
            <p className="text-xs text-slate-400">
              {t.seasonCrates.wardrobeSubtitle(totalOwnedCount)}
            </p>
          </div>

          {/* Live Mini Preview */}
          <div
            className={`flex items-center gap-3 rounded-xl border bg-slate-950/75 px-4 py-2.5 ${boostAura.cardAuraClass}`}
          >
            <AvatarFrame
              item={equippedFrame}
              count={equippedFrameCount}
              size="sm"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span
                  dir="ltr"
                  className={`truncate text-sm font-extrabold ${getNameColorClass(
                    equippedNameColor,
                    equippedNameColorCount
                  )}`}
                >
                  {state.profile.username}
                </span>
                {state.general.boost > 0 && (
                  <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[9px] font-bold text-amber-300">
                    {toRoman(state.general.boost)}
                  </span>
                )}
              </div>
              {equippedTitle && (
                <div className="mt-1">
                  <TitleBadge
                    item={equippedTitle}
                    count={equippedTitleCount}
                    size="sm"
                  />
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Slot Tabs */}
        <div className="mt-5 flex flex-wrap gap-2 border-b border-slate-800/80 pb-3">
          {slotTabs.map(({ id, label, Icon }) => {
            const active = activeSlot === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveSlot(id)}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
                  active
                    ? "border border-sky-400/50 bg-sky-500/15 text-sky-200"
                    : "border border-transparent bg-slate-900/60 text-slate-400 hover:border-slate-700 hover:text-slate-200"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            );
          })}
        </div>

        {/* Slot Items Grid */}
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {slotItems.map((item) => {
            const owned = Boolean(state.inventory[item.id]);
            const copyCount = owned ? getItemCopyCount(state, item.id) : 0;
            const evo = getCosmeticEvolutionProgress(copyCount);
            const equipped = isEquipped(item.id, item.slot);
            return (
              <WardrobeItemCard
                key={item.id}
                item={item}
                owned={owned}
                copyCount={copyCount}
                equipped={equipped}
                rarityLabel={t.seasonCrates.rarities[item.rarity]}
                tierLabel={t.seasonCrates.tierLabel(evo.tier)}
                maxTierBadge={t.seasonCrates.maxTierBadge}
                copiesCounterText={t.seasonCrates.copiesCounter(copyCount, MAX_ITEM_STACK)}
                nextTierText={
                  evo.nextThreshold !== null
                    ? t.seasonCrates.toNextTier(copyCount, evo.nextThreshold)
                    : "AWAKENED ★"
                }
                inspectBtnLabel={t.cosmeticInspector.inspectBtn}
                equippedLabel={t.seasonCrates.equipped}
                equipLabel={t.seasonCrates.equip}
                onInspect={handleInspect}
                onToggleEquip={handleToggleEquip}
              />
            );
          })}
        </div>
      </section>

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
            ? isExclusiveGroupUnlocked(inspectedItem.exclusiveGroup, accountBadges)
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
