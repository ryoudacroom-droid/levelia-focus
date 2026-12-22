"use client";

import {
  Check,
  Coins,
  Crown,
  Info,
  Lock,
  Sparkles,
  Ticket,
  Zap,
} from "lucide-react";
import { SeasonCrateArt } from "@/components/views/SeasonCrateArt";
import {
  evaluatePrestigePackage,
  resolveActiveSubscription,
} from "@/lib/prestige-upgrade";
import {
  getPackagePrice,
  getYearlySavingsPercent,
  TOPUP_PACKAGES,
  type TopUpPackageMeta,
} from "@/lib/topup-catalog";
import { useLanguage } from "@/store/useLanguageStore";
import type {
  StoreCurrency,
  StoreSettings,
  SubscriptionState,
  SubscriptionTier,
} from "@/types/game";

interface StoreTreasurySectionProps {
  settings: StoreSettings;
  currency: StoreCurrency;
  billing: "monthly" | "yearly";
  onBillingChange: (next: "monthly" | "yearly") => void;
  activeTier: SubscriptionTier;
  daysLeft: number;
  subscription?: SubscriptionState;
  nowMs?: number;
  livePricingLoaded: boolean;
  isOnline?: boolean;
  onBuy: (pkg: TopUpPackageMeta) => void;
  onOpenPassInfo: () => void;
  onOpenPaymentInfo: () => void;
  onOpenRedeem: () => void;
}

