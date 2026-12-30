"use client";

import { avatarPoster } from "@/lib/avatars";
import { FocusPointsIcon } from "@/components/FocusPointsIcon";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Gift,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  User,
  X,
  Zap,
} from "lucide-react";
import { AVATAR_CATALOG } from "@/lib/avatars";
import {
  rpcOwnerCreatePromoCode,
  rpcOwnerDeletePromoCode,
  rpcOwnerListPromoCodes,
  rpcOwnerTogglePromoCode,
} from "@/lib/storage";
import { useGameStore } from "@/store/useGameStore";
import { useLanguage } from "@/store/useLanguageStore";
import type { PromoCodeRecord } from "@/types/game";

type PromoRewardChip = "crates" | "points" | "avatar" | "standardPass" | "exp";

function getPromoStatus(
  c: PromoCodeRecord,
  nowMs: number
): "active" | "scheduled" | "expired" | "maxed" | "disabled" {
  if (!c.is_active) return "disabled";
  if (c.starts_at && Date.parse(c.starts_at) > nowMs) return "scheduled";
  if (c.expires_at && Date.parse(c.expires_at) < nowMs) return "expired";
  if (c.max_uses !== null && c.used_count >= c.max_uses) return "maxed";
  return "active";
}

export function OwnerPromoCodesSection({
  onDirtyChange,
}: {
  onDirtyChange?: (dirty: boolean) => void;
} = {}) {
  const { pushToast } = useGameStore();
  const { isAr, dir, t } = useLanguage();
  const tp = t.ownerPromoCodes;

  const [codes, setCodes] = useState<PromoCodeRecord[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(0);

  // Create modal state
  const [showCreate, setShowCreate] = useState(false);
  const [code, setCode] = useState("");
  const [selectedChips, setSelectedChips] = useState<PromoRewardChip[]>([]);
  const [star1, setStar1] = useState(1);
  const [star2, setStar2] = useState(0);
  const [star3, setStar3] = useState(0);
  const [focusPoints, setFocusPoints] = useState(500);
  const [avatarSearch, setAvatarSearch] = useState("");
  const [avatarId, setAvatarId] = useState(
    AVATAR_CATALOG.find((a) => a.tier !== "starter")?.id ?? AVATAR_CATALOG[0].id
  );
  const [standardSubDays, setStandardSubDays] = useState(7);
  const [expUnits, setExpUnits] = useState(10);

  const [showDetails, setShowDetails] = useState(false);
  const [titleEn, setTitleEn] = useState("");
  const [titleAr, setTitleAr] = useState("");
  const [showAvailability, setShowAvailability] = useState(false);
  const [startsAt, setStartsAt] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [maxUses, setMaxUses] = useState("");

  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteRow, setConfirmDeleteRow] =
    useState<PromoCodeRecord | null>(null);

  const loadCodes = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await rpcOwnerListPromoCodes();
    if (res.error) setError(res.error);
    else setCodes(res.codes);
    setNowMs(Date.now());
    setLoading(false);
  }, []);

  useEffect(() => {
    queueMicrotask(() => {
      void loadCodes();
    });
  }, [loadCodes]);

  useEffect(() => {
    onDirtyChange?.(showCreate && (code.trim().length > 0 || selectedChips.length > 0));
  }, [showCreate, code, selectedChips.length, onDirtyChange]);

  const toggleChip = (chip: PromoRewardChip) => {
    setSelectedChips((prev) =>
      prev.includes(chip) ? prev.filter((c) => c !== chip) : [...prev, chip]
    );
  };

  const filteredCodes = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return codes;
    return codes.filter(
      (c) =>
        c.code.toLowerCase().includes(q) ||
        (c.title_en ?? "").toLowerCase().includes(q) ||
        (c.title_ar ?? "").includes(q)
    );
  }, [codes, search]);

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

  const resetForm = () => {
    setCode("");
    setSelectedChips([]);
    setTitleEn("");
    setTitleAr("");
    setStartsAt("");
    setExpiresAt("");
    setMaxUses("");
    setCreateError(null);
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    const normCode = code.trim().toUpperCase().replace(/\s+/g, "");
    if (normCode.length < 2) {
      setCreateError(isAr ? "أدخل كوداً صالحاً." : "Code must be at least 2 characters.");
      return;
    }

    const s1 = selectedChips.includes("crates") ? Math.max(0, star1) : 0;
    const s2 = selectedChips.includes("crates") ? Math.max(0, star2) : 0;
    const s3 = selectedChips.includes("crates") ? Math.max(0, star3) : 0;
    const fp = selectedChips.includes("points") ? Math.max(0, Math.floor(focusPoints)) : 0;
    const avId = selectedChips.includes("avatar") ? avatarId : null;
    const stdDays = selectedChips.includes("standardPass") ? Math.max(0, standardSubDays) : 0;
    const eu = selectedChips.includes("exp") ? Math.max(0, expUnits) : 0;

    if (s1 <= 0 && s2 <= 0 && s3 <= 0 && fp <= 0 && !avId && stdDays <= 0 && eu <= 0) {
      setCreateError(tp.rewardRequiredErr);
      return;
    }

    setCreating(true);
    setCreateError(null);
    const parsedMax = maxUses.trim() ? Number.parseInt(maxUses.trim(), 10) : null;
    const res = await rpcOwnerCreatePromoCode({
      code: normCode,
      titleEn: titleEn.trim() || undefined,
      titleAr: titleAr.trim() || undefined,
      star1Crates: s1,
      star2Crates: s2,
      star3Crates: s3,
      generalExpUnits: eu,
      standardSubDays: stdDays,
      focusPoints: fp,
      avatarId: avId,
      startsAt: startsAt ? new Date(startsAt).toISOString() : null,
      expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null,
      maxUses: parsedMax && parsedMax > 0 ? parsedMax : null,
    });
    setCreating(false);

    if (res.error || !res.record) {
      setCreateError(res.error ?? "Failed to create promo code.");
      return;
    }

    setCodes((prev) => [res.record!, ...prev]);
    setNowMs(Date.now());
    resetForm();
    setShowCreate(false);
    pushToast({
      title: isAr ? `تم إنشاء الكود ${res.record.code}` : `Created code ${res.record.code}`,
      tone: "level",
    });
  };

  const handleToggle = async (row: PromoCodeRecord) => {
    setBusyId(row.id);
    const res = await rpcOwnerTogglePromoCode(row.id, !row.is_active);
    setBusyId(null);
    if (res.error || !res.record) {
      pushToast({
        title: isAr ? "فشل التحديث" : "Toggle Failed",
        description: res.error,
        tone: "warning",
      });
      return;
    }
    setCodes((prev) => prev.map((c) => (c.id === row.id ? res.record! : c)));
  };

  const handleDelete = async (row: PromoCodeRecord) => {
    setBusyId(row.id);
    const res = await rpcOwnerDeletePromoCode(row.id);
    setBusyId(null);
    setConfirmDeleteRow(null);
    if (!res.ok) {
      pushToast({
        title: isAr ? "فشل الحذف" : "Delete Failed",
        description: res.error,
        tone: "warning",
      });
      return;
    }
    setCodes((prev) => prev.filter((c) => c.id !== row.id));
    pushToast({
      title: isAr ? `تم حذف الكود ${row.code}` : `Deleted code ${row.code}`,
      tone: "warning",
    });
  };

  const statusMeta = (status: ReturnType<typeof getPromoStatus>) => {
    if (status === "active")
      return {
        label: tp.statusActive,
        cls: "border-accent-positive/35 bg-accent-positive/10 text-accent-positive",
      };
    if (status === "scheduled")
      return {
        label: tp.statusScheduled,
        cls: "border-accent-primary/35 bg-accent-primary/10 text-accent-primary",
      };
    if (status === "expired")
      return {
        label: tp.statusExpired,
        cls: "border-danger/40 bg-danger/10 text-danger",
      };
    if (status === "maxed")
      return {
        label: tp.statusMaxed,
        cls: "border-accent-primary/45 bg-accent-primary/10 text-accent-primary",
      };
    return {
      label: tp.statusDisabled,
      cls: "border-border-subtle bg-background text-text-secondary",
    };
  };

  const chipDefs: Array<{ key: PromoRewardChip; label: string; Icon: typeof Gift }> = [
    { key: "crates", label: isAr ? "+ صناديق" : "+ Crates", Icon: Gift },
    { key: "points", label: isAr ? "+ نقاط التركيز" : "+ Focus Points", Icon: FocusPointsIcon },
    { key: "avatar", label: isAr ? "+ شخصية" : "+ Avatar", Icon: User },
    {
      key: "standardPass",
      label: isAr ? "+ باقة عادية 2×" : "+ 2× Standard",
      Icon: Sparkles,
    },
    { key: "exp", label: isAr ? "+ خبرة عامة" : "+ General EXP", Icon: Zap },
  ];

  return (
    <div className="space-y-4">
      {/* Top Bar: Search + + New Code */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="relative min-w-0 flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-muted" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={isAr ? "ابحث عن كود..." : "Search promo codes..."}
            className="h-9 w-full rounded-xl border border-border-subtle bg-surface ps-8 pe-3 text-xs text-foreground placeholder:text-text-muted outline-none focus:border-accent-primary"
          />
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadCodes()}
            aria-label={t.common.refresh}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-border-subtle bg-surface text-text-secondary hover:border-accent-primary/50 hover:text-foreground"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
          <button
            type="button"
            onClick={() => {
              resetForm();
              setShowCreate(true);
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-accent-primary px-3.5 text-xs font-extrabold text-background hover:opacity-90"
          >
            <Plus className="h-4 w-4" />
            <span>{isAr ? "كود جديد" : "New Code"}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-danger/40 bg-danger/10 px-3.5 py-2.5 text-xs text-danger">
          {error}
        </div>
      )}

      {/* Codes List */}
      <section className="overflow-hidden rounded-2xl border border-border-subtle bg-surface">
        {loading && codes.length === 0 ? (
          <div className="flex items-center justify-center gap-2 py-12 text-xs text-text-secondary">
            <Loader2 className="h-4 w-4 animate-spin text-accent-primary" />
            {t.common.loading}
          </div>
        ) : filteredCodes.length === 0 ? (
          <p className="py-10 text-center text-xs text-text-muted">
            {tp.emptyList}
          </p>
        ) : (
          <div className="divide-y divide-border-subtle">
            {filteredCodes.map((row) => {
              const status = getPromoStatus(row, nowMs);
              const meta = statusMeta(status);
              const busy = busyId === row.id;
              return (
                <div
                  key={row.id}
                  className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between"
                >
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        dir="ltr"
                        className="rounded-lg border border-accent-primary/45 bg-background px-2.5 py-0.5 font-mono text-xs font-extrabold text-accent-primary"
                      >
                        {row.code}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 font-mono text-xs font-bold uppercase ${meta.cls}`}
                      >
                        {meta.label}
                      </span>
                      <span
                        dir="ltr"
                        className="rounded-full border border-border-subtle bg-background px-2 py-0.5 font-mono text-xs text-text-secondary"
                      >
                        {tp.usesLabel(row.used_count, row.max_uses)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 font-mono text-xs text-text-secondary">
                      {row.star1_crates > 0 && (
                        <span className="rounded bg-background px-2 py-0.5">
                          {row.star1_crates}× 1★
                        </span>
                      )}
                      {row.star2_crates > 0 && (
                        <span className="rounded bg-background px-2 py-0.5">
                          {row.star2_crates}× 2★
                        </span>
                      )}
                      {row.star3_crates > 0 && (
                        <span className="rounded bg-background px-2 py-0.5 text-accent-primary">
                          {row.star3_crates}× 3★
                        </span>
                      )}
                      {(row.focus_points ?? 0) > 0 && (
                        <span className="rounded bg-background px-2 py-0.5 text-accent-primary">
                          +{row.focus_points} pts
                        </span>
                      )}
                      {row.avatar_id && (
                        <span className="rounded bg-background px-2 py-0.5 text-foreground">
                          {row.avatar_id}
                        </span>
                      )}
                      {row.general_exp_units > 0 && (
                        <span className="rounded bg-background px-2 py-0.5 text-accent-positive">
                          +{row.general_exp_units * 10} EXP
                        </span>
                      )}
                      {(row.standard_sub_days ?? 0) > 0 && (
                        <span className="rounded bg-background px-2 py-0.5 text-accent-primary">
                          {tp.standardSubChip(row.standard_sub_days!)}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleToggle(row)}
                      className={`h-8 rounded-lg border px-3 text-xs font-bold transition-colors disabled:opacity-50 ${
                        row.is_active
                          ? "border-accent-primary/45 bg-accent-primary/10 text-accent-primary"
                          : "border-accent-positive/35 bg-accent-positive/10 text-accent-positive"
                      }`}
                    >
                      {row.is_active ? tp.disableBtn : tp.enableBtn}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setConfirmDeleteRow(row)}
                      aria-label={tp.deleteBtn}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-danger/40 bg-danger/10 text-danger hover:bg-danger/20"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Delete Confirmation Modal */}
      {confirmDeleteRow &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="safe-modal-pad fixed inset-0 z-[105] flex items-center justify-center bg-background/90 p-4"
            role="dialog"
            aria-modal="true"
            dir={dir}
            onClick={() => setConfirmDeleteRow(null)}
          >
            <div
              className="w-full max-w-sm space-y-4 rounded-2xl border border-danger/50 bg-surface p-5"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className="text-base font-extrabold text-foreground">
                {isAr ? `حذف الكود ${confirmDeleteRow.code}؟` : `Delete code ${confirmDeleteRow.code}?`}
              </h3>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDeleteRow(null)}
                  className="h-10 rounded-xl border border-border-subtle bg-background text-xs font-bold text-text-secondary"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="button"
                  disabled={busyId === confirmDeleteRow.id}
                  onClick={() => void handleDelete(confirmDeleteRow)}
                  className="h-10 rounded-xl bg-danger text-xs font-extrabold text-white"
                >
                  {tp.deleteBtn}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Dynamic Create Promo Code Modal */}
      {showCreate &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="safe-modal-pad fixed inset-0 z-[105] flex items-end justify-center bg-background/90 sm:items-center sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-label={isAr ? "إنشاء كود جديد" : "Create Promo Code"}
            dir={dir}
            onClick={() => setShowCreate(false)}
          >
            <form
              onSubmit={(e) => void handleCreate(e)}
              onClick={(e) => e.stopPropagation()}
              className="flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl border border-border-subtle bg-surface shadow-2xl sm:rounded-2xl"
            >
              <div className="flex items-center justify-between border-b border-border-subtle px-5 py-3.5">
                <h2 className="text-base font-extrabold text-foreground">
                  {isAr ? "كود ترويجي جديد" : "New Promo Code"}
                </h2>
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  aria-label={t.common.close}
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-border-subtle bg-background text-text-secondary"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
                <div>
                  <label className="mb-1.5 block text-xs font-bold text-foreground">
                    {isAr ? "اسم الكود" : "Code Name"}
                  </label>
                  <input
                    type="text"
                    required
                    dir="ltr"
                    value={code}
                    onChange={(e) =>
                      setCode(e.target.value.toUpperCase().replace(/\s+/g, ""))
                    }
                    placeholder="RAMADAN26"
                    className="h-11 w-full rounded-xl border border-border-subtle bg-background px-3.5 font-mono text-sm font-extrabold uppercase text-accent-primary placeholder:text-text-muted outline-none focus:border-accent-primary"
                  />
                </div>

                {/* Reward Chips */}
                <div>
                  <p className="mb-2 text-xs font-bold uppercase tracking-wider text-text-secondary">
                    {isAr ? "المكافآت" : "Rewards"}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {chipDefs.map(({ key, label, Icon }) => {
                      const active = selectedChips.includes(key);
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => toggleChip(key)}
                          className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-bold transition-colors ${
                            active
                              ? "border-accent-primary bg-accent-primary text-background"
                              : "border-border-subtle bg-background text-foreground hover:border-accent-primary/55"
                          }`}
                        >
                          {active ? (
                            <Check className="h-3 w-3" />
                          ) : (
                            <Icon className="h-3 w-3 text-accent-primary" />
                          )}
                          <span>{label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {selectedChips.includes("crates") && (
                  <div className="grid grid-cols-3 gap-2 rounded-xl border border-border-subtle bg-background p-3">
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
                            c.set(
                              Math.max(0, Number.parseInt(e.target.value || "0", 10) || 0)
                            )
                          }
                          className="mt-1 h-9 w-full rounded-lg border border-border-subtle bg-surface px-2 font-mono text-xs text-foreground outline-none"
                        />
                      </label>
                    ))}
                  </div>
                )}

                {selectedChips.includes("points") && (
                  <label className="block rounded-xl border border-border-subtle bg-background p-3">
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
                      className="mt-1 h-9 w-full rounded-lg border border-border-subtle bg-surface px-3 font-mono text-xs text-foreground outline-none"
                    />
                  </label>
                )}

                {selectedChips.includes("avatar") && (
                  <div className="space-y-2 rounded-xl border border-border-subtle bg-background p-3">
                    <input
                      type="text"
                      value={avatarSearch}
                      onChange={(e) => setAvatarSearch(e.target.value)}
                      placeholder={isAr ? "ابحث عن شخصية..." : "Search avatars..."}
                      className="h-8 w-full rounded-lg border border-border-subtle bg-surface px-3 text-xs text-foreground outline-none"
                    />
                    <div className="grid max-h-36 grid-cols-3 gap-1.5 overflow-y-auto">
                      {filteredAvatars.map((av) => (
                        <button
                          key={av.id}
                          type="button"
                          onClick={() => setAvatarId(av.id)}
                          className={`flex flex-col items-center rounded-lg border p-1 ${
                            avatarId === av.id
                              ? "border-accent-primary bg-surface-elevated"
                              : "border-border-subtle bg-surface"
                          }`}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={avatarPoster(av.id)}
                            alt={av.nameEn}
                            loading="lazy"
                            className="h-10 w-10 object-contain"
                          />
                          <span className="w-full truncate text-center text-xs font-bold text-foreground">
                            {isAr ? av.nameAr : av.nameEn}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* STRICTLY Standard-tier only for Promo Codes */}
                {selectedChips.includes("standardPass") && (
                  <label className="block rounded-xl border border-border-subtle bg-background p-3">
                    <span className="text-xs font-bold text-accent-primary">
                      {isAr
                        ? "أيام باقة 2× العادية فقط (Standard)"
                        : "2× Standard Pass Days (Standard Only)"}
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={365}
                      dir="ltr"
                      value={standardSubDays}
                      onChange={(e) =>
                        setStandardSubDays(
                          Math.max(0, Number.parseInt(e.target.value || "0", 10) || 0)
                        )
                      }
                      className="mt-1 h-9 w-full rounded-lg border border-border-subtle bg-surface px-3 font-mono text-xs text-foreground outline-none"
                    />
                  </label>
                )}

                {selectedChips.includes("exp") && (
                  <div className="rounded-xl border border-border-subtle bg-background p-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-foreground">
                        {isAr ? "وحدات خبرة عامة (×10)" : "General EXP units (×10)"}
                      </span>
                      <span dir="ltr" className="font-mono text-xs font-bold text-accent-positive">
                        +{(expUnits * 10).toLocaleString()} EXP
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
                      className="mt-1.5 h-9 w-full rounded-lg border border-border-subtle bg-surface px-3 font-mono text-xs text-foreground outline-none"
                    />
                  </div>
                )}

                {/* Collapsible Optional Details */}
                <div className="overflow-hidden rounded-xl border border-border-subtle bg-background">
                  <button
                    type="button"
                    onClick={() => setShowDetails((v) => !v)}
                    className="flex h-9 w-full items-center justify-between px-3 text-xs font-bold text-text-secondary"
                  >
                    <span>{isAr ? "تفاصيل اختيارية (العنوان)" : "Optional details"}</span>
                    {showDetails ? (
                      <ChevronUp className="h-4 w-4" />
                    ) : (
                      <ChevronDown className="h-4 w-4" />
                    )}
                  </button>
                  {showDetails && (
                    <div className="grid gap-2 border-t border-border-subtle p-3 sm:grid-cols-2">
                      <input
                        type="text"
                        dir="ltr"
                        value={titleEn}
                        onChange={(e) => setTitleEn(e.target.value)}
                        placeholder="Title EN"
                        className="h-9 rounded-lg border border-border-subtle bg-surface px-3 text-xs text-foreground"
                      />
                      <input
                        type="text"
                        dir="rtl"
                        value={titleAr}
                        onChange={(e) => setTitleAr(e.target.value)}
                        placeholder="العنوان AR"
                        className="h-9 rounded-lg border border-border-subtle bg-surface px-3 text-xs text-foreground"
                      />
                    </div>
                  )}
                </div>

                {/* Collapsible Optional Availability */}
                <div className="overflow-hidden rounded-xl border border-border-subtle bg-background">
                  <button
                    type="button"
                    onClick={() => setShowAvailability((v) => !v)}
                    className="flex h-9 w-full items-center justify-between px-3 text-xs font-bold text-text-secondary"
                  >
                    <span>{isAr ? "الصلاحية والحد الأقصى" : "Optional availability"}</span>
                    {showAvailability ? (
                      <ChevronUp className="h-4 w-4" />
                    ) : (
                      <ChevronDown className="h-4 w-4" />
                    )}
                  </button>
                  {showAvailability && (
                    <div className="grid gap-2 border-t border-border-subtle p-3 sm:grid-cols-3">
                      <label className="block">
                        <span className="text-xs text-text-muted">{tp.startsAtLabel}</span>
                        <input
                          type="datetime-local"
                          dir="ltr"
                          value={startsAt}
                          onChange={(e) => setStartsAt(e.target.value)}
                          className="mt-0.5 h-9 w-full rounded-lg border border-border-subtle bg-surface px-2 font-mono text-xs text-foreground"
                        />
                      </label>
                      <label className="block">
                        <span className="text-xs text-text-muted">{tp.expiresAtLabel}</span>
                        <input
                          type="datetime-local"
                          dir="ltr"
                          value={expiresAt}
                          onChange={(e) => setExpiresAt(e.target.value)}
                          className="mt-0.5 h-9 w-full rounded-lg border border-border-subtle bg-surface px-2 font-mono text-xs text-foreground"
                        />
                      </label>
                      <label className="block">
                        <span className="text-xs text-text-muted">{tp.maxUsesLabel}</span>
                        <input
                          type="number"
                          min={1}
                          dir="ltr"
                          value={maxUses}
                          onChange={(e) => setMaxUses(e.target.value)}
                          placeholder="∞"
                          className="mt-0.5 h-9 w-full rounded-lg border border-border-subtle bg-surface px-2 font-mono text-xs text-foreground"
                        />
                      </label>
                    </div>
                  )}
                </div>

                {createError && (
                  <p className="rounded-xl border border-danger/40 bg-danger/10 px-3 py-2 text-xs font-semibold text-danger">
                    {createError}
                  </p>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-border-subtle px-5 py-3.5">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="h-10 rounded-xl border border-border-subtle bg-background px-4 text-xs font-bold text-text-secondary"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-accent-primary px-5 text-xs font-extrabold text-background disabled:opacity-50"
                >
                  {creating && <Loader2 className="h-4 w-4 animate-spin" />}
                  {tp.createBtn}
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}
    </div>
  );
}
