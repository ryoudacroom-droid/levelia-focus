"use client";

import { avatarPoster } from "@/lib/avatars";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Calendar,
  ChevronRight,
  Clock,
  CloudOff,
  Crown,
  Flame,
  Gift,
  History,
  Info,
  Loader2,
  LogIn,
  Medal,
  Megaphone,
  RefreshCw,
  Shield,
  ShieldCheck,
  Sparkles,
  Trophy,
  X,
  Zap,
} from "lucide-react";
import { AVATAR_CATALOG, getAvatarById, normalizeAvatarId } from "@/lib/avatars";
import { AvatarFrame } from "@/components/AvatarFrame";
import { LiveCountdown } from "@/components/LiveCountdown";
import { getNameColorClass } from "@/components/NameColorText";
import { TitleBadge } from "@/components/TitleBadge";
import { HistoryFlexCard } from "@/components/views/HistoryFlexCard";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import {
  formatTop3CountLabel,
  parseEncodedCosmeticId,
  resolveCatalogItem,
} from "@/lib/items-catalog";
import { toRoman } from "@/lib/rarity";
import {
  assignStandardCompetitionRanks,
  DAILY_GENERAL_EXP_CAP,
  DAILY_SEASON_LEADERBOARD_CAP,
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
  appearanceId?: string | null;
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

// Only the built-in guest rivals have sample outfits. Live rows use public data only.
const sampleOutfits: Record<string, string> = {
  "rival-1": "female_guardian", "rival-2": "azure_sentinel", "rival-3": "hooded_mage",
  "rival-4": "cyber_runner", "rival-5": "female_sage", "rival-6": "arcane_mage",
  "rival-7": "female_scholar", "rival-8": "royal_butler", "rival-9": "formal_girl",
  "rival-10": "kaito",
};

function publicAppearance(row: RankedCloudProfileRow) {
  if (typeof row.avatar_id === "string") return getAvatarById(row.avatar_id).id;
  const legacy = getAvatarById(row.equipped_avatar);
  return legacy.tier === "starter" ? legacy.id : getAvatarById(null).id;
}

function RankedCharacter({ row, podium = false }: { row: BoardRow; podium?: boolean }) {
  const { isAr } = useLanguage();
  const [failedId, setFailedId] = useState<string | null>(null);
  const id = normalizeAvatarId(row.appearanceId);
  const avatar = AVATAR_CATALOG.find(item => item.id === id && item.id !== failedId);
  const frame = resolveCatalogItem(row.frameId, row.top3Finishes);
  return (
    <AvatarFrame item={frame} count={row.frameCount} size={podium ? "lg" : "sm"}
      className={podium ? "rank-portrait rank-hero" : "rank-portrait"}>
      {avatar ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={avatarPoster(avatar.id)} alt={isAr ? avatar.nameAr : avatar.nameEn}
          loading={podium ? "eager" : "lazy"} onError={() => setFailedId(avatar.id)} />
      ) : (
        <Shield className="text-slate-300" aria-label={isAr ? "المظهر غير متاح" : "Appearance unavailable"} />
      )}
    </AvatarFrame>
  );
}