function PointsPackArt({ level }: { level: 1 | 2 | 3 }) {
  // Progressive static SVG coin-stack art in Warm Amber & Matte Carbon
  if (level === 1) {
    return (
      <svg viewBox="0 0 64 52" className="h-11 w-14" aria-hidden="true">
        <ellipse cx="32" cy="39" rx="18" ry="6" fill="#7D5817" />
        <rect x="14" y="31" width="36" height="8" fill="#B98427" />
        <ellipse cx="32" cy="31" rx="18" ry="6" fill="#E5A93C" />
        <ellipse cx="32" cy="31" rx="12" ry="3.5" fill="none" stroke="#F7D58B" strokeWidth="1.2" opacity="0.7" />
      </svg>
    );
  }
  if (level === 2) {
    return (
      <svg viewBox="0 0 64 52" className="h-11 w-14" aria-hidden="true">
        {/* Back stack */}
        <ellipse cx="22" cy="39" rx="14" ry="5" fill="#6E4E15" />
        <rect x="8" y="25" width="28" height="14" fill="#A87822" />
        <ellipse cx="22" cy="25" rx="14" ry="5" fill="#D99B2D" />
        {/* Front taller stack */}
        <ellipse cx="40" cy="42" rx="15" ry="5.5" fill="#7D5817" />
        <rect x="25" y="19" width="30" height="23" fill="#C68E2A" />
        <ellipse cx="40" cy="19" rx="15" ry="5.5" fill="#E5A93C" />
        <ellipse cx="40" cy="19" rx="10" ry="3.2" fill="none" stroke="#F7D58B" strokeWidth="1.3" opacity="0.8" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 68 54" className="h-11 w-16" aria-hidden="true">
      {/* Left stack */}
      <ellipse cx="16" cy="43" rx="12" ry="4.5" fill="#6E4E15" />
      <rect x="4" y="27" width="24" height="16" fill="#A87822" />
      <ellipse cx="16" cy="27" rx="12" ry="4.5" fill="#D99B2D" />
      {/* Right stack */}
      <ellipse cx="52" cy="43" rx="12" ry="4.5" fill="#6E4E15" />
      <rect x="40" y="24" width="24" height="19" fill="#A87822" />
      <ellipse cx="52" cy="24" rx="12" ry="4.5" fill="#D99B2D" />
      {/* Center mega stack */}
      <ellipse cx="34" cy="46" rx="15" ry="5.5" fill="#7D5817" />
      <rect x="19" y="14" width="30" height="32" fill="#C68E2A" />
      <ellipse cx="34" cy="14" rx="15" ry="5.5" fill="#E5A93C" />
      <ellipse cx="34" cy="14" rx="10" ry="3.2" fill="none" stroke="#FFF0C4" strokeWidth="1.4" opacity="0.85" />
    </svg>
  );
}

const MONTHLY_PAIR: Record<Exclude<SubscriptionTier, "none">, TopUpPackageMeta["id"]> = {
  standard: "sub_standard_monthly",
  premium: "sub_premium_monthly",
  legendary: "sub_legendary_monthly",
};

export function StoreTreasurySection({
  settings,
  currency,
  billing,
  onBillingChange,
  activeTier,
  daysLeft,
  subscription,
  nowMs,
  livePricingLoaded,
  isOnline = true,
  onBuy,
  onOpenPassInfo,
  onOpenPaymentInfo,
  onOpenRedeem,
}: StoreTreasurySectionProps) {
  const { isAr, t } = useLanguage();
  const tp = t.topUp;

  const resolvedSub = resolveActiveSubscription(
    subscription,
    nowMs && nowMs > 0 ? nowMs : Date.now()
  );
  const pausedPasses = resolvedSub.pausedPasses ?? [];

  const subPackages = TOPUP_PACKAGES.filter(
    (p) => p.kind === "subscription" && p.billing === billing
  );
  const pointsPackages = TOPUP_PACKAGES.filter((p) => p.kind === "points");
  const cratePackages = TOPUP_PACKAGES.filter((p) => p.kind === "crates");

  const formatAmount = (amount: number) =>
    currency === "EGP" ? `${amount} ج.م` : `$${amount}`;

  const formatMoney = (egp: number, usd: number) =>
    currency === "EGP" ? `${egp} ج.م` : `$${usd}`;

  const getConciseBenefits = (tier: Exclude<SubscriptionTier, "none">): string[] => {
    if (tier === "standard") {
      return isAr
        ? [
            "ضعف الخبرة المؤهلة (2×)",
            "تقدّم أسرع في الموسم (حتى Lv. 100)",
            "لا يشمل فتح Loop 2",
          ]
        : [
            "2× eligible EXP",
            "Accelerated Season track (Lv. 1–100)",
            "No Loop 2 access",
          ];
    }
    if (tier === "premium") {
      return isAr
        ? [
            "جميع مزايا الباقة العادية",
            "فتح Loop 2 حتى Lv. 50",
            "مكافآت المعالم المضمونة حتى Lv. 50",
          ]
        : [
            "All Standard benefits",
            "Loop 2 access through Lv. 50",
            "Guaranteed milestones up to Lv. 50",
          ];
    }
    return isAr
      ? [
          "جميع مزايا الباقة المميزة",
          "فتح Loop 2 بالكامل حتى Lv. 100",
          "جاكبوت Lv. 100 النهائي في Loop 2",
        ]
      : [
          "All Premium benefits",
          "Full Loop 2 access (Lv. 1–100)",
          "Final Lv. 100 Jackpot in Loop 2",
        ];
  };

  return (
    <div className="space-y-6">
      {!isOnline && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-[#E5A93C]/40 bg-[#15171C] px-3.5 py-2.5 text-xs font-semibold text-[#E5A93C]"
        >
          <Lock className="h-4 w-4 shrink-0" />
          <span>
            {isAr
              ? "اتصل بالإنترنت لإتمام عمليات الشراء أو استلام المكافآت."
              : "Connect to the internet to complete purchases or claim rewards."}
          </span>
        </div>
      )}

      {/* Compact Utility Actions Row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onOpenPaymentInfo}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#262A33] bg-[#16181D] px-3 text-[11px] font-bold text-[#9CA3AF] transition-colors hover:border-[#E5A93C]/50 hover:text-[#F4F5F7]"
        >
          <Info className="h-3.5 w-3.5 text-[#E5A93C]" />
          <span>{isAr ? "الدفع والاستلام" : "Payment & Delivery"}</span>
        </button>

        <button
          type="button"
          onClick={onOpenRedeem}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#262A33] bg-[#16181D] px-3 text-[11px] font-bold text-[#F4F5F7] transition-colors hover:border-[#E5A93C]/60 hover:text-[#E5A93C]"
        >
          <Ticket className="h-3.5 w-3.5 text-[#E5A93C]" />
          <span>{isAr ? "استرداد كود" : "Redeem Code"}</span>
        </button>
      </div>

      {/* Section 1: Prestige Passes (EXACTLY 3 cards at a time) */}
      <section id="store-passes" className="scroll-mt-24 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <h2 className="text-xs font-extrabold uppercase tracking-[0.14em] text-[#E5A93C]">
              {isAr ? "باقات البرستيج" : "Prestige Passes"}
            </h2>
            <button
              type="button"
              onClick={onOpenPassInfo}
              aria-label={isAr ? "تفاصيل باقات البرستيج" : "Prestige Pass details"}
              className="flex h-6 w-6 items-center justify-center rounded-full border border-[#262A33] bg-[#16181D] text-[#9CA3AF] transition-colors hover:border-[#E5A93C] hover:text-[#E5A93C]"
            >
              <Info className="h-3.5 w-3.5" />
            </button>
            {activeTier !== "none" && (
              <span className="rounded-full border border-[#4ADE80]/35 bg-[#4ADE80]/10 px-2 py-0.5 font-mono text-[10px] font-bold text-[#4ADE80]">
                {tp.activeSubLabel(activeTier, daysLeft)}
              </span>
            )}
            {pausedPasses.length > 0 && (
              <span className="rounded-full border border-[#262A33] bg-[#16181D] px-2 py-0.5 text-[10px] font-semibold text-[#9CA3AF]">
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

          <div
            role="tablist"
            aria-label={isAr ? "مدة الاشتراك" : "Billing period"}
            className="inline-flex rounded-xl border border-[#262A33] bg-[#16181D] p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={billing === "monthly"}
              onClick={() => onBillingChange("monthly")}
              className={`rounded-lg px-3 py-1 text-[11px] font-bold transition-colors ${
                billing === "monthly"
                  ? "bg-[#E5A93C] text-[#0E0F12]"
                  : "text-[#9CA3AF] hover:text-[#F4F5F7]"
              }`}
            >
              {tp.monthly}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={billing === "yearly"}
              onClick={() => onBillingChange("yearly")}
              className={`rounded-lg px-3 py-1 text-[11px] font-bold transition-colors ${
                billing === "yearly"
                  ? "bg-[#E5A93C] text-[#0E0F12]"
                  : "text-[#9CA3AF] hover:text-[#F4F5F7]"
              }`}
            >
              {tp.yearly}
            </button>
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-3">
          {subPackages.map((pkg) => {
            const tier = pkg.tier ?? "standard";
            const row = getPackagePrice(settings.pricing_config, pkg.id);
            const monthlyRow = getPackagePrice(
              settings.pricing_config,
              MONTHLY_PAIR[tier]
            );
            const evalRes = evaluatePrestigePackage({
              subscription,
              targetTier: tier,
              targetBilling: billing,
              packageId: pkg.id,
              pricingConfig: settings.pricing_config,
              currency,
              nowMs: nowMs && nowMs > 0 ? nowMs : Date.now(),
            });
            const yearlySavingsPct =
              billing === "yearly" && evalRes.status === "buy"
                ? getYearlySavingsPercent(
                    currency === "EGP" ? monthlyRow.egp : monthlyRow.usd,
                    currency === "EGP" ? row.egp : row.usd
                  )
                : 0;
            const benefits = getConciseBenefits(tier);
            const isLegendary = tier === "legendary";
            const isCurrent = evalRes.status === "current";
            const isIncluded = evalRes.status === "included";
            const isUnavailable = evalRes.status === "unavailable";
            const isUpgrade = evalRes.status === "upgrade";
            const isLockedCard = isCurrent || isIncluded || isUnavailable;
            const TierIcon =
              tier === "legendary"
                ? Crown
                : tier === "premium"
                ? Sparkles
                : Zap;

            return (
              <div
                key={pkg.id}
                className={`flex flex-col justify-between rounded-2xl border bg-[#16181D] p-4 ${
                  isCurrent
                    ? "border-[#4ADE80]/60"
                    : isLegendary && !isLockedCard
                    ? "border-[#E5A93C]/70"
                    : "border-[#262A33]"
                } ${isIncluded || isUnavailable ? "opacity-80" : ""}`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
                          isCurrent
                            ? "border-[#4ADE80]/45 bg-[#4ADE80]/10 text-[#4ADE80]"
                            : isLegendary && !isLockedCard
                            ? "border-[#E5A93C]/45 bg-[#E5A93C]/10 text-[#E5A93C]"
                            : "border-[#262A33] bg-[#0E0F12] text-[#F4F5F7]"
                        }`}
                      >
                        <TierIcon className="h-4 w-4" />
                      </span>
                      <div>
                        <h3 className="text-sm font-extrabold text-[#F4F5F7]">
                          {isAr ? pkg.nameAr : pkg.nameEn}
                        </h3>
                        <p className="font-mono text-[10px] text-[#6B7280]">
                          {pkg.days} {isAr ? "يوم" : "days"}
                        </p>
                      </div>
                    </div>

                    {isCurrent ? (
                      <span className="shrink-0 rounded-full border border-[#4ADE80]/40 bg-[#4ADE80]/10 px-2 py-0.5 text-[10px] font-bold text-[#4ADE80]">
                        {isAr ? "الحالية" : "Current"}
                      </span>
                    ) : yearlySavingsPct > 0 ? (
                      <span
                        dir="ltr"
                        className="shrink-0 rounded-full border border-[#4ADE80]/35 bg-[#4ADE80]/10 px-2 py-0.5 font-mono text-[10px] font-bold text-[#4ADE80]"
                      >
                        {isAr ? `وفر ${yearlySavingsPct}%` : `Save ${yearlySavingsPct}%`}
                      </span>
                    ) : null}
                  </div>

                  <div className="mt-4 space-y-1">
                    <div className="flex flex-wrap items-baseline gap-1.5" dir="ltr">
                      <span className="font-mono text-2xl font-extrabold text-[#F4F5F7]">
                        {isUpgrade
                          ? formatAmount(evalRes.finalPrice)
                          : formatMoney(row.egp, row.usd)}
                      </span>
                      {isUpgrade && evalRes.creditedAmount > 0 && (
                        <span className="font-mono text-xs text-[#6B7280] line-through">
                          {formatAmount(evalRes.originalPrice)}
                        </span>
                      )}
                      <span className="text-[11px] text-[#6B7280]">
                        {billing === "monthly" ? tp.perMonth : tp.perYear}
                      </span>
                    </div>
                    {isUpgrade && evalRes.creditedAmount > 0 && (
                      <p className="text-[10px] font-semibold text-[#4ADE80]">
                        {isAr ? "تم خصم قيمة باقتك الحالية" : "Current plan credited"}
                      </p>
                    )}
                  </div>

                  <ul className="mt-3.5 space-y-1.5 text-xs text-[#9CA3AF]">
                    {benefits.map((b, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <Check
                          className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                            isLegendary ? "text-[#E5A93C]" : "text-[#4ADE80]"
                          }`}
                        />
                        <span>{b}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {isCurrent ? (
                  <button
                    type="button"
                    disabled
                    className="mt-4 h-10 w-full cursor-default rounded-xl border border-[#4ADE80]/35 bg-[#4ADE80]/10 text-xs font-extrabold text-[#4ADE80]"
                  >
                    {isAr ? "باقتك الحالية" : "Current"}
                  </button>
                ) : isIncluded ? (
                  <button
                    type="button"
                    disabled
                    className="mt-4 h-10 w-full cursor-default rounded-xl border border-[#262A33] bg-[#0E0F12] text-xs font-bold text-[#6B7280]"
                  >
                    {isAr ? "مشمولة" : "Included"}
                  </button>
                ) : isUnavailable ? (
                  <button
                    type="button"
                    disabled
                    className="mt-4 inline-flex min-h-10 w-full cursor-not-allowed items-center justify-center gap-1.5 rounded-xl border border-[#262A33] bg-[#0E0F12] px-2 py-2 text-[11px] font-bold leading-tight text-[#6B7280]"
                  >
                    <Lock className="h-3 w-3 shrink-0" />
                    <span>
                      {isAr
                        ? "غير متاحة حتى انتهاء باقتك الحالية"
                        : "Unavailable until current plan ends"}
                    </span>
                  </button>
                ) : isUpgrade ? (
                  <button
                    type="button"
                    disabled={!settings.is_store_open || !isOnline}
                    onClick={() => onBuy(pkg)}
                    className="mt-4 h-10 w-full rounded-xl bg-[#E5A93C] text-xs font-extrabold text-[#0E0F12] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    {isAr ? "ترقية · " : "Upgrade · "}
                    <span dir="ltr" className="font-mono">
                      {formatAmount(evalRes.finalPrice)}
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={!settings.is_store_open || !isOnline}
                    onClick={() => onBuy(pkg)}
                    className={`mt-4 h-10 w-full rounded-xl text-xs font-extrabold transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45 ${
                      isLegendary
                        ? "bg-[#E5A93C] text-[#0E0F12]"
                        : "border border-[#262A33] bg-[#1D2028] text-[#F4F5F7] hover:border-[#E5A93C]/60"
                    }`}
                  >
                    {tp.buyBtn}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Section 2: Focus Points Packs (EXACTLY 3 cards) */}
      <section id="store-focus-points" className="scroll-mt-24 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-extrabold uppercase tracking-[0.14em] text-[#E5A93C]">
            {isAr ? "نقاط التركيز" : "Focus Points"}
          </h2>
          {!livePricingLoaded && (
            <span className="text-[10px] font-semibold text-[#6B7280]">
              {isAr ? "أسعار افتراضية للمعاينة" : "Preview defaults"}
            </span>
          )}
        </div>

        <div className="grid gap-3 md:grid-cols-3">
          {pointsPackages.map((pkg, idx) => {
            const row = getPackagePrice(settings.pricing_config, pkg.id);
            const ptsAmount = Math.max(
              0,
              Math.floor(row.points ?? pkg.pointsAmount ?? 0)
            );
            const isMiddle = idx === 1;
            const configuredInLive = Boolean(
              settings.pricing_config?.[pkg.id] &&
                (settings.pricing_config[pkg.id].points ?? 0) > 0 &&
                (currency === "EGP"
                  ? settings.pricing_config[pkg.id].egp > 0
                  : settings.pricing_config[pkg.id].usd > 0)
            );
            const packReady = ptsAmount > 0 && row.egp > 0 && row.usd > 0;

            return (
              <div
                key={pkg.id}
                className={`flex flex-col justify-between rounded-2xl border bg-[#16181D] p-4 ${
                  isMiddle ? "border-[#E5A93C]/65" : "border-[#262A33]"
                }`}
              >
                <div className="flex flex-col items-center text-center">
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-[#F4F5F7]">
                      {isAr ? pkg.nameAr : pkg.nameEn}
                    </span>
                    {isMiddle && (
                      <span className="rounded-full border border-[#E5A93C]/45 bg-[#E5A93C]/10 px-2 py-0.5 text-[9px] font-bold text-[#E5A93C]">
                        {isAr ? "الموصى بها" : "Recommended"}
                      </span>
                    )}
                  </div>

                  <div className="my-3 flex h-14 items-center justify-center rounded-xl border border-[#262A33] bg-[#0E0F12] px-6">
                    <PointsPackArt level={(idx + 1) as 1 | 2 | 3} />
                  </div>

                  <p
                    dir="ltr"
                    className="inline-flex items-center gap-1.5 font-mono text-lg font-extrabold text-[#E5A93C]"
                  >
                    <Coins className="h-4 w-4 shrink-0" />
                    <span>{ptsAmount.toLocaleString()}</span>
                  </p>
                  <p className="text-[11px] font-semibold text-[#9CA3AF]">
                    {isAr ? "نقطة تركيز" : "Focus Points"}
                  </p>

                  <p
                    dir="ltr"
                    className="mt-2 font-mono text-xl font-extrabold text-[#F4F5F7]"
                  >
                    {formatMoney(row.egp, row.usd)}
                  </p>
                </div>

                <button
                  type="button"
                  disabled={!settings.is_store_open || !packReady || !isOnline}
                  onClick={() => onBuy(pkg)}
                  className={`mt-4 h-10 w-full rounded-xl text-xs font-extrabold transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45 ${
                    isMiddle
                      ? "bg-[#E5A93C] text-[#0E0F12]"
                      : "border border-[#262A33] bg-[#1D2028] text-[#F4F5F7] hover:border-[#E5A93C]/60"
                  }`}
                >
                  {configuredInLive || !livePricingLoaded
                    ? tp.buyBtn
                    : isAr
                    ? "غير متاح حالياً"
                    : "Unavailable"}
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Section 3: 3★ Jackpot Crates (3 compact cards reusing SeasonCrateArt) */}
      <section className="space-y-3">
        <h2 className="text-xs font-extrabold uppercase tracking-[0.14em] text-[#E5A93C]">
          {isAr ? "صناديق 3★ جاكبوت" : "3★ Jackpot Crates"}
        </h2>

        <div className="grid gap-3 md:grid-cols-3">
          {cratePackages.map((pkg) => {
            const row = getPackagePrice(settings.pricing_config, pkg.id);
            const isMega = pkg.star3Crates === 100;
            return (
              <div
                key={pkg.id}
                className={`flex flex-col justify-between rounded-2xl border bg-[#16181D] p-4 ${
                  isMega ? "border-[#E5A93C]/65" : "border-[#262A33]"
                }`}
              >
                <div className="flex items-center gap-3.5">
                  <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border border-[#262A33] bg-[#0E0F12]">
                    <SeasonCrateArt variant="jackpot" className="h-12 w-12" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p
                      dir="ltr"
                      className="text-start font-mono text-sm font-extrabold text-[#E5A93C]"
                    >
                      {pkg.star3Crates}× 3★
                    </p>
                    <h3 className="truncate text-xs font-bold text-[#F4F5F7]">
                      {isAr ? "صناديق جاكبوت" : "Jackpot Crates"}
                    </h3>
                    <p
                      dir="ltr"
                      className="mt-1 text-start font-mono text-lg font-extrabold text-[#F4F5F7]"
                    >
                      {formatMoney(row.egp, row.usd)}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={!settings.is_store_open || !isOnline}
                  onClick={() => onBuy(pkg)}
                  className={`mt-4 h-10 w-full rounded-xl text-xs font-extrabold transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45 ${
                    isMega
                      ? "bg-[#E5A93C] text-[#0E0F12]"
                      : "border border-[#262A33] bg-[#1D2028] text-[#F4F5F7] hover:border-[#E5A93C]/60"
                  }`}
                >
                  {tp.buyBtn}
                </button>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
