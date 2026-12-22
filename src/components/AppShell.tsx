"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Capacitor } from "@capacitor/core";
import {
  Bell,
  BookOpen,
  Cloud,
  CloudOff,
  Coins,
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
  Users,
} from "lucide-react";
import { AuthModal } from "@/components/auth/AuthModal";
import { FocusPointsModal } from "@/components/dashboard/FocusPointsModal";
import {
  ONBOARDING_SEEN_KEY,
  OnboardingGuideModal,
  type GuideModalMode,
} from "@/components/guide/OnboardingGuideModal";
import { InboxModal } from "@/components/inbox/InboxModal";
import { ToastStack } from "@/components/ToastStack";
import { UpdatePromptModal } from "@/components/UpdatePromptModal";
import { DashboardView } from "@/components/views/DashboardView";
import { LeaderboardView } from "@/components/views/LeaderboardView";
import { OwnerPanelView } from "@/components/views/OwnerPanelView";
import {
  SeasonCratesView,
  type SeasonsDeepLinkTarget,
} from "@/components/views/SeasonCratesView";
import { StreakHistoryView } from "@/components/views/StreakHistoryView";
import { StudyGroupView } from "@/components/views/StudyGroupView";
import { StudyHubView } from "@/components/views/StudyHubView";
import { TopUpView, type StoreDeepLinkTarget } from "@/components/views/TopUpView";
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

