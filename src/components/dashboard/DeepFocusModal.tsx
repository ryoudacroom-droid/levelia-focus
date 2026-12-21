"use client";

import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertTriangle,
  Bell,
  Check,
  CheckCircle2,
  Globe,
  Info,
  Plus,
  Shield,
  Smartphone,
  X,
} from "lucide-react";
import {
  getNativeDeepFocusPermissions,
  isNativeAndroid,
  openNativePermission,
  type DeepFocusPermissionStatus,
} from "@/lib/deep-focus-plugin";
import {
  COMMON_ANDROID_APP_PRESETS,
  COMMON_BLOCKED_DOMAIN_PRESETS,
  normalizeDomain,
} from "@/lib/timer-persistence";
import { useLanguage } from "@/store/useLanguageStore";
import type { DeepFocusConfig } from "@/types/game";

interface DeepFocusModalProps {
  open: boolean;
  onClose: () => void;
  config: DeepFocusConfig;
  onChangeConfig: (next: DeepFocusConfig) => void;
}

export function DeepFocusModal({
  open,
  onClose,
  config,
  onChangeConfig,
}: DeepFocusModalProps) {
  const { isAr } = useLanguage();
  const [domainInput, setDomainInput] = useState("");
  const [packageInput, setPackageInput] = useState("");
  const [domainError, setDomainError] = useState<string | null>(null);
  const [nativePerms, setNativePerms] =
    useState<DeepFocusPermissionStatus | null>(null);
  const [webNotifPerm, setWebNotifPerm] = useState<
    NotificationPermission | "unsupported"
  >("unsupported");

  const isAndroid = isNativeAndroid();

  const refreshPermissions = useCallback(async () => {
    if (isAndroid) {
      const status = await getNativeDeepFocusPermissions();
      setNativePerms(status);
      return;
    }
    if (typeof window !== "undefined" && "Notification" in window) {
      setWebNotifPerm(Notification.permission);
    } else {
      setWebNotifPerm("unsupported");
    }
  }, [isAndroid]);

  useEffect(() => {
    if (!open) return;
    void refreshPermissions();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    const onFocus = () => {
      void refreshPermissions();
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("focus", onFocus);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("focus", onFocus);
    };
  }, [open, onClose, refreshPermissions]);

  if (!open || typeof document === "undefined") return null;

  const commit = (partial: Partial<DeepFocusConfig>) => {
    onChangeConfig({
      ...config,
      ...partial,
      updatedAt: Date.now(),
    });
  };

  const addDomain = (raw: string) => {
    const normalized = normalizeDomain(raw);
    if (!normalized) {
      setDomainError(
        isAr
          ? "أدخل نطاقاً صحيحاً مثل youtube.com"
          : "Enter a valid domain like youtube.com"
      );
      return;
    }
    setDomainError(null);
    if (!config.blockedDomains.includes(normalized)) {
      commit({ blockedDomains: [...config.blockedDomains, normalized] });
    }
    setDomainInput("");
  };

  const removeDomain = (domain: string) => {
    commit({
      blockedDomains: config.blockedDomains.filter((d) => d !== domain),
    });
  };

  const togglePresetDomain = (domain: string) => {
    if (config.blockedDomains.includes(domain)) removeDomain(domain);
    else commit({ blockedDomains: [...config.blockedDomains, domain] });
  };

  const addPackage = (raw: string) => {
    const pkg = raw.trim();
    if (!pkg || !pkg.includes(".") || /\s/.test(pkg)) return;
    if (!config.blockedPackages.includes(pkg)) {
      commit({ blockedPackages: [...config.blockedPackages, pkg] });
    }
    setPackageInput("");
  };

  const togglePackage = (pkg: string) => {
    if (config.blockedPackages.includes(pkg)) {
      commit({
        blockedPackages: config.blockedPackages.filter((p) => p !== pkg),
      });
    } else {
      commit({ blockedPackages: [...config.blockedPackages, pkg] });
    }
  };

  const requestWebNotifications = async () => {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    try {
      const res = await Notification.requestPermission();
      setWebNotifPerm(res);
    } catch {
      // Ignore
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-end justify-center bg-[#0E0F12]/92 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={isAr ? "وضع التركيز العميق" : "Deep Focus Settings"}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl border border-[#262A33] bg-[#16181D] pb-[env(safe-area-inset-bottom)] sm:rounded-2xl sm:pb-0">
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-[#262A33] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-[#E5A93C]" />
            <h2 className="text-sm font-extrabold text-[#F4F5F7]">
              {isAr ? "وضع التركيز العميق" : "Deep Focus"}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isAr ? "إغلاق" : "Close"}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#262A33] bg-[#0E0F12] text-[#9CA3AF] hover:text-[#F4F5F7]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
          {/* Enable/Disable Toggle */}
          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-[#262A33] bg-[#0E0F12] p-3.5">
            <div>
              <p className="text-xs font-bold text-[#F4F5F7]">
                {isAr
                  ? "تفعيل التركيز العميق أثناء الجلسات"
                  : "Enable Deep Focus during Focus sessions"}
              </p>
              <p className="mt-0.5 text-[11px] text-[#9CA3AF]">
                {isAr
                  ? "تنبيه مهلة 30 ثانية عند فتح تطبيق أو موقع محظور (أو مغادرة التبويب على الويب)."
                  : "Triggers a 30-second grace alert on blocked apps/sites (or tab-leave on Web)."}
              </p>
            </div>
            <input
              type="checkbox"
              checked={config.enabled}
              onChange={(e) => commit({ enabled: e.target.checked })}
              className="h-4 w-4 shrink-0 accent-[#E5A93C]"
            />
          </label>

          {/* Platform Status Banner */}
          {!isAndroid ? (
            <div className="space-y-2.5 rounded-xl border border-[#262A33] bg-[#0E0F12] p-3.5 text-xs">
              <div className="flex items-start gap-2">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#E5A93C]" />
                <p className="leading-relaxed text-[#9CA3AF]">
                  {isAr
                    ? "على الويب: حظر التطبيقات والروابط الفردية يتطلب تطبيق أندرويد (أو إضافة متصفح)، وتُزامَن قائمتك تلقائياً إلى أندرويد. على الويب يتم تفعيل حماية مغادرة التبويب بمهلة 30 ثانية."
                    : "Web Mode: App-level & per-URL blocking requires the Android app (or an optional browser extension). Your blocklist syncs to Android automatically, while Web enforces 30-second tab-focus protection + alerts."}
                </p>
              </div>
              {webNotifPerm === "default" && (
                <button
                  type="button"
                  onClick={() => void requestWebNotifications()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5A93C]/50 bg-[#1D2028] px-3 py-1.5 text-[11px] font-bold text-[#E5A93C] hover:bg-[#E5A93C]/10"
                >
                  <Bell className="h-3.5 w-3.5" />
                  {isAr ? "تفعيل إشعارات المتصفح" : "Enable Browser Notifications"}
                </button>
              )}
              {webNotifPerm === "granted" && (
                <p className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#4ADE80]">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {isAr ? "إشعارات المتصفح مفعّلة" : "Browser notifications enabled"}
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-2 rounded-xl border border-[#262A33] bg-[#0E0F12] p-3.5">
              <p className="flex items-center gap-1.5 text-xs font-bold text-[#F4F5F7]">
                <Smartphone className="h-3.5 w-3.5 text-[#E5A93C]" />
                {isAr ? "صلاحيات تطبيق أندرويد" : "Android Deep Focus Permissions"}
              </p>
              {(
                [
                  {
                    key: "usageAccess" as const,
                    label: isAr ? "إمكانية الوصول للاستخدام (Usage Access)" : "Usage Access",
                    desc: isAr ? "لمعرفة التطبيق المفتوح حالياً" : "Detects foreground blocked apps",
                    ok: Boolean(nativePerms?.usageAccess),
                  },
                  {
                    key: "overlay" as const,
                    label: isAr ? "الظهور فوق التطبيقات" : "Draw Over Other Apps",
                    desc: isAr ? "لعرض عدّاد 30 ثانية التحذيري" : "Shows the 30s countdown overlay",
                    ok: Boolean(nativePerms?.overlay),
                  },
                  {
                    key: "notifications" as const,
                    label: isAr ? "الإشعارات" : "Notifications",
                    desc: isAr ? "لتنبيهات العودة العاجلة" : "High-priority return alerts",
                    ok: Boolean(nativePerms?.notifications),
                  },
                  {
                    key: "accessibility" as const,
                    label: isAr
                      ? "خدمة تسهيل الاستخدام (اختياري للمواقع)"
                      : "Accessibility Service (Optional for URLs)",
                    desc: isAr
                      ? "لقراءة رابط المتصفح وحظر المواقع المحددة"
                      : "Matches blocked website domains in browsers",
                    ok: Boolean(nativePerms?.accessibility),
                  },
                ]
              ).map((perm) => (
                <div
                  key={perm.key}
                  className="flex items-center justify-between gap-2 rounded-lg border border-[#262A33] bg-[#16181D] px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-[#F4F5F7]">{perm.label}</p>
                    <p className="truncate text-[10px] text-[#6B7280]">{perm.desc}</p>
                  </div>
                  {perm.ok ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#4ADE80]/15 px-2 py-0.5 text-[10px] font-bold text-[#4ADE80]">
                      <Check className="h-3 w-3" />
                      {isAr ? "ممنوحة" : "Granted"}
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void openNativePermission(perm.key)}
                      className="shrink-0 rounded-lg bg-[#E5A93C] px-2.5 py-1 text-[10px] font-bold text-[#0E0F12]"
                    >
                      {isAr ? "منح" : "Grant"}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Core Rule Reassurance */}
          <p className="rounded-lg border border-[#262A33] bg-[#0E0F12] px-3 py-2 text-[11px] font-medium text-[#4ADE80]">
            {isAr
              ? "أي تطبيق أو موقع غير موجود في القائمة لن يوقف المؤقت ولن يعرض تحذيراً."
              : "Apps and websites NOT on this list will never pause your timer or trigger a warning."}
          </p>

          {/* Blocked Website Domains */}
          <div className="space-y-2.5 rounded-xl border border-[#262A33] bg-[#0E0F12] p-3.5">
            <p className="flex items-center gap-1.5 text-xs font-bold text-[#F4F5F7]">
              <Globe className="h-3.5 w-3.5 text-[#E5A93C]" />
              {isAr ? "المواقع المحظورة" : "Blocked Websites"}
            </p>
            <div className="flex gap-2">
              <input
                type="text"
                dir="ltr"
                value={domainInput}
                onChange={(e) => {
                  setDomainInput(e.target.value);
                  if (domainError) setDomainError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") addDomain(domainInput);
                }}
                placeholder="youtube.com"
                className="min-w-0 flex-1 rounded-lg border border-[#262A33] bg-[#16181D] px-3 py-2 font-mono text-xs text-[#F4F5F7] placeholder:text-[#6B7280] focus:border-[#E5A93C] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => addDomain(domainInput)}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#E5A93C] px-3 py-2 text-xs font-bold text-[#0E0F12]"
              >
                <Plus className="h-3.5 w-3.5" />
                {isAr ? "إضافة" : "Add"}
              </button>
            </div>
            {domainError && (
              <p className="text-[11px] font-medium text-[#EF4444]">{domainError}</p>
            )}
            <div className="flex flex-wrap gap-1.5">
              {COMMON_BLOCKED_DOMAIN_PRESETS.map((d) => {
                const active = config.blockedDomains.includes(d);
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => togglePresetDomain(d)}
                    dir="ltr"
                    className={`rounded-full border px-2.5 py-1 font-mono text-[10px] font-semibold transition-colors ${
                      active
                        ? "border-[#E5A93C] bg-[#E5A93C]/15 text-[#E5A93C]"
                        : "border-[#262A33] bg-[#16181D] text-[#9CA3AF] hover:text-[#F4F5F7]"
                    }`}
                  >
                    {d}
                  </button>
                );
              })}
            </div>
            {config.blockedDomains.length > 0 && (
              <div className="flex flex-wrap gap-1.5 border-t border-[#262A33] pt-2">
                {config.blockedDomains.map((d) => (
                  <span
                    key={d}
                    dir="ltr"
                    className="inline-flex items-center gap-1 rounded-lg border border-[#262A33] bg-[#16181D] px-2 py-1 font-mono text-[11px] text-[#F4F5F7]"
                  >
                    {d}
                    <button
                      type="button"
                      onClick={() => removeDomain(d)}
                      aria-label={`Remove ${d}`}
                      className="text-[#6B7280] hover:text-[#EF4444]"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Blocked Android Apps */}
          <div className="space-y-2.5 rounded-xl border border-[#262A33] bg-[#0E0F12] p-3.5">
            <p className="flex items-center gap-1.5 text-xs font-bold text-[#F4F5F7]">
              <Smartphone className="h-3.5 w-3.5 text-[#E5A93C]" />
              {isAr ? "تطبيقات أندرويد المحظورة" : "Blocked Android Apps"}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {COMMON_ANDROID_APP_PRESETS.map((app) => {
                const active = config.blockedPackages.includes(app.packageName);
                return (
                  <button
                    key={app.packageName}
                    type="button"
                    onClick={() => togglePackage(app.packageName)}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      active
                        ? "border-[#E5A93C] bg-[#E5A93C]/15 text-[#E5A93C]"
                        : "border-[#262A33] bg-[#16181D] text-[#9CA3AF] hover:text-[#F4F5F7]"
                    }`}
                  >
                    {isAr ? app.labelAr : app.labelEn}
                  </button>
                );
              })}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                dir="ltr"
                value={packageInput}
                onChange={(e) => setPackageInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") addPackage(packageInput);
                }}
                placeholder="com.example.app"
                className="min-w-0 flex-1 rounded-lg border border-[#262A33] bg-[#16181D] px-3 py-2 font-mono text-xs text-[#F4F5F7] placeholder:text-[#6B7280] focus:border-[#E5A93C] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => addPackage(packageInput)}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#262A33] bg-[#1D2028] px-3 py-2 text-xs font-bold text-[#F4F5F7] hover:border-[#E5A93C]"
              >
                <Plus className="h-3.5 w-3.5" />
                {isAr ? "إضافة" : "Add"}
              </button>
            </div>
            {config.blockedPackages.length > 0 && (
              <div className="flex flex-wrap gap-1.5 border-t border-[#262A33] pt-2">
                {config.blockedPackages.map((pkg) => (
                  <span
                    key={pkg}
                    dir="ltr"
                    className="inline-flex items-center gap-1 rounded-lg border border-[#262A33] bg-[#16181D] px-2 py-1 font-mono text-[10px] text-[#9CA3AF]"
                  >
                    {pkg}
                    <button
                      type="button"
                      onClick={() => togglePackage(pkg)}
                      aria-label={`Remove ${pkg}`}
                      className="text-[#6B7280] hover:text-[#EF4444]"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex shrink-0 justify-end border-t border-[#262A33] bg-[#16181D] px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-[#E5A93C] px-5 py-2 text-xs font-extrabold text-[#0E0F12]"
          >
            {isAr ? "تم" : "Done"}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

interface DeepFocusReturnModalProps {
  open: boolean;
  awaySeconds: number;
  violations: number;
  onContinue: () => void;
  onReset: () => void;
}

export function DeepFocusReturnModal({
  open,
  awaySeconds,
  violations,
  onContinue,
  onReset,
}: DeepFocusReturnModalProps) {
  const { isAr } = useLanguage();
  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[105] flex items-center justify-center bg-[#0E0F12]/92 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={isAr ? "انقطع التركيز العميق" : "Deep Focus Interrupted"}
    >
      <div className="w-full max-w-sm space-y-4 rounded-2xl border border-[#EF4444]/50 bg-[#16181D] p-5 text-center">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full border border-[#EF4444]/40 bg-[#EF4444]/10 text-[#EF4444]">
          <AlertTriangle className="h-5 w-5" />
        </div>
        <div>
          <h3 className="text-base font-extrabold text-[#F4F5F7]">
            {isAr ? "تم رصد مغادرة التركيز العميق" : "Deep Focus Break Detected"}
          </h3>
          <p className="mt-1.5 text-xs leading-relaxed text-[#9CA3AF]">
            {isAr
              ? `غادرت التبويب لمدة ${awaySeconds} ثانية (تجاوزت مهلة 30 ثانية). إجمالي المخالفات في هذه الجلسة: ${violations}.`
              : `You were away for ${awaySeconds}s (past the 30-second grace window). Total breaks this session: ${violations}.`}
          </p>
        </div>
        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={onContinue}
            className="w-full rounded-xl bg-[#E5A93C] py-2.5 text-xs font-extrabold text-[#0E0F12]"
          >
            {isAr ? "متابعة الجلسة" : "Continue Session"}
          </button>
          <button
            type="button"
            onClick={onReset}
            className="w-full rounded-xl border border-[#262A33] bg-[#0E0F12] py-2.5 text-xs font-semibold text-[#9CA3AF] hover:text-[#F4F5F7]"
          >
            {isAr ? "إعادة بدء الجلسة" : "Reset Session"}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
