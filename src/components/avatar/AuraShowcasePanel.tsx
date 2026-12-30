"use client";

import { characterBoostEnabled } from "@/lib/base-characters";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Ban, Check, Lock, Sparkles, Wand2, X } from "lucide-react";
import { Avatar3DViewer } from "@/components/avatar/Avatar3DViewer";
import {
  BOOST_AURAS,
  EXP_PER_BOOST_AURA,
  getAvatarById,
  getBoostAuraMeta,
  getEffectiveBoostAuraTier,
  getEquippedAuraSelection,
  getMaxUnlockedBoostAuraTier,
  isBoostAuraUnlocked,
  MAX_BOOST_AURA_TIER,
  type AuraSelection,
} from "@/lib/avatars";
import { toRoman } from "@/lib/rarity";
import { EXP_PER_LEVEL } from "@/lib/rpg-engine";
import { useGameStore } from "@/store/useGameStore";
import { useLanguage } from "@/store/useLanguageStore";

interface AuraShowcaseListProps {
  previewSelection: AuraSelection;
  onSelectPreview: (selection: AuraSelection) => void;
  onEquipSelection: (selection: AuraSelection) => void;
}

export function AuraShowcaseList({
  previewSelection,
  onSelectPreview,
  onEquipSelection,
}: AuraShowcaseListProps) {
  const { state } = useGameStore();
  const { isAr, t } = useLanguage();
  const av = t.avatar;

  const boost = state.general.boost;
  const maxUnlocked = getMaxUnlockedBoostAuraTier(boost);
  const equippedSelection = getEquippedAuraSelection(state);
  const effectiveTier = getEffectiveBoostAuraTier(state);
  const isAutoMode = equippedSelection === null;

  const currentCycleExp = Math.min(
    EXP_PER_BOOST_AURA,
    Math.max(
      0,
      (Math.max(1, state.general.level) - 1) * EXP_PER_LEVEL +
        Math.max(0, state.general.exp)
    )
  );
  const cyclePct = Math.min(
    100,
    Math.round((currentCycleExp / EXP_PER_BOOST_AURA) * 100)
  );

  return (
    <div className="space-y-3">
      {/* Progression Summary Card */}
      <div className="rounded-xl border border-border-subtle bg-background p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-extrabold text-foreground">
            <Sparkles className="h-3.5 w-3.5 text-accent-primary" />
            <span>{av.auraSectionTitle}</span>
          </div>
          <span
            dir="ltr"
            className="rounded-full border border-border-subtle bg-surface px-2 py-0.5 font-mono text-xs font-bold text-accent-primary"
          >
            {maxUnlocked} / {MAX_BOOST_AURA_TIER}
          </span>
        </div>

        <p className="mt-1 text-xs leading-relaxed text-text-secondary">
          {av.auraHowToUnlockNote}
        </p>

        {maxUnlocked < MAX_BOOST_AURA_TIER ? (
          <div className="mt-2.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-text-secondary">
                {av.auraProgressNext(toRoman(maxUnlocked + 1), currentCycleExp)}
              </span>
              <span dir="ltr" className="font-mono text-text-muted">
                {cyclePct}%
              </span>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-border-subtle">
              <div
                className="h-full rounded-full bg-accent-primary transition-all duration-300"
                style={{ width: `${cyclePct}%` }}
              />
            </div>
          </div>
        ) : (
          <p className="mt-2 text-xs font-bold text-accent-positive">
            {av.auraAllUnlocked}
          </p>
        )}
      </div>

      {/* Mode Quick Cards: Auto (Highest) & None (Off) */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {/* Auto (Highest Unlocked) */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => onSelectPreview(null)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              onSelectPreview(null);
            }
          }}
          className={`flex cursor-pointer items-center justify-between gap-2.5 rounded-xl border p-2.5 text-start transition-colors ${
            previewSelection === null
              ? "border-accent-primary bg-surface-elevated"
              : isAutoMode
              ? "border-accent-primary/45 bg-background hover:border-accent-primary/70"
              : "border-border-subtle bg-background hover:border-text-muted"
          }`}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-accent-primary/40 bg-accent-primary/10 text-accent-primary">
              <Wand2 className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <p className="truncate text-xs font-extrabold text-foreground">
                  {av.auraAutoTitle}
                </p>
                {isAutoMode && (
                  <span className="inline-flex items-center gap-0.5 rounded-full border border-accent-primary/50 bg-accent-primary/15 px-1.5 py-px text-[10px] font-bold text-accent-primary">
                    <Check className="h-2.5 w-2.5" />
                    {av.auraStatusEquipped}
                  </span>
                )}
              </div>
              <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-text-secondary">
                {av.auraAutoDesc}
              </p>
            </div>
          </div>

          {!isAutoMode && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelectPreview(null);
                onEquipSelection(null);
              }}
              className="shrink-0 rounded-lg bg-accent-primary px-2.5 py-1.5 text-xs font-extrabold text-background transition-opacity hover:opacity-90"
            >
              {av.auraEquipShort}
            </button>
          )}
        </div>

        {/* None (Off) */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => onSelectPreview(0)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              onSelectPreview(0);
            }
          }}
          className={`flex cursor-pointer items-center justify-between gap-2.5 rounded-xl border p-2.5 text-start transition-colors ${
            previewSelection === 0
              ? "border-accent-primary bg-surface-elevated"
              : equippedSelection === 0
              ? "border-accent-primary/45 bg-background hover:border-accent-primary/70"
              : "border-border-subtle bg-background hover:border-text-muted"
          }`}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border-subtle bg-surface text-text-secondary">
              <Ban className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <p className="truncate text-xs font-extrabold text-foreground">
                  {av.auraNoneTitle}
                </p>
                {equippedSelection === 0 && (
                  <span className="inline-flex items-center gap-0.5 rounded-full border border-accent-primary/50 bg-accent-primary/15 px-1.5 py-px text-[10px] font-bold text-accent-primary">
                    <Check className="h-2.5 w-2.5" />
                    {av.auraStatusEquipped}
                  </span>
                )}
              </div>
              <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-text-secondary">
                {av.auraNoneDesc}
              </p>
            </div>
          </div>

          {equippedSelection !== 0 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelectPreview(0);
                onEquipSelection(0);
              }}
              className="shrink-0 rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-xs font-bold text-foreground transition-colors hover:border-accent-primary hover:text-accent-primary"
            >
              {av.auraEquipShort}
            </button>
          )}
        </div>
      </div>

      {/* All 10 Boost Aura Tiers */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {BOOST_AURAS.map((aura) => {
          const unlocked = isBoostAuraUnlocked(boost, aura.tier);
          const isExplicitlyEquipped = equippedSelection === aura.tier;
          const isActiveViaAuto = isAutoMode && effectiveTier === aura.tier;
          const isPreviewing = previewSelection === aura.tier;
          const roman = toRoman(aura.tier);
          const expReq = (aura.tier * EXP_PER_BOOST_AURA).toLocaleString();
          const auraName = isAr ? aura.nameAr : aura.nameEn;
          const auraDesc = isAr ? aura.descAr : aura.descEn;

          return (
            <div
              key={aura.tier}
              role="button"
              tabIndex={0}
              onClick={() => onSelectPreview(aura.tier)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelectPreview(aura.tier);
                }
              }}
              className={`flex cursor-pointer flex-col justify-between gap-2.5 rounded-xl border p-3 text-start transition-colors ${
                isPreviewing
                  ? "border-accent-primary bg-surface-elevated"
                  : isExplicitlyEquipped || isActiveViaAuto
                  ? "border-accent-primary/45 bg-background hover:border-accent-primary/70"
                  : unlocked
                  ? "border-border-subtle bg-background hover:border-text-muted"
                  : "border-border-subtle/75 bg-background/70 hover:border-border-subtle"
              }`}
            >
              <div className="flex items-start gap-2.5">
                {/* Aura Visual Preview Medallion */}
                <div
                  className={`relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border bg-surface ${
                    unlocked ? "" : "opacity-65"
                  }`}
                  style={{
                    borderColor: `${aura.accentHex}66`,
                    backgroundImage: `radial-gradient(circle at center, ${aura.accentHex}30 0%, transparent 72%)`,
                  }}
                >
                  <span
                    className="absolute inset-1.5 rounded-full border"
                    style={{
                      borderColor: `${aura.accentHex}88`,
                      boxShadow: `0 0 12px -2px ${aura.accentHex}`,
                    }}
                    aria-hidden="true"
                  />
                  <span
                    dir="ltr"
                    className="relative font-mono text-xs font-extrabold"
                    style={{ color: aura.accentHex }}
                  >
                    {roman}
                  </span>
                </div>

                {/* Title, Status & Description */}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <p className="truncate text-xs font-extrabold text-foreground">
                      <span dir="ltr" className="font-mono text-accent-primary">
                        Boost {roman}
                      </span>
                      <span className="mx-1 text-text-muted">·</span>
                      <span>{auraName}</span>
                    </p>

                    {isExplicitlyEquipped ? (
                      <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-accent-primary/50 bg-accent-primary/15 px-2 py-0.5 text-[10px] font-bold text-accent-primary">
                        <Check className="h-2.5 w-2.5" />
                        {av.auraStatusEquipped}
                      </span>
                    ) : isActiveViaAuto ? (
                      <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-accent-positive/45 bg-accent-positive/10 px-2 py-0.5 text-[10px] font-bold text-accent-positive">
                        <Sparkles className="h-2.5 w-2.5" />
                        {av.auraStatusActiveAuto}
                      </span>
                    ) : unlocked ? (
                      <span className="inline-flex shrink-0 items-center rounded-full border border-accent-positive/30 bg-accent-positive/10 px-2 py-0.5 text-[10px] font-bold text-accent-positive">
                        {av.auraStatusUnlocked}
                      </span>
                    ) : (
                      <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-border-subtle bg-surface px-2 py-0.5 text-[10px] font-bold text-text-muted">
                        <Lock className="h-2.5 w-2.5" />
                        {av.auraStatusLocked}
                      </span>
                    )}
                  </div>

                  <p className="mt-1 text-xs leading-snug text-text-secondary">
                    {auraDesc}
                  </p>
                </div>
              </div>

              {/* Footer: Unlock Requirement + Direct Equip Control */}
              <div className="flex items-center justify-between gap-2 border-t border-border-subtle/70 pt-2">
                <span className="truncate text-[11px] font-medium text-text-muted">
                  {av.auraReqLabel(roman, expReq)}
                </span>

                {unlocked && !isExplicitlyEquipped && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectPreview(aura.tier);
                      onEquipSelection(aura.tier);
                    }}
                    className="shrink-0 rounded-lg bg-accent-primary px-2.5 py-1 text-xs font-extrabold text-background transition-opacity hover:opacity-90"
                  >
                    {av.auraEquipShort}
                  </button>
                )}
              </div>
            </div>
          );
        })}

        {/* Coming Soon Future Tiers */}
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-accent-primary/35 bg-background/60 p-4 text-center sm:col-span-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-accent-primary">
            <Lock className="h-3.5 w-3.5" />
            {av.auraComingSoonTitle}
          </span>
          <p className="mt-1 text-xs text-text-secondary">
            {av.auraComingSoonDesc}
          </p>
        </div>
      </div>
    </div>
  );
}

