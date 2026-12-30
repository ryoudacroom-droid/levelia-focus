"use client";
import { Portrait } from "./Portrait";
import { needsStarterChoice } from "@/lib/avatars";
import { characterBoostEnabled } from "@/lib/base-characters";
import { BoostComingSoon, BoostLabel } from "@/components/avatar/BoostComingSoon";
import { AppearanceGroups } from "../oasis/AppearanceGroups";

import { FocusPointsIcon } from "@/components/FocusPointsIcon";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  Award,
  Check,
  Clock,
  Lock,
  ShieldAlert,
  Sparkles,
  X,
} from "lucide-react";
import { Avatar3DViewer } from "@/components/avatar/Avatar3DViewer";
import {
  AVATAR_CATALOG,
  BOOST_AURAS,
  formatAvatarCooldown,
  getAvatarById,
  getAvatarSwitchCooldownStatus,
  isAvatarAdminOnly,
  isAvatarUnlocked,
  type AvatarGender,
} from "@/lib/avatars";
import {
  ACHIEVEMENTS_CATALOG,
  getAchievementCounters,
} from "@/lib/focus-points";
import { fetchStoreSettings } from "@/lib/storage";
import { DEFAULT_STORE_PRICING, getPackagePrice } from "@/lib/topup-catalog";
import { useAuth } from "@/store/useAuthStore";
import { useGameStore } from "@/store/useGameStore";
import { useLanguage } from "@/store/useLanguageStore";
import type { StorePricingConfig } from "@/types/game";

export type AvatarModalTab = "avatars" | "auras" | "achievements";

interface AvatarPickerModalProps {
  open: boolean;
  onClose: () => void;
  initialTab?: AvatarModalTab;
}