export function AppShell() {
  const [activeView, setActiveView] = useState<NavView>("dashboard");
  const [guideModalMode, setGuideModalMode] = useState<GuideModalMode>("closed");
  const [isPointsModalOpen, setIsPointsModalOpen] = useState(false);
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const [isNativeApp, setIsNativeApp] = useState(false);
  const [seasonsTarget, setSeasonsTarget] =
    useState<SeasonsDeepLinkTarget | null>(null);
  const [storeTarget, setStoreTarget] = useState<StoreDeepLinkTarget | null>(
    null
  );
  const [studyFocusMode, setStudyFocusMode] = useState(false);
  const isInStudyFocus = activeView === "study-hub" && studyFocusMode;
  const hasCheckedOnboardingRef = useRef(false);
  const profileMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    queueMicrotask(() => {
      setIsNativeApp(Capacitor.isNativePlatform());
    });
  }, []);

  const { state, isHydrated, todayLog } = useGameStore();
  const { unclaimedCount, openInbox } = useInbox();
  const { lang, setLang, t } = useLanguage();
  const isOnline = useOnlineStatus();
  const {
    mode,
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
    []
  );

  const navigateToStore = useCallback(
    (section: "treasury", focus?: "passes" | "points") => {
      setStoreTarget({ section, focus, nonce: Date.now() });
      setActiveView("top-up");
    },
    []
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

  useEffect(() => {
    if (
      !isHydrated ||
      mode === "loading" ||
      isAuthModalOpen ||
      hasCheckedOnboardingRef.current
    ) {
      return;
    }
    hasCheckedOnboardingRef.current = true;
    queueMicrotask(() => {
      try {
        const seen = window.localStorage.getItem(ONBOARDING_SEEN_KEY);
        if (seen !== "true") {
          setGuideModalMode("tour");
        }
      } catch {
        // Ignore storage errors
      }
    });
  }, [isHydrated, mode, isAuthModalOpen]);

  const isOwner = mode === "authenticated" && accountBadges.role === "owner";

  const sidebarNavItems: Array<{
    id: NavView;
    label: string;
    shortLabel: string;
    Icon: typeof Home;
  }> = [
    ...primaryNavItems,
    {
      id: "study-group" as NavView,
      label: t.nav.studyGroup,
      shortLabel: t.nav.studyGroupShort,
      Icon: Users,
    },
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
        cls: "border-[#262A33] bg-[#1D2028] text-[#9CA3AF]",
        Icon: CloudOff,
        spin: false,
      };
    }
    if (syncStatus === "syncing" || syncStatus === "loading") {
      return {
        label: syncStatus === "loading" ? t.nav.loading : t.nav.syncing,
        short: t.nav.syncingShort,
        cls: "border-[#E5A93C]/40 bg-[#E5A93C]/10 text-[#E5A93C]",
        Icon: Loader2,
        spin: true,
      };
    }
    if (syncStatus === "offline") {
      return {
        label: t.nav.offlinePending,
        short: t.nav.offlineShort,
        cls: "border-[#E5A93C]/40 bg-[#E5A93C]/10 text-[#E5A93C]",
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
      cls: "border-[#4ADE80]/35 bg-[#4ADE80]/10 text-[#4ADE80]",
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
        <span className="flex flex-col leading-none">
          <span className="text-[15px] font-extrabold tracking-tight text-[#F4F5F7] leading-tight sm:text-base">
            Levelia
          </span>
          <span className="text-[9px] font-bold uppercase tracking-[0.18em] text-[#E5A93C] sm:text-[10px]">
            FOCUS
          </span>
        </span>
      )}
    </button>
  );

  const renderHeaderControls = () => (
    <div className="flex items-center gap-2">
      {/* Focus Points pill */}
      <button
        type="button"
        onClick={() => setIsPointsModalOpen(true)}
        aria-label={`Focus Points: ${focusPoints.toLocaleString()}`}
        className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#262A33] bg-[#16181D] px-3 font-mono text-xs font-bold text-[#F4F5F7] transition-colors hover:bg-[#1D2028]"
      >
        <Coins className="h-3.5 w-3.5 text-[#E5A93C]" />
        <span dir="ltr">{focusPoints.toLocaleString()}</span>
      </button>

      {/* Study Group Quick Button (mobile-friendly access alongside 5-tab bottom bar) */}
      <button
        type="button"
        onClick={() => setActiveView("study-group")}
        aria-label={t.nav.studyGroup}
        title={t.nav.studyGroup}
        className={`flex h-9 w-9 items-center justify-center rounded-full border bg-[#16181D] transition-colors hover:bg-[#1D2028] ${
          activeView === "study-group"
            ? "border-[#E5A93C] text-[#E5A93C]"
            : "border-[#262A33] text-[#9CA3AF] hover:text-[#F4F5F7]"
        }`}
      >
        <Users className="h-4 w-4" />
      </button>

      {/* Inbox / Rewards Notification Bell */}
      <button
        type="button"
        onClick={openInbox}
        aria-label={t.inbox.headerAria}
        title={t.inbox.headerBtn}
        className="relative flex h-9 w-9 items-center justify-center rounded-full border border-[#262A33] bg-[#16181D] text-[#9CA3AF] transition-colors hover:bg-[#1D2028] hover:text-[#F4F5F7]"
      >
        <Bell className="h-4 w-4" />
        {unclaimedCount > 0 && (
          <span
            className="absolute end-1.5 top-1.5 h-2 w-2 rounded-full bg-[#E5A93C]"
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
          aria-label="Account and menu"
          className={`flex h-9 w-9 items-center justify-center rounded-full border bg-[#16181D] text-[#F4F5F7] transition-colors hover:bg-[#1D2028] ${
            isProfileMenuOpen ? "border-[#E5A93C]" : "border-[#262A33]"
          }`}
        >
          <User className="h-4 w-4 text-[#9CA3AF]" />
        </button>

        {isProfileMenuOpen && (
          <div
            role="menu"
            className="absolute end-0 top-11 z-50 w-60 rounded-2xl border border-[#262A33] bg-[#16181D] p-2 shadow-xl"
          >
            {/* Account Header */}
            <div className="border-b border-[#262A33] px-2.5 pb-2.5 pt-1">
              <p className="truncate text-xs font-bold text-[#F4F5F7]">
                {mode === "authenticated" ? authUsername : t.common.guest}
              </p>
              <p className="mt-0.5 text-[11px] text-[#6B7280]">
                {mode === "authenticated"
                  ? state.profile.username
                  : t.nav.localMode}
              </p>
            </div>

            {/* Language Switcher */}
            <div className="flex items-center justify-between px-2.5 py-2">
              <span className="text-[11px] font-medium text-[#9CA3AF]">
                {lang === "ar" ? "اللغة" : "Language"}
              </span>
              <div
                role="group"
                aria-label={t.nav.langToggleAria}
                className="inline-flex items-center rounded-lg border border-[#262A33] bg-[#0E0F12] p-0.5"
              >
                <button
                  type="button"
                  onClick={() => setLang("en")}
                  aria-pressed={lang === "en"}
                  className={`rounded-md px-2 py-1 text-[10px] font-bold transition-colors ${
                    lang === "en"
                      ? "bg-[#E5A93C] text-[#0E0F12]"
                      : "text-[#9CA3AF] hover:text-[#F4F5F7]"
                  }`}
                >
                  EN
                </button>
                <button
                  type="button"
                  onClick={() => setLang("ar")}
                  aria-pressed={lang === "ar"}
                  className={`rounded-md px-2 py-1 text-[10px] font-bold transition-colors ${
                    lang === "ar"
                      ? "bg-[#E5A93C] text-[#0E0F12]"
                      : "text-[#9CA3AF] hover:text-[#F4F5F7]"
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
              className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-xs font-medium text-[#F4F5F7] transition-colors hover:bg-[#1D2028]"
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
                className={`rounded-full border px-2 py-0.5 font-mono text-[9px] font-bold ${syncMeta.cls}`}
              >
                {syncMeta.short}
              </span>
            </button>

            {/* Study Group */}
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setIsProfileMenuOpen(false);
                setActiveView("study-group");
              }}
              className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-medium text-[#F4F5F7] transition-colors hover:bg-[#1D2028]"
            >
              <Users className="h-3.5 w-3.5 text-[#E5A93C]" />
              {t.nav.studyGroup}
            </button>

            {/* Help / Guide */}
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setIsProfileMenuOpen(false);
                setGuideModalMode("guide");
              }}
              className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-medium text-[#F4F5F7] transition-colors hover:bg-[#1D2028]"
            >
              <HelpCircle className="h-3.5 w-3.5 text-[#9CA3AF]" />
              {t.common.guide}
            </button>

            {/* Android APK Download (web only) */}
            {!isNativeApp && (
              <a
                href={ANDROID_APK_DOWNLOAD_URL}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setIsProfileMenuOpen(false)}
                className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-medium text-[#4ADE80] transition-colors hover:bg-[#1D2028]"
              >
                <Download className="h-3.5 w-3.5" />
                {t.nav.downloadAndroidApk}
              </a>
            )}

            <div className="my-1 border-t border-[#262A33]" />

            {/* Auth Action */}
            {mode === "authenticated" ? (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setIsProfileMenuOpen(false);
                  void signOut();
                }}
                className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-semibold text-rose-400 transition-colors hover:bg-[#1D2028]"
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
                className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-bold text-[#E5A93C] transition-colors hover:bg-[#1D2028]"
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
    <div className="min-h-screen bg-[#0E0F12] text-[#F4F5F7] lg:flex">
      {/* Desktop Sidebar (Matte Carbon & Warm Amber) */}
      {!isInStudyFocus && (
      <aside className="hidden lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-64 lg:shrink-0 lg:flex-col lg:border-e lg:border-[#262A33] lg:bg-[#0E0F12]">
        <div className="flex h-16 items-center border-b border-[#262A33] px-5">
          {renderBrand(true)}
        </div>

        <nav className="flex-1 space-y-1 p-3" aria-label="Primary navigation">
          {sidebarNavItems.map(({ id, label, Icon }) => {
            const active = activeView === id;
            const showCrateBadge = id === "season-crates" && crateCount > 0;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveView(id)}
                aria-current={active ? "page" : undefined}
                className={`group flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-colors ${
                  active
                    ? "border border-[#E5A93C]/35 bg-[#1D2028] text-[#E5A93C]"
                    : "border border-transparent text-[#9CA3AF] hover:bg-[#16181D] hover:text-[#F4F5F7]"
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon
                    className={`h-4 w-4 transition-colors ${
                      active
                        ? "text-[#E5A93C]"
                        : "text-[#6B7280] group-hover:text-[#F4F5F7]"
                    }`}
                  />
                  {label}
                </span>
                {showCrateBadge && (
                  <span className="rounded-full bg-[#E5A93C] px-2 py-0.5 font-mono text-[10px] font-extrabold text-[#0E0F12]">
                    {crateCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Compact Status Footer */}
        <div className="border-t border-[#262A33] p-4">
          <div className="rounded-xl border border-[#262A33] bg-[#16181D] p-3">
            <div className="flex items-center justify-between text-[11px]">
              <span className="flex items-center gap-1.5 font-semibold text-[#F4F5F7]">
                <Shield className="h-3.5 w-3.5 text-[#E5A93C]" />
                <span dir="ltr">Lv. {state.general.level}</span>
              </span>
              {state.general.boost > 0 && (
                <span className="inline-flex items-center gap-0.5 font-mono text-[10px] font-bold text-[#E5A93C]">
                  <Crown className="h-3 w-3" />
                  {toRoman(state.general.boost)}
                </span>
              )}
              <span className="font-mono text-[#9CA3AF]" dir="ltr">
                SZN {state.season.level}
              </span>
            </div>
            <div className="mt-2.5 flex items-center justify-between font-mono text-[10px] text-[#6B7280]">
              <span>{t.nav.dailyCap}</span>
              <span dir="ltr" className="text-[#9CA3AF]">
                {todayLog.generalExpEarned}/{DAILY_GENERAL_EXP_CAP}
              </span>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[#262A33]">
              <div
                className="h-full rounded-full bg-[#E5A93C] transition-all duration-300"
                style={{
                  width: `${Math.min(
                    100,
                    (todayLog.generalExpEarned / DAILY_GENERAL_EXP_CAP) * 100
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
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-[#262A33] bg-[#0E0F12] px-4 pb-2.5 pt-[max(0.75rem,env(safe-area-inset-top))] lg:h-16 lg:px-8 lg:py-0">
          <div className="flex items-center gap-3">
            <div className="lg:hidden">{renderBrand(true)}</div>
            <p className="hidden text-sm font-bold tracking-tight text-[#F4F5F7] lg:block">
              {activeView === "streak-history"
                ? t.nav.streakHistory
                : activeNavMeta?.label ?? t.nav.dashboard}
            </p>
          </div>
          {renderHeaderControls()}
        </header>
        )}

        {/* Subtle Offline Mode Pill (safe-area aware so it never overlaps Android status bar) */}
        {!isOnline && (
          <div
            className={`flex justify-center border-b border-[#262A33] bg-[#0E0F12] px-4 pb-1.5 ${
              isInStudyFocus
                ? "pt-[max(0.5rem,env(safe-area-inset-top))]"
                : "pt-1.5"
            }`}
          >
            <div
              role="status"
              aria-live="polite"
              className="inline-flex items-center gap-2 rounded-full border border-[#E5A93C]/40 bg-[#15171C] px-3 py-1 text-[11px] font-semibold text-[#E5A93C]"
            >
              <span
                className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#E5A93C]"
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
            {!isHydrated ? (
              <div className="space-y-4">
                <div className="rpg-panel h-72 animate-pulse rounded-2xl" />
                <div className="grid gap-4 lg:grid-cols-12">
                  <div className="rpg-panel h-96 animate-pulse rounded-2xl lg:col-span-7" />
                  <div className="rpg-panel h-96 animate-pulse rounded-2xl lg:col-span-5" />
                </div>
              </div>
            ) : (
              <>
                {activeView === "dashboard" && (
                  <DashboardView
                    onOpenSeasons={navigateToSeasons}
                    onOpenStore={navigateToStore}
                    onOpenOwnerPanel={() => setActiveView("owner-panel")}
                  />
                )}
                {activeView === "study-hub" && (
                  <StudyHubView
                    onNavigate={setActiveView}
                    onFocusModeChange={setStudyFocusMode}
                  />
                )}
                {activeView === "study-group" && <StudyGroupView />}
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
              </>
            )}
          </div>
        </main>
      </div>

      {/* Mobile 5-Tab Bottom Navigation Bar (Exact Order: Store, Study, Home, Seasons, Ranks) */}
      {!isInStudyFocus && (
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-[#262A33] bg-[#0E0F12] px-1 pb-[max(0.375rem,env(safe-area-inset-bottom))] pt-1.5 lg:hidden"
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
              aria-current={active ? "page" : undefined}
              className={`relative flex flex-col items-center justify-center gap-1 rounded-xl py-1.5 text-[10px] font-semibold transition-colors ${
                active
                  ? "text-[#E5A93C]"
                  : "text-[#6B7280] hover:text-[#9CA3AF]"
              }`}
            >
              <span className="relative">
                <Icon className={isCenter ? "h-[22px] w-[22px]" : "h-5 w-5"} />
                {showCrateBadge && (
                  <span className="absolute -end-2 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#E5A93C] px-1 font-mono text-[9px] font-extrabold text-[#0E0F12]">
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
      <AuthModal />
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
      <UpdatePromptModal />
      <ToastStack />
    </div>
  );
}