interface AuraEquipFooterProps {
  previewSelection: AuraSelection;
  onEquipSelection: (selection: AuraSelection) => void;
}

export function AuraEquipFooter({
  previewSelection,
  onEquipSelection,
}: AuraEquipFooterProps) {
  const { state } = useGameStore();
  const { isAr, t } = useLanguage();
  const av = t.avatar;

  const boost = state.general.boost;
  const equippedSelection = getEquippedAuraSelection(state);
  const unlocked = isBoostAuraUnlocked(boost, previewSelection);
  const isAlreadySelected = equippedSelection === previewSelection;
  const previewMeta =
    typeof previewSelection === "number" && previewSelection > 0
      ? getBoostAuraMeta(previewSelection)
      : undefined;

  if (isAlreadySelected) {
    return (
      <button
        type="button"
        disabled
        className="flex h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-border-subtle bg-surface-elevated text-xs font-bold text-text-muted"
      >
        <Check className="h-4 w-4 text-accent-primary" />
        <span>{av.auraEquippedBtn}</span>
      </button>
    );
  }

  if (!unlocked && typeof previewSelection === "number" && previewSelection > 0) {
    return (
      <button
        type="button"
        disabled
        className="flex h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-border-subtle bg-surface-elevated text-xs font-bold text-text-muted"
      >
        <Lock className="h-4 w-4 text-accent-primary" />
        <span>{av.auraLockedBtn(toRoman(previewSelection))}</span>
      </button>
    );
  }

  const label =
    previewSelection === null
      ? av.auraUseAutoBtn
      : previewSelection === 0
      ? av.auraDisableBtn
      : previewMeta
      ? `${av.auraEquipShort} · Boost ${toRoman(previewMeta.tier)} (${
          isAr ? previewMeta.nameAr : previewMeta.nameEn
        })`
      : av.auraEquipBtn;

  return (
    <button
      type="button"
      onClick={() => onEquipSelection(previewSelection)}
      className="flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-accent-primary text-xs font-extrabold text-background transition-opacity hover:opacity-90"
    >
      <Sparkles className="h-4 w-4" />
      <span className="truncate">{label}</span>
    </button>
  );
}

interface AuraShowcaseModalProps {
  open: boolean;
  onClose: () => void;
}

export function AuraShowcaseModal(props: AuraShowcaseModalProps) {
  return characterBoostEnabled ? <EnabledAuraModal {...props} /> : null;
}

function EnabledAuraModal({ open, onClose }: AuraShowcaseModalProps) {
  const { state, displayAvatar, equipBoostAura, pushToast } = useGameStore();
  const { isAr, dir, t } = useLanguage();
  const av = t.avatar;

  const equippedSelection = getEquippedAuraSelection(state);
  const [previewSelection, setPreviewSelection] =
    useState<AuraSelection>(equippedSelection);

  useEffect(() => {
    if (!open) return;
    queueMicrotask(() => {
      setPreviewSelection(equippedSelection);
    });
    // Sync preview only when opening the modal or when the user changes their equipped selection.
  }, [open, equippedSelection]);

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

  if (!open || typeof document === "undefined") return null;

  const selectedAvatar = getAvatarById(displayAvatar.selectedId);
  const maxUnlocked = getMaxUnlockedBoostAuraTier(state.general.boost);
  const previewBoostTier =
    previewSelection === null ? maxUnlocked : previewSelection;
  const previewMeta = getBoostAuraMeta(previewBoostTier);

  const handleEquip = (target: AuraSelection) => {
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

  return createPortal(
    <div
      className="safe-modal-pad fixed inset-0 z-[90] flex items-end justify-center bg-background/90 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={av.auraSectionTitle}
      dir={dir}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-2xl border border-border-subtle bg-surface shadow-2xl sm:rounded-2xl">
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border-subtle px-4 py-3 sm:px-5">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 truncate text-sm font-extrabold text-foreground sm:text-base">
              <Sparkles className="h-4 w-4 shrink-0 text-accent-primary" />
              <span>{av.auraSectionTitle}</span>
            </h2>
            <p className="truncate text-xs text-text-secondary">
              {av.auraSectionSubtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.common.close}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border-subtle bg-background text-text-secondary hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Live 3D Aura Preview Stage */}
        <div
          className="relative h-52 w-full shrink-0 border-b border-border-subtle bg-background sm:h-60"
          style={{
            backgroundImage: previewMeta
              ? `radial-gradient(ellipse 65% 55% at 50% 42%, ${previewMeta.accentHex}1F 0%, transparent 70%)`
              : "radial-gradient(ellipse 65% 55% at 50% 42%, rgba(229,169,60,0.08) 0%, transparent 70%)",
          }}
        >
          <Avatar3DViewer
            avatarId={selectedAvatar.id}
            boost={previewBoostTier}
            lowPowerMode={false}
          />
          <div className="pointer-events-none absolute start-3 top-3 inline-flex max-w-[calc(100%-1.5rem)] items-center gap-1.5 rounded-full border border-border-subtle bg-background/90 px-2.5 py-1 text-xs font-bold text-foreground">
            {previewMeta ? (
              <>
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{
                    backgroundColor: previewMeta.accentHex,
                    boxShadow: `0 0 8px ${previewMeta.accentHex}`,
                  }}
                />
                <span className="truncate">
                  <span dir="ltr" className="font-mono text-accent-primary">
                    Boost {toRoman(previewMeta.tier)}
                  </span>
                  <span className="mx-1 text-text-muted">·</span>
                  <span>{isAr ? previewMeta.nameAr : previewMeta.nameEn}</span>
                </span>
              </>
            ) : (
              <>
                <Sparkles className="h-3 w-3 text-text-muted" />
                <span className="truncate">
                  {previewSelection === 0 ? av.auraNoneTitle : av.auraAutoTitle}
                </span>
              </>
            )}
          </div>
        </div>

        {/* Scrollable Tiers List */}
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3 sm:px-5">
          <AuraShowcaseList
            previewSelection={previewSelection}
            onSelectPreview={setPreviewSelection}
            onEquipSelection={handleEquip}
          />
        </div>

        {/* Sticky Bottom Equip Bar */}
        <div className="shrink-0 border-t border-border-subtle bg-surface px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 sm:px-5">
          <AuraEquipFooter
            previewSelection={previewSelection}
            onEquipSelection={handleEquip}
          />
        </div>
      </div>
    </div>,
    document.body
  );
}
