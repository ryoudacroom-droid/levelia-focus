"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  CornerUpLeft,
  Crown,
  Lock,
} from "lucide-react";
import {
  SeasonCrateArt,
  type SeasonCrateArtVariant,
} from "@/components/views/SeasonCrateArt";
import { getCrateTypeForSeasonLevel } from "@/lib/rpg-engine";
import { useLanguage } from "@/store/useLanguageStore";
import type { Crate, SubscriptionTier } from "@/types/game";

const RAIL_MILESTONES = [1, 25, 50, 75, 100] as const;
const NEXT_MILESTONES = [25, 50, 75, 100] as const;
const ALL_LEVELS = Array.from({ length: 100 }, (_, i) => i + 1);

interface SeasonPassTrackProps {
  loop: 1 | 2;
  /** Actual player progression level inside this loop (1..100, or 0 if Loop 2 not entered yet). */
  currentLevel: number;
  /** Authoritative highest level awarded in this loop (`loop1MaxCrateLevelAwarded` / `loop2MaxCrateLevelAwarded`). */
  maxAwardedLevel: number;
  /** Map of `crate.sourceLevel` -> pending unopened Crate (Loop 1: lvl, Loop 2: 100 + lvl). */
  pendingBySourceLevel: Map<number, Crate>;
  activeSubTier: SubscriptionTier;
  onOpenCrate: (crateId: string) => void;
  onGoToTreasury: () => void;
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

export const SeasonPassTrack = memo(function SeasonPassTrack({
  loop,
  currentLevel,
  maxAwardedLevel,
  pendingBySourceLevel,
  activeSubTier,
  onOpenCrate,
  onGoToTreasury,
}: SeasonPassTrackProps) {
  const { isAr, t } = useLanguage();
  const sc = t.seasonCrates;

  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const lastPositionedLoopRef = useRef<number | null>(null);
  const [isCurrentOffscreen, setIsCurrentOffscreen] = useState(false);

  const focusTargetLevel = Math.max(1, Math.min(100, currentLevel || 1));

  // RTL-safe element-based centering inside the horizontal scroll container.
  const scrollToLevel = useCallback(
    (level: number, behavior: ScrollBehavior = "smooth") => {
      const container = scrollerRef.current;
      const el = cardRefs.current.get(level);
      if (!container || !el) return;
      const cRect = container.getBoundingClientRect();
      const eRect = el.getBoundingClientRect();
      const delta = eRect.left + eRect.width / 2 - (cRect.left + cRect.width / 2);
      const effectiveBehavior: ScrollBehavior =
        behavior === "smooth" && prefersReducedMotion() ? "auto" : behavior;
      container.scrollTo({
        left: container.scrollLeft + delta,
        behavior: effectiveBehavior,
      });
    },
    []
  );

  // Position once on mount and when switching loops (never on countdown ticks / unrelated renders).
  useEffect(() => {
    if (lastPositionedLoopRef.current === loop) return;
    lastPositionedLoopRef.current = loop;
    const raf = window.requestAnimationFrame(() => {
      scrollToLevel(focusTargetLevel, "auto");
    });
    return () => window.cancelAnimationFrame(raf);
  }, [loop, focusTargetLevel, scrollToLevel]);

  // Observe whether the player's current level card is visible inside the track.
  useEffect(() => {
    const container = scrollerRef.current;
    const targetEl = cardRefs.current.get(focusTargetLevel);
    if (!container || !targetEl || typeof IntersectionObserver === "undefined") {
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          setIsCurrentOffscreen(!entry.isIntersecting);
        }
      },
      { root: container, threshold: 0.35 }
    );
    observer.observe(targetEl);
    return () => observer.disconnect();
  }, [loop, focusTargetLevel]);

  const scrollByStep = (direction: "prev" | "next") => {
    const container = scrollerRef.current;
    if (!container) return;
    const step = Math.max(240, Math.round(container.clientWidth * 0.72));
    // In RTL, "next" (later levels) moves toward negative X on screen.
    const sign = isAr
      ? direction === "next"
        ? -1
        : 1
      : direction === "next"
      ? 1
      : -1;
    container.scrollBy({
      left: sign * step,
      behavior: prefersReducedMotion() ? "auto" : "smooth",
    });
  };

  // Next milestone is strictly derived from real player progression, NOT manual scrolling.
  const nextMilestone = useMemo(() => {
    const found = NEXT_MILESTONES.find((m) => m > currentLevel);
    if (!found) return null;
    const levelsRemaining = Math.max(0, found - currentLevel);
    const isJackpot = found === 100;
    const isEntitlementLocked =
      loop === 2 && activeSubTier === "premium" && found > 50;
    return {
      level: found,
      levelsRemaining,
      isJackpot,
      badge: isJackpot ? "3★" : "2★",
      isEntitlementLocked,
    };
  }, [currentLevel, loop, activeSubTier]);

