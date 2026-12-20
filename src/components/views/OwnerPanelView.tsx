"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Award,
  CreditCard,
  Crown,
  Gift,
  Loader2,
  Megaphone,
  Minus,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Store,
  Ticket,
  Trophy,
  User,
} from "lucide-react";
import { OwnerDirectGiftSection } from "@/components/views/OwnerDirectGiftSection";
import { OwnerPromoCodesSection } from "@/components/views/OwnerPromoCodesSection";
import { OwnerStoreSettingsSection } from "@/components/views/OwnerStoreSettingsSection";
import { OwnerTopUpOrdersSection } from "@/components/views/OwnerTopUpOrdersSection";
import { formatTop3CountLabel, getTop3TierInfo } from "@/lib/items-catalog";
import {
  fetchAllProfilesForOwner,
  fetchAwardedSeasons,
  fetchFirstTrialOpen,
  fetchLeaderboardSettlements,
  rpcOwnerAwardSeasonTop3,
  rpcOwnerResetUser,
  rpcOwnerSetFirstTrialOpen,
  rpcOwnerSetUserBadges,
  rpcSettleMonthlyLeaderboard,
  rpcSettleWeeklyLeaderboard,
  type AwardedSeasonRow,
  type CloudProfileRow,
} from "@/lib/storage";
import { getCurrentSeason, getUtcMonthPeriodId } from "@/lib/rpg-engine";
import { useAuth } from "@/store/useAuthStore";
import { useGameStore } from "@/store/useGameStore";
import { useLanguage } from "@/store/useLanguageStore";
import type { LeaderboardSettlementRow, UserRole } from "@/types/game";

export function OwnerPanelView() {
  const { user, accountBadges, triggerCloudReload } = useAuth();
  const { pushToast } = useGameStore();
  const { t } = useLanguage();

  const [profiles, setProfiles] = useState<CloudProfileRow[]>([]);
  const [awardedSeasons, setAwardedSeasons] = useState<AwardedSeasonRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmAward, setConfirmAward] = useState(false);
  const [awarding, setAwarding] = useState(false);
  const [confirmResetId, setConfirmResetId] = useState<string | null>(null);
  const [firstTrialOpen, setFirstTrialOpen] = useState<boolean>(true);
  const [togglingFirstTrial, setTogglingFirstTrial] = useState(false);
  const [monthlySettlements, setMonthlySettlements] = useState<LeaderboardSettlementRow[]>([]);
  const [weeklySettlements, setWeeklySettlements] = useState<LeaderboardSettlementRow[]>([]);
  const [settlingBoard, setSettlingBoard] = useState<"weekly" | "monthly" | null>(null);
  const [ownerTab, setOwnerTab] = useState<
    "roster" | "orders" | "store" | "gift" | "promo"
  >("roster");
  const [pendingOrdersCount, setPendingOrdersCount] = useState<number>(0);

  const currentSeasonId = useMemo(() => getCurrentSeason().seasonId, []);
  const currentMonthId = useMemo(() => getUtcMonthPeriodId(), []);
  const currentSeasonAlreadyAwarded = awardedSeasons.some(
    (s) => s.season_id === currentSeasonId
  );

  const isOwner = accountBadges.role === "owner";

  const loadData = useCallback(async () => {
    if (!isOwner) return;
    setLoading(true);
    setError(null);
    const [pRes, aRes, ftOpen, sRes] = await Promise.all([
      fetchAllProfilesForOwner(),
      fetchAwardedSeasons(),
      fetchFirstTrialOpen(),
      fetchLeaderboardSettlements(),
    ]);
    if (pRes.error) {
      setError(pRes.error);
    } else {
      setProfiles(pRes.rows);
    }
    if (!aRes.error) {
      setAwardedSeasons(aRes.rows);
    }
    if (!sRes.error) {
      setMonthlySettlements(sRes.monthly);
      setWeeklySettlements(sRes.weekly);
    }
    setFirstTrialOpen(ftOpen);
    setLoading(false);
  }, [isOwner]);

  useEffect(() => {
    if (!isOwner) return;
    queueMicrotask(() => {
      void loadData();
    });
  }, [isOwner, loadData]);

  const filteredProfiles = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return profiles;
    return profiles.filter((p) => p.username.toLowerCase().includes(q));
  }, [profiles, search]);

  if (!isOwner) {
    return (
      <section className="rpg-panel flex flex-col items-center justify-center rounded-2xl p-10 text-center">
        <ShieldAlert className="h-10 w-10 text-rose-400" />
        <h1 className="mt-3 text-xl font-extrabold text-slate-100">
          {t.ownerPanel.restrictedTitle}
        </h1>
        <p className="mt-1 max-w-md text-xs text-slate-400">
          {t.ownerPanel.restrictedBody}
        </p>
      </section>
    );
  }

  const updateBadges = async (
    row: CloudProfileRow,
    nextRole: UserRole,
    nextPromoter: boolean,
    nextTop3: number,
    nextFirstTrial?: boolean
  ) => {
    setBusyId(row.id);
    const res = await rpcOwnerSetUserBadges(
      row.id,
      nextRole,
      nextPromoter,
      Math.max(0, nextTop3),
      nextFirstTrial
    );
    setBusyId(null);

    if (res.error || !res.profile) {
      pushToast({
        title: "Badge Update Failed",
        description: res.error ?? "Could not update user badges.",
        tone: "warning",
      });
      return;
    }

    setProfiles((prev) =>
      prev.map((p) => (p.id === row.id ? res.profile! : p))
    );
    if (user && row.id === user.id) {
      triggerCloudReload();
    }
    pushToast({
      title: `Updated ${row.username}`,
      description: `Role: ${res.profile.role} • Promoter: ${
        res.profile.is_promoter ? "Yes" : "No"
      } • First Trial: ${
        res.profile.is_first_trial ? "Yes" : "No"
      } • Top 3: ${res.profile.top3_finishes}`,
      tone: "info",
    });
  };

  const handleToggleFirstTrialEvent = async () => {
    setTogglingFirstTrial(true);
    const targetOpen = !firstTrialOpen;
    const res = await rpcOwnerSetFirstTrialOpen(targetOpen);
    setTogglingFirstTrial(false);
    if (res.error || res.isOpen === null) {
      pushToast({
        title: "Update Failed",
        description: res.error ?? "Could not update First Trial status.",
        tone: "warning",
      });
      return;
    }
    setFirstTrialOpen(res.isOpen);
    pushToast({
      title: res.isOpen ? "First Trial Reopened" : "First Trial Closed",
      description: res.isOpen
        ? "New sign-ups will automatically receive the First Trial Trio."
        : "Future sign-ups will no longer receive the trio. Existing owners keep it permanently.",
      tone: "info",
    });
  };

  const handleSettleWeekly = async () => {
    setSettlingBoard("weekly");
    const res = await rpcSettleWeeklyLeaderboard(currentSeasonId);
    setSettlingBoard(null);
    if (!res.ok) {
      pushToast({ title: "Weekly Settlement Failed", description: res.error, tone: "warning" });
      return;
    }
    pushToast({
      title: res.alreadySettled
        ? `Weekly ${res.seasonId} Already Settled`
        : `Settled Weekly ${res.seasonId}!`,
      description: res.alreadySettled
        ? "No duplicate rewards were issued."
        : `Delivered rewards to ${res.rewardedCount ?? 0} qualified players.`,
      tone: "level",
    });
    await loadData();
    triggerCloudReload();
  };

  const handleSettleMonthly = async () => {
    setSettlingBoard("monthly");
    const res = await rpcSettleMonthlyLeaderboard(currentMonthId);
    setSettlingBoard(null);
    if (!res.ok) {
      pushToast({ title: "Monthly Settlement Failed", description: res.error, tone: "warning" });
      return;
    }
    pushToast({
      title: res.alreadySettled
        ? `Monthly ${res.monthId} Already Settled`
        : `Settled Monthly ${res.monthId}!`,
      description: res.alreadySettled
        ? "No duplicate rewards were issued."
        : `Delivered rewards to ${res.rewardedCount ?? 0} qualified players.`,
      tone: "level",
    });
    await loadData();
  };

  const handleAwardTop3 = async () => {
    setAwarding(true);
    const res = await rpcOwnerAwardSeasonTop3(currentSeasonId);
    setAwarding(false);
    setConfirmAward(false);

    if (res.error || !res.data) {
      pushToast({
        title: "Season Award Failed",
        description: res.error ?? "Could not crown Top 3.",
        tone: "warning",
      });
      return;
    }

    const names = res.data.winners
      .map((w) => `#${w.rank} ${w.username}`)
      .join(", ");
    pushToast(
      {
        title: `Crowned ${res.data.season_id} Top 3!`,
        description: names,
        tone: "level",
      },
      6000
    );
    await loadData();
    triggerCloudReload();
  };

  const handleForceReset = async (row: CloudProfileRow) => {
    setBusyId(row.id);
    const res = await rpcOwnerResetUser(row.id);
    setBusyId(null);
    setConfirmResetId(null);

    if (res.error || !res.data) {
      pushToast({
        title: "Reset Failed",
        description: res.error ?? "Could not reset user.",
        tone: "warning",
      });
      return;
    }

    pushToast({
      title: `Force Reset Complete: ${row.username}`,
      description: `Reset to Lv. 1 / 0 EXP (reset_nonce → ${res.data.reset_nonce}).`,
      tone: "warning",
    });
    await loadData();
    if (user && row.id === user.id) {
      triggerCloudReload();
    }
  };

  return (
    <div className="space-y-5 animate-float-in">
      {/* Header Banner */}
      <section className="rpg-panel relative overflow-hidden rounded-2xl border border-rose-400/50 p-5 sm:p-6 aura-owner-pulse">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/60 bg-rose-500/20 px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-amber-100">
              <Crown className="h-3.5 w-3.5 text-amber-300" />
              {t.ownerPanel.badge}
            </span>
            <h1 className="mt-2.5 text-2xl font-extrabold tracking-tight text-slate-100 sm:text-3xl">
              {t.ownerPanel.title}
            </h1>
            <p className="mt-1 text-xs text-slate-300 sm:text-sm">
              {t.ownerPanel.subtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void loadData()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/80 px-3.5 py-2 text-xs font-semibold text-slate-200 transition hover:border-sky-400/50 hover:text-sky-200 disabled:opacity-50"
            >
              {loading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              {t.common.refresh}
            </button>

            {confirmAward ? (
              <div className="flex items-center gap-1.5 rounded-xl border border-amber-400/70 bg-amber-500/15 px-3 py-1.5">
                <span className="text-xs font-semibold text-amber-100">
                  {t.ownerPanel.crownConfirm(currentSeasonId)}
                </span>
                <button
                  type="button"
                  disabled={awarding}
                  onClick={() => void handleAwardTop3()}
                  className="rounded-lg bg-amber-400 px-2.5 py-1 text-xs font-bold text-slate-950 hover:bg-amber-300 disabled:opacity-50"
                >
                  {awarding ? "..." : t.common.confirm}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmAward(false)}
                  className="rounded-lg bg-slate-800 px-2 py-1 text-xs text-slate-300"
                >
                  {t.common.cancel}
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={currentSeasonAlreadyAwarded || loading}
                onClick={() => setConfirmAward(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-orange-400 px-4 py-2 text-xs font-bold text-slate-950 shadow-[0_0_20px_-4px_rgba(251,191,36,0.65)] transition hover:from-amber-300 hover:to-orange-300 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Trophy className="h-4 w-4" />
                {currentSeasonAlreadyAwarded
                  ? t.ownerPanel.awardedBadge(currentSeasonId)
                  : t.ownerPanel.awardTop3Btn(currentSeasonId)}
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Owner Panel Tab Switcher */}
      <div className="flex flex-wrap gap-1 rounded-xl border border-slate-700/80 bg-slate-950/75 p-1">
        <button
          type="button"
          onClick={() => setOwnerTab("roster")}
          className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold transition ${
            ownerTab === "roster"
              ? "bg-sky-500/20 text-sky-200 ring-1 ring-sky-400/50"
              : "text-slate-400 hover:text-slate-200"
          }`}
        >
          <User className="h-3.5 w-3.5" />
          {t.ownerPromoCodes.tabRoster}
        </button>
        <button
          type="button"
          onClick={() => setOwnerTab("orders")}
          className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold transition ${
            ownerTab === "orders"
              ? "bg-amber-500/20 text-amber-200 ring-1 ring-amber-400/50"
              : "text-slate-400 hover:text-slate-200"
          }`}
        >
          <CreditCard className="h-3.5 w-3.5" />
          {t.ownerPromoCodes.tabOrders}
          {pendingOrdersCount > 0 && (
            <span className="rounded-full bg-amber-400 px-1.5 py-px font-mono text-[9px] font-extrabold text-slate-950">
              {pendingOrdersCount}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setOwnerTab("store")}
          className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold transition ${
            ownerTab === "store"
              ? "bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-400/50"
              : "text-slate-400 hover:text-slate-200"
          }`}
        >
          <Store className="h-3.5 w-3.5" />
          {t.ownerPromoCodes.tabStoreSettings}
        </button>
        <button
          type="button"
          onClick={() => setOwnerTab("gift")}
          className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold transition ${
            ownerTab === "gift"
              ? "bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-400/50"
              : "text-slate-400 hover:text-slate-200"
          }`}
        >
          <Gift className="h-3.5 w-3.5" />
          {t.ownerPromoCodes.tabDirectGift}
        </button>
        <button
          type="button"
          onClick={() => setOwnerTab("promo")}
          className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold transition ${
            ownerTab === "promo"
              ? "bg-purple-500/20 text-purple-200 ring-1 ring-purple-400/50"
              : "text-slate-400 hover:text-slate-200"
          }`}
        >
          <Ticket className="h-3.5 w-3.5" />
          {t.ownerPromoCodes.tabPromoCodes}
        </button>
      </div>

      {ownerTab === "orders" ? (
        <OwnerTopUpOrdersSection onPendingCountChange={setPendingOrdersCount} />
      ) : ownerTab === "store" ? (
        <OwnerStoreSettingsSection />
      ) : ownerTab === "gift" ? (
        <OwnerDirectGiftSection profiles={profiles} />
      ) : ownerTab === "promo" ? (
        <OwnerPromoCodesSection />
      ) : (
        <>
          {/* First Trial Registration Gift Control Card */}
      <section className="platinum-pearl-card rounded-2xl border p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="platinum-pearl-badge inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider">
                <Award className="h-3 w-3" />
                {t.ownerPanel.firstTrialCardTitle}
              </span>
              <span
                className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase ${
                  firstTrialOpen
                    ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-300"
                    : "border-rose-500/45 bg-rose-500/15 text-rose-300"
                }`}
              >
                {firstTrialOpen ? t.common.open : t.common.closed}
              </span>
            </div>
            <p className="mt-2 max-w-2xl text-xs leading-relaxed text-slate-300">
              {firstTrialOpen
                ? t.ownerPanel.firstTrialOpenDesc
                : t.ownerPanel.firstTrialClosedDesc}
            </p>
          </div>

          <button
            type="button"
            disabled={togglingFirstTrial || loading}
            onClick={() => void handleToggleFirstTrialEvent()}
            className={`shrink-0 rounded-xl border px-4 py-2 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-50 ${
              firstTrialOpen
                ? "border-rose-400/50 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25"
                : "border-emerald-400/50 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
            }`}
          >
            {togglingFirstTrial
              ? t.ownerPanel.updating
              : firstTrialOpen
              ? t.ownerPanel.closeFirstTrial
              : t.ownerPanel.reopenFirstTrial}
          </button>
        </div>
      </section>

      {/* Search + User Roster */}
      <section className="rpg-panel overflow-hidden rounded-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 p-4 sm:px-5">
          <div className="relative w-full max-w-sm">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.ownerPanel.searchPlaceholder}
              className="w-full rounded-xl border border-slate-700/80 bg-slate-950/70 py-2 ps-9 pe-3 text-xs text-slate-100 placeholder:text-slate-500 outline-none focus:border-sky-400"
            />
          </div>
          <span className="font-mono text-xs text-slate-400">
            {t.ownerPanel.registeredUsers(filteredProfiles.length)}
          </span>
        </div>

        {error && (
          <div className="m-4 rounded-xl border border-rose-400/50 bg-rose-500/10 p-3 text-xs text-rose-200">
            {error}
          </div>
        )}

        {loading && profiles.length === 0 ? (
          <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-400">
            <Loader2 className="h-5 w-5 animate-spin text-sky-400" />
            {t.ownerPanel.loadingPlayers}
          </div>
        ) : (
          <div className="divide-y divide-slate-800/70">
            {filteredProfiles.map((row) => {
              const isBusy = busyId === row.id;
              const isSelfOwner = user && row.id === user.id;
              const isAdmin = row.role === "admin";
              const tierInfo = getTop3TierInfo(row.top3_finishes);
              const confirmingReset = confirmResetId === row.id;

              return (
                <div
                  key={row.id}
                  className="flex flex-col gap-4 p-4 sm:px-5 lg:flex-row lg:items-center lg:justify-between"
                >
                  {/* User Identity */}
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-700 bg-slate-900 text-slate-200">
                      <User className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-sm font-extrabold text-slate-100">
                          {row.username}
                        </span>
                        {row.role === "owner" && (
                          <span className="rounded-full border border-rose-400/60 bg-rose-500/20 px-2 py-0.5 font-mono text-[9px] font-bold uppercase text-amber-200">
                            {t.common.owner}
                          </span>
                        )}
                        {row.role === "admin" && (
                          <span className="rounded-full border border-cyan-400/60 bg-cyan-500/15 px-2 py-0.5 font-mono text-[9px] font-bold uppercase text-cyan-200">
                            {t.common.admin}
                          </span>
                        )}
                        {row.is_promoter && (
                          <span className="rounded-full border border-fuchsia-400/60 bg-fuchsia-500/15 px-2 py-0.5 font-mono text-[9px] font-bold uppercase text-fuchsia-200">
                            {t.common.promoter}
                          </span>
                        )}
                        {row.is_first_trial && (
                          <span className="platinum-pearl-badge rounded-full px-2 py-0.5 font-mono text-[9px] font-semibold">
                            {t.common.firstTrial}
                          </span>
                        )}
                      </div>
                      <p dir="ltr" className="mt-0.5 font-mono text-[11px] text-slate-400 text-start">
                        Gen Lv.{row.general_level} ({row.general_exp}/10) • Boost{" "}
                        {row.boost_count} • SZN Lv.{row.season_level} • nonce{" "}
                        {row.reset_nonce}
                      </p>
                    </div>
                  </div>

                  {/* Controls */}
                  <div className="flex flex-wrap items-center gap-2">
                    {/* Admin Toggle */}
                    <button
                      type="button"
                      disabled={isBusy || row.role === "owner"}
                      onClick={() =>
                        void updateBadges(
                          row,
                          isAdmin ? "user" : "admin",
                          row.is_promoter,
                          row.top3_finishes
                        )
                      }
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition disabled:cursor-not-allowed disabled:opacity-40 ${
                        isAdmin
                          ? "border-cyan-400/60 bg-cyan-500/20 text-cyan-200 hover:bg-cyan-500/30"
                          : "border-slate-700 bg-slate-900 text-slate-300 hover:border-cyan-400/50 hover:text-cyan-200"
                      }`}
                    >
                      <ShieldCheck className="h-3.5 w-3.5" />
                      {isAdmin ? t.ownerPanel.revokeAdmin : t.ownerPanel.grantAdmin}
                    </button>

                    {/* Promoter Toggle */}
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        void updateBadges(
                          row,
                          row.role,
                          !row.is_promoter,
                          row.top3_finishes,
                          row.is_first_trial
                        )
                      }
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition disabled:opacity-40 ${
                        row.is_promoter
                          ? "border-fuchsia-400/60 bg-fuchsia-500/20 text-fuchsia-200 hover:bg-fuchsia-500/30"
                          : "border-slate-700 bg-slate-900 text-slate-300 hover:border-fuchsia-400/50 hover:text-fuchsia-200"
                      }`}
                    >
                      <Megaphone className="h-3.5 w-3.5" />
                      {row.is_promoter
                        ? t.ownerPanel.promoterOn
                        : t.ownerPanel.promoterOff}
                    </button>

                    {/* First Trial Toggle */}
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        void updateBadges(
                          row,
                          row.role,
                          row.is_promoter,
                          row.top3_finishes,
                          !row.is_first_trial
                        )
                      }
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition disabled:opacity-40 ${
                        row.is_first_trial
                          ? "platinum-pearl-badge"
                          : "border-slate-700 bg-slate-900 text-slate-400 hover:border-slate-500 hover:text-slate-200"
                      }`}
                    >
                      <Award className="h-3.5 w-3.5" />
                      {row.is_first_trial
                        ? t.ownerPanel.firstTrialOn
                        : t.ownerPanel.firstTrialOff}
                    </button>

                    {/* Top 3 Stepper */}
                    <div className="inline-flex items-center gap-1 rounded-lg border border-amber-400/40 bg-slate-950/80 px-1.5 py-1">
                      <Trophy className="h-3.5 w-3.5 text-amber-300" />
                      <button
                        type="button"
                        disabled={isBusy || row.top3_finishes <= 0}
                        onClick={() =>
                          void updateBadges(
                            row,
                            row.role,
                            row.is_promoter,
                            row.top3_finishes - 1
                          )
                        }
                        aria-label="-"
                        className="rounded p-0.5 text-slate-300 hover:bg-slate-800 disabled:opacity-35"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span
                        dir="ltr"
                        title={
                          row.top3_finishes > 0
                            ? `${tierInfo.tierLabel} (${row.top3_finishes})`
                            : t.ownerPanel.noTop3Finishes
                        }
                        className="min-w-8 text-center font-mono text-xs font-bold text-amber-200"
                      >
                        {formatTop3CountLabel(row.top3_finishes)}
                      </span>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          void updateBadges(
                            row,
                            row.role,
                            row.is_promoter,
                            row.top3_finishes + 1
                          )
                        }
                        aria-label="+"
                        className="rounded p-0.5 text-slate-300 hover:bg-slate-800 disabled:opacity-35"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>

                    {/* Force Reset User */}
                    {confirmingReset ? (
                      <div className="inline-flex items-center gap-1 rounded-lg border border-rose-500/60 bg-rose-950/50 px-2 py-1">
                        <span className="text-[10px] font-semibold text-rose-200">
                          {t.ownerPanel.resetPrompt}
                        </span>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleForceReset(row)}
                          className="rounded bg-rose-500/35 px-1.5 py-0.5 text-[10px] font-bold text-rose-100 hover:bg-rose-500/55"
                        >
                          {t.common.yes}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmResetId(null)}
                          className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300"
                        >
                          {t.common.no}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setConfirmResetId(row.id)}
                        title={
                          isSelfOwner
                            ? "Resets your progress to Lv. 1 (keeps Owner role)"
                            : `Force reset ${row.username} to Lv. 1`
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-500/35 bg-rose-500/10 px-2.5 py-1.5 text-[11px] font-bold text-rose-200 transition hover:bg-rose-500/20 disabled:opacity-40"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        {t.ownerPanel.forceReset}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Leaderboard Reward Settlement Controls */}
      <section className="rpg-panel rounded-2xl border border-amber-400/35 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-extrabold text-slate-100">
              {t.leaderboard.settlementHistoryTitle}
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              {currentSeasonId} • {currentMonthId} (RANK() + Min EXP fallback)
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={settlingBoard !== null}
              onClick={() => void handleSettleWeekly()}
              className="rounded-xl border border-purple-400/50 bg-purple-500/15 px-3.5 py-2 text-xs font-bold text-purple-200 transition hover:bg-purple-500/25 disabled:opacity-45"
            >
              {settlingBoard === "weekly" ? "..." : t.leaderboard.settleWeeklyBtn}
            </button>
            <button
              type="button"
              disabled={settlingBoard !== null}
              onClick={() => void handleSettleMonthly()}
              className="rounded-xl border border-amber-400/55 bg-amber-500/15 px-3.5 py-2 text-xs font-bold text-amber-200 transition hover:bg-amber-500/25 disabled:opacity-45"
            >
              {settlingBoard === "monthly" ? "..." : t.leaderboard.settleMonthlyBtn}
            </button>
          </div>
        </div>
        {(weeklySettlements.length > 0 || monthlySettlements.length > 0) && (
          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {[...monthlySettlements, ...weeklySettlements].slice(0, 6).map((s) => (
              <div
                key={`${s.board_type}-${s.period_id}`}
                className="rounded-xl border border-slate-700/80 bg-slate-950/60 px-3 py-2 text-xs"
              >
                <div className="flex items-center justify-between font-mono font-bold">
                  <span className={s.board_type === "monthly_general" ? "text-amber-300" : "text-purple-300"}>
                    {s.period_id}
                  </span>
                  <span className="text-[10px] text-emerald-300">
                    {t.leaderboard.settledRewardsCount(s.rewarded_count)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Awarded Seasons Log */}
      {awardedSeasons.length > 0 && (
        <section className="rpg-panel rounded-2xl p-5">
          <h2 className="text-sm font-bold text-slate-200">
            {t.ownerPanel.awardedHistoryTitle}
          </h2>
          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {awardedSeasons.map((s) => (
              <div
                key={s.season_id}
                className="rounded-xl border border-amber-400/30 bg-slate-950/60 p-3 text-xs"
              >
                <p className="font-mono font-bold text-amber-300">
                  {s.season_id}
                </p>
                <ul className="mt-1.5 space-y-1 text-[11px] text-slate-300">
                  {s.winners.map((w) => (
                    <li key={w.user_id} className="flex justify-between">
                      <span>
                        #{w.rank} {w.username}
                      </span>
                      <span className="font-mono text-slate-400">
                        Lv.{w.season_level} (×{w.new_top3_finishes})
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      )}
        </>
      )}
    </div>
  );
}
