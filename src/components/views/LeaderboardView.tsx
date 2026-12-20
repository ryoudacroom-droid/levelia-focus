"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Calendar,
  ChevronDown,
  ChevronUp,
  Clock,
  Cloud,
  CloudOff,
  Crown,
  Flame,
  Gift,
  History,
  Loader2,
  LogIn,
  Medal,
  Megaphone,
  RefreshCw,
  Shield,
  ShieldCheck,
  Sparkles,
  Trophy,
  Zap,
} from "lucide-react";
import { AvatarFrame } from "@/components/AvatarFrame";
import { LiveCountdown } from "@/components/LiveCountdown";
import { getNameColorClass } from "@/components/NameColorText";
import { TitleBadge } from "@/components/TitleBadge";
import {
  formatTop3CountLabel,
  parseEncodedCosmeticId,
  resolveCatalogItem,
} from "@/lib/items-catalog";
import { toRoman } from "@/lib/rarity";
import {
  assignStandardCompetitionRanks,
  DAY_MS,
  getCurrentMonth,
  getCurrentSeason,
  getItemCopyCount,
  getNextBracketHint,
  getUtcYearPeriodId,
  MONTHLY_GENERAL_REWARD_BRACKETS,
  resolveMonthlyGeneralReward,
  resolveWeeklySeasonReward,
  WEEKLY_SEASON_REWARD_BRACKETS,
} from "@/lib/rpg-engine";
import { SAMPLE_RIVALS } from "@/lib/sample-rivals";
import {
  fetchLiveLeaderboard,
  rpcSettleMonthlyLeaderboard,
  rpcSettleWeeklyLeaderboard,
  type RankedCloudProfileRow,
} from "@/lib/storage";
import { useAuth } from "@/store/useAuthStore";
import { useGameStore } from "@/store/useGameStore";
import { useInbox } from "@/store/useInboxStore";
import { useLanguage } from "@/store/useLanguageStore";
import type {
  LeaderboardType,
  LiveLeaderboardResponse,
  NavView,
  UserRole,
} from "@/types/game";

