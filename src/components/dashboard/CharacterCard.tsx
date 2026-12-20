"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Check,
  CheckCircle2,
  Clock,
  Crown,
  Flame,
  Lock,
  Pause,
  Pencil,
  Play,
  Shield,
  Sparkles,
  Star,
  UserRound,
  X,
  Zap,
} from "lucide-react";
import { Avatar3DViewer } from "@/components/avatar/Avatar3DViewer";
import { CharacterDrawer } from "@/components/avatar/CharacterDrawer";
import { AvatarFrame } from "@/components/AvatarFrame";
import { LiveCountdown } from "@/components/LiveCountdown";
import { getNameColorClass } from "@/components/NameColorText";
import { TitleBadge } from "@/components/TitleBadge";
import { BOOST_AURAS, getAvatarById } from "@/lib/avatars";
import { prefetchGlbUrls } from "@/lib/glb-cache";
import { resolveCatalogItem } from "@/lib/items-catalog";
import { toRoman } from "@/lib/rarity";
import {
  DAILY_GENERAL_EXP_CAP,
  DAY_MS,
  EXP_PER_LEVEL,
  getItemCopyCount,
  getTodoStarStatus,
  MAX_LEVEL,
} from "@/lib/rpg-engine";
import { useAuth } from "@/store/useAuthStore";
import { useGameStore } from "@/store/useGameStore";
import { useLanguage } from "@/store/useLanguageStore";

interface CharacterCardProps {
  onOpenSeasons?: (section: "exclusive" | "titles" | "frames") => void;
  onOpenStore?: (section: "treasury") => void;
  onOpenOwnerPanel?: () => void;
}

export const CharacterCard = memo(function CharacterCard({
  onOpenSeasons,
  onOpenStore,
  onOpenOwnerPanel,
}: CharacterCardProps) {
  const {
    state,
    todayLog,
    todayTasks,
    setUsername,
    toggleAvatarLowPower,
    pushToast,
  } = useGameStore();
  const { mode, accountBadges } = useAuth();
  const { isAr, t } = useLanguage();

  const [isEditing, setIsEditing] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const pointerDownPosRef = useRef<{ x: number; y: number } | null>(null);

  const selectedAvatar = getAvatarById(state.avatar?.selectedId);
  const activePreviewId = previewId ?? selectedAvatar.id;
  const previewAvatar = getAvatarById(activePreviewId);
  const lowPowerMode = Boolean(state.avatar?.lowPowerMode);
  const isOwner = mode === "authenticated" && accountBadges.role === "owner";

  useEffect(() => {
    prefetchGlbUrls([selectedAvatar.glbUrl], 1);
  }, [selectedAvatar.glbUrl]);

  const bankedHalfStar: 0 | 0.5 = state.bankedHalfStar === 0.5 ? 0.5 : 0;
  const starStatus = useMemo(
    () => getTodoStarStatus(todayTasks, bankedHalfStar),
    [todayTasks, bankedHalfStar]
  );

  const titleItem = resolveCatalogItem(
    state.equipped.titleId,
    accountBadges.top3Finishes
  );
  const titleCount = state.equipped.titleId
    ? getItemCopyCount(state, state.equipped.titleId)
    : 1;
  const frameItem = resolveCatalogItem(
    state.equipped.frameId,
    accountBadges.top3Finishes
  );
  const frameCount = state.equipped.frameId
    ? getItemCopyCount(state, state.equipped.frameId)
    : 1;
  const nameColorItem = resolveCatalogItem(
    state.equipped.nameColorId,
    accountBadges.top3Finishes
  );
  const nameColorCount = state.equipped.nameColorId
    ? getItemCopyCount(state, state.equipped.nameColorId)
    : 1;

  const generalPct = Math.min(100, (state.general.exp / EXP_PER_LEVEL) * 100);
  const seasonPct = Math.min(100, (state.season.exp / EXP_PER_LEVEL) * 100);
  const dailyPct = Math.min(
    100,
    (todayLog.generalExpEarned / DAILY_GENERAL_EXP_CAP) * 100
  );
  const isDailyCapped = todayLog.generalExpEarned >= DAILY_GENERAL_EXP_CAP;

  const openDrawer = () => {
    setPreviewId(selectedAvatar.id);
    setIsDrawerOpen(true);
  };

  const closeDrawer = () => {
    setIsDrawerOpen(false);
    setPreviewId(null);
  };

  const startEdit = () => {
    setDraftName(state.profile.username);
    setIsEditing(true);
  };

  const commitEdit = () => {
    if (draftName.trim()) {
      setUsername(draftName);
    }
    setIsEditing(false);
  };

  const handleTitleClick = () => {
    if (!onOpenSeasons) return;
    if (titleItem?.exclusive) {
      onOpenSeasons("exclusive");
    } else {
      onOpenSeasons("titles");
    }
  };

  const handleFrameClick = () => {
    if (!onOpenSeasons) return;
    if (frameItem?.exclusive) {
      onOpenSeasons("exclusive");
    } else {
      onOpenSeasons("frames");
    }
  };

  const handleAuraClick = () => {
    if (state.general.boost <= 0) {
      pushToast({
        title: isAr ? "الهالات مقفلة" : "Aura Locked",
        description: isAr
          ? "تُفتح مع Boost الشخصية (Character Boost)"
          : "Unlocks with Character Boost",
        tone: "info",
      });
      return;
    }
    const meta = BOOST_AURAS.find((a) => a.tier === state.general.boost);
    pushToast({
      title: `Boost ${toRoman(state.general.boost)} · ${
        meta ? (isAr ? meta.nameAr : meta.nameEn) : "Aura"
      }`,
      description: meta
        ? isAr
          ? meta.descAr
          : meta.descEn
        : t.avatar.auraTierLabel(state.general.boost),
      tone: "info",
    });
  };

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    pointerDownPosRef.current = { x: e.clientX, y: e.clientY };
  };

  const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isDrawerOpen) return;
    const start = pointerDownPosRef.current;
    pointerDownPosRef.current = null;
    if (!start) return;
    const target = e.target as HTMLElement;
    if (target.closest("button")) return;
    const dist = Math.hypot(e.clientX - start.x, e.clientY - start.y);
    if (dist < 8) {
      openDrawer();
    }
  };

  const streaks = [
    {
      id: "pomodoro",
      label: t.character.streakPomodoro,
      current: state.streaks.pomodoro.current,
      doneToday: todayLog.pomodoroStreakDone,
      Icon: Flame,
    },
    {
      id: "tasks",
      label: t.character.streakTasks,
      current: state.streaks.tasks.current,
      doneToday: todayLog.tasksStreakDone,
      Icon: CheckCircle2,
    },
    {
      id: "studyHub",
      label: t.character.streakStars,
      current: state.streaks.studyHub.current,
      doneToday: todayLog.studyStreakDone,
      Icon: Star,
    },
  ];

  return (
    <section className="space-y-4">
      {/* 1. Compact Profile Bar (above 3D Hero Stage) */}
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#262A33] bg-[#16181D] px-3.5 py-2.5 sm:px-4">
        <div className="flex min-w-0 items-center gap-3">
          {/* Smart deep-link Avatar Frame */}
          <button
            type="button"
            onClick={handleFrameClick}
            aria-label={
              frameItem?.exclusive
                ? "View Exclusive Pack"
                : "Customize Avatar Frame"
            }
            className="shrink-0 rounded-full transition-opacity hover:opacity-85"
          >
            <AvatarFrame
              item={frameItem}
              count={frameCount}
              size="sm"
              boost={state.general.boost}
              boostTitle={t.character.prestigeBoostTitle(
                toRoman(state.general.boost)
              )}
            />
          </button>

          {/* Username + Smart deep-link Title */}
          <div className="min-w-0">
            {isEditing ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  commitEdit();
                }}
                className="flex items-center gap-1"
              >
                <input
                  autoFocus
                  type="text"
                  value={draftName}
                  maxLength={24}
                  onChange={(e) => setDraftName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") setIsEditing(false);
                  }}
                  className="w-36 rounded-lg border border-[#E5A93C] bg-[#0E0F12] px-2 py-0.5 text-sm font-bold text-[#F4F5F7] outline-none sm:w-44"
                  aria-label={t.character.editUsernameAria}
                />
                <button
                  type="submit"
                  aria-label={t.character.saveUsernameAria}
                  className="rounded-lg bg-[#E5A93C] p-1 text-[#0E0F12]"
                >
                  <Check className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setIsEditing(false)}
                  aria-label={t.character.cancelEditAria}
                  className="rounded-lg bg-[#1D2028] p-1 text-[#9CA3AF]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </form>
            ) : (
              <button
                type="button"
                onClick={startEdit}
                className="group flex max-w-full items-center gap-1.5 text-start"
                title={t.character.editUsernameTitle}
              >
                <h1
                  dir="ltr"
                  className={`truncate text-sm font-extrabold tracking-tight sm:text-base ${getNameColorClass(
                    nameColorItem,
                    nameColorCount
                  )}`}
                >
                  {state.profile.username}
                </h1>
                <Pencil className="h-3 w-3 shrink-0 text-[#6B7280] opacity-70 transition-colors group-hover:text-[#E5A93C] group-hover:opacity-100" />
              </button>
            )}

            {titleItem && (
              <button
                type="button"
                onClick={handleTitleClick}
                aria-label={
                  titleItem.exclusive
                    ? "View Exclusive Pack"
                    : "Customize Title"
                }
                className="mt-0.5 inline-flex max-w-full transition-opacity hover:opacity-85"
              >
                <TitleBadge item={titleItem} count={titleCount} size="sm" />
              </button>
            )}
          </div>
        </div>

        {/* Right: Daily Stars Pill + Owner-only Crown Button */}
        <div className="flex shrink-0 items-center gap-2">
          <div
            className="inline-flex h-8 items-center gap-1 rounded-full border border-[#262A33] bg-[#0E0F12] px-2.5 font-mono text-xs font-bold text-[#F4F5F7]"
            aria-label={t.character.starMeterAria(starStatus.combinedStars)}
            dir="ltr"
          >
            <Star className="h-3.5 w-3.5 fill-[#E5A93C] text-[#E5A93C]" />
            <span>{starStatus.combinedStars}/5★</span>
          </div>

          {isOwner && onOpenOwnerPanel && (
            <button
              type="button"
              onClick={onOpenOwnerPanel}
              title={t.nav.ownerPanel}
              aria-label={t.nav.ownerPanel}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-[#E5A93C]/40 bg-[#1D2028] text-[#E5A93C] transition-colors hover:border-[#E5A93C] hover:bg-[#E5A93C]/15"
            >
              <Crown className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* 2. Centered 3D Hero Stage (Single persistent WebGL canvas reused for Character Drawer) */}
      <div className="relative">
        {/* Flow placeholder so layout doesn't jump while drawer elevates the stage */}
        {isDrawerOpen && (
          <div
            className="mx-auto h-72 w-full max-w-md rounded-2xl border border-[#262A33] bg-[#16181D] sm:h-80"
            aria-hidden="true"
          />
        )}

        {/* Click-outside backdrop when drawer is open (portaled to body so transforms cannot trap it) */}
        {isDrawerOpen &&
          typeof document !== "undefined" &&
          createPortal(
            <div
              className="fixed inset-0 z-[85] bg-[#0E0F12]/90"
              onClick={closeDrawer}
              aria-hidden="true"
            />,
            document.body
          )}

        <div
          onPointerDown={handleStagePointerDown}
          onPointerUp={handleStagePointerUp}
          className={
            isDrawerOpen
              ? "fixed inset-x-0 top-0 z-[90] mx-auto flex h-[44dvh] w-full max-w-2xl flex-col bg-[#111318]"
              : "relative mx-auto h-72 w-full max-w-md cursor-pointer overflow-hidden rounded-2xl border border-[#262A33] bg-[#111318] [contain:layout_style_paint] sm:h-80"
          }
          style={{
            backgroundImage:
              "radial-gradient(ellipse 68% 48% at 50% 8%, rgba(229,169,60,0.09), transparent 68%), radial-gradient(ellipse 90% 85% at 50% 50%, transparent 55%, rgba(6,7,10,0.55) 100%)",
          }}
        >
          {/* Subtle static grounding shadow under pedestal */}
          <div
            className="pointer-events-none absolute bottom-5 left-1/2 h-10 w-48 -translate-x-1/2 rounded-full"
            style={{
              background:
                "radial-gradient(ellipse at center, rgba(6,7,10,0.68) 0%, transparent 72%)",
            }}
            aria-hidden="true"
          />
          {/* Drawer-mode top overlay bar */}
          {isDrawerOpen && (
            <div className="flex shrink-0 items-center justify-between px-4 pb-1 pt-[max(0.75rem,env(safe-area-inset-top))]">
              <div className="min-w-0">
                <p className="truncate text-sm font-extrabold text-[#F4F5F7]">
                  {isAr ? previewAvatar.nameAr : previewAvatar.nameEn}
                </p>
                <p className="truncate text-[11px] text-[#9CA3AF]">
                  {isAr ? previewAvatar.roleAr : previewAvatar.roleEn}
                </p>
              </div>
              <button
                type="button"
                onClick={closeDrawer}
                aria-label={t.common.close}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#262A33] bg-[#16181D] text-[#9CA3AF] hover:bg-[#1D2028] hover:text-[#F4F5F7]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* Persistent single WebGL canvas */}
          <div className={isDrawerOpen ? "relative min-h-0 flex-1 w-full" : "h-full w-full"}>
            <Avatar3DViewer
              avatarId={activePreviewId}
              boost={state.general.boost}
              lowPowerMode={isDrawerOpen ? false : lowPowerMode}
              paused={false}
            />
          </div>

          {/* Inline-mode corner controls */}
          {!isDrawerOpen && (
            <>
              {/* Subtle Aura pill */}
              <button
                type="button"
                onClick={handleAuraClick}
                className="absolute start-3 top-3 inline-flex items-center gap-1 rounded-full border border-[#262A33] bg-[#0E0F12]/90 px-2.5 py-1 text-[11px] font-semibold text-[#F4F5F7] transition-colors hover:border-[#E5A93C]/60"
              >
                <Sparkles className="h-3 w-3 text-[#E5A93C]" />
                <span>
                  {state.general.boost > 0
                    ? `${t.common.boost} ${toRoman(state.general.boost)}`
                    : isAr
                    ? "الهالة"
                    : "Aura"}
                </span>
                {state.general.boost <= 0 && (
                  <Lock className="h-3 w-3 text-[#6B7280]" />
                )}
              </button>

              {/* Subtle 3D Pause / Resume button */}
              <button
                type="button"
                onClick={toggleAvatarLowPower}
                aria-label={lowPowerMode ? t.avatar.resume3d : t.avatar.pause3d}
                title={lowPowerMode ? t.avatar.resume3d : t.avatar.pause3d}
                className="absolute end-3 top-3 flex h-8 w-8 items-center justify-center rounded-full border border-[#262A33] bg-[#0E0F12]/90 text-[#9CA3AF] transition-colors hover:border-[#6B7280] hover:text-[#F4F5F7]"
              >
                {lowPowerMode ? (
                  <Play className="h-3.5 w-3.5 text-[#E5A93C]" />
                ) : (
                  <Pause className="h-3.5 w-3.5" />
                )}
              </button>

              {/* Bottom name + clear Avatars button */}
              <div className="pointer-events-none absolute inset-x-3 bottom-3 flex items-end justify-between gap-2">
                <div className="min-w-0 rounded-xl border border-[#262A33] bg-[#0E0F12]/90 px-2.5 py-1">
                  <p className="truncate text-xs font-bold text-[#F4F5F7]">
                    {isAr ? selectedAvatar.nameAr : selectedAvatar.nameEn}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={openDrawer}
                  className="pointer-events-auto inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#262A33] bg-[#16181D] px-3 py-1.5 text-[11px] font-bold text-[#E5A93C] transition-colors hover:border-[#E5A93C] hover:bg-[#1D2028]"
                >
                  <UserRound className="h-3.5 w-3.5" />
                  <span>{isAr ? "الشخصيات" : "Avatars"}</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {/* 3. Compact Progress HUD (Single Matte Card) */}
      <div className="rounded-2xl border border-[#262A33] bg-[#16181D] p-4">
        <div className="grid gap-3.5 sm:grid-cols-3">
          {/* Daily General EXP */}
          <div>
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold text-[#9CA3AF]">
                {t.character.dailyExpCap}
              </span>
              <span
                dir="ltr"
                className={`font-mono font-bold ${
                  isDailyCapped ? "text-[#4ADE80]" : "text-[#F4F5F7]"
                }`}
              >
                {todayLog.generalExpEarned}/{DAILY_GENERAL_EXP_CAP}
              </span>
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[#262A33]">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  isDailyCapped ? "bg-[#4ADE80]" : "bg-[#E5A93C]"
                }`}
                style={{ width: `${dailyPct}%` }}
              />
            </div>
            <p className="mt-1 font-mono text-[10px] text-[#6B7280]" dir="ltr">
              {todayLog.seasonExpEarned}/200 SZN
            </p>
          </div>

          {/* General Level */}
          <div>
            <div className="flex items-center justify-between text-[11px]">
              <span className="inline-flex items-center gap-1 font-semibold text-[#9CA3AF]">
                <Shield className="h-3 w-3 text-[#E5A93C]" />
                <span dir="ltr">
                  Lv. {state.general.level}/{MAX_LEVEL}
                </span>
              </span>
              <span dir="ltr" className="font-mono font-bold text-[#F4F5F7]">
                {state.general.exp}/{EXP_PER_LEVEL}
              </span>
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[#262A33]">
              <div
                className="h-full rounded-full bg-[#E5A93C] transition-all duration-300"
                style={{ width: `${generalPct}%` }}
              />
            </div>
            <p className="mt-1 text-[10px] text-[#6B7280]">
              {state.general.boost > 0
                ? `${t.common.boost} ${toRoman(state.general.boost)}`
                : t.character.generalLevel}
            </p>
          </div>

          {/* Weekly Season Level */}
          <div>
            <div className="flex items-center justify-between text-[11px]">
              <span className="inline-flex items-center gap-1 font-semibold text-[#9CA3AF]">
                <Zap className="h-3 w-3 text-[#4ADE80]" />
                <span dir="ltr">
                  SZN #{state.season.number} · Lv.{state.season.level}
                </span>
              </span>
              <span dir="ltr" className="font-mono font-bold text-[#F4F5F7]">
                {state.season.exp}/{EXP_PER_LEVEL}
              </span>
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[#262A33]">
              <div
                className="h-full rounded-full bg-[#4ADE80] transition-all duration-300"
                style={{ width: `${seasonPct}%` }}
              />
            </div>
            <div className="mt-1 flex items-center gap-1 font-mono text-[10px] text-[#6B7280]">
              <Clock className="h-2.5 w-2.5 shrink-0" />
              <LiveCountdown
                kind="season"
                offsetMs={state.dev.simulatedDayOffset * DAY_MS}
                fallbackTimestamp={state.season.startTimestamp}
                className="inline-block"
              />
            </div>
          </div>
        </div>

        {/* Inline Streak Strip */}
        <div className="mt-3.5 flex flex-wrap items-center gap-2 border-t border-[#262A33] pt-3">
          {streaks.map(({ id, label, current, doneToday, Icon }) => (
            <div
              key={id}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                doneToday
                  ? "border-[#4ADE80]/35 bg-[#4ADE80]/10 text-[#4ADE80]"
                  : "border-[#262A33] bg-[#0E0F12] text-[#9CA3AF]"
              }`}
            >
              <Icon className="h-3 w-3" />
              <span className="font-mono font-bold text-[#F4F5F7]">
                {current}
              </span>
              <span>{label}</span>
            </div>
          ))}
        </div>
      </div>

      {/* New Matte Character Drawer (Bottom Sheet) */}
      <CharacterDrawer
        open={isDrawerOpen}
        onClose={closeDrawer}
        previewId={activePreviewId}
        onSelectPreview={setPreviewId}
        onNavigateToTreasury={() => onOpenStore?.("treasury")}
      />
    </section>
  );
});
