"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowLeft,
  ChevronRight,
  CreditCard,
  Crown,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Store,
  Ticket,
  Trophy,
  Users,
} from "lucide-react";
import { OwnerPlayersAndGiftsSection } from "@/components/views/OwnerPlayersAndGiftsSection";
import { OwnerPromoCodesSection } from "@/components/views/OwnerPromoCodesSection";
import { OwnerStoreSettingsSection } from "@/components/views/OwnerStoreSettingsSection";
import { OwnerTopUpOrdersSection } from "@/components/views/OwnerTopUpOrdersSection";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { getCurrentSeason, getUtcMonthPeriodId } from "@/lib/rpg-engine";
import {
  fetchAllProfilesForOwner,
  fetchAwardedSeasons,
  fetchFirstTrialOpen,
  fetchLeaderboardSettlements,
  fetchStoreSettings,
  rpcOwnerAwardSeasonTop3,
  rpcOwnerListTopUpOrders,
  rpcOwnerResetUser,
  rpcOwnerSetFirstTrialOpen,
  rpcOwnerSetUserBadges,
  rpcOwnerUpdateStoreSettings,
  rpcSettleMonthlyLeaderboard,
  rpcSettleWeeklyLeaderboard,
  type AwardedSeasonRow,
  type CloudProfileRow,
} from "@/lib/storage";
import { DEFAULT_STORE_PRICING } from "@/lib/topup-catalog";
import { useAuth } from "@/store/useAuthStore";
import { useGameStore } from "@/store/useGameStore";
import { useLanguage } from "@/store/useLanguageStore";
import type {
  LeaderboardSettlementRow,
  StoreSettings,
  UserRole,
} from "@/types/game";

type OwnerSubview =
  | "hub"
  | "orders"
  | "players"
  | "store"
  | "promo"
  | "settlements";

