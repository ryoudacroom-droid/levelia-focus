"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowRight,
  Check,
  FastForward,
  PackageOpen,
  Sparkles,
  Star,
  X,
  Zap,
} from "lucide-react";
import { AvatarFrame } from "@/components/AvatarFrame";
import { getNameColorClass } from "@/components/NameColorText";
import { TitleBadge } from "@/components/TitleBadge";
import { RARITY_CONFIG } from "@/lib/rarity";
import { MAX_ITEM_STACK } from "@/lib/rpg-engine";
import { useLanguage } from "@/store/useLanguageStore";
import type { CrateDropResult, CrateStarTier, ItemSlot } from "@/types/game";

interface CrateRevealModalProps {
  drop: CrateDropResult;
  remainingCrates: number;
  isEquipped: (itemId: string, slot: ItemSlot) => boolean;
  onEquip: (itemId: string, slot: ItemSlot) => void;
  onOpenNext: () => void;
  onClose: () => void;
}

const ROMAN = ["I", "II", "III", "IV", "V"];

function StarRow({
  stars,
  animated = false,
}: {
  stars: CrateStarTier;
  animated?: boolean;
}) {
  const starColor =
    stars === 3
      ? "fill-amber-300 text-amber-200 drop-shadow-[0_0_14px_rgba(251,191,36,0.95)]"
      : stars === 2
      ? "fill-sky-300 text-sky-200 drop-shadow-[0_0_12px_rgba(56,189,248,0.85)]"
      : "fill-slate-200 text-slate-100 drop-shadow-[0_0_8px_rgba(226,232,240,0.55)]";

  return (
    <div dir="ltr" className="flex items-center justify-center gap-2">
      {[1, 2, 3].map((idx) => {
        const active = idx <= stars;
        return (
          <Star
            key={idx}
            className={`transition-all duration-300 ${
              stars === 3 ? "h-9 w-9 sm:h-10 sm:w-10" : "h-8 w-8 sm:h-9 sm:w-9"
            } ${
              active
                ? `${starColor} ${animated ? "animate-star-pop" : ""}`
                : "text-slate-700/70"
            }`}
            style={
              active && animated ? { animationDelay: `${(idx - 1) * 90}ms` } : undefined
            }
          />
        );
      })}
    </div>
  );
}

