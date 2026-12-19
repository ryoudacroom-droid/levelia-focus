"use client";

import { useState } from "react";
import {
  Check,
  Clock,
  Crown,
  Gift,
  Lock,
  Palette,
  PackageOpen,
  Shield,
  Sparkles,
  Tag,
  User,
  X,
  Zap,
} from "lucide-react";
import { getItemById, getItemsBySlot } from "@/lib/items-catalog";
import {
  getBoostAuraStyle,
  RARITY_CONFIG,
  RARITY_ORDER,
  toRoman,
} from "@/lib/rarity";
import {
  EXP_PER_LEVEL,
  getSeasonCountdown,
  MAX_LEVEL,
  MILESTONE_LEVELS,
} from "@/lib/rpg-engine";
import { useGameStore } from "@/store/useGameStore";
import type { CrateDropResult, ItemSlot } from "@/types/game";

const SLOT_TABS: Array<{ id: ItemSlot; label: string; Icon: typeof Tag }> = [
  { id: "title", label: "Titles", Icon: Tag },
  { id: "frame", label: "Avatar Frames", Icon: Shield },
  { id: "nameColor", label: "Name Colors", Icon: Palette },
];

const MILESTONE_LIST = [25, 50, 75, 100];

export function SeasonCratesView() {
  const {
    state,
    effectiveNow,
    openSingleCrate,
    openAllUnopenedCrates,
    equipCosmetic,
  } = useGameStore();

  const [activeSlot, setActiveSlot] = useState<ItemSlot>("title");
  const [recentDrop, setRecentDrop] = useState<CrateDropResult | null>(null);
  const [haulDrops, setHaulDrops] = useState<CrateDropResult[] | null>(null);

  const countdown = getSeasonCountdown(
    state.season.startTimestamp,
    effectiveNow || state.season.startTimestamp
  );
  const seasonOverallPct = Math.min(
    100,
    ((state.season.level - 1) / (MAX_LEVEL - 1)) * 100
  );
  const seasonLevelPct = Math.min(
    100,
    (state.season.exp / EXP_PER_LEVEL) * 100
  );

  const normalCrateCount = state.unopenedCrates.filter(
    (c) => c.type === "normal"
  ).length;
  const goldenCrateCount = state.unopenedCrates.filter(
    (c) => c.type === "golden"
  ).length;

  const equippedTitle = getItemById(state.equipped.titleId);
  const equippedFrame = getItemById(state.equipped.frameId);
  const equippedNameColor = getItemById(state.equipped.nameColorId);
  const boostAura = getBoostAuraStyle(state.general.boost);

  const slotItems = getItemsBySlot(activeSlot).sort((a, b) => {
    const aOwned = state.inventory[a.id] ? 1 : 0;
    const bOwned = state.inventory[b.id] ? 1 : 0;
    if (aOwned !== bOwned) return bOwned - aOwned;
    return RARITY_CONFIG[b.rarity].rank - RARITY_CONFIG[a.rarity].rank;
  });

  const isEquipped = (itemId: string, slot: ItemSlot): boolean => {
    if (slot === "title") return state.equipped.titleId === itemId;
    if (slot === "frame") return state.equipped.frameId === itemId;
    return state.equipped.nameColorId === itemId;
  };

  const handleOpenSingle = (crateId?: string) => {
    const drop = openSingleCrate(crateId);
    if (drop) {
      setHaulDrops(null);
      setRecentDrop(drop);
    }
  };

  const handleOpenAll = () => {
    const drops = openAllUnopenedCrates();
    if (drops.length > 0) {
      const sorted = [...drops].sort(
        (a, b) =>
          RARITY_CONFIG[b.item.rarity].rank - RARITY_CONFIG[a.item.rarity].rank
      );
      setRecentDrop(null);
      setHaulDrops(sorted);
    }
  };

  const totalOwnedCount = Object.keys(state.inventory).length;

  return (
    <div className="space-y-5 animate-float-in">
      {/* Weekly Season Progress Card */}
      <section className="rpg-panel relative overflow-hidden rounded-2xl border border-purple-500/35 p-5 sm:p-6">
        <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-purple-500/10 blur-3xl" />

        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-purple-400/40 bg-purple-500/15 px-3 py-1 font-mono text-[11px] font-semibold uppercase tracking-wider text-purple-200">
              <Zap className="h-3.5 w-3.5" />
              Season #{state.season.number} • 2x EXP
            </span>
            <h1 className="mt-2.5 text-2xl font-extrabold tracking-tight text-slate-100 sm:text-3xl">
              Season &amp; Crates
            </h1>
            <p className="mt-1 text-xs text-slate-400 sm:text-sm">
              Every Season Level-Up drops 1 Season Crate. Levels 25, 50, 75, and
              100 award a{" "}
              <span className="font-semibold text-amber-300">
                Golden Milestone Crate
              </span>
              .
            </p>
          </div>

          <div className="rounded-xl border border-purple-400/35 bg-slate-950/70 px-4 py-3 text-right">
            <p className="flex items-center justify-end gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-purple-300">
              <Clock className="h-3.5 w-3.5" />
              Weekly Reset In
            </p>
            <p className="mt-1 font-mono text-lg font-bold text-slate-100 sm:text-xl">
              {countdown.formatted}
            </p>
          </div>
        </div>

        {/* Season Level Bar + Milestones */}
        <div className="mt-5 rounded-xl border border-slate-700/60 bg-slate-950/60 p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div className="flex items-baseline gap-2">
              <span className="font-mono text-xl font-bold text-slate-100">
                Season Lv. {state.season.level}
              </span>
              <span className="font-mono text-xs text-slate-500">
                / {MAX_LEVEL}
              </span>
            </div>
            <span className="font-mono text-xs text-purple-300">
              {state.season.exp} / {EXP_PER_LEVEL} EXP ({Math.round(seasonLevelPct)}
              %) • {state.season.totalExp} total SZN EXP
            </span>
          </div>

          <div className="relative mt-4">
            <div className="h-3 overflow-hidden rounded-full bg-slate-800/90">
              <div
                className="h-full rounded-full bg-gradient-to-r from-purple-500 via-fuchsia-400 to-amber-300 transition-all duration-500"
                style={{ width: `${Math.max(1, seasonOverallPct)}%` }}
              />
            </div>

            {/* Milestone Markers */}
            <div className="mt-3 grid grid-cols-4 gap-2">
              {MILESTONE_LIST.map((lvl) => {
                const reached = state.season.level >= lvl;
                return (
                  <div
                    key={lvl}
                    className={`flex items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-center transition ${
                      reached
                        ? "border-amber-400/70 bg-amber-500/15 text-amber-200 shadow-[0_0_16px_-6px_rgba(251,191,36,0.6)]"
                        : "border-slate-700/70 bg-slate-900/50 text-slate-500"
                    }`}
                  >
                    <Crown
                      className={`h-3.5 w-3.5 shrink-0 ${
                        reached ? "text-amber-300" : "text-slate-600"
                      }`}
                    />
                    <span className="font-mono text-xs font-bold">
                      Lv. {lvl}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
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
                Unopened Crates Queue
              </h2>
              <p className="text-xs text-slate-400">
                {state.unopenedCrates.length} waiting ({normalCrateCount} Normal
                • {goldenCrateCount} Golden)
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
                Open Next Crate
              </button>
              <button
                type="button"
                onClick={handleOpenAll}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/60 bg-amber-500/20 px-4 py-2 text-xs font-bold text-amber-200 transition hover:bg-amber-500/30"
              >
                <Sparkles className="h-4 w-4" />
                Open All ({state.unopenedCrates.length})
              </button>
            </div>
          )}
        </div>

        {/* Single Crate Reveal Panel */}
        {recentDrop && (
          <div
            key={recentDrop.crate.id}
            className={`animate-reveal-pop relative mt-5 rounded-2xl border p-5 ${
              RARITY_CONFIG[recentDrop.item.rarity].borderClass
            } ${RARITY_CONFIG[recentDrop.item.rarity].bgClass} ${
              RARITY_CONFIG[recentDrop.item.rarity].glowClass
            }`}
          >
            <button
              type="button"
              onClick={() => setRecentDrop(null)}
              aria-label="Close reveal"
              className="absolute right-3 top-3 rounded-lg p-1.5 text-slate-400 hover:bg-slate-900/60 hover:text-slate-100"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded-full px-2.5 py-0.5 font-mono text-[11px] font-bold uppercase tracking-wider ${
                      RARITY_CONFIG[recentDrop.item.rarity].badgeClass
                    }`}
                  >
                    {RARITY_CONFIG[recentDrop.item.rarity].label}
                  </span>
                  <span className="text-xs text-slate-400">
                    {recentDrop.crate.type === "golden"
                      ? `Golden Crate (Lv. ${recentDrop.crate.sourceLevel})`
                      : `Season Crate (Lv. ${recentDrop.crate.sourceLevel})`}
                  </span>
                  {recentDrop.isDuplicate ? (
                    <span className="rounded-full bg-slate-800 px-2 py-0.5 font-mono text-[10px] text-slate-300">
                      Duplicate
                    </span>
                  ) : (
                    <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
                      NEW!
                    </span>
                  )}
                </div>

                <h3
                  className={`mt-2 text-2xl font-extrabold ${
                    recentDrop.item.slot === "nameColor"
                      ? recentDrop.item.previewClass
                      : RARITY_CONFIG[recentDrop.item.rarity].textClass
                  }`}
                >
                  {recentDrop.item.name}
                </h3>
                <p className="mt-1 text-xs text-slate-300">
                  {recentDrop.item.description}
                </p>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                {isEquipped(recentDrop.item.id, recentDrop.item.slot) ? (
                  <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/50 bg-emerald-500/15 px-4 py-2 text-xs font-bold text-emerald-300">
                    <Check className="h-4 w-4" />
                    Equipped
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      equipCosmetic(recentDrop.item.id, recentDrop.item.slot)
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-white"
                  >
                    Equip Now
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Bulk "Open All" Haul Summary */}
        {haulDrops && haulDrops.length > 0 && (
          <div className="animate-float-in mt-5 rounded-2xl border border-purple-400/45 bg-slate-950/75 p-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-100">
                Opened {haulDrops.length} Crates — Loot Haul
              </h3>
              <button
                type="button"
                onClick={() => setHaulDrops(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
                aria-label="Close haul summary"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-3 grid max-h-60 gap-2 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3">
              {haulDrops.map((drop) => {
                const rarityMeta = RARITY_CONFIG[drop.item.rarity];
                const equipped = isEquipped(drop.item.id, drop.item.slot);
                return (
                  <div
                    key={drop.crate.id}
                    className={`flex items-center justify-between gap-2 rounded-xl border p-2.5 ${rarityMeta.borderClass} ${rarityMeta.bgClass}`}
                  >
                    <div className="min-w-0">
                      <p
                        className={`truncate text-xs font-bold ${rarityMeta.textClass}`}
                      >
                        {drop.item.name}
                      </p>
                      <p className="text-[10px] text-slate-400">
                        {rarityMeta.label} •{" "}
                        {drop.isDuplicate ? "Dup" : "NEW"}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        equipCosmetic(drop.item.id, drop.item.slot)
                      }
                      disabled={equipped}
                      className={`shrink-0 rounded-lg px-2 py-1 text-[10px] font-bold transition ${
                        equipped
                          ? "bg-emerald-500/20 text-emerald-300"
                          : "bg-slate-800 text-slate-200 hover:bg-slate-700"
                      }`}
                    >
                      {equipped ? "On" : "Equip"}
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
              No unopened crates in your queue
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Earn Season EXP (2x rate!) from Pomodoro sessions, Daily Tasks, or
              Study Hub Stars to level up and receive crates.
            </p>
          </div>
        ) : (
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {state.unopenedCrates.map((crate) => {
              const isGolden =
                crate.type === "golden" || MILESTONE_LEVELS.has(crate.sourceLevel);
              return (
                <button
                  key={crate.id}
                  type="button"
                  onClick={() => handleOpenSingle(crate.id)}
                  className={`group flex flex-col items-center rounded-xl border p-4 text-center transition hover:-translate-y-0.5 ${
                    isGolden
                      ? "border-amber-400/70 bg-gradient-to-b from-amber-500/20 to-slate-950/80 shadow-[0_0_24px_-8px_rgba(251,191,36,0.65)] hover:border-amber-300"
                      : "border-slate-700/80 bg-gradient-to-b from-sky-500/10 to-slate-950/80 hover:border-sky-400/60"
                  }`}
                >
                  <div
                    className={`flex h-12 w-12 items-center justify-center rounded-xl border transition group-hover:scale-105 ${
                      isGolden
                        ? "border-amber-300/70 bg-amber-500/25 text-amber-200"
                        : "border-sky-400/40 bg-sky-500/15 text-sky-300"
                    }`}
                  >
                    {isGolden ? (
                      <Crown className="h-6 w-6" />
                    ) : (
                      <Gift className="h-6 w-6" />
                    )}
                  </div>
                  <span
                    className={`mt-2.5 text-xs font-bold ${
                      isGolden ? "text-amber-200" : "text-slate-200"
                    }`}
                  >
                    {isGolden ? "Golden Crate" : "Season Crate"}
                  </span>
                  <span className="mt-0.5 font-mono text-[10px] text-slate-400">
                    Lv. {crate.sourceLevel} Reward
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Drop Odds Legend */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/80 pt-4 text-[11px] text-slate-400">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-semibold text-slate-300">Normal Odds:</span>
            {RARITY_ORDER.slice()
              .reverse()
              .map((r) => (
                <span key={r} className="inline-flex items-center gap-1.5">
                  <span
                    className={`h-2 w-2 rounded-full ${RARITY_CONFIG[r].dotClass}`}
                  />
                  <span className={RARITY_CONFIG[r].textClass}>
                    {RARITY_CONFIG[r].label}
                  </span>
                  <span className="font-mono text-slate-500">
                    {RARITY_CONFIG[r].normalWeight}%
                  </span>
                </span>
              ))}
          </div>
          <span className="font-mono text-amber-300/90">
            Golden Milestone: 75% Epic • 25% Legendary
          </span>
        </div>
      </section>

      {/* Equipment & Wardrobe */}
      <section className="rpg-panel rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-100 sm:text-lg">
              Character Equipment &amp; Wardrobe
            </h2>
            <p className="text-xs text-slate-400">
              Equipped cosmetics immediately style your Character Card and
              Leaderboard row. ({totalOwnedCount} unlocked)
            </p>
          </div>

          {/* Live Mini Preview */}
          <div
            className={`flex items-center gap-3 rounded-xl border bg-slate-950/75 px-4 py-2.5 ${boostAura.cardAuraClass}`}
          >
            <div
              className={`flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 ${
                equippedFrame?.ringClass ?? "border-2 border-slate-500"
              }`}
            >
              <User className="h-5 w-5 text-slate-200" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span
                  className={`truncate text-sm font-extrabold ${
                    equippedNameColor?.previewClass ?? "text-slate-100"
                  }`}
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
                <span
                  className={`mt-0.5 inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    equippedTitle.badgeClass ??
                    RARITY_CONFIG[equippedTitle.rarity].badgeClass
                  }`}
                >
                  {equippedTitle.name}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Slot Tabs */}
        <div className="mt-5 flex flex-wrap gap-2 border-b border-slate-800/80 pb-3">
          {SLOT_TABS.map(({ id, label, Icon }) => {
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
            const entry = state.inventory[item.id];
            const owned = Boolean(entry);
            const equipped = isEquipped(item.id, item.slot);
            const rarityMeta = RARITY_CONFIG[item.rarity];

            return (
              <div
                key={item.id}
                className={`flex flex-col justify-between rounded-xl border p-4 transition ${
                  owned
                    ? `${rarityMeta.borderClass} ${rarityMeta.bgClass} ${
                        equipped ? rarityMeta.glowClass : ""
                      }`
                    : "border-slate-800/80 bg-slate-950/40 opacity-55"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider ${rarityMeta.badgeClass}`}
                    >
                      {rarityMeta.label}
                    </span>
                    {owned ? (
                      entry.count > 1 ? (
                        <span className="rounded bg-slate-800/80 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                          ×{entry.count}
                        </span>
                      ) : null
                    ) : (
                      <Lock className="h-3.5 w-3.5 text-slate-500" />
                    )}
                  </div>

                  {/* Live slot preview */}
                  <div className="mt-3 flex items-center gap-3">
                    {item.slot === "frame" && (
                      <div
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-900 ${
                          item.ringClass ?? "border-2 border-slate-600"
                        }`}
                      >
                        <User className="h-5 w-5 text-slate-300" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <h3
                        className={`truncate text-sm font-extrabold ${
                          item.slot === "nameColor"
                            ? item.previewClass
                            : rarityMeta.textClass
                        }`}
                      >
                        {item.name}
                      </h3>
                      <p className="mt-0.5 text-[11px] leading-snug text-slate-400">
                        {item.description}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="mt-4">
                  {owned ? (
                    <button
                      type="button"
                      onClick={() =>
                        equipCosmetic(equipped ? null : item.id, item.slot)
                      }
                      className={`w-full rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                        equipped
                          ? "border border-emerald-400/50 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30"
                          : "bg-slate-800/90 text-slate-100 hover:bg-sky-500/25 hover:text-sky-100"
                      }`}
                    >
                      {equipped ? "Equipped ✓" : "Equip"}
                    </button>
                  ) : (
                    <div className="rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-1.5 text-center text-[11px] font-medium text-slate-500">
                      Locked • Open Season Crates
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
