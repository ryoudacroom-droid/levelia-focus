"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  Award,
  Check,
  CreditCard,
  Gift,
  Loader2,
  LogIn,
  Mail,
  Sparkles,
  Ticket,
  Trophy,
  X,
  Zap,
} from "lucide-react";
import { useAuth } from "@/store/useAuthStore";
import { useInbox } from "@/store/useInboxStore";
import { useLanguage } from "@/store/useLanguageStore";
import type { InboxMessage, InboxSourceType } from "@/types/game";

type FilterTab = "all" | InboxSourceType;

export function InboxModal() {
  const { isAr, dir, t } = useLanguage();
  const ti = t.inbox;
  const { mode, openAuthModal } = useAuth();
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
        cls: "border-purple-400/50 bg-purple-500/15 text-purple-200",
        Icon: Ticket,
      };
    }
    if (type === "topup") {
      return {
        label: ti.sourceTopup,
        cls: "border-emerald-400/50 bg-emerald-500/15 text-emerald-200",
        Icon: CreditCard,
      };
    }
    return {
      label: ti.sourceGift,
      cls: "border-amber-400/50 bg-amber-500/15 text-amber-200",
      Icon: Gift,
    };
  };

  const renderRewardChips = (msg: InboxMessage) => {
    const p = msg.reward_payload ?? {};
    const chips: Array<{ key: string; label: string; cls: string; Icon: typeof Gift }> = [];
    if ((p.star1Crates ?? 0) > 0) {
      chips.push({
        key: "s1",
        label: ti.crateChip(p.star1Crates!, 1),
        cls: "border-slate-500/60 bg-slate-800/80 text-slate-200",
        Icon: Gift,
      });
    }
    if ((p.star2Crates ?? 0) > 0) {
      chips.push({
        key: "s2",
        label: ti.crateChip(p.star2Crates!, 2),
        cls: "border-sky-400/60 bg-sky-500/15 text-sky-200",
        Icon: Sparkles,
      });
    }
    if ((p.star3Crates ?? 0) > 0) {
      chips.push({
        key: "s3",
        label: ti.crateChip(p.star3Crates!, 3),
        cls: "border-amber-300/70 bg-amber-500/20 text-amber-100",
        Icon: Sparkles,
      });
    }
    if ((p.generalExp ?? 0) > 0) {
      chips.push({
        key: "exp",
        label: ti.generalExpChip(p.generalExp!),
        cls: "border-emerald-400/55 bg-emerald-500/15 text-emerald-200",
        Icon: Zap,
      });
    }
    if ((p.compensationGeneralExp ?? 0) > 0) {
      chips.push({
        key: "comp-gen",
        label: ti.compGeneralChip(p.compensationGeneralExp!),
        cls: "border-teal-400/55 bg-teal-500/15 text-teal-200",
        Icon: Zap,
      });
    }
    if ((p.compensationSeasonTrackExp ?? 0) > 0) {
      chips.push({
        key: "comp-track",
        label: ti.compTrackChip(p.compensationSeasonTrackExp!),
        cls: "border-sky-400/55 bg-sky-500/15 text-sky-200",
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
        cls:
          sg.tier === "legendary"
            ? "border-amber-300/75 bg-amber-500/20 text-amber-100"
            : sg.tier === "premium"
            ? "border-purple-400/70 bg-purple-500/20 text-purple-100"
            : "border-sky-400/65 bg-sky-500/15 text-sky-100",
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
    if (p.top3Awarded) {
      chips.push({
        key: "top3",
        label: ti.top3AwardedChip,
        cls: "border-amber-300/75 bg-amber-500/20 text-amber-100",
        Icon: Trophy,
      });
    }
    return chips;
  };

  return createPortal(
    <div
      className="safe-modal-pad fixed inset-0 z-[100] flex h-[100dvh] w-screen items-center justify-center bg-slate-950/85 backdrop-blur-md sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={ti.modalTitle}
      dir={dir}
      onClick={closeInbox}
    >
      <div
        className="rpg-panel animate-float-in relative flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-sky-400/40 shadow-[0_0_60px_-15px_rgba(56,189,248,0.45)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-sky-400/70 to-transparent" />

        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800/80 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-400/45 bg-amber-500/15 text-amber-300">
              <Mail className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-slate-100 sm:text-lg">
                {ti.modalTitle}
              </h2>
              <p className="text-xs text-slate-400">{ti.modalSubtitle}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {mode === "authenticated" && unclaimedCount > 1 && (
              <button
                type="button"
                disabled={claimingAll || Boolean(claimingId)}
                onClick={() => void claimAll()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-orange-400 px-3.5 py-1.5 text-xs font-extrabold text-slate-950 shadow-[0_0_16px_-4px_rgba(251,191,36,0.65)] transition hover:from-amber-300 hover:to-orange-300 disabled:opacity-50"
              >
                {claimingAll ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                {ti.claimAllBtn(unclaimedCount)}
              </button>
            )}
            <button
              type="button"
              onClick={closeInbox}
              aria-label={t.common.close}
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Filter Tabs */}
        {mode === "authenticated" && (
          <div className="flex gap-1.5 overflow-x-auto border-b border-slate-800/80 bg-slate-950/60 px-5 py-2.5">
            {tabs.map((tab) => {
              const active = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`shrink-0 rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
                    active
                      ? "bg-sky-500/20 text-sky-200 ring-1 ring-sky-400/50"
                      : "text-slate-400 hover:bg-slate-800/60 hover:text-slate-200"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        )}

        {/* Body */}
        <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
          {mode !== "authenticated" ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-700 bg-slate-950/50 px-6 py-12 text-center">
              <Mail className="h-10 w-10 text-slate-600" />
              <h3 className="mt-3 text-sm font-bold text-slate-200">
                {ti.guestTitle}
              </h3>
              <p className="mt-1 max-w-sm text-xs text-slate-400">
                {ti.guestBody}
              </p>
              <button
                type="button"
                onClick={() => {
                  closeInbox();
                  openAuthModal("signin");
                }}
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-sky-400 px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-sky-300"
              >
                <LogIn className="h-3.5 w-3.5 rtl:rotate-180" />
                {ti.signInBtn}
              </button>
            </div>
          ) : loading && messages.length === 0 ? (
            <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-400">
              <Loader2 className="h-5 w-5 animate-spin text-sky-400" />
              {t.common.loading}
            </div>
          ) : filteredMessages.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-700 bg-slate-950/50 px-6 py-12 text-center">
              <Gift className="h-10 w-10 text-slate-600" />
              <h3 className="mt-3 text-sm font-bold text-slate-200">
                {ti.emptyTitle}
              </h3>
              <p className="mt-1 max-w-sm text-xs text-slate-400">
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
                  className={`rounded-2xl border p-4 transition ${
                    msg.claimed
                      ? "border-slate-800/80 bg-slate-950/45 opacity-75"
                      : "border-sky-400/45 bg-gradient-to-br from-slate-900/90 via-slate-950/85 to-indigo-950/25 shadow-[0_0_24px_-12px_rgba(56,189,248,0.45)]"
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold ${source.cls}`}
                      >
                        <SourceIcon className="h-3 w-3" />
                        {source.label}
                      </span>
                      <span className="font-mono text-[10px] text-slate-500">
                        {dateText}
                      </span>
                    </div>

                    {msg.claimed ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
                        <Check className="h-3 w-3" />
                        {ti.claimedBadge}
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={isClaimingThis || claimingAll}
                        onClick={() => void claimOne(msg.id)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-sky-400 to-cyan-300 px-3.5 py-1.5 text-xs font-extrabold text-slate-950 transition hover:from-sky-300 hover:to-cyan-200 disabled:opacity-50"
                      >
                        {isClaimingThis && (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        )}
                        {isClaimingThis ? ti.claiming : ti.claimBtn}
                      </button>
                    )}
                  </div>

                  <h3 className="mt-2.5 text-sm font-extrabold text-slate-100">
                    {isAr ? msg.title_ar : msg.title_en}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-300">
                    {isAr ? msg.body_ar : msg.body_en}
                  </p>

                  {chips.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {chips.map(({ key, label, cls, Icon }) => (
                        <span
                          key={key}
                          dir="ltr"
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold ${cls}`}
                        >
                          <Icon className="h-3 w-3" />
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

        {/* Footer note */}
        <div className="border-t border-slate-800/80 bg-slate-950/70 px-5 py-2.5 text-center text-[11px] text-slate-400">
          {ti.generalOnlyNote}
        </div>
      </div>
    </div>,
    document.body
  );
}
