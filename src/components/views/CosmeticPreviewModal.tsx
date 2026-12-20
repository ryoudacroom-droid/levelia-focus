"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  Check,
  Crown,
  Eye,
  Lock,
  Sparkles,
  X,
} from "lucide-react";
import { AvatarFrame } from "@/components/AvatarFrame";
import { getNameColorClass } from "@/components/NameColorText";
import { TitleBadge } from "@/components/TitleBadge";
import {
  formatTop3CountLabel,
  getTop3Tier,
  resolveCatalogItem,
} from "@/lib/items-catalog";
import { getBoostAuraStyle, RARITY_CONFIG } from "@/lib/rarity";
import {
  getCosmeticEvolutionProgress,
  getCosmeticEvolutionTier,
  getOverflowDuplicateExp,
  MAX_ITEM_STACK,
} from "@/lib/rpg-engine";
import { useLanguage } from "@/store/useLanguageStore";
import type { CatalogItem, EvolutionTier } from "@/types/game";

const TIER_NUMS: EvolutionTier[] = [1, 2, 3, 4, 5];
const TIER_ROMAN: Record<EvolutionTier, string> = {
  1: "I",
  2: "II",
  3: "III",
  4: "IV",
  5: "V",
};
const TOP3_SAMPLE_COUNTS: Record<EvolutionTier, number> = {
  1: 1,
  2: 10,
  3: 25,
  4: 51,
  5: 101,
};

interface CosmeticPreviewModalProps {
  item: CatalogItem;
  isUnlocked: boolean;
  isEquipped: boolean;
  copyCount: number;
  top3Finishes: number;
  firstTrialOpen: boolean;
  username: string;
  boost: number;
  equippedTitle: CatalogItem | undefined;
  equippedTitleCount: number;
  equippedFrame: CatalogItem | undefined;
  equippedFrameCount: number;
  equippedNameColor: CatalogItem | undefined;
  equippedNameColorCount: number;
  onEquip: (itemId: string | null) => void;
  onClose: () => void;
}