export function CrateRevealModal({
  drop,
  remainingCrates,
  isEquipped,
  onEquip,
  onOpenNext,
  onClose,
}: CrateRevealModalProps) {
  const { dir, t } = useLanguage();
  const sc = t.seasonCrates;

  // Stage animation: starts at baseStar, steps up to finalStar, then reveals loot
  const [displayedStar, setDisplayedStar] = useState<CrateStarTier>(drop.baseStar);
  const [revealed, setRevealed] = useState<boolean>(false);
  const [flashKey, setFlashKey] = useState<number>(0);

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

  useEffect(() => {
    const timers: Array<ReturnType<typeof setTimeout>> = [];
    if (drop.finalStar === drop.baseStar) {
      timers.push(setTimeout(() => setRevealed(true), 360));
    } else if (drop.finalStar - drop.baseStar === 1) {
      timers.push(
        setTimeout(() => {
          setDisplayedStar(drop.finalStar);
          setFlashKey((k) => k + 1);
        }, 420)
      );
      timers.push(setTimeout(() => setRevealed(true), 1020));
    } else {
      // 1★ -> 2★ -> 3★ mythic jackpot sequence
      timers.push(
        setTimeout(() => {
          setDisplayedStar(2);
          setFlashKey((k) => k + 1);
        }, 400)
      );
      timers.push(
        setTimeout(() => {
          setDisplayedStar(3);
          setFlashKey((k) => k + 1);
        }, 880)
      );
      timers.push(setTimeout(() => setRevealed(true), 1520));
    }
    return () => {
      for (const id of timers) clearTimeout(id);
    };
  }, [drop.baseStar, drop.finalStar]);

  const handleSkip = () => {
    setDisplayedStar(drop.finalStar);
    setRevealed(true);
  };

  if (typeof document === "undefined") return null;

  const primary = drop.allocations[0];
  const rarityMeta = RARITY_CONFIG[drop.effectiveRarity];
  const burstClass =
    displayedStar === 3
      ? "border-amber-300/80 star3-jackpot-burst"
      : displayedStar === 2
      ? "border-sky-300/75 star2-burst"
      : "border-slate-600/85 shadow-2xl";

  return createPortal(
    <div
      className="safe-modal-pad fixed inset-0 z-[100] flex h-[100dvh] w-screen items-center justify-center bg-slate-950/90 backdrop-blur-md sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={sc.revealModalTitle}
      dir={dir}
      onClick={revealed ? onClose : handleSkip}
    >
      <div
        className={`rpg-panel animate-float-in relative flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border transition-all duration-300 ${burstClass}`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Upgrade flash overlay */}
        {flashKey > 0 && (
          <div
            key={flashKey}
            className={`star-upgrade-flash pointer-events-none absolute inset-0 z-30 ${
              displayedStar === 3
                ? "bg-gradient-to-br from-amber-300/55 via-fuchsia-400/35 to-sky-300/45"
                : "bg-gradient-to-br from-sky-300/45 via-purple-400/30 to-transparent"
            }`}
          />
        )}

        {/* Header */}
        <div className="relative z-10 flex items-center justify-between gap-3 border-b border-slate-800/80 px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <span
              dir="ltr"
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-extrabold ${
                displayedStar === 3
                  ? "border-amber-300/70 bg-amber-500/20 text-amber-100"
                  : displayedStar === 2
                  ? "border-sky-300/70 bg-sky-500/20 text-sky-100"
                  : "border-slate-500/60 bg-slate-800 text-slate-200"
              }`}
            >
              <Sparkles className="h-3 w-3" />
              {displayedStar}★ {displayedStar === 3 ? sc.jackpotTag : sc.crateTag}
            </span>
            <span className="font-mono text-[11px] text-slate-400">
              {drop.crate.sourceLevel === 0
                ? sc.inboxGiftLabel
                : drop.crate.sourceLevel === 1
                ? sc.starterGiftLabel
                : sc.lvReward(drop.crate.sourceLevel)}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {!revealed && (
              <button
                type="button"
                onClick={handleSkip}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900/90 px-2.5 py-1 text-[11px] font-semibold text-slate-300 transition hover:text-slate-100"
              >
                <FastForward className="h-3 w-3" />
                {sc.skipAnim}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label={t.common.close}
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="relative z-10 flex-1 space-y-4 overflow-y-auto px-5 py-5">
          {/* Star Upgrade Stage */}
          <div
            className={`rounded-2xl border px-4 py-5 text-center transition-all duration-300 ${
              displayedStar === 3
                ? "border-amber-300/50 bg-gradient-to-br from-amber-950/40 via-fuchsia-950/25 to-slate-950/90"
                : displayedStar === 2
                ? "border-sky-400/45 bg-gradient-to-br from-sky-950/40 via-purple-950/20 to-slate-950/90"
                : "border-slate-700/70 bg-slate-950/75"
            }`}
          >
            <StarRow key={displayedStar} stars={displayedStar} animated />

            {drop.upgraded && (
              <div className="mt-3 flex items-center justify-center gap-1.5 font-mono text-xs font-extrabold">
                <span className="rounded-full border border-slate-600 bg-slate-900 px-2 py-0.5 text-slate-300">
                  {drop.baseStar}★
                </span>
                <ArrowRight className="h-3.5 w-3.5 text-amber-300 rtl:rotate-180" />
                <span
                  className={`rounded-full border px-2 py-0.5 ${
                    displayedStar === 3
                      ? "border-amber-300/75 bg-amber-500/25 text-amber-100"
                      : "border-sky-300/75 bg-sky-500/25 text-sky-100"
                  }`}
                >
                  {displayedStar}★ {sc.upgradedBadge}
                </span>
              </div>
            )}

            {!revealed ? (
              <p className="mt-3 animate-pulse font-mono text-xs font-semibold uppercase tracking-widest text-slate-300">
                {sc.openingRolling}
              </p>
            ) : (
              <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                <span
                  className={`rounded-full px-2.5 py-0.5 font-mono text-[11px] font-bold uppercase tracking-wider ${rarityMeta.badgeClass}`}
                >
                  {sc.rarities[drop.effectiveRarity]}
                </span>
                <span
                  dir="ltr"
                  className="rounded-full border border-white/15 bg-slate-900/90 px-2.5 py-0.5 font-mono text-[11px] font-extrabold text-slate-100"
                >
                  +{drop.totalCopiesRolled} {drop.totalCopiesRolled === 1 ? "copy" : "copies"}
                </span>
                {drop.fallbackTriggered && (
                  <span className="rounded-full border border-purple-400/50 bg-purple-500/15 px-2.5 py-0.5 font-mono text-[10px] font-bold text-purple-200">
                    {sc.fallbackCascadeBadge}
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Revealed Loot */}
          {revealed && (
            <div className="animate-reveal-pop space-y-3">
              {/* Primary Item Hero */}
              {primary ? (
                <div
                  className={`rounded-2xl border p-4 ${rarityMeta.borderClass} ${rarityMeta.bgClass}`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {primary.isNew ? (
                        <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
                          {t.common.newBadge}
                        </span>
                      ) : (
                        <span dir="ltr" className="rounded-full bg-slate-800 px-2.5 py-0.5 font-mono text-[10px] font-bold text-slate-200">
                          +{primary.copiesAdded} ({primary.newCount}/{MAX_ITEM_STACK})
                        </span>
                      )}
                      {primary.tierUpgraded && (
                        <span
                          className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase ${
                            primary.newTier === 5
                              ? "badge-celestial-apex text-white"
                              : "border border-purple-400/70 bg-purple-500/25 text-purple-100"
                          }`}
                        >
                          {primary.newTier === 5
                            ? sc.awakenedMaxBanner
                            : sc.tierUpBanner(primary.newTier)}
                        </span>
                      )}
                    </div>

                    {isEquipped(primary.item.id, primary.item.slot) ? (
                      <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/50 bg-emerald-500/15 px-3 py-1 text-[11px] font-bold text-emerald-300">
                        <Check className="h-3.5 w-3.5" />
                        {sc.equipped}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onEquip(primary.item.id, primary.item.slot)}
                        className="rounded-lg bg-slate-100 px-3 py-1 text-[11px] font-bold text-slate-950 transition hover:bg-white"
                      >
                        {sc.equipNow}
                      </button>
                    )}
                  </div>

                  <div className="mt-3 flex items-center gap-3.5">
                    {primary.item.slot === "frame" && (
                      <AvatarFrame item={primary.item} count={primary.newCount} size="md" />
                    )}
                    <div className="min-w-0 flex-1">
                      {primary.item.slot === "title" ? (
                        <TitleBadge
                          item={primary.item}
                          count={primary.newCount}
                          size="md"
                          className="px-3.5 py-1 text-sm"
                        />
                      ) : (
                        <h3
                          dir="ltr"
                          className={`truncate text-start text-xl font-extrabold ${
                            primary.item.slot === "nameColor"
                              ? getNameColorClass(primary.item, primary.newCount)
                              : rarityMeta.textClass
                          }`}
                        >
                          {primary.item.name}
                        </h3>
                      )}
                      <p className="mt-1 text-xs text-slate-300">
                        {primary.item.description}
                      </p>
                    </div>
                  </div>

                  {/* Updated X / 100 bar */}
                  <div className="mt-3 space-y-1">
                    <div className="flex items-center justify-between font-mono text-[10px]">
                      <span className="text-slate-400">
                        {sc.copiesCounter(primary.newCount, MAX_ITEM_STACK)}
                      </span>
                      <span className="text-sky-300">
                        {primary.newTier === 5
                          ? sc.maxTierBadge
                          : sc.tierLabel(primary.newTier)}
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-slate-900">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          primary.newTier === 5
                            ? "bg-gradient-to-r from-amber-300 via-sky-300 to-fuchsia-400"
                            : "bg-gradient-to-r from-sky-500 to-cyan-300"
                        }`}
                        style={{
                          width: `${Math.min(100, (primary.newCount / MAX_ITEM_STACK) * 100)}%`,
                        }}
                      />
                    </div>
                  </div>
                </div>
              ) : null}

              {/* Multi-Item Rollover Breakdown */}
              {drop.allocations.length > 1 && (
                <div className="rounded-xl border border-slate-700/80 bg-slate-950/75 p-3.5">
                  <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-300">
                    {sc.rolloverHeading(drop.allocations.length)}
                  </p>
                  <div className="space-y-2">
                    {drop.allocations.map((alloc) => {
                      const eq = isEquipped(alloc.item.id, alloc.item.slot);
                      return (
                        <div
                          key={alloc.item.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-900/60 px-3 py-2"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                dir="ltr"
                                className={`truncate text-xs font-bold ${rarityMeta.textClass}`}
                              >
                                {alloc.item.name}
                              </span>
                              <span
                                dir="ltr"
                                className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-200"
                              >
                                +{alloc.copiesAdded}
                              </span>
                              {alloc.isNew && (
                                <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[9px] font-bold text-emerald-300">
                                  {t.common.newBadge}
                                </span>
                              )}
                              {alloc.tierUpgraded && (
                                <span className="rounded bg-purple-500/25 px-1.5 py-0.5 font-mono text-[9px] font-bold text-purple-200">
                                  {alloc.newTier === 5
                                    ? "V MAX ★"
                                    : `TIER ${ROMAN[alloc.newTier - 1]}!`}
                                </span>
                              )}
                            </div>
                            <div className="mt-1 flex items-center gap-2">
                              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-800">
                                <div
                                  className="h-full rounded-full bg-sky-400"
                                  style={{
                                    width: `${Math.min(100, (alloc.newCount / MAX_ITEM_STACK) * 100)}%`,
                                  }}
                                />
                              </div>
                              <span dir="ltr" className="font-mono text-[10px] text-slate-400">
                                {alloc.newCount}/{MAX_ITEM_STACK}
                              </span>
                            </div>
                          </div>

                          <button
                            type="button"
                            disabled={eq}
                            onClick={() => onEquip(alloc.item.id, alloc.item.slot)}
                            className={`shrink-0 rounded-lg px-2.5 py-1 text-[10px] font-bold transition ${
                              eq
                                ? "bg-emerald-500/20 text-emerald-300"
                                : "bg-slate-800 text-slate-200 hover:bg-slate-700"
                            }`}
                          >
                            {eq ? sc.equippedShort : sc.equip}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Overflow General EXP Banner */}
              {drop.overflowBonusExp > 0 && (
                <div className="flex items-start justify-between gap-3 rounded-xl border border-amber-400/55 bg-amber-950/25 p-3.5">
                  <div className="flex items-start gap-2.5">
                    <Zap className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                    <div>
                      <p className="text-xs font-extrabold text-amber-200">
                        {sc.overflowExpNote(drop.overflowBonusExp)}
                      </p>
                      <p className="mt-0.5 text-[11px] text-amber-100/80">
                        {sc.overflowGeneralOnlyNote(drop.overflowCopies)}
                      </p>
                    </div>
                  </div>
                  <span
                    dir="ltr"
                    className="shrink-0 rounded-full border border-amber-300/70 bg-amber-500/20 px-2.5 py-0.5 font-mono text-xs font-extrabold text-amber-100"
                  >
                    +{drop.overflowBonusExp} GEN
                  </span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="relative z-10 flex flex-wrap items-center justify-end gap-2 border-t border-slate-800/80 bg-slate-950/75 px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-semibold text-slate-300 transition hover:text-slate-100"
          >
            {t.common.close}
          </button>
          {remainingCrates > 0 && (
            <button
              type="button"
              onClick={onOpenNext}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-sky-400 to-cyan-300 px-4 py-2 text-xs font-bold text-slate-950 shadow-[0_0_20px_-4px_rgba(56,189,248,0.6)] transition hover:from-sky-300 hover:to-cyan-200"
            >
              <PackageOpen className="h-3.5 w-3.5" />
              {sc.openNextRemaining(remainingCrates)}
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
