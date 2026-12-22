"use client";

import { useEffect, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import {
  AlertCircle,
  Cloud,
  Loader2,
  Lock,
  LogIn,
  ShieldCheck,
  User,
  UserPlus,
  X,
} from "lucide-react";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { translateAuthError } from "@/lib/i18n";
import { useAuth } from "@/store/useAuthStore";
import { useLanguage } from "@/store/useLanguageStore";

export function AuthModal() {
  const { lang, dir, t } = useLanguage();
  const isOnline = useOnlineStatus();
  const {
    isAuthModalOpen,
    authModalTab,
    isSupabaseConfigured,
    signIn,
    signUp,
    continueAsGuest,
    closeAuthModal,
  } = useAuth();

  const [tab, setTab] = useState<"signin" | "signup">(authModalTab);
  const [prevModalKey, setPrevModalKey] = useState<string>("");
  const currentModalKey = `${isAuthModalOpen}-${authModalTab}`;
  if (currentModalKey !== prevModalKey) {
    setPrevModalKey(currentModalKey);
    if (isAuthModalOpen) {
      setTab(authModalTab);
    }
  }

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isAuthModalOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isAuthModalOpen]);

  if (!isAuthModalOpen || typeof document === "undefined") return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const result =
        tab === "signin"
          ? await signIn(username, password)
          : await signUp(username, password);
      if (!result.ok) {
        setError(translateAuthError(result.error ?? t.auth.authFailed, lang));
      } else {
        setPassword("");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <div
      className="safe-modal-pad fixed inset-0 z-[100] flex h-[100dvh] w-screen items-center justify-center bg-[#0E0F12]/90 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Levelia Focus Account"
      dir={dir}
    >
      <div className="animate-float-in relative flex max-h-[90dvh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-[#262A33] bg-[#16181D] shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between px-6 pb-4 pt-6">
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/levelia-focus.svg"
              alt="Levelia Focus"
              className="h-9 w-auto shrink-0"
            />
            <div>
              <h2 className="text-base font-extrabold tracking-tight text-[#F4F5F7]">
                Levelia{" "}
                <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#E5A93C]">
                  FOCUS
                </span>
              </h2>
              <p className="mt-0.5 flex items-center gap-1 text-xs text-[#9CA3AF]">
                <Cloud className="h-3.5 w-3.5 text-[#E5A93C]" />
                {t.auth.cloudSubtitle}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={closeAuthModal}
            aria-label={t.auth.closeAria}
            className="flex h-8 w-8 items-center justify-center rounded-full border border-[#262A33] bg-[#0E0F12] text-[#9CA3AF] transition-colors hover:text-[#F4F5F7]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="mx-6 grid grid-cols-2 gap-1 rounded-xl border border-[#262A33] bg-[#0E0F12] p-1">
          <button
            type="button"
            onClick={() => {
              setTab("signin");
              setError(null);
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition-colors ${
              tab === "signin"
                ? "bg-[#E5A93C] text-[#0E0F12]"
                : "text-[#9CA3AF] hover:text-[#F4F5F7]"
            }`}
          >
            <LogIn className="h-3.5 w-3.5 rtl:rotate-180" />
            {t.auth.signIn}
          </button>
          <button
            type="button"
            onClick={() => {
              setTab("signup");
              setError(null);
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition-colors ${
              tab === "signup"
                ? "bg-[#E5A93C] text-[#0E0F12]"
                : "text-[#9CA3AF] hover:text-[#F4F5F7]"
            }`}
          >
            <UserPlus className="h-3.5 w-3.5" />
            {t.auth.signUp}
          </button>
        </div>

        {/* Form Body */}
        <div className="flex-1 overflow-y-auto px-6 pb-6 pt-5">
          {!isSupabaseConfigured ? (
            <div className="rounded-xl border border-[#E5A93C]/40 bg-[#E5A93C]/10 p-4 text-xs text-[#E5A93C]">
              <p className="font-bold">{t.auth.envMissingTitle}</p>
              <p className="mt-1 opacity-85">{t.auth.envMissingBody}</p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div>
                <label
                  htmlFor="auth-username"
                  className="mb-1.5 block text-xs font-semibold text-[#F4F5F7]"
                >
                  {t.auth.username}
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B7280]" />
                  <input
                    id="auth-username"
                    type="text"
                    autoComplete="username"
                    required
                    maxLength={20}
                    dir="ltr"
                    value={username}
                    onChange={(e) => {
                      setUsername(e.target.value);
                      setError(null);
                    }}
                    placeholder={t.auth.usernamePlaceholder}
                    className="w-full rounded-xl border border-[#262A33] bg-[#0E0F12] py-2.5 pe-3 ps-9 text-start text-sm text-[#F4F5F7] placeholder:text-[#6B7280] outline-none transition-colors focus:border-[#E5A93C]"
                  />
                </div>
                <p className="mt-1 text-[10px] text-[#6B7280]">
                  {t.auth.usernameHint}
                </p>
              </div>

              <div>
                <label
                  htmlFor="auth-password"
                  className="mb-1.5 block text-xs font-semibold text-[#F4F5F7]"
                >
                  {t.auth.password}
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B7280]" />
                  <input
                    id="auth-password"
                    type="password"
                    autoComplete={
                      tab === "signin" ? "current-password" : "new-password"
                    }
                    required
                    minLength={6}
                    dir="ltr"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      setError(null);
                    }}
                    placeholder={t.auth.passwordPlaceholder}
                    className="w-full rounded-xl border border-[#262A33] bg-[#0E0F12] py-2.5 pe-3 ps-9 text-start text-sm text-[#F4F5F7] placeholder:text-[#6B7280] outline-none transition-colors focus:border-[#E5A93C]"
                  />
                </div>
              </div>

              {!isOnline && (
                <div className="flex items-start gap-2 rounded-xl border border-[#E5A93C]/40 bg-[#0E0F12] p-3 text-xs text-[#E5A93C]">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span className="leading-relaxed">
                    {translateAuthError("OFFLINE_AUTH_REQUIRED", lang)}
                  </span>
                </div>
              )}

              {error && (
                <div className="flex items-start gap-2 rounded-xl border border-[#EF4444]/40 bg-[#EF4444]/10 p-3 text-xs text-rose-200">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#EF4444]" />
                  <span className="leading-relaxed">{error}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting || !isOnline}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#E5A93C] text-sm font-extrabold text-[#0E0F12] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {tab === "signin" ? t.auth.signingIn : t.auth.creatingAccount}
                  </>
                ) : tab === "signin" ? (
                  <>
                    <LogIn className="h-4 w-4 rtl:rotate-180" />
                    {t.auth.signInAndSync}
                  </>
                ) : (
                  <>
                    <ShieldCheck className="h-4 w-4" />
                    {t.auth.createHeroAccount}
                  </>
                )}
              </button>
            </form>
          )}

          {/* Divider + Guest Option */}
          <div className="my-4 flex items-center gap-3 text-[10px] uppercase tracking-widest text-[#6B7280]">
            <span className="h-px flex-1 bg-[#262A33]" />
            {t.common.or}
            <span className="h-px flex-1 bg-[#262A33]" />
          </div>

          <button
            type="button"
            onClick={continueAsGuest}
            className="h-10 w-full rounded-xl border border-[#262A33] bg-[#0E0F12] text-xs font-semibold text-[#9CA3AF] transition-colors hover:border-[#6B7280] hover:text-[#F4F5F7]"
          >
            {t.auth.continueGuest}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
