"use client";

import { useEffect, useRef, useState } from "react";
import { Capacitor } from "@capacitor/core";
import {
  BookOpen,
  Cloud,
  CloudOff,
  Crown,
  Download,
  Gift,
  HelpCircle,
  History,
  LayoutDashboard,
  Loader2,
  LogIn,
  LogOut,
  Mail,
  Shield,
  Sparkles,
  Store,
  Trophy,
  User,
} from "lucide-react";
import { AuthModal } from "@/components/auth/AuthModal";
import {
  ONBOARDING_SEEN_KEY,
  OnboardingGuideModal,
  type GuideModalMode,
} from "@/components/guide/OnboardingGuideModal";
import { InboxModal } from "@/components/inbox/InboxModal";
import { ToastStack } from "@/components/ToastStack";
import { DashboardView } from "@/components/views/DashboardView";
import { LeaderboardView } from "@/components/views/LeaderboardView";
import { OwnerPanelView } from "@/components/views/OwnerPanelView";
import { SeasonCratesView } from "@/components/views/SeasonCratesView";
import { StreakHistoryView } from "@/components/views/StreakHistoryView";
import { StudyHubView } from "@/components/views/StudyHubView";
import { TopUpView } from "@/components/views/TopUpView";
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
  const [isNativeApp, setIsNativeApp] = useState(false);
  const hasCheckedOnboardingRef = useRef(false);

  useEffect(() => {
    queueMicrotask(() => {
      setIsNativeApp(Capacitor.isNativePlatform());
    });
  }, []);
  const { state, isHydrated, todayLog } = useGameStore();
  const { unclaimedCount, openInbox } = useInbox();
  const { lang, setLang, t } = useLanguage();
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

  const navItems: Array<{
    id: NavView;
    label: string;
    shortLabel: string;
    Icon: typeof LayoutDashboard;
  }> = [
    {
      id: "dashboard",
      label: t.nav.dashboard,
      shortLabel: t.nav.dashboardShort,
      Icon: LayoutDashboard,
    },
    {
      id: "study-hub",
      label: t.nav.studyHub,
      shortLabel: t.nav.studyHubShort,
      Icon: BookOpen,
    },
    {
      id: "season-crates",
      label: t.nav.seasonCrates,
      shortLabel: t.nav.seasonCratesShort,
      Icon: Gift,
    },
    {
      id: "top-up",
      label: t.nav.topUp,
      shortLabel: t.nav.topUpShort,
      Icon: Store,
    },
    {
      id: "leaderboard",
      label: t.nav.leaderboard,
      shortLabel: t.nav.leaderboardShort,
      Icon: Trophy,
    },
    {
      id: "streak-history",
      label: t.nav.streakHistory,
      shortLabel: t.nav.streakHistoryShort,
      Icon: History,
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
  const visibleNavItems = isOwner
    ? [
        ...navItems,
        {
          id: "owner-panel" as NavView,
          label: t.nav.ownerPanel,
          shortLabel: t.nav.ownerPanelShort,
          Icon: Crown,
        },
      ]
    : navItems;

  const crateCount = state.unopenedCrates.length;
  const activeNavMeta = visibleNavItems.find((item) => item.id === activeView);

  const syncMeta = (() => {
    if (mode !== "authenticated" || syncStatus === "local") {
      return {
        label: t.nav.localMode,
        short: t.nav.localShort,
        cls: "border-slate-700 bg-slate-900/90 text-slate-400",
        Icon: CloudOff,
        spin: false,
      };
    }
    if (syncStatus === "syncing" || syncStatus === "loading") {
      return {
        label: syncStatus === "loading" ? t.nav.loading : t.nav.syncing,
        short: t.nav.syncingShort,
        cls: "border-sky-400/45 bg-sky-500/15 text-sky-300",
        Icon: Loader2,
        spin: true,
      };
    }
    if (syncStatus === "offline") {
      return {
        label: t.nav.offlinePending,
        short: t.nav.offlineShort,
        cls: "border-amber-400/50 bg-amber-500/15 text-amber-300",
        Icon: CloudOff,
        spin: false,
      };
    }
    if (syncStatus === "error") {
      return {
        label: t.nav.syncError,
        short: t.nav.errorShort,
        cls: "border-rose-400/50 bg-rose-500/15 text-rose-300",
        Icon: CloudOff,
        spin: false,
      };
    }
    return {
      label: t.nav.synced,
      short: t.nav.syncedShort,
      cls: "border-emerald-400/45 bg-emerald-500/15 text-emerald-300",
      Icon: Cloud,
      spin: false,
    };
  })();

  const SyncIcon = syncMeta.Icon;

  const renderLangToggle = (compact = false) => (
    <div
      role="group"
      aria-label={t.nav.langToggleAria}
      className="inline-flex shrink-0 items-center rounded-full border border-slate-700/80 bg-slate-900/90 p-0.5"
    >
      <button
        type="button"
        onClick={() => setLang("en")}
        aria-pressed={lang === "en"}
        className={`rounded-full font-bold transition ${
          compact ? "px-1.5 py-0.5 text-[10px]" : "px-2.5 py-1 text-[11px]"
        } ${
          lang === "en"
            ? "bg-sky-500/20 text-sky-200 ring-1 ring-sky-400/50"
            : "text-slate-400 hover:text-slate-200"
        }`}
      >
        EN
      </button>
      <button
        type="button"
        onClick={() => setLang("ar")}
        aria-pressed={lang === "ar"}
        className={`rounded-full font-bold transition ${
          compact ? "px-1.5 py-0.5 text-[10px]" : "px-2.5 py-1 text-[11px]"
        } ${
          lang === "ar"
            ? "bg-sky-500/20 text-sky-200 ring-1 ring-sky-400/50"
            : "text-slate-400 hover:text-slate-200"
        }`}
      >
        عربي
      </button>
    </div>
  );

  return (
    <div className="min-h-screen lg:flex">
      {/* Desktop Left/Start Sidebar */}
      <aside className="hidden lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-64 lg:shrink-0 lg:flex-col lg:border-e lg:border-slate-800/80 lg:bg-[#080d1a]/90 lg:backdrop-blur-xl">
        {/* Brand Header */}
        <div className="flex items-center gap-3 border-b border-slate-800/80 px-5 py-5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-sky-400/50 bg-gradient-to-br from-sky-500/25 via-indigo-500/20 to-purple-500/25 shadow-[0_0_20px_-4px_rgba(56,189,248,0.5)]">
            <Sparkles className="h-5 w-5 text-sky-300" />
          </div>
          <div>
            <p className="text-sm font-extrabold tracking-tight text-slate-100">
              Levelia Focus
            </p>
            <p className="font-mono text-[10px] uppercase tracking-widest text-slate-500">
              {t.nav.tagline}
            </p>
          </div>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 space-y-1.5 p-3" aria-label="Primary navigation">
          {visibleNavItems.map(({ id, label, Icon }) => {
            const active = activeView === id;
            const showCrateBadge = id === "season-crates" && crateCount > 0;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveView(id)}
                aria-current={active ? "page" : undefined}
                className={`group flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-semibold transition ${
                  active
                    ? "border border-sky-400/40 bg-sky-500/15 text-sky-200 shadow-[0_0_20px_-8px_rgba(56,189,248,0.55)]"
                    : "border border-transparent text-slate-400 hover:bg-slate-800/50 hover:text-slate-100"
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon
                    className={`h-4 w-4 transition ${
                      active
                        ? "text-sky-300"
                        : "text-slate-500 group-hover:text-slate-300"
                    }`}
                  />
                  {label}
                </span>
                {showCrateBadge && (
                  <span className="rounded-full bg-amber-400 px-2 py-0.5 font-mono text-[10px] font-extrabold text-slate-950 shadow-[0_0_12px_rgba(251,191,36,0.65)]">
                    {crateCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Compact Status & Account Footer */}
        <div className="space-y-2.5 border-t border-slate-800/80 p-4">
          {/* Account & Sync Panel */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-slate-800 text-slate-300">
                  <User className="h-3.5 w-3.5" />
                </div>
                <span className="truncate text-xs font-bold text-slate-200">
                  {mode === "authenticated" ? authUsername : t.common.guest}
                </span>
              </div>

              <button
                type="button"
                onClick={
                  mode === "authenticated"
                    ? triggerManualSync
                    : () => openAuthModal("signin")
                }
                title={syncError ?? t.nav.clickToSync}
                className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[9px] font-bold transition ${syncMeta.cls}`}
              >
                <SyncIcon
                  className={`h-2.5 w-2.5 ${syncMeta.spin ? "animate-spin" : ""}`}
                />
                {syncMeta.label}
              </button>
            </div>

            {mode === "authenticated" ? (
              <button
                type="button"
                onClick={() => void signOut()}
                className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900/80 py-1.5 text-[11px] font-semibold text-slate-400 transition hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-200"
              >
                <LogOut className="h-3 w-3 rtl:rotate-180" />
                {t.nav.signOut}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => openAuthModal("signin")}
                className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-lg border border-sky-400/40 bg-sky-500/15 py-1.5 text-[11px] font-bold text-sky-200 transition hover:bg-sky-500/25"
              >
                <LogIn className="h-3 w-3 rtl:rotate-180" />
                {t.nav.signInSync}
              </button>
            )}
          </div>

          {/* Level & Cap */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
            <div className="flex items-center justify-between text-[11px]">
              <span className="flex items-center gap-1.5 font-semibold text-slate-300">
                <Shield className="h-3.5 w-3.5 text-sky-400" />
                <span dir="ltr">Lv. {state.general.level}</span>
              </span>
              {state.general.boost > 0 && (
                <span className="inline-flex items-center gap-0.5 font-mono text-[10px] font-bold text-amber-300">
                  <Crown className="h-3 w-3" />
                  {toRoman(state.general.boost)}
                </span>
              )}
              <span className="font-mono text-purple-300" dir="ltr">
                SZN {state.season.level}
              </span>
            </div>
            <div className="mt-2.5 flex items-center justify-between font-mono text-[10px] text-slate-400">
              <span>{t.nav.dailyCap}</span>
              <span dir="ltr">
                {todayLog.generalExpEarned}/{DAILY_GENERAL_EXP_CAP}
              </span>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full rounded-full bg-gradient-to-r from-sky-400 to-emerald-400 transition-all duration-300"
                style={{
                  width: `${Math.min(
                    100,
                    (todayLog.generalExpEarned / DAILY_GENERAL_EXP_CAP) * 100
                  )}%`,
                }}
              />
            </div>
          </div>

          {!isNativeApp && (
            <a
              href={ANDROID_APK_DOWNLOAD_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-400/35 bg-emerald-500/10 px-3 py-2 text-[11px] font-bold text-emerald-200 transition hover:border-emerald-400/60 hover:bg-emerald-500/20"
            >
              <Download className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{t.nav.downloadAndroidApk}</span>
            </a>
          )}
        </div>
      </aside>

      {/* Mobile Top Header */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-800/80 bg-[#080d1a]/90 px-3.5 pb-2.5 pt-[max(0.625rem,env(safe-area-inset-top))] backdrop-blur-xl lg:hidden">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-sky-400/50 bg-sky-500/15">
            <Sparkles className="h-4 w-4 text-sky-300" />
          </div>
          <span className="text-sm font-extrabold tracking-tight text-slate-100">
            Levelia Focus
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {renderLangToggle(true)}

          <button
            type="button"
            onClick={openInbox}
            aria-label={t.inbox.headerAria}
            title={t.inbox.headerBtn}
            className="relative inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-900 px-2 py-1 text-[10px] font-bold text-slate-300 transition hover:border-amber-400/50 hover:text-amber-200"
          >
            <Mail className="h-3 w-3 text-amber-300" />
            <span className="hidden sm:inline">{t.inbox.headerBtn}</span>
            {unclaimedCount > 0 && (
              <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-400 px-1 font-mono text-[9px] font-extrabold text-slate-950">
                {unclaimedCount > 9 ? "9+" : unclaimedCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setGuideModalMode("guide")}
            aria-label={t.nav.openGuideAria}
            title={t.common.guide}
            className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-900 px-2 py-1 text-[10px] font-bold text-slate-300 transition hover:border-sky-400/50 hover:text-sky-200"
          >
            <HelpCircle className="h-3 w-3" />
            <span className="hidden sm:inline">{t.common.guide}</span>
          </button>

          {!isNativeApp && (
            <a
              href={ANDROID_APK_DOWNLOAD_URL}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={t.nav.downloadAndroidApk}
              title={t.nav.downloadAndroidApk}
              className="inline-flex items-center gap-1 rounded-full border border-emerald-400/45 bg-emerald-500/15 px-2 py-1 text-[10px] font-bold text-emerald-200 transition hover:bg-emerald-500/25"
            >
              <Download className="h-3 w-3" />
              <span className="hidden sm:inline">{t.nav.downloadAndroidApkShort}</span>
            </a>
          )}

          <button
            type="button"
            onClick={
              mode === "authenticated"
                ? triggerManualSync
                : () => openAuthModal("signin")
            }
            className={`inline-flex items-center gap-1 rounded-full border px-2 py-1 font-mono text-[10px] font-bold ${syncMeta.cls}`}
            title={syncError ?? syncMeta.label}
          >
            <SyncIcon
              className={`h-3 w-3 ${syncMeta.spin ? "animate-spin" : ""}`}
            />
            <span className="hidden sm:inline">{syncMeta.short}</span>
          </button>

          {mode === "authenticated" ? (
            <button
              type="button"
              onClick={() => void signOut()}
              aria-label={t.nav.signOut}
              title={`${t.nav.signOut} (${authUsername})`}
              className="rounded-full border border-slate-700 bg-slate-900 p-1.5 text-slate-400 hover:text-rose-300"
            >
              <LogOut className="h-3.5 w-3.5 rtl:rotate-180" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => openAuthModal("signin")}
              aria-label={t.auth.signIn}
              className="rounded-full border border-sky-400/45 bg-sky-500/15 p-1.5 text-sky-300"
            >
              <LogIn className="h-3.5 w-3.5 rtl:rotate-180" />
            </button>
          )}

          <span
            dir="ltr"
            className="rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2 py-1 font-mono text-[10px] font-semibold text-emerald-300"
          >
            {todayLog.generalExpEarned}/{DAILY_GENERAL_EXP_CAP}
          </span>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="min-w-0 flex-1 px-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] pt-5 sm:px-6 lg:px-8 lg:pb-10 lg:pt-6">
        <div className="mx-auto max-w-6xl">
          {/* Desktop Top Header */}
          <div className="mb-5 hidden items-center justify-between gap-3 lg:flex">
            <p className="text-sm font-bold tracking-tight text-slate-300">
              {activeNavMeta?.label ?? t.nav.dashboard}
            </p>
            <div className="flex items-center gap-2">
              {renderLangToggle(false)}
              <button
                type="button"
                onClick={openInbox}
                aria-label={t.inbox.headerAria}
                className="relative inline-flex items-center gap-1.5 rounded-full border border-slate-700/80 bg-slate-900/80 px-3 py-1.5 text-xs font-semibold text-slate-300 transition hover:border-amber-400/50 hover:bg-amber-500/10 hover:text-amber-200"
              >
                <Mail className="h-3.5 w-3.5 text-amber-300" />
                {t.inbox.headerBtn}
                {unclaimedCount > 0 && (
                  <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-400 px-1 font-mono text-[9px] font-extrabold text-slate-950 shadow-[0_0_10px_rgba(251,191,36,0.7)]">
                    {unclaimedCount > 9 ? "9+" : unclaimedCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setGuideModalMode("guide")}
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-700/80 bg-slate-900/80 px-3 py-1.5 text-xs font-semibold text-slate-300 transition hover:border-sky-400/50 hover:bg-sky-500/10 hover:text-sky-200"
              >
                <HelpCircle className="h-3.5 w-3.5 text-sky-300" />
                {t.common.guide}
              </button>
            </div>
          </div>

          {!isHydrated ? (
            <div className="space-y-5">
              <div className="rpg-panel h-52 animate-pulse rounded-2xl" />
              <div className="grid gap-5 lg:grid-cols-12">
                <div className="rpg-panel h-96 animate-pulse rounded-2xl lg:col-span-7" />
                <div className="rpg-panel h-96 animate-pulse rounded-2xl lg:col-span-5" />
              </div>
            </div>
          ) : (
            <>
              {activeView === "dashboard" && <DashboardView />}
              {activeView === "study-hub" && (
                <StudyHubView onNavigate={setActiveView} />
              )}
              {activeView === "season-crates" && (
                <SeasonCratesView onNavigate={setActiveView} />
              )}
              {activeView === "top-up" && <TopUpView />}
              {activeView === "leaderboard" && <LeaderboardView />}
              {activeView === "streak-history" && <StreakHistoryView />}
              {activeView === "owner-panel" && isOwner && <OwnerPanelView />}
            </>
          )}
        </div>
      </main>

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="Mobile navigation"
        className={`fixed inset-x-0 bottom-0 z-30 flex items-center justify-around overflow-x-auto border-t border-slate-800/90 bg-[#080d1a]/95 px-1 pb-[max(0.375rem,env(safe-area-inset-bottom))] pt-1.5 backdrop-blur-xl lg:hidden`}
      >
        {visibleNavItems.map(({ id, shortLabel, Icon }) => {
          const active = activeView === id;
          const showCrateBadge = id === "season-crates" && crateCount > 0;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setActiveView(id)}
              aria-current={active ? "page" : undefined}
              className={`relative flex flex-col items-center justify-center gap-1 rounded-xl py-1.5 text-[10px] font-semibold transition ${
                active ? "text-sky-300" : "text-slate-500 hover:text-slate-300"
              }`}
            >
              <span className="relative">
                <Icon className="h-5 w-5" />
                {showCrateBadge && (
                  <span className="absolute -end-2 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-400 px-1 font-mono text-[9px] font-extrabold text-slate-950">
                    {crateCount > 9 ? "9+" : crateCount}
                  </span>
                )}
              </span>
              <span>{shortLabel}</span>
            </button>
          );
        })}
      </nav>

      {/* Global Auth Gate, Inbox Modal, Guide Modal & Toast Stack */}
      <AuthModal />
      <InboxModal />
      <OnboardingGuideModal
        mode={guideModalMode}
        onClose={() => setGuideModalMode("closed")}
        onSwitchMode={setGuideModalMode}
      />
      <ToastStack />
    </div>
  );
}
