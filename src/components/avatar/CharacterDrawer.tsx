"use client";
import { needsStarterChoice } from "@/lib/avatars";
import { characterBoostEnabled } from "@/lib/base-characters";
import { BoostLabel } from "@/components/avatar/BoostComingSoon";
import { avatarPoster } from "@/lib/avatars";
import { AppearanceGroups } from "../oasis/AppearanceGroups";

import { FocusPointsIcon } from "@/components/FocusPointsIcon";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  Check,
  Clock,
  Lock,
  ShieldAlert,
  Sparkles,
  UserRound,
  X,
} from "lucide-react";
import {
  AuraEquipFooter,
  AuraShowcaseList,
} from "@/components/avatar/AuraShowcasePanel";
import {
  AVATAR_CATALOG,
  formatAvatarCooldown,
  getAvatarById,
  getAvatarEquipEligibility,
  getBoostAuraMeta,
  isAvatarAdminOnly,
  isAvatarUnlocked,
  type AuraSelection,
} from "@/lib/avatars";
import { toRoman } from "@/lib/rarity";
import { fetchStoreSettings } from "@/lib/storage";
import { DEFAULT_STORE_PRICING, getPackagePrice } from "@/lib/topup-catalog";
import { useAuth } from "@/store/useAuthStore";
import { useGameStore } from "@/store/useGameStore";
import { useLanguage } from "@/store/useLanguageStore";
import type { StorePricingConfig } from "@/types/game";

export type DrawerCategory = "owned" | "male" | "female" | "anime";
export type DrawerMode = "characters" | "auras";

interface CharacterDrawerProps {
  open: boolean;
  onClose: () => void;
  mode: DrawerMode;
  onModeChange: (mode: DrawerMode) => void;
  previewId: string;
  onSelectPreview: (id: string) => void;
  previewAuraSelection: AuraSelection;
  onSelectPreviewAura: (selection: AuraSelection) => void;
  onNavigateToTreasury: () => void;
}