export function CosmeticPreviewModal({
  item,
  isUnlocked,
  isEquipped,
  copyCount,
  top3Finishes,
  firstTrialOpen,
  username,
  boost,
  equippedTitle,
  equippedTitleCount,
  equippedFrame,
  equippedFrameCount,
  equippedNameColor,
  equippedNameColorCount,
  onEquip,
  onClose,
}: CosmeticPreviewModalProps) {
  const { dir, t } = useLanguage();
  const ci = t.cosmeticInspector;

  const isCrateCosmetic = !item.exclusive;
  const isTop3Item = item.exclusiveGroup === "top3";
  const isFirstTrial = item.exclusiveGroup === "firstTrial";
  const isMultiTier = isCrateCosmetic || isTop3Item;

  const actualEarnedTier: EvolutionTier | 0 = isCrateCosmetic
    ? isUnlocked
      ? getCosmeticEvolutionTier(copyCount)
      : 0
    : isTop3Item
    ? getTop3Tier(top3Finishes)
    : isUnlocked
    ? 1
    : 0;

  const initialTier: EvolutionTier =
    actualEarnedTier >= 1 ? (actualEarnedTier as EvolutionTier) : 1;

  const [selectedTier, setSelectedTier] = useState<EvolutionTier>(initialTier);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [onClose]);

  const previewTop3Count = isTop3Item
    ? TOP3_SAMPLE_COUNTS[selectedTier]
    : top3Finishes;
  const resolvedInspected =
    resolveCatalogItem(item.id, previewTop3Count) ?? item;

  const isSelectedTierLocked = isMultiTier
    ? selectedTier > actualEarnedTier
    : !isUnlocked;

  // Compose the live character preview wearing the inspected item at selectedTier
  const previewTitle =
    item.slot === "title" ? resolvedInspected : equippedTitle;
  const previewFrame =
    item.slot === "frame" ? resolvedInspected : equippedFrame;
  const previewNameColor =
    item.slot === "nameColor" ? resolvedInspected : equippedNameColor;
  const boostAura = getBoostAuraStyle(boost);

  const slotLabel =
    item.slot === "title"
      ? t.seasonCrates.slotTitle
      : item.slot === "frame"
      ? t.seasonCrates.slotFrame
      : t.seasonCrates.slotColor;

  const crateEvo = getCosmeticEvolutionProgress(copyCount);
  const top3ProgressPct =
    top3Finishes >= 101
      ? 100
      : Math.min(100, Math.round((top3Finishes / 101) * 100));

  const roadmapRows = isCrateCosmetic
    ? item.slot === "frame"
      ? ci.crateFrameRoadmap
      : item.slot === "nameColor"
      ? ci.crateNameColorRoadmap
      : ci.crateRoadmap
    : isTop3Item
    ? ci.top3Roadmap
    : [];

  const overflowExp = getOverflowDuplicateExp(item.rarity);

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      className="safe-modal-pad fixed inset-0 z-[100] flex h-[100dvh] w-screen items-center justify-center bg-slate-950/85 backdrop-blur-md sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={ci.modalTitle}
      dir={dir}
      onClick={onClose}
    >
      <div
        className="rpg-panel animate-float-in relative flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-sky-400/40 shadow-[0_0_60px_-15px_rgba(56,189,248,0.45)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-sky-400/70 to-transparent" />

        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-800/80 px-5 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full border border-sky-400/40 bg-sky-500/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-sky-200">
                <Eye className="h-3 w-3" />
                {ci.modalTitle}
              </span>
              <span className="rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] font-semibold text-slate-300">
                {slotLabel}
              </span>
              {item.exclusive ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/50 bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-amber-200">
                  <Crown className="h-2.5 w-2.5" />
                  Exclusive
                </span>
              ) : (
                <span
                  className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                    RARITY_CONFIG[item.rarity].badgeClass
                  }`}
                >
                  {t.seasonCrates.rarities[item.rarity]}
                </span>
              )}
            </div>
            <h2
              dir="ltr"
              className="mt-2 truncate text-start text-lg font-extrabold text-slate-100 sm:text-xl"
            >
              {resolvedInspected.name}
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">{item.description}</p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t.common.close}
            className="shrink-0 rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {/* Live Character Preview Stage */}
          <div className="relative overflow-hidden rounded-2xl border border-slate-700/80 bg-gradient-to-br from-slate-900/90 via-[#080d1a] to-slate-950 p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                {ci.previewStageLabel}
              </span>

              {isSelectedTierLocked ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-slate-600/80 bg-slate-900/90 px-2.5 py-0.5 text-[10px] font-bold text-slate-300">
                  <Lock className="h-3 w-3 text-amber-300" />
                  {ci.statusPreviewLocked}
                </span>
              ) : isEquipped ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/55 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300">
                  <Check className="h-3 w-3" />
                  {ci.statusEquipped}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full border border-sky-400/50 bg-sky-500/15 px-2.5 py-0.5 text-[10px] font-bold text-sky-200">
                  <Sparkles className="h-3 w-3" />
                  {ci.statusUnlocked}
                </span>
              )}
            </div>

            <div
              className={`flex flex-col items-center justify-center gap-4 rounded-xl border border-white/10 bg-slate-950/70 px-4 py-6 sm:flex-row sm:justify-start ${boostAura.cardAuraClass}`}
            >
              <AvatarFrame
                item={previewFrame}
                count={item.slot === "frame" && isCrateCosmetic ? copyCount : equippedFrameCount}
                tierOverride={
                  item.slot === "frame" && isCrateCosmetic
                    ? selectedTier
                    : undefined
                }
                size="lg"
                boost={boost}
              />

              <div className="min-w-0 text-center sm:text-start">
                <p
                  dir="ltr"
                  className={`truncate text-2xl font-extrabold tracking-tight transition-all duration-300 ${getNameColorClass(
                    previewNameColor,
                    item.slot === "nameColor" && isCrateCosmetic
                      ? copyCount
                      : equippedNameColorCount,
                    item.slot === "nameColor" && isCrateCosmetic
                      ? selectedTier
                      : undefined
                  )}`}
                >
                  {username}
                </p>
                {previewTitle && (
                  <div className="mt-2 flex justify-center sm:justify-start">
                    <TitleBadge
                      item={previewTitle}
                      count={
                        item.slot === "title" && isCrateCosmetic
                          ? copyCount
                          : equippedTitleCount
                      }
                      tierOverride={
                        item.slot === "title" && isCrateCosmetic
                          ? selectedTier
                          : undefined
                      }
                      size="md"
                      className="px-3.5 py-1 text-sm"
                    />
                  </div>
                )}
                {isMultiTier && (
                  <p className="mt-2 font-mono text-[10px] text-slate-400">
                    {t.seasonCrates.tierLabel(selectedTier)}
                    {selectedTier === 5 ? " • MAX" : ""}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Interactive Tier Switcher (for all Crate Titles & Top 3 Exclusive Trio) */}
          {isMultiTier && (
            <div className="rounded-xl border border-slate-700/70 bg-slate-950/60 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
                  {ci.previewTierHeading}
                </span>
                <span dir="ltr" className="font-mono text-[11px] font-semibold text-sky-300">
                  {isCrateCosmetic
                    ? ci.yourCopies(copyCount, MAX_ITEM_STACK)
                    : ci.yourTop3Finishes(formatTop3CountLabel(top3Finishes))}
                </span>
              </div>

              <div className="mt-3 grid grid-cols-5 gap-1.5">
                {TIER_NUMS.map((tier) => {
                  const selected = selectedTier === tier;
                  const reached = actualEarnedTier >= tier;
                  return (
                    <button
                      key={tier}
                      type="button"
                      onClick={() => setSelectedTier(tier)}
                      aria-pressed={selected}
                      className={`inline-flex items-center justify-center gap-1 rounded-xl border px-2 py-2 font-mono text-xs font-extrabold transition ${
                        selected
                          ? tier === 5
                            ? "border-amber-200 bg-amber-500/25 text-amber-50 ring-1 ring-amber-300/60"
                            : "border-sky-400/80 bg-sky-500/20 text-sky-100 ring-1 ring-sky-400/50"
                          : reached
                          ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-200 hover:border-emerald-400/70"
                          : "border-slate-800 bg-slate-900/70 text-slate-400 hover:border-slate-600 hover:text-slate-200"
                      }`}
                    >
                      {reached ? (
                        <Check className="h-3 w-3 shrink-0 text-emerald-300" />
                      ) : (
                        <Lock className="h-2.5 w-2.5 shrink-0 opacity-70" />
                      )}
                      {TIER_ROMAN[tier]}
                    </button>
                  );
                })}
              </div>

              {/* Overall Progress Bar */}
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-800">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    actualEarnedTier === 5
                      ? "bg-gradient-to-r from-amber-300 via-sky-300 to-fuchsia-400"
                      : "bg-gradient-to-r from-sky-500 to-cyan-300"
                  }`}
                  style={{
                    width: `${isCrateCosmetic ? crateEvo.progressPct : top3ProgressPct}%`,
                  }}
                />
              </div>

              {isUnlocked && isSelectedTierLocked && actualEarnedTier >= 1 && (
                <p className="mt-2 text-[11px] text-amber-200/90">
                  {ci.equipsAtActualTier(TIER_ROMAN[actualEarnedTier as EvolutionTier])}
                </p>
              )}
            </div>
          )}

          {/* Tier Roadmap / Unlock Requirements */}
          {isMultiTier ? (
            <div className="overflow-hidden rounded-xl border border-slate-700/70 bg-slate-950/60">
              <div className="border-b border-slate-800 px-4 py-2.5 text-[11px] font-bold uppercase tracking-wider text-slate-300">
                {ci.tierRoadmapHeading}
              </div>
              <div className="divide-y divide-slate-800/70">
                {roadmapRows.map((row) => {
                  const reached = actualEarnedTier >= row.tier;
                  const active = selectedTier === row.tier;
                  return (
                    <button
                      key={row.tier}
                      type="button"
                      onClick={() => setSelectedTier(row.tier)}
                      className={`flex w-full items-start justify-between gap-3 px-4 py-2.5 text-start transition ${
                        active
                          ? "bg-sky-500/12"
                          : "hover:bg-slate-900/60"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            dir="ltr"
                            className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                              row.tier === 5
                                ? "border border-amber-300/65 bg-amber-500/20 text-amber-200"
                                : active
                                ? "border border-sky-400/60 bg-sky-500/20 text-sky-200"
                                : "bg-slate-800 text-slate-300"
                            }`}
                          >
                            Tier {TIER_ROMAN[row.tier]}
                          </span>
                          <span className="font-mono text-xs font-bold text-slate-200">
                            {row.req}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] text-slate-400">
                          {row.desc}
                        </p>
                      </div>

                      <span
                        className={`mt-0.5 inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[9px] font-bold uppercase ${
                          reached
                            ? "border border-emerald-400/45 bg-emerald-500/15 text-emerald-300"
                            : "border border-slate-700 bg-slate-900 text-slate-500"
                        }`}
                      >
                        {reached ? (
                          <>
                            <Check className="h-2.5 w-2.5" />
                            {ci.reachedBadge}
                          </>
                        ) : (
                          <>
                            <Lock className="h-2.5 w-2.5" />
                            {ci.lockedTierBadge}
                          </>
                        )}
                      </span>
                    </button>
                  );
                })}
                {isCrateCosmetic && (
                  <div className="flex items-start justify-between gap-3 bg-amber-950/20 px-4 py-3 text-xs">
                    <div>
                      <p className="font-bold text-amber-200">
                        {ci.overflowRuleTitle}
                      </p>
                      <p className="mt-0.5 text-[11px] text-amber-100/75">
                        {ci.overflowRuleDesc(
                          overflowExp,
                          t.seasonCrates.rarities[item.rarity]
                        )}
                      </p>
                    </div>
                    <span
                      dir="ltr"
                      className="shrink-0 rounded-full border border-amber-400/55 bg-amber-500/20 px-2.5 py-0.5 font-mono text-[11px] font-extrabold text-amber-200"
                    >
                      +{overflowExp} EXP
                    </span>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-slate-700/70 bg-slate-950/60 p-4 text-xs">
              <p className="font-bold text-slate-200">
                {item.exclusive ? ci.exclusiveSourceTitle : ci.crateSourceTitle}
              </p>
              <p className="mt-1 leading-relaxed text-slate-400">
                {item.exclusive && item.exclusiveGroup
                  ? t.seasonCrates.trios[item.exclusiveGroup].unlockCondition
                  : ci.crateSourceDesc}
              </p>
              {isFirstTrial && !firstTrialOpen && !isUnlocked && (
                <span className="mt-2 inline-flex rounded-full border border-rose-500/40 bg-rose-500/10 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-rose-300">
                  {t.seasonCrates.eventClosed}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-800/80 bg-slate-950/70 px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-semibold text-slate-300 transition hover:text-slate-100"
          >
            {t.common.close}
          </button>

          {isUnlocked ? (
            <button
              type="button"
              onClick={() => onEquip(isEquipped ? null : item.id)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-5 py-2 text-xs font-bold transition ${
                isEquipped
                  ? "border border-emerald-400/55 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30"
                  : "bg-gradient-to-r from-sky-400 to-cyan-300 text-slate-950 hover:from-sky-300 hover:to-cyan-200"
              }`}
            >
              {isEquipped ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  {t.seasonCrates.equipped}
                </>
              ) : (
                t.seasonCrates.equip
              )}
            </button>
          ) : (
            <button
              type="button"
              disabled
              className="inline-flex cursor-not-allowed items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-900/90 px-4 py-2 text-xs font-semibold text-slate-400"
            >
              <Lock className="h-3.5 w-3.5 text-amber-300" />
              {item.exclusive && item.exclusiveGroup
                ? t.seasonCrates.trios[item.exclusiveGroup].unlockCondition
                : ci.lockedOpenCratesBtn}
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
