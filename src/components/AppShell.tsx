"use client";

import { Oasis } from "./oasis/Oasis";
import { usePendingAchievements, RewardDot } from "./oasis/Rewards";
import { FocusPointsIcon } from "@/components/FocusPointsIcon";
import { useCallback, useEffect, useRef, useState } from "react";
import { Capacitor } from "@capacitor/core";
import {
  Bell,
  ChartNoAxesColumn,
  BookOpen,
  Cloud,
  CloudOff,
  Crown,
  Download,
  Gift,
  HelpCircle,
  Home,
  Loader2,
  LogIn,
  LogOut,
  Shield,
  Store,
  Trophy,
  User,
} from "lucide-react";
import { useStudyTour } from "./guide/Journey";
import { journeyCopy } from "@/lib/i18n";
import { loadPersistedTimerSession } from "@/lib/timer-persistence";
import { useStudyHub } from "@/store/useStudyHubStore";
import { getActiveStorageOwner } from "@/lib/storage";
import { AccountSettings } from "./auth/AccountSettings";
import { AuthModal } from "@/components/auth/AuthModal";
import { FocusPointsModal } from "@/components/dashboard/FocusPointsModal";
import {
  OnboardingGuideModal,
  type GuideModalMode,
} from "@/components/guide/OnboardingGuideModal";
import { InboxModal } from "@/components/inbox/InboxModal";
import { ToastStack } from "@/components/ToastStack";
import { UpdatePromptModal } from "@/components/UpdatePromptModal";
import { ViewBoundary } from "./ViewBoundary";
import { useWisdomScope } from "@/hooks/useWisdom";
import { DashboardView } from "@/components/views/DashboardView";
import { LeaderboardView } from "@/components/views/LeaderboardView";
import { OwnerPanelView } from "@/components/views/OwnerPanelView";
import {
  SeasonCratesView,
  type SeasonsDeepLinkTarget,
} from "@/components/views/SeasonCratesView";
import { StreakHistoryView } from "@/components/views/StreakHistoryView";
import { StudyHubView } from "@/components/views/StudyHubView";
import {
  TopUpView,
  type StoreDeepLinkTarget,
} from "@/components/views/TopUpView";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { toRoman } from "@/lib/rarity";
import { DAILY_GENERAL_EXP_CAP } from "@/lib/rpg-engine";
import { useAuth } from "@/store/useAuthStore";
import { useGameStore } from "@/store/useGameStore";
import { useInbox } from "@/store/useInboxStore";
import { useLanguage } from "@/store/useLanguageStore";
import type { NavView } from "@/types/game";

export const ANDROID_APK_DOWNLOAD_URL =
  "https://github.com/ryoudacroom-droid/levelia-focus/releases/latest/download/Levelia-Focus.apk";

