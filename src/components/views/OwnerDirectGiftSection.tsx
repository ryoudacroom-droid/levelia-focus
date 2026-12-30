"use client";

import { avatarPoster } from "@/lib/avatars";
import { FocusPointsIcon } from "@/components/FocusPointsIcon";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Gift,
  Loader2,
  Plus,
  Search,
  Send,
  Sparkles,
  User,
  Zap,
} from "lucide-react";
import { AVATAR_CATALOG } from "@/lib/avatars";
import { rpcOwnerSendDirectGift, type CloudProfileRow } from "@/lib/storage";
import { useGameStore } from "@/store/useGameStore";
import { useLanguage } from "@/store/useLanguageStore";
import type { SubscriptionTier } from "@/types/game";

type RewardChipKey = "crates" | "points" | "avatar" | "pass" | "exp";

interface OwnerDirectGiftSectionProps {
  profiles: CloudProfileRow[];
  initialRecipientId?: string;
  onDirtyChange?: (dirty: boolean) => void;
}

export function OwnerDirectGiftSection({
  profiles,
  initialRecipientId,
  onDirtyChange,
}: OwnerDirectGiftSectionProps) {
  const { pushToast } = useGameStore();
  const { isAr, dir, t } = useLanguage();

  const [targetUserId, setTargetUserId] = useState<string>(
    initialRecipientId ?? profiles[0]?.id ?? ""
  );
  const [selectedChips, setSelectedChips] = useState<RewardChipKey[]>([]);

  // Only included when the corresponding chip is active
  const [star1, setStar1] = useState(1);
  const [star2, setStar2] = useState(0);
  const [star3, setStar3] = useState(0);
  const [focusPoints, setFocusPoints] = useState(500);
  const [avatarSearch, setAvatarSearch] = useState("");
  const [selectedAvatarId, setSelectedAvatarId] = useState<string>(
    AVATAR_CATALOG.find((a) => a.tier !== "starter")?.id ?? AVATAR_CATALOG[0].id
  );
  const [subTier, setSubTier] = useState<Exclude<SubscriptionTier, "none">>("standard");
  const [subDays, setSubDays] = useState(30);
  const [expUnits, setExpUnits] = useState(10);

  // Collapsible custom message
  const [customizeMsg, setCustomizeMsg] = useState(false);
  const [titleEn, setTitleEn] = useState("Special Gift from Levelia Focus");
  const [titleAr, setTitleAr] = useState("هدية خاصة من Levelia Focus");
  const [bodyEn, setBodyEn] = useState("Enjoy this special reward from the Owner!");
  const [bodyAr, setBodyAr] = useState("استمتع بهذه الهدية الخاصة من مالك الموقع!");

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [sending, setSending] = useState(false);

  const [previousRecipient, rememberRecipient] = useState(initialRecipientId);
  if (previousRecipient !== initialRecipientId) {
    rememberRecipient(initialRecipientId);
    if (initialRecipientId) setTargetUserId(initialRecipientId);
  }

  useEffect(() => {
    onDirtyChange?.(selectedChips.length > 0);
  }, [selectedChips.length, onDirtyChange]);

  const recipient = profiles.find((p) => p.id === targetUserId) ?? null;

  const toggleChip = (key: RewardChipKey) => {
    setSelectedChips((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const filteredAvatars = useMemo(() => {
    const q = avatarSearch.trim().toLowerCase();
    if (!q) return AVATAR_CATALOG;
    return AVATAR_CATALOG.filter(
      (a) =>
        a.nameEn.toLowerCase().includes(q) ||
        a.nameAr.includes(q) ||
        a.id.toLowerCase().includes(q)
    );
  }, [avatarSearch]);

  const selectedAvatarMeta = AVATAR_CATALOG.find(
    (a) => a.id === selectedAvatarId
  );

  // Compute strict payload summary (removed chips are NEVER sent)
  const payloadSummary = useMemo(() => {
    const items: string[] = [];
    const hasCrates = selectedChips.includes("crates");
    const hasPoints = selectedChips.includes("points") && focusPoints > 0;
    const hasAvatar = selectedChips.includes("avatar") && Boolean(selectedAvatarMeta);
    const hasPass = selectedChips.includes("pass") && subDays > 0;
    const hasExp = selectedChips.includes("exp") && expUnits > 0;

    if (hasCrates) {
      if (star1 > 0) items.push(`${star1} × 1★`);
      if (star2 > 0) items.push(`${star2} × 2★`);
      if (star3 > 0) items.push(`${star3} × 3★`);
    }
    if (hasPoints) {
      items.push(
        isAr
          ? `${focusPoints.toLocaleString()} نقطة تركيز`
          : `${focusPoints.toLocaleString()} Focus Points`
      );
    }
    if (hasAvatar && selectedAvatarMeta) {
      items.push(isAr ? selectedAvatarMeta.nameAr : selectedAvatarMeta.nameEn);
    }
    if (hasPass) {
      items.push(
        `${subTier.toUpperCase()} Pass · ${subDays}${isAr ? " يوم" : "d"}`
      );
    }
    if (hasExp) {
      items.push(`+${(expUnits * 10).toLocaleString()} General EXP`);
    }
    return items;
  }, [
    selectedChips,
    star1,
    star2,
    star3,
    focusPoints,
    selectedAvatarMeta,
    subTier,
    subDays,
    expUnits,
    isAr,
  ]);

  const handleConfirmSend = async () => {
    if (!targetUserId || payloadSummary.length === 0) return;
    setSending(true);
    const res = await rpcOwnerSendDirectGift({
      targetUserId,
      titleEn: titleEn.trim(),
      titleAr: titleAr.trim(),
      bodyEn: bodyEn.trim(),
      bodyAr: bodyAr.trim(),
      star1Crates: selectedChips.includes("crates") ? Math.max(0, star1) : 0,
      star2Crates: selectedChips.includes("crates") ? Math.max(0, star2) : 0,
      star3Crates: selectedChips.includes("crates") ? Math.max(0, star3) : 0,
      generalExpUnits: selectedChips.includes("exp") ? Math.max(0, expUnits) : 0,
      subTier: selectedChips.includes("pass") ? subTier : "none",
      subDays: selectedChips.includes("pass") ? Math.max(1, subDays) : 0,
      focusPoints: selectedChips.includes("points")
        ? Math.max(0, Math.floor(focusPoints))
        : 0,
      avatarId: selectedChips.includes("avatar") ? selectedAvatarId : null,
    });
    setSending(false);
    setConfirmOpen(false);

    if (res.error || !res.message) {
      pushToast({
        title: isAr ? "فشل إرسال الهدية" : "Failed to Send Gift",
        description: res.error,
        tone: "warning",
      });
      return;
    }

    pushToast({
      title: isAr
        ? `تم إرسال الهدية إلى ${recipient?.username ?? "اللاعب"}!`
        : `Gift Sent to ${recipient?.username ?? "Player"}!`,
      description: isAr
        ? "تم التوصيل مباشرة إلى صندوق الوارد."
        : "Delivered directly to their Rewards Inbox.",
      tone: "level",
    });
    setSelectedChips([]);
  };

  const chipDefs: Array<{
    key: RewardChipKey;
    label: string;
    Icon: typeof Gift;
  }> = [
    { key: "crates", label: isAr ? "+ صناديق" : "+ Crates", Icon: Gift },
    {
      key: "points",
      label: isAr ? "+ نقاط التركيز" : "+ Focus Points",
      Icon: FocusPointsIcon,
    },
    { key: "avatar", label: isAr ? "+ شخصية" : "+ Avatar", Icon: User },
    { key: "pass", label: isAr ? "+ باقة 2×" : "+ 2× Pass", Icon: Sparkles },
    { key: "exp", label: isAr ? "+ خبرة عامة" : "+ EXP", Icon: Zap },
  ];

  return (
    <div className="space-y-4">
      {/* Recipient banner */}
      {!initialRecipientId && (
        <div>
          <label className="mb-1.5 block text-xs font-bold text-text-secondary">
            {isAr ? "المستلم" : "Recipient"}
          </label>
          <select
            value={targetUserId}
            onChange={(e) => setTargetUserId(e.target.value)}
            className="h-10 w-full rounded-xl border border-border-subtle bg-background px-3 text-xs font-bold text-foreground outline-none focus:border-accent-primary"
          >
            {profiles.map((p) => (
              <option key={p.id} value={p.id}>
                {p.username} ({p.role}) — Lv. {p.general_level}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Reward Type Chips */}
      <div>
        <p className="mb-2 text-xs font-bold uppercase tracking-wider text-text-secondary">
          {isAr ? "اختر المكافآت" : "Choose Rewards"}
        </p>
        <div className="flex flex-wrap gap-2">
          {chipDefs.map(({ key, label, Icon }) => {
            const active = selectedChips.includes(key);
            return (
              <button
                key={key}
                type="button"
                onClick={() => toggleChip(key)}
                className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition-colors ${
                  active
                    ? "border-accent-primary bg-accent-primary text-background"
                    : "border-border-subtle bg-background text-foreground hover:border-accent-primary/55"
                }`}
              >
                {active ? (
                  <Check className="h-3.5 w-3.5" />
                ) : (
                  <Plus className="h-3.5 w-3.5 text-accent-primary" />
                )}
                <Icon className="hidden h-3 w-3 sm:block" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected Reward Editors (ZERO permanent wall of 0s) */}
      {selectedChips.includes("crates") && (
        <div className="rounded-xl border border-border-subtle bg-background p-3.5">
          <p className="mb-2 text-xs font-bold text-foreground">
            {isAr ? "الصناديق" : "Crates"}
          </p>
          <div className="grid grid-cols-3 gap-2">
            {[
              { label: "1★", val: star1, set: setStar1 },
              { label: "2★", val: star2, set: setStar2 },
              { label: "3★", val: star3, set: setStar3 },
            ].map((c) => (
              <label key={c.label} className="block">
                <span className="font-mono text-xs font-bold text-accent-primary">
                  {c.label}
                </span>
                <input
                  type="number"
                  min={0}
                  dir="ltr"
                  value={c.val}
                  onChange={(e) =>
                    c.set(Math.max(0, Number.parseInt(e.target.value || "0", 10) || 0))
                  }
                  className="mt-1 h-9 w-full rounded-lg border border-border-subtle bg-surface px-2.5 font-mono text-xs font-bold text-foreground outline-none focus:border-accent-primary"
                />
              </label>
            ))}
          </div>
        </div>
      )}

      {selectedChips.includes("points") && (
        <div className="rounded-xl border border-border-subtle bg-background p-3.5">
          <label className="block">
            <span className="text-xs font-bold text-accent-primary">
              {isAr ? "نقاط التركيز" : "Focus Points"}
            </span>
            <input
              type="number"
              min={1}
              dir="ltr"
              value={focusPoints}
              onChange={(e) =>
                setFocusPoints(
                  Math.max(0, Number.parseInt(e.target.value || "0", 10) || 0)
                )
              }
              className="mt-1.5 h-9 w-full rounded-lg border border-border-subtle bg-surface px-3 font-mono text-xs font-bold text-foreground outline-none focus:border-accent-primary"
            />
          </label>
        </div>
      )}

      {selectedChips.includes("avatar") && (
        <div className="space-y-2.5 rounded-xl border border-border-subtle bg-background p-3.5">
          <p className="text-xs font-bold text-foreground">
            {isAr ? "اختر شخصية" : "Select Avatar"}
          </p>
          <div className="relative">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-muted" />
            <input
              type="text"
              value={avatarSearch}
              onChange={(e) => setAvatarSearch(e.target.value)}
              placeholder={isAr ? "ابحث عن شخصية..." : "Search avatars..."}
              className="h-9 w-full rounded-lg border border-border-subtle bg-surface ps-8 pe-3 text-xs text-foreground placeholder:text-text-muted outline-none focus:border-accent-primary"
            />
          </div>
          <div className="grid max-h-48 grid-cols-3 gap-2 overflow-y-auto sm:grid-cols-4">
            {filteredAvatars.map((av) => {
              const active = selectedAvatarId === av.id;
              return (
                <button
                  key={av.id}
                  type="button"
                  onClick={() => setSelectedAvatarId(av.id)}
                  className={`flex flex-col items-center rounded-xl border p-1.5 text-center transition-colors ${
                    active
                      ? "border-accent-primary bg-surface-elevated"
                      : "border-border-subtle bg-surface hover:border-text-muted"
                  }`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={avatarPoster(av.id)}
                    alt={av.nameEn}
                    loading="lazy"
                    className="h-12 w-12 object-contain"
                  />
                  <span className="mt-1 w-full truncate text-xs font-bold text-foreground">
                    {isAr ? av.nameAr : av.nameEn}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {selectedChips.includes("pass") && (
        <div className="space-y-2.5 rounded-xl border border-border-subtle bg-background p-3.5">
          <p className="text-xs font-bold text-foreground">
            {isAr ? "باقة 2× برستيج" : "2× Pass"}
          </p>
          <div className="grid grid-cols-3 gap-1.5">
            {(["standard", "premium", "legendary"] as const).map((tier) => (
              <button
                key={tier}
                type="button"
                onClick={() => setSubTier(tier)}
                className={`h-8 rounded-lg border text-xs font-bold capitalize transition-colors ${
                  subTier === tier
                    ? "border-accent-primary bg-accent-primary text-background"
                    : "border-border-subtle bg-surface text-text-secondary"
                }`}
              >
                {tier}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {[7, 30, 365].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setSubDays(d)}
                className={`h-8 rounded-lg border px-3 font-mono text-xs font-bold ${
                  subDays === d
                    ? "border-accent-primary bg-accent-primary/15 text-accent-primary"
                    : "border-border-subtle bg-surface text-text-secondary"
                }`}
              >
                {d}d
              </button>
            ))}
            <input
              type="number"
              min={1}
              dir="ltr"
              value={subDays}
              onChange={(e) =>
                setSubDays(
                  Math.max(1, Number.parseInt(e.target.value || "1", 10) || 1)
                )
              }
              className="h-8 w-20 rounded-lg border border-border-subtle bg-surface px-2 font-mono text-xs font-bold text-foreground outline-none focus:border-accent-primary"
            />
          </div>
        </div>
      )}

      {selectedChips.includes("exp") && (
        <div className="rounded-xl border border-border-subtle bg-background p-3.5">
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-bold text-foreground">
              {isAr ? "وحدات خبرة عامة (×10)" : "General EXP units (×10)"}
            </label>
            <span dir="ltr" className="font-mono text-xs font-bold text-accent-positive">
              = +{(expUnits * 10).toLocaleString()} EXP
            </span>
          </div>
          <input
            type="number"
            min={1}
            dir="ltr"
            value={expUnits}
            onChange={(e) =>
              setExpUnits(
                Math.max(0, Number.parseInt(e.target.value || "0", 10) || 0)
              )
            }
            className="mt-2 h-9 w-full rounded-lg border border-border-subtle bg-surface px-3 font-mono text-xs font-bold text-foreground outline-none focus:border-accent-primary"
          />
        </div>
      )}

      {/* Collapsible Custom Message */}
      <div className="overflow-hidden rounded-xl border border-border-subtle bg-background">
        <button
          type="button"
          onClick={() => setCustomizeMsg((v) => !v)}
          className="flex h-10 w-full items-center justify-between px-3.5 text-xs font-bold text-text-secondary hover:text-foreground"
        >
          <span>{isAr ? "تخصيص الرسالة" : "Customize Message"}</span>
          {customizeMsg ? (
            <ChevronUp className="h-4 w-4" />
          ) : (
            <ChevronDown className="h-4 w-4" />
          )}
        </button>
        {customizeMsg && (
          <div className="grid gap-2.5 border-t border-border-subtle p-3.5 sm:grid-cols-2">
            <input
              type="text"
              dir="ltr"
              value={titleEn}
              onChange={(e) => setTitleEn(e.target.value)}
              placeholder="Title (EN)"
              className="h-9 rounded-lg border border-border-subtle bg-surface px-3 text-xs text-foreground outline-none focus:border-accent-primary"
            />
            <input
              type="text"
              dir="rtl"
              value={titleAr}
              onChange={(e) => setTitleAr(e.target.value)}
              placeholder="العنوان (AR)"
              className="h-9 rounded-lg border border-border-subtle bg-surface px-3 text-xs text-foreground outline-none focus:border-accent-primary"
            />
            <input
              type="text"
              dir="ltr"
              value={bodyEn}
              onChange={(e) => setBodyEn(e.target.value)}
              placeholder="Message (EN)"
              className="h-9 rounded-lg border border-border-subtle bg-surface px-3 text-xs text-foreground outline-none focus:border-accent-primary"
            />
            <input
              type="text"
              dir="rtl"
              value={bodyAr}
              onChange={(e) => setBodyAr(e.target.value)}
              placeholder="الرسالة (AR)"
              className="h-9 rounded-lg border border-border-subtle bg-surface px-3 text-xs text-foreground outline-none focus:border-accent-primary"
            />
          </div>
        )}
      </div>

      {/* Review Summary & Submit */}
      {payloadSummary.length > 0 && (
        <div className="rounded-xl border border-accent-primary/40 bg-background p-3 text-xs">
          <p className="font-bold text-accent-primary">
            {isAr
              ? `إلى: ${recipient?.username ?? "—"}`
              : `Recipient: ${recipient?.username ?? "—"}`}
          </p>
          <ul className="mt-1 space-y-0.5 text-foreground">
            {payloadSummary.map((line, idx) => (
              <li key={idx}>• {line}</li>
            ))}
          </ul>
        </div>
      )}

      <button
        type="button"
        disabled={sending || !targetUserId || payloadSummary.length === 0}
        onClick={() => setConfirmOpen(true)}
        className="flex h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-accent-primary text-xs font-extrabold text-background transition-opacity hover:opacity-90 disabled:opacity-45"
      >
        {sending ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <Send className="h-4 w-4" />
        )}
        <span>{isAr ? "إرسال الهدية" : "Send Direct Gift"}</span>
      </button>

      {confirmOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="safe-modal-pad fixed inset-0 z-[105] flex items-center justify-center bg-background/90 p-4"
            role="dialog"
            aria-modal="true"
            dir={dir}
            onClick={() => setConfirmOpen(false)}
          >
            <div
              className="w-full max-w-sm space-y-4 rounded-2xl border border-border-subtle bg-surface p-5 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className="text-base font-extrabold text-foreground">
                {isAr ? "تأكيد إرسال الهدية" : "Confirm Direct Gift"}
              </h3>
              <div className="space-y-1 rounded-xl border border-border-subtle bg-background p-3 text-xs">
                <p className="font-bold text-accent-primary">
                  {recipient?.username}
                </p>
                {payloadSummary.map((line, i) => (
                  <p key={i} className="text-foreground">
                    • {line}
                  </p>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmOpen(false)}
                  className="h-10 rounded-xl border border-border-subtle bg-background text-xs font-bold text-text-secondary"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="button"
                  disabled={sending}
                  onClick={() => void handleConfirmSend()}
                  className="h-10 rounded-xl bg-accent-primary text-xs font-extrabold text-background disabled:opacity-50"
                >
                  {t.common.confirm}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