interface BoardRow {
  id: string;
  isUser: boolean;
  rank: number;
  score: number;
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

export function LeaderboardView({
  onNavigate,
}: {
  onNavigate?: (view: NavView) => void;
} = {}) {
  const { state, effectiveNow } = useGameStore();
  const { refreshInbox } = useInbox();
  const { isAr, t } = useLanguage();
  const {
    user,
    mode,
    isSupabaseConfigured,
    lastSyncedAt,
    accountBadges,
    openAuthModal,
  } = useAuth();

  const [tab, setTab] = useState<LeaderboardType>("weekly_season");
  const [liveData, setLiveData] = useState<LiveLeaderboardResponse<RankedCloudProfileRow> | null>(null);
  const [liveLoading, setLiveLoading] = useState(false);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [showRewardsTable, setShowRewardsTable] = useState(true);
  const settledCheckRef = useRef(false);

  const canUseLive =
    mode === "authenticated" && Boolean(user) && isSupabaseConfigured;

  const clockNow = effectiveNow || state.season.startTimestamp;
  const currentSeason = useMemo(() => getCurrentSeason(clockNow), [clockNow]);
  const currentMonth = useMemo(() => getCurrentMonth(clockNow), [clockNow]);
  const currentPeriodId = useMemo(() => {
    if (tab === "weekly_season") return currentSeason.seasonId;
    if (tab === "monthly_general") return currentMonth.periodKey;
    return getUtcYearPeriodId(clockNow);
  }, [tab, clockNow, currentSeason, currentMonth]);

  // Best-effort automatic settlement of completed past week/month periods
  useEffect(() => {
    if (!canUseLive || settledCheckRef.current) return;
    settledCheckRef.current = true;
    const runAutoSettle = async () => {
      const [wRes, mRes] = await Promise.all([
        rpcSettleWeeklyLeaderboard(),
        rpcSettleMonthlyLeaderboard(),
      ]);
      const anyNew =
        (wRes.ok && !wRes.alreadySettled && (wRes.rewardedCount ?? 0) > 0) ||
        (mRes.ok && !mRes.alreadySettled && (mRes.rewardedCount ?? 0) > 0);
      if (anyNew) {
        await refreshInbox();
      }
    };
    void runAutoSettle();
  }, [canUseLive, refreshInbox]);

  const loadLive = useCallback(async () => {
    if (!canUseLive) return;
    setLiveLoading(true);
    setLiveError(null);
    const res = await fetchLiveLeaderboard(tab);
    if (res.error || !res.response) {
      setLiveError(res.error ?? "Failed to load leaderboard.");
      setLiveData(null);
    } else {
      setLiveData(res.response);
    }
    setLiveLoading(false);
  }, [canUseLive, tab]);

  useEffect(() => {
    if (!canUseLive) return;
    queueMicrotask(() => {
      void loadLive();
    });
  }, [canUseLive, loadLive, lastSyncedAt]);

  const userPomodoroStreak = state.streaks.pomodoro.current;
  const userEquippedTitleCount = state.equipped.titleId
    ? getItemCopyCount(state, state.equipped.titleId)
    : 1;
  const userEquippedFrameCount = state.equipped.frameId
    ? getItemCopyCount(state, state.equipped.frameId)
    : 1;
  const userEquippedNameColorCount = state.equipped.nameColorId
    ? getItemCopyCount(state, state.equipped.nameColorId)
    : 1;

  const isShowingLive = canUseLive && liveData !== null && !liveError;

  const userLocalScore = useMemo(() => {
    if (tab === "weekly_season") {
      return state.seasonPeriodId === currentSeason.seasonId
        ? Math.max(state.seasonLeaderboardExp ?? 0, state.season.totalExp)
        : state.season.totalExp;
    }
    if (tab === "monthly_general") {
      return state.monthlyPeriodId === currentMonth.periodKey
        ? state.monthlyGeneralExp ?? 0
        : 0;
    }
    const yearId = getUtcYearPeriodId(clockNow);
    return state.yearlyPeriodId === yearId ? state.yearlyGeneralExp ?? 0 : 0;
  }, [
    tab,
    clockNow,
    currentSeason,
    currentMonth,
    state.seasonPeriodId,
    state.seasonLeaderboardExp,
    state.season.totalExp,
    state.monthlyPeriodId,
    state.monthlyGeneralExp,
    state.yearlyPeriodId,
    state.yearlyGeneralExp,
  ]);

  const rows = useMemo<BoardRow[]>(() => {
    if (isShowingLive && liveData) {
      return liveData.entries.map((p) => {
        const isCurrentUser = Boolean(user && p.id === user.id);
        const parsedTitle = parseEncodedCosmeticId(p.equipped_title);
        const parsedFrame = parseEncodedCosmeticId(p.equipped_frame);
        const parsedColor = parseEncodedCosmeticId(p.equipped_name_color);
        return {
          id: p.id,
          isUser: isCurrentUser,
          rank: p.rank,
          score: p.score,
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

    const baseUser = {
      id: "current-user",
      isUser: true,
      username: state.profile.username,
      boost: state.general.boost,
      generalLevel: state.general.level,
      generalExp: state.general.exp,
      seasonLevel: state.season.level,
      seasonExp: state.season.exp,
      score: userLocalScore,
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

    const rivalItems = SAMPLE_RIVALS.map((r) => ({
      id: r.id,
      isUser: false,
      username: r.username,
      boost: r.boost,
      generalLevel: r.generalLevel,
      generalExp: r.generalExp,
      seasonLevel: r.seasonLevel,
      seasonExp: r.seasonExp,
      score:
        tab === "weekly_season"
          ? r.seasonTotalExp
          : tab === "monthly_general"
          ? r.monthlyGeneralExp ?? 0
          : r.yearlyGeneralExp ?? r.allTimeExp,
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

    return assignStandardCompetitionRanks([...rivalItems, baseUser], (x) => x.score);
  }, [
    isShowingLive,
    liveData,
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
    userLocalScore,
    tab,
  ]);

  const userStanding = useMemo(() => {
    if (isShowingLive && liveData?.caller) {
      return {
        rank: liveData.caller.rank,
        score: liveData.caller.score,
        total: liveData.total_players,
      };
    }
    const found = rows.find((r) => r.isUser);
    return {
      rank: found?.rank ?? 0,
      score: found?.score ?? 0,
      total: rows.length,
    };
  }, [isShowingLive, liveData, rows]);

  const activeBrackets =
    tab === "weekly_season"
      ? WEEKLY_SEASON_REWARD_BRACKETS
      : tab === "monthly_general"
      ? MONTHLY_GENERAL_REWARD_BRACKETS
      : [];

  const qualifiedBracket = useMemo(() => {
    if (userStanding.rank < 1) return null;
    if (tab === "weekly_season") {
      return resolveWeeklySeasonReward(userStanding.rank, userStanding.score);
    }
    if (tab === "monthly_general") {
      return resolveMonthlyGeneralReward(userStanding.rank, userStanding.score);
    }
    return null;
  }, [tab, userStanding.rank, userStanding.score]);

  const nextHint = useMemo(() => {
    if (tab === "yearly_general" || userStanding.rank < 1) return null;
    return getNextBracketHint(tab, userStanding.rank, userStanding.score);
  }, [tab, userStanding.rank, userStanding.score]);

  const resetCountdown =
    tab === "weekly_season"
      ? currentSeason
      : tab === "monthly_general"
      ? currentMonth
      : null;

  const dailyCapValue =
    tab === "weekly_season" ? 200 : tab === "monthly_general" ? 100 : null;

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
                  {t.leaderboard.liveSupabase(liveData?.period_id ?? currentPeriodId)}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] text-slate-400">
                  {t.leaderboard.sampleRivals}
                </span>
              )}
              {dailyCapValue !== null && (
                <span className="inline-flex items-center gap-1 rounded-full border border-purple-400/40 bg-purple-500/15 px-2.5 py-1 font-mono text-[10px] font-bold text-purple-200">
                  <Zap className="h-3 w-3" />
                  {t.leaderboard.dailyCapBadge(dailyCapValue)}
                </span>
              )}
            </div>
            <h1 className="mt-2.5 text-2xl font-extrabold tracking-tight text-slate-100 sm:text-3xl">
              {t.leaderboard.title}
            </h1>
            <p className="mt-1 text-xs text-slate-400 sm:text-sm">
              {t.leaderboard.rankTieHint}
            </p>
            {resetCountdown && (
              <p className="mt-1.5 inline-flex items-center gap-1.5 font-mono text-xs text-sky-300">
                <Clock className="h-3.5 w-3.5" />
                <span>
                  {t.leaderboard.periodResetIn}{" "}
                  <LiveCountdown
                    kind={tab === "weekly_season" ? "season" : "month"}
                    offsetMs={state.dev.simulatedDayOffset * DAY_MS}
                    fallbackTimestamp={clockNow}
                    className="font-bold"
                  />
                </span>
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate("streak-history")}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#262A33] bg-[#1D2028] px-3 py-2 text-xs font-semibold text-[#F4F5F7] transition-colors hover:border-[#E5A93C]/60 hover:text-[#E5A93C]"
              >
                <History className="h-3.5 w-3.5" />
                {t.nav.streakHistoryShort}
              </button>
            )}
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
              <p
                dir="ltr"
                className="mt-0.5 font-mono text-2xl font-extrabold text-amber-300"
              >
                {userStanding.rank > 0 ? `#${userStanding.rank}` : "—"}
              </p>
              <p className="text-[10px] text-slate-500">
                {t.leaderboard.ofPlayers(userStanding.total)}
              </p>
            </div>
          </div>
        </div>

        {/* 3 Leaderboard Tabs */}
        <div className="mt-5 flex flex-wrap gap-1 rounded-xl border border-slate-700/80 bg-slate-950/70 p-1">
          <button
            type="button"
            onClick={() => setTab("weekly_season")}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold transition sm:text-sm ${
              tab === "weekly_season"
                ? "bg-purple-500/20 text-purple-200 ring-1 ring-purple-400/50"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <Zap className="h-4 w-4" />
            {t.leaderboard.weeklySeason}
          </button>
          <button
            type="button"
            onClick={() => setTab("monthly_general")}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold transition sm:text-sm ${
              tab === "monthly_general"
                ? "bg-amber-500/20 text-amber-200 ring-1 ring-amber-400/50"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <Calendar className="h-4 w-4" />
            {t.leaderboard.monthlyGeneral}
          </button>
          <button
            type="button"
            onClick={() => setTab("yearly_general")}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold transition sm:text-sm ${
              tab === "yearly_general"
                ? "bg-sky-500/20 text-sky-200 ring-1 ring-sky-400/50"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <Shield className="h-4 w-4" />
            {t.leaderboard.yearlyGeneral}
          </button>
        </div>
      </section>

      {/* Reward Status & Full Bracket Table (Weekly Season & Monthly General) */}
      {tab !== "yearly_general" && (
        <section className="rpg-panel overflow-hidden rounded-2xl border border-amber-400/30">
          <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-amber-200">
                  <Gift className="h-4 w-4 text-amber-300" />
                  {tab === "weekly_season"
                    ? t.leaderboard.rewardStatusWeeklyTitle
                    : t.leaderboard.rewardStatusMonthlyTitle}
                </span>
                <span
                  dir="ltr"
                  className="rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-200"
                >
                  #{userStanding.rank || "—"} • {userStanding.score} EXP
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="text-slate-400">
                  {t.leaderboard.yourCurrentReward}:
                </span>
                {qualifiedBracket ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/55 bg-emerald-500/15 px-2.5 py-0.5 text-xs font-extrabold text-emerald-200">
                    <Sparkles className="h-3 w-3" />
                    {isAr ? qualifiedBracket.labelAr : qualifiedBracket.labelEn}
                  </span>
                ) : (
                  <span className="text-xs font-semibold text-slate-400">
                    {t.leaderboard.notQualifiedYet}
                  </span>
                )}
              </div>

              <p className="text-[11px] text-sky-300/90">
                {nextHint
                  ? t.leaderboard.nextBracketHint(
                      nextHint.target.rankRangeLabel,
                      nextHint.expNeeded,
                      nextHint.rankNeeded
                    )
                  : t.leaderboard.highestBracketReached}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowRewardsTable((v) => !v)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/90 px-3.5 py-2 text-xs font-bold text-slate-200 transition hover:border-amber-400/50 hover:text-amber-200"
            >
              {showRewardsTable ? (
                <ChevronUp className="h-4 w-4" />
              ) : (
                <ChevronDown className="h-4 w-4" />
              )}
              {showRewardsTable
                ? t.leaderboard.hideRewardsTable
                : t.leaderboard.showRewardsTable}
            </button>
          </div>

          {showRewardsTable && (
            <div className="border-t border-slate-800/80 bg-slate-950/60 px-5 py-4">
              <p className="mb-3 text-[11px] leading-relaxed text-slate-400">
                {tab === "weekly_season"
                  ? t.leaderboard.tableFallbackNoteWeekly
                  : t.leaderboard.tableFallbackNoteMonthly}
              </p>
              <div className="overflow-x-auto rounded-xl border border-slate-800/80">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 bg-slate-900/80 text-slate-400">
                      <th className="px-3.5 py-2 text-start font-semibold">
                        {t.leaderboard.tableColBracket}
                      </th>
                      <th className="px-3.5 py-2 text-center font-semibold">
                        {t.leaderboard.tableColMinExp}
                      </th>
                      <th className="px-3.5 py-2 text-end font-semibold">
                        {t.leaderboard.tableColReward}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {activeBrackets.map((b) => {
                      const isCurrent = qualifiedBracket?.id === b.id;
                      const isWeeklyTop3 = tab === "weekly_season" && b.top3BadgeOnly;
                      const isMonthlyRank3 = tab === "monthly_general" && b.id === "m_r3";
                      return (
                        <tr
                          key={b.id}
                          className={
                            isCurrent
                              ? "bg-emerald-500/12 text-emerald-100"
                              : "text-slate-300"
                          }
                        >
                          <td className="px-3.5 py-2 font-mono font-bold">
                            <span dir="ltr" className="inline-flex items-center gap-2">
                              {b.rankRangeLabel}
                              {isCurrent && (
                                <span className="rounded bg-emerald-400 px-1.5 py-px font-sans text-[9px] font-extrabold text-slate-950">
                                  {t.leaderboard.qualifiedBadge}
                                </span>
                              )}
                            </span>
                          </td>
                          <td dir="ltr" className="px-3.5 py-2 text-center font-mono text-amber-200">
                            ≥ {b.minExp} EXP
                          </td>
                          <td className="px-3.5 py-2 text-end font-semibold">
                            <span>{isAr ? b.labelAr : b.labelEn}</span>
                            {isWeeklyTop3 && (
                              <span className="ms-1.5 text-[10px] text-amber-300/80">
                                ({t.leaderboard.weeklyTop3NoCratesNote})
                              </span>
                            )}
                            {isMonthlyRank3 && (
                              <span className="ms-1.5 text-[10px] text-amber-300/85">
                                ({t.leaderboard.rank3ExclusiveNote})
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Standings List */}
      <section className="rpg-panel overflow-hidden rounded-2xl">
        <div className="hidden grid-cols-12 border-b border-slate-800/90 bg-slate-950/60 px-5 py-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500 sm:grid">
          <span className="col-span-1">{t.leaderboard.colRank}</span>
          <span className="col-span-6">{t.leaderboard.colPlayer}</span>
          <span className="col-span-2 text-center">
            {isShowingLive ? t.leaderboard.colBoost : t.leaderboard.colStreak}
          </span>
          <span className="col-span-3 text-end">
            {t.leaderboard.colPeriodExp}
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
            {rows.map((row) => {
              const rank = row.rank;
              const titleItem = resolveCatalogItem(row.titleId, row.top3Finishes);
              const frameItem = resolveCatalogItem(row.frameId, row.top3Finishes);
              const colorItem = resolveCatalogItem(row.nameColorId, row.top3Finishes);

              const rankBadge =
                rank === 1 ? (
                  <span
                    title="#1"
                    className="flex h-8 min-w-8 items-center justify-center gap-0.5 rounded-lg border border-amber-400/70 bg-amber-500/20 px-1.5 font-mono text-xs font-extrabold text-amber-300 shadow-[0_0_16px_-4px_rgba(251,191,36,0.6)]"
                  >
                    <Crown className="h-3.5 w-3.5" />1
                  </span>
                ) : rank === 2 ? (
                  <span
                    title="#2"
                    className="flex h-8 min-w-8 items-center justify-center gap-0.5 rounded-lg border border-slate-300/50 bg-slate-300/15 px-1.5 font-mono text-xs font-extrabold text-slate-200"
                  >
                    <Medal className="h-3.5 w-3.5" />2
                  </span>
                ) : rank === 3 ? (
                  <span
                    title="#3"
                    className="flex h-8 min-w-8 items-center justify-center gap-0.5 rounded-lg border border-orange-500/55 bg-orange-500/15 px-1.5 font-mono text-xs font-extrabold text-orange-300"
                  >
                    <Medal className="h-3.5 w-3.5" />3
                  </span>
                ) : (
                  <span
                    dir="ltr"
                    className="flex h-8 min-w-8 items-center justify-center font-mono text-sm font-bold text-slate-500"
                  >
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
                  {/* Rank (Standard Competition RANK()) */}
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
                          <span
                            dir="ltr"
                            className="inline-flex items-center gap-0.5 rounded-full border border-amber-400/60 bg-amber-500/15 px-1.5 py-0.5 font-mono text-[9px] font-bold text-amber-200"
                          >
                            <Trophy className="h-2.5 w-2.5" />×
                            {formatTop3CountLabel(row.top3Finishes)}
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
                      <span
                        dir="ltr"
                        className="inline-flex items-center gap-1 text-orange-300"
                      >
                        <Flame className="h-3.5 w-3.5" />
                        {row.pomodoroStreak ?? 0}d
                      </span>
                    )}
                  </div>

                  {/* Score */}
                  <div className="col-span-3 text-end" dir="ltr">
                    <p
                      className={`font-mono text-sm font-extrabold sm:text-base ${
                        tab === "weekly_season"
                          ? "text-purple-300"
                          : tab === "monthly_general"
                          ? "text-amber-300"
                          : "text-sky-300"
                      }`}
                    >
                      {row.score.toLocaleString()} EXP
                    </p>
                    <p className="font-mono text-[10px] text-slate-400">
                      {tab === "weekly_season"
                        ? `Lv. ${row.seasonLevel}`
                        : `Gen Lv. ${row.generalLevel}`}
                    </p>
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