export function AvatarPickerModal({
  open,
  onClose,
  initialTab = "avatars",
}: AvatarPickerModalProps) {
  const { accountBadges } = useAuth();
  const {
    state,
    displayAvatar,
    effectiveNow,
    selectAvatar,
    purchaseAvatarWithPoints,
    claimAchievement,
    pushToast,
  } = useGameStore();
  const { isAr, t } = useLanguage();
  const av = t.avatar;

  const isAdminOrOwner =
    accountBadges.role === "owner" || accountBadges.role === "admin";
  const avatarState = displayAvatar;
  const currentId = getAvatarById(avatarState?.selectedId).id;

  const [tabChoice, setActiveTab] = useState<AvatarModalTab>(initialTab);
  const activeTab = !characterBoostEnabled && tabChoice === "auras" ? "avatars" : tabChoice;
  const [soon, setSoon] = useState(false);
  const [previewId, setPreviewId] = useState<string>(currentId);
  const [previewBoost, setPreviewBoost] = useState<number>(state.general.boost);
  const [filter, setFilter] = useState<"all" | AvatarGender>("all");
  const [pricing, setPricing] = useState<StorePricingConfig>(DEFAULT_STORE_PRICING);

  useEffect(() => {
    if (!open) return;
    let active = true;
    void fetchStoreSettings().then((res) => {
      if (active && res.settings?.pricing_config) {
        setPricing({
          ...DEFAULT_STORE_PRICING,
          ...res.settings.pricing_config,
        });
      }
    });
    return () => {
      active = false;
    };
  }, [open]);

  // Body scroll lock + Escape key close while modal is open
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setPreviewBoost(state.general.boost);
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose, state.general.boost]);

  if (!open || typeof document === "undefined") return null;

  const focusPoints = Math.max(0, Math.floor(state.focusPoints ?? 0));
  const getAvatarPointsCost = (item: (typeof AVATAR_CATALOG)[number]) => {
    if (item.packageId) {
      const live = getPackagePrice(pricing, item.packageId);
      if (typeof live.points === "number" && live.points > 0) {
        return Math.floor(live.points);
      }
    }
    return item.defaultPointsPrice ?? 0;
  };

  const previewItem = getAvatarById(previewId);
  const previewIsAdminOnly = isAvatarAdminOnly(previewItem, pricing);
  const previewPointsCost = getAvatarPointsCost(previewItem);
  const displayBoost = activeTab === "auras" ? previewBoost : state.general.boost;
  const cooldown = getAvatarSwitchCooldownStatus(
    avatarState,
    effectiveNow || undefined
  );
  const isCurrentEquipped =
    Boolean(avatarState?.hasPickedInitial) && !needsStarterChoice(avatarState) && previewId === currentId;
  const unlocked = isAvatarUnlocked(avatarState, previewId, {
    isAdminOrOwner,
    pricing,
  });

  const visibleAvatars = AVATAR_CATALOG.filter((item) =>
    filter === "all" ? true : item.gender === filter
  );

  const counters = getAchievementCounters(state);
  const claimedIds = state.claimedAchievementIds ?? [];

  const canConfirm =
    unlocked &&
    !isCurrentEquipped &&
    (cooldown.isFirstPick || cooldown.canSwitch);

  const handleClose = () => {
    setPreviewBoost(state.general.boost);
    onClose();
  };

  const handleUnlockWithPoints = () => {
    if (previewIsAdminOnly || previewPointsCost <= 0) return;
    const res = purchaseAvatarWithPoints(
      previewItem.id,
      previewPointsCost,
      pricing
    );
    if (!res.ok) {
      if (res.reason === "ADMIN_ONLY") {
        pushToast({
          title: isAr ? "حصري للإدارة" : "Admin Exclusive",
          description: isAr
            ? "هذه الشخصية متاحة للإدارة فقط حالياً."
            : "This character is currently restricted to Admins/Owners.",
          tone: "warning",
        });
      } else if (res.reason === "INSUFFICIENT_POINTS") {
        pushToast({
          title: isAr ? "نقاط غير كافية" : "Not enough points",
          description: isAr
            ? `تحتاج ${previewPointsCost.toLocaleString()} نقطة لفتح هذه الشخصية أو يمكنك شراؤها من المتجر.`
            : `You need ${previewPointsCost.toLocaleString()} points to unlock this avatar, or buy it in the Store.`,
          tone: "warning",
        });
      }
      return;
    }
    pushToast({
      title: isAr ? "تم فتح الشخصية!" : "Avatar Unlocked!",
      description: isAr
        ? `تم فتح ${previewItem.nameAr} بنجاح.`
        : `${previewItem.nameEn} is now unlocked.`,
      tone: "level",
    });
  };

  const handleClaimAchievement = (id: string, title: string) => {
    const res = claimAchievement(id);
    if (res.ok) {
      pushToast({
        title: isAr
          ? `تم استلام +${res.pointsAwarded} نقطة!`
          : `Claimed +${res.pointsAwarded} pts!`,
        description: title,
        focusPointsIcon: true,
        tone: "level",
      });
    }
  };

  const handleConfirm = () => {
    const res = selectAvatar(previewId, pricing);
    if (!res.ok) {
      if (res.reason === "COOLDOWN" && res.remainingMs) {
        pushToast({
          title: av.cooldownToastTitle,
          description: av.cooldownToastDesc(
            formatAvatarCooldown(res.remainingMs, isAr)
          ),
          tone: "warning",
        });
      } else if (res.reason === "LOCKED") {
        pushToast({
          title: isAr ? "شخصية مقفلة" : "Avatar Locked",
          description: isAr
            ? "هذه الشخصية مخصصة للإدارة أو تحتاج لفتحها أولاً."
            : "This avatar is Admin-only or locked.",
          tone: "warning",
        });
      }
      return;
    }
    pushToast({
      title: av.switchedToastTitle,
      description: av.switchedToastDesc(
        isAr ? previewItem.nameAr : previewItem.nameEn
      ),
      tone: "level",
    });
    handleClose();
  };

  const activeAuraMeta = BOOST_AURAS.find((a) => a.tier === displayBoost);

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 p-3  sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label={av.modalTitle}
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      {soon && <BoostComingSoon onClose={() => setSoon(false)} />}
      <div className="relative flex h-[min(90dvh,740px)] max-h-[90dvh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-700/80 bg-[#0b1020] shadow-[0_24px_80px_rgba(0,0,0,0.75)]">
        {/* Zone 1: Fixed Header (shrink-0) */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-800/80 px-4 py-3 sm:px-5 sm:py-3.5">
          <div className="min-w-0">
            <h2 className="truncate text-base font-extrabold text-slate-100 sm:text-lg">
              {av.modalTitle}
            </h2>
            <p className="mt-0.5 truncate text-xs text-slate-400">
              {av.modalSubtitle}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-500/15 px-2.5 py-1 font-mono text-xs font-bold text-amber-200">
              <FocusPointsIcon className="h-3.5 w-3.5" />
              {focusPoints.toLocaleString()} {isAr ? "نقطة" : "pts"}
            </span>
            <button
              type="button"
              onClick={handleClose}
              aria-label={t.common.close}
              className="rounded-xl border border-slate-700/80 bg-slate-900/80 p-2 text-slate-400 transition hover:text-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Zone 2: Body Container */}
        <div className="min-h-0 flex-1 overflow-y-auto lg:grid lg:h-full lg:grid-cols-[360px_1fr] lg:overflow-hidden">
          {/* Left Column: 3D Showcase + Info + Primary Action */}
          <div className="flex flex-col gap-3 border-b border-slate-800/80 p-4 lg:h-full lg:min-h-0 lg:overflow-y-auto lg:border-b-0 lg:border-e">
            <div className="flex shrink-0 items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1 rounded-full border border-sky-400/35 bg-sky-500/10 px-2.5 py-0.5 font-semibold text-sky-200">
                <Sparkles className="h-3 w-3" />
                {!characterBoostEnabled ? <BoostLabel /> : activeAuraMeta
                  ? `Boost ${displayBoost} · ${isAr ? activeAuraMeta.nameAr : activeAuraMeta.nameEn}`
                  : av.auraTierLabel(displayBoost)}
              </span>
              <span className="text-slate-500">
                {previewItem.lockRotation
                  ? isAr
                    ? "عرض أمامي"
                    : "Front View"
                  : av.dragHint}
              </span>
            </div>

            <div className="relative h-[240px] w-full shrink-0 overflow-hidden rounded-2xl border border-slate-800 bg-gradient-to-b from-slate-900/90 via-slate-950 to-[#060913] sm:h-[260px] lg:h-[300px]">
              <Avatar3DViewer
                avatarId={previewItem.id}
                boost={displayBoost}
                lowPowerMode={false}
              />
            </div>

            <div className="shrink-0 rounded-xl border border-slate-800/80 bg-slate-950/75 p-3 text-center">
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                <p className="text-sm font-extrabold text-slate-100 sm:text-base">
                  {isAr ? previewItem.nameAr : previewItem.nameEn}
                </p>
                {previewIsAdminOnly && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-rose-400/50 bg-gradient-to-r from-amber-500/20 to-rose-500/25 px-2 py-0.5 text-xs font-bold text-amber-200">
                    <ShieldAlert className="h-2.5 w-2.5" />
                    {isAr ? "حصري للإدارة" : "Admin Exclusive"}
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs text-slate-400">
                {activeTab === "auras" && activeAuraMeta
                  ? isAr
                    ? activeAuraMeta.descAr
                    : activeAuraMeta.descEn
                  : isAr
                  ? previewItem.roleAr
                  : previewItem.roleEn}
              </p>
            </div>

            {/* Cooldown Status */}
            <div className="flex shrink-0 items-center justify-center">
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold ${
                  cooldown.isFirstPick
                    ? "border-emerald-400/45 bg-emerald-500/15 text-emerald-200"
                    : cooldown.canSwitch
                    ? "border-sky-400/45 bg-sky-500/15 text-sky-200"
                    : "border-amber-400/45 bg-amber-500/15 text-amber-200"
                }`}
              >
                <Clock className="h-3 w-3" />
                {cooldown.isFirstPick
                  ? av.freeFirstPick
                  : cooldown.canSwitch
                  ? av.weeklySwitchReady
                  : av.cooldownActive(formatAvatarCooldown(cooldown.remainingMs, isAr))}
              </span>
            </div>

            {/* Primary Action Button */}
            <div className="mt-auto shrink-0 pt-1">
              {previewIsAdminOnly && !isAdminOrOwner ? (
                <div className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-rose-500/45 bg-rose-950/30 py-2.5 text-xs font-extrabold text-rose-200">
                  <ShieldAlert className="h-4 w-4" />
                  {isAr ? "حصرية للإدارة فقط" : "Admin / Owner Only"}
                </div>
              ) : !unlocked && previewPointsCost > 0 ? (
                <button
                  type="button"
                  onClick={handleUnlockWithPoints}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-300 to-orange-400 py-2.5 text-xs font-extrabold text-slate-950 transition hover:from-amber-200 hover:to-orange-300"
                >
                  <FocusPointsIcon className="h-3.5 w-3.5" />
                  {isAr
                    ? `فتح بـ ${previewPointsCost.toLocaleString()} نقطة`
                    : `Unlock (${previewPointsCost.toLocaleString()} pts)`}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!canConfirm}
                  onClick={handleConfirm}
                  className="w-full rounded-xl bg-gradient-to-r from-sky-400 to-cyan-300 py-2.5 text-xs font-extrabold text-slate-950 transition hover:from-sky-300 hover:to-cyan-200 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {isCurrentEquipped
                    ? isAr
                      ? "مُفعّلة حالياً ✓"
                      : "Currently Equipped ✓"
                    : cooldown.isFirstPick
                    ? av.confirmFreeBtn
                    : av.confirmBtn}
                </button>
              )}
            </div>
          </div>

          {/* Right Column: Pinned Tabs + Independently Scrollable List */}
          <div className="flex flex-col p-4 lg:h-full lg:min-h-0 lg:overflow-hidden">
            {/* Pinned Tabs Bar (shrink-0 mb-3) */}
            <div className="mb-3 flex shrink-0 flex-wrap items-center justify-between gap-2">
              <div className="inline-flex rounded-xl border border-slate-700/80 bg-slate-950/70 p-0.5">
                {(
                  [
                    { key: "avatars", label: isAr ? "الشخصيات" : "Avatars" },
                    {
                      key: "auras",
                      label: isAr ? "الهالات (1–10)" : "Boost Auras (1–10)",
                    },
                    { key: "achievements", label: isAr ? "الإنجازات" : "Achievements" },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => tab.key === "auras" && !characterBoostEnabled ? setSoon(true) : setActiveTab(tab.key)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                      activeTab === tab.key
                        ? "bg-sky-500/20 text-sky-200 ring-1 ring-sky-400/50"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    {tab.key === "auras" && !characterBoostEnabled ? <BoostLabel /> : tab.label}
                  </button>
                ))}
              </div>

              {activeTab === "avatars" && (
                <div className="inline-flex rounded-xl border border-slate-700/80 bg-slate-950/70 p-0.5">
                  {(
                    [
                      { key: "all", label: av.filterAll },
                      { key: "male", label: av.filterMale },
                      { key: "female", label: av.filterFemale },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.key}
                      type="button"
                      onClick={() => setFilter(f.key)}
                      className={`rounded-lg px-2 py-1 text-xs font-semibold transition ${
                        filter === f.key
                          ? "bg-sky-500/20 text-sky-200"
                          : "text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Independently Scrollable List Container */}
            <div className="space-y-3 pe-1 pb-4 lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
              {activeTab === "avatars" && (
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <AppearanceGroups items={visibleAvatars}>{(item) => {
                    const isSelected = previewId === item.id;
                    const isEquipped =
                      Boolean(avatarState?.hasPickedInitial) && !needsStarterChoice(avatarState) &&
                      currentId === item.id;
                    const itemAdminOnly = isAvatarAdminOnly(item, pricing);
                    const itemUnlocked = isAvatarUnlocked(avatarState, item.id, {
                      isAdminOrOwner,
                      pricing,
                    });
                    const cost = getAvatarPointsCost(item);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setPreviewId(item.id)}
                        className={`flex items-center gap-3 rounded-xl border p-3 text-start transition ${
                          isSelected
                            ? "border-sky-400/70 bg-sky-500/15 ring-1 ring-sky-400/40"
                            : itemAdminOnly
                            ? "border-amber-500/35 bg-gradient-to-br from-rose-950/20 to-slate-900/70 hover:border-amber-400/55"
                            : "border-slate-800 bg-slate-900/55 hover:border-slate-700 hover:bg-slate-900"
                        }`}
                      >
                        <div
                          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border"
                          style={{
                            background: `linear-gradient(155deg, ${item.palette.cloak}, ${item.palette.cloakInner})`,
                            borderColor: item.palette.trim,
                          }}
                        >
                          <Portrait id={item.id} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center justify-between gap-1">
                            <p className="truncate text-xs font-extrabold text-slate-100">
                              {isAr ? item.nameAr : item.nameEn}
                            </p>
                            {isEquipped ? (
                              <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-emerald-500/20 px-1.5 py-0.5 text-xs font-bold text-emerald-300">
                                <Check className="h-2.5 w-2.5" />
                                {av.selectedBadge}
                              </span>
                            ) : itemAdminOnly ? (
                              <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-rose-400/45 bg-gradient-to-r from-amber-500/20 to-rose-500/25 px-1.5 py-0.5 text-xs font-bold text-amber-200">
                                <ShieldAlert className="h-2.5 w-2.5" />
                                {isAr ? "حصري للإدارة" : "Admin Only"}
                              </span>
                            ) : !itemUnlocked ? (
                              <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-amber-500/15 px-1.5 py-0.5 font-mono text-xs font-bold text-amber-200 ring-1 ring-amber-400/35">
                                <Lock className="h-2.5 w-2.5" />
                                {cost > 0 && <FocusPointsIcon />}
                                {cost > 0
                                  ? `${cost.toLocaleString()} ${isAr ? "نقطة" : "pts"}`
                                  : av.lockedBadge}
                              </span>
                            ) : null}
                          </div>
                          <p className="mt-0.5 truncate text-xs text-slate-400">
                            {isAr ? item.roleAr : item.roleEn}
                          </p>
                        </div>
                      </button>
                    );
                  }}</AppearanceGroups>
                </div>
              )}

              {activeTab === "auras" && (
                <div className="space-y-2.5">
                  <p className="text-xs text-slate-400">
                    {isAr
                      ? "عاين جميع هالات Boost 1 إلى 10 بحرية! الهالات تُفتح حصرياً بالوصول لمستوى Boost المقابل ولا تُباع في المتجر."
                      : "Preview all 10 luxury Boost auras freely! Auras unlock strictly through Character Boost progression and are never sold."}
                  </p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {BOOST_AURAS.map((aura) => {
                      const isUnlocked = state.general.boost >= aura.tier;
                      const isActive = state.general.boost === aura.tier;
                      const isPreviewing = previewBoost === aura.tier;
                      return (
                        <button
                          key={aura.tier}
                          type="button"
                          onClick={() => setPreviewBoost(aura.tier)}
                          className={`rounded-xl border p-3 text-start transition ${
                            isPreviewing
                              ? "border-sky-400/80 bg-sky-500/15 ring-1 ring-sky-400/40"
                              : "border-slate-800 bg-slate-900/55 hover:border-slate-700"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="flex items-center gap-2 text-xs font-extrabold text-slate-100">
                              <span
                                className="h-3 w-3 shrink-0 rounded-full"
                                style={{
                                  backgroundColor: aura.accentHex,
                                  boxShadow: `0 0 10px ${aura.accentHex}`,
                                }}
                              />
                              Boost {aura.tier} · {isAr ? aura.nameAr : aura.nameEn}
                            </span>
                            <span
                              className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-bold ${
                                isActive
                                  ? "bg-emerald-500/20 text-emerald-300"
                                  : isUnlocked
                                  ? "bg-sky-500/20 text-sky-200"
                                  : "bg-slate-800 text-slate-400"
                              }`}
                            >
                              {isActive
                                ? isAr
                                  ? "نشطة"
                                  : "Active"
                                : isUnlocked
                                ? isAr
                                  ? "مفتوحة"
                                  : "Unlocked"
                                : isAr
                                ? `Boost ${aura.tier}`
                                : `Boost ${aura.tier}`}
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-slate-400">
                            {isAr ? aura.descAr : aura.descEn}
                          </p>
                        </button>
                      );
                    })}

                    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-amber-400/35 bg-amber-950/10 p-4 text-center sm:col-span-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-amber-200">
                        <Lock className="h-3.5 w-3.5" />
                        {isAr ? "قريباً · Boost 11+" : "Coming Soon · Boost 11+"}
                      </span>
                      <p className="mt-1 text-xs text-amber-200/70">
                        {isAr
                          ? "هالات أسطورية جديدة قيد التصميم لتحديثات قادمة."
                          : "New celestial prestige auras are coming in a future update."}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === "achievements" && (
                <div className="space-y-2">
                  {ACHIEVEMENTS_CATALOG.map((ach) => {
                    const current = counters[ach.category];
                    const claimed = claimedIds.includes(ach.id);
                    const reached = current >= ach.target;
                    const pct = Math.min(100, (current / Math.max(1, ach.target)) * 100);
                    return (
                      <div
                        key={ach.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/55 p-3"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <Award
                              className={`h-4 w-4 shrink-0 ${
                                claimed
                                  ? "text-emerald-400"
                                  : reached
                                  ? "text-amber-300"
                                  : "text-slate-500"
                              }`}
                            />
                            <p className="truncate text-xs font-extrabold text-slate-100">
                              {isAr ? ach.titleAr : ach.titleEn}
                            </p>
                            <span className="shrink-0 rounded-full bg-amber-500/15 px-2 py-0.5 font-mono text-xs font-bold text-amber-200">
                              <FocusPointsIcon className="me-1 inline-block" />
                              +{ach.points} {isAr ? "نقطة" : "pts"}
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs text-slate-400">
                            {isAr ? ach.descAr : ach.descEn}
                          </p>
                          <div className="mt-1.5 flex items-center gap-2">
                            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-800">
                              <div
                                className="h-full rounded-full bg-gradient-to-r from-amber-400 to-sky-400"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            <span dir="ltr" className="font-mono text-xs text-slate-400">
                              {Math.min(current, ach.target)} / {ach.target}
                            </span>
                          </div>
                        </div>
                        {claimed ? (
                          <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/20 px-2.5 py-1.5 text-xs font-bold text-emerald-300">
                            <Check className="h-3 w-3" />
                            {isAr ? "تم الاستلام" : "Claimed"}
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={!reached}
                            onClick={() =>
                              handleClaimAchievement(
                                ach.id,
                                isAr ? ach.titleAr : ach.titleEn
                              )
                            }
                            className="rounded-lg bg-gradient-to-r from-amber-300 to-orange-400 px-3 py-1.5 text-xs font-extrabold text-slate-950 transition hover:from-amber-200 hover:to-orange-300 disabled:cursor-not-allowed disabled:opacity-35"
                          >
                            {isAr ? "استلام" : "Claim"}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
