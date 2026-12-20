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
  Sparkles,
  User,
  UserPlus,
  X,
} from "lucide-react";
import { translateAuthError } from "@/lib/i18n";
import { useAuth } from "@/store/useAuthStore";
import { useLanguage } from "@/store/useLanguageStore";

export function AuthModal() {
  const { lang, dir, t } = useLanguage();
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
      className="safe-modal-pad fixed inset-0 z-[100] flex h-[100dvh] w-screen items-center justify-center bg-slate-950/85 backdrop-blur-md sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Levelia Focus Account"
      dir={dir}
    >
      <div className="rpg-panel animate-float-in relative flex max-h-[90dvh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-sky-400/35 shadow-[0_0_60px_-15px_rgba(56,189,248,0.45)]">
        {/* Glow strip */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-sky-400/70 to-transparent" />

        {/* Header */}
        <div className="flex items-start justify-between px-6 pt-6 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-sky-400/50 bg-gradient-to-br from-sky-500/25 via-indigo-500/20 to-purple-500/25 shadow-[0_0_20px_-4px_rgba(56,189,248,0.5)]">
              <Sparkles className="h-5 w-5 text-sky-300" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold tracking-tight text-slate-100">
                Levelia Focus
              </h2>
              <p className="flex items-center gap-1 text-xs text-slate-400">
                <Cloud className="h-3.5 w-3.5 text-sky-400" />
                {t.auth.cloudSubtitle}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={closeAuthModal}
            aria-label={t.auth.closeAria}
            className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-800 hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="mx-6 grid grid-cols-2 rounded-xl border border-slate-700/80 bg-slate-950/75 p-1">
          <button
            type="button"
            onClick={() => {
              setTab("signin");
              setError(null);
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition ${
              tab === "signin"
                ? "bg-sky-500/20 text-sky-200 ring-1 ring-sky-400/45"
                : "text-slate-400 hover:text-slate-200"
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
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition ${
              tab === "signup"
                ? "bg-purple-500/20 text-purple-200 ring-1 ring-purple-400/45"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <UserPlus className="h-3.5 w-3.5" />
            {t.auth.signUp}
          </button>
        </div>

        {/* Form Body */}
        <div className="flex-1 overflow-y-auto px-6 pt-5 pb-6">
          {!isSupabaseConfigured ? (
            <div className="rounded-xl border border-amber-400/45 bg-amber-500/10 p-4 text-xs text-amber-200">
              <p className="font-bold">{t.auth.envMissingTitle}</p>
              <p className="mt-1 text-amber-200/80">{t.auth.envMissingBody}</p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div>
                <label
                  htmlFor="auth-username"
                  className="mb-1.5 block text-xs font-semibold text-slate-300"
                >
                  {t.auth.username}
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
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
                    className="w-full rounded-xl border border-slate-700/80 bg-slate-950/80 py-2.5 ps-9 pe-3 text-start text-sm text-slate-100 placeholder:text-slate-600 outline-none transition focus:border-sky-400/70 focus:ring-2 focus:ring-sky-500/20"
                  />
                </div>
                <p className="mt-1 text-[10px] text-slate-500">
                  {t.auth.usernameHint}
                </p>
              </div>

              <div>
                <label
                  htmlFor="auth-password"
                  className="mb-1.5 block text-xs font-semibold text-slate-300"
                >
                  {t.auth.password}
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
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
                    className="w-full rounded-xl border border-slate-700/80 bg-slate-950/80 py-2.5 ps-9 pe-3 text-start text-sm text-slate-100 placeholder:text-slate-600 outline-none transition focus:border-sky-400/70 focus:ring-2 focus:ring-sky-500/20"
                  />
                </div>
              </div>

              {error && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-400/50 bg-rose-500/10 p-3 text-xs text-rose-200">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                  <span className="leading-relaxed">{error}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-400 to-cyan-300 py-2.5 text-sm font-bold text-slate-950 shadow-[0_0_24px_-4px_rgba(56,189,248,0.65)] transition hover:from-sky-300 hover:to-cyan-200 disabled:cursor-not-allowed disabled:opacity-60"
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
          <div className="my-4 flex items-center gap-3 text-[10px] uppercase tracking-widest text-slate-600">
            <span className="h-px flex-1 bg-slate-800" />
            {t.common.or}
            <span className="h-px flex-1 bg-slate-800" />
          </div>

          <button
            type="button"
            onClick={continueAsGuest}
            className="w-full rounded-xl border border-slate-700/80 bg-slate-900/70 py-2.5 text-xs font-semibold text-slate-300 transition hover:border-slate-500 hover:text-slate-100"
          >
            {t.auth.continueGuest}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
