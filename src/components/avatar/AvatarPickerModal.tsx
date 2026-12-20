"use client";

import { useEffect, useState } from "react";
import { Check, Clock, Coins, Lock, Sparkles, X } from "lucide-react";
import { Avatar3DViewer } from "@/components/avatar/Avatar3DViewer";
import {
  AVATAR_CATALOG,
  formatAvatarCooldown,
  getAvatarById,
  getAvatarSwitchCooldownStatus,
  isAvatarUnlocked,
  type AvatarGender,
} from "@/lib/avatars";
import { fetchStoreSettings } from "@/lib/storage";
import { DEFAULT_STORE_PRICING, getPackagePrice } from "@/lib/topup-catalog";
import { useGameStore } from "@/store/useGameStore";
import { useLanguage } from "@/store/useLanguageStore";
import type { StorePricingConfig } from "@/types/game";

interface AvatarPickerModalProps {
  open: boolean;
  onClose: () => void;
}

export function AvatarPickerModal({ open, onClose }: AvatarPickerModalProps) {
  const {
    state,
    effectiveNow,
    selectAvatar,
    purchaseAvatarWithPoints,
    pushToast,
  } = useGameStore();
  const { isAr, t } = useLanguage();
  const av = t.avatar;

  const avatarState = state.avatar;
  const currentId = getAvatarById(avatarState?.selectedId).id;
  const [previewId, setPreviewId] = useState<string>(currentId);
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

  if (!open) return null;

  const focusPoints = Math.max(0, Math.floor(state.focusPoints ?? 0));
  const getAvatarPointsCost = (item: (typeof AVATAR_CATALOG)[number]) => {
    if (item.packageId) {
      const live = getPackagePrice(pricing, item.packageId);
      if (typeof live.points === "number" && live.points > 0) return Math.floor(live.points);
    }
    return item.defaultPointsPrice ?? 0;
  };

  const previewItem = getAvatarById(previewId);
  const previewPointsCost = getAvatarPointsCost(previewItem);
  const cooldown = getAvatarSwitchCooldownStatus(
    avatarState,
    effectiveNow || undefined
  );
  const isCurrentEquipped =
    Boolean(avatarState?.hasPickedInitial) && previewId === currentId;
  const unlocked = isAvatarUnlocked(avatarState, previewId);

  const visibleAvatars = AVATAR_CATALOG.filter((item) =>
    filter === "all" ? true : item.gender === filter
  );

  const canConfirm =
    unlocked &&
    !isCurrentEquipped &&
    (cooldown.isFirstPick || cooldown.canSwitch);

  const handleUnlockWithPoints = () => {
    if (previewPointsCost <= 0) return;
    const res = purchaseAvatarWithPoints(previewItem.id, previewPointsCost);
    if (!res.ok) {
      if (res.reason === "INSUFFICIENT_POINTS") {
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

  const handleConfirm = () => {
    const res = selectAvatar(previewId);
    if (!res.ok) {
      if (res.reason === "COOLDOWN" && res.remainingMs) {
        pushToast({
          title: av.cooldownToastTitle,
          description: av.cooldownToastDesc(
            formatAvatarCooldown(res.remainingMs, isAr)
          ),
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
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-3 backdrop-blur-sm sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label={av.modalTitle}
    >
      <div className="relative flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-slate-700/80 bg-[#0b1020] shadow-[0_24px_80px_rgba(0,0,0,0.75)]">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-800/80 px-5 py-4">
          <div>
            <h2 className="text-lg font-extrabold text-slate-100">
              {av.modalTitle}
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">{av.modalSubtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.common.close}
            className="rounded-xl border border-slate-700/80 bg-slate-900/80 p-2 text-slate-400 transition hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="grid flex-1 gap-5 overflow-y-auto p-5 lg:grid-cols-12">
          {/* Live 3D Preview */}
          <div className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-gradient-to-b from-slate-900/90 via-slate-950 to-[#060913] p-4 lg:col-span-5">
            <div>
              <div className="flex items-center justify-between gap-2 text-[10px]">
                <span className="inline-flex items-center gap-1 rounded-full border border-sky-400/35 bg-sky-500/10 px-2.5 py-0.5 font-semibold text-sky-200">
                  <Sparkles className="h-3 w-3" />
                  {av.auraTierLabel(state.general.boost)}
                </span>
                <span className="text-slate-500">{av.dragHint}</span>
              </div>

              <div className="relative mt-2 h-64 w-full sm:h-72">
                <Avatar3DViewer
                  avatarId={previewItem.id}
                  boost={state.general.boost}
                  lowPowerMode={false}
                />
              </div>
            </div>

            <div className="mt-3 rounded-xl border border-slate-800/80 bg-slate-950/70 p-3 text-center">
              <p className="text-base font-extrabold text-slate-100">
                {isAr ? previewItem.nameAr : previewItem.nameEn}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-400">
                {isAr ? previewItem.roleAr : previewItem.roleEn}
              </p>
            </div>
          </div>

          {/* Selection Grid */}
          <div className="flex flex-col lg:col-span-7">
            {/* Cooldown + Filter Row */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div
                role="group"
                className="inline-flex rounded-xl border border-slate-700/80 bg-slate-950/70 p-0.5"
              >
                {(
                  [
                    { key: "all", label: av.filterAll },
                    { key: "male", label: av.filterMale },
                    { key: "female", label: av.filterFemale },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setFilter(tab.key)}
                    aria-pressed={filter === tab.key}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                      filter === tab.key
                        ? "bg-sky-500/20 text-sky-200 ring-1 ring-sky-400/50"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-500/15 px-2.5 py-1 font-mono text-[10px] font-bold text-amber-200">
                  <Coins className="h-3 w-3" />
                  {focusPoints.toLocaleString()} {isAr ? "نقطة" : "pts"}
                </span>

                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-semibold ${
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
                    : av.cooldownActive(
                        formatAvatarCooldown(cooldown.remainingMs, isAr)
                      )}
                </span>
              </div>
            </div>

            {/* Cards */}
            <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {visibleAvatars.map((item) => {
                const isSelected = previewId === item.id;
                const isEquipped =
                  Boolean(avatarState?.hasPickedInitial) &&
                  currentId === item.id;
                const itemUnlocked = isAvatarUnlocked(avatarState, item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setPreviewId(item.id)}
                    className={`flex items-center gap-3 rounded-xl border p-3 text-start transition ${
                      isSelected
                        ? "border-sky-400/70 bg-sky-500/15 ring-1 ring-sky-400/40"
                        : "border-slate-800 bg-slate-900/55 hover:border-slate-700 hover:bg-slate-900"
                    }`}
                  >
                    {/* Minimal palette preview orb */}
                    <div
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border"
                      style={{
                        background: `linear-gradient(155deg, ${item.palette.cloak}, ${item.palette.cloakInner})`,
                        borderColor: item.palette.trim,
                      }}
                    >
                      <span
                        className="h-4 w-4 rounded-full"
                        style={{ backgroundColor: item.palette.head }}
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <p className="truncate text-xs font-extrabold text-slate-100">
                          {isAr ? item.nameAr : item.nameEn}
                        </p>
                        {isEquipped ? (
                          <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-bold text-emerald-300">
                            <Check className="h-2.5 w-2.5" />
                            {av.selectedBadge}
                          </span>
                        ) : !itemUnlocked ? (
                          <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-amber-500/15 px-1.5 py-0.5 font-mono text-[9px] font-bold text-amber-200 ring-1 ring-amber-400/35">
                            <Lock className="h-2.5 w-2.5" />
                            {getAvatarPointsCost(item) > 0
                              ? `${getAvatarPointsCost(item).toLocaleString()} ${isAr ? "نقطة" : "pts"}`
                              : av.lockedBadge}
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-0.5 truncate text-[10px] text-slate-400">
                        {isAr ? item.roleAr : item.roleEn}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Shop/points hint banner */}
            <div className="mt-3 rounded-xl border border-dashed border-amber-400/35 bg-amber-500/10 px-3 py-2 text-center text-[11px] font-medium text-amber-200/90">
              {isAr
                ? "يمكنك فتح الشخصيات الحصرية بالنقاط (قريباً نظام كسب النقاط) أو شراؤها مباشرة من المتجر."
                : "Unlock exclusive 3D avatars with Points (earning system coming soon) or purchase them in the Store."}
            </div>

            {/* Footer Confirm */}
            <div className="mt-auto flex items-center justify-end gap-2 pt-4">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-bold text-slate-300 transition hover:text-slate-100"
              >
                {t.common.cancel}
              </button>
              {!unlocked && previewPointsCost > 0 ? (
                <button
                  type="button"
                  onClick={handleUnlockWithPoints}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-300 to-orange-400 px-5 py-2 text-xs font-extrabold text-slate-950 transition hover:from-amber-200 hover:to-orange-300"
                >
                  <Coins className="h-3.5 w-3.5" />
                  {isAr
                    ? `فتح بـ ${previewPointsCost.toLocaleString()} نقطة`
                    : `Unlock (${previewPointsCost.toLocaleString()} pts)`}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!canConfirm}
                  onClick={handleConfirm}
                  className="rounded-xl bg-gradient-to-r from-sky-400 to-cyan-300 px-5 py-2 text-xs font-extrabold text-slate-950 transition hover:from-sky-300 hover:to-cyan-200 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {cooldown.isFirstPick ? av.confirmFreeBtn : av.confirmBtn}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
