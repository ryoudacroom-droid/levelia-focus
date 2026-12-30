"use client";

import { characterBoostEnabled } from "@/lib/base-characters";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Crown, Eye, Lock, Sparkles, X } from "lucide-react";
import { AvatarFrame } from "@/components/AvatarFrame";
import { getNameColorClass } from "@/components/NameColorText";
import { TitleBadge } from "@/components/TitleBadge";
import { getBoostAuraMeta } from "@/lib/avatars";
import {
  formatTop3CountLabel,
  getTop3Tier,
  resolveCatalogItem,
} from "@/lib/items-catalog";
import { getBoostAuraStyle, RARITY_CONFIG, toRoman } from "@/lib/rarity";
import {
  getCosmeticEvolutionProgress,
  getCosmeticEvolutionTier,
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
  auraTier?: number;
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
  auraTier,
  equippedTitle,
  equippedTitleCount,
  equippedFrame,
  equippedFrameCount,
  equippedNameColor,
  equippedNameColorCount,
  onEquip,
  onClose,
}: CosmeticPreviewModalProps) {
  const { isAr, dir, t } = useLanguage();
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

  const previewTitle =
    item.slot === "title" ? resolvedInspected : equippedTitle;
  const previewFrame =
    item.slot === "frame" ? resolvedInspected : equippedFrame;
  const previewNameColor =
    item.slot === "nameColor" ? resolvedInspected : equippedNameColor;
  const resolvedAuraTier = !characterBoostEnabled ? 0 : typeof auraTier === "number" ? auraTier : boost;
  const boostAura = getBoostAuraStyle(resolvedAuraTier);
  const auraMeta = getBoostAuraMeta(resolvedAuraTier);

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

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      className="safe-modal-pad fixed inset-0 z-[100] flex h-[100dvh] w-screen items-center justify-center bg-background/90 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={t.seasonCrates.liveProfilePreviewAria}
      dir={dir}
      onClick={onClose}
    >
      <div
        className="animate-float-in relative flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-border-subtle bg-surface shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-border-subtle px-5 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full border border-border-subtle bg-background px-2.5 py-0.5 text-xs font-bold uppercase tracking-wider text-accent-primary">
                <Eye className="h-3 w-3" />
                {t.seasonCrates.liveProfilePreviewAria}
              </span>
              <span className="rounded-full border border-border-subtle bg-background px-2 py-0.5 text-xs font-semibold text-text-secondary">
                {slotLabel}
              </span>
              {item.exclusive ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-accent-primary/45 bg-accent-primary/10 px-2 py-0.5 font-mono text-xs font-bold uppercase text-accent-primary">
                  <Crown className="h-2.5 w-2.5" />
                  Exclusive
                </span>
              ) : (
                <span
                  className={`rounded-full px-2 py-0.5 font-mono text-xs font-bold uppercase ${
                    RARITY_CONFIG[item.rarity].badgeClass
                  }`}
                >
                  {t.seasonCrates.rarities[item.rarity]}
                </span>
              )}
            </div>
            <h2
              dir="ltr"
              className="mt-2 truncate text-start text-lg font-extrabold text-foreground"
            >
              {resolvedInspected.name}
            </h2>
            <p className="mt-0.5 text-xs text-text-secondary">{item.description}</p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t.common.close}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border-subtle bg-background text-text-secondary transition-colors hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {/* Live Profile Preview Stage (Matte Carbon) */}
          <div className="rounded-2xl border border-border-subtle bg-background p-4 sm:p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-xs font-semibold uppercase tracking-wider text-text-muted">
                {ci.previewStageLabel}
              </span>

              {isSelectedTierLocked ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-border-subtle bg-surface px-2.5 py-0.5 text-xs font-bold text-text-secondary">
                  <Lock className="h-3 w-3 text-accent-primary" />
                  {ci.statusPreviewLocked}
                </span>
              ) : isEquipped ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-accent-positive/40 bg-accent-positive/10 px-2.5 py-0.5 text-xs font-bold text-accent-positive">
                  <Check className="h-3 w-3" />
                  {ci.statusEquipped}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full border border-accent-primary/40 bg-accent-primary/10 px-2.5 py-0.5 text-xs font-bold text-accent-primary">
                  <Sparkles className="h-3 w-3" />
                  {ci.statusUnlocked}
                </span>
              )}
            </div>

            <div
              className={`flex flex-col items-center justify-center gap-4 rounded-xl border border-border-subtle bg-surface px-4 py-6 sm:flex-row sm:justify-start ${boostAura.cardAuraClass}`}
            >
              <AvatarFrame
                item={previewFrame}
                count={
                  item.slot === "frame" && isCrateCosmetic
                    ? copyCount
                    : equippedFrameCount
                }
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
                  className={`truncate text-2xl font-extrabold tracking-tight ${getNameColorClass(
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
                  <p className="mt-2 font-mono text-xs text-text-secondary">
                    {t.seasonCrates.tierLabel(selectedTier)}
                    {selectedTier === 5 ? " • MAX" : ""}
                  </p>
                )}
                {auraMeta && (
                  <div className="mt-2 flex justify-center sm:justify-start">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-border-subtle bg-background px-2.5 py-0.5 text-xs font-bold text-foreground">
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{
                          backgroundColor: auraMeta.accentHex,
                          boxShadow: `0 0 8px ${auraMeta.accentHex}`,
                        }}
                      />
                      <span dir="ltr" className="font-mono text-accent-primary">
                        Boost {toRoman(auraMeta.tier)}
                      </span>
                      <span className="text-text-muted">·</span>
                      <span>{isAr ? auraMeta.nameAr : auraMeta.nameEn}</span>
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Compact Tier Preview Switcher (only for evolving items) */}
          {isMultiTier && (
            <div className="rounded-xl border border-border-subtle bg-background p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-text-secondary">
                  {ci.previewTierHeading}
                </span>
                <span
                  dir="ltr"
                  className="font-mono text-xs font-semibold text-accent-primary"
                >
                  {isCrateCosmetic
                    ? ci.yourCopies(copyCount, MAX_ITEM_STACK)
                    : ci.yourTop3Finishes(formatTop3CountLabel(top3Finishes))}
                </span>
              </div>

              <div className="mt-3 grid grid-cols-5 gap-1.5" dir="ltr">
                {TIER_NUMS.map((tier) => {
                  const selected = selectedTier === tier;
                  const reached = actualEarnedTier >= tier;
                  return (
                    <button
                      key={tier}
                      type="button"
                      onClick={() => setSelectedTier(tier)}
                      aria-pressed={selected}
                      className={`inline-flex h-9 items-center justify-center gap-1 rounded-xl border font-mono text-xs font-extrabold transition-colors ${
                        selected
                          ? "border-accent-primary bg-accent-primary text-background"
                          : reached
                          ? "border-accent-positive/40 bg-accent-positive/10 text-accent-positive hover:border-accent-positive/70"
                          : "border-border-subtle bg-surface text-text-muted hover:border-text-muted hover:text-foreground"
                      }`}
                    >
                      {reached ? (
                        <Check className="h-3 w-3 shrink-0" />
                      ) : (
                        <Lock className="h-2.5 w-2.5 shrink-0 opacity-70" />
                      )}
                      <span>{TIER_ROMAN[tier]}</span>
                    </button>
                  );
                })}
              </div>

              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-border-subtle">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    actualEarnedTier === 5 ? "bg-accent-positive" : "bg-accent-primary"
                  }`}
                  style={{
                    width: `${
                      isCrateCosmetic ? crateEvo.progressPct : top3ProgressPct
                    }%`,
                  }}
                />
              </div>

              {isUnlocked && isSelectedTierLocked && actualEarnedTier >= 1 && (
                <p className="mt-2 text-xs text-accent-primary">
                  {ci.equipsAtActualTier(
                    TIER_ROMAN[actualEarnedTier as EvolutionTier]
                  )}
                </p>
              )}
            </div>
          )}

          {/* Item-Specific Unlock Condition (only for single-tier / exclusive items) */}
          {!isMultiTier && (
            <div className="rounded-xl border border-border-subtle bg-background p-4 text-xs">
              <p className="font-bold text-foreground">
                {item.exclusive ? ci.exclusiveSourceTitle : ci.crateSourceTitle}
              </p>
              <p className="mt-1 leading-relaxed text-text-secondary">
                {item.exclusive && item.exclusiveGroup
                  ? t.seasonCrates.trios[item.exclusiveGroup].unlockCondition
                  : ci.crateSourceDesc}
              </p>
              {isFirstTrial && !firstTrialOpen && !isUnlocked && (
                <span className="mt-2 inline-flex rounded-full border border-danger/40 bg-danger/10 px-2.5 py-0.5 font-mono text-xs font-bold uppercase text-rose-300">
                  {t.seasonCrates.eventClosed}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border-subtle bg-background px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="h-9 rounded-xl border border-border-subtle bg-surface px-4 text-xs font-semibold text-text-secondary transition-colors hover:text-foreground"
          >
            {t.common.close}
          </button>

          {isUnlocked ? (
            <button
              type="button"
              onClick={() => onEquip(isEquipped ? null : item.id)}
              className={`inline-flex h-9 items-center gap-1.5 rounded-xl px-5 text-xs font-extrabold transition-colors ${
                isEquipped
                  ? "border border-accent-positive/40 bg-accent-positive/15 text-accent-positive"
                  : "bg-accent-primary text-background hover:opacity-90"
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
              className="inline-flex h-9 cursor-not-allowed items-center gap-1.5 rounded-xl border border-border-subtle bg-surface-elevated px-4 text-xs font-semibold text-text-secondary"
            >
              <Lock className="h-3.5 w-3.5 text-accent-primary" />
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