export function CharacterDrawer({
  open,
  onClose,
  mode: requestedMode,
  onModeChange,
  previewId,
  onSelectPreview,
  previewAuraSelection,
  onSelectPreviewAura,
  onNavigateToTreasury,
}: CharacterDrawerProps) {
  const { accountBadges } = useAuth();
  const {
    state,
    displayAvatar,
    effectiveNow,
    selectAvatar,
    equipBoostAura,
    purchaseAvatarWithPoints,
    pushToast,
  } = useGameStore();
  const { isAr, t } = useLanguage();
  const av = t.avatar;

  const [category, setCategory] = useState<DrawerCategory>("owned");
  const [pricing, setPricing] =
    useState<StorePricingConfig>(DEFAULT_STORE_PRICING);
  const [failedThumbs, setFailedThumbs] = useState<Record<string, boolean>>({});

  const isAdminOrOwner =
    accountBadges.role === "owner" || accountBadges.role === "admin";
  const avatarState = displayAvatar;
  const mode = characterBoostEnabled ? requestedMode : "characters";
  const currentId = getAvatarById(avatarState?.selectedId).id;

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

  // Reset default tab to Owned whenever opened
  if (!open && category !== "owned") setCategory("owned");

  // Lock body scroll and close on Escape while drawer is open
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose]);

  const visibleAvatars = useMemo(() => {
    return AVATAR_CATALOG.filter((item) => {
      if (category === "owned") {
        return isAvatarUnlocked(avatarState, item.id, {
          isAdminOrOwner,
          pricing,
        });
      }
      if (category === "anime") {
        return Boolean(item.isAnime);
      }
      if (category === "male") {
        return item.gender === "male" && !item.isAnime;
      }
      return item.gender === "female" && !item.isAnime;
    });
  }, [category, avatarState, isAdminOrOwner, pricing]);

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
  const previewUnlocked = isAvatarUnlocked(avatarState, previewItem.id, {
    isAdminOrOwner,
    pricing,
  });
  const isCurrentEquipped =
    Boolean(avatarState?.hasPickedInitial) && !needsStarterChoice(avatarState) && previewItem.id === currentId;
  const nowMs = effectiveNow;
  const equipElig = getAvatarEquipEligibility(avatarState, previewItem.id, nowMs, {
    isAdminOrOwner,
    pricing,
  });
  const lockedFreeItem = equipElig.lockedFreeAvatarId
    ? getAvatarById(equipElig.lockedFreeAvatarId)
    : null;
  const lockedFreeLabel = lockedFreeItem
    ? isAr
      ? lockedFreeItem.nameAr
      : lockedFreeItem.nameEn
    : isAr
    ? "شخصيتك المجانية"
    : "your locked free avatar";
  const canEquip = previewUnlocked && !isCurrentEquipped && equipElig.canEquip;
  const isBlockedByCooldown =
    previewUnlocked && !isCurrentEquipped && equipElig.reason === "COOLDOWN";
  const canAfford =
    previewPointsCost > 0 && focusPoints >= previewPointsCost;

  const handleEquip = () => {
    const res = selectAvatar(previewItem.id, pricing);
    if (!res.ok) {
      if (res.reason === "COOLDOWN" && res.remainingMs) {
        const remText = formatAvatarCooldown(res.remainingMs, isAr);
        pushToast({
          title: av.cooldownToastTitle,
          description: isAr
            ? `مقفل لمدة ${remText} — يمكنك تجهيز ${lockedFreeLabel} أو أي شخصية من نقاط التركيز`
            : `Locked for ${remText} — You can still equip ${lockedFreeLabel} or any Focus Points avatar`,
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
    onClose();
  };

  const handleUnlock = () => {
    if (previewIsAdminOnly || previewPointsCost <= 0) return;
    const res = purchaseAvatarWithPoints(
      previewItem.id,
      previewPointsCost,
      pricing
    );
    if (!res.ok) {
      if (res.reason === "INSUFFICIENT_POINTS") {
        onClose();
        onNavigateToTreasury();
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

  const handleEquipAura = (target: AuraSelection) => {
    const res = equipBoostAura(target);
    if (!res.ok) {
      if (res.reason === "LOCKED" && typeof target === "number" && target > 0) {
        pushToast({
          title: av.auraLockedToastTitle,
          description: av.auraLockedToastDesc(toRoman(target)),
          tone: "warning",
        });
      }
      return;
    }

    if (target === null) {
      const meta = getBoostAuraMeta(res.effectiveTier);
      pushToast({
        title: av.auraEquippedToastTitle,
        description: meta
          ? av.auraEquippedToastAuto(
              toRoman(meta.tier),
              isAr ? meta.nameAr : meta.nameEn
            )
          : av.auraEquippedToastAutoPending,
        tone: "level",
      });
    } else if (target === 0) {
      pushToast({
        title: av.auraEquippedToastTitle,
        description: av.auraEquippedToastOff,
        tone: "info",
      });
    } else {
      const meta = getBoostAuraMeta(target);
      pushToast({
        title: av.auraEquippedToastTitle,
        description: av.auraEquippedToastTier(
          toRoman(target),
          meta ? (isAr ? meta.nameAr : meta.nameEn) : `Boost ${toRoman(target)}`
        ),
        tone: "level",
      });
    }
  };

  const tabs: Array<{ key: DrawerCategory; label: string }> = [
    { key: "owned", label: isAr ? "المملوكة" : "Owned" },
    { key: "male", label: isAr ? "ذكور" : "Male" },
    { key: "female", label: isAr ? "إناث" : "Female" },
    { key: "anime", label: isAr ? "أنمي" : "Anime" },
  ];

  return createPortal(
    <div
      data-oasis-drawer="" className="fixed inset-x-0 bottom-0 z-[95] mx-auto flex h-[56dvh] w-full max-w-2xl flex-col rounded-t-2xl border-x border-t border-border-subtle bg-surface shadow-2xl"
      role="dialog"
      aria-modal="true"
      aria-label={mode === "auras" ? av.auraSectionTitle : isAr ? "تخصيص الشخصية" : "Character Drawer"}
    >
      {/* Grabber + Header */}
      <div className="shrink-0 px-4 pb-2.5 pt-2">
        <div
          className="mx-auto mb-2.5 h-1 w-10 rounded-full bg-border-subtle"
          aria-hidden="true"
        />
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="truncate text-sm font-extrabold text-foreground">
              {mode === "auras"
                ? av.auraSectionTitle
                : isAr
                ? "تبديل الشخصية"
                : "Characters"}
            </h2>
            <p className="truncate text-xs text-text-muted">
              {mode === "auras"
                ? av.auraSectionSubtitle
                : isAr
                ? "اضغط على أي شخصية للمعاينة الحية"
                : "Select a character to preview"}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full border border-border-subtle bg-background px-2.5 py-1 font-mono text-xs font-bold text-foreground">
              <FocusPointsIcon className="h-3 w-3 text-accent-primary" />
              <span dir="ltr">{focusPoints.toLocaleString()}</span>
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label={t.common.close}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-border-subtle bg-background text-text-secondary transition-colors hover:bg-surface-elevated hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Primary Mode Switcher: Characters | Auras */}
        <div
          role="tablist"
          aria-label={isAr ? "تخصيص الشخصية والهالات" : "Character and Aura customization"}
          className="mt-2.5 grid grid-cols-2 gap-1 rounded-xl border border-border-subtle bg-background p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === "characters"}
            onClick={() => onModeChange("characters")}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-extrabold transition-colors ${
              mode === "characters"
                ? "bg-accent-primary text-background"
                : "text-text-secondary hover:text-foreground"
            }`}
          >
            <UserRound className="h-3.5 w-3.5" />
            <span>{av.tabCharacters}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "auras"}
            onClick={() => onModeChange("auras")}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-extrabold transition-colors ${
              mode === "auras"
                ? "bg-accent-primary text-background"
                : "text-text-secondary hover:text-foreground"
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            {characterBoostEnabled ? <span>{av.tabAuras}</span> : <BoostLabel />}
          </button>
        </div>

        {/* Exact 4 Category Tabs (Characters mode only) */}
        {mode === "characters" && (
          <div
            role="tablist"
            aria-label="Avatar categories"
            className="mt-2 grid grid-cols-4 gap-1 rounded-xl border border-border-subtle bg-background p-1"
          >
            {tabs.map((tab) => {
              const active = category === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setCategory(tab.key)}
                  className={`rounded-lg py-1.5 text-xs font-bold transition-colors ${
                    active
                      ? "bg-accent-primary text-background"
                      : "text-text-secondary hover:text-foreground"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Scrollable Body: Characters Grid OR Boost Auras Showcase */}
      <div key={mode + category} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-3 pt-1">
        {mode === "auras" ? (
          <AuraShowcaseList
            previewSelection={previewAuraSelection}
            onSelectPreview={onSelectPreviewAura}
            onEquipSelection={handleEquipAura}
          />
        ) : visibleAvatars.length === 0 ? (
          <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-border-subtle bg-background p-6 text-center text-xs text-text-muted">
            {isAr
              ? "لا توجد شخصيات في هذا القسم حالياً"
              : "No characters in this category yet."}
          </div>
        ) : (
          <div className="oasis-roster grid grid-cols-3 gap-2.5">
            <AppearanceGroups items={visibleAvatars}>{(item) => {
              const isEquipped =
                Boolean(avatarState?.hasPickedInitial) && !needsStarterChoice(avatarState) &&
                currentId === item.id;
              const isPreviewing = previewItem.id === item.id;
              const itemAdminOnly = isAvatarAdminOnly(item, pricing);
              const itemUnlocked = isAvatarUnlocked(avatarState, item.id, {
                isAdminOrOwner,
                pricing,
              });
              const itemElig = getAvatarEquipEligibility(avatarState, item.id, nowMs, {
                isAdminOrOwner,
                pricing,
              });
              const itemCooldownBlocked =
                itemUnlocked && !isEquipped && itemElig.reason === "COOLDOWN";
              const cost = getAvatarPointsCost(item);
              const name = isAr ? item.nameAr : item.nameEn;
              const thumbFailed = Boolean(failedThumbs[item.id]);

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectPreview(item.id)}
                  aria-pressed={isPreviewing}
                  className={`group flex min-w-0 flex-col overflow-hidden rounded-xl border bg-surface-elevated text-start transition-colors ${
                    isEquipped
                      ? "border-accent-primary"
                      : isPreviewing
                      ? "border-foreground/60"
                      : "border-border-subtle hover:border-text-muted"
                  }`}
                >
                  {/* Square Preview */}
                  <div className="relative aspect-square w-full overflow-hidden bg-background">
                    {!thumbFailed ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={avatarPoster(item.id)}
                        alt={name}
                        loading="lazy"
                        onError={() =>
                          setFailedThumbs((prev) =>
                            prev[item.id] ? prev : { ...prev, [item.id]: true }
                          )
                        }
                        className="h-full w-full object-contain p-1"
                      />
                    ) : (
                      <div
                        className="flex h-full w-full flex-col items-center justify-center p-2"
                        style={{
                          background: `linear-gradient(160deg, ${item.palette.cloak}38 0%, #0D0F14 100%)`,
                        }}
                      >
                        <div
                          className="flex h-11 w-11 items-center justify-center rounded-full border"
                          style={{
                            backgroundColor: item.palette.cloak,
                            borderColor: item.palette.trim,
                          }}
                        >
                          <span
                            className="h-4 w-4 rounded-full"
                            style={{ backgroundColor: item.palette.head }}
                          />
                        </div>
                      </div>
                    )}

                    {/* Top-right status badge */}
                    {isEquipped ? (
                      <span
                        className="absolute end-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-accent-primary text-background"
                        aria-label="Equipped"
                      >
                        <Check className="h-3 w-3 stroke-[3]" />
                      </span>
                    ) : itemAdminOnly ? (
                      <span className="absolute end-1.5 top-1.5 inline-flex items-center gap-0.5 rounded-full border border-border-subtle bg-background/90 px-1.5 py-0.5 text-xs font-bold text-accent-primary">
                        <ShieldAlert className="h-2.5 w-2.5" />
                      </span>
                    ) : !itemUnlocked ? (
                      <span className="absolute end-1.5 top-1.5 inline-flex items-center gap-0.5 rounded-full border border-border-subtle bg-background/90 px-1.5 py-0.5 font-mono text-xs font-bold text-text-secondary">
                        <Lock className="h-2.5 w-2.5 text-accent-primary" />
                        {cost > 0 && <FocusPointsIcon />}
                        {cost > 0 ? cost.toLocaleString() : ""}
                      </span>
                    ) : itemCooldownBlocked ? (
                      <span
                        className="absolute end-1.5 top-1.5 inline-flex items-center gap-0.5 rounded-full border border-border-subtle bg-background/90 px-1.5 py-0.5 font-mono text-xs font-bold text-accent-primary"
                        aria-label="Cooldown locked"
                      >
                        <Clock className="h-2.5 w-2.5" />
                      </span>
                    ) : null}
                  </div>

                  {/* Name Footer */}
                  <div className="px-2 py-1.5">
                    <p
                      className={`truncate text-xs font-bold ${
                        isEquipped ? "text-accent-primary" : "text-foreground"
                      }`}
                    >
                      {name}
                    </p>
                  </div>
                </button>
              );
            }}</AppearanceGroups>
          </div>
        )}
      </div>

      {/* Sticky Bottom Action Bar */}
      <div className="shrink-0 border-t border-border-subtle bg-surface px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
        {mode === "auras" ? (
          <AuraEquipFooter
            previewSelection={previewAuraSelection}
            onEquipSelection={handleEquipAura}
          />
        ) : (
          <>
            {isBlockedByCooldown && (
              <p className="mb-2 flex items-center justify-center gap-1.5 text-center text-xs font-medium leading-snug text-accent-primary">
                <Clock className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {isAr
                    ? `مقفل لمدة ${formatAvatarCooldown(equipElig.remainingMs, true)} — يمكنك تجهيز ${lockedFreeLabel} أو أي شخصية من نقاط التركيز`
                    : `Locked for ${formatAvatarCooldown(equipElig.remainingMs, false)} — You can still equip ${lockedFreeLabel} or any Focus Points avatar`}
                </span>
              </p>
            )}

            {previewIsAdminOnly && !isAdminOrOwner ? (
              <button
                type="button"
                disabled
                className="flex h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-border-subtle bg-surface-elevated text-xs font-bold text-text-muted"
              >
                <ShieldAlert className="h-4 w-4" />
                {isAr ? "حصرية للإدارة فقط" : "Admin / Owner Only"}
              </button>
            ) : isCurrentEquipped ? (
              <button
                type="button"
                disabled
                className="flex h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-border-subtle bg-surface-elevated text-xs font-bold text-text-muted"
              >
                <Check className="h-4 w-4 text-accent-primary" />
                {isAr ? "مُفعّلة حالياً" : "Equipped"}
              </button>
            ) : previewUnlocked ? (
              <button
                type="button"
                disabled={!canEquip}
                onClick={handleEquip}
                className="flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-accent-primary text-xs font-extrabold text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {isBlockedByCooldown
                  ? isAr
                    ? `مقفل · ${formatAvatarCooldown(equipElig.remainingMs, true)}`
                    : `Locked · ${formatAvatarCooldown(equipElig.remainingMs, false)}`
                  : isAr
                  ? "تجهيز"
                  : "Equip"}
              </button>
            ) : canAfford ? (
              <button
                type="button"
                onClick={handleUnlock}
                className="flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-accent-primary text-xs font-extrabold text-background transition-opacity hover:opacity-90"
              >
                <FocusPointsIcon className="h-3.5 w-3.5" />
                {isAr
                  ? `فتح · ${previewPointsCost.toLocaleString()} نقطة`
                  : `Unlock · ${previewPointsCost.toLocaleString()} pts`}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onNavigateToTreasury();
                }}
                className="flex h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-accent-primary/60 bg-surface-elevated text-xs font-extrabold text-accent-primary transition-colors hover:bg-accent-primary/10"
              >
                <FocusPointsIcon className="h-3.5 w-3.5" />
                {isAr ? "احصل على نقاط تركيز" : "Get Focus Points"}
              </button>
            )}
          </>
        )}
      </div>
    </div>,
    document.body
  );
}
