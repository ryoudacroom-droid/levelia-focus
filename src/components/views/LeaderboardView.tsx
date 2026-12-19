"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Cloud,
  CloudOff,
  Crown,
  Flame,
  Loader2,
  LogIn,
  Medal,
  Megaphone,
  RefreshCw,
  Shield,
  ShieldCheck,
  Trophy,
  Zap,
} from "lucide-react";
import { AvatarFrame } from "@/components/AvatarFrame";
import { getNameColorClass } from "@/components/NameColorText";
import { TitleBadge } from "@/components/TitleBadge";
import {
  formatTop3CountLabel,
  parseEncodedCosmeticId,
  resolveCatalogItem,
} from "@/lib/items-catalog";
import { toRoman } from "@/lib/rarity";
import { getItemCopyCount } from "@/lib/rpg-engine";
import { SAMPLE_RIVALS } from "@/lib/sample-rivals";
import { fetchLiveLeaderboard, type CloudProfileRow } from "@/lib/storage";
import { getCurrentWeekSeasonId } from "@/lib/supabase";
import { useAuth } from "@/store/useAuthStore";
import { useGameStore } from "@/store/useGameStore";
import { useLanguage } from "@/store/useLanguageStore";
import type { UserRole } from "@/types/game";

type BoardTab = "season" | "all-time";

interface BoardRow {
  id: string;
  isUser: boolean;
  username: string;
  boost: number;
  generalLevel: number;
  generalExp: number;
  seasonLevel: number;
  seasonExp: number;
  titleId: string | null;
  titleCount: number;
  frameId: string | null;
  frameCount: number;
  nameColorId: string | null;
  nameColorCount: number;
  role: UserRole;
  isPromoter: boolean;
  isFirstTrial: boolean;
  top3Finishes: number;
  pomodoroStreak?: number;
}

