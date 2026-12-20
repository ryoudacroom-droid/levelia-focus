"use client";

import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { createPortal } from "react-dom";
import {
  Check,
  Clock,
  Coins,
  Crown,
  ExternalLink,
  ImagePlus,
  Loader2,
  Mail,
  ShieldCheck,
  Sparkles,
  Store,
  Upload,
  X,
  Zap,
} from "lucide-react";
import { Avatar3DViewer } from "@/components/avatar/Avatar3DViewer";
import { AVATAR_CATALOG, getAvatarById } from "@/lib/avatars";
import { prefetchGlbUrls } from "@/lib/glb-cache";
import { getActiveSubscriptionTier, getSubscriptionDaysRemaining } from "@/lib/rpg-engine";
import {
  fetchStoreSettings,
  rpcGetMyTopUpOrders,
  rpcSubmitTopUpOrder,
  uploadTopUpReceipt,
} from "@/lib/storage";
import { getCurrentSeasonId } from "@/lib/supabase";
import {
  DEFAULT_STORE_PRICING,
  getPackageBadge,
  getPackagePrice,
  getTopUpPackage,
  TOPUP_PACKAGES,
  type TopUpPackageMeta,
} from "@/lib/topup-catalog";
import { useAuth } from "@/store/useAuthStore";
import { useGameStore } from "@/store/useGameStore";
import { useInbox } from "@/store/useInboxStore";
import { useLanguage } from "@/store/useLanguageStore";
import type {
  StoreCurrency,
  StoreSettings,
  TopUpOrderRecord,
} from "@/types/game";

export interface StoreDeepLinkTarget {
  section: "treasury";
  nonce: number;
}

