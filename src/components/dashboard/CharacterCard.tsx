"use client";

import { characterBoostEnabled } from "@/lib/base-characters";
import { BoostComingSoon, BoostLabel } from "@/components/avatar/BoostComingSoon";
import { memo, useMemo, useRef, useState } from "react";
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
import {
  CharacterDrawer,
  type DrawerMode,
} from "@/components/avatar/CharacterDrawer";
import { AvatarFrame } from "@/components/AvatarFrame";
import { LiveCountdown } from "@/components/LiveCountdown";
import { getNameColorClass } from "@/components/NameColorText";
import { TitleBadge } from "@/components/TitleBadge";
import {
  getAvatarById,
  getBoostAuraMeta,
  getEffectiveBoostAuraTier,
  getEquippedAuraSelection,
  getMaxUnlockedBoostAuraTier,
  type AuraSelection,
} from "@/lib/avatars";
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
    displayAvatar,
    todayLog,
    todayTasks,
    setUsername,
    toggleAvatarLowPower,
  } = useGameStore();
  const { mode, accountBadges } = useAuth();
  const { isAr, t } = useLanguage();

  const [isEditing, setIsEditing] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [soon, setSoon] = useState(false);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [drawerMode, setDrawerMode] = useState<DrawerMode>("characters");
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [previewAuraSelection, setPreviewAuraSelection] =
    useState<AuraSelection>(null);
  const pointerDownPosRef = useRef<{ x: number; y: number } | null>(null);

  const selectedAvatar = getAvatarById(displayAvatar.selectedId);
  const activePreviewId = previewId ?? selectedAvatar.id;
  const previewAvatar = getAvatarById(activePreviewId);
  const lowPowerMode = Boolean(state.avatar?.lowPowerMode);
  const isOwner = mode === "authenticated" && accountBadges.role === "owner";

  const maxUnlockedAura = getMaxUnlockedBoostAuraTier(state.general.boost);
  const equippedAuraSelection = getEquippedAuraSelection(state);
  const effectiveAuraTier = characterBoostEnabled ? getEffectiveBoostAuraTier(state) : 0;
  const effectiveAuraMeta = getBoostAuraMeta(effectiveAuraTier);
  const previewAuraTier =
    previewAuraSelection === null ? maxUnlockedAura : previewAuraSelection;
  const stageAuraTier =
    isDrawerOpen && drawerMode === "auras" ? previewAuraTier : effectiveAuraTier;
  const stageAuraMeta = getBoostAuraMeta(stageAuraTier);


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

  const openDrawer = (initialMode: DrawerMode = "characters") => {
    setPreviewId(selectedAvatar.id);
    setPreviewAuraSelection(equippedAuraSelection);
    setDrawerMode(initialMode);
    setIsDrawerOpen(true);
  };

  const closeDrawer = () => {
    setIsDrawerOpen(false);
    setPreviewId(null);
    setPreviewAuraSelection(equippedAuraSelection);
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
    if (characterBoostEnabled) openDrawer("auras");
    else setSoon(true);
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
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-border-subtle bg-surface px-3.5 py-2.5 sm:px-4">
        <div className="flex min-w-0 items-center gap-3">
          {/* Smart deep-link Avatar Frame */}
          <button
            type="button"
            data-tutorial-id="frame" onClick={handleFrameClick}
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
                  className="w-36 rounded-lg border border-accent-primary bg-background px-2 py-0.5 text-sm font-bold text-foreground outline-none sm:w-44"
                  aria-label={t.character.editUsernameAria}
                />
                <button
                  type="submit"
                  aria-label={t.character.saveUsernameAria}
                  className="rounded-lg bg-accent-primary p-1 text-background"
                >
                  <Check className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setIsEditing(false)}
                  aria-label={t.character.cancelEditAria}
                  className="rounded-lg bg-surface-elevated p-1 text-text-secondary"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </form>
            ) : (
              <button
                type="button"
                data-tutorial-id="name" onClick={startEdit}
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
                <Pencil className="h-3 w-3 shrink-0 text-text-muted opacity-70 transition-colors group-hover:text-accent-primary group-hover:opacity-100" />
              </button>
            )}

            {titleItem && (
              <button
                type="button"
                data-tutorial-id="title" onClick={handleTitleClick}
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
            className="inline-flex h-8 items-center gap-1 rounded-full border border-border-subtle bg-background px-2.5 font-mono text-xs font-bold text-foreground"
            data-tutorial-id="stars" aria-label={t.character.starMeterAria(starStatus.combinedStars)}
            dir="ltr"
          >
            <Star className="h-3.5 w-3.5 fill-accent-primary text-accent-primary" />
            <span>{starStatus.combinedStars}/5★</span>
          </div>

          {isOwner && onOpenOwnerPanel && (
            <button
              type="button"
              onClick={onOpenOwnerPanel}
              title={t.nav.ownerPanel}
              aria-label={t.nav.ownerPanel}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-accent-primary/40 bg-surface-elevated text-accent-primary transition-colors hover:border-accent-primary hover:bg-accent-primary/15"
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
            className="mx-auto h-72 w-full max-w-md rounded-2xl border border-border-subtle bg-surface sm:h-80"
            aria-hidden="true"
          />
        )}

        {/* Click-outside backdrop when drawer is open (portaled to body so transforms cannot trap it) */}
        {isDrawerOpen &&
          typeof document !== "undefined" &&
          createPortal(
            <div
              className="fixed inset-0 z-[85] bg-slate-950/75"
              onClick={closeDrawer}
              aria-hidden="true"
            />,
            document.body
          )}

        <div
          data-oasis-preview={isDrawerOpen ? "" : undefined}
          onPointerDown={handleStagePointerDown}
          onPointerUp={handleStagePointerUp}
          className={
            isDrawerOpen
              ? "fixed inset-x-0 top-0 z-[90] mx-auto flex h-[44dvh] w-full max-w-2xl flex-col bg-background"
              : "relative mx-auto h-72 w-full max-w-md cursor-pointer overflow-hidden rounded-2xl border border-border-subtle bg-background [contain:layout_style_paint] sm:h-80"
          }
          style={{
            backgroundImage: stageAuraMeta
              ? `radial-gradient(ellipse 68% 52% at 50% 42%, ${stageAuraMeta.accentHex}1F, transparent 68%), radial-gradient(ellipse 90% 85% at 50% 50%, transparent 55%, rgba(6,7,10,0.55) 100%)`
              : "radial-gradient(ellipse 68% 48% at 50% 8%, rgba(229,169,60,0.09), transparent 68%), radial-gradient(ellipse 90% 85% at 50% 50%, transparent 55%, rgba(6,7,10,0.55) 100%)",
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
                {drawerMode === "auras" ? (
                  <>
                    <p className="flex items-center gap-1.5 truncate text-sm font-extrabold text-foreground">
                      {stageAuraMeta && (
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{
                            backgroundColor: stageAuraMeta.accentHex,
                            boxShadow: `0 0 8px ${stageAuraMeta.accentHex}`,
                          }}
                        />
                      )}
                      <span className="truncate">
                        {stageAuraMeta
                          ? `Boost ${toRoman(stageAuraMeta.tier)} · ${
                              isAr ? stageAuraMeta.nameAr : stageAuraMeta.nameEn
                            }`
                          : previewAuraSelection === 0
                          ? t.avatar.auraNoneTitle
                          : t.avatar.auraAutoTitle}
                      </span>
                    </p>
                    <p className="truncate text-xs text-text-secondary">
                      {stageAuraMeta
                        ? isAr
                          ? stageAuraMeta.descAr
                          : stageAuraMeta.descEn
                        : previewAuraSelection === 0
                        ? t.avatar.auraNoneDesc
                        : t.avatar.auraAutoDesc}
                    </p>
                  </>
                ) : (
                  <>
                    <p className="truncate text-sm font-extrabold text-foreground">
                      {isAr ? previewAvatar.nameAr : previewAvatar.nameEn}
                    </p>
                    <p className="truncate text-xs text-text-secondary">
                      {isAr ? previewAvatar.roleAr : previewAvatar.roleEn}
                    </p>
                  </>
                )}
              </div>
              <button
                type="button"
                onClick={closeDrawer}
                aria-label={t.common.close}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border-subtle bg-surface text-text-secondary hover:bg-surface-elevated hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* Persistent single WebGL canvas */}
          <div data-tutorial-id="character" className={isDrawerOpen ? "relative min-h-0 flex-1 w-full" : "h-full w-full"}>
            <Avatar3DViewer
              avatarId={activePreviewId}
              boost={stageAuraTier}
              lowPowerMode={isDrawerOpen ? false : lowPowerMode}
              paused={false}
            />
          </div>

          {/* Inline-mode corner controls */}
          {!isDrawerOpen && (
            <>
              {/* Subtle Aura pill (1-tap entry to Aura Tiers & Equip view) */}
              <button
                type="button"
                data-tutorial-id="aura" aria-haspopup="dialog" onClick={handleAuraClick}
                className="absolute start-3 top-3 inline-flex max-w-[68%] items-center gap-1.5 rounded-full border border-border-subtle bg-background/90 px-2.5 py-1 text-xs font-semibold text-foreground transition-colors hover:border-accent-primary/60"
              >
                {!characterBoostEnabled ? <BoostLabel /> : <>
                {effectiveAuraMeta ? (
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{
                      backgroundColor: effectiveAuraMeta.accentHex,
                      boxShadow: `0 0 8px ${effectiveAuraMeta.accentHex}`,
                    }}
                  />
                ) : (
                  <Sparkles className="h-3 w-3 shrink-0 text-accent-primary" />
                )}
                <span className="truncate">
                  {maxUnlockedAura <= 0
                    ? t.avatar.auraPillLabel
                    : effectiveAuraMeta
                    ? `${t.common.boost} ${toRoman(effectiveAuraMeta.tier)} · ${
                        isAr ? effectiveAuraMeta.nameAr : effectiveAuraMeta.nameEn
                      }`
                    : `${t.avatar.auraPillLabel} · ${t.avatar.auraOffShort}`}
                </span>
                {maxUnlockedAura <= 0 && (
                  <Lock className="h-3 w-3 shrink-0 text-text-muted" />
                )}
                </>}
              </button>

              {/* Subtle 3D Pause / Resume button */}
              <button
                type="button"
                data-tutorial-id="power" onClick={toggleAvatarLowPower}
                aria-label={lowPowerMode ? t.avatar.resume3d : t.avatar.pause3d}
                title={lowPowerMode ? t.avatar.resume3d : t.avatar.pause3d}
                className="absolute end-3 top-3 flex h-8 w-8 items-center justify-center rounded-full border border-border-subtle bg-background/90 text-text-secondary transition-colors hover:border-text-muted hover:text-foreground"
              >
                {lowPowerMode ? (
                  <Play className="h-3.5 w-3.5 text-accent-primary" />
                ) : (
                  <Pause className="h-3.5 w-3.5" />
                )}
              </button>

              {/* Bottom name + clear Avatars button */}
              <div className="pointer-events-none absolute inset-x-3 bottom-3 flex items-end justify-between gap-2">
                <div className="min-w-0 rounded-xl border border-border-subtle bg-background/90 px-2.5 py-1">
                  <p className="truncate text-xs font-bold text-foreground">
                    {isAr ? selectedAvatar.nameAr : selectedAvatar.nameEn}
                  </p>
                </div>
                <button
                  type="button"
                  data-tutorial-id="avatars" onClick={()=>{const picker=document.querySelector<HTMLSelectElement>(".coach select");if(picker)picker.focus();else openDrawer("characters")}}
                  className="pointer-events-auto inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border-subtle bg-surface px-3 py-1.5 text-xs font-bold text-accent-primary transition-colors hover:border-accent-primary hover:bg-surface-elevated"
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
      <div className="rounded-2xl border border-border-subtle bg-surface p-4">
        <div className="grid gap-3.5 sm:grid-cols-3">
          {/* Daily General EXP */}
          <div>
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-text-secondary">
                {t.character.dailyExpCap}
              </span>
              <span
                dir="ltr"
                className={`font-mono font-bold ${
                  isDailyCapped ? "text-accent-positive" : "text-foreground"
                }`}
              >
                {todayLog.generalExpEarned}/{DAILY_GENERAL_EXP_CAP}
              </span>
            </div>
            <div data-tutorial-id="daily" className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-track">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  isDailyCapped ? "bg-accent-positive" : "bg-accent-primary"
                }`}
                style={{ width: `${dailyPct}%` }}
              />
            </div>
            <p className="mt-1 font-mono text-xs text-text-muted" dir="ltr">
              {todayLog.seasonExpEarned}/200 SZN
            </p>
          </div>

          {/* General Level */}
          <div>
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1 font-semibold text-text-secondary">
                <Shield className="h-3 w-3 text-accent-primary" />
                <span data-tutorial-id="level" dir="ltr">
                  Lv. {state.general.level}/{MAX_LEVEL}
                </span>
              </span>
              <span dir="ltr" className="font-mono font-bold text-foreground">
                {state.general.exp}/{EXP_PER_LEVEL}
              </span>
            </div>
            <div data-tutorial-id="xp" className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-track">
              <div
                className="h-full rounded-full bg-exp transition-all duration-300"
                style={{ width: `${generalPct}%` }}
              />
            </div>
            <p className="mt-1 text-xs text-text-muted">
              {state.general.boost > 0
                ? `${t.common.boost} ${toRoman(state.general.boost)}`
                : t.character.generalLevel}
            </p>
          </div>

          {/* Weekly Season Level */}
          <div>
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1 font-semibold text-text-secondary">
                <Zap className="h-3 w-3 text-accent-positive" />
                <span dir="ltr">
                  SZN #{state.season.number} · Lv.{state.season.level}
                </span>
              </span>
              <span dir="ltr" className="font-mono font-bold text-foreground">
                {state.season.exp}/{EXP_PER_LEVEL}
              </span>
            </div>
            <div data-tutorial-id="season" className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-track">
              <div
                className="h-full rounded-full bg-exp transition-all duration-300"
                style={{ width: `${seasonPct}%` }}
              />
            </div>
            <div data-tutorial-id="clock" className="mt-1 flex items-center gap-1 font-mono text-xs text-text-muted">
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
        <div className="mt-3.5 flex flex-wrap items-center gap-2 border-t border-border-subtle pt-3">
          {streaks.map(({ id, label, current, doneToday, Icon }) => (
            <div
              data-tutorial-id={id} key={id}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${
                doneToday
                  ? "border-accent-positive/35 bg-accent-positive/10 text-accent-positive"
                  : "border-border-subtle bg-background text-text-secondary"
              }`}
            >
              <Icon className="h-3 w-3" />
              <span className="font-mono font-bold text-foreground">
                {current}
              </span>
              <span>{label}</span>
            </div>
          ))}
        </div>
      </div>

      {/* New Matte Character & Aura Drawer (Bottom Sheet) */}
      {soon && <BoostComingSoon onClose={() => setSoon(false)} />}
      <CharacterDrawer
        open={isDrawerOpen}
        onClose={closeDrawer}
        mode={drawerMode}
        onModeChange={next => next === "auras" ? handleAuraClick() : setDrawerMode(next)}
        previewId={activePreviewId}
        onSelectPreview={setPreviewId}
        previewAuraSelection={previewAuraSelection}
        onSelectPreviewAura={setPreviewAuraSelection}
        onNavigateToTreasury={() => onOpenStore?.("treasury")}
      />
    </section>
  );
});
