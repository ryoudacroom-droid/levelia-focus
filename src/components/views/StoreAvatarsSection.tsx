"use client";
import { avatarPoster, needsStarterChoice } from "@/lib/avatars";
import { AppearanceGroups } from "../oasis/AppearanceGroups";

import { FocusPointsIcon } from "@/components/FocusPointsIcon";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Lock, ShieldAlert, X } from "lucide-react";
import { Avatar3DViewer } from "@/components/avatar/Avatar3DViewer";
import {
  AVATAR_CATALOG,
  formatAvatarCooldown,
  getAvatarById,
  getAvatarEquipEligibility,
  getEffectiveBoostAuraTier,
  isAvatarAdminOnly,
  isAvatarUnlocked,
  type AvatarCatalogItem,
} from "@/lib/avatars";
import { getPackagePrice } from "@/lib/topup-catalog";
import { useAuth } from "@/store/useAuthStore";
import { useGameStore } from "@/store/useGameStore";
import { useLanguage } from "@/store/useLanguageStore";
import type { StorePricingConfig } from "@/types/game";

type ShopCategory = "male" | "female" | "anime";

interface StoreAvatarsSectionProps {
  pricing: StorePricingConfig;
  onGetFocusPoints: () => void;
}

export function StoreAvatarsSection({
  pricing,
  onGetFocusPoints,
}: StoreAvatarsSectionProps) {
  const { accountBadges } = useAuth();
  const {
    state,
    displayAvatar,
    effectiveNow,
    selectAvatar,
    purchaseAvatarWithPoints,
    pushToast,
  } = useGameStore();
  const { isAr, dir, t } = useLanguage();
  const av = t.avatar;

  const [category, setCategory] = useState<ShopCategory>("male");
  const [failedThumbs, setFailedThumbs] = useState<Record<string, boolean>>({});
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [confirmUnlock, setConfirmUnlock] = useState(false);
  const [busyUnlock, setBusyUnlock] = useState(false);

  const isAdminOrOwner =
    accountBadges.role === "owner" || accountBadges.role === "admin";
  const avatarState = displayAvatar;
  const currentEquippedId = getAvatarById(avatarState?.selectedId).id;
  const focusPoints = Math.max(0, Math.floor(state.focusPoints ?? 0));

  const getPointsPrice = (item: AvatarCatalogItem): number => {
    if (item.packageId) {
      const live = getPackagePrice(pricing, item.packageId);
      if (typeof live.points === "number" && live.points > 0) {
        return Math.floor(live.points);
      }
    }
    return item.defaultPointsPrice ?? 0;
  };

  const visibleAvatars = useMemo(() => {
    return AVATAR_CATALOG.filter((item) => {
      // Exclude restricted admin-only avatars from unauthorized players
      if (isAvatarAdminOnly(item, pricing) && !isAdminOrOwner) {
        return false;
      }
      if (category === "anime") return Boolean(item.isAnime);
      if (category === "male") return item.gender === "male" && !item.isAnime;
      return item.gender === "female" && !item.isAnime;
    });
  }, [category, pricing, isAdminOrOwner]);

  const selectedItem = useMemo(
    () => (selectedId ? AVATAR_CATALOG.find((a) => a.id === selectedId) ?? null : null),
    [selectedId]
  );

  // Escape & body scroll lock while preview/unlock sheet is open
  useEffect(() => {
    if (!selectedItem) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSelectedId(null);
        setConfirmUnlock(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [selectedItem]);

  const closeSheet = () => {
    setSelectedId(null);
    setConfirmUnlock(false);
    setBusyUnlock(false);
  };

  const handleEquip = (item: AvatarCatalogItem) => {
    const res = selectAvatar(item.id, pricing);
    if (!res.ok) {
      if (res.reason === "COOLDOWN" && res.remainingMs) {
        const lockedItem = res.lockedFreeAvatarId
          ? getAvatarById(res.lockedFreeAvatarId)
          : null;
        const lockedName = lockedItem
          ? isAr
            ? lockedItem.nameAr
            : lockedItem.nameEn
          : isAr
          ? "شخصيتك المجانية"
          : "your locked free avatar";
        const rem = formatAvatarCooldown(res.remainingMs, isAr);
        pushToast({
          title: av.cooldownToastTitle,
          description: isAr
            ? `مقفل لمدة ${rem} — يمكنك تجهيز ${lockedName} أو أي شخصية من نقاط التركيز`
            : `Locked for ${rem} — You can still equip ${lockedName} or any Focus Points avatar`,
          tone: "warning",
        });
      }
      return;
    }
    pushToast({
      title: av.switchedToastTitle,
      description: av.switchedToastDesc(isAr ? item.nameAr : item.nameEn),
      tone: "level",
    });
  };

  const handleConfirmUnlock = (item: AvatarCatalogItem, cost: number) => {
    if (busyUnlock || cost <= 0) return;
    setBusyUnlock(true);
    const res = purchaseAvatarWithPoints(item.id, cost, pricing);
    setBusyUnlock(false);
    setConfirmUnlock(false);

    if (!res.ok) {
      if (res.reason === "INSUFFICIENT_POINTS") {
        closeSheet();
        onGetFocusPoints();
        return;
      }
      if (res.reason === "ADMIN_ONLY") {
        pushToast({
          title: isAr ? "حصري للإدارة" : "Admin Exclusive",
          description: isAr
            ? "هذه الشخصية متاحة للإدارة فقط حالياً."
            : "This character is currently restricted to Admins/Owners.",
          tone: "warning",
        });
      } else if (res.reason === "ALREADY_OWNED") {
        pushToast({
          title: isAr ? "مملوكة بالفعل" : "Already Owned",
          tone: "info",
        });
      }
      return;
    }

    pushToast({
      title: isAr ? "تم فتح الشخصية!" : "Avatar Unlocked!",
      description: isAr
        ? `تم فتح ${item.nameAr} بنجاح.`
        : `${item.nameEn} is now unlocked in your Characters.`,
      tone: "level",
    });
  };

  const categories: Array<{ id: ShopCategory; label: string }> = [
    { id: "male", label: isAr ? "ذكور" : "Male" },
    { id: "female", label: isAr ? "إناث" : "Female" },
    { id: "anime", label: isAr ? "أنمي" : "Anime" },
  ];

  return (
    <section className="space-y-4">
      {/* Compact Balance Bar + Get Focus Points */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-border-subtle bg-surface px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-accent-primary/35 bg-accent-primary/10 text-accent-primary">
            <FocusPointsIcon className="h-3.5 w-3.5" />
          </span>
          <div className="leading-tight">
            <p className="text-xs font-semibold uppercase tracking-wider text-text-muted">
              {isAr ? "نقاط التركيز" : "Focus Points"}
            </p>
            <p
              dir="ltr"
              className="font-mono text-sm font-extrabold text-foreground"
            >
              {focusPoints.toLocaleString()}{" "}
              <span className="text-xs font-semibold text-text-secondary">
                {isAr ? "نقطة" : "pts"}
              </span>
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onGetFocusPoints}
          className="inline-flex h-11 items-center gap-1.5 rounded-lg bg-accent-primary px-3 text-xs font-extrabold text-background transition-opacity hover:opacity-90"
        >
          <FocusPointsIcon className="h-3 w-3" />
          <span>{isAr ? "احصل على نقاط التركيز" : "Get Focus Points"}</span>
        </button>
      </div>

      {/* 3 Category Segmented Control (Male | Female | Anime — NO All tab) */}
      <div
        role="tablist"
        aria-label={isAr ? "أقسام الشخصيات" : "Avatar categories"}
        className="grid grid-cols-3 gap-1 rounded-xl border border-border-subtle bg-surface p-1"
      >
        {categories.map((cat) => {
          const active = category === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setCategory(cat.id)}
              className={`h-9 rounded-lg text-xs font-bold transition-colors ${
                active
                  ? "bg-accent-primary text-background"
                  : "text-text-secondary hover:text-foreground"
              }`}
            >
              {cat.label}
            </button>
          );
        })}
      </div>

      {/* Collectible Avatar Grid (Static WebP ONLY — ZERO WebGL canvases in grid) */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3 lg:grid-cols-4">
        <AppearanceGroups items={visibleAvatars}>{(item) => {
          const isOwned = isAvatarUnlocked(avatarState, item.id, {
            isAdminOrOwner,
            pricing,
          });
          const isEquipped =
            Boolean(avatarState?.hasPickedInitial) && !needsStarterChoice(avatarState) &&
            currentEquippedId === item.id;
          const isAdminOnly = isAvatarAdminOnly(item, pricing);
          const isStarter = item.tier === "starter";
          const cost = getPointsPrice(item);
          const name = isAr ? item.nameAr : item.nameEn;
          const thumbFailed = Boolean(failedThumbs[item.id]);

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setSelectedId(item.id);
                setConfirmUnlock(false);
              }}
              className={`group flex flex-col overflow-hidden rounded-2xl border bg-surface text-start transition-colors hover:bg-surface-elevated ${
                isEquipped
                  ? "border-accent-primary"
                  : isOwned
                  ? "border-border-subtle hover:border-accent-positive/60"
                  : "border-border-subtle hover:border-accent-primary/60"
              }`}
            >
              <div className="relative aspect-square w-full overflow-hidden bg-background">
                {!thumbFailed ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={avatarPoster(item.id)}
                    alt={name}
                    loading="lazy"
                    decoding="async"
                    onError={() =>
                      setFailedThumbs((prev) =>
                        prev[item.id] ? prev : { ...prev, [item.id]: true }
                      )
                    }
                    className="h-full w-full object-contain p-2 transition-transform duration-200 group-hover:scale-[1.03]"
                  />
                ) : (
                  <div
                    className="flex h-full w-full items-center justify-center"
                    style={{
                      background: `linear-gradient(155deg, ${item.palette.cloak}, ${item.palette.cloakInner})`,
                    }}
                  >
                    <span
                      className="h-10 w-10 rounded-full border-2"
                      style={{
                        backgroundColor: item.palette.head,
                        borderColor: item.palette.trim,
                      }}
                    />
                  </div>
                )}

                {isEquipped && (
                  <span className="absolute start-2 top-2 inline-flex items-center gap-0.5 rounded-full bg-accent-primary px-2 py-0.5 text-xs font-extrabold text-background">
                    {isAr ? "مُجهّزة" : "Equipped"}
                  </span>
                )}
                {isAdminOnly && (
                  <span className="absolute end-2 top-2 inline-flex items-center gap-0.5 rounded-full border border-danger/50 bg-background/90 px-2 py-0.5 text-xs font-bold text-danger">
                    <ShieldAlert className="h-2.5 w-2.5" />
                    {isAr ? "إدارة" : "Admin"}
                  </span>
                )}
                {!isOwned && !isAdminOnly && (
                  <span className="absolute end-2 top-2 flex h-6 w-6 items-center justify-center rounded-full border border-border-subtle bg-background/90 text-text-secondary">
                    <Lock className="h-3 w-3" />
                  </span>
                )}
              </div>

              <div className="flex flex-1 flex-col justify-between gap-1.5 p-3">
                <h3 className="truncate text-xs font-extrabold text-foreground sm:text-[13px]">
                  {name}
                </h3>

                {isOwned ? (
                  <p className="inline-flex items-center gap-1 text-xs font-bold text-accent-positive">
                    <Check className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      {isStarter
                        ? isAr
                          ? "متاحة مجانًا"
                          : "Starter · Owned"
                        : isAr
                        ? "مملوكة"
                        : "Owned"}
                    </span>
                  </p>
                ) : isAdminOnly ? (
                  <p className="text-xs font-semibold text-text-secondary">
                    {isAr ? "حصري للإدارة" : "Admin Exclusive"}
                  </p>
                ) : (
                  <p
                    dir="ltr"
                    className="inline-flex items-center gap-1 font-mono text-xs font-extrabold text-accent-primary"
                  >
                    <FocusPointsIcon className="h-3 w-3 shrink-0" />
                    <span>
                      {cost.toLocaleString()} {isAr ? "نقطة" : "pts"}
                    </span>
                  </p>
                )}
              </div>
            </button>
          );
        }}</AppearanceGroups>
      </div>

      {/* Live 3D Preview & Unlock Sheet (Single lazy Avatar3DViewer while open ONLY) */}
      {selectedItem &&
        typeof document !== "undefined" &&
        createPortal(
          (() => {
            const name = isAr ? selectedItem.nameAr : selectedItem.nameEn;
            const roleDesc = isAr ? selectedItem.roleAr : selectedItem.roleEn;
            const cost = getPointsPrice(selectedItem);
            const isAdminOnly = isAvatarAdminOnly(selectedItem, pricing);
            const isOwned = isAvatarUnlocked(avatarState, selectedItem.id, {
              isAdminOrOwner,
              pricing,
            });
            const isEquipped =
              Boolean(avatarState?.hasPickedInitial) && !needsStarterChoice(avatarState) &&
              currentEquippedId === selectedItem.id;
            const equipElig = getAvatarEquipEligibility(
              avatarState,
              selectedItem.id,
              effectiveNow,
              { isAdminOrOwner, pricing }
            );
            const lockedItem = equipElig.lockedFreeAvatarId
              ? getAvatarById(equipElig.lockedFreeAvatarId)
              : null;
            const lockedLabel = lockedItem
              ? isAr
                ? lockedItem.nameAr
                : lockedItem.nameEn
              : isAr
              ? "شخصيتك المجانية"
              : "your locked free avatar";
            const canEquip = isOwned && !isEquipped && equipElig.canEquip;
            const isBlockedByCooldown =
              isOwned && !isEquipped && equipElig.reason === "COOLDOWN";
            const canAfford = cost > 0 && focusPoints >= cost;
            const missingPoints = Math.max(0, cost - focusPoints);

            return (
              <div
                className="safe-modal-pad fixed inset-0 z-[100] flex items-end justify-center bg-background/90 sm:items-center sm:p-4"
                role="dialog"
                aria-modal="true"
                aria-label={name}
                dir={dir}
                onClick={closeSheet}
              >
                <div
                  className="animate-float-in flex max-h-[90dvh] w-full max-w-md flex-col overflow-hidden rounded-t-2xl border border-border-subtle bg-surface shadow-2xl sm:rounded-2xl"
                  onClick={(e) => e.stopPropagation()}
                >
                  {/* Header */}
                  <div className="flex items-center justify-between border-b border-border-subtle px-4 py-3">
                    <div className="min-w-0">
                      <h2 className="truncate text-base font-extrabold text-foreground">
                        {name}
                      </h2>
                      <p className="truncate text-xs text-text-secondary">
                        {roleDesc}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={closeSheet}
                      aria-label={t.common.close}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border-subtle bg-background text-text-secondary hover:text-foreground"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  {/* Single Shared Live 3D Stage */}
                  <div
                    className="relative h-64 w-full shrink-0 border-b border-border-subtle sm:h-72"
                    style={{
                      background:
                        "radial-gradient(ellipse 65% 55% at 50% 42%, rgba(229,169,60,0.08) 0%, #111318 65%, #0D0F14 100%)",
                    }}
                  >
                    <Avatar3DViewer
                      avatarId={selectedItem.id}
                      boost={getEffectiveBoostAuraTier(state)}
                      lowPowerMode={Boolean(state.avatar?.lowPowerMode)}
                    />
                    {selectedItem.lockRotation && (
                      <span className="absolute start-3 top-3 rounded-full border border-border-subtle bg-background/90 px-2.5 py-0.5 text-xs font-bold text-text-secondary">
                        {isAr ? "عرض أمامي" : "Front View"}
                      </span>
                    )}
                  </div>

                  {/* Price & Action Area */}
                  <div className="space-y-3 p-4">
                    <div className="flex items-center justify-between gap-3 rounded-xl border border-border-subtle bg-background px-3.5 py-2.5 text-xs">
                      <span className="text-text-secondary">
                        {isAr ? "رصيدك الحالي" : "Your Balance"}
                      </span>
                      <span
                        dir="ltr"
                        className="inline-flex items-center gap-1 font-mono font-extrabold text-foreground"
                      >
                        <FocusPointsIcon className="h-3.5 w-3.5 text-accent-primary" />
                        {focusPoints.toLocaleString()} {isAr ? "نقطة" : "pts"}
                      </span>
                    </div>

                    {isOwned ? (
                      isEquipped ? (
                        <button
                          type="button"
                          disabled
                          className="flex h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-accent-primary/40 bg-accent-primary/10 text-xs font-extrabold text-accent-primary"
                        >
                          <Check className="h-4 w-4" />
                          {isAr ? "مُجهّزة حالياً" : "Equipped"}
                        </button>
                      ) : (
                        <div className="space-y-2">
                          {isBlockedByCooldown && (
                            <p className="text-center text-xs font-medium text-accent-primary">
                              {isAr
                                ? `مقفل لمدة ${formatAvatarCooldown(equipElig.remainingMs, true)} — يمكنك تجهيز ${lockedLabel} أو أي شخصية من نقاط التركيز`
                                : `Locked for ${formatAvatarCooldown(equipElig.remainingMs, false)} — You can still equip ${lockedLabel} or any Focus Points avatar`}
                            </p>
                          )}
                          <button
                            type="button"
                            disabled={!canEquip}
                            onClick={() => handleEquip(selectedItem)}
                            className="flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-accent-primary text-xs font-extrabold text-background transition-opacity hover:opacity-90 disabled:opacity-50"
                          >
                            {canEquip
                              ? isAr
                                ? "تجهيز الشخصية"
                                : "Equip"
                              : isAr
                              ? `مقفل · ${formatAvatarCooldown(equipElig.remainingMs, true)}`
                              : `Locked · ${formatAvatarCooldown(equipElig.remainingMs, false)}`}
                          </button>
                        </div>
                      )
                    ) : isAdminOnly ? (
                      <div className="rounded-xl border border-danger/40 bg-danger/10 px-3.5 py-2.5 text-center text-xs font-bold text-danger">
                        {isAr
                          ? "شخصية حصرية للإدارة حالياً"
                          : "Restricted to Admins & Owners"}
                      </div>
                    ) : cost <= 0 ? (
                      <div className="rounded-xl border border-border-subtle bg-background px-3.5 py-2.5 text-center text-xs font-semibold text-text-secondary">
                        {isAr
                          ? "السعر غير مهيّأ حالياً"
                          : "Points price is not currently configured."}
                      </div>
                    ) : canAfford ? (
                      confirmUnlock ? (
                        <div className="space-y-2.5 rounded-xl border border-accent-primary/45 bg-background p-3">
                          <p className="text-center text-xs text-foreground">
                            {isAr
                              ? `تأكيد فتح ${name} مقابل ${cost.toLocaleString()} نقطة تركيز؟`
                              : `Unlock ${name} for ${cost.toLocaleString()} Focus Points?`}
                          </p>
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() => setConfirmUnlock(false)}
                              className="h-10 rounded-xl border border-border-subtle bg-surface text-xs font-bold text-text-secondary hover:text-foreground"
                            >
                              {t.common.cancel}
                            </button>
                            <button
                              type="button"
                              disabled={busyUnlock}
                              onClick={() =>
                                handleConfirmUnlock(selectedItem, cost)
                              }
                              className="h-10 rounded-xl bg-accent-primary text-xs font-extrabold text-background transition-opacity hover:opacity-90 disabled:opacity-60"
                            >
                              {t.common.confirm}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmUnlock(true)}
                          className="flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-accent-primary text-xs font-extrabold text-background transition-opacity hover:opacity-90"
                        >
                          <FocusPointsIcon className="h-4 w-4" />
                          <span dir="ltr">
                            {isAr
                              ? `فتح · ${cost.toLocaleString()} نقطة`
                              : `Unlock · ${cost.toLocaleString()} pts`}
                          </span>
                        </button>
                      )
                    ) : (
                      <div className="space-y-2">
                        <p className="text-center text-xs font-semibold text-text-secondary">
                          {isAr
                            ? `ينقصك ${missingPoints.toLocaleString()} نقطة تركيز لفتح هذه الشخصية`
                            : `You need ${missingPoints.toLocaleString()} more Focus Points to unlock`}
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            closeSheet();
                            onGetFocusPoints();
                          }}
                          className="flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-accent-primary text-xs font-extrabold text-background transition-opacity hover:opacity-90"
                        >
                          <FocusPointsIcon className="h-4 w-4" />
                          {isAr ? "احصل على نقاط التركيز" : "Get Focus Points"}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })(),
          document.body
        )}
    </section>
  );
}