export function LeaderboardView({
  onNavigate: _onNavigate,
}: {
  onNavigate?: (view: NavView) => void;
} = {}) {
  void _onNavigate;
  const { state, displayAvatar, effectiveNow } = useGameStore();
  const { refreshInbox } = useInbox();
  const { isAr, dir, t } = useLanguage();
  const isOnline = useOnlineStatus();
  const lb = t.leaderboard;
  const {
    user,
    mode,
    isSupabaseConfigured,
    lastSyncedAt,
    accountBadges,
    openAuthModal,
  } = useAuth();

  const [tab, setTab] = useState<LeaderboardType>("weekly_season");
  const [result, setResult] = useState<{
    viewer: string;
    data: LiveLeaderboardResponse<RankedCloudProfileRow>;
  } | null>(null);
  const viewer = user?.id;
  const liveData = result?.viewer === viewer && result?.data.board_type === tab
    ? result.data : null;
  const requests = useRef({ latest: 0 });
  const [liveLoading, setLiveLoading] = useState(false);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [showRewardsModal, setShowRewardsModal] = useState(false);
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [isUserEntryOffscreen, setIsUserEntryOffscreen] = useState(false);
  const settledCheckRef = useRef(false);
  const userEntryRef = useRef<HTMLDivElement | null>(null);

  const canUseLive =
    isOnline &&
    mode === "authenticated" &&
    Boolean(user) &&
    isSupabaseConfigured;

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
    if (!canUseLive || !viewer) return;
    const request = ++requests.current.latest;
    setLiveLoading(true);
    setLiveError(null);
    const res = await fetchLiveLeaderboard(tab);
    if (request !== requests.current.latest) return;
    if (res.error || !res.response) {
      setLiveError(res.error ?? "Failed to load leaderboard.");
      setResult(null);
    } else {
      setResult({ viewer, data: res.response });
    }
    setLiveLoading(false);
  }, [canUseLive, tab, viewer]);

  useEffect(() => {
    const pending = requests.current;
    let active = true;
    queueMicrotask(() => {
      if (active) void loadLive();
    });
    return () => {
      active = false;
      pending.latest++;
    };
  }, [loadLive, lastSyncedAt]);

  // Modal Escape key & scroll lock
  useEffect(() => {
    if (!showRewardsModal && !showGuideModal && !showHistoryModal) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (showHistoryModal) setShowHistoryModal(false);
        else if (showRewardsModal) setShowRewardsModal(false);
        else if (showGuideModal) setShowGuideModal(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [showRewardsModal, showGuideModal, showHistoryModal]);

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
          appearanceId: publicAppearance(p),
          rank: p.rank,
          score: p.score,
          username: p.display_name?.trim() || p.username,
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
          top3Finishes:
            typeof p.top3_finishes === "number" ? p.top3_finishes : 0,
        };
      });
    }

    const baseUser = {
      id: "current-user",
      appearanceId: getAvatarById(displayAvatar.selectedId).id,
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
      appearanceId: sampleOutfits[r.id],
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

    return assignStandardCompetitionRanks(
      [...rivalItems, baseUser],
      (x) => x.score
    );
  }, [
    isShowingLive,
    liveData,
    user,
    state.profile.username,
    displayAvatar.selectedId,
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

  const hasUserRowInDom = useMemo(() => rows.some((r) => r.isUser), [rows]);

  // Observe whether the current user's rendered leaderboard entry is visible in viewport.
  useEffect(() => {
    if (!hasUserRowInDom) return;
    const el = userEntryRef.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          setIsUserEntryOffscreen(!entry.isIntersecting);
        }
      },
      { threshold: 0.25 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasUserRowInDom, rows, tab]);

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

  const nextProgressPct = useMemo(() => {
    if (!nextHint || nextHint.target.minExp <= 0) return null;
    return Math.min(
      100,
      Math.max(0, Math.round((userStanding.score / nextHint.target.minExp) * 100))
    );
  }, [nextHint, userStanding.score]);

  const resetCountdown =
    tab === "weekly_season"
      ? currentSeason
      : tab === "monthly_general"
      ? currentMonth
      : null;

  const dailyCapValue =
    tab === "weekly_season"
      ? DAILY_SEASON_LEADERBOARD_CAP
      : DAILY_GENERAL_EXP_CAP;

  const podiumRows = useMemo(() => rows.filter(row => row.rank <= 3), [rows]);
  const remainingRows = useMemo(() => rows.filter(row => row.rank > 3), [rows]);

  // Count occurrences of each rank to detect real ties clearly
  const rankCounts = useMemo(() => {
    const map = new Map<number, number>();
    for (const r of rows) {
      map.set(r.rank, (map.get(r.rank) ?? 0) + 1);
    }
    return map;
  }, [rows]);

  const anyModalOpen = showRewardsModal || showGuideModal || showHistoryModal;
  const showPinnedYourRank =
    isOnline && !anyModalOpen && userStanding.rank > 0 && (!hasUserRowInDom || isUserEntryOffscreen);

  const scrollToMyRank = () => {
    if (!userEntryRef.current) return;
    userEntryRef.current.scrollIntoView({
      behavior: "smooth",
      block: "center",
    });
  };

  return (
    <div
      className={`oasis-ranks mx-auto max-w-3xl space-y-4 ${
        showPinnedYourRank ? "pb-16 lg:pb-14" : ""
      }`}
    >
      {/* 1. Compact Ranks Header */}
      <header className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <h1 className="text-xl font-extrabold tracking-tight text-foreground sm:text-2xl">
              {lb.ranksHeading}
            </h1>
            {isShowingLive && (
              <span className="inline-flex shrink-0 items-center rounded-full border border-accent-positive/35 bg-accent-positive/10 px-2 py-0.5 font-mono text-xs font-bold text-accent-positive">
                {liveData?.period_id ?? currentPeriodId}
              </span>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {canUseLive && (
              <button
                type="button"
                onClick={() => void loadLive()}
                disabled={liveLoading}
                aria-label={t.common.refresh}
                title={t.common.refresh}
                className="flex h-9 w-9 items-center justify-center rounded-full border border-border-subtle bg-surface text-text-secondary transition-colors hover:border-accent-primary hover:text-accent-primary disabled:opacity-50"
              >
                {liveLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <RefreshCw className="h-4 w-4" />
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowGuideModal(true)}
              aria-label={lb.guideTitle}
              title={lb.guideTitle}
              className="flex h-9 w-9 items-center justify-center rounded-full border border-border-subtle bg-surface text-text-secondary transition-colors hover:border-accent-primary hover:text-accent-primary"
            >
              <Info className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setShowHistoryModal(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border-subtle bg-surface px-3 text-xs font-bold text-foreground transition-colors hover:border-accent-primary hover:text-accent-primary"
            >
              <History className="h-3.5 w-3.5 text-accent-primary" />
              <span>{t.nav.streakHistoryShort}</span>
            </button>
          </div>
        </div>

        {resetCountdown ? (
          <p className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs text-text-secondary">
            <Clock className="h-3.5 w-3.5 shrink-0 text-accent-primary" />
            <span>{lb.periodResetIn}</span>
            <LiveCountdown
              kind={tab === "weekly_season" ? "season" : "month"}
              offsetMs={state.dev.simulatedDayOffset * DAY_MS}
              fallbackTimestamp={clockNow}
              className="font-mono font-bold text-foreground"
            />
          </p>
        ) : (
          <p className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs text-text-secondary">
            <Calendar className="h-3.5 w-3.5 shrink-0 text-accent-primary" />
            <span>{currentPeriodId}</span>
          </p>
        )}
      </header>

      {/* Offline Empty-State Card (never show error toast or stuck spinner) */}
      {!isOnline ? (
        <section
          role="status"
          className="flex flex-col items-center justify-center rounded-2xl border border-border-subtle bg-surface px-6 py-12 text-center"
        >
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-border-subtle bg-background text-accent-primary">
            <CloudOff className="h-6 w-6" />
          </span>
          <h2 className="mt-4 text-base font-extrabold text-foreground">
            {isAr
              ? "التصنيف غير متاح بدون إنترنت"
              : "Leaderboard Unavailable Offline"}
          </h2>
          <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-text-secondary">
            {isAr
              ? "أعد الاتصال بالإنترنت لعرض الترتيب المباشر."
              : "Reconnect to the internet to view live rankings."}
          </p>
        </section>
      ) : (
        <>
      {/* Subtle Guest / Demo Inline Strip */}
      {!isShowingLive && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border-subtle bg-surface px-3.5 py-2 text-xs text-text-secondary">
          <span className="inline-flex items-center gap-2">
            <CloudOff className="h-3.5 w-3.5 shrink-0 text-accent-primary" />
            <span>
              {liveError ? lb.demoOfflinePrefix : lb.sampleInlineNotice}
            </span>
          </span>
          {!canUseLive && (
            <button
              type="button"
              onClick={() => openAuthModal("signin")}
              className="inline-flex h-7 items-center gap-1 rounded-lg bg-accent-primary px-2.5 text-xs font-extrabold text-background transition-opacity hover:opacity-90"
            >
              <LogIn className="h-3 w-3 rtl:rotate-180" />
              <span>{lb.signIn}</span>
            </button>
          )}
        </div>
      )}

      {/* 2. Matte Carbon Period Switcher */}
      <div
        role="tablist"
        aria-label={lb.ranksHeading}
        className="grid grid-cols-3 gap-1 rounded-xl border border-border-subtle bg-surface p-1"
      >
        {(
          [
            { id: "weekly_season", label: lb.weeklySeason, Icon: Zap },
            { id: "monthly_general", label: lb.monthlyGeneral, Icon: Calendar },
            { id: "yearly_general", label: lb.yearlyGeneral, Icon: Shield },
          ] as const
        ).map(({ id, label, Icon }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(id)}
              className={`inline-flex min-h-[2.5rem] items-center justify-center gap-1.5 rounded-lg px-1.5 py-1 text-center text-xs font-bold leading-tight transition-colors sm:h-9 sm:min-h-0 sm:px-2 sm:py-0 sm:text-xs ${
                active
                  ? "bg-accent-primary text-background"
                  : "text-text-secondary hover:text-foreground"
              }`}
            >
              <Icon className="hidden h-3.5 w-3.5 shrink-0 sm:block" />
              <span className="whitespace-normal sm:whitespace-nowrap">{label}</span>
            </button>
          );
        })}
      </div>

      {/* Loading / Empty State */}
      {liveLoading && rows.length === 0 ? (
        <div className="flex items-center justify-center gap-2 rounded-2xl border border-border-subtle bg-surface py-14 text-sm text-text-secondary">
          <Loader2 className="h-5 w-5 animate-spin text-accent-primary" />
          {lb.loadingLive}
        </div>
      ) : rows.length === 0 ? (
        <div className="rounded-2xl border border-border-subtle bg-surface py-12 text-center text-sm text-text-secondary">
          {lb.emptySeason}
        </div>
      ) : (
        <>
          {/* 3. Top 3 Competitive Podium (Tie-Safe: rank styling uses REAL row.rank, never index+1!) */}
          {podiumRows.length > 0 && (
            <section
              aria-label={isAr ? "المراكز الثلاثة الأولى" : "Top 3 Podium"} dir="ltr"
              className={`grid items-end gap-1.5 sm:gap-3 ${
                podiumRows.length === 1
                  ? "mx-auto max-w-xs grid-cols-1"
                  : podiumRows.length === 2
                  ? "grid-cols-2"
                  : "grid-cols-3"
              }`}
            >
              {podiumRows.map((row, idx) => {
                const RankIcon = row.rank === 1 ? Crown : Medal;
                const isTied = (rankCounts.get(row.rank) ?? 0) > 1;
                const titleItem = resolveCatalogItem(
                  row.titleId,
                  row.top3Finishes
                );
                const colorItem = resolveCatalogItem(
                  row.nameColorId,
                  row.top3Finishes
                );
                // Slot ordering for classic [2 | 1 | 3] podium only when 3 cards exist.
                // Equal ranks naturally keep equal styling and elevation.
                const orderClass =
                  podiumRows.length === 3
                    ? idx === 0
                      ? "order-2"
                      : idx === 1
                      ? "order-1"
                      : "order-3"
                    : "";
                const isElevatedWinner = row.rank === 1;

                return (
                  <div
                    key={row.id}
                    ref={row.isUser ? userEntryRef : undefined}
                    data-place={row.rank} dir={dir}
                    className={`${orderClass} rank-cover relative flex flex-col items-center rounded-2xl px-1.5 text-center transition-colors sm:px-3 ${
                      isElevatedWinner
                        ? "pb-4 pt-4 sm:pb-5 sm:pt-5"
                        : "pt-3 pb-3 sm:pt-4 sm:pb-3.5"
                    } ${row.isUser ? "ring-1 ring-accent-primary/70" : ""}`}
                  >
                    {/* Actual Authoritative Rank Badge */}
                    <div className="mb-2 flex flex-wrap items-center justify-center gap-1">
                      <span
                        dir="ltr"
                        className="inline-flex items-center gap-0.5 rounded-full border px-2 py-0.5 font-mono text-xs font-extrabold"
                      >
                        <RankIcon className="h-3 w-3" />#{row.rank}
                      </span>
                      {isTied && (
                        <span className="rank-tie rounded-full bg-surface-elevated px-1.5 py-0.5 text-xs font-bold uppercase text-text-secondary">
                          {lb.tiedBadge}
                        </span>
                      )}
                    </div>

                    {/* Authentic Username & Name Color */}
                    <p
                      dir="ltr"
                      title={row.username}
                      className={`rank-name max-w-full truncate text-xs font-extrabold sm:text-sm ${getNameColorClass(
                        colorItem,
                        row.nameColorCount
                      )}`}
                    >
                      {row.username}
                    </p>

                    <RankedCharacter row={row} podium />
                    {/* Authentic Title */}
                    {titleItem && (
                      <div className="mt-1 flex w-full justify-center">
                        <TitleBadge
                          item={titleItem}
                          count={row.titleCount}
                          size="sm"
                          className="max-w-full px-1.5 text-[9.5px] sm:px-2 sm:text-xs"
                        />
                      </div>
                    )}

                    {/* Period Score */}
                    <p
                      dir="ltr"
                      className="rank-score mt-2 font-mono text-xs font-extrabold sm:text-sm"
                    >
                      {row.score.toLocaleString()} EXP
                    </p>

                    {/* Compact Meta */}
                    <p
                      dir="ltr"
                      className="rank-meta mt-0.5 flex flex-wrap items-center justify-center gap-1 font-mono text-xs"
                    >
                      <span>
                        Lv.{tab === "weekly_season" ? row.seasonLevel : row.generalLevel}
                      </span>
                      {row.boost > 0 && (
                        <span>
                          B{toRoman(row.boost)}
                        </span>
                      )}
                      {!isShowingLive && (row.pomodoroStreak ?? 0) > 0 && (
                        <span className="hidden items-center gap-0.5 sm:inline-flex">
                          <Flame className="h-2.5 w-2.5 text-accent-primary" />
                          {row.pomodoroStreak}d
                        </span>
                      )}
                    </p>
                  </div>
                );
              })}
            </section>
          )}

          {/* 4. Compact Personal Reward Status (Weekly Season & Monthly General) */}
          {tab !== "yearly_general" && (
            <section className="rounded-2xl border border-border-subtle bg-surface px-4 py-3.5">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-accent-primary">
                    <Gift className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">
                      {tab === "weekly_season"
                        ? lb.rewardStatusWeeklyTitle
                        : lb.rewardStatusMonthlyTitle}
                    </span>
                  </div>
                  <p className="mt-0.5 text-sm font-extrabold leading-snug text-foreground">
                    {qualifiedBracket
                      ? isAr
                        ? qualifiedBracket.labelAr
                        : qualifiedBracket.labelEn
                      : lb.notQualifiedYet}
                  </p>
                  <p className="mt-0.5 text-xs text-text-secondary">
                    {nextHint
                      ? lb.nextBracketHint(
                          nextHint.target.rankRangeLabel,
                          nextHint.expNeeded,
                          nextHint.rankNeeded
                        )
                      : lb.highestBracketReached}
                  </p>
                  {nextProgressPct !== null && (
                    <div className="mt-2 h-1.5 max-w-xs overflow-hidden rounded-full bg-border-subtle">
                      <div
                        className="h-full rounded-full bg-accent-primary transition-all duration-300"
                        style={{ width: `${nextProgressPct}%` }}
                      />
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setShowRewardsModal(true)}
                  className="inline-flex h-9 shrink-0 items-center gap-1 rounded-xl border border-border-subtle bg-background px-3 text-xs font-bold text-foreground transition-colors hover:border-accent-primary hover:text-accent-primary"
                >
                  <span>{lb.rewardsShortBtn}</span>
                  <ChevronRight className="h-3.5 w-3.5 rtl:rotate-180" />
                </button>
              </div>
            </section>
          )}

          {/* 5. Remaining Ranked Players (compact scannable list with real ranks) */}
          {remainingRows.length > 0 && (
            <section className="overflow-hidden rounded-2xl border border-border-subtle bg-surface">
              <div className="divide-y divide-border-subtle">
                {remainingRows.map((row) => {
                  const titleItem = resolveCatalogItem(
                    row.titleId,
                    row.top3Finishes
                  );
                  const colorItem = resolveCatalogItem(
                    row.nameColorId,
                    row.top3Finishes
                  );
                  const isTied = (rankCounts.get(row.rank) ?? 0) > 1;

                  return (
                    <div
                      key={row.id}
                      ref={row.isUser ? userEntryRef : undefined}
                      dir="ltr"
                      className={`rank-row flex items-center justify-between gap-2 px-2 py-2 transition-colors sm:px-4 ${
                        row.isUser
                          ? "bg-surface-elevated ring-1 ring-inset ring-accent-primary/55"
                          : "hover:bg-surface-elevated/50"
                      }`}
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3">
                        {/* Real Rank */}
                        <div className="flex w-9 shrink-0 flex-col items-center">
                          <span
                            dir="ltr"
                            className="font-mono text-xs font-extrabold text-text-secondary sm:text-sm"
                          >
                            #{row.rank}
                          </span>
                          {isTied && (
                            <span className="text-xs font-bold uppercase text-text-muted">
                              {lb.tiedBadge}
                            </span>
                          )}
                        </div>

                        {/* Player Identity */}
                        <div className="rank-identity min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <div className="rank-label">
                              <span
                                dir="ltr"
                                title={row.username}
                                className={`rank-name block truncate text-sm font-extrabold ${getNameColorClass(
                                  colorItem,
                                  row.nameColorCount
                                )}`}
                              >
                                {row.username}
                              </span>
                            </div>
                            {row.isUser && (
                              <span className="rounded bg-accent-primary px-1.5 py-px font-mono text-xs font-extrabold uppercase text-background">
                                {t.common.you}
                              </span>
                            )}
                            {row.role === "owner" && (
                              <Crown className="h-3 w-3 shrink-0 text-accent-primary" />
                            )}
                            {row.role === "admin" && (
                              <ShieldCheck className="h-3 w-3 shrink-0 text-cyan-300" />
                            )}
                            {row.isPromoter && (
                              <Megaphone className="h-3 w-3 shrink-0 text-fuchsia-300" />
                            )}
                            {row.top3Finishes > 0 && (
                              <span
                                dir="ltr"
                                className="inline-flex items-center gap-0.5 rounded-full border border-accent-primary/40 bg-accent-primary/10 px-1.5 py-px font-mono text-xs font-bold text-accent-primary"
                              >
                                <Trophy className="h-2.5 w-2.5" />×
                                {formatTop3CountLabel(row.top3Finishes)}
                              </span>
                            )}
                            {row.boost > 0 && (
                              <span className="hidden rounded bg-surface-elevated px-1.5 py-px font-mono text-xs font-bold text-accent-primary sm:inline">
                                {t.common.boost} {toRoman(row.boost)}
                              </span>
                            )}
                          </div>
                          {titleItem && (
                            <div className="mt-0.5">
                              <TitleBadge
                                item={titleItem}
                                count={row.titleCount}
                                size="sm"
                              />
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Middle Streak (desktop) */}
                      {!isShowingLive && (
                        <span
                          dir="ltr"
                          className="hidden shrink-0 items-center gap-1 font-mono text-xs text-text-secondary sm:inline-flex"
                        >
                          <Flame className="h-3.5 w-3.5 text-accent-primary" />
                          {row.pomodoroStreak ?? 0}d
                        </span>
                      )}

                      {/* Right Score & Level */}
                      <div className="shrink-0 text-end" dir="ltr">
                        <p className="font-mono text-xs font-extrabold text-foreground sm:text-sm">
                          {row.score.toLocaleString()} EXP
                        </p>
                        <p className="font-mono text-xs text-text-muted">
                          Lv.{" "}
                          {tab === "weekly_season"
                            ? row.seasonLevel
                            : row.generalLevel}
                        </p>
                      </div>
                      <RankedCharacter row={row} />
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </>
      )}
        </>
      )}

      {/* 6. Contextual Pinned Your Rank Card (only when real entry is off-screen & no modal open) */}
      {showPinnedYourRank && (
        <div className="fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-20 mx-auto max-w-3xl px-4 lg:bottom-5">
          <button
            type="button"
            onClick={scrollToMyRank}
            aria-label={lb.scrollToMyRankAria}
            className="flex w-full items-center justify-between gap-3 rounded-2xl border border-accent-primary bg-surface px-4 py-2.5 shadow-xl transition-colors hover:bg-surface-elevated"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <span
                dir="ltr"
                className="rounded-lg bg-accent-primary px-2 py-1 font-mono text-xs font-extrabold text-background"
              >
                #{userStanding.rank}
              </span>
              <div className="min-w-0 text-start">
                <p className="text-xs font-bold uppercase tracking-wider text-text-secondary">
                  {lb.yourRank}
                </p>
                <p dir="ltr" className="truncate text-xs font-extrabold text-foreground">
                  {state.profile.username}
                </p>
              </div>
            </div>
            <span
              dir="ltr"
              className="shrink-0 font-mono text-xs font-extrabold text-accent-primary"
            >
              {userStanding.score.toLocaleString()} EXP
            </span>
          </button>
        </div>
      )}

      {/* Rewards Modal (mobile-friendly cards, no horizontal scroll table) */}
      {showRewardsModal &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="safe-modal-pad fixed inset-0 z-[90] flex items-end justify-center bg-background/90 sm:items-center sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-label={lb.viewRewardsBtn}
            dir={dir}
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowRewardsModal(false);
            }}
          >
            <div className="flex max-h-[85dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl border border-border-subtle bg-surface sm:rounded-2xl">
              <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border-subtle px-5 py-4">
                <div>
                  <h2 className="text-base font-extrabold text-foreground">
                    {tab === "weekly_season"
                      ? lb.rewardStatusWeeklyTitle
                      : lb.rewardStatusMonthlyTitle}
                  </h2>
                  <p className="text-xs text-text-secondary">
                    {tab === "weekly_season"
                      ? lb.weeklySeason
                      : lb.monthlyGeneral}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowRewardsModal(false)}
                  aria-label={t.common.close}
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-border-subtle bg-background text-text-secondary hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-4">
                {activeBrackets.map((b) => {
                  const isCurrent = qualifiedBracket?.id === b.id;
                  return (
                    <div
                      key={b.id}
                      className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 ${
                        isCurrent
                          ? "border-accent-positive/55 bg-accent-positive/10"
                          : "border-border-subtle bg-background"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            dir="ltr"
                            className="font-mono text-xs font-extrabold text-foreground"
                          >
                            {b.rankRangeLabel}
                          </span>
                          {isCurrent && (
                            <span className="inline-flex items-center gap-0.5 rounded bg-accent-positive px-1.5 py-px text-xs font-extrabold text-background">
                              <Sparkles className="h-2.5 w-2.5" />
                              {lb.qualifiedBadge}
                            </span>
                          )}
                        </div>
                        <p dir="ltr" className="mt-0.5 font-mono text-xs text-text-secondary">
                          ≥ {b.minExp} EXP
                        </p>
                      </div>
                      <span className="shrink-0 text-end text-xs font-bold text-accent-primary">
                        {isAr ? b.labelAr : b.labelEn}
                      </span>
                    </div>
                  );
                })}

                <p className="rounded-xl border border-border-subtle bg-background px-3.5 py-2.5 text-xs leading-relaxed text-text-secondary">
                  {tab === "weekly_season"
                    ? lb.top3SharedNoteWeekly
                    : lb.top3SharedNoteMonthly}
                </p>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Simplified Human-Language Ranking Guide Modal */}
      {showGuideModal &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="safe-modal-pad fixed inset-0 z-[90] flex items-center justify-center bg-background/90 p-4"
            role="dialog"
            aria-modal="true"
            aria-label={lb.guideTitle}
            dir={dir}
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowGuideModal(false);
            }}
          >
            <div className="w-full max-w-md rounded-2xl border border-border-subtle bg-surface p-5 shadow-2xl">
              <div className="flex items-center justify-between border-b border-border-subtle pb-3">
                <h2 className="text-base font-extrabold text-foreground">
                  {lb.guideTitle}
                </h2>
                <button
                  type="button"
                  onClick={() => setShowGuideModal(false)}
                  aria-label={t.common.close}
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-border-subtle bg-background text-text-secondary hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-3.5 divide-y divide-border-subtle rounded-xl border border-border-subtle bg-background">
                {[
                  { label: lb.guideRankingLabel, body: lb.guideRankingBody },
                  { label: lb.guideTiesLabel, body: lb.guideTiesBody },
                  {
                    label: lb.guideDailyLimitLabel,
                    body: lb.guideDailyLimitBody(tab, dailyCapValue),
                  },
                  ...(tab !== "yearly_general"
                    ? [
                        { label: lb.guideRewardsLabel, body: lb.guideRewardsBody },
                        {
                          label: lb.guideLowerBracketLabel,
                          body: lb.guideLowerBracketBody,
                        },
                      ]
                    : []),
                  { label: lb.guideResetLabel, body: lb.guideResetBody(tab) },
                  { label: lb.guideTop3Label, body: lb.guideTop3Body(tab) },
                ].map((item) => (
                  <div key={item.label} className="px-3.5 py-2.5 text-xs">
                    <p className="font-bold text-accent-primary">{item.label}</p>
                    <p className="mt-0.5 leading-relaxed text-text-secondary">
                      {item.body}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* History Flex Card Modal Overlay (rgba(14, 15, 18, 0.92) scrim, zero blur) */}
      {showHistoryModal &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="safe-modal-pad fixed inset-0 z-[95] overflow-y-auto px-4 py-6"
            style={{ backgroundColor: "rgba(14, 15, 18, 0.92)" }}
            role="dialog"
            aria-modal="true"
            aria-label={t.history.title}
            dir={dir}
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowHistoryModal(false);
            }}
          >
            <div className="mx-auto max-w-md space-y-3">
              {/* Close button OUTSIDE the shareable card */}
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold uppercase tracking-wider text-text-secondary">
                  {t.history.title}
                </span>
                <button
                  type="button"
                  onClick={() => setShowHistoryModal(false)}
                  aria-label={t.common.close}
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-border-subtle bg-surface text-foreground transition-colors hover:border-accent-primary hover:text-accent-primary"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <HistoryFlexCard />
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
