"use client";

import { avatarPoster } from "@/lib/avatars";
import { RewardDot } from "../oasis/Rewards";
import { FocusPointsIcon } from "@/components/FocusPointsIcon";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  Award,
  Check,
  CreditCard,
  Gift,
  Info,
  Loader2,
  LogIn,
  Mail,
  Sparkles,
  Ticket,
  Trophy,
  X,
  Zap,
} from "lucide-react";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { getAvatarById } from "@/lib/avatars";
import { useAuth } from "@/store/useAuthStore";
import { useInbox } from "@/store/useInboxStore";
import { useLanguage } from "@/store/useLanguageStore";
import type { InboxMessage, InboxSourceType } from "@/types/game";

type FilterTab = "all" | InboxSourceType;

export function InboxModal() {
  const { isAr, dir, t } = useLanguage();
  const ti = t.inbox;
  const { mode, openAuthModal } = useAuth();
  const isOnline = useOnlineStatus();
  const {
    messages,
    unclaimedCount,
    loading,
    claimingId,
    claimingAll,
    isInboxOpen,
    closeInbox,
    claimOne,
    claimAll,
  } = useInbox();

  const [filter, setFilter] = useState<FilterTab>("all");
  const [showInfo, setShowInfo] = useState(false);

  useEffect(() => {
    if (!isInboxOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeInbox();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [isInboxOpen, closeInbox]);

  const filteredMessages = useMemo(() => {
    if (filter === "all") return messages;
    return messages.filter((m) => m.source_type === filter);
  }, [messages, filter]);

  if (!isInboxOpen || typeof document === "undefined") return null;

  const tabs: Array<{ id: FilterTab; label: string }> = [
    { id: "all", label: ti.tabAll },
    { id: "code", label: ti.tabCode },
    { id: "gift", label: ti.tabGift },
    { id: "topup", label: ti.tabTopup },
  ];

  const getSourceMeta = (type: InboxSourceType) => {
    if (type === "code") {
      return {
        label: ti.sourceCode,
        cls: "border-border-subtle bg-surface text-accent-primary",
        Icon: Ticket,
      };
    }
    if (type === "topup") {
      return {
        label: ti.sourceTopup,
        cls: "border-accent-positive/35 bg-accent-positive/10 text-accent-positive",
        Icon: CreditCard,
      };
    }
    return {
      label: ti.sourceGift,
      cls: "border-accent-primary/35 bg-accent-primary/10 text-accent-primary",
      Icon: Gift,
    };
  };

  const renderRewardChips = (msg: InboxMessage) => {
    const p = msg.reward_payload ?? {};
    const chips: Array<{
      key: string;
      label: string;
      cls: string;
      Icon: typeof Gift;
      avatarThumb?: string;
    }> = [];
    if ((p.star1Crates ?? 0) > 0) {
      chips.push({
        key: "s1",
        label: ti.crateChip(p.star1Crates!, 1),
        cls: "border-border-subtle bg-surface text-foreground",
        Icon: Gift,
      });
    }
    if ((p.star2Crates ?? 0) > 0) {
      chips.push({
        key: "s2",
        label: ti.crateChip(p.star2Crates!, 2),
        cls: "border-border-subtle bg-surface text-foreground",
        Icon: Sparkles,
      });
    }
    if ((p.star3Crates ?? 0) > 0) {
      chips.push({
        key: "s3",
        label: ti.crateChip(p.star3Crates!, 3),
        cls: "border-accent-primary/50 bg-accent-primary/10 text-accent-primary",
        Icon: Sparkles,
      });
    }
    if ((p.generalExp ?? 0) > 0) {
      chips.push({
        key: "exp",
        label: ti.generalExpChip(p.generalExp!),
        cls: "border-accent-positive/35 bg-accent-positive/10 text-accent-positive",
        Icon: Zap,
      });
    }
    if ((p.compensationGeneralExp ?? 0) > 0) {
      chips.push({
        key: "comp-gen",
        label: ti.compGeneralChip(p.compensationGeneralExp!),
        cls: "border-accent-positive/35 bg-accent-positive/10 text-accent-positive",
        Icon: Zap,
      });
    }
    if ((p.compensationSeasonTrackExp ?? 0) > 0) {
      chips.push({
        key: "comp-track",
        label: ti.compTrackChip(p.compensationSeasonTrackExp!),
        cls: "border-accent-primary/35 bg-accent-primary/10 text-accent-primary",
        Icon: Sparkles,
      });
    }
    const subGrants = [
      ...(p.subscriptionGrant ? [p.subscriptionGrant] : []),
      ...(Array.isArray(p.subscriptionGrants) ? p.subscriptionGrants : []),
    ];
    subGrants.forEach((sg, idx) => {
      if (!sg.tier || sg.days <= 0) return;
      chips.push({
        key: `sub-${idx}`,
        label: ti.subChip(sg.tier, sg.days),
        cls: "border-accent-primary/45 bg-accent-primary/10 text-accent-primary",
        Icon: Zap,
      });
    });
    if (
      Array.isArray(p.unlockCosmeticIds) &&
      p.unlockCosmeticIds.includes("ex-first-trial-title")
    ) {
      chips.push({
        key: "ft",
        label: ti.firstTrialTrioChip,
        cls: "platinum-pearl-badge",
        Icon: Award,
      });
    }
    if ((p.focusPoints ?? 0) > 0) {
      chips.push({
        key: "fp",
        label: isAr
          ? `+${p.focusPoints!.toLocaleString()} نقطة تركيز`
          : `+${p.focusPoints!.toLocaleString()} Focus Points`,
        cls: "border-accent-primary/50 bg-accent-primary/10 text-accent-primary",
        Icon: FocusPointsIcon,
      });
    }
    if (Array.isArray(p.unlockAvatarIds) && p.unlockAvatarIds.length > 0) {
      p.unlockAvatarIds.forEach((aid, idx) => {
        if (typeof aid !== "string" || !aid.trim()) return;
        const meta = getAvatarById(aid.trim());
        chips.push({
          key: `av-${idx}-${aid}`,
          label: isAr ? meta.nameAr : meta.nameEn,
          cls: "border-accent-primary/45 bg-surface text-foreground",
          Icon: Award,
          avatarThumb: avatarPoster(meta.id),
        });
      });
    }
    if (p.top3Awarded) {
      chips.push({
        key: "top3",
        label: ti.top3AwardedChip,
        cls: "border-accent-primary/50 bg-accent-primary/10 text-accent-primary",
        Icon: Trophy,
      });
    }
    return chips;
  };

  return createPortal(
    <div
      className="safe-modal-pad fixed inset-0 z-[100] flex h-[100dvh] w-screen items-center justify-center bg-background/90 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={ti.modalTitle}
      dir={dir}
      onClick={closeInbox}
    >
      <div
        className="animate-float-in relative flex max-h-[88dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-border-subtle bg-surface shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border-subtle px-5 py-4">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border-subtle bg-background text-accent-primary">
              <Mail className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-sm font-extrabold text-foreground sm:text-base">
                {ti.modalTitle}
              </h2>
              <p className="truncate text-xs text-text-secondary">
                {ti.modalSubtitle}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {mode === "authenticated" && unclaimedCount > 1 && (
              <button
                type="button"
                disabled={claimingAll || Boolean(claimingId) || !isOnline}
                onClick={() => void claimAll()}
                className="inline-flex h-8 items-center gap-1 rounded-xl bg-accent-primary px-3 text-xs font-extrabold text-background transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {claimingAll ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Sparkles className="h-3 w-3" />
                )}
                {ti.claimAllBtn(unclaimedCount)}
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowInfo((v) => !v)}
              aria-label={isAr ? "معلومات المكافآت" : "Reward info"}
              aria-expanded={showInfo}
              className={`flex h-8 w-8 items-center justify-center rounded-full border bg-background transition-colors ${
                showInfo
                  ? "border-accent-primary text-accent-primary"
                  : "border-border-subtle text-text-secondary hover:text-foreground"
              }`}
            >
              <Info className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={closeInbox}
              aria-label={t.common.close}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-border-subtle bg-background text-text-secondary transition-colors hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Optional compact info bar */}
        {showInfo && (
          <div className="shrink-0 border-b border-border-subtle bg-background px-5 py-2.5 text-xs text-text-secondary">
            {ti.generalOnlyNote}
          </div>
        )}

        {/* Offline Claim Notice */}
        {!isOnline && mode === "authenticated" && (
          <div
            role="status"
            className="shrink-0 border-b border-accent-primary/30 bg-surface px-5 py-2.5 text-xs font-semibold text-accent-primary"
          >
            {isAr
              ? "اتصل بالإنترنت لإتمام عمليات الشراء أو استلام المكافآت."
              : "Connect to the internet to complete purchases or claim rewards."}
          </div>
        )}

        {/* Filter Tabs */}
        {mode === "authenticated" && (
          <div className="flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-border-subtle bg-background px-5 py-2.5">
            {tabs.map((tab) => {
              const active = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-bold leading-normal transition-colors ${
                    active
                      ? "bg-accent-primary text-background"
                      : "text-text-secondary hover:bg-surface-elevated hover:text-foreground"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        )}

        {/* Body */}
        <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto px-5 py-4">
          {mode !== "authenticated" ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border-subtle bg-background px-5 py-8 text-center">
              <Mail className="h-8 w-8 text-text-muted" />
              <h3 className="mt-2.5 text-sm font-bold text-foreground">
                {ti.guestTitle}
              </h3>
              <p className="mt-1 max-w-xs text-xs text-text-secondary">
                {ti.guestBody}
              </p>
              <button
                type="button"
                onClick={() => {
                  closeInbox();
                  openAuthModal("signin");
                }}
                className="mt-4 inline-flex h-10 items-center gap-1.5 rounded-xl bg-accent-primary px-5 text-xs font-extrabold text-background transition-opacity hover:opacity-90"
              >
                <LogIn className="h-3.5 w-3.5 rtl:rotate-180" />
                {ti.signInBtn}
              </button>
            </div>
          ) : loading && messages.length === 0 ? (
            <div className="flex items-center justify-center gap-2 py-10 text-sm text-text-secondary">
              <Loader2 className="h-5 w-5 animate-spin text-accent-primary" />
              {t.common.loading}
            </div>
          ) : filteredMessages.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border-subtle bg-background px-5 py-8 text-center">
              <Gift className="h-8 w-8 text-text-muted" />
              <h3 className="mt-2.5 text-sm font-bold text-foreground">
                {ti.emptyTitle}
              </h3>
              <p className="mt-1 max-w-xs text-xs text-text-secondary">
                {ti.emptyBody}
              </p>
            </div>
          ) : (
            filteredMessages.map((msg) => {
              const source = getSourceMeta(msg.source_type);
              const SourceIcon = source.Icon;
              const chips = renderRewardChips(msg);
              const isClaimingThis = claimingId === msg.id;
              const dateText = new Date(msg.created_at).toLocaleDateString(
                isAr ? "ar-EG" : "en-US",
                { month: "short", day: "numeric", year: "numeric" }
              );

              return (
                <article
                  key={msg.id}
                  className={`rounded-xl border p-3.5 transition-colors ${
                    msg.claimed
                      ? "border-border-subtle bg-background/60 opacity-75"
                      : "border-accent-primary/45 bg-background"
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-xs font-bold ${source.cls}`}
                      >
                        <SourceIcon className="h-3 w-3" />
                        {source.label}
                      </span>
                      <span className="font-mono text-xs text-text-muted">
                        {dateText}
                      </span>
                    </div>

                    {msg.claimed ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-accent-positive/35 bg-accent-positive/10 px-2.5 py-0.5 font-mono text-xs font-bold text-accent-positive">
                        <Check className="h-3 w-3" />
                        {ti.claimedBadge}
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={isClaimingThis || claimingAll || !isOnline}
                        onClick={() => void claimOne(msg.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-accent-primary px-3 py-1.5 text-xs font-extrabold text-background transition-opacity hover:opacity-90 disabled:opacity-50"
                      >
                        {isClaimingThis && (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        )}
                        {isClaimingThis ? ti.claiming : ti.claimBtn}<RewardDot />
                      </button>
                    )}
                  </div>

                  <h3 className="mt-2 text-sm font-extrabold text-foreground">
                    {isAr ? msg.title_ar : msg.title_en}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-text-secondary">
                    {isAr ? msg.body_ar : msg.body_en}
                  </p>

                  {chips.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {chips.map(({ key, label, cls, Icon, avatarThumb }) => (
                        <span
                          key={key}
                          dir="ltr"
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-xs font-bold ${cls}`}
                        >
                          {avatarThumb ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={avatarThumb}
                              alt=""
                              className="h-4 w-4 rounded-full bg-background object-cover"
                            />
                          ) : (
                            <Icon className="h-3 w-3" />
                          )}
                          {label}
                        </span>
                      ))}
                    </div>
                  )}
                </article>
              );
            })
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
