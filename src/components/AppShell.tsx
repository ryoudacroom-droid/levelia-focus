"use client";

import { FocusPointsIcon } from "@/components/FocusPointsIcon";
import { useCallback, useEffect, useRef, useState } from "react";
import { Capacitor } from "@capacitor/core";
import {
  Bell,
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

  // Exact 5 primary tabs in required left-to-right order (Home centered)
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

  const renderBrand = (showWordmark = true) => (
    <button
      type="button"
      onClick={() => setActiveView("dashboard")}
      className="flex items-center gap-2.5 text-start transition-opacity hover:opacity-90"
      aria-label="Levelia Focus Home"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/levelia-focus.svg"
        alt="Levelia Focus"
        className="h-8 w-auto shrink-0 sm:h-9"
      />
      {showWordmark && (
        <span className="brand-wordmark flex flex-col leading-none">
          <span className="text-[15px] font-extrabold tracking-tight text-foreground leading-tight sm:text-base">
            Levelia
          </span>
          <span className="text-xs font-bold uppercase tracking-[0.18em] text-accent-primary sm:text-xs">
            FOCUS
          </span>
        </span>
      )}
    </button>
  );

  const renderHeaderControls = () => (
    <div className="header-actions flex items-center gap-2">
      {canGuide && activeView==="dashboard" && !tour.active && tour.step!=="intro" && <button type="button" aria-label={tour.copy("chapters")} onClick={tour.open} className="size-9 rounded-full border border-border-subtle text-accent-primary">?</button>}
      {canGuide&&hub&&study.safe&&!study.active&&<button type="button" className="size-9 rounded-full border border-border-subtle text-accent-primary" aria-label={tour.copy("chapters")} onClick={study.open}>?</button>}
      {/* Focus Points pill */}
      <button
        type="button"
        data-tutorial-id="fp" onClick={() => setIsPointsModalOpen(true)}
        aria-label={`Focus Points: ${focusPoints.toLocaleString()}`}
        className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border-subtle bg-surface px-3 font-mono text-xs font-bold text-foreground transition-colors hover:bg-surface-elevated"
      >
        <FocusPointsIcon className="h-3.5 w-3.5 text-accent-primary" />
        <span dir="ltr">{focusPoints.toLocaleString()}</span>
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
        {unclaimedCount > 0 && (
          <span
            className="absolute end-1.5 top-1.5 h-2 w-2 rounded-full bg-accent-primary"
            aria-hidden="true"
          />
        )}
      </button>

      {/* Compact Profile / Menu Dropdown */}
      <div className="relative" ref={profileMenuRef}>
        <button
          type="button"
          onClick={() => setIsProfileMenuOpen((v) => !v)}
          aria-expanded={isProfileMenuOpen}
          aria-haspopup="menu"
          data-tutorial-id="account" aria-label={c.settings}
          className={`flex h-9 w-9 items-center justify-center rounded-full border bg-surface text-foreground transition-colors hover:bg-surface-elevated ${
            isProfileMenuOpen ? "border-accent-primary" : "border-border-subtle"
          }`}
        >
          <User className="h-4 w-4 text-text-secondary" />
        </button>

        {isProfileMenuOpen && (
          <div
            role="menu"
            className="absolute end-0 top-11 z-50 w-60 rounded-2xl border border-border-subtle bg-surface p-2 shadow-xl"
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

            {/* Cloud Sync Status */}
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setIsProfileMenuOpen(false);
                if (mode === "authenticated") {
                  triggerManualSync();
                } else {
                  openAuthModal("signin");
                }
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
                {mode === "authenticated" ? t.nav.clickToSync : t.nav.localMode}
              </span>
              <span
                className={`rounded-full border px-2 py-0.5 font-mono text-xs font-bold ${syncMeta.cls}`}
              >
                {syncMeta.short}
              </span>
            </button>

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
            {mode === "authenticated" ? (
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
            ) : (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setIsProfileMenuOpen(false);
                  openAuthModal("signin");
                }}
                className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-bold text-accent-primary transition-colors hover:bg-surface-elevated"
              >
                <LogIn className="h-3.5 w-3.5 rtl:rotate-180" />
                {t.nav.signInSync}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <TourContext.Provider value={tour}><div className="min-h-screen bg-background text-foreground lg:flex">
      {/* Desktop Sidebar (Matte Carbon & Warm Amber) */}
      {!isInStudyFocus && (
        <aside className="hidden lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-64 lg:shrink-0 lg:flex-col lg:border-e lg:border-border-subtle lg:bg-background">
          <div className="flex h-16 items-center border-b border-border-subtle px-5">
            {renderBrand(true)}
          </div>

          <nav className="flex-1 space-y-1 p-3" aria-label={t.nav.dashboard}>
            {sidebarNavItems.map(({ id, label, Icon }) => {
              const active = activeView === id;
              const showCrateBadge = id === "season-crates" && crateCount > 0;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveView(id)}
                  data-tutorial-id={id} aria-current={active ? "page" : undefined}
                  className={`group flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-base font-bold transition-colors ${
                    active
                      ? "border border-accent-primary/35 bg-surface-elevated text-accent-primary"
                      : "border border-transparent text-text-secondary hover:bg-surface hover:text-foreground"
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <Icon
                      className={`h-4 w-4 transition-colors ${
                        active
                          ? "text-accent-primary"
                          : "text-text-muted group-hover:text-foreground"
                      }`}
                    />
                    {label}
                  </span>
                  {showCrateBadge && (
                    <span className="rounded-full bg-accent-primary px-2 py-0.5 font-mono text-xs font-extrabold text-background">
                      {crateCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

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
        </aside>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Minimal Top Header Bar (Mobile & Desktop) */}
        {!isInStudyFocus && (
          <header className="app-header sticky top-0 z-30 flex items-center justify-between border-b border-border-subtle bg-background px-4 pb-2.5 pt-[max(0.75rem,env(safe-area-inset-top))] lg:h-16 lg:px-8 lg:py-0">
            <div className="flex items-center gap-3">
              <div className="lg:hidden">{renderBrand(true)}</div>
              <p className="hidden text-xl font-extrabold tracking-tight text-foreground lg:block">
                {activeView === "streak-history"
                  ? t.nav.streakHistory
                  : (activeNavMeta?.label ?? t.nav.dashboard)}
              </p>
            </div>
            {renderHeaderControls()}
          </header>
        )}

        {/* Subtle Offline Mode Pill (safe-area aware so it never overlaps Android status bar) */}
        {!isOnline && (
          <div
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
        <main
          className={
            isInStudyFocus
              ? "min-w-0 flex-1"
              : "min-w-0 flex-1 px-4 pb-[calc(5.25rem+env(safe-area-inset-bottom))] pt-4 sm:px-6 lg:px-8 lg:pb-10 lg:pt-6"
          }
        >
          <div className={isInStudyFocus ? "w-full" : "mx-auto max-w-5xl"}>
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
              <ViewBoundary key={activeView} lang={lang}>
                {activeView === "dashboard" && (
                  <DashboardView
                    onBusy={setSessionBusy}
                    onHistory={() => setActiveView("streak-history")}
                    onOpenSeasons={navigateToSeasons}
                    onOpenStore={navigateToStore}
                    onOpenOwnerPanel={() => setActiveView("owner-panel")}
                  />
                )}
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
            )}
          </div>
        </main>
      </div>

      {/* Mobile 5-Tab Bottom Navigation Bar (Exact Order: Store, Study, Home, Seasons, Ranks) */}
      {!isInStudyFocus && (
        <nav
          aria-label={t.nav.dashboard}
          className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-border-subtle bg-background px-1 pb-[max(0.375rem,env(safe-area-inset-bottom))] pt-1.5 lg:hidden"
        >
          {primaryNavItems.map(({ id, shortLabel, Icon }) => {
            const active = activeView === id;
            const isCenter = id === "dashboard";
            const showCrateBadge = id === "season-crates" && crateCount > 0;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveView(id)}
                data-tutorial-id={id} aria-current={active ? "page" : undefined}
                className={`relative flex flex-col items-center justify-center gap-1 rounded-xl py-1.5 text-xs font-bold transition-colors ${
                  active
                    ? "text-accent-primary"
                    : "text-text-muted hover:text-text-secondary"
                }`}
              >
                <span className="relative">
                  <Icon
                    className={isCenter ? "h-[22px] w-[22px]" : "h-5 w-5"}
                  />
                  {showCrateBadge && (
                    <span className="absolute -end-2 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent-primary px-1 font-mono text-[11px] leading-none font-extrabold text-background">
                      {crateCount > 9 ? "9+" : crateCount}
                    </span>
                  )}
                </span>
                <span>{shortLabel}</span>
              </button>
            );
          })}
        </nav>
      )}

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
    </div></TourContext.Provider>
  );
}