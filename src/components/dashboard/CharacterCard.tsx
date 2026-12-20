"use client";

import { memo, useEffect, useMemo, useState } from "react";
import {
  Check,
  CheckCircle2,
  Clock,
  Coins,
  Crown,
  Flame,
  Info,
  Megaphone,
  Pause,
  Pencil,
  Play,
  Shield,
  ShieldCheck,
  Sparkles,
  Star,
  Trophy,
  UserRound,
  X,
  Zap,
} from "lucide-react";
import { Avatar3DViewer } from "@/components/avatar/Avatar3DViewer";
import { AvatarPickerModal, type AvatarModalTab } from "@/components/avatar/AvatarPickerModal";
import { FocusPointsModal } from "@/components/dashboard/FocusPointsModal";
import { AvatarFrame } from "@/components/AvatarFrame";
import { LiveCountdown } from "@/components/LiveCountdown";
import { getNameColorClass } from "@/components/NameColorText";
import { TitleBadge } from "@/components/TitleBadge";
import { getAvatarById } from "@/lib/avatars";
import { prefetchGlbUrls } from "@/lib/glb-cache";
import {
  PRIORITY_HASHTAG_REGEX,
  PRIORITY_HASHTAG_SPLIT_REGEX,
} from "@/lib/i18n";
import { formatTop3CountLabel, resolveCatalogItem } from "@/lib/items-catalog";
import { getBoostAuraStyle, toRoman } from "@/lib/rarity";
import {
  DAILY_GENERAL_EXP_CAP,
  DAY_MS,
  EXP_PER_LEVEL,
  getActiveSubscriptionTier,
  getItemCopyCount,
  getSubscriptionDaysRemaining,
  getTodoStarStatus,
  MAX_LEVEL,
  STUDY_STAR_EXP,
} from "@/lib/rpg-engine";
import { useAuth } from "@/store/useAuthStore";
import { useGameStore } from "@/store/useGameStore";
import { useLanguage } from "@/store/useLanguageStore";

function renderWithLtrHashtags(text: string) {
  return text.split(PRIORITY_HASHTAG_SPLIT_REGEX).map((part, idx) =>
    PRIORITY_HASHTAG_REGEX.test(part) ? (
      <span key={idx} dir="ltr" className="inline-block font-mono">
        {part}
      </span>
    ) : (
      part
    )
  );
}

function StarSlotIcon({ fill }: { fill: "full" | "half" | "empty" }) {
  if (fill === "full") {
    return (
      <Star className="h-4 w-4 fill-amber-300 text-amber-300 drop-shadow-[0_0_8px_rgba(251,191,36,0.6)]" />
    );
  }
  if (fill === "half") {
    return (
      <span className="relative inline-flex h-4 w-4">
        <Star className="h-4 w-4 text-slate-600" />
        <span className="absolute inset-0 overflow-hidden" style={{ width: "50%" }}>
          <Star className="h-4 w-4 fill-amber-300 text-amber-300" />
        </span>
      </span>
    );
  }
  return <Star className="h-4 w-4 text-slate-700" />;
}

export const CharacterCard = memo(function CharacterCard() {
  const {
    state,
    effectiveNow,
    todayLog,
    todayTasks,
    setUsername,
    toggleAvatarLowPower,
  } = useGameStore();
  const { accountBadges } = useAuth();
  const { isAr, t } = useLanguage();
  const [isEditing, setIsEditing] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [isAvatarModalOpen, setIsAvatarModalOpen] = useState(false);
  const [avatarModalTab, setAvatarModalTab] = useState<AvatarModalTab>("avatars");
  const [isPointsModalOpen, setIsPointsModalOpen] = useState(false);
  const focusPoints = Math.max(0, Math.floor(state.focusPoints ?? 0));

  const selectedAvatar = getAvatarById(state.avatar?.selectedId);
  const lowPowerMode = Boolean(state.avatar?.lowPowerMode);

  useEffect(() => {
    prefetchGlbUrls([selectedAvatar.glbUrl], 1);
  }, [selectedAvatar.glbUrl]);

  const bankedHalfStar: 0 | 0.5 = state.bankedHalfStar === 0.5 ? 0.5 : 0;
  const starStatus = useMemo(
    () => getTodoStarStatus(todayTasks, bankedHalfStar),
    [todayTasks, bankedHalfStar]
  );
  const rewardedStarExp = STUDY_STAR_EXP[todayLog.studyStars] ?? 0;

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
  const boostAura = getBoostAuraStyle(state.general.boost);

  const nowForSub = effectiveNow || state.season.startTimestamp;
  const activeSubTier = getActiveSubscriptionTier(state, nowForSub);
  const activeSubDays = getSubscriptionDaysRemaining(state, nowForSub);

  const generalPct = Math.min(100, (state.general.exp / EXP_PER_LEVEL) * 100);
  const seasonPct = Math.min(100, (state.season.exp / EXP_PER_LEVEL) * 100);
  const dailyPct = Math.min(
    100,
    (todayLog.generalExpEarned / DAILY_GENERAL_EXP_CAP) * 100
  );
  const isDailyCapped = todayLog.generalExpEarned >= DAILY_GENERAL_EXP_CAP;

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

  const streaks = [
    {
      id: "pomodoro",
      label: t.character.streakPomodoro,
      current: state.streaks.pomodoro.current,
      best: state.streaks.pomodoro.best,
      doneToday: todayLog.pomodoroStreakDone,
      Icon: Flame,
      activeText: "text-orange-400",
      activeBg: "border-orange-500/45 bg-orange-500/10",
      donePill: "bg-orange-500/20 text-orange-300",
    },
    {
      id: "tasks",
      label: t.character.streakTasks,
      current: state.streaks.tasks.current,
      best: state.streaks.tasks.best,
      doneToday: todayLog.tasksStreakDone,
      Icon: CheckCircle2,
      activeText: "text-emerald-400",
      activeBg: "border-emerald-500/45 bg-emerald-500/10",
      donePill: "bg-emerald-500/20 text-emerald-300",
    },
    {
      id: "studyHub",
      label: t.character.streakStars,
      current: state.streaks.studyHub.current,
      best: state.streaks.studyHub.best,
      doneToday: todayLog.studyStreakDone,
      Icon: Star,
      activeText: "text-amber-300",
      activeBg: "border-amber-500/45 bg-amber-500/10",
      donePill: "bg-amber-500/20 text-amber-200",
    },
  ];

  return (
    <section
      className={`rpg-panel relative overflow-hidden rounded-2xl border p-5 transition-all duration-300 sm:p-6 ${boostAura.cardAuraClass}`}
    >
      {/* Ambient top accent strip */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-sky-400/40 to-transparent" />

      {/* Top row: Avatar + Identity + Streaks */}
      <div className="flex flex-col gap-5 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex items-center gap-4">
          {/* Avatar + Frame + Boost Aura */}
          <AvatarFrame
            item={frameItem}
            count={frameCount}
            size="md"
            boost={state.general.boost}
            boostTitle={t.character.prestigeBoostTitle(toRoman(state.general.boost))}
            avatarGlowClass={boostAura.avatarGlowClass}
          />

          {/* Identity */}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              {isEditing ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    commitEdit();
                  }}
                  className="flex items-center gap-1.5"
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
                    className="w-44 rounded-lg border border-sky-400/60 bg-slate-900 px-2.5 py-1 text-lg font-bold text-slate-100 outline-none focus:ring-2 focus:ring-sky-500/40"
                    aria-label={t.character.editUsernameAria}
                  />
                  <button
                    type="submit"
                    aria-label={t.character.saveUsernameAria}
                    className="rounded-lg bg-sky-500/20 p-1.5 text-sky-300 transition hover:bg-sky-500/30"
                  >
                    <Check className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsEditing(false)}
                    aria-label={t.character.cancelEditAria}
                    className="rounded-lg bg-slate-800 p-1.5 text-slate-400 transition hover:text-slate-200"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </form>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={startEdit}
                    className="group flex items-center gap-2 text-start"
                    title={t.character.editUsernameTitle}
                  >
                    <h1
                      dir="ltr"
                      className={`truncate text-xl font-extrabold tracking-tight sm:text-2xl ${getNameColorClass(
                        nameColorItem,
                        nameColorCount
                      )}`}
                    >
                      {state.profile.username}
                    </h1>
                    <Pencil className="h-3.5 w-3.5 shrink-0 text-slate-500 opacity-70 transition group-hover:text-sky-400 group-hover:opacity-100" />
                  </button>
                </>
              )}

              {state.general.boost > 0 && (
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold tracking-wide uppercase ${boostAura.badgeClass}`}
                >
                  <Crown className="h-3 w-3" />
                  {t.common.boost} {toRoman(state.general.boost)}
                </span>
              )}
            </div>

            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              {titleItem && (
                <TitleBadge item={titleItem} count={titleCount} size="md" />
              )}
              {accountBadges.role === "owner" && (
                <span className="inline-flex items-center gap-1 rounded-full border border-rose-400/70 bg-rose-500/20 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-amber-200">
                  <Crown className="h-3 w-3 text-amber-300" />
                  {t.common.owner}
                </span>
              )}
              {accountBadges.role === "admin" && (
                <span className="inline-flex items-center gap-1 rounded-full border border-cyan-400/60 bg-cyan-500/15 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-cyan-200">
                  <ShieldCheck className="h-3 w-3" />
                  {t.common.admin}
                </span>
              )}
              {accountBadges.isPromoter && (
                <span className="inline-flex items-center gap-1 rounded-full border border-fuchsia-400/60 bg-fuchsia-500/15 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-fuchsia-200">
                  <Megaphone className="h-3 w-3" />
                  {t.common.promoter}
                </span>
              )}
              {accountBadges.top3Finishes > 0 && (
                <span dir="ltr" className="inline-flex items-center gap-1 rounded-full border border-amber-400/60 bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-200">
                  <Trophy className="h-3 w-3" />
                  Top 3 ×{formatTop3CountLabel(accountBadges.top3Finishes)}
                </span>
              )}
              {accountBadges.isFirstTrial && (
                <span className="platinum-pearl-badge inline-flex items-center rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold tracking-wide">
                  {t.common.firstTrial}
                </span>
              )}
              {activeSubTier !== "none" && (
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold ${
                    activeSubTier === "legendary"
                      ? "border-amber-300/70 bg-amber-500/20 text-amber-200"
                      : activeSubTier === "premium"
                      ? "border-purple-400/70 bg-purple-500/20 text-purple-200"
                      : "border-sky-400/60 bg-sky-500/15 text-sky-200"
                  }`}
                >
                  <Zap className="h-3 w-3" />
                  {t.topUp.activeSubLabel(activeSubTier, activeSubDays)}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* 3 Independent Streak Counters */}
        <div className="grid grid-cols-3 gap-2 sm:gap-3 xl:w-auto">
          {streaks.map((s) => {
            const Icon = s.Icon;
            return (
              <div
                key={s.id}
                className={`flex flex-col items-center justify-center rounded-xl border px-2.5 py-2.5 text-center transition sm:px-4 ${
                  s.doneToday
                    ? s.activeBg
                    : "border-slate-700/70 bg-slate-900/60"
                }`}
              >
                <div className="flex items-center gap-1.5">
                  <Icon
                    className={`h-4 w-4 ${
                      s.doneToday || s.current > 0
                        ? s.activeText
                        : "text-slate-500"
                    }`}
                  />
                  <span className="font-mono text-lg font-bold text-slate-100 sm:text-xl">
                    {s.current}
                  </span>
                </div>
                <span className="mt-0.5 text-[11px] font-medium text-slate-400">
                  {s.label}
                </span>
                <span
                  className={`mt-1 rounded-full px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide ${
                    s.doneToday
                      ? s.donePill
                      : "bg-slate-800/80 text-slate-500"
                  }`}
                >
                  {s.doneToday ? t.character.done : `${t.character.bestPrefix} ${s.best}`}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Progress Bars Grid */}
      <div className="mt-5 grid gap-3.5 md:grid-cols-3">
        {/* General Level (Permanent, 1x EXP) */}
        <div className="rounded-xl border border-slate-700/60 bg-slate-950/55 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Shield className="h-4 w-4 text-sky-400" />
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                {t.character.generalLevel}
              </span>
            </div>
            <span dir="ltr" className="rounded bg-sky-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-sky-300">
              1x EXP
            </span>
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span dir="ltr" className="font-mono text-lg font-bold text-slate-100">
              Lv. {state.general.level}
              <span className="text-xs font-normal text-slate-500">
                {" "}
                / {MAX_LEVEL}
              </span>
            </span>
            <span dir="ltr" className="font-mono text-xs text-slate-400">
              {state.general.exp} / {EXP_PER_LEVEL} EXP
            </span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-800/90">
            <div
              className="h-full rounded-full bg-gradient-to-r from-sky-500 to-cyan-300 transition-all duration-500"
              style={{ width: `${generalPct}%` }}
            />
          </div>
          <p className="mt-1.5 text-[11px] text-slate-500">
            {t.character.generalResetHint}{" "}
            <span dir="ltr" className="text-sky-300">Boost +1</span>
          </p>
        </div>

        {/* Weekly Season Level (7-Day Cycle, 2x EXP) */}
        <div className="rounded-xl border border-purple-500/35 bg-slate-950/55 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Zap className="h-4 w-4 text-purple-400" />
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                {t.character.seasonPrefix} #{state.season.number}
              </span>
            </div>
            <span dir="ltr" className="rounded bg-purple-500/20 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-purple-300">
              2x EXP
            </span>
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span dir="ltr" className="font-mono text-lg font-bold text-slate-100">
              Lv. {state.season.level}
              <span className="text-xs font-normal text-slate-500">
                {" "}
                / {MAX_LEVEL}
              </span>
            </span>
            <span dir="ltr" className="font-mono text-xs text-slate-400">
              {state.season.exp} / {EXP_PER_LEVEL} EXP
            </span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-800/90">
            <div
              className="h-full rounded-full bg-gradient-to-r from-purple-500 via-fuchsia-400 to-amber-300 transition-all duration-500"
              style={{ width: `${seasonPct}%` }}
            />
          </div>
          <div className="mt-1.5 flex items-center gap-1.5 font-mono text-[11px] text-purple-300/90">
            <Clock className="h-3 w-3 shrink-0" />
            <span>
              {t.character.resetIn}{" "}
              <LiveCountdown
                kind="season"
                offsetMs={state.dev.simulatedDayOffset * DAY_MS}
                fallbackTimestamp={state.season.startTimestamp}
                className="inline-block"
              />
            </span>
          </div>
        </div>

        {/* Global Daily EXP Cap */}
        <div
          className={`rounded-xl border p-3.5 transition ${
            isDailyCapped
              ? "border-amber-400/60 bg-amber-950/20"
              : "border-slate-700/60 bg-slate-950/55"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
              {t.character.dailyExpCap}
            </span>
            <span
              className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                isDailyCapped
                  ? "bg-amber-500/20 text-amber-200"
                  : "bg-slate-800 text-slate-400"
              }`}
            >
              {isDailyCapped ? t.character.maxed : t.character.global}
            </span>
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span dir="ltr" className="font-mono text-lg font-bold text-slate-100">
              {todayLog.generalExpEarned}
              <span className="text-xs font-normal text-slate-500">
                {" "}
                / {DAILY_GENERAL_EXP_CAP}
              </span>
            </span>
            <span dir="ltr" className="font-mono text-xs text-purple-300">
              {todayLog.seasonExpEarned} / 200 SZN
            </span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-800/90">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                isDailyCapped
                  ? "bg-gradient-to-r from-amber-400 to-orange-400"
                  : "bg-gradient-to-r from-emerald-500 to-teal-300"
              }`}
              style={{ width: `${dailyPct}%` }}
            />
          </div>
          <p className="mt-1.5 text-[11px] text-slate-500">
            {isDailyCapped
              ? t.character.capHitHint
              : t.character.genExpLeft(DAILY_GENERAL_EXP_CAP - todayLog.generalExpEarned)}
          </p>
        </div>
      </div>

      {/* 3D Character Stage + Controls */}
      <div className="mt-4 flex flex-col items-center gap-3 rounded-2xl border border-slate-800/80 bg-gradient-to-b from-slate-900/70 via-slate-950/85 to-[#060913] p-3 sm:flex-row sm:items-center sm:justify-between sm:p-4">
        <div className="flex w-full flex-col items-center gap-3 sm:w-auto sm:flex-row">
          <div className="relative h-48 w-44 shrink-0 overflow-hidden rounded-2xl border border-slate-700/70 bg-slate-950/80 [contain:layout_style_paint] sm:h-48 sm:w-44">
            <Avatar3DViewer
              avatarId={selectedAvatar.id}
              boost={state.general.boost}
              lowPowerMode={lowPowerMode}
              paused={isAvatarModalOpen || isPointsModalOpen}
            />
          </div>
          <div className="text-center sm:text-start">
            <p className="text-sm font-extrabold text-slate-100">
              {isAr ? selectedAvatar.nameAr : selectedAvatar.nameEn}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-400">
              {isAr ? selectedAvatar.roleAr : selectedAvatar.roleEn}
            </p>
            <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5 sm:justify-start">
              <span className="inline-flex items-center gap-1 rounded-full border border-sky-400/35 bg-sky-500/10 px-2.5 py-0.5 text-[10px] font-semibold text-sky-200">
                <Sparkles className="h-3 w-3" />
                {t.avatar.auraTierLabel(state.general.boost)}
              </span>
              <button
                type="button"
                onClick={() => setIsPointsModalOpen(true)}
                className="inline-flex items-center gap-1 rounded-full border border-amber-400/45 bg-amber-500/15 px-2.5 py-0.5 font-mono text-[10px] font-bold text-amber-200 transition hover:bg-amber-500/25"
              >
                <Coins className="h-3 w-3" />
                {focusPoints.toLocaleString()} {isAr ? "نقطة" : "pts"}
                <Info className="h-3 w-3 opacity-75" />
              </button>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-end">
          <button
            type="button"
            onClick={toggleAvatarLowPower}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[11px] font-semibold transition ${
              lowPowerMode
                ? "border-amber-400/50 bg-amber-500/15 text-amber-200"
                : "border-slate-700/80 bg-slate-900/80 text-slate-300 hover:text-slate-100"
            }`}
          >
            {lowPowerMode ? (
              <Play className="h-3.5 w-3.5" />
            ) : (
              <Pause className="h-3.5 w-3.5" />
            )}
            {lowPowerMode ? t.avatar.resume3d : t.avatar.pause3d}
          </button>
          <button
            type="button"
            onClick={() => {
              setAvatarModalTab("auras");
              setIsAvatarModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-purple-400/45 bg-purple-500/15 px-3 py-1.5 text-[11px] font-bold text-purple-200 transition hover:bg-purple-500/25"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {isAr ? "الهالات" : "Auras"}
          </button>
          <button
            type="button"
            onClick={() => {
              setAvatarModalTab("avatars");
              setIsAvatarModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-sky-400/45 bg-sky-500/15 px-3.5 py-1.5 text-[11px] font-bold text-sky-200 transition hover:bg-sky-500/25"
          >
            <UserRound className="h-3.5 w-3.5" />
            {t.avatar.changeBtn}
          </button>
        </div>
      </div>

      {/* Daily To-Do 0-5★ Star Meter (Supports Half-Stars & Banking) */}
      <div className="mt-3.5 flex flex-col gap-2.5 rounded-xl border border-amber-400/25 bg-slate-950/60 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <div
            className="flex items-center gap-1"
            dir="ltr"
            aria-label={t.character.starMeterAria(starStatus.combinedStars)}
          >
            {[1, 2, 3, 4, 5].map((idx) => {
              const fill: "full" | "half" | "empty" =
                starStatus.combinedStars >= idx
                  ? "full"
                  : starStatus.combinedStars >= idx - 0.5
                  ? "half"
                  : "empty";
              return <StarSlotIcon key={idx} fill={fill} />;
            })}
          </div>
          <span dir="ltr" className="font-mono text-sm font-bold text-amber-200">
            {starStatus.combinedStars} / 5★
          </span>
          {(bankedHalfStar === 0.5 ||
            starStatus.pendingCarryoverHalfStar === 0.5) && (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/45 bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-200">
              {t.character.halfStarBanked}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span className="font-mono text-slate-400">
            {t.character.rewarded}{" "}
            <strong dir="ltr" className="text-amber-300">{todayLog.studyStars}★</strong>{" "}
            <span dir="ltr">(+{rewardedStarExp} Gen EXP)</span>
          </span>
          {starStatus.isIfFreeOnlyDay ? (
            <span className="text-slate-400">
              {renderWithLtrHashtags(t.character.hintIfFreeOnly)}
            </span>
          ) : starStatus.coreCount > 0 && starStatus.coreCount < 3 ? (
            <span className="text-slate-500">
              {renderWithLtrHashtags(
                t.character.hintLessThan3(starStatus.maxPossibleRawStars)
              )}
            </span>
          ) : starStatus.totalTasks === 0 ? (
            <span className="text-slate-500">
              {renderWithLtrHashtags(t.character.hintEmpty)}
            </span>
          ) : null}
        </div>
      </div>

      {isAvatarModalOpen && (
        <AvatarPickerModal
          open={isAvatarModalOpen}
          initialTab={avatarModalTab}
          onClose={() => setIsAvatarModalOpen(false)}
        />
      )}
      {isPointsModalOpen && (
        <FocusPointsModal
          open={isPointsModalOpen}
          onClose={() => setIsPointsModalOpen(false)}
        />
      )}
    </section>
  );
});
