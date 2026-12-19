"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  Gift,
  Loader2,
  Plus,
  RefreshCw,
  Ticket,
  Trash2,
  Zap,
} from "lucide-react";
import {
  rpcOwnerCreatePromoCode,
  rpcOwnerDeletePromoCode,
  rpcOwnerListPromoCodes,
  rpcOwnerTogglePromoCode,
} from "@/lib/storage";
import { useGameStore } from "@/store/useGameStore";
import { useLanguage } from "@/store/useLanguageStore";
import type { PromoCodeRecord } from "@/types/game";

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

export function OwnerPromoCodesSection() {
  const { pushToast } = useGameStore();
  const { t } = useLanguage();
  const tp = t.ownerPromoCodes;

  const [codes, setCodes] = useState<PromoCodeRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(0);

  // Create form state
  const [code, setCode] = useState("");
  const [titleEn, setTitleEn] = useState("");
  const [titleAr, setTitleAr] = useState("");
  const [star1, setStar1] = useState(0);
  const [star2, setStar2] = useState(0);
  const [star3, setStar3] = useState(0);
  const [expUnits, setExpUnits] = useState(0);
  const [standardSubDays, setStandardSubDays] = useState(0);
  const [startsAt, setStartsAt] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [maxUses, setMaxUses] = useState("");
  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const loadCodes = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await rpcOwnerListPromoCodes();
    if (res.error) {
      setError(res.error);
    } else {
      setCodes(res.codes);
    }
    setNowMs(Date.now());
    setLoading(false);
  }, []);

  useEffect(() => {
    queueMicrotask(() => {
      void loadCodes();
    });
  }, [loadCodes]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    const normCode = code.trim().toUpperCase();
    if (normCode.length < 2) return;
    if (
      star1 <= 0 &&
      star2 <= 0 &&
      star3 <= 0 &&
      expUnits <= 0 &&
      standardSubDays <= 0
    ) {
      setError(tp.rewardRequiredErr);
      return;
    }

    setCreating(true);
    setError(null);
    const parsedMax = maxUses.trim() ? Number.parseInt(maxUses.trim(), 10) : null;
    const res = await rpcOwnerCreatePromoCode({
      code: normCode,
      titleEn: titleEn.trim() || undefined,
      titleAr: titleAr.trim() || undefined,
      star1Crates: Math.max(0, star1),
      star2Crates: Math.max(0, star2),
      star3Crates: Math.max(0, star3),
      generalExpUnits: Math.max(0, expUnits),
      standardSubDays: Math.max(0, standardSubDays),
      startsAt: startsAt ? new Date(startsAt).toISOString() : null,
      expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null,
      maxUses: parsedMax && parsedMax > 0 ? parsedMax : null,
    });
    setCreating(false);

    if (res.error || !res.record) {
      setError(res.error ?? "Failed to create promo code.");
      return;
    }

    setCodes((prev) => [res.record!, ...prev]);
    setCode("");
    setTitleEn("");
    setTitleAr("");
    setStar1(0);
    setStar2(0);
    setStar3(0);
    setExpUnits(0);
    setStandardSubDays(0);
    setStartsAt("");
    setExpiresAt("");
    setMaxUses("");
    setNowMs(Date.now());
    pushToast({
      title: `Created code ${res.record.code}`,
      description: "Ready for players to redeem in Season & Crates.",
      tone: "info",
    });
  };

  const handleToggle = async (row: PromoCodeRecord) => {
    setBusyId(row.id);
    const res = await rpcOwnerTogglePromoCode(row.id, !row.is_active);
    setBusyId(null);
    if (res.error || !res.record) {
      pushToast({
        title: "Toggle Failed",
        description: res.error ?? "Could not update code.",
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
    setConfirmDeleteId(null);
    if (!res.ok) {
      pushToast({
        title: "Delete Failed",
        description: res.error ?? "Could not delete code.",
        tone: "warning",
      });
      return;
    }
    setCodes((prev) => prev.filter((c) => c.id !== row.id));
    pushToast({
      title: `Deleted code ${row.code}`,
      tone: "warning",
    });
  };

  const statusMeta = (status: ReturnType<typeof getPromoStatus>) => {
    if (status === "active") {
      return {
        label: tp.statusActive,
        cls: "border-emerald-400/50 bg-emerald-500/15 text-emerald-300",
      };
    }
    if (status === "scheduled") {
      return {
        label: tp.statusScheduled,
        cls: "border-sky-400/50 bg-sky-500/15 text-sky-200",
      };
    }
    if (status === "expired") {
      return {
        label: tp.statusExpired,
        cls: "border-rose-400/50 bg-rose-500/15 text-rose-300",
      };
    }
    if (status === "maxed") {
      return {
        label: tp.statusMaxed,
        cls: "border-amber-400/50 bg-amber-500/15 text-amber-200",
      };
    }
    return {
      label: tp.statusDisabled,
      cls: "border-slate-600 bg-slate-800 text-slate-300",
    };
  };

  return (
    <div className="space-y-5">
      {/* Create Form */}
      <form
        onSubmit={handleCreate}
        className="rpg-panel rounded-2xl border border-purple-500/35 p-5 sm:p-6"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-100 sm:text-lg">
              <Ticket className="h-5 w-5 text-purple-300" />
              {tp.createTitle}
            </h2>
            <p className="mt-1 text-xs text-slate-400">{tp.createSubtitle}</p>
          </div>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-300">
              {tp.codeLabel}
            </label>
            <input
              type="text"
              required
              dir="ltr"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/\s+/g, ""))}
              placeholder={tp.codePlaceholder}
              className="w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3 py-2 font-mono text-xs font-bold uppercase text-slate-100 placeholder:text-slate-600 outline-none focus:border-purple-400"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-300">
              {tp.titleEnLabel}
            </label>
            <input
              type="text"
              dir="ltr"
              value={titleEn}
              onChange={(e) => setTitleEn(e.target.value)}
              placeholder={tp.titleEnPlaceholder}
              className="w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-600 outline-none focus:border-purple-400"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-300">
              {tp.titleArLabel}
            </label>
            <input
              type="text"
              dir="rtl"
              value={titleAr}
              onChange={(e) => setTitleAr(e.target.value)}
              placeholder={tp.titleArPlaceholder}
              className="w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-600 outline-none focus:border-purple-400"
            />
          </div>
        </div>

        {/* Reward Quantities */}
        <div className="mt-4 grid gap-3 sm:grid-cols-5">
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-300">
              {tp.star1Label}
            </label>
            <input
              type="number"
              min={0}
              max={100}
              dir="ltr"
              value={star1}
              onChange={(e) => setStar1(Math.max(0, Number.parseInt(e.target.value || "0", 10) || 0))}
              className="w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3 py-2 font-mono text-xs font-bold text-slate-100 outline-none focus:border-sky-400"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-sky-300">
              {tp.star2Label}
            </label>
            <input
              type="number"
              min={0}
              max={100}
              dir="ltr"
              value={star2}
              onChange={(e) => setStar2(Math.max(0, Number.parseInt(e.target.value || "0", 10) || 0))}
              className="w-full rounded-xl border border-sky-500/45 bg-slate-950/80 px-3 py-2 font-mono text-xs font-bold text-sky-100 outline-none focus:border-sky-400"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-amber-300">
              {tp.star3Label}
            </label>
            <input
              type="number"
              min={0}
              max={100}
              dir="ltr"
              value={star3}
              onChange={(e) => setStar3(Math.max(0, Number.parseInt(e.target.value || "0", 10) || 0))}
              className="w-full rounded-xl border border-amber-400/45 bg-slate-950/80 px-3 py-2 font-mono text-xs font-bold text-amber-100 outline-none focus:border-amber-300"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-emerald-300">
              {tp.genExpUnitsLabel}
            </label>
            <input
              type="number"
              min={0}
              max={1000}
              dir="ltr"
              value={expUnits}
              onChange={(e) => setExpUnits(Math.max(0, Number.parseInt(e.target.value || "0", 10) || 0))}
              className="w-full rounded-xl border border-emerald-400/45 bg-slate-950/80 px-3 py-2 font-mono text-xs font-bold text-emerald-100 outline-none focus:border-emerald-300"
            />
            {expUnits > 0 && (
              <p dir="ltr" className="mt-1 font-mono text-[10px] font-bold text-emerald-300">
                {tp.genExpPreview(expUnits * 10)}
              </p>
            )}
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-purple-300">
              {tp.standardSubDaysLabel}
            </label>
            <input
              type="number"
              min={0}
              max={365}
              dir="ltr"
              value={standardSubDays}
              onChange={(e) =>
                setStandardSubDays(
                  Math.max(0, Number.parseInt(e.target.value || "0", 10) || 0)
                )
              }
              className="w-full rounded-xl border border-purple-400/45 bg-slate-950/80 px-3 py-2 font-mono text-xs font-bold text-purple-100 outline-none focus:border-purple-300"
            />
            <p className="mt-1 text-[10px] leading-tight text-purple-300/85">
              {tp.standardSubOnlyNote}
            </p>
          </div>
        </div>

        {/* Schedule & Max Uses */}
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-300">
              {tp.startsAtLabel}
            </label>
            <input
              type="datetime-local"
              dir="ltr"
              value={startsAt}
              onChange={(e) => setStartsAt(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3 py-2 font-mono text-xs text-slate-200 outline-none focus:border-sky-400"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-300">
              {tp.expiresAtLabel}
            </label>
            <input
              type="datetime-local"
              dir="ltr"
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3 py-2 font-mono text-xs text-slate-200 outline-none focus:border-sky-400"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-300">
              {tp.maxUsesLabel}
            </label>
            <input
              type="number"
              min={1}
              dir="ltr"
              value={maxUses}
              onChange={(e) => setMaxUses(e.target.value)}
              placeholder={tp.maxUsesPlaceholder}
              className="w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3 py-2 font-mono text-xs text-slate-100 placeholder:text-slate-600 outline-none focus:border-sky-400"
            />
          </div>
        </div>

        {error && (
          <p className="mt-3 rounded-xl border border-rose-400/50 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
            {error}
          </p>
        )}

        <div className="mt-4 flex justify-end">
          <button
            type="submit"
            disabled={creating}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-purple-400 to-sky-400 px-5 py-2 text-xs font-extrabold text-slate-950 transition hover:from-purple-300 hover:to-sky-300 disabled:opacity-50"
          >
            {creating ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Plus className="h-3.5 w-3.5" />
            )}
            {creating ? tp.creating : tp.createBtn}
          </button>
        </div>
      </form>

      {/* Codes Management List */}
      <section className="rpg-panel overflow-hidden rounded-2xl">
        <div className="flex items-center justify-between border-b border-slate-800/80 px-5 py-3.5">
          <h3 className="text-sm font-bold text-slate-100">
            {tp.listTitle(codes.length)}
          </h3>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadCodes()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1 text-[11px] font-semibold text-slate-300 hover:border-sky-400/50 hover:text-sky-200"
          >
            <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} />
            {t.common.refresh}
          </button>
        </div>

        {loading && codes.length === 0 ? (
          <div className="flex items-center justify-center gap-2 py-10 text-xs text-slate-400">
            <Loader2 className="h-4 w-4 animate-spin text-sky-400" />
            {t.common.loading}
          </div>
        ) : codes.length === 0 ? (
          <p className="py-10 text-center text-xs text-slate-500">
            {tp.emptyList}
          </p>
        ) : (
          <div className="divide-y divide-slate-800/70">
            {codes.map((row) => {
              const status = getPromoStatus(row, nowMs);
              const meta = statusMeta(status);
              const busy = busyId === row.id;
              return (
                <div
                  key={row.id}
                  className="flex flex-col gap-3 p-4 sm:px-5 lg:flex-row lg:items-center lg:justify-between"
                >
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        dir="ltr"
                        className="rounded-lg border border-purple-400/45 bg-purple-500/15 px-2.5 py-0.5 font-mono text-xs font-extrabold text-purple-100"
                      >
                        {row.code}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${meta.cls}`}
                      >
                        {meta.label}
                      </span>
                      <span
                        dir="ltr"
                        className="rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-[10px] text-slate-300"
                      >
                        {tp.usesLabel(row.used_count, row.max_uses)}
                      </span>
                    </div>

                    {(row.title_en || row.title_ar) && (
                      <p className="text-xs text-slate-300">
                        {[row.title_en, row.title_ar].filter(Boolean).join(" • ")}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
                      {row.star1_crates > 0 && (
                        <span className="inline-flex items-center gap-1 rounded bg-slate-800 px-2 py-0.5 text-slate-200">
                          <Gift className="h-2.5 w-2.5" />
                          {row.star1_crates}× 1★
                        </span>
                      )}
                      {row.star2_crates > 0 && (
                        <span className="inline-flex items-center gap-1 rounded bg-sky-500/15 px-2 py-0.5 text-sky-200">
                          {row.star2_crates}× 2★
                        </span>
                      )}
                      {row.star3_crates > 0 && (
                        <span className="inline-flex items-center gap-1 rounded bg-amber-500/20 px-2 py-0.5 text-amber-200">
                          {row.star3_crates}× 3★
                        </span>
                      )}
                      {row.general_exp_units > 0 && (
                        <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-2 py-0.5 text-emerald-200">
                          <Zap className="h-2.5 w-2.5" />
                          +{row.general_exp_units * 10} GEN EXP
                        </span>
                      )}
                      {(row.standard_sub_days ?? 0) > 0 && (
                        <span
                          dir="ltr"
                          className="inline-flex items-center gap-1 rounded bg-purple-500/20 px-2 py-0.5 text-purple-200"
                        >
                          <Zap className="h-2.5 w-2.5" />
                          {tp.standardSubChip(row.standard_sub_days!)}
                        </span>
                      )}
                      <span dir="ltr" className="text-slate-500">
                        {row.starts_at || row.expires_at
                          ? `${row.starts_at ? new Date(row.starts_at).toLocaleDateString() : "Now"} → ${row.expires_at ? new Date(row.expires_at).toLocaleDateString() : "∞"}`
                          : tp.windowAny}
                      </span>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleToggle(row)}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition disabled:opacity-50 ${
                        row.is_active
                          ? "border-amber-400/50 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25"
                          : "border-emerald-400/50 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
                      }`}
                    >
                      {row.is_active ? tp.disableBtn : tp.enableBtn}
                    </button>

                    {confirmDeleteId === row.id ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleDelete(row)}
                          className="rounded-lg bg-rose-500 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-rose-400"
                        >
                          {t.common.yes}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded-lg bg-slate-800 px-2 py-1.5 text-xs text-slate-300"
                        >
                          {t.common.no}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setConfirmDeleteId(row.id)}
                        aria-label={tp.deleteBtn}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/20"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        {tp.deleteBtn}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