  const railProgressPct = useMemo(() => {
    const clamped = Math.max(1, Math.min(100, currentLevel || 1));
    return ((clamped - 1) / 99) * 100;
  }, [currentLevel]);

  return (
    <div className="space-y-3">
      {/* Main Track Row (Scrollable 1–100 Journey + Desktop Trailing Next Milestone Preview) */}
      <div className="flex items-stretch gap-3">
        {/* Scrollable Horizontal Journey */}
        <div className="relative min-w-0 flex-1 rounded-2xl border border-[#262A33] bg-[#16181D] px-2 py-3 sm:px-3">
          {/* Desktop Scroll Arrows */}
          <button
            type="button"
            onClick={() => scrollByStep("prev")}
            aria-label={isAr ? "السابق" : "Previous levels"}
            className="absolute start-1.5 top-1/2 z-20 hidden h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full border border-[#262A33] bg-[#0E0F12]/95 text-[#9CA3AF] transition-colors hover:border-[#E5A93C] hover:text-[#E5A93C] md:flex"
          >
            {isAr ? (
              <ChevronRight className="h-4 w-4" />
            ) : (
              <ChevronLeft className="h-4 w-4" />
            )}
          </button>
          <button
            type="button"
            onClick={() => scrollByStep("next")}
            aria-label={isAr ? "التالي" : "Next levels"}
            className="absolute end-1.5 top-1/2 z-20 hidden h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full border border-[#262A33] bg-[#0E0F12]/95 text-[#9CA3AF] transition-colors hover:border-[#E5A93C] hover:text-[#E5A93C] md:flex"
          >
            {isAr ? (
              <ChevronLeft className="h-4 w-4" />
            ) : (
              <ChevronRight className="h-4 w-4" />
            )}
          </button>

          <div
            ref={scrollerRef}
            className="flex snap-x snap-proximity items-start gap-2 overflow-x-auto px-2 pb-1 pt-2 [scrollbar-width:thin] md:px-9"
          >
            {ALL_LEVELS.map((lvl) => {
              const sourceKey = loop === 1 ? lvl : 100 + lvl;
              const pendingCrate = pendingBySourceLevel.get(sourceKey);
              const crateType = getCrateTypeForSeasonLevel(lvl);
              const isMilestone = crateType === "star2" || crateType === "star3";
              const isJackpot = crateType === "star3";
              const isEntitlementLocked =
                loop === 2 && activeSubTier === "premium" && lvl > 50;
              const isCurrent = currentLevel > 0 && lvl === currentLevel;
              const isReady = !isEntitlementLocked && Boolean(pendingCrate);
              const isClaimed =
                !isEntitlementLocked && !isReady && lvl <= maxAwardedLevel;
              const reachedLine = lvl <= currentLevel;

              let artVariant: SeasonCrateArtVariant = "locked";
              if (isClaimed) artVariant = "opened";
              else if (isJackpot) artVariant = "jackpot";
              else if (isMilestone) artVariant = "milestone";
              else if (isReady) artVariant = "standard";
              else artVariant = "locked";

              const cardClasses = isEntitlementLocked
                ? "border-dashed border-[#262A33] bg-[#0E0F12]/70 opacity-75 hover:border-[#E5A93C]/50"
                : isReady
                ? "border-[#E5A93C] bg-[#1D2028]"
                : isClaimed
                ? "border-[#262A33] bg-[#0E0F12]/80"
                : isJackpot
                ? "border-[#E5A93C]/65 bg-[#12100C]"
                : isMilestone
                ? "border-[#E5A93C]/40 bg-[#12110E]"
                : "border-[#262A33] bg-[#0E0F12]";

              const handleCardClick = () => {
                if (isEntitlementLocked) {
                  onGoToTreasury();
                } else if (isReady && pendingCrate) {
                  onOpenCrate(pendingCrate.id);
                }
              };

              const isInteractive = isEntitlementLocked || isReady;

              return (
                <div
                  key={lvl}
                  ref={(node) => {
                    if (node) cardRefs.current.set(lvl, node);
                    else cardRefs.current.delete(lvl);
                  }}
                  className="relative flex w-[84px] shrink-0 snap-center flex-col items-center sm:w-[92px]"
                >
                  {/* Connecting line to next level */}
                  {lvl < 100 && (
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none absolute -end-2 top-[44px] h-[2px] w-2 ${
                        reachedLine ? "bg-[#E5A93C]" : "bg-[#262A33]"
                      }`}
                    />
                  )}

                  {/* Reward Card */}
                  <button
                    type="button"
                    disabled={!isInteractive}
                    onClick={handleCardClick}
                    aria-label={`Lv. ${lvl}${
                      isEntitlementLocked
                        ? ` — ${sc.legendaryPassBadge}`
                        : isReady
                        ? ` — ${sc.stateReady}`
                        : isClaimed
                        ? ` — ${sc.stateClaimed}`
                        : ` — ${sc.stateLocked}`
                    }`}
                    className={`relative flex h-[92px] w-full flex-col items-center justify-center rounded-xl border px-1.5 pb-1.5 pt-3 transition-colors sm:h-[96px] ${cardClasses} ${
                      isCurrent ? "ring-1 ring-[#E5A93C]/80 ring-offset-1 ring-offset-[#16181D]" : ""
                    } ${isInteractive ? "cursor-pointer" : "cursor-default"}`}
                  >
                    {/* Top-start Milestone Star Badge */}
                    {isMilestone && !isClaimed && (
                      <span
                        dir="ltr"
                        className={`absolute start-1 top-1 z-10 rounded px-1 py-0.5 font-mono text-[8px] font-extrabold leading-none ${
                          isJackpot
                            ? "bg-[#E5A93C] text-[#0E0F12]"
                            : "bg-[#1D2028] text-[#E5A93C]"
                        }`}
                      >
                        {isJackpot ? "3★" : "2★"}
                      </span>
                    )}

                    {/* Top-end Status Icon */}
                    {isClaimed && (
                      <span
                        className="absolute end-1 top-1 flex h-4 w-4 items-center justify-center rounded-full bg-[#4ADE80]/20 text-[#4ADE80]"
                        aria-label={sc.stateClaimed}
                      >
                        <Check className="h-2.5 w-2.5 stroke-[3]" />
                      </span>
                    )}
                    {isEntitlementLocked && (
                      <span
                        className="absolute end-1 top-1 flex h-4 w-4 items-center justify-center rounded-full bg-[#1D2028] text-[#E5A93C]"
                        aria-label={sc.legendaryPassBadge}
                      >
                        <Crown className="h-2.5 w-2.5" />
                      </span>
                    )}
                    {!isClaimed && !isReady && !isEntitlementLocked && (
                      <span
                        className="absolute end-1 top-1 flex h-4 w-4 items-center justify-center text-[#6B7280]"
                        aria-label={sc.stateLocked}
                      >
                        <Lock className="h-2.5 w-2.5" />
                      </span>
                    )}

                    <SeasonCrateArt
                      variant={artVariant}
                      className={
                        isJackpot ? "h-13 w-13" : "h-11 w-11 sm:h-12 sm:w-12"
                      }
                    />

                    {/* Bottom Status Pill */}
                    {isReady && (
                      <span className="mt-0.5 rounded-full bg-[#E5A93C] px-1.5 py-px text-[8px] font-extrabold uppercase leading-tight text-[#0E0F12]">
                        {sc.stateReady}
                      </span>
                    )}
                    {isEntitlementLocked && (
                      <span className="mt-0.5 truncate rounded-full bg-[#1D2028] px-1.5 py-px text-[8px] font-bold leading-tight text-[#E5A93C]">
                        {isAr ? "أسطوري" : "Legend"}
                      </span>
                    )}
                    {isJackpot && !isReady && !isClaimed && !isEntitlementLocked && (
                      <span className="mt-0.5 rounded-full bg-[#E5A93C]/15 px-1.5 py-px text-[8px] font-bold leading-tight text-[#E5A93C]">
                        {sc.jackpotLabel}
                      </span>
                    )}
                  </button>

                  {/* Level Label */}
                  <span
                    dir="ltr"
                    className={`mt-1.5 font-mono text-[10px] font-bold ${
                      isCurrent
                        ? "text-[#E5A93C]"
                        : isClaimed
                        ? "text-[#9CA3AF]"
                        : isMilestone
                        ? "text-[#F4F5F7]"
                        : "text-[#6B7280]"
                    }`}
                  >
                    Lv.{lvl}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Desktop Trailing Independent Next Milestone Preview */}
        <div className="hidden w-36 shrink-0 flex-col items-center justify-center rounded-2xl border border-[#262A33] bg-[#16181D] p-3 text-center md:flex">
          <span className="text-[9px] font-bold uppercase tracking-wider text-[#9CA3AF]">
            {sc.nextMilestoneLabel}
          </span>
          {nextMilestone ? (
            <button
              type="button"
              onClick={() =>
                nextMilestone.isEntitlementLocked
                  ? onGoToTreasury()
                  : scrollToLevel(nextMilestone.level)
              }
              className="mt-2 flex w-full flex-col items-center rounded-xl border border-[#E5A93C]/45 bg-[#0E0F12] p-2 transition-colors hover:border-[#E5A93C]"
            >
              <SeasonCrateArt
                variant={nextMilestone.isJackpot ? "jackpot" : "milestone"}
                className="h-12 w-12"
              />
              <span dir="ltr" className="mt-1 font-mono text-xs font-extrabold text-[#F4F5F7]">
                Lv.{nextMilestone.level} · {nextMilestone.badge}
              </span>
              <span className="mt-0.5 text-[10px] font-medium text-[#E5A93C]">
                {nextMilestone.isEntitlementLocked
                  ? sc.legendaryPassBadge
                  : sc.levelsLeft(nextMilestone.levelsRemaining)}
              </span>
            </button>
          ) : (
            <div className="mt-2 flex w-full flex-col items-center rounded-xl border border-[#4ADE80]/35 bg-[#0E0F12] p-3">
              <Check className="h-6 w-6 text-[#4ADE80]" />
              <span className="mt-1.5 text-[10px] font-bold text-[#4ADE80]">
                {sc.seasonCompleteLabel}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Mobile Compact Next Milestone Bar */}
      <div className="md:hidden">
        {nextMilestone ? (
          <button
            type="button"
            onClick={() =>
              nextMilestone.isEntitlementLocked
                ? onGoToTreasury()
                : scrollToLevel(nextMilestone.level)
            }
            className="flex w-full items-center justify-between gap-2 rounded-xl border border-[#262A33] bg-[#16181D] px-3 py-2 text-start transition-colors hover:border-[#E5A93C]/60"
          >
            <div className="flex items-center gap-2.5">
              <SeasonCrateArt
                variant={nextMilestone.isJackpot ? "jackpot" : "milestone"}
                className="h-8 w-8 shrink-0"
              />
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#9CA3AF]">
                  {sc.nextRewardLabel}
                </p>
                <p dir="ltr" className="font-mono text-xs font-extrabold text-[#F4F5F7]">
                  Lv.{nextMilestone.level} · {nextMilestone.badge}
                </p>
              </div>
            </div>
            <span className="rounded-full bg-[#0E0F12] px-2.5 py-1 text-[10px] font-bold text-[#E5A93C]">
              {nextMilestone.isEntitlementLocked
                ? sc.legendaryPassBadge
                : sc.levelsLeft(nextMilestone.levelsRemaining)}
            </span>
          </button>
        ) : (
          <div className="flex items-center justify-center gap-1.5 rounded-xl border border-[#4ADE80]/30 bg-[#16181D] px-3 py-2 text-xs font-bold text-[#4ADE80]">
            <Check className="h-4 w-4" />
            <span>{sc.seasonCompleteLabel}</span>
          </div>
        )}
      </div>

      {/* Quick Milestone Navigation Rail + Return to My Level */}
      <div className="flex items-center gap-3 px-1">
        <div className="relative flex flex-1 items-center justify-between">
          {/* Thin rail track */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-2 top-1/2 h-[2px] -translate-y-1/2 bg-[#262A33]"
          >
            <div
              className="h-full bg-[#E5A93C] transition-all duration-300"
              style={{ width: `${railProgressPct}%` }}
            />
          </div>

          {RAIL_MILESTONES.map((m) => {
            const reached = currentLevel >= m;
            const lockedForPremium =
              loop === 2 && activeSubTier === "premium" && m > 50;
            return (
              <button
                key={m}
                type="button"
                onClick={() => scrollToLevel(m)}
                dir="ltr"
                className={`relative z-10 inline-flex h-6 min-w-7 items-center justify-center rounded-full border px-1.5 font-mono text-[10px] font-bold transition-colors ${
                  lockedForPremium
                    ? "border-[#262A33] bg-[#0E0F12] text-[#6B7280] hover:border-[#E5A93C]/60"
                    : reached
                    ? "border-[#E5A93C] bg-[#E5A93C] text-[#0E0F12]"
                    : "border-[#262A33] bg-[#16181D] text-[#9CA3AF] hover:border-[#6B7280] hover:text-[#F4F5F7]"
                }`}
              >
                {m}
              </button>
            );
          })}
        </div>

        {isCurrentOffscreen && (
          <button
            type="button"
            onClick={() => scrollToLevel(focusTargetLevel)}
            className="inline-flex h-6 shrink-0 items-center gap-1 rounded-full border border-[#E5A93C]/50 bg-[#16181D] px-2.5 text-[10px] font-bold text-[#E5A93C] transition-colors hover:bg-[#1D2028]"
          >
            <CornerUpLeft className="h-3 w-3" />
            <span>{sc.myLevelBtn}</span>
          </button>
        )}
      </div>
    </div>
  );
});
