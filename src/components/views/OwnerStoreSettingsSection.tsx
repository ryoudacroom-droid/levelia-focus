"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Loader2, Save, Store } from "lucide-react";
import {
  fetchStoreSettings,
  rpcOwnerUpdateStoreSettings,
} from "@/lib/storage";
import { DEFAULT_STORE_PRICING, TOPUP_PACKAGES } from "@/lib/topup-catalog";
import { useGameStore } from "@/store/useGameStore";
import type { StorePricingConfig, TopUpPackageId } from "@/types/game";

export function OwnerStoreSettingsSection() {
  const { pushToast } = useGameStore();
  const [link, setLink] = useState("");
  const [isOpen, setIsOpen] = useState(true);
  const [pricing, setPricing] = useState<StorePricingConfig>(DEFAULT_STORE_PRICING);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetchStoreSettings();
    if (res.settings) {
      setLink(res.settings.instapay_link ?? "");
      setIsOpen(Boolean(res.settings.is_store_open));
      setPricing({
        ...DEFAULT_STORE_PRICING,
        ...(res.settings.pricing_config ?? {}),
      });
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    queueMicrotask(() => {
      void load();
    });
  }, [load]);

  const setPriceField = (
    pkgId: TopUpPackageId,
    field: "egp" | "usd" | "points",
    val: string
  ) => {
    const num = Math.max(0, Number.parseFloat(val || "0") || 0);
    setPricing((prev) => ({
      ...prev,
      [pkgId]: {
        ...prev[pkgId],
        [field]: field === "points" ? Math.round(num) : num,
      },
    }));
  };

  const toggleAdminOnly = (pkgId: TopUpPackageId) => {
    setPricing((prev) => {
      const cur = prev[pkgId] ?? DEFAULT_STORE_PRICING[pkgId];
      return {
        ...prev,
        [pkgId]: {
          ...cur,
          adminOnly: !Boolean(cur.adminOnly),
        },
      };
    });
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const res = await rpcOwnerUpdateStoreSettings(link.trim(), isOpen, pricing);
    setSaving(false);
    if (res.error || !res.settings) {
      pushToast({
        title: "Save Failed",
        description: res.error,
        tone: "warning",
      });
      return;
    }
    pushToast({
      title: "Store Settings Saved",
      description: `Store is ${res.settings.is_store_open ? "OPEN" : "CLOSED"}. Live pricing updated.`,
      tone: "info",
    });
  };

  if (loading) {
    return (
      <div className="rpg-panel flex items-center justify-center gap-2 rounded-2xl py-12 text-xs text-slate-400">
        <Loader2 className="h-4 w-4 animate-spin text-sky-400" />
        Loading store settings...
      </div>
    );
  }

  return (
    <form onSubmit={(e) => void handleSave(e)} className="rpg-panel space-y-5 rounded-2xl p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-100">
            <Store className="h-5 w-5 text-amber-300" />
            Live Store Settings
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Update InstaPay link, pause/open store, or adjust any package price live.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsOpen((v) => !v)}
          className={`rounded-xl border px-4 py-2 text-xs font-extrabold transition ${
            isOpen
              ? "border-emerald-400/55 bg-emerald-500/15 text-emerald-200"
              : "border-rose-400/55 bg-rose-500/15 text-rose-200"
          }`}
        >
          {isOpen ? "STORE: OPEN" : "STORE: PAUSED"}
        </button>
      </div>

      <div>
        <label className="mb-1.5 block text-xs font-semibold text-slate-300">
          InstaPay Payment Link
        </label>
        <input
          type="url"
          dir="ltr"
          value={link}
          onChange={(e) => setLink(e.target.value)}
          placeholder="https://ipn.eg/S/..."
          className="w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3.5 py-2.5 font-mono text-xs text-slate-100 outline-none focus:border-amber-400"
        />
      </div>

      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {TOPUP_PACKAGES.filter((p) => p.kind !== "avatar").map((pkg) => (
            <div
              key={pkg.id}
              className="rounded-xl border border-slate-700/80 bg-slate-950/60 p-3.5"
            >
              <p className="text-xs font-bold text-slate-100">
                {pkg.nameEn}{" "}
                {pkg.billing ? (
                  <span className="font-mono text-[10px] text-slate-400">
                    ({pkg.billing})
                  </span>
                ) : null}
              </p>
              <div className="mt-2.5 grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-mono text-[10px] text-slate-400">
                    EGP ج.م
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    dir="ltr"
                    value={pricing[pkg.id]?.egp ?? 0}
                    onChange={(e) => setPriceField(pkg.id, "egp", e.target.value)}
                    className="mt-0.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-xs text-slate-100 outline-none focus:border-emerald-400"
                  />
                </div>
                <div>
                  <label className="block font-mono text-[10px] text-slate-400">
                    USD $
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    dir="ltr"
                    value={pricing[pkg.id]?.usd ?? 0}
                    onChange={(e) => setPriceField(pkg.id, "usd", e.target.value)}
                    className="mt-0.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-xs text-slate-100 outline-none focus:border-sky-400"
                  />
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="border-t border-slate-800/80 pt-4">
          <h3 className="mb-2.5 text-xs font-extrabold uppercase tracking-wider text-cyan-300">
            Exclusive 3D Avatars (EGP / USD / Points)
          </h3>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {TOPUP_PACKAGES.filter((p) => p.kind === "avatar").map((pkg) => {
              const isAdminOnly = Boolean(
                pricing[pkg.id]?.adminOnly ?? DEFAULT_STORE_PRICING[pkg.id]?.adminOnly
              );
              return (
                <div
                  key={pkg.id}
                  className={`rounded-xl border p-3.5 ${
                    isAdminOnly
                      ? "border-rose-500/45 bg-rose-950/15"
                      : "border-cyan-500/30 bg-slate-950/70"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-bold text-slate-100">
                      {pkg.nameEn}{" "}
                      <span className="block font-mono text-[10px] text-slate-400">
                        {pkg.nameAr}
                      </span>
                    </p>
                    <button
                      type="button"
                      onClick={() => toggleAdminOnly(pkg.id)}
                      className={`shrink-0 rounded-lg border px-2 py-1 font-mono text-[9px] font-extrabold transition ${
                        isAdminOnly
                          ? "border-rose-400/55 bg-rose-500/20 text-rose-200 hover:bg-rose-500/30"
                          : "border-emerald-400/45 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
                      }`}
                    >
                      {isAdminOnly ? "ADMIN ONLY" : "PUBLIC SHOP"}
                    </button>
                  </div>
                  <div className="mt-2.5 grid grid-cols-3 gap-2">
                  <div>
                    <label className="block font-mono text-[10px] text-slate-400">
                      EGP ج.م
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      dir="ltr"
                      value={pricing[pkg.id]?.egp ?? 0}
                      onChange={(e) => setPriceField(pkg.id, "egp", e.target.value)}
                      className="mt-0.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 font-mono text-xs text-slate-100 outline-none focus:border-emerald-400"
                    />
                  </div>
                  <div>
                    <label className="block font-mono text-[10px] text-slate-400">
                      USD $
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      dir="ltr"
                      value={pricing[pkg.id]?.usd ?? 0}
                      onChange={(e) => setPriceField(pkg.id, "usd", e.target.value)}
                      className="mt-0.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 font-mono text-xs text-slate-100 outline-none focus:border-sky-400"
                    />
                  </div>
                  <div>
                    <label className="block font-mono text-[10px] text-amber-300">
                      Points نقاط
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={1}
                      dir="ltr"
                      value={pricing[pkg.id]?.points ?? 0}
                      onChange={(e) => setPriceField(pkg.id, "points", e.target.value)}
                      className="mt-0.5 w-full rounded-lg border border-amber-500/40 bg-slate-900 px-2 py-1.5 font-mono text-xs text-amber-100 outline-none focus:border-amber-400"
                    />
                  </div>
                </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-orange-400 px-5 py-2.5 text-xs font-extrabold text-slate-950 hover:from-amber-300 hover:to-orange-300 disabled:opacity-50"
        >
          {saving ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Save className="h-3.5 w-3.5" />
          )}
          Save Settings
        </button>
      </div>
    </form>
  );
}