export function LeaderboardView() {
  const { state } = useGameStore();
  const { t } = useLanguage();
  const { user, mode, isSupabaseConfigured, lastSyncedAt, accountBadges, openAuthModal } =
    useAuth();

  const [tab, setTab] = useState<BoardTab>("season");
  const [liveRows, setLiveRows] = useState<CloudProfileRow[] | null>(null);
  const [liveLoading, setLiveLoading] = useState(false);
  const [liveError, setLiveError] = useState<string | null>(null);

  const canUseLive = mode === "authenticated" && Boolean(user) && isSupabaseConfigured;
  const currentSeasonId = useMemo(() => getCurrentWeekSeasonId(), []);

  const loadLive = useCallback(async () => {
    if (!canUseLive) return;
    setLiveLoading(true);
    setLiveError(null);
    const res = await fetchLiveLeaderboard(tab, currentSeasonId);
    if (res.error) {
      setLiveError(res.error);
      setLiveRows(null);
    } else {
      setLiveRows(res.rows);
    }
    setLiveLoading(false);
  }, [canUseLive, tab, currentSeasonId]);

  useEffect(() => {
    if (!canUseLive) return;
    queueMicrotask(() => {
      void loadLive();
    });
  }, [canUseLive, loadLive, lastSyncedAt]);

  const { pomodoro: pomodoroStreakState } = state.streaks;
  const userPomodoroStreak = pomodoroStreakState.current;
  const userEquippedTitleCount = state.equipped.titleId
    ? getItemCopyCount(state, state.equipped.titleId)
    : 1;
  const userEquippedFrameCount = state.equipped.frameId
    ? getItemCopyCount(state, state.equipped.frameId)
    : 1;
  const userEquippedNameColorCount = state.equipped.nameColorId
    ? getItemCopyCount(state, state.equipped.nameColorId)
    : 1;

  const isShowingLive = canUseLive && liveRows !== null && !liveError;

  const rows = useMemo<BoardRow[]>(() => {
    if (isShowingLive && liveRows) {
      return liveRows.map((p) => {
        const isCurrentUser = Boolean(user && p.id === user.id);
        const parsedTitle = parseEncodedCosmeticId(p.equipped_title);
        const parsedFrame = parseEncodedCosmeticId(p.equipped_frame);
        const parsedColor = parseEncodedCosmeticId(p.equipped_name_color);
        return {
          id: p.id,
          isUser: isCurrentUser,
          username: p.username,
          boost: p.boost_count,
          generalLevel: p.general_level,
          generalExp: p.general_exp,
          seasonLevel: p.season_level,
          seasonExp: p.season_exp,
          titleId: parsedTitle.baseId,
          titleCount: isCurrentUser
            ? Math.max(parsedTitle.encodedCount, userEquippedTitleCount)
            : parsedTitle.encodedCount,
          frameId: parsedFrame.baseId,
          frameCount: isCurrentUser
            ? Math.max(parsedFrame.encodedCount, userEquippedFrameCount)
            : parsedFrame.encodedCount,
          nameColorId: parsedColor.baseId,
          nameColorCount: isCurrentUser
            ? Math.max(parsedColor.encodedCount, userEquippedNameColorCount)
            : parsedColor.encodedCount,
          role: p.role ?? "user",
          isPromoter: Boolean(p.is_promoter),
          isFirstTrial: Boolean(p.is_first_trial),
          top3Finishes: typeof p.top3_finishes === "number" ? p.top3_finishes : 0,
        };
      });
    }

    const userRow: BoardRow = {
      id: "current-user",
      isUser: true,
      username: state.profile.username,
      boost: state.general.boost,
      generalLevel: state.general.level,
      generalExp: state.general.exp,
      seasonLevel: state.season.level,
      seasonExp: state.season.exp,
      titleId: state.equipped.titleId,
      titleCount: userEquippedTitleCount,
      frameId: state.equipped.frameId,
      frameCount: userEquippedFrameCount,
      nameColorId: state.equipped.nameColorId,
      nameColorCount: userEquippedNameColorCount,
      role: accountBadges.role,
      isPromoter: accountBadges.isPromoter,
      isFirstTrial: accountBadges.isFirstTrial,
      top3Finishes: accountBadges.top3Finishes,
      pomodoroStreak: userPomodoroStreak,
    };

    const rivalRows: BoardRow[] = SAMPLE_RIVALS.map((r) => ({
      id: r.id,
      isUser: false,
      username: r.username,
      boost: r.boost,
      generalLevel: r.generalLevel,
      generalExp: r.generalExp,
      seasonLevel: r.seasonLevel,
      seasonExp: r.seasonExp,
      titleId: r.titleId,
      titleCount: 1,
      frameId: r.frameId,
      frameCount: 1,
      nameColorId: r.nameColorId,
      nameColorCount: 1,
      role: "user" as const,
      isPromoter: false,
      isFirstTrial: false,
      top3Finishes: 0,
      pomodoroStreak: r.pomodoroStreak,
    }));

    const combined = [...rivalRows, userRow];
    combined.sort((a, b) => {
      if (tab === "season") {
        if (b.seasonLevel !== a.seasonLevel) return b.seasonLevel - a.seasonLevel;
        if (b.seasonExp !== a.seasonExp) return b.seasonExp - a.seasonExp;
        return b.generalLevel - a.generalLevel;
      }
      if (b.boost !== a.boost) return b.boost - a.boost;
      if (b.generalLevel !== a.generalLevel) return b.generalLevel - a.generalLevel;
      return b.generalExp - a.generalExp;
    });
    return combined;
  }, [
    isShowingLive,
    liveRows,
    user,
    state.profile.username,
    state.general.boost,
    state.general.level,
    state.general.exp,
    state.season.level,
    state.season.exp,
    state.equipped.titleId,
    state.equipped.frameId,
    state.equipped.nameColorId,
    accountBadges.role,
    accountBadges.isPromoter,
    accountBadges.isFirstTrial,
    accountBadges.top3Finishes,
    userPomodoroStreak,
    userEquippedTitleCount,
    userEquippedFrameCount,
    userEquippedNameColorCount,
    tab,
  ]);

  const userRank = rows.findIndex((r) => r.isUser) + 1;

  return (
    <div className="space-y-5 animate-float-in">
      {/* Demo Mode / Live Status Banner */}
      {!isShowingLive && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-400/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-100">
          <div className="flex items-center gap-2.5">
            <CloudOff className="h-4 w-4 shrink-0 text-amber-300" />
            <span>
              {liveError ? (
                <>
                  <strong>{t.leaderboard.demoOfflinePrefix}</strong> —{" "}
                  {t.leaderboard.demoOfflineBody}
                </>
              ) : (
                <>
                  <strong>{t.leaderboard.demoModePrefix}</strong> —{" "}
                  {t.leaderboard.demoModeBody}
                </>
              )}
            </span>
          </div>
          {!canUseLive && (
            <button
              type="button"
              onClick={() => openAuthModal("signin")}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-bold text-slate-950 transition hover:bg-amber-300"
            >
              <LogIn className="h-3.5 w-3.5 rtl:rotate-180" />
              {t.leaderboard.signIn}
            </button>
          )}
        </div>
      )}

      {/* Header Banner */}
      <section className="rpg-panel rounded-2xl p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-400/35 bg-sky-500/10 px-3 py-1 font-mono text-[11px] font-semibold uppercase tracking-wider text-sky-300">
                <Trophy className="h-3.5 w-3.5" />
                {t.leaderboard.arenaBadge}
              </span>
              {isShowingLive ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-300">
                  <Cloud className="h-3 w-3" />
                  {t.leaderboard.liveSupabase(currentSeasonId)}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] text-slate-400">
                  {t.leaderboard.sampleRivals}
                </span>
              )}
            </div>
            <h1 className="mt-2.5 text-2xl font-extrabold tracking-tight text-slate-100 sm:text-3xl">
              {t.leaderboard.title}
            </h1>
            <p className="mt-1 text-xs text-slate-400 sm:text-sm">
              {isShowingLive
                ? t.leaderboard.liveSubtitle
                : t.leaderboard.demoSubtitle}
            </p>
          </div>

          <div className="flex items-center gap-3">
            {canUseLive && (
              <button
                type="button"
                onClick={() => void loadLive()}
                disabled={liveLoading}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs font-semibold text-slate-300 transition hover:border-sky-400/50 hover:text-sky-200 disabled:opacity-50"
              >
                {liveLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                {t.common.refresh}
              </button>
            )}

            <div className="rounded-xl border border-amber-400/35 bg-slate-950/70 px-4 py-3 text-center">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                {t.leaderboard.yourRank}
              </p>
              <p dir="ltr" className="mt-0.5 font-mono text-2xl font-extrabold text-amber-300">
                {userRank > 0 ? `#${userRank}` : "—"}
              </p>
              <p className="text-[10px] text-slate-500">
                {t.leaderboard.ofPlayers(rows.length)}
              </p>
            </div>
          </div>
        </div>

        {/* Two Tabs */}
        <div className="mt-5 inline-flex rounded-xl border border-slate-700/80 bg-slate-950/70 p-1">
          <button
            type="button"
            onClick={() => setTab("season")}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition sm:text-sm ${
              tab === "season"
                ? "bg-purple-500/20 text-purple-200 ring-1 ring-purple-400/50"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <Zap className="h-4 w-4" />
            {t.leaderboard.weeklySeason}
          </button>
          <button
            type="button"
            onClick={() => setTab("all-time")}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition sm:text-sm ${
              tab === "all-time"
                ? "bg-sky-500/20 text-sky-200 ring-1 ring-sky-400/50"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <Shield className="h-4 w-4" />
            {t.leaderboard.allTimeGeneral}
          </button>
        </div>
      </section>

      {/* Standings List */}
      <section className="rpg-panel overflow-hidden rounded-2xl">
        <div className="hidden grid-cols-12 border-b border-slate-800/90 bg-slate-950/60 px-5 py-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500 sm:grid">
          <span className="col-span-1">{t.leaderboard.colRank}</span>
          <span className="col-span-6">{t.leaderboard.colPlayer}</span>
          <span className="col-span-2 text-center">
            {isShowingLive ? t.leaderboard.colBoost : t.leaderboard.colStreak}
          </span>
          <span className="col-span-3 text-end">
            {tab === "season"
              ? t.leaderboard.colSeasonLevel
              : t.leaderboard.colGeneralLevel}
          </span>
        </div>

        {liveLoading && rows.length === 0 ? (
          <div className="flex items-center justify-center gap-2 py-14 text-sm text-slate-400">
            <Loader2 className="h-5 w-5 animate-spin text-sky-400" />
            {t.leaderboard.loadingLive}
          </div>
        ) : rows.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-400">
            {t.leaderboard.emptySeason}
          </div>
        ) : (
          <div className="divide-y divide-slate-800/70">
            {rows.map((row, idx) => {
              const rank = idx + 1;
              const titleItem = resolveCatalogItem(row.titleId, row.top3Finishes);
              const frameItem = resolveCatalogItem(row.frameId, row.top3Finishes);
              const colorItem = resolveCatalogItem(row.nameColorId, row.top3Finishes);

              const rankBadge =
                rank === 1 ? (
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-amber-400/70 bg-amber-500/20 text-amber-300 shadow-[0_0_16px_-4px_rgba(251,191,36,0.6)]">
                    <Crown className="h-4 w-4" />
                  </span>
                ) : rank === 2 ? (
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-300/50 bg-slate-300/15 text-slate-200">
                    <Medal className="h-4 w-4" />
                  </span>
                ) : rank === 3 ? (
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-orange-500/55 bg-orange-500/15 text-orange-300">
                    <Medal className="h-4 w-4" />
                  </span>
                ) : (
                  <span className="flex h-8 w-8 items-center justify-center font-mono text-sm font-bold text-slate-500">
                    #{rank}
                  </span>
                );

              return (
                <div
                  key={row.id}
                  className={`grid grid-cols-12 items-center gap-2 px-4 py-3.5 transition sm:px-5 ${
                    row.isUser
                      ? "bg-sky-500/10 ring-1 ring-inset ring-sky-400/40"
                      : "hover:bg-slate-800/35"
                  }`}
                >
                  {/* Rank */}
                  <div className="col-span-2 flex items-center sm:col-span-1">
                    {rankBadge}
                  </div>

                  {/* Player Identity */}
                  <div className="col-span-7 flex min-w-0 items-center gap-3 sm:col-span-6">
                    <AvatarFrame
                      item={frameItem}
                      count={row.frameCount}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          dir="ltr"
                          className={`truncate text-sm font-extrabold sm:text-[15px] ${getNameColorClass(
                            colorItem,
                            row.nameColorCount
                          )}`}
                        >
                          {row.username}
                        </span>
                        {row.isUser && (
                          <span className="rounded bg-sky-400 px-1.5 py-0.5 font-mono text-[9px] font-extrabold uppercase text-slate-950">
                            {t.common.you}
                          </span>
                        )}
                        {row.role === "owner" && (
                          <span className="inline-flex items-center gap-0.5 rounded-full border border-rose-400/70 bg-rose-500/20 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-amber-200">
                            <Crown className="h-2.5 w-2.5 text-amber-300" />
                            {t.common.owner}
                          </span>
                        )}
                        {row.role === "admin" && (
                          <span className="inline-flex items-center gap-0.5 rounded-full border border-cyan-400/60 bg-cyan-500/15 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-cyan-200">
                            <ShieldCheck className="h-2.5 w-2.5" />
                            {t.common.admin}
                          </span>
                        )}
                        {row.isPromoter && (
                          <span className="inline-flex items-center gap-0.5 rounded-full border border-fuchsia-400/60 bg-fuchsia-500/15 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-fuchsia-200">
                            <Megaphone className="h-2.5 w-2.5" />
                            {t.common.promoter}
                          </span>
                        )}
                        {row.top3Finishes > 0 && (
                          <span dir="ltr" className="inline-flex items-center gap-0.5 rounded-full border border-amber-400/60 bg-amber-500/15 px-1.5 py-0.5 font-mono text-[9px] font-bold text-amber-200">
                            <Trophy className="h-2.5 w-2.5" />
                            ×{formatTop3CountLabel(row.top3Finishes)}
                          </span>
                        )}
                        {row.isFirstTrial && (
                          <span className="platinum-pearl-badge inline-flex items-center rounded-full px-1.5 py-0.5 font-mono text-[9px] font-semibold">
                            {t.common.firstTrial}
                          </span>
                        )}
                        {row.boost > 0 && (
                          <span className="inline-flex items-center gap-0.5 rounded-full border border-amber-400/50 bg-amber-500/15 px-1.5 py-0.5 font-mono text-[9px] font-bold text-amber-300">
                            {t.common.boost} {toRoman(row.boost)}
                          </span>
                        )}
                      </div>
                      {titleItem && (
                        <div className="mt-1">
                          <TitleBadge
                            item={titleItem}
                            count={row.titleCount}
                            size="sm"
                          />
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Middle Stat */}
                  <div className="hidden items-center justify-center gap-1 font-mono text-xs sm:col-span-2 sm:flex">
                    {isShowingLive ? (
                      <span className="text-amber-300">
                        {row.boost > 0
                          ? `${t.common.boost} ${toRoman(row.boost)}`
                          : t.leaderboard.base}
                      </span>
                    ) : (
                      <span dir="ltr" className="inline-flex items-center gap-1 text-orange-300">
                        <Flame className="h-3.5 w-3.5" />
                        {row.pomodoroStreak ?? 0}d
                      </span>
                    )}
                  </div>

                  {/* Score / Level */}
                  <div className="col-span-3 text-end" dir="ltr">
                    {tab === "season" ? (
                      <>
                        <p className="font-mono text-sm font-extrabold text-purple-300 sm:text-base">
                          Lv. {row.seasonLevel}
                        </p>
                        <p className="font-mono text-[10px] text-slate-400">
                          {row.seasonExp} / 10 EXP
                        </p>
                      </>
                    ) : (
                      <>
                        <p className="font-mono text-sm font-extrabold text-sky-300 sm:text-base">
                          Lv. {row.generalLevel}
                        </p>
                        <p className="font-mono text-[10px] text-slate-400">
                          {row.generalExp} / 10 EXP
                        </p>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
