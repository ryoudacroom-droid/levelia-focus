"use client";

import { avatarPoster } from "@/lib/avatars";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, Save, Search } from "lucide-react";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { AVATAR_CATALOG } from "@/lib/avatars";
import {
  fetchStoreSettings,
  rpcOwnerUpdateStoreSettings,
} from "@/lib/storage";
import { DEFAULT_STORE_PRICING, TOPUP_PACKAGES } from "@/lib/topup-catalog";
import { useGameStore } from "@/store/useGameStore";
import { useLanguage } from "@/store/useLanguageStore";
import type { StorePricingConfig, TopUpPackageId } from "@/types/game";

type PricingTab = "passes" | "points" | "crates" | "avatars";

interface OwnerStoreSettingsSectionProps {
  onDirtyChange?: (dirty: boolean) => void;
  onStoreStatusSaved?: (isOpen: boolean) => void;
}

export function OwnerStoreSettingsSection({
  onDirtyChange,
  onStoreStatusSaved,
}: OwnerStoreSettingsSectionProps) {
  const { pushToast } = useGameStore();
  const { isAr } = useLanguage();
  const isOnline = useOnlineStatus();

  const [tab, setTab] = useState<PricingTab>("passes");
  const [avatarSearch, setAvatarSearch] = useState("");

  const [savedLink, setSavedLink] = useState("");
  const [savedOpen, setSavedOpen] = useState(true);
  const [savedPricing, setSavedPricing] = useState<StorePricingConfig>(
    DEFAULT_STORE_PRICING
  );

  const [link, setLink] = useState("");
  const [isOpen, setIsOpen] = useState(true);
  const [pricing, setPricing] = useState<StorePricingConfig>(
    DEFAULT_STORE_PRICING
  );

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!isOnline) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const res = await fetchStoreSettings();
    if (res.settings) {
      const merged: StorePricingConfig = {
        ...DEFAULT_STORE_PRICING,
        ...(res.settings.pricing_config ?? {}),
      };
      setSavedLink(res.settings.instapay_link ?? "");
      setSavedOpen(Boolean(res.settings.is_store_open));
      setSavedPricing(merged);
      setLink(res.settings.instapay_link ?? "");
      setIsOpen(Boolean(res.settings.is_store_open));
      setPricing(merged);
    }
    setLoading(false);
  }, [isOnline]);

  useEffect(() => {
    queueMicrotask(() => {
      void load();
    });
  }, [load]);

  const isDirty = useMemo(() => {
    if (link !== savedLink || isOpen !== savedOpen) return true;
    return JSON.stringify(pricing) !== JSON.stringify(savedPricing);
  }, [link, savedLink, isOpen, savedOpen, pricing, savedPricing]);

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  const setPriceField = (
    pkgId: TopUpPackageId,
    field: "egp" | "usd" | "points",
    val: string
  ) => {
    const parsed = Number.parseFloat(val);
    const num = Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
    setPricing((prev) => ({
      ...prev,
      [pkgId]: {
        ...(prev[pkgId] ?? DEFAULT_STORE_PRICING[pkgId]),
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

  const handleCancel = () => {
    setLink(savedLink);
    setIsOpen(savedOpen);
    setPricing(savedPricing);
  };

  const handleSave = async () => {
    // Basic validation on Focus Points packs
    const pointsPacks = TOPUP_PACKAGES.filter((p) => p.kind === "points");
    for (const pk of pointsPacks) {
      const row = pricing[pk.id];
      if (!row || (row.points ?? 0) <= 0 || row.egp <= 0 || row.usd <= 0) {
        pushToast({
          title: isAr
            ? "تحقق من باقات نقاط التركيز"
            : "Check Focus Points Packs",
          description: isAr
            ? "يجب أن تكون النقاط والأسعار أكبر من 0."
            : "Points amount, EGP, and USD must all be greater than 0.",
          tone: "warning",
        });
        setTab("points");
        return;
      }
    }

    setSaving(true);
    const res = await rpcOwnerUpdateStoreSettings(link.trim(), isOpen, pricing);
    setSaving(false);

    if (res.error || !res.settings) {
      pushToast({
        title: isAr ? "فشل الحفظ" : "Save Failed",
        description: res.error,
        tone: "warning",
      });
      return;
    }

    const merged: StorePricingConfig = {
      ...DEFAULT_STORE_PRICING,
      ...(res.settings.pricing_config ?? pricing),
    };
    setSavedLink(res.settings.instapay_link ?? link.trim());
    setSavedOpen(Boolean(res.settings.is_store_open));
    setSavedPricing(merged);
    setLink(res.settings.instapay_link ?? link.trim());
    setIsOpen(Boolean(res.settings.is_store_open));
    setPricing(merged);
    onStoreStatusSaved?.(Boolean(res.settings.is_store_open));
    pushToast({
      title: isAr ? "تم حفظ إعدادات المتجر" : "Store Settings Saved",
      tone: "level",
    });
  };

  const filteredAvatarPkgs = useMemo(() => {
    const q = avatarSearch.trim().toLowerCase();
    return TOPUP_PACKAGES.filter((p) => {
      if (p.kind !== "avatar") return false;
      if (!q) return true;
      return (
        p.nameEn.toLowerCase().includes(q) ||
        p.nameAr.includes(q) ||
        (p.avatarId ?? "").toLowerCase().includes(q)
      );
    });
  }, [avatarSearch]);

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 rounded-2xl border border-border-subtle bg-surface py-12 text-xs text-text-secondary">
        <Loader2 className="h-4 w-4 animate-spin text-accent-primary" />
        {isAr ? "جاري تحميل الإعدادات..." : "Loading store settings..."}
      </div>
    );
  }

  const tabs: Array<{ id: PricingTab; label: string }> = [
    { id: "passes", label: isAr ? "الباقات" : "Passes" },
    { id: "points", label: isAr ? "نقاط التركيز (3)" : "Focus Points (3)" },
    { id: "crates", label: isAr ? "الصناديق" : "Crates" },
    { id: "avatars", label: isAr ? "الشخصيات" : "Avatars" },
  ];

  const passTiers = [
    {
      key: "standard" as const,
      label: isAr ? "العادية (Standard)" : "Standard",
      monthlyId: "sub_standard_monthly" as TopUpPackageId,
      yearlyId: "sub_standard_yearly" as TopUpPackageId,
    },
    {
      key: "premium" as const,
      label: isAr ? "المميزة (Premium)" : "Premium",
      monthlyId: "sub_premium_monthly" as TopUpPackageId,
      yearlyId: "sub_premium_yearly" as TopUpPackageId,
    },
    {
      key: "legendary" as const,
      label: isAr ? "الأسطورية (Legendary)" : "Legendary",
      monthlyId: "sub_legendary_monthly" as TopUpPackageId,
      yearlyId: "sub_legendary_yearly" as TopUpPackageId,
    },
  ];

  return (
    <div className={`space-y-4 ${isDirty ? "pb-20" : ""}`}>
      {/* Top Compact Payment Settings Card */}
      <section className="rounded-2xl border border-border-subtle bg-surface p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xs font-extrabold uppercase tracking-wider text-accent-primary">
            {isAr ? "إعدادات الدفع" : "Payment Settings"}
          </h2>
          <button
            type="button"
            onClick={() => setIsOpen((v) => !v)}
            className={`h-7 rounded-full border px-3 font-mono text-xs font-extrabold transition-colors ${
              isOpen
                ? "border-accent-positive/45 bg-accent-positive/10 text-accent-positive"
                : "border-danger/45 bg-danger/10 text-danger"
            }`}
          >
            {isOpen
              ? isAr
                ? "المتجر: مفتوح"
                : "STORE: OPEN"
              : isAr
              ? "المتجر: متوقف"
              : "STORE: PAUSED"}
          </button>
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-text-secondary">
            {isAr ? "رابط InstaPay" : "InstaPay Payment Link"}
          </label>
          <input
            type="url"
            dir="ltr"
            value={link}
            onChange={(e) => setLink(e.target.value)}
            placeholder="https://ipn.eg/S/..."
            className="h-10 w-full rounded-xl border border-border-subtle bg-background px-3.5 font-mono text-xs text-foreground placeholder:text-text-muted outline-none focus:border-accent-primary"
          />
        </div>
      </section>

      {/* 4 Pricing Category Filters (Drafts preserved across switches) */}
      <div
        role="tablist"
        className="grid grid-cols-2 gap-1 rounded-xl border border-border-subtle bg-surface p-1 sm:grid-cols-4"
      >
        {tabs.map((tItem) => {
          const active = tab === tItem.id;
          return (
            <button
              key={tItem.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(tItem.id)}
              className={`h-9 rounded-lg px-2 text-xs font-bold transition-colors ${
                active
                  ? "bg-accent-primary text-background"
                  : "text-text-secondary hover:text-foreground"
              }`}
            >
              {tItem.label}
            </button>
          );
        })}
      </div>

      {/* Category 1: Passes (3 Tier Cards, Monthly & Yearly EGP/USD) */}
      {tab === "passes" && (
        <div className="grid gap-3 md:grid-cols-3">
          {passTiers.map((tier) => (
            <div
              key={tier.key}
              className="rounded-2xl border border-border-subtle bg-surface p-4 space-y-3"
            >
              <h3 className="text-sm font-extrabold text-foreground">
                {tier.label}
              </h3>
              <div className="grid grid-cols-[auto_1fr_1fr] items-center gap-2 text-xs font-bold text-text-muted">
                <span />
                <span className="text-center font-mono">EGP</span>
                <span className="text-center font-mono">USD</span>

                <span className="text-xs font-semibold text-text-secondary">
                  {isAr ? "شهري" : "Monthly"}
                </span>
                <input
                  type="number"
                  min={0}
                  step="any"
                  dir="ltr"
                  value={pricing[tier.monthlyId]?.egp ?? 0}
                  onChange={(e) =>
                    setPriceField(tier.monthlyId, "egp", e.target.value)
                  }
                  className="h-9 w-full rounded-lg border border-border-subtle bg-background px-2 font-mono text-xs text-foreground outline-none focus:border-accent-primary"
                />
                <input
                  type="number"
                  min={0}
                  step="any"
                  dir="ltr"
                  value={pricing[tier.monthlyId]?.usd ?? 0}
                  onChange={(e) =>
                    setPriceField(tier.monthlyId, "usd", e.target.value)
                  }
                  className="h-9 w-full rounded-lg border border-border-subtle bg-background px-2 font-mono text-xs text-foreground outline-none focus:border-accent-primary"
                />

                <span className="text-xs font-semibold text-text-secondary">
                  {isAr ? "سنوي" : "Yearly"}
                </span>
                <input
                  type="number"
                  min={0}
                  step="any"
                  dir="ltr"
                  value={pricing[tier.yearlyId]?.egp ?? 0}
                  onChange={(e) =>
                    setPriceField(tier.yearlyId, "egp", e.target.value)
                  }
                  className="h-9 w-full rounded-lg border border-border-subtle bg-background px-2 font-mono text-xs text-foreground outline-none focus:border-accent-primary"
                />
                <input
                  type="number"
                  min={0}
                  step="any"
                  dir="ltr"
                  value={pricing[tier.yearlyId]?.usd ?? 0}
                  onChange={(e) =>
                    setPriceField(tier.yearlyId, "usd", e.target.value)
                  }
                  className="h-9 w-full rounded-lg border border-border-subtle bg-background px-2 font-mono text-xs text-foreground outline-none focus:border-accent-primary"
                />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Category 2: Exactly 3 Focus Points Pack Editors */}
      {tab === "points" && (
        <div className="grid gap-3 md:grid-cols-3">
          {TOPUP_PACKAGES.filter((p) => p.kind === "points").map((pkg, idx) => (
            <div
              key={pkg.id}
              className="rounded-2xl border border-border-subtle bg-surface p-4 space-y-2.5"
            >
              <p className="text-sm font-extrabold text-foreground">
                {isAr ? `الباقة ${idx + 1} · ${pkg.nameAr}` : `Pack ${idx + 1} · ${pkg.nameEn}`}
              </p>
              <label className="block">
                <span className="text-xs font-bold text-accent-primary">
                  {isAr ? "نقاط التركيز" : "Focus Points"}
                </span>
                <input
                  type="number"
                  min={1}
                  step={1}
                  dir="ltr"
                  value={pricing[pkg.id]?.points ?? pkg.pointsAmount ?? 0}
                  onChange={(e) => setPriceField(pkg.id, "points", e.target.value)}
                  className="mt-1 h-9 w-full rounded-lg border border-border-subtle bg-background px-3 font-mono text-xs font-bold text-accent-primary outline-none focus:border-accent-primary"
                />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="font-mono text-xs font-bold text-text-secondary">
                    EGP
                  </span>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    dir="ltr"
                    value={pricing[pkg.id]?.egp ?? 0}
                    onChange={(e) => setPriceField(pkg.id, "egp", e.target.value)}
                    className="mt-1 h-9 w-full rounded-lg border border-border-subtle bg-background px-2.5 font-mono text-xs text-foreground outline-none focus:border-accent-primary"
                  />
                </label>
                <label className="block">
                  <span className="font-mono text-xs font-bold text-text-secondary">
                    USD
                  </span>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    dir="ltr"
                    value={pricing[pkg.id]?.usd ?? 0}
                    onChange={(e) => setPriceField(pkg.id, "usd", e.target.value)}
                    className="mt-1 h-9 w-full rounded-lg border border-border-subtle bg-background px-2.5 font-mono text-xs text-foreground outline-none focus:border-accent-primary"
                  />
                </label>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Category 3: 3 Compact Jackpot Crate Rows */}
      {tab === "crates" && (
        <div className="divide-y divide-border-subtle overflow-hidden rounded-2xl border border-border-subtle bg-surface">
          {TOPUP_PACKAGES.filter((p) => p.kind === "crates").map((pkg) => (
            <div
              key={pkg.id}
              className="flex flex-col gap-2.5 p-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <span className="text-sm font-extrabold text-foreground">
                {isAr ? pkg.nameAr : pkg.nameEn}
              </span>
              <div className="grid grid-cols-2 gap-2 sm:w-56">
                <label className="flex items-center gap-1.5 rounded-lg border border-border-subtle bg-background px-2.5">
                  <span className="font-mono text-xs font-bold text-text-muted">
                    EGP
                  </span>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    dir="ltr"
                    value={pricing[pkg.id]?.egp ?? 0}
                    onChange={(e) => setPriceField(pkg.id, "egp", e.target.value)}
                    className="h-9 w-full bg-transparent font-mono text-xs text-foreground outline-none"
                  />
                </label>
                <label className="flex items-center gap-1.5 rounded-lg border border-border-subtle bg-background px-2.5">
                  <span className="font-mono text-xs font-bold text-text-muted">
                    USD
                  </span>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    dir="ltr"
                    value={pricing[pkg.id]?.usd ?? 0}
                    onChange={(e) => setPriceField(pkg.id, "usd", e.target.value)}
                    className="h-9 w-full bg-transparent font-mono text-xs text-foreground outline-none"
                  />
                </label>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Category 4: Avatars — Slim Focus Points ONLY Rows (NO EGP/USD inputs; legacy fields preserved on save!) */}
      {tab === "avatars" && (
        <div className="overflow-hidden rounded-2xl border border-border-subtle bg-surface">
          <div className="border-b border-border-subtle p-3">
            <div className="relative w-full sm:max-w-xs">
              <Search className="pointer-events-none absolute start-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-muted" />
              <input
                type="text"
                value={avatarSearch}
                onChange={(e) => setAvatarSearch(e.target.value)}
                placeholder={isAr ? "ابحث عن شخصية..." : "Search avatars..."}
                className="h-9 w-full rounded-xl border border-border-subtle bg-background ps-8 pe-3 text-xs text-foreground placeholder:text-text-muted outline-none focus:border-accent-primary"
              />
            </div>
          </div>

          <div className="divide-y divide-border-subtle">
            {filteredAvatarPkgs.map((pkg) => {
              const avMeta = AVATAR_CATALOG.find((a) => a.id === pkg.avatarId);
              const isAdminOnly = Boolean(
                pricing[pkg.id]?.adminOnly ??
                  DEFAULT_STORE_PRICING[pkg.id]?.adminOnly
              );
              const displayName = avMeta
                ? isAr
                  ? avMeta.nameAr
                  : avMeta.nameEn
                : isAr
                ? pkg.nameAr
                : pkg.nameEn;

              return (
                <div
                  key={pkg.id}
                  className="flex items-center justify-between gap-2.5 px-3.5 py-2.5"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    {pkg.avatarId && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={avatarPoster(pkg.avatarId)}
                        alt={displayName}
                        loading="lazy"
                        className="h-10 w-10 shrink-0 rounded-lg border border-border-subtle bg-background object-contain p-0.5"
                      />
                    )}
                    <span className="truncate text-xs font-extrabold text-foreground">
                      {displayName}
                    </span>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <label className="flex items-center gap-1 rounded-lg border border-border-subtle bg-background px-2">
                      <input
                        type="number"
                        min={0}
                        step={1}
                        dir="ltr"
                        aria-label={`${displayName} Focus Points`}
                        value={pricing[pkg.id]?.points ?? 0}
                        onChange={(e) =>
                          setPriceField(pkg.id, "points", e.target.value)
                        }
                        className="h-8 w-16 bg-transparent text-end font-mono text-xs font-bold text-accent-primary outline-none"
                      />
                      <span className="text-xs font-semibold text-text-muted">
                        {isAr ? "ن" : "pts"}
                      </span>
                    </label>

                    <button
                      type="button"
                      onClick={() => toggleAdminOnly(pkg.id)}
                      className={`h-8 rounded-lg border px-2.5 text-xs font-bold transition-colors ${
                        isAdminOnly
                          ? "border-danger/45 bg-danger/10 text-danger"
                          : "border-accent-positive/35 bg-accent-positive/10 text-accent-positive"
                      }`}
                    >
                      {isAdminOnly
                        ? isAr
                          ? "إدارة"
                          : "Admin"
                        : isAr
                        ? "عام"
                        : "Public"}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Sticky Save Changes Bar (ONLY shown when unsaved changes exist) */}
      {isDirty && (
        <div className="fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-30 mx-auto max-w-3xl px-4 lg:bottom-5">
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-accent-primary bg-surface px-4 py-3 shadow-2xl">
            <span className="text-xs font-bold text-foreground">
              {isAr ? "تغييرات غير محفوظة" : "Unsaved changes"}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={handleCancel}
                className="h-9 rounded-xl border border-border-subtle bg-background px-3.5 text-xs font-bold text-text-secondary hover:text-foreground"
              >
                {isAr ? "إلغاء" : "Cancel"}
              </button>
              <button
                type="button"
                disabled={saving || !isOnline}
                onClick={() => void handleSave()}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-accent-primary px-4 text-xs font-extrabold text-background hover:opacity-90 disabled:opacity-50"
              >
                {saving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                <span>{isAr ? "حفظ التغييرات" : "Save Changes"}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
