"use client";

import { FocusPointsIcon } from "@/components/FocusPointsIcon";
import {
  useCallback,
  useEffect,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { createPortal } from "react-dom";
import {
  AlertCircle,
  Check,
  Clock,
  ExternalLink,
  ImagePlus,
  Loader2,
  Mail,
  ShieldCheck,
  Ticket,
  Upload,
  X,
} from "lucide-react";
import { StoreAvatarsSection } from "@/components/views/StoreAvatarsSection";
import { StoreTreasurySection } from "@/components/views/StoreTreasurySection";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import {
  evaluatePrestigePackage,
  resolveActiveSubscription,
} from "@/lib/prestige-upgrade";
import {
  getActiveSubscriptionTier,
  getSubscriptionDaysRemaining,
} from "@/lib/rpg-engine";
import {
  fetchStoreSettings,
  rpcGetMyTopUpOrders,
  rpcSubmitTopUpOrder,
  uploadTopUpReceipt,
} from "@/lib/storage";
import { getCurrentSeasonId } from "@/lib/supabase";
import {
  DEFAULT_STORE_PRICING,
  getPackagePrice,
  getTopUpPackage,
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
  focus?: "passes" | "points";
  nonce: number;
}

type StoreTab = "avatars" | "treasury";

export function TopUpView({
  initialTarget,
}: {
  initialTarget?: StoreDeepLinkTarget | null;
} = {}) {
  const { user, mode, openAuthModal } = useAuth();
  const isOnline = useOnlineStatus();
  const { state, pushToast } = useGameStore();
  const { openInbox, redeemCode } = useInbox();
  const { isAr, dir, t } = useLanguage();
  const tp = t.topUp;

  const [storeTab, setStoreTab] = useState<StoreTab>(
    initialTarget?.section === "treasury" ? "treasury" : "avatars"
  );
  const [currency, setCurrency] = useState<StoreCurrency>("EGP");
  const [billing, setBilling] = useState<"monthly" | "yearly">("monthly");
  const [settings, setSettings] = useState<StoreSettings>({
    id: 1,
    instapay_link: "",
    is_store_open: true,
    pricing_config: DEFAULT_STORE_PRICING,
  });
  const [livePricingLoaded, setLivePricingLoaded] = useState(false);
  const [myOrders, setMyOrders] = useState<TopUpOrderRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [nowMs, setNowMs] = useState(0);

  // Modals
  const [selectedPkg, setSelectedPkg] = useState<TopUpPackageMeta | null>(null);
  const [instapayRef, setInstapayRef] = useState("");
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [receiptPreview, setReceiptPreview] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);

  const [showPassInfo, setShowPassInfo] = useState(false);
  const [showPaymentInfo, setShowPaymentInfo] = useState(false);
  const [showRedeemModal, setShowRedeemModal] = useState(false);
  const [promoInput, setPromoInput] = useState("");
  const [promoBusy, setPromoBusy] = useState(false);
  const [promoFeedback, setPromoFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  const [consumedNonce, setConsumedNonce] = useState<number | null>(null);
  if (initialTarget && consumedNonce !== initialTarget.nonce) {
    setConsumedNonce(initialTarget.nonce);
    if (initialTarget.section === "treasury") setStoreTab("treasury");
  }

  const loadStore = useCallback(async () => {
    setNowMs(Date.now());
    if (!isOnline) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const sRes = await fetchStoreSettings();
    if (sRes.settings) {
      setSettings({
        ...sRes.settings,
        pricing_config: {
          ...DEFAULT_STORE_PRICING,
          ...(sRes.settings.pricing_config ?? {}),
        },
      });
      setLivePricingLoaded(true);
    }
    if (mode === "authenticated" && user) {
      const oRes = await rpcGetMyTopUpOrders();
      if (!oRes.error) setMyOrders(oRes.orders);
    } else {
      setMyOrders([]);
    }
    setNowMs(Date.now());
    setLoading(false);
  }, [mode, user, isOnline]);

  useEffect(() => {
    queueMicrotask(() => {
      void loadStore();
    });
  }, [loadStore]);

  // Consume deep-link target ONCE per nonce so manual tab switching never snaps back
  useEffect(() => {
    if (initialTarget?.section === "treasury") {
      const targetId =
        initialTarget.focus === "passes"
          ? "store-passes"
          : initialTarget.focus === "points"
          ? "store-focus-points"
          : "store-treasury-top";
      let timer: number | undefined;
      const frame = window.requestAnimationFrame(() => {
        timer = window.setTimeout(() => {
          document
            .getElementById(targetId)
            ?.scrollIntoView({ behavior: "smooth", block: "start" });
        }, 40);
      });
      return () => { cancelAnimationFrame(frame); window.clearTimeout(timer); };
    }
  }, [initialTarget]);

  // Modal Escape key & scroll lock
  useEffect(() => {
    const anyOpen =
      Boolean(selectedPkg) || showPassInfo || showPaymentInfo || showRedeemModal;
    if (!anyOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (selectedPkg) setSelectedPkg(null);
        else if (showRedeemModal) setShowRedeemModal(false);
        else if (showPassInfo) setShowPassInfo(false);
        else if (showPaymentInfo) setShowPaymentInfo(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [selectedPkg, showPassInfo, showPaymentInfo, showRedeemModal]);

  const resolvedSub =
    nowMs > 0 ? resolveActiveSubscription(state.subscription, nowMs) : undefined;
  const activeTier =
    nowMs > 0 ? getActiveSubscriptionTier({ subscription: resolvedSub }, nowMs) : "none";
  const daysLeft =
    nowMs > 0 ? getSubscriptionDaysRemaining({ subscription: resolvedSub }, nowMs) : 0;
  const pausedPasses = resolvedSub?.pausedPasses ?? [];

  const formatPrice = (pkgId: TopUpPackageMeta["id"]) => {
    const p = getPackagePrice(settings.pricing_config, pkgId);
    return currency === "EGP" ? `${p.egp} ج.م` : `$${p.usd}`;
  };

  const handleGetFocusPoints = () => {
    setStoreTab("treasury");
    window.requestAnimationFrame(() => {
      window.setTimeout(() => {
        document
          .getElementById("store-focus-points")
          ?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 40);
    });
  };

  const formatAmount = (amt: number) =>
    currency === "EGP" ? `${amt} ج.م` : `$${amt}`;

  const getSelectedEval = (pkg: TopUpPackageMeta | null) => {
    if (!pkg || pkg.kind !== "subscription" || !pkg.tier || !pkg.billing) {
      return null;
    }
    return evaluatePrestigePackage({
      subscription: state.subscription,
      targetTier: pkg.tier,
      targetBilling: pkg.billing,
      packageId: pkg.id,
      pricingConfig: settings.pricing_config,
      currency,
      nowMs: nowMs > 0 ? nowMs : Date.now(),
    });
  };

  const openCheckout = (pkg: TopUpPackageMeta) => {
    if (pkg.kind === "avatar") return; // Cash avatar purchases discontinued
    if (!isOnline) {
      pushToast({
        title: isAr
          ? "اتصل بالإنترنت لإتمام عمليات الشراء أو استلام المكافآت."
          : "Connect to the internet to complete purchases or claim rewards.",
        tone: "warning",
      });
      return;
    }
    if (pkg.kind === "subscription") {
      const ev = getSelectedEval(pkg);
      if (ev && ev.status !== "buy" && ev.status !== "upgrade") {
        return;
      }
    }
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
        isAr
          ? "حجم الصورة يجب ألا يتجاوز 5MB."
          : "Screenshot must be 5 MB or smaller."
      );
      return;
    }
    setReceiptFile(file);
    setCheckoutError(null);
    setReceiptPreview(URL.createObjectURL(file));
  };

  const handleSubmitOrder = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedPkg || !user || selectedPkg.kind === "avatar") return;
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
        isAr
          ? "يرجى رفع صورة الإيصال."
          : "Please upload your transfer receipt screenshot."
      );
      return;
    }

    setSubmitting(true);
    setCheckoutError(null);
    const uploadRes = await uploadTopUpReceipt(user.id, receiptFile);
    if (uploadRes.error || !uploadRes.path) {
      setSubmitting(false);
      setCheckoutError(
        isAr ? "تعذّر رفع صورة الإيصال." : "Receipt upload failed. Please retry."
      );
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
      const msg = orderRes.error ?? "";
      setCheckoutError(
        msg.includes("PENDING_PRESTIGE_ORDER_EXISTS")
          ? isAr
            ? "لديك بالفعل طلب باقة برستيج قيد المراجعة."
            : "You already have a pending Prestige Pass order awaiting review."
          : msg.includes("PRESTIGE_TIER_LOCKED")
          ? isAr
            ? "هذه الباقة غير متاحة أثناء سريان باقة البرستيج الحالية."
            : "This plan is locked while your current Prestige Pass is active."
          : msg.includes("UPGRADE_PRICE_INVALID")
          ? isAr
            ? "تعذّر احتساب سعر الترقية حالياً."
            : "This upgrade cannot be processed with the current pricing."
          : msg.includes("INVALID_PACKAGE") || msg.includes("POINTS_AMOUNT_NOT_CONFIGURED")
          ? isAr
            ? "هذه الباقة بانتظار تفعيلها من الإدارة حالياً."
            : "This pack is awaiting activation on the server."
          : msg.includes("STORE_CLOSED")
          ? isAr
            ? "المتجر متوقف مؤقتًا."
            : "Store temporarily paused."
          : isAr
          ? "تعذّر إرسال الطلب. حاول مرة أخرى."
          : "Could not submit order. Please try again."
      );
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

  const handleRedeem = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = promoInput.trim();
    if (!trimmed || promoBusy) return;
    if (mode !== "authenticated" || !user) {
      setShowRedeemModal(false);
      openAuthModal("signin");
      return;
    }
    setPromoBusy(true);
    setPromoFeedback(null);
    const res = await redeemCode(trimmed);
    setPromoBusy(false);

    if (!res.ok) {
      const code = res.errorCode ?? "INVALID_CODE";
      const errMap = t.redeemCode.errors as Record<string, string>;
      setPromoFeedback({
        ok: false,
        text:
          errMap[code] ??
          (isAr ? "تعذّر تفعيل الكود." : "Could not redeem this code."),
      });
      return;
    }

    setPromoInput("");
    setPromoFeedback({
      ok: true,
      text: isAr
        ? "تم تفعيل الكود وإرسال المكافأة لصندوق الوارد!"
        : "Code redeemed! Reward sent to your Inbox.",
    });
  };

  return (
    <div id="store-treasury-top" className="mx-auto max-w-4xl space-y-4 animate-float-in">
      {/* Compact Store Header */}
      <header className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <h1 className="text-xl font-extrabold tracking-tight text-foreground sm:text-2xl">
            {isAr ? "المتجر" : "Store"}
          </h1>
          {activeTier !== "none" && (
            <span className="hidden rounded-full border border-accent-positive/35 bg-accent-positive/10 px-2 py-0.5 font-mono text-xs font-bold text-accent-positive sm:inline-flex">
              {tp.activeSubLabel(activeTier, daysLeft)}
            </span>
          )}
          {pausedPasses.length > 0 && (
            <span className="hidden rounded-full border border-border-subtle bg-surface px-2 py-0.5 text-xs font-semibold text-text-secondary sm:inline-flex">
              {isAr ? "متوقفة مؤقتاً: " : "Paused: "}
              {pausedPasses
                .map((p) => {
                  const pDays = Math.max(
                    1,
                    Math.ceil(p.remainingMs / (24 * 60 * 60 * 1000))
                  );
                  return tp.activeSubLabel(p.tier, pDays);
                })
                .join(" · ")}
            </span>
          )}
        </div>

        {/* Currency switcher shown where cash prices exist (The Treasury) */}
        {storeTab === "treasury" && (
          <div
            role="tablist"
            aria-label={isAr ? "العملة" : "Currency"}
            className="inline-flex shrink-0 rounded-xl border border-border-subtle bg-surface p-1"
          >
            {(["EGP", "USD"] as StoreCurrency[]).map((c) => (
              <button
                key={c}
                type="button"
                role="tab"
                aria-selected={currency === c}
                onClick={() => setCurrency(c)}
                className={`rounded-lg px-2.5 py-1 font-mono text-xs font-bold transition-colors ${
                  currency === c
                    ? "bg-accent-primary text-background"
                    : "text-text-secondary hover:text-foreground"
                }`}
              >
                {c}
              </button>
            ))}
          </div>
        )}
      </header>

      {/* Primary 2-Tab Segmented Switcher: Avatars | The Treasury */}
      <div
        role="tablist"
        aria-label={isAr ? "أقسام المتجر" : "Store sections"}
        className="grid grid-cols-2 gap-1 rounded-xl border border-border-subtle bg-surface p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={storeTab === "avatars"}
          onClick={() => setStoreTab("avatars")}
          className={`h-10 rounded-lg text-xs font-extrabold transition-colors ${
            storeTab === "avatars"
              ? "bg-accent-primary text-background"
              : "text-text-secondary hover:text-foreground"
          }`}
        >
          {isAr ? "الشخصيات" : "Avatars"}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={storeTab === "treasury"}
          onClick={() => setStoreTab("treasury")}
          className={`h-10 rounded-lg text-xs font-extrabold transition-colors ${
            storeTab === "treasury"
              ? "bg-accent-primary text-background"
              : "text-text-secondary hover:text-foreground"
          }`}
        >
          {isAr ? "الخزينة" : "The Treasury"}
        </button>
      </div>

      {/* Compact Store Paused Notice */}
      {!loading && !settings.is_store_open && (
        <div className="flex items-center gap-2 rounded-xl border border-danger/40 bg-danger/10 px-3.5 py-2.5 text-xs font-bold text-danger">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{isAr ? "المتجر متوقف مؤقتًا." : "Store temporarily paused."}</span>
        </div>
      )}

      {/* Active Store Section */}
      {storeTab === "avatars" ? (
        <StoreAvatarsSection
          pricing={settings.pricing_config}
          onGetFocusPoints={handleGetFocusPoints}
        />
      ) : (
        <StoreTreasurySection
          settings={settings}
          currency={currency}
          billing={billing}
          onBillingChange={setBilling}
          activeTier={activeTier}
          daysLeft={daysLeft}
          subscription={resolvedSub ?? state.subscription}
          nowMs={nowMs}
          livePricingLoaded={livePricingLoaded}
          isOnline={isOnline}
          onBuy={openCheckout}
          onOpenPassInfo={() => setShowPassInfo(true)}
          onOpenPaymentInfo={() => setShowPaymentInfo(true)}
          onOpenRedeem={() => {
            setPromoFeedback(null);
            setShowRedeemModal(true);
          }}
        />
      )}

      {/* My Orders (authenticated users only — matte cards) */}
      {mode === "authenticated" && storeTab === "treasury" && (
        <section className="overflow-hidden rounded-2xl border border-border-subtle bg-surface">
          <div className="border-b border-border-subtle px-4 py-3">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-text-secondary">
              {tp.myOrdersTitle}
            </h2>
          </div>

          {myOrders.length === 0 ? (
            <p className="py-8 text-center text-xs text-text-muted">
              {tp.noOrdersYet}
            </p>
          ) : (
            <div className="divide-y divide-border-subtle">
              {myOrders.map((o) => {
                const pkgMeta = getTopUpPackage(o.package_id);
                return (
                  <div
                    key={o.id}
                    className="flex flex-col gap-2.5 p-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-extrabold text-foreground">
                          {pkgMeta
                            ? isAr
                              ? pkgMeta.nameAr
                              : pkgMeta.nameEn
                            : o.package_id}
                          {(o.points_amount ?? 0) > 0 && <FocusPointsIcon className="ms-1 inline-block" />}
                          {o.points_amount && o.points_amount > 0
                            ? ` (${o.points_amount.toLocaleString()} ${isAr ? "نقطة" : "pts"})`
                            : ""}
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 font-mono text-xs font-bold ${
                            o.status === "approved"
                              ? "border-accent-positive/35 bg-accent-positive/10 text-accent-positive"
                              : o.status === "rejected"
                              ? "border-danger/40 bg-danger/10 text-danger"
                              : "border-accent-primary/45 bg-accent-primary/10 text-accent-primary"
                          }`}
                        >
                          {o.status === "approved"
                            ? tp.statusApproved
                            : o.status === "rejected"
                            ? tp.statusRejected
                            : tp.statusPending}
                        </span>
                      </div>
                      <p
                        dir="ltr"
                        className="mt-1 text-start font-mono text-xs text-text-secondary"
                      >
                        {o.amount} {o.currency} · {o.instapay_ref} ·{" "}
                        {new Date(o.created_at).toLocaleString()}
                      </p>
                      {o.status === "rejected" && o.rejection_reason && (
                        <p className="mt-1 text-xs text-danger">
                          {tp.rejectedReasonPrefix} {o.rejection_reason}
                        </p>
                      )}
                    </div>

                    {o.status === "approved" && (
                      <button
                        type="button"
                        onClick={openInbox}
                        className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-accent-primary px-3 text-xs font-extrabold text-background transition-opacity hover:opacity-90"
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

      {/* Prestige Pass Info Modal */}
      {showPassInfo &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="safe-modal-pad fixed inset-0 z-[100] flex items-center justify-center bg-background/90 p-4"
            role="dialog"
            aria-modal="true"
            aria-label={isAr ? "تفاصيل باقات البرستيج" : "Prestige Pass Details"}
            dir={dir}
            onClick={() => setShowPassInfo(false)}
          >
            <div
              className="w-full max-w-md rounded-2xl border border-border-subtle bg-surface p-5 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b border-border-subtle pb-3">
                <h2 className="text-base font-extrabold text-foreground">
                  {isAr ? "قواعد باقات البرستيج" : "Prestige Pass Rules"}
                </h2>
                <button
                  type="button"
                  onClick={() => setShowPassInfo(false)}
                  aria-label={t.common.close}
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-border-subtle bg-background text-text-secondary hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="mt-3.5 space-y-2.5 text-xs leading-relaxed text-text-secondary">
                <div className="rounded-xl border border-border-subtle bg-background p-3">
                  <p className="font-bold text-accent-primary">
                    {isAr ? "مضاعفة الخبرة وحدود الترتيب" : "2× EXP & Leaderboard Caps"}
                  </p>
                  <p className="mt-1">
                    {isAr
                      ? "تُسرّع الباقات التقدّم اليومي والموسمي دون تجاوز الحد اليومي التنافسي (100 General EXP / 200 Season EXP)."
                      : "Passes double eligible EXP speed while keeping competitive leaderboard daily caps fair for everyone (100 General EXP / 200 Season EXP)."}
                  </p>
                </div>
                <div className="rounded-xl border border-border-subtle bg-background p-3">
                  <p className="font-bold text-accent-primary">
                    {isAr ? "قواعد Loop 2" : "Loop 2 Access Rules"}
                  </p>
                  <p className="mt-1">
                    {isAr
                      ? "يتطلب Loop 2 إكمال Loop 1 (Lv. 100) أولاً. الباقة العادية لا تفتح Loop 2؛ المميزة تفتح حتى Lv. 50؛ الأسطورية تفتح بالكامل حتى Lv. 100."
                      : "Loop 2 unlocks only after completing Loop 1 (Lv. 100). Standard has no Loop 2 access; Premium unlocks Lv. 1–50; Legendary unlocks full Lv. 1–100."}
                  </p>
                </div>
                <div className="rounded-xl border border-border-subtle bg-background p-3">
                  <p className="font-bold text-accent-primary">
                    {isAr ? "الترقية وقفل الباقات" : "Tier Locking & Upgrades"}
                  </p>
                  <p className="mt-1">
                    {isAr
                      ? "أثناء سريان باقتك، يمكنك الترقية فقط لباقة أعلى أو مدة أطول. يُخصم المبلغ المدفوع فعلياً من باقتك الحالية من سعر الترقية دون تقليص المدة المتبقية. الهدايا وأكواد الترويج تقفل الباقة بدون رصيد نقدي للخصم. تتوقف الباقات الأقل مؤقتاً مع حفظ مدتها المتبقية حتى انتهاء الباقة الأعلى."
                      : "While a pass is active, you can only upgrade to a higher tier and/or longer duration. Amounts previously paid for your active plan are credited toward the upgrade without shortening remaining time. Promo or gift passes lock the tier with zero cash credit. Lower-tier passes pause automatically with their remaining time until your higher-tier pass ends."}
                  </p>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Payment & Delivery Info Modal */}
      {showPaymentInfo &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="safe-modal-pad fixed inset-0 z-[100] flex items-center justify-center bg-background/90 p-4"
            role="dialog"
            aria-modal="true"
            aria-label={isAr ? "الدفع والاستلام" : "Payment & Delivery"}
            dir={dir}
            onClick={() => setShowPaymentInfo(false)}
          >
            <div
              className="w-full max-w-md rounded-2xl border border-border-subtle bg-surface p-5 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b border-border-subtle pb-3">
                <h2 className="flex items-center gap-2 text-base font-extrabold text-foreground">
                  <Clock className="h-4 w-4 text-accent-primary" />
                  {tp.trustBannerTitle}
                </h2>
                <button
                  type="button"
                  onClick={() => setShowPaymentInfo(false)}
                  aria-label={t.common.close}
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-border-subtle bg-background text-text-secondary hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="mt-3.5 text-xs leading-relaxed text-text-secondary">
                {tp.trustBannerBody}
              </p>
              <div className="mt-3 rounded-xl border border-border-subtle bg-background p-3 text-xs text-text-secondary">
                {isAr
                  ? "بعد مراجعة التحويل والموافقة، تصل المكافأة تلقائياً إلى صندوق الوارد لاستلامها."
                  : "Once your InstaPay transfer is approved, your reward is delivered straight to your Rewards Inbox to claim."}
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Redeem Code Modal (reuses authoritative useInbox().redeemCode) */}
      {showRedeemModal &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="safe-modal-pad fixed inset-0 z-[100] flex items-center justify-center bg-background/90 p-4"
            role="dialog"
            aria-modal="true"
            aria-label={isAr ? "استرداد كود" : "Redeem Code"}
            dir={dir}
            onClick={() => setShowRedeemModal(false)}
          >
            <form
              onSubmit={(e) => void handleRedeem(e)}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-2xl border border-border-subtle bg-surface p-5 shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-border-subtle pb-3">
                <h2 className="flex items-center gap-2 text-base font-extrabold text-foreground">
                  <Ticket className="h-4 w-4 text-accent-primary" />
                  {isAr ? "استرداد كود" : "Redeem Code"}
                </h2>
                <button
                  type="button"
                  onClick={() => setShowRedeemModal(false)}
                  aria-label={t.common.close}
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-border-subtle bg-background text-text-secondary hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <input
                type="text"
                dir="ltr"
                value={promoInput}
                onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                placeholder={isAr ? "أدخل الكود..." : "ENTER CODE"}
                className="mt-4 h-11 w-full rounded-xl border border-border-subtle bg-background px-3.5 font-mono text-sm font-bold uppercase text-foreground placeholder:text-text-muted outline-none focus:border-accent-primary"
              />
              {promoFeedback && (
                <p
                  className={`mt-2.5 flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold ${
                    promoFeedback.ok
                      ? "border-accent-positive/35 bg-accent-positive/10 text-accent-positive"
                      : "border-danger/40 bg-danger/10 text-danger"
                  }`}
                >
                  {promoFeedback.ok && <Check className="h-3.5 w-3.5 shrink-0" />}
                  {promoFeedback.text}
                </p>
              )}
              {!isOnline && (
                <p className="mt-3 rounded-xl border border-accent-primary/40 bg-background px-3 py-2 text-xs font-semibold text-accent-primary">
                  {isAr
                    ? "اتصل بالإنترنت لإتمام عمليات الشراء أو استلام المكافآت."
                    : "Connect to the internet to complete purchases or claim rewards."}
                </p>
              )}
              <button
                type="submit"
                disabled={promoBusy || !promoInput.trim() || !isOnline}
                className="mt-4 flex h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-accent-primary text-xs font-extrabold text-background transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {promoBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {isAr ? "تفعيل الكود" : "Redeem"}
              </button>
            </form>
          </div>,
          document.body
        )}

      {/* Portaled Matte Carbon InstaPay Checkout Modal (ZERO ) */}
      {selectedPkg &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="safe-modal-pad fixed inset-0 z-[100] flex h-[100dvh] w-screen items-center justify-center bg-background/90 sm:p-4"
            role="dialog"
            aria-modal="true"
            dir={dir}
            onClick={() => setSelectedPkg(null)}
          >
            <form
              onSubmit={(e) => void handleSubmitOrder(e)}
              onClick={(e) => e.stopPropagation()}
              className="animate-float-in flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-border-subtle bg-surface shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-border-subtle px-5 py-4">
                <div>
                  <h3 className="text-base font-extrabold text-foreground">
                    {tp.checkoutTitle}
                  </h3>
                  <p className="text-xs text-accent-primary">
                    {selectedPkg.kind === "points" && <FocusPointsIcon className="me-1 inline-block align-[-0.12em]" />}
                    {isAr ? selectedPkg.nameAr : selectedPkg.nameEn}
                    {selectedPkg.kind === "points"
                      ? ` (${(
                          getPackagePrice(settings.pricing_config, selectedPkg.id)
                            .points ?? selectedPkg.pointsAmount ?? 0
                        ).toLocaleString()} ${isAr ? "نقطة" : "pts"})`
                      : ""}{" "}
                    ·{" "}
                    {(() => {
                      const ev = getSelectedEval(selectedPkg);
                      if (ev && ev.isUpgrade) {
                        return (
                          <span dir="ltr" className="font-mono font-bold">
                            {formatAmount(ev.finalPrice)}
                            {ev.creditedAmount > 0 && (
                              <span className="ml-1.5 text-xs font-normal text-text-secondary line-through">
                                {formatAmount(ev.originalPrice)}
                              </span>
                            )}
                          </span>
                        );
                      }
                      return (
                        <span dir="ltr" className="font-mono font-bold">
                          {formatPrice(selectedPkg.id)}
                        </span>
                      );
                    })()}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedPkg(null)}
                  aria-label={t.common.close}
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-border-subtle bg-background text-text-secondary hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
                <p className="text-xs leading-relaxed text-text-secondary">
                  {tp.instapayStep1}
                </p>

                {settings.instapay_link ? (
                  <a
                    href={settings.instapay_link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-center gap-2 rounded-xl border border-accent-positive/40 bg-accent-positive/10 px-4 py-2.5 text-xs font-extrabold text-accent-positive transition-opacity hover:opacity-90"
                  >
                    <ExternalLink className="h-4 w-4" />
                    {tp.openInstapayBtn}
                  </a>
                ) : (
                  <p className="rounded-xl border border-accent-primary/40 bg-accent-primary/10 px-3 py-2 text-xs text-accent-primary">
                    {tp.instapayNotSet}
                  </p>
                )}

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-foreground">
                    {tp.instapayRefLabel}
                  </label>
                  <input
                    type="text"
                    required
                    value={instapayRef}
                    onChange={(e) => setInstapayRef(e.target.value)}
                    placeholder={tp.instapayRefPlaceholder}
                    className="w-full rounded-xl border border-border-subtle bg-background px-3.5 py-2.5 text-xs text-foreground placeholder:text-text-muted outline-none focus:border-accent-primary"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-foreground">
                    {tp.receiptLabel}
                  </label>
                  <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border-subtle bg-background p-4 text-center transition-colors hover:border-accent-primary/60">
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleFileChange}
                      className="hidden"
                    />
                    {receiptPreview ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={receiptPreview}
                        alt="Receipt preview"
                        className="max-h-40 w-auto rounded-lg object-contain"
                      />
                    ) : (
                      <>
                        <ImagePlus className="h-6 w-6 text-text-secondary" />
                        <span className="text-xs text-text-secondary">
                          {tp.receiptHint}
                        </span>
                      </>
                    )}
                  </label>
                </div>

                {checkoutError && (
                  <p className="rounded-xl border border-danger/40 bg-danger/10 px-3 py-2 text-xs font-semibold text-danger">
                    {checkoutError}
                  </p>
                )}

                <div className="flex items-start gap-2 rounded-xl border border-border-subtle bg-background p-3 text-xs text-text-secondary">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-accent-positive" />
                  <span>{tp.trustBannerTitle}</span>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-border-subtle px-5 py-3.5">
                <button
                  type="button"
                  onClick={() => setSelectedPkg(null)}
                  className="h-10 rounded-xl border border-border-subtle bg-background px-4 text-xs font-bold text-text-secondary hover:text-foreground"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="submit"
                  disabled={submitting || !isOnline}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-accent-primary px-5 text-xs font-extrabold text-background transition-opacity hover:opacity-90 disabled:opacity-50"
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Upload className="h-4 w-4" />
                  )}
                  {tp.submitOrderBtn}
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}
    </div>
  );
}