export function TopUpView({
  initialTarget,
}: {
  initialTarget?: StoreDeepLinkTarget | null;
} = {}) {
  const { user, mode, openAuthModal } = useAuth();
  const { state, pushToast } = useGameStore();
  const { openInbox } = useInbox();
  const { isAr, dir, t } = useLanguage();
  const tp = t.topUp;

  const [currency, setCurrency] = useState<StoreCurrency>("EGP");
  const [billing, setBilling] = useState<"monthly" | "yearly">("monthly");
  const [settings, setSettings] = useState<StoreSettings>({
    id: 1,
    instapay_link: "",
    is_store_open: true,
    pricing_config: DEFAULT_STORE_PRICING,
  });
  const [myOrders, setMyOrders] = useState<TopUpOrderRecord[]>([]);
  const [loading, setLoading] = useState(true);

  // Checkout Modal State
  const [selectedPkg, setSelectedPkg] = useState<TopUpPackageMeta | null>(null);
  const [instapayRef, setInstapayRef] = useState("");
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [receiptPreview, setReceiptPreview] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(0);
  const [previewAvatarId, setPreviewAvatarId] = useState<string | null>(null);

  const loadStore = useCallback(async () => {
    setLoading(true);
    const sRes = await fetchStoreSettings();
    if (sRes.settings) setSettings(sRes.settings);
    if (mode === "authenticated" && user) {
      const oRes = await rpcGetMyTopUpOrders();
      if (!oRes.error) setMyOrders(oRes.orders);
    } else {
      setMyOrders([]);
    }
    setNowMs(Date.now());
    setLoading(false);
  }, [mode, user]);

  useEffect(() => {
    queueMicrotask(() => {
      void loadStore();
    });
  }, [loadStore]);

  useEffect(() => {
    const activeId = previewAvatarId ?? TOPUP_PACKAGES.find((p) => p.kind === "avatar")?.avatarId ?? null;
    const urls = AVATAR_CATALOG.filter(
      (a) => a.tier === "shop" && a.id !== activeId && a.glbUrl
    )
      .slice(0, 4)
      .map((a) => a.glbUrl);
    prefetchGlbUrls(urls, 2);
  }, [previewAvatarId]);

  useEffect(() => {
    if (!selectedPkg) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSelectedPkg(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [selectedPkg]);

  const activeTier = nowMs > 0 ? getActiveSubscriptionTier(state, nowMs) : "none";
  const daysLeft = nowMs > 0 ? getSubscriptionDaysRemaining(state, nowMs) : 0;

  const subPackages = TOPUP_PACKAGES.filter(
    (p) => p.kind === "subscription" && p.billing === billing
  );
  const cratePackages = TOPUP_PACKAGES.filter((p) => p.kind === "crates");
  const avatarPackages = TOPUP_PACKAGES.filter(
    (p) =>
      p.kind === "avatar" &&
      !Boolean(getPackagePrice(settings.pricing_config, p.id).adminOnly)
  );
  const ownedAvatarIds = state.avatar?.ownedIds ?? [];

  const formatPrice = (pkgId: TopUpPackageMeta["id"]) => {
    const p = getPackagePrice(settings.pricing_config, pkgId);
    return currency === "EGP" ? `${p.egp} ج.م` : `$${p.usd}`;
  };

  const openCheckout = (pkg: TopUpPackageMeta) => {
    if (mode !== "authenticated" || !user) {
      pushToast({ title: tp.signInToBuy, tone: "info" });
      openAuthModal("signin");
      return;
    }
    if (!settings.is_store_open) return;
    setSelectedPkg(pkg);
    setInstapayRef("");
    setReceiptFile(null);
    setReceiptPreview(null);
    setCheckoutError(null);
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setCheckoutError(
        isAr ? "حجم الصورة يجب ألا يتجاوز 5MB." : "Screenshot must be 5 MB or smaller."
      );
      return;
    }
    setReceiptFile(file);
    setCheckoutError(null);
    const url = URL.createObjectURL(file);
    setReceiptPreview(url);
  };

  const handleSubmitOrder = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedPkg || !user) return;
    if (instapayRef.trim().length < 2) {
      setCheckoutError(
        isAr
          ? "أدخل حساب InstaPay أو رقم العملية."
          : "Please enter your InstaPay username or reference."
      );
      return;
    }
    if (!receiptFile) {
      setCheckoutError(
        isAr ? "يرجى رفع صورة الإيصال." : "Please upload your transfer receipt screenshot."
      );
      return;
    }

    setSubmitting(true);
    setCheckoutError(null);
    const uploadRes = await uploadTopUpReceipt(user.id, receiptFile);
    if (uploadRes.error || !uploadRes.path) {
      setSubmitting(false);
      setCheckoutError(uploadRes.error ?? "Receipt upload failed.");
      return;
    }

    const trackExpNow =
      typeof state.seasonTrackExp === "number"
        ? state.seasonTrackExp
        : state.season.totalExp;
    const orderRes = await rpcSubmitTopUpOrder({
      packageId: selectedPkg.id,
      currency,
      instapayRef: instapayRef.trim(),
      receiptPath: uploadRes.path,
      generalExpNow: state.general.allTimeExp,
      seasonTrackExpNow: trackExpNow,
      seasonId: getCurrentSeasonId(),
    });
    setSubmitting(false);

    if (orderRes.error || !orderRes.order) {
      setCheckoutError(orderRes.error ?? "Failed to submit order.");
      return;
    }

    setMyOrders((prev) => [orderRes.order!, ...prev]);
    setSelectedPkg(null);
    pushToast({
      title: tp.orderSubmittedTitle,
      description: tp.orderSubmittedDesc,
      tone: "crate",
    });
  };

  useEffect(() => {
    if (!initialTarget) return;
    const raf = window.requestAnimationFrame(() => {
      document
        .getElementById("store-treasury")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [initialTarget]);

  return (
    <div className="space-y-5 animate-float-in">
      {/* Header + Controls */}
      <section
        id="store-treasury"
        className="rpg-panel scroll-mt-20 relative overflow-hidden rounded-2xl border border-amber-400/35 p-5 sm:p-6"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/45 bg-amber-500/15 px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-amber-200">
                <Store className="h-3.5 w-3.5" />
                {tp.badge}
              </span>
              {activeTier !== "none" && (
                <span className="inline-flex items-center gap-1 rounded-full border border-purple-400/60 bg-purple-500/20 px-2.5 py-1 font-mono text-[10px] font-bold text-purple-100">
                  <Zap className="h-3 w-3 text-amber-300" />
                  {tp.activeSubLabel(activeTier, daysLeft)}
                </span>
              )}
            </div>
            <h1 className="mt-2.5 text-2xl font-extrabold tracking-tight text-slate-100 sm:text-3xl">
              {tp.title}
            </h1>
            <p className="mt-1 max-w-2xl text-xs text-slate-400 sm:text-sm">
              {tp.subtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Currency Switcher */}
            <div className="inline-flex rounded-xl border border-slate-700/80 bg-slate-950/80 p-1">
              {(["EGP", "USD"] as StoreCurrency[]).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCurrency(c)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                    currency === c
                      ? "bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-400/50"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {c === "EGP" ? tp.currencyEgp : tp.currencyUsd}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Trust & Pending-Window Compensation Banner */}
        <div className="mt-4 flex items-start gap-3 rounded-xl border border-sky-400/40 bg-sky-950/25 p-4 text-xs text-sky-100">
          <Clock className="mt-0.5 h-5 w-5 shrink-0 text-sky-300" />
          <div>
            <p className="font-extrabold text-sky-200">{tp.trustBannerTitle}</p>
            <p className="mt-1 leading-relaxed text-slate-200/90">
              {tp.trustBannerBody}
            </p>
          </div>
        </div>

        {!loading && !settings.is_store_open && (
          <div className="mt-4 rounded-xl border border-rose-400/50 bg-rose-500/10 p-4 text-xs text-rose-100">
            <p className="font-bold">{tp.storeClosedTitle}</p>
            <p className="mt-0.5 text-rose-200/85">{tp.storeClosedBody}</p>
          </div>
        )}
      </section>

      {/* Section 1: 2x EXP Subscriptions */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-extrabold text-slate-100">
              <Zap className="h-5 w-5 text-amber-300" />
              {tp.subsSectionTitle}
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">{tp.subsSectionSub}</p>
          </div>

          <div className="inline-flex rounded-xl border border-slate-700/80 bg-slate-950/80 p-1">
            <button
              type="button"
              onClick={() => setBilling("monthly")}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
                billing === "monthly"
                  ? "bg-purple-500/20 text-purple-200 ring-1 ring-purple-400/50"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              {tp.monthly}
            </button>
            <button
              type="button"
              onClick={() => setBilling("yearly")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
                billing === "yearly"
                  ? "bg-amber-500/20 text-amber-200 ring-1 ring-amber-400/50"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              {tp.yearly}
              <span className="rounded bg-amber-400/25 px-1.5 py-px font-mono text-[9px] text-amber-200">
                {tp.yearlySavings}
              </span>
            </button>
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          {subPackages.map((pkg) => {
            const tierKey = pkg.tier ?? "standard";
            const benefits = tp.subBenefits[tierKey];
            const badgeText = getPackageBadge(
              pkg,
              settings.pricing_config,
              currency,
              isAr
            );
            const TierIcon =
              tierKey === "legendary"
                ? Crown
                : tierKey === "premium"
                ? Sparkles
                : Zap;
            return (
              <div
                key={pkg.id}
                className={`rpg-panel flex flex-col justify-between rounded-2xl border p-5 transition hover:-translate-y-0.5 ${pkg.accentClass}`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <TierIcon
                        className={`h-5 w-5 ${
                          tierKey === "legendary"
                            ? "text-amber-300"
                            : tierKey === "premium"
                            ? "text-purple-300"
                            : "text-sky-300"
                        }`}
                      />
                      <h3 className="text-base font-extrabold text-slate-100">
                        {isAr ? pkg.nameAr : pkg.nameEn}
                      </h3>
                    </div>
                    {badgeText && (
                      <span className="shrink-0 rounded-full border border-white/20 bg-slate-950/70 px-2 py-0.5 font-mono text-[9px] font-bold text-amber-200">
                        {badgeText}
                      </span>
                    )}
                  </div>

                  <div className="mt-4 flex items-baseline gap-1.5" dir="ltr">
                    <span className="font-mono text-3xl font-extrabold text-slate-100">
                      {formatPrice(pkg.id)}
                    </span>
                    <span className="text-xs text-slate-400">
                      {billing === "monthly" ? tp.perMonth : tp.perYear}
                    </span>
                  </div>

                  <ul className="mt-4 space-y-2 text-xs text-slate-200">
                    {benefits.map((b, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                        <span>{b}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  disabled={!settings.is_store_open}
                  onClick={() => openCheckout(pkg)}
                  className={`mt-5 w-full rounded-xl py-2.5 text-xs font-extrabold transition disabled:cursor-not-allowed disabled:opacity-45 ${
                    tierKey === "legendary"
                      ? "bg-gradient-to-r from-amber-300 to-orange-400 text-slate-950 hover:from-amber-200 hover:to-orange-300"
                      : tierKey === "premium"
                      ? "bg-gradient-to-r from-purple-400 to-fuchsia-400 text-slate-950 hover:from-purple-300 hover:to-fuchsia-300"
                      : "bg-gradient-to-r from-sky-400 to-cyan-300 text-slate-950 hover:from-sky-300 hover:to-cyan-200"
                  }`}
                >
                  {tp.buyBtn}
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Section 2: Instant 3★ Jackpot Crates */}
      <section className="space-y-4">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-extrabold text-slate-100">
            <Crown className="h-5 w-5 text-amber-300" />
            {tp.cratesSectionTitle}
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">{tp.cratesSectionSub}</p>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          {cratePackages.map((pkg) => (
            <div
              key={pkg.id}
              className={`rpg-panel flex flex-col justify-between rounded-2xl border p-5 transition hover:-translate-y-0.5 ${pkg.accentClass}`}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-base font-extrabold text-amber-100">
                    {isAr ? pkg.nameAr : pkg.nameEn}
                  </h3>
                  {(pkg.badgeEn || pkg.badgeAr) && (
                    <span className="rounded-full border border-amber-300/50 bg-amber-500/20 px-2 py-0.5 font-mono text-[9px] font-bold text-amber-200">
                      {isAr ? pkg.badgeAr : pkg.badgeEn}
                    </span>
                  )}
                </div>
                <div className="mt-3 flex items-baseline gap-1.5" dir="ltr">
                  <span className="font-mono text-3xl font-extrabold text-slate-100">
                    {formatPrice(pkg.id)}
                  </span>
                  <span className="text-xs text-slate-400">{tp.oneTime}</span>
                </div>
              </div>

              <button
                type="button"
                disabled={!settings.is_store_open}
                onClick={() => openCheckout(pkg)}
                className="mt-5 w-full rounded-xl bg-gradient-to-r from-amber-300 to-orange-400 py-2.5 text-xs font-extrabold text-slate-950 transition hover:from-amber-200 hover:to-orange-300 disabled:cursor-not-allowed disabled:opacity-45"
              >
                {tp.buyBtn}
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Section 3: Exclusive 3D Avatars (Single shared 3D stage to prevent WebGL context limits) */}
      {(() => {
        const activePreviewId =
          previewAvatarId && avatarPackages.some((p) => p.avatarId === previewAvatarId)
            ? previewAvatarId
            : avatarPackages[0]?.avatarId ?? null;
        const activePreviewMeta = activePreviewId ? getAvatarById(activePreviewId) : null;
        const activePreviewPkg = avatarPackages.find((p) => p.avatarId === activePreviewId) ?? null;
        return (
          <section className="space-y-4">
            <div>
              <h2 className="flex items-center gap-2 text-lg font-extrabold text-slate-100">
                <Sparkles className="h-5 w-5 text-cyan-300" />
                {isAr ? "شخصيات 3D حصرية" : "Exclusive 3D Avatars"}
              </h2>
              <p className="mt-0.5 text-xs text-slate-400">
                {isAr
                  ? "اختر أي شخصية للمعاينة الحية ثلاثية الأبعاد، أو اشترها مباشرة / افتحها بالنقاط."
                  : "Click any avatar below for live 3D preview, then purchase directly or unlock with Focus Points."}
              </p>
            </div>

            {activePreviewMeta && (
              <div className="rpg-panel flex flex-col items-center gap-4 rounded-2xl border border-cyan-500/35 bg-gradient-to-b from-slate-900/80 via-slate-950/90 to-[#060913] p-4 sm:flex-row sm:items-stretch">
                <div className="relative h-64 w-full shrink-0 overflow-hidden rounded-xl border border-slate-800 bg-slate-950/70 sm:h-72 sm:w-72">
                  <Avatar3DViewer
                    avatarId={activePreviewMeta.id}
                    boost={state.general.boost}
                    lowPowerMode={Boolean(state.avatar?.lowPowerMode)}
                  />
                </div>
                <div className="flex flex-1 flex-col justify-between text-center sm:text-start">
                  <div>
                    <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
                      <h3 className="text-xl font-extrabold text-slate-100">
                        {isAr ? activePreviewMeta.nameAr : activePreviewMeta.nameEn}
                      </h3>
                      {activePreviewMeta.lockRotation && (
                        <span className="rounded-full border border-rose-400/45 bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-200">
                          {isAr ? "عرض أمامي" : "Front View"}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-slate-400">
                      {isAr ? activePreviewMeta.roleAr : activePreviewMeta.roleEn}
                    </p>
                    {activePreviewPkg && (
                      <div className="mt-3 flex flex-wrap items-baseline justify-center gap-2.5 sm:justify-start">
                        <span className="font-mono text-2xl font-extrabold text-slate-100" dir="ltr">
                          {formatPrice(activePreviewPkg.id)}
                        </span>
                        {(() => {
                          const lp = getPackagePrice(settings.pricing_config, activePreviewPkg.id);
                          const pts = lp.points ?? activePreviewMeta.defaultPointsPrice ?? 0;
                          return pts > 0 ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/35 bg-amber-500/15 px-2.5 py-0.5 font-mono text-[10px] font-bold text-amber-200">
                              <Coins className="h-3 w-3" />
                              {isAr ? `أو ${pts.toLocaleString()} نقطة` : `or ${pts.toLocaleString()} pts`}
                            </span>
                          ) : null;
                        })()}
                      </div>
                    )}
                  </div>
                  {activePreviewPkg && (
                    <div className="mt-4">
                      {ownedAvatarIds.includes(activePreviewMeta.id) ? (
                        <div className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/45 bg-emerald-500/15 px-5 py-2.5 text-xs font-extrabold text-emerald-200">
                          <Check className="h-4 w-4" />
                          {isAr ? "مملوكة في حسابك" : "Owned"}
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={!settings.is_store_open}
                          onClick={() => openCheckout(activePreviewPkg)}
                          className="rounded-xl bg-gradient-to-r from-cyan-400 to-sky-400 px-6 py-2.5 text-xs font-extrabold text-slate-950 transition hover:from-cyan-300 hover:to-sky-300 disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          {tp.buyBtn}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {avatarPackages.map((pkg) => {
                const avatarMeta = pkg.avatarId ? getAvatarById(pkg.avatarId) : null;
                const livePrice = getPackagePrice(settings.pricing_config, pkg.id);
                const pointsCost = livePrice.points ?? avatarMeta?.defaultPointsPrice ?? 0;
                const isOwned = Boolean(pkg.avatarId && ownedAvatarIds.includes(pkg.avatarId));
                const isPreviewing = activePreviewId === pkg.avatarId;
                return (
                  <div
                    key={pkg.id}
                    className={`rpg-panel flex flex-col justify-between rounded-2xl border p-3.5 transition ${
                      isPreviewing ? "ring-2 ring-cyan-400/70" : "hover:-translate-y-0.5"
                    } ${pkg.accentClass}`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          {avatarMeta && (
                            <div
                              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border"
                              style={{
                                background: `linear-gradient(155deg, ${avatarMeta.palette.cloak}, ${avatarMeta.palette.cloakInner})`,
                                borderColor: avatarMeta.palette.trim,
                              }}
                            >
                              <span
                                className="h-3.5 w-3.5 rounded-full"
                                style={{ backgroundColor: avatarMeta.palette.head }}
                              />
                            </div>
                          )}
                          <h3 className="truncate text-sm font-extrabold text-slate-100">
                            {isAr ? pkg.nameAr : pkg.nameEn}
                          </h3>
                        </div>
                        {(pkg.badgeEn || pkg.badgeAr) && (
                          <span className="shrink-0 rounded-full border border-cyan-300/40 bg-cyan-500/15 px-2 py-0.5 font-mono text-[9px] font-bold text-cyan-200">
                            {isAr ? pkg.badgeAr : pkg.badgeEn}
                          </span>
                        )}
                      </div>

                      {avatarMeta && (
                        <p className="mt-2 line-clamp-2 text-[11px] text-slate-400">
                          {isAr ? avatarMeta.roleAr : avatarMeta.roleEn}
                        </p>
                      )}

                      <div className="mt-2.5 flex flex-wrap items-baseline justify-between gap-2">
                        <span className="font-mono text-lg font-extrabold text-slate-100" dir="ltr">
                          {formatPrice(pkg.id)}
                        </span>
                        {pointsCost > 0 && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/35 bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-200">
                            <Coins className="h-3 w-3" />
                            {pointsCost.toLocaleString()} {isAr ? "نقطة" : "pts"}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="mt-3 flex items-center gap-2">
                      {pkg.avatarId && (
                        <button
                          type="button"
                          onClick={() => setPreviewAvatarId(pkg.avatarId ?? null)}
                          className="rounded-xl border border-slate-600/80 bg-slate-900/80 px-3 py-2 text-[11px] font-bold text-slate-200 transition hover:border-cyan-400/60 hover:text-cyan-200"
                        >
                          {isAr ? "معاينة 3D" : "3D Preview"}
                        </button>
                      )}
                      {isOwned ? (
                        <div className="flex flex-1 items-center justify-center gap-1 rounded-xl border border-emerald-400/45 bg-emerald-500/15 py-2 text-[11px] font-extrabold text-emerald-200">
                          <Check className="h-3.5 w-3.5" />
                          {isAr ? "مملوكة" : "Owned"}
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={!settings.is_store_open}
                          onClick={() => openCheckout(pkg)}
                          className="flex-1 rounded-xl bg-gradient-to-r from-cyan-400 to-sky-400 py-2 text-[11px] font-extrabold text-slate-950 transition hover:from-cyan-300 hover:to-sky-300 disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          {tp.buyBtn}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })()}

      {/* Section 4: My Orders */}
      {mode === "authenticated" && (
        <section className="rpg-panel overflow-hidden rounded-2xl">
          <div className="border-b border-slate-800/80 px-5 py-3.5">
            <h2 className="text-base font-extrabold text-slate-100">
              {tp.myOrdersTitle}
            </h2>
          </div>

          {myOrders.length === 0 ? (
            <p className="py-10 text-center text-xs text-slate-500">
              {tp.noOrdersYet}
            </p>
          ) : (
            <div className="divide-y divide-slate-800/70">
              {myOrders.map((o) => {
                const pkgMeta = getTopUpPackage(o.package_id);
                return (
                  <div
                    key={o.id}
                    className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-slate-100">
                          {pkgMeta ? (isAr ? pkgMeta.nameAr : pkgMeta.nameEn) : o.package_id}
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold ${
                            o.status === "approved"
                              ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-300"
                              : o.status === "rejected"
                              ? "border-rose-400/50 bg-rose-500/15 text-rose-300"
                              : "border-amber-400/50 bg-amber-500/15 text-amber-200"
                          }`}
                        >
                          {o.status === "approved"
                            ? tp.statusApproved
                            : o.status === "rejected"
                            ? tp.statusRejected
                            : tp.statusPending}
                        </span>
                      </div>
                      <p dir="ltr" className="mt-1 text-start font-mono text-[11px] text-slate-400">
                        {o.amount} {o.currency} · {o.instapay_ref} ·{" "}
                        {new Date(o.created_at).toLocaleString()}
                      </p>
                      {o.status === "rejected" && o.rejection_reason && (
                        <p className="mt-1 text-xs text-rose-300">
                          {tp.rejectedReasonPrefix} {o.rejection_reason}
                        </p>
                      )}
                    </div>

                    {o.status === "approved" && (
                      <button
                        type="button"
                        onClick={openInbox}
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-emerald-400 px-3.5 py-2 text-xs font-extrabold text-slate-950 transition hover:bg-emerald-300"
                      >
                        <Mail className="h-3.5 w-3.5" />
                        {tp.openInboxBtn}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Portaled InstaPay Checkout Modal */}
      {selectedPkg &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="safe-modal-pad fixed inset-0 z-[100] flex h-[100dvh] w-screen items-center justify-center bg-slate-950/85 backdrop-blur-md sm:p-4"
            role="dialog"
            aria-modal="true"
            dir={dir}
            onClick={() => setSelectedPkg(null)}
          >
            <form
              onSubmit={(e) => void handleSubmitOrder(e)}
              onClick={(e) => e.stopPropagation()}
              className="rpg-panel animate-float-in flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-amber-400/45 shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-slate-800/80 px-5 py-4">
                <div>
                  <h3 className="text-base font-extrabold text-slate-100">
                    {tp.checkoutTitle}
                  </h3>
                  <p className="text-xs text-amber-200">
                    {isAr ? selectedPkg.nameAr : selectedPkg.nameEn} •{" "}
                    <span dir="ltr" className="font-mono font-bold">
                      {formatPrice(selectedPkg.id)}
                    </span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedPkg(null)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
                <p className="text-xs leading-relaxed text-slate-300">
                  {tp.instapayStep1}
                </p>

                {settings.instapay_link ? (
                  <a
                    href={settings.instapay_link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-center gap-2 rounded-xl border border-emerald-400/50 bg-emerald-500/15 px-4 py-2.5 text-xs font-extrabold text-emerald-200 transition hover:bg-emerald-500/25"
                  >
                    <ExternalLink className="h-4 w-4" />
                    {tp.openInstapayBtn}
                  </a>
                ) : (
                  <p className="rounded-xl border border-amber-400/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                    {tp.instapayNotSet}
                  </p>
                )}

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                    {tp.instapayRefLabel}
                  </label>
                  <input
                    type="text"
                    required
                    dir="ltr"
                    value={instapayRef}
                    onChange={(e) => setInstapayRef(e.target.value)}
                    placeholder={tp.instapayRefPlaceholder}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3.5 py-2.5 font-mono text-xs text-slate-100 placeholder:text-slate-500 outline-none focus:border-amber-400"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                    {tp.receiptLabel}
                  </label>
                  <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-slate-700 bg-slate-950/60 p-4 text-center transition hover:border-sky-400/60">
                    {receiptPreview ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={receiptPreview}
                        alt="Receipt preview"
                        className="max-h-40 rounded-lg object-contain"
                      />
                    ) : (
                      <>
                        <ImagePlus className="h-7 w-7 text-slate-500" />
                        <span className="mt-1.5 text-[11px] text-slate-400">
                          {tp.receiptHint}
                        </span>
                      </>
                    )}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={handleFileChange}
                    />
                  </label>
                </div>

                {checkoutError && (
                  <p className="rounded-xl border border-rose-400/50 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                    {checkoutError}
                  </p>
                )}

                <div className="flex items-start gap-2 rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-[11px] text-slate-400">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                  <span>{tp.trustBannerBody}</span>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-slate-800/80 bg-slate-950/70 px-5 py-3.5">
                <button
                  type="button"
                  onClick={() => setSelectedPkg(null)}
                  className="rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-semibold text-slate-300"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-orange-400 px-5 py-2 text-xs font-extrabold text-slate-950 transition hover:from-amber-300 hover:to-orange-300 disabled:opacity-50"
                >
                  {submitting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Upload className="h-3.5 w-3.5" />
                  )}
                  {submitting ? tp.submittingOrder : tp.submitOrderBtn}
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}
    </div>
  );
}