import {TourContext,useLiveTour,Coach} from "./guide/LiveTour";
export function AppShell() {
  const [activeView, setActiveView] = useState<NavView>("dashboard");
  const [guideModalMode, setGuideModalMode] =
    useState<GuideModalMode>("closed");
  const [isPointsModalOpen, setIsPointsModalOpen] = useState(false);
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const [isNativeApp, setIsNativeApp] = useState(false);
  const [seasonsTarget, setSeasonsTarget] =
    useState<SeasonsDeepLinkTarget | null>(null);
  const [storeTarget, setStoreTarget] = useState<StoreDeepLinkTarget | null>(
    null,
  );
  const [studyFocusMode, setStudyFocusMode] = useState(false);
  const isInStudyFocus = activeView === "study-hub" && studyFocusMode;
  const [replay, setReplay] = useState(false);
  const [settings, setSettings] = useState(false);
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator) ||
        location.hostname !== "levelia-focus.pages.dev") return;
    void navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" })
      .catch(() => { /* Browsing still works when offline storage is unavailable. */ });
  }, []);
  const [sessionBusy, setSessionBusy] = useState(false);
  const profileMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    queueMicrotask(() => {
      setIsNativeApp(Capacitor.isNativePlatform());
    });
  }, []);

  const { isHubHydrated } = useStudyHub();
  const { state, isHydrated, todayLog } = useGameStore();
  const { unclaimedCount, openInbox, isInboxOpen } = useInbox();
  const { lang, setLang, t } = useLanguage();
  const isOnline = useOnlineStatus();
  const {
    mode,
    recoveryUid,
    user,
    authUsername,
    syncStatus,
    syncError,
    accountBadges,
    isAuthModalOpen,
    openAuthModal,
    signOut,
    triggerManualSync,
  } = useAuth();

  const navigateToSeasons = useCallback(
    (section: "exclusive" | "titles" | "frames") => {
      setSeasonsTarget({ section, nonce: Date.now() });
      setActiveView("season-crates");
    },
    [],
  );

  const navigateToStore = useCallback(
    (section: "treasury", focus?: "passes" | "points") => {
      setStoreTarget({ section, focus, nonce: Date.now() });
      setActiveView("top-up");
    },
    [],
  );

  // Close profile dropdown on outside click or Escape
  useEffect(() => {
    if (!isProfileMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (
        profileMenuRef.current &&
        !profileMenuRef.current.contains(e.target as Node)
      ) {
        setIsProfileMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsProfileMenuOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [isProfileMenuOpen]);

  const primaryNavItems: Array<{
    id: NavView;
    label: string;
    shortLabel: string;
    Icon: typeof Home;
  }> = [
    {
      id: "top-up",
      label: t.nav.topUp,
      shortLabel: t.nav.topUpShort,
      Icon: Store,
    },
    {
      id: "study-hub",
      label: t.nav.studyHub,
      shortLabel: t.nav.studyHubShort,
      Icon: BookOpen,
    },
    {
      id: "dashboard",
      label: t.nav.dashboard,
      shortLabel: t.nav.dashboardShort,
      Icon: Home,
    },
    {
      id: "season-crates",
      label: t.nav.seasonCrates,
      shortLabel: t.nav.seasonCratesShort,
      Icon: Gift,
    },
    {
      id: "leaderboard",
      label: t.nav.leaderboard,
      shortLabel: t.nav.leaderboardShort,
      Icon: Trophy,
    },
  ];

  const c = journeyCopy[lang],
    j = state.journey;
  useEffect(() => {
    if (isHydrated && sessionStorage.getItem("levelia_deleted")) {
      sessionStorage.removeItem("levelia_deleted");
      window.alert(c.deleted);
    }
  }, [c, isHydrated]);
  const hub = activeView === "study-hub";
  const ready =
    isHydrated &&
    isHubHydrated &&
    mode !== "loading" &&
    getActiveStorageOwner() === (user?.id ?? "guest");
  useWisdomScope(ready ? user?.id ?? "guest" : "", sessionBusy);
  const recovery =
    mode !== "loading" &&
    typeof window !== "undefined" &&
    new URLSearchParams(location.search).get("resetPassword") === "1";
  const [dismissed, dismiss] = useState("");
  const reminderKey = "levelia_secure_" + user?.id;
  const guideReady =
    !recovery &&
    ready &&
    !sessionBusy &&
    !loadPersistedTimerSession() &&
    !isAuthModalOpen &&
    guideModalMode === "closed" &&
    !settings;
  const canGuide=guideReady&&!isInStudyFocus;
  const study=useStudyTour(guideReady && hub && !isInboxOpen && !isPointsModalOpen, ready, isProfileMenuOpen);
  const tour=useLiveTour(canGuide&&activeView==="dashboard",replay&&!hub,()=>setReplay(false),()=>setReplay(true));
  const guide=hub&&(study.active||(!study.completed&&j?.paused!=="study"&&!study.safe));
  const prompt =
    canGuide &&
    !guide && !tour.step &&
    user &&
    (!user.email_confirmed_at || user.email?.endsWith("@leveliafocus.app")) &&
    dismissed !== reminderKey &&
    !localStorage.getItem(reminderKey);
  useEffect(() => {
    function odds() {
      setSeasonsTarget({ section: "odds", nonce: Date.now() });
      setActiveView("season-crates");
    }
    window.addEventListener("levelia-odds", odds);
    return () => window.removeEventListener("levelia-odds", odds);
  }, []);

  const isOwner = mode === "authenticated" && accountBadges.role === "owner";

  const sidebarNavItems: Array<{
    id: NavView;
    label: string;
    shortLabel: string;
    Icon: typeof Home;
  }> = [
    ...primaryNavItems,
    { id: "streak-history", label: lang === "ar" ? "الإحصائيات" : "Statistics", shortLabel: t.nav.streakHistoryShort, Icon: ChartNoAxesColumn },
    ...(isOwner
      ? [
          {
            id: "owner-panel" as NavView,
            label: t.nav.ownerPanel,
            shortLabel: t.nav.ownerPanelShort,
            Icon: Crown,
          },
        ]
      : []),
  ];

  const achievements = usePendingAchievements();
  const crateCount = state.unopenedCrates.length;
  const focusPoints = Math.max(0, Math.floor(state.focusPoints ?? 0));
  const activeNavMeta = sidebarNavItems.find((item) => item.id === activeView);

  const syncMeta = (() => {
    if (mode !== "authenticated" || syncStatus === "local") {
      return {
        label: t.nav.localMode,
        short: t.nav.localShort,
        cls: "border-border-subtle bg-surface-elevated text-text-secondary",
        Icon: CloudOff,
        spin: false,
      };
    }
    if (syncStatus === "syncing" || syncStatus === "loading") {
      return {
        label: syncStatus === "loading" ? t.nav.loading : t.nav.syncing,
        short: t.nav.syncingShort,
        cls: "border-accent-primary/40 bg-accent-primary/10 text-accent-primary",
        Icon: Loader2,
        spin: true,
      };
    }
    if (syncStatus === "offline") {
      return {
        label: t.nav.offlinePending,
        short: t.nav.offlineShort,
        cls: "border-accent-primary/40 bg-accent-primary/10 text-accent-primary",
        Icon: CloudOff,
        spin: false,
      };
    }
    if (syncStatus === "error") {
      return {
        label: t.nav.syncError,
        short: t.nav.errorShort,
        cls: "border-rose-500/40 bg-rose-500/10 text-rose-300",
        Icon: CloudOff,
        spin: false,
      };
    }
    return {
      label: t.nav.synced,
      short: t.nav.syncedShort,
      cls: "border-accent-positive/35 bg-accent-positive/10 text-accent-positive",
      Icon: Cloud,
      spin: false,
    };
  })();

  const SyncIcon = syncMeta.Icon;

  const renderHeaderControls = () => (
    <div className="header-actions flex items-center gap-2">
      {canGuide && activeView==="dashboard" && !tour.active && tour.step!=="intro" && <button type="button" aria-label={tour.copy("chapters")} onClick={tour.open} className="size-9 rounded-full border border-border-subtle text-accent-primary">?</button>}
      {canGuide&&hub&&study.safe&&!study.active&&<button type="button" className="size-9 rounded-full border border-border-subtle text-accent-primary" aria-label={tour.copy("chapters")} onClick={study.open}>?</button>}
      {/* Focus Points pill */}
      <button
        type="button"
        data-tutorial-id="fp" onClick={() => setIsPointsModalOpen(true)}
        aria-label={`Focus Points: ${focusPoints.toLocaleString(lang === "ar" ? "ar-EG" : "en-US")}`}
        className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border-subtle bg-surface px-3 font-mono text-xs font-bold text-foreground transition-colors hover:bg-surface-elevated"
      >
        <FocusPointsIcon className="h-3.5 w-3.5 text-accent-primary" />
        <span dir="ltr">{focusPoints.toLocaleString(lang === "ar" ? "ar-EG" : "en-US")}</span>
      </button>

      {/* Inbox / Rewards Notification Bell */}
      <button
        type="button"
        data-tutorial-id="inbox" onClick={openInbox}
        aria-label={t.inbox.headerAria}
        title={t.inbox.headerBtn}
        className="relative flex h-9 w-9 items-center justify-center rounded-full border border-border-subtle bg-surface text-text-secondary transition-colors hover:bg-surface-elevated hover:text-foreground"
      >
        <Bell className="h-4 w-4" />
        {unclaimedCount > 0 && <RewardDot />}
      </button>
    </div>
  );

  const account = (
    <div data-host="" className="oasis-account">
      {mode !== "authenticated" && (
        <button type="button" className="oasis-link" onClick={() => openAuthModal("signin")}>
          <LogIn size={20}/>{t.auth.signIn}
        </button>
      )}
      {/* Compact Profile / Menu Dropdown */}
      <div className="relative" ref={profileMenuRef}>
        <button
          type="button"
          onClick={() => setIsProfileMenuOpen((v) => !v)}
          aria-expanded={isProfileMenuOpen}
          aria-haspopup="menu"
          data-tutorial-id="account"
          className="oasis-link"
        >
          <User size={20} />{lang === "ar" ? "الحساب واللغة" : "Account & language"}
        </button>

        {isProfileMenuOpen && (
          <div
            role="menu"
            className="w-full rounded-2xl border border-border-subtle bg-surface p-2 shadow-xl"
          >
            {/* Account Header */}
            <div className="border-b border-border-subtle px-2.5 pb-2.5 pt-1">
              <p className="truncate text-xs font-bold text-foreground">
                {mode === "authenticated"
                  ? state.profile.username?.trim() || authUsername
                  : t.common.guest}
              </p>
              <p className="mt-0.5 text-xs text-text-muted" dir="ltr">
                {mode === "authenticated"
                  ? `@${authUsername}`
                  : t.nav.localMode}
              </p>
            </div>

            {/* Language Switcher */}
            <div className="flex items-center justify-between px-2.5 py-2">
              <span className="text-xs font-medium text-text-secondary">
                {lang === "ar" ? "اللغة" : "Language"}
              </span>
              <div
                role="group"
                aria-label={t.nav.langToggleAria}
                className="inline-flex items-center rounded-lg border border-border-subtle bg-background p-0.5"
              >
                <button
                  type="button"
                  onClick={() => setLang("en")}
                  aria-pressed={lang === "en"}
                  className={`rounded-md px-2 py-1 text-xs font-bold transition-colors ${
                    lang === "en"
                      ? "bg-accent-primary text-background"
                      : "text-text-secondary hover:text-foreground"
                  }`}
                >
                  EN
                </button>
                <button
                  type="button"
                  onClick={() => setLang("ar")}
                  aria-pressed={lang === "ar"}
                  className={`rounded-md px-2 py-1 text-xs font-bold transition-colors ${
                    lang === "ar"
                      ? "bg-accent-primary text-background"
                      : "text-text-secondary hover:text-foreground"
                  }`}
                >
                  عربي
                </button>
              </div>
            </div>

            {mode === "authenticated" && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setIsProfileMenuOpen(false);
                  triggerManualSync();
                }}
                title={syncError ?? t.nav.clickToSync}
                className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-xs font-medium text-foreground transition-colors hover:bg-surface-elevated"
              >
                <span className="flex items-center gap-2">
                  <SyncIcon
                    className={`h-3.5 w-3.5 ${
                      syncMeta.spin ? "animate-spin" : ""
                    }`}
                  />
                  {t.nav.clickToSync}
                </span>
                <span
                  className={`rounded-full border px-2 py-0.5 font-mono text-xs font-bold ${syncMeta.cls}`}
                >
                  {syncMeta.short}
                </span>
              </button>
            )}

            <button
              className="p-2 text-sm"
              onClick={() => {
                setIsProfileMenuOpen(false);
                setSettings(true);
              }}
            >
              {c.settings}
            </button>
            {(hub || activeView === "dashboard") && (
              <button
                className="block p-2 text-sm"
                onClick={() => {
                  setIsProfileMenuOpen(false);
                  if(hub)study.open();else tour.open();
                }}
              >
                ?{" "}
                {hub && !study.completed
                  ? c.resume
                  : c.replay}
              </button>
            )}
            {/* Help / Guide */}
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setIsProfileMenuOpen(false);
                setGuideModalMode("guide");
              }}
              className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-medium text-foreground transition-colors hover:bg-surface-elevated"
            >
              <HelpCircle className="h-3.5 w-3.5 text-text-secondary" />
              {t.common.guide}
            </button>

            {/* Android APK Download (web only) */}
            {!isNativeApp && (
              <a
                href={ANDROID_APK_DOWNLOAD_URL}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setIsProfileMenuOpen(false)}
                className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-medium text-accent-positive transition-colors hover:bg-surface-elevated"
              >
                <Download className="h-3.5 w-3.5" />
                {t.nav.downloadAndroidApk}
              </a>
            )}

            <div className="my-1 border-t border-border-subtle" />

            {/* Auth Action */}
            {mode === "authenticated" && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setIsProfileMenuOpen(false);
                  void signOut();
                }}
                className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-semibold text-danger transition-colors hover:bg-surface-elevated"
              >
                <LogOut className="h-3.5 w-3.5 rtl:rotate-180" />
                {t.nav.signOut}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <TourContext.Provider value={tour}>
      <Oasis home={activeView === "dashboard"} ranks={activeView === "leaderboard"}
        account={account} achievements={achievements} hasRewards={unclaimedCount > 0 || crateCount > 0 || achievements.length > 0}
        goRanks={() => setActiveView("leaderboard")}
        immersive={isInStudyFocus} studyBalance={study.active && study.target === "fp"}
        goHome={() => setActiveView("dashboard")}
        goStats={() => setActiveView("streak-history")}
        menu={<>
          {renderHeaderControls()}
          {sidebarNavItems.filter(item => item.id !== "dashboard" && item.id !== "leaderboard").map(({id, label, Icon}) => (
            <button key={id} className="oasis-link" data-tutorial-id={id === "streak-history" ? "history" : id}
              aria-current={activeView === id ? "page" : undefined}
              onClick={() => { setActiveView(id); window.scrollTo(0, 0); }}>
              <Icon size={20}/>{label}
              {id === "season-crates" && crateCount > 0 && <b>{crateCount}<RewardDot /></b>}
            </button>
          ))}
          {/* Compact Status Footer */}
          <div className="border-t border-border-subtle p-4">
            <div className="rounded-xl border border-border-subtle bg-surface p-3">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 font-semibold text-foreground">
                  <Shield className="h-3.5 w-3.5 text-accent-primary" />
                  <span dir="ltr">Lv. {state.general.level}</span>
                </span>
                {state.general.boost > 0 && (
                  <span className="inline-flex items-center gap-0.5 font-mono text-xs font-bold text-accent-primary">
                    <Crown className="h-3 w-3" />
                    {toRoman(state.general.boost)}
                  </span>
                )}
                <span className="font-mono text-text-secondary" dir="ltr">
                  SZN {state.season.level}
                </span>
              </div>
              <div className="mt-2.5 flex items-center justify-between font-mono text-xs text-text-muted">
                <span>{t.nav.dailyCap}</span>
                <span dir="ltr" className="text-text-secondary">
                  {todayLog.generalExpEarned}/{DAILY_GENERAL_EXP_CAP}
                </span>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-border-subtle">
                <div
                  className="h-full rounded-full bg-accent-primary transition-all duration-300"
                  style={{
                    width: `${Math.min(
                      100,
                      (todayLog.generalExpEarned / DAILY_GENERAL_EXP_CAP) * 100,
                    )}%`,
                  }}
                />
              </div>
            </div>
          </div>
        </>}>
        {/* Subtle Offline Mode Pill (safe-area aware so it never overlaps Android status bar) */}
        {!isOnline && (
          <div
            data-offline-banner=""
            className={`flex justify-center border-b border-border-subtle bg-background px-4 pb-1.5 ${
              isInStudyFocus
                ? "pt-[max(0.5rem,env(safe-area-inset-top))]"
                : "pt-1.5"
            }`}
          >
            <div
              role="status"
              aria-live="polite"
              className="inline-flex items-center gap-2 rounded-full border border-accent-primary/40 bg-surface px-3 py-1 text-xs font-semibold text-accent-primary"
            >
              <span
                className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent-primary"
                aria-hidden="true"
              />
              <span>
                {lang === "ar"
                  ? "وضع الأوفلاين · محفوظ محلياً"
                  : "Offline Mode · Saved locally"}
              </span>
            </div>
          </div>
        )}

        {/* Main Content Area */}
        <div className={activeView === "dashboard" || isInStudyFocus ? "" : "oasis-page"}>
          <div className={activeView === "dashboard" || isInStudyFocus ? "" : "mx-auto max-w-5xl"}>
            {!ready && (syncStatus === "error" || syncStatus === "offline") ? (
              <div className="space-y-3 p-4">
                <p>{c.failed}</p>
                <button
                  className="rounded-xl bg-surface-elevated p-3"
                  onClick={triggerManualSync}
                >
                  {c.retry}
                </button>
                <button className="p-3" onClick={() => void signOut()}>
                  {t.auth.continueGuest}
                </button>
              </div>
            ) : !ready ? (
              <div className="space-y-4">
                <div className="rpg-panel h-72 animate-pulse rounded-2xl" />
                <div className="grid gap-4 lg:grid-cols-12">
                  <div className="rpg-panel h-96 animate-pulse rounded-2xl lg:col-span-7" />
                  <div className="rpg-panel h-96 animate-pulse rounded-2xl lg:col-span-5" />
                </div>
              </div>
            ) : (
              <>
                {(activeView === "dashboard" || sessionBusy) && (
                  <div hidden={activeView !== "dashboard"}>
                    <ViewBoundary lang={lang}>
                  <DashboardView
                    onBusy={setSessionBusy}
                    visible={activeView === "dashboard"}
                    onOpenSeasons={navigateToSeasons}
                    onOpenStore={navigateToStore}
                    onOpenOwnerPanel={() => setActiveView("owner-panel")}
                  />
                    </ViewBoundary>
                  </div>
                )}
                {activeView !== "dashboard" && <div data-host="" className={isInStudyFocus ? "oasis-study-focus bg-background text-foreground" : "oasis-surface"}>
                  {!isInStudyFocus && activeView !== "leaderboard" && <h1 className={activeView === "streak-history" || activeView === "season-crates" ? "oasis-heading" : "oasis-heading hidden lg:block"}>{activeNavMeta?.label}</h1>}
                  <ViewBoundary key={activeView} lang={lang}>
                {activeView === "study-hub" && (
                  <StudyHubView study={study}
                    onNavigate={setActiveView}
                    onFocusModeChange={setStudyFocusMode}
                  />
                )}
                {activeView === "season-crates" && (
                  <SeasonCratesView
                    onNavigate={setActiveView}
                    onOpenStore={navigateToStore}
                    initialTarget={seasonsTarget}
                    onConsumeTarget={() => setSeasonsTarget(null)}
                  />
                )}
                {activeView === "top-up" && (
                  <TopUpView initialTarget={storeTarget} />
                )}
                {activeView === "leaderboard" && (
                  <LeaderboardView onNavigate={setActiveView} />
                )}
                {activeView === "streak-history" && <StreakHistoryView />}
                {activeView === "owner-panel" && isOwner && <OwnerPanelView />}
                  </ViewBoundary>
                </div>}
              </>
            )}
          </div>
        </div>
      </Oasis>

      {/* Global Modals & Toasts */}
      {recovery ? (
        <AccountSettings
          recovery
          valid={!!user && user.id === recoveryUid}
          exit={() => location.replace("/")}
        />
      ) : settings ? (
        <AccountSettings exit={() => setSettings(false)} />
      ) : prompt ? (
        <AccountSettings
          prompt
          exit={() => {
            localStorage.setItem(reminderKey, "1");
            dismiss(reminderKey);
          }}
        />
      ) : (
        <AuthModal />
      )}
      <InboxModal />
      {isPointsModalOpen && (
        <FocusPointsModal
          open={isPointsModalOpen}
          onClose={() => setIsPointsModalOpen(false)}
        />
      )}
      <OnboardingGuideModal
        mode={guideModalMode}
        onClose={() => setGuideModalMode("closed")}
        onSwitchMode={setGuideModalMode}
      />

      {canGuide && !guide && !prompt && !tour.step && <UpdatePromptModal />}
<Coach study={study.active?study:undefined}/>
      <ToastStack />
    </TourContext.Provider>
  );
}