export function OwnerPanelView() {
  const { user, accountBadges, triggerCloudReload } = useAuth();
  const { pushToast } = useGameStore();
  const { isAr, dir, t } = useLanguage();
  const isOnline = useOnlineStatus();

  const [subview, setSubview] = useState<OwnerSubview>("hub");
  const [subviewDirty, setSubviewDirty] = useState(false);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);

  const [profiles, setProfiles] = useState<CloudProfileRow[]>([]);
  const [awardedSeasons, setAwardedSeasons] = useState<AwardedSeasonRow[]>([]);
  const [monthlySettlements, setMonthlySettlements] = useState<
    LeaderboardSettlementRow[]
  >([]);
  const [weeklySettlements, setWeeklySettlements] = useState<
    LeaderboardSettlementRow[]
  >([]);
  const [storeSettings, setStoreSettings] = useState<StoreSettings | null>(null);
  const [togglingStore, setTogglingStore] = useState(false);
  const [pendingOrdersCount, setPendingOrdersCount] = useState(0);
  const [firstTrialOpen, setFirstTrialOpen] = useState(true);
  const [togglingFirstTrial, setTogglingFirstTrial] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Confirm dialogs for high-impact Season Control actions
  const [confirmAction, setConfirmAction] = useState<
    "awardTop3" | "settleWeekly" | "settleMonthly" | null
  >(null);
  const [actionBusy, setActionBusy] = useState(false);

  const currentSeasonId = useMemo(() => getCurrentSeason().seasonId, []);
  const currentMonthId = useMemo(() => getUtcMonthPeriodId(), []);
  const currentSeasonAlreadyAwarded = awardedSeasons.some(
    (s) => s.season_id === currentSeasonId
  );

  const isOwner = accountBadges.role === "owner";

  const loadData = useCallback(async () => {
    if (!isOwner) return;
    if (!isOnline) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    const [pRes, aRes, ftOpen, sRes, stRes, oRes] = await Promise.all([
      fetchAllProfilesForOwner(),
      fetchAwardedSeasons(),
      fetchFirstTrialOpen(),
      fetchLeaderboardSettlements(),
      fetchStoreSettings(),
      rpcOwnerListTopUpOrders(),
    ]);
    if (pRes.error) setError(pRes.error);
    else setProfiles(pRes.rows);
    if (!aRes.error) setAwardedSeasons(aRes.rows);
    if (!sRes.error) {
      setMonthlySettlements(sRes.monthly);
      setWeeklySettlements(sRes.weekly);
    }
    if (stRes.settings) setStoreSettings(stRes.settings);
    if (!oRes.error) {
      setPendingOrdersCount(
        oRes.orders.filter((o) => o.status === "pending").length
      );
    }
    setFirstTrialOpen(ftOpen);
    setLoading(false);
  }, [isOwner, isOnline]);

  useEffect(() => {
    if (!isOwner) return;
    queueMicrotask(() => {
      void loadData();
    });
  }, [isOwner, loadData]);

  // Strict Owner-Only Access Gate
  if (!isOwner) {
    return (
      <section className="mx-auto flex max-w-md flex-col items-center justify-center rounded-2xl border border-border-subtle bg-surface p-10 text-center">
        <ShieldAlert className="h-10 w-10 text-danger" />
        <h1 className="mt-3 text-xl font-extrabold text-foreground">
          {t.ownerPanel.restrictedTitle}
        </h1>
        <p className="mt-1 max-w-sm text-xs text-text-secondary">
          {t.ownerPanel.restrictedBody}
        </p>
      </section>
    );
  }

  const requestBackToHub = () => {
    if (subviewDirty) {
      setConfirmDiscardOpen(true);
      return;
    }
    setSubview("hub");
  };

  const handleToggleStoreStatus = async () => {
    if (togglingStore || !storeSettings) return;
    const nextOpen = !storeSettings.is_store_open;
    setTogglingStore(true);
    const res = await rpcOwnerUpdateStoreSettings(
      storeSettings.instapay_link ?? "",
      nextOpen,
      {
        ...DEFAULT_STORE_PRICING,
        ...(storeSettings.pricing_config ?? {}),
      }
    );
    setTogglingStore(false);
    if (res.error || !res.settings) {
      pushToast({
        title: isAr ? "فشل تحديث حالة المتجر" : "Store Toggle Failed",
        description: res.error,
        tone: "warning",
      });
      return;
    }
    setStoreSettings(res.settings);
    pushToast({
      title: res.settings.is_store_open
        ? isAr
          ? "تم فتح المتجر"
          : "Store Opened"
        : isAr
        ? "تم إيقاف المتجر مؤقتًا"
        : "Store Paused",
      tone: "info",
    });
  };

  const handleUpdateBadges = async (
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
        title: isAr ? "فشل التحديث" : "Update Failed",
        description: res.error,
        tone: "warning",
      });
      return;
    }
    setProfiles((prev) =>
      prev.map((p) => (p.id === row.id ? res.profile! : p))
    );
    if (user && row.id === user.id) triggerCloudReload();
    pushToast({
      title: isAr ? `تم تحديث ${row.username}` : `Updated ${row.username}`,
      tone: "info",
    });
  };

  const handleToggleFirstTrialEvent = async () => {
    setTogglingFirstTrial(true);
    const res = await rpcOwnerSetFirstTrialOpen(!firstTrialOpen);
    setTogglingFirstTrial(false);
    if (res.error || res.isOpen === null) {
      pushToast({
        title: isAr ? "فشل التحديث" : "Update Failed",
        description: res.error,
        tone: "warning",
      });
      return;
    }
    setFirstTrialOpen(res.isOpen);
    pushToast({
      title: res.isOpen
        ? isAr
          ? "تم فتح هدية First Trial"
          : "First Trial Reopened"
        : isAr
        ? "تم إغلاق هدية First Trial"
        : "First Trial Closed",
      tone: "info",
    });
  };

  const handleForceReset = async (row: CloudProfileRow) => {
    setBusyId(row.id);
    const res = await rpcOwnerResetUser(row.id);
    setBusyId(null);
    if (res.error || !res.data) {
      pushToast({
        title: isAr ? "فشل إعادة الضبط" : "Reset Failed",
        description: res.error,
        tone: "warning",
      });
      return;
    }
    pushToast({
      title: isAr
        ? `تمت إعادة ضبط ${row.username}`
        : `Force Reset Complete: ${row.username}`,
      tone: "warning",
    });
    await loadData();
    if (user && row.id === user.id) triggerCloudReload();
  };

  const executeSeasonAction = async () => {
    if (!confirmAction) return;
    setActionBusy(true);
    if (confirmAction === "awardTop3") {
      const res = await rpcOwnerAwardSeasonTop3(currentSeasonId);
      setActionBusy(false);
      setConfirmAction(null);
      if (res.error || !res.data) {
        pushToast({
          title: isAr ? "فشل التتويج" : "Season Award Failed",
          description: res.error,
          tone: "warning",
        });
        return;
      }
      pushToast({
        title: `Crowned ${res.data.season_id} Top 3!`,
        description: res.data.winners
          .map((w) => `#${w.rank} ${w.username}`)
          .join(", "),
        tone: "level",
      });
      await loadData();
      triggerCloudReload();
      return;
    }

    if (confirmAction === "settleWeekly") {
      const res = await rpcSettleWeeklyLeaderboard(currentSeasonId);
      setActionBusy(false);
      setConfirmAction(null);
      if (!res.ok) {
        pushToast({
          title: "Weekly Settlement Failed",
          description: res.error,
          tone: "warning",
        });
        return;
      }
      pushToast({
        title: res.alreadySettled
          ? `Weekly ${res.seasonId} Already Settled`
          : `Settled Weekly ${res.seasonId}!`,
        tone: "level",
      });
      await loadData();
      triggerCloudReload();
      return;
    }

    const res = await rpcSettleMonthlyLeaderboard(currentMonthId);
    setActionBusy(false);
    setConfirmAction(null);
    if (!res.ok) {
      pushToast({
        title: "Monthly Settlement Failed",
        description: res.error,
        tone: "warning",
      });
      return;
    }
    pushToast({
      title: res.alreadySettled
        ? `Monthly ${res.monthId} Already Settled`
        : `Settled Monthly ${res.monthId}!`,
      tone: "level",
    });
    await loadData();
  };

  const storeIsOpen = storeSettings ? Boolean(storeSettings.is_store_open) : true;

  const subviewTitles: Record<Exclude<OwnerSubview, "hub">, string> = {
    orders: isAr ? "الطلبات" : "Orders",
    players: isAr ? "اللاعبون والهدايا" : "Players & Gifts",
    store: isAr ? "المتجر والأسعار" : "Store & Prices",
    promo: isAr ? "الأكواد الترويجية" : "Promo Codes",
    settlements: isAr ? "التسويات والسجل" : "Settlements & History",
  };

  const hubCards = [
    {
      id: "orders" as const,
      title: isAr ? "الطلبات" : "Orders",
      sub: isAr ? "مراجعة واعتماد المدفوعات" : "Review InstaPay orders",
      badge: pendingOrdersCount > 0 ? pendingOrdersCount : null,
      Icon: CreditCard,
    },
    {
      id: "players" as const,
      title: isAr ? "اللاعبون والهدايا" : "Players & Gifts",
      sub: isAr ? "الأدوار، الهدايا، First Trial" : "Roster, roles & gifts",
      badge: null,
      Icon: Users,
    },
    {
      id: "store" as const,
      title: isAr ? "المتجر والأسعار" : "Store & Prices",
      sub: isAr ? "الباقات، النقاط، الشخصيات" : "Passes, points & avatars",
      badge: null,
      Icon: Store,
    },
    {
      id: "promo" as const,
      title: isAr ? "الأكواد الترويجية" : "Promo Codes",
      sub: isAr ? "إنشاء وإدارة الأكواد" : "Create & manage codes",
      badge: null,
      Icon: Ticket,
    },
  ];

  return (
    <div className="mx-auto max-w-3xl space-y-4 animate-float-in">
      {/* Subview Navigation Bar */}
      {subview !== "hub" ? (
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={requestBackToHub}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border-subtle bg-surface px-3 text-xs font-bold text-text-secondary hover:border-accent-primary/50 hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
            <span>{isAr ? "لوحة المالك" : "Owner Panel"}</span>
          </button>
          <h1 className="truncate text-base font-extrabold text-foreground">
            {subviewTitles[subview]}
          </h1>
        </div>
      ) : (
        <header className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Crown className="h-5 w-5 text-accent-primary" />
            <h1 className="text-xl font-extrabold tracking-tight text-foreground sm:text-2xl">
              {isAr ? "لوحة المالك" : "Owner Panel"}
            </h1>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadData()}
            aria-label={t.common.refresh}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-border-subtle bg-surface text-text-secondary hover:border-accent-primary/60 hover:text-accent-primary disabled:opacity-50"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw className="h-4 w-4" />
            )}
          </button>
        </header>
      )}

      {/* Offline Notice Banner */}
      {!isOnline && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-accent-primary/40 bg-surface px-3.5 py-2.5 text-xs font-semibold text-accent-primary"
        >
          <ShieldAlert className="h-4 w-4 shrink-0" />
          <span>
            {isAr
              ? "أنت غير متصل بالإنترنت — تعديلات الإدارة والطلبات معطّلة مؤقتاً."
              : "You are offline — order approvals and store pricing mutations are disabled."}
          </span>
        </div>
      )}

      {/* MAIN HUB (ZERO forms, ZERO price inputs, ZERO walls of 0s) */}
      {subview === "hub" && (
        <div className="space-y-4">
          {/* Quick Status Card */}
          <section className="overflow-hidden rounded-2xl border border-border-subtle bg-surface">
            <div className="flex items-center justify-between gap-3 px-4 py-3.5">
              <div className="flex items-center gap-2.5">
                <span
                  className={`h-2.5 w-2.5 rounded-full ${
                    storeIsOpen ? "bg-accent-positive" : "bg-danger"
                  }`}
                />
                <span className="text-sm font-extrabold text-foreground">
                  {storeIsOpen
                    ? isAr
                      ? "المتجر مفتوح"
                      : "Store Open"
                    : isAr
                    ? "المتجر متوقف مؤقتًا"
                    : "Store Paused"}
                </span>
              </div>
              <button
                type="button"
                disabled={togglingStore || !storeSettings || !isOnline}
                onClick={() => void handleToggleStoreStatus()}
                className={`h-8 rounded-full border px-3.5 font-mono text-xs font-extrabold transition-colors disabled:opacity-50 ${
                  storeIsOpen
                    ? "border-accent-positive/45 bg-accent-positive/10 text-accent-positive"
                    : "border-danger/45 bg-danger/10 text-danger"
                }`}
              >
                {togglingStore ? "..." : storeIsOpen ? "ON" : "OFF"}
              </button>
            </div>

            {pendingOrdersCount > 0 && (
              <button
                type="button"
                onClick={() => setSubview("orders")}
                className="flex w-full items-center justify-between border-t border-border-subtle bg-background/60 px-4 py-2.5 text-xs font-bold text-accent-primary transition-colors hover:bg-surface-elevated"
              >
                <span>
                  {isAr
                    ? `${pendingOrdersCount} طلبات بانتظار المراجعة`
                    : `${pendingOrdersCount} pending orders awaiting review`}
                </span>
                <ChevronRight className="h-4 w-4 rtl:rotate-180" />
              </button>
            )}
          </section>

          {/* 2×2 Primary Management Cards */}
          <div className="grid grid-cols-2 gap-3">
            {hubCards.map(({ id, title, sub, badge, Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setSubviewDirty(false);
                  setSubview(id);
                }}
                className="relative flex min-h-[112px] flex-col justify-between rounded-2xl border border-border-subtle bg-surface p-4 text-start transition-colors hover:border-accent-primary/65 hover:bg-surface-elevated"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-border-subtle bg-background text-accent-primary">
                    <Icon className="h-4 w-4" />
                  </span>
                  {badge !== null && (
                    <span className="rounded-full bg-accent-primary px-2 py-0.5 font-mono text-xs font-extrabold text-background">
                      {badge}
                    </span>
                  )}
                </div>
                <div className="mt-3">
                  <h2 className="text-sm font-extrabold text-foreground">
                    {title}
                  </h2>
                  <p className="mt-0.5 text-xs text-text-secondary">{sub}</p>
                </div>
              </button>
            ))}
          </div>

          {/* Season Control Card */}
          <section className="space-y-3 rounded-2xl border border-border-subtle bg-surface p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Trophy className="h-4 w-4 text-accent-primary" />
                <h2 className="text-sm font-extrabold text-foreground">
                  {isAr ? "إدارة الموسم" : "Season Control"}
                </h2>
              </div>
              <span
                dir="ltr"
                className="rounded-full border border-border-subtle bg-background px-2.5 py-0.5 font-mono text-xs font-bold text-text-secondary"
              >
                {currentSeasonId}
              </span>
            </div>

            <div className="grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                disabled={currentSeasonAlreadyAwarded || loading || !isOnline}
                onClick={() => setConfirmAction("awardTop3")}
                className="h-10 rounded-xl bg-accent-primary px-4 text-xs font-extrabold text-background transition-opacity hover:opacity-90 disabled:opacity-45"
              >
                {currentSeasonAlreadyAwarded
                  ? t.ownerPanel.awardedBadge(currentSeasonId)
                  : isAr
                  ? "تتويج أفضل 3 لهذا الأسبوع"
                  : "Award Weekly Top 3"}
              </button>

              <button
                type="button"
                onClick={() => setSubview("settlements")}
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-border-subtle bg-background px-4 text-xs font-bold text-foreground hover:border-accent-primary/55"
              >
                <span>
                  {isAr ? "التسويات والسجل" : "Settlements & History"}
                </span>
                <ChevronRight className="h-4 w-4 rtl:rotate-180" />
              </button>
            </div>
          </section>
        </div>
      )}

      {/* Subviews */}
      {subview === "orders" && (
        <OwnerTopUpOrdersSection onPendingCountChange={setPendingOrdersCount} />
      )}

      {subview === "players" && (
        <OwnerPlayersAndGiftsSection
          profiles={profiles}
          loading={loading}
          error={error}
          firstTrialOpen={firstTrialOpen}
          togglingFirstTrial={togglingFirstTrial}
          busyId={busyId}
          currentUserId={user?.id}
          onToggleFirstTrialGlobal={() => void handleToggleFirstTrialEvent()}
          onUpdateBadges={(r, role, promo, top3, ft) =>
            void handleUpdateBadges(r, role, promo, top3, ft)
          }
          onForceReset={(r) => void handleForceReset(r)}
          onDirtyChange={setSubviewDirty}
        />
      )}

      {subview === "store" && (
        <OwnerStoreSettingsSection
          onDirtyChange={setSubviewDirty}
          onStoreStatusSaved={(open) =>
            setStoreSettings((prev) =>
              prev ? { ...prev, is_store_open: open } : prev
            )
          }
        />
      )}

      {subview === "promo" && (
        <OwnerPromoCodesSection onDirtyChange={setSubviewDirty} />
      )}

      {subview === "settlements" && (
        <div className="space-y-4">
          <section className="space-y-3 rounded-2xl border border-border-subtle bg-surface p-4">
            <h2 className="text-sm font-extrabold text-foreground">
              {isAr ? "تسوية المكافآت" : "Reward Settlements"}
            </h2>
            <p dir="ltr" className="text-start font-mono text-xs text-text-secondary">
              {currentSeasonId} · {currentMonthId}
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                disabled={!isOnline}
                onClick={() => setConfirmAction("settleWeekly")}
                className="h-10 rounded-xl border border-accent-primary/50 bg-accent-primary/10 px-4 text-xs font-bold text-accent-primary hover:bg-accent-primary/20 disabled:opacity-45"
              >
                {t.leaderboard.settleWeeklyBtn}
              </button>
              <button
                type="button"
                disabled={!isOnline}
                onClick={() => setConfirmAction("settleMonthly")}
                className="h-10 rounded-xl border border-border-subtle bg-background px-4 text-xs font-bold text-foreground hover:border-accent-primary/60 disabled:opacity-45"
              >
                {t.leaderboard.settleMonthlyBtn}
              </button>
            </div>
          </section>

          {(weeklySettlements.length > 0 || monthlySettlements.length > 0) && (
            <section className="space-y-2.5 rounded-2xl border border-border-subtle bg-surface p-4">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-text-secondary">
                {t.leaderboard.settlementHistoryTitle}
              </h3>
              <div className="grid gap-2 sm:grid-cols-2">
                {[...monthlySettlements, ...weeklySettlements]
                  .slice(0, 12)
                  .map((s) => (
                    <div
                      key={`${s.board_type}-${s.period_id}`}
                      className="flex items-center justify-between rounded-xl border border-border-subtle bg-background px-3 py-2 text-xs"
                    >
                      <span dir="ltr" className="font-mono font-bold text-foreground">
                        {s.period_id}
                      </span>
                      <span className="font-mono text-xs font-bold text-accent-positive">
                        {t.leaderboard.settledRewardsCount(s.rewarded_count)}
                      </span>
                    </div>
                  ))}
              </div>
            </section>
          )}

          {awardedSeasons.length > 0 && (
            <section className="space-y-2.5 rounded-2xl border border-border-subtle bg-surface p-4">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-text-secondary">
                {t.ownerPanel.awardedHistoryTitle}
              </h3>
              <div className="grid gap-2 sm:grid-cols-2">
                {awardedSeasons.map((s) => (
                  <div
                    key={s.season_id}
                    className="rounded-xl border border-border-subtle bg-background px-3 py-2 text-xs"
                  >
                    <p dir="ltr" className="font-mono font-bold text-accent-primary">
                      {s.season_id}
                    </p>
                    <p className="mt-0.5 text-xs text-text-secondary">
                      {s.winners.map((w) => `#${w.rank} ${w.username}`).join(" · ")}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* Confirmation Modal for Season Control */}
      {confirmAction &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="safe-modal-pad fixed inset-0 z-[105] flex items-center justify-center bg-background/90 p-4"
            role="dialog"
            aria-modal="true"
            dir={dir}
            onClick={() => setConfirmAction(null)}
          >
            <div
              className="w-full max-w-sm space-y-4 rounded-2xl border border-border-subtle bg-surface p-5 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className="text-base font-extrabold text-foreground">
                {confirmAction === "awardTop3"
                  ? isAr
                    ? `تأكيد تتويج Top 3 (${currentSeasonId})`
                    : `Award Top 3 (${currentSeasonId})`
                  : confirmAction === "settleWeekly"
                  ? isAr
                    ? `تأكيد تسوية الأسبوع (${currentSeasonId})`
                    : `Settle Weekly (${currentSeasonId})`
                  : isAr
                  ? `تأكيد تسوية الشهر (${currentMonthId})`
                  : `Settle Monthly (${currentMonthId})`}
              </h3>
              <p className="text-xs leading-relaxed text-text-secondary">
                {isAr
                  ? "يرجى التأكد قبل تنفيذ هذا الإجراء الحساس على بيانات الموسم الحالية."
                  : "Please confirm before running this season operation on live period data."}
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmAction(null)}
                  className="h-10 rounded-xl border border-border-subtle bg-background text-xs font-bold text-text-secondary"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => void executeSeasonAction()}
                  className="h-10 rounded-xl bg-accent-primary text-xs font-extrabold text-background disabled:opacity-50"
                >
                  {actionBusy ? "..." : t.common.confirm}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Unsaved Changes Guard */}
      {confirmDiscardOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="safe-modal-pad fixed inset-0 z-[105] flex items-center justify-center bg-background/90 p-4"
            role="dialog"
            aria-modal="true"
            dir={dir}
            onClick={() => setConfirmDiscardOpen(false)}
          >
            <div
              className="w-full max-w-sm space-y-4 rounded-2xl border border-border-subtle bg-surface p-5 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className="text-base font-extrabold text-foreground">
                {isAr ? "تجاهل التغييرات غير المحفوظة؟" : "Discard unsaved changes?"}
              </h3>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDiscardOpen(false)}
                  className="h-10 rounded-xl border border-border-subtle bg-background text-xs font-bold text-text-secondary"
                >
                  {isAr ? "البقاء" : "Stay"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDiscardOpen(false);
                    setSubviewDirty(false);
                    setSubview("hub");
                  }}
                  className="h-10 rounded-xl bg-danger text-xs font-extrabold text-white"
                >
                  {isAr ? "تجاهل" : "Discard"}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
