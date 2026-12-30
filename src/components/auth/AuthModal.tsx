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
import { EMAIL_REDIRECT_URL } from "@/lib/email-verification";
import { hasMeaningfulLocalProgress } from "@/lib/storage";
import { useGameStore } from "@/store/useGameStore";
import { useStudyHub } from "@/store/useStudyHubStore";
import { supabase } from "@/lib/supabase";
import { journeyCopy, translateAuthError } from "@/lib/i18n";
import { useAuth } from "@/store/useAuthStore";
import { useLanguage } from "@/store/useLanguageStore";
import "./auth.css";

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
    syncEmailVerificationStatus,
    verifyEmailOtp,
  } = useAuth();

  const [tab, setTab] = useState<"signin" | "signup">(authModalTab);
  const [prevModalKey, setPrevModalKey] = useState<string>("");
  const currentModalKey = `${isAuthModalOpen}-${authModalTab}`;
  const { state } = useGameStore(),
    { hubState } = useStudyHub();
  const c = journeyCopy[lang];
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pendingSignupEmail, setPendingSignupEmail] = useState("");
  const [pendingSignupPassword, setPendingSignupPassword] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [otpError, setOtpError] = useState("");
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [checkingConfirm, setCheckingConfirm] = useState(false);
  const [confirmNotice, setConfirmNotice] = useState("");
  const [cooldown, setCooldown] = useState(0);
  useEffect(() => {
    if (cooldown < 1) return;
    const id = setTimeout(() => setCooldown(cooldown - 1), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);
  const [submitting, setSubmitting] = useState(false);

  const resetPendingSignup = () => {
    setPendingSignupEmail("");
    setPendingSignupPassword("");
    setOtpCode("");
    setOtpError("");
    setConfirmNotice("");
  };

  if (currentModalKey !== prevModalKey) {
    setPrevModalKey(currentModalKey);
    if (isAuthModalOpen) {
      setTab(authModalTab);
    } else {
      resetPendingSignup();
      setPassword("");
    }
  }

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
    if (
      tab === "signin" &&
      hasMeaningfulLocalProgress(state, hubState) &&
      !window.confirm(c.conflict)
    )
      return;
    setSubmitting(true);
    try {
      const result =
        tab === "signin"
          ? await signIn(username, password)
          : await signUp(username, password, email);
      if (!result.ok) {
        if (result.error === c.verify) {
          setPendingSignupEmail(email.trim().toLowerCase());
          setPendingSignupPassword(password);
          setPassword("");
          setOtpCode("");
          setOtpError("");
          setConfirmNotice("");
          setCooldown(60);
          setError(null);
          return;
        }
        setError(
          translateAuthError(result.error ?? t.auth.authFailed, lang),
        );
      } else {
        setPassword("");
        resetPendingSignup();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckSignupConfirmed = async () => {
    if (checkingConfirm || verifyingOtp || !pendingSignupEmail) return;
    setCheckingConfirm(true);
    setConfirmNotice("");
    setOtpError("");
    try {
      const syncRes = await syncEmailVerificationStatus({
        force: true,
        reason: "manual_check",
      });
      if (syncRes.ok && syncRes.verified) {
        resetPendingSignup();
        return;
      }
      if (syncRes.offline) {
        setConfirmNotice(c.offlineVerify);
        return;
      }
      if (pendingSignupPassword) {
        const loginRes = await signIn(
          pendingSignupEmail,
          pendingSignupPassword,
        );
        if (loginRes.ok) {
          resetPendingSignup();
          return;
        }
        if (loginRes.error === "OFFLINE_AUTH_REQUIRED") {
          setConfirmNotice(c.offlineVerify);
          return;
        }
      }
      setConfirmNotice(c.notConfirmedYet);
    } finally {
      setCheckingConfirm(false);
    }
  };

  const handleVerifySignupOtp = async (e: FormEvent) => {
    e.preventDefault();
    if (verifyingOtp || checkingConfirm || !pendingSignupEmail) return;
    setVerifyingOtp(true);
    setOtpError("");
    setConfirmNotice("");
    try {
      const res = await verifyEmailOtp({
        email: pendingSignupEmail,
        token: otpCode,
        flow: "signup",
      });
      if (!res.ok) {
        if (res.errorCode === "invalid_code_format") {
          setOtpError(c.otpInvalidFormat);
        } else if (res.errorCode === "invalid_or_expired") {
          setOtpError(c.otpInvalidOrExpired);
        } else if (res.errorCode === "offline") {
          setOtpError(c.offlineVerify);
        } else {
          setOtpError(c.failed);
        }
        return;
      }
      resetPendingSignup();
    } finally {
      setVerifyingOtp(false);
    }
  };

  return createPortal(
    <div
      className="oasis-auth safe-modal-pad fixed inset-0 z-[100] flex h-[100dvh] items-center justify-center"
      role="dialog"
      aria-modal="true"
      aria-label={tab === "signin" ? t.auth.signIn : t.auth.signUp}
      dir={dir}
    >
      <div className="auth-card animate-float-in relative flex max-h-full w-full max-w-md flex-col overflow-hidden">
        {/* Header */}
        <div className="auth-heading flex shrink-0 items-start justify-between gap-2">
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/levelia-focus.svg"
              alt="Levelia Focus"
              className="h-9 w-auto shrink-0"
            />
            <div>
              <h2 dir="ltr" className="text-xl font-extrabold tracking-tight">
                Levelia <span className="text-accent-primary">Focus</span>
              </h2>
              <p className="mt-0.5 flex items-center gap-1 text-xs text-text-secondary">
                <Cloud className="h-3.5 w-3.5 text-accent-primary" />
                {t.auth.cloudSubtitle}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={closeAuthModal}
            aria-label={t.auth.closeAria}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border-subtle bg-background text-text-secondary transition-colors hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="auth-modes grid shrink-0 grid-cols-2 gap-1 rounded-full bg-background p-1">
          <button
            type="button"
            aria-pressed={tab === "signin"}
            onClick={() => {
              setTab("signin");
              setError(null);
              resetPendingSignup();
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition-colors ${
              tab === "signin"
                ? "bg-accent-primary text-background"
                : "text-text-secondary hover:text-foreground"
            }`}
          >
            <LogIn className="h-3.5 w-3.5 rtl:rotate-180" />
            {t.auth.signIn}
          </button>
          <button
            type="button"
            aria-pressed={tab === "signup"}
            onClick={() => {
              setTab("signup");
              setError(null);
              resetPendingSignup();
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition-colors ${
              tab === "signup"
                ? "bg-accent-primary text-background"
                : "text-text-secondary hover:text-foreground"
            }`}
          >
            <UserPlus className="h-3.5 w-3.5" />
            {t.auth.signUp}
          </button>
        </div>

        {/* Form Body */}
        <div className="auth-body min-h-0 overflow-y-auto overscroll-contain">
          {!isSupabaseConfigured ? (
            <div className="rounded-xl border border-accent-primary/40 bg-accent-primary/10 p-4 text-xs text-accent-primary">
              <p className="font-bold">{t.auth.envMissingTitle}</p>
              <p className="mt-1 opacity-85">{t.auth.envMissingBody}</p>
            </div>
          ) : tab === "signup" && pendingSignupEmail ? (
            <div className="space-y-3.5 rounded-xl border border-accent-primary/40 bg-background p-4">
              <div className="space-y-1">
                <p className="text-sm font-bold text-accent-primary">
                  {c.verify}
                </p>
                <p className="text-xs text-text-secondary">
                  {c.pending}: <bdi dir="ltr">{pendingSignupEmail}</bdi>
                </p>
              </div>

              <button
                type="button"
                disabled={checkingConfirm || verifyingOtp || !isOnline}
                onClick={() => void handleCheckSignupConfirmed()}
                className="flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-border-subtle bg-surface-elevated text-xs font-bold text-foreground transition-colors hover:border-accent-primary/60 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {checkingConfirm ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    {c.checkingNow}
                  </>
                ) : (
                  c.checkNow
                )}
              </button>

              {confirmNotice && (
                <p
                  role="status"
                  className="rounded-lg border border-border-subtle bg-surface px-3 py-2 text-xs leading-relaxed text-text-secondary"
                >
                  {confirmNotice}
                </p>
              )}

              <form onSubmit={handleVerifySignupOtp} className="space-y-2.5">
                <label
                  htmlFor="signup-otp-code"
                  className="block text-xs font-semibold text-foreground"
                >
                  {c.otpLabel}
                </label>
                <input
                  id="signup-otp-code"
                  dir="ltr"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]*"
                  maxLength={6}
                  placeholder={c.otpPlaceholder}
                  value={otpCode}
                  onChange={(e) => {
                    setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6));
                    setOtpError("");
                  }}
                  className="w-full rounded-xl border border-border-subtle bg-surface px-3 py-2.5 text-center font-mono text-lg tracking-[0.35em] text-foreground placeholder:text-text-muted outline-none transition-colors focus:border-accent-primary"
                />
                <button
                  type="submit"
                  disabled={
                    verifyingOtp ||
                    checkingConfirm ||
                    !isOnline ||
                    otpCode.length !== 6
                  }
                  className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-accent-primary text-sm font-extrabold text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {verifyingOtp ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      {c.verifyingCode}
                    </>
                  ) : (
                    c.verifyCode
                  )}
                </button>
                {otpError && (
                  <p
                    role="alert"
                    className="rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-rose-200"
                  >
                    {otpError}
                  </p>
                )}
              </form>

              <div className="flex items-center justify-between pt-1 text-xs">
                <button
                  type="button"
                  className="font-semibold text-accent-primary disabled:opacity-50"
                  disabled={cooldown > 0 || !isOnline}
                  onClick={async () => {
                    setCooldown(60);
                    setConfirmNotice("");
                    const result = await supabase?.auth.resend({
                      type: "signup",
                      email: pendingSignupEmail,
                      options: { emailRedirectTo: EMAIL_REDIRECT_URL },
                    });
                    if (result?.error) setConfirmNotice(c.failed);
                    else setConfirmNotice(c.sent);
                  }}
                >
                  {c.resend} {cooldown || ""}
                </button>
                <button
                  type="button"
                  className="text-text-secondary hover:text-foreground"
                  onClick={resetPendingSignup}
                >
                  {c.back}
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div>
                <label
                  htmlFor="auth-username"
                  className="mb-1.5 block text-xs font-semibold text-foreground"
                >
                  {tab === "signin" ? c.identifier : t.auth.username}
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
                  <input
                    id="auth-username"
                    type="text"
                    autoComplete="username"
                    required
                    maxLength={tab === "signin" ? 254 : 20}
                    dir="ltr"
                    value={username}
                    onChange={(e) => {
                      setUsername(e.target.value);
                      setError(null);
                    }}
                    placeholder={t.auth.usernamePlaceholder}
                    className="w-full rounded-xl border border-border-subtle bg-background py-2.5 pe-3 ps-9 text-start text-sm text-foreground placeholder:text-text-muted outline-none transition-colors focus:border-accent-primary"
                  />
                </div>
                <p className="mt-1 text-xs text-text-muted">
                  {tab === "signup" ? t.auth.usernameHint : ""}
                </p>
              </div>

              {tab === "signup" && (
                <label className="block text-xs font-semibold">
                  {c.email}
                  <input
                    type="email"
                    dir="ltr"
                    className="mt-1.5 block w-full rounded-xl border border-border-subtle bg-background p-3"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                  <small className="mt-1 block text-text-secondary">{c.bonus}</small>
                </label>
              )}
              <div>
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-x-2">
                  <label htmlFor="auth-password" className="text-xs font-semibold">
                    {t.auth.password}
                  </label>
                  {tab === "signin" && (
                    <button
                      type="button"
                      className="text-xs font-semibold text-accent-primary hover:underline"
                      onClick={() => {
                        setError(c.neutral);
                        void supabase?.functions.invoke("account", {
                          body: { action: "reset", identifier: username },
                        });
                      }}
                    >
                      {c.forgot}
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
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
                    className="w-full rounded-xl border border-border-subtle bg-background py-2.5 pe-3 ps-9 text-start text-sm text-foreground placeholder:text-text-muted outline-none transition-colors focus:border-accent-primary"
                  />
                </div>
              </div>

              {!isOnline && (
                <div className="flex items-start gap-2 rounded-xl border border-accent-primary/40 bg-background p-3 text-xs text-accent-primary">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span className="leading-relaxed">
                    {translateAuthError("OFFLINE_AUTH_REQUIRED", lang)}
                  </span>
                </div>
              )}

              {error && (
                <div className="flex items-start gap-2 rounded-xl border border-danger/40 bg-danger/10 p-3 text-xs text-rose-200">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" />
                  <span className="leading-relaxed">{error}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting || !isOnline}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-accent-primary text-sm font-extrabold text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {tab === "signin"
                      ? t.auth.signingIn
                      : t.auth.creatingAccount}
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
          <div className="my-4 flex items-center gap-3 text-xs uppercase tracking-widest text-text-muted">
            <span className="h-px flex-1 bg-border-subtle" />
            {t.common.or}
            <span className="h-px flex-1 bg-border-subtle" />
          </div>

          <button
            type="button"
            onClick={continueAsGuest}
            className="h-10 w-full rounded-xl border border-border-subtle bg-background text-xs font-semibold text-text-secondary transition-colors hover:border-text-muted hover:text-foreground"
          >
            {t.auth.continueGuest}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
