"use client";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import {
  EMAIL_REDIRECT_URL,
  getPendingVerificationEmail,
  hasPendingEmailChange,
  isRealEmailVerified,
  isSyntheticEmail,
  needsVerificationSync,
} from "@/lib/email-verification";
import { journeyCopy } from "@/lib/i18n";
import { APP_VERSION } from "@/lib/app-version";
import { clearPendingPasswordRecoveryUid, supabase } from "@/lib/supabase";
import { useAuth } from "@/store/useAuthStore";
import { useGameStore } from "@/store/useGameStore";
import { useLanguage } from "@/store/useLanguageStore";
import {
  clearAllAccountStorage,
  clearCachedAuthUser,
  GUEST_MODE_KEY,
} from "@/lib/storage";
import { Sheet } from "../guide/Journey";

const BackupPanel=lazy(()=>import("../flashcards/BackupPanel"));

export function AccountSettings({
  exit,
  recovery = false,
  valid = false,
  prompt = false,
}: {
  exit: () => void;
  recovery?: boolean;
  valid?: boolean;
  prompt?: boolean;
}) {
  const {
    user,
    mode,
    triggerCloudReload,
    syncEmailVerificationStatus,
    verifyEmailOtp,
    isSyncingVerification,
  } = useAuth(),
    { lang, t } = useLanguage(),
    c = journeyCopy[lang];
  const { state, hydrateFromCloud } = useGameStore();
  const [email, setEmail] = useState(user?.new_email ?? ""),
    [submittedEmail, setSubmittedEmail] = useState(""),
    [otpCode, setOtpCode] = useState(""),
    [otpError, setOtpError] = useState(""),
    [checkFeedback, setCheckFeedback] = useState(""),
    [pw, password] = useState(""),
    [confirm, type] = useState(""),
    [msg, status] = useState(""),
    [busy, wait] = useState(false),
    [danger, show] = useState(false);
  const [backup,openBackup]=useState(false);
  const owner=mode==="guest"?"guest":mode==="authenticated"?user?.id:null;
  const [checked, reauth] = useState(false);
  const didInitialSyncRef = useRef(false);
  const key = "levelia_mail_" + user?.id;
  const [cooldown, setCooldown] = useState(() =>
    Math.max(
      0,
      Math.ceil((Number(localStorage.getItem(key)) - Date.now()) / 1000),
    ),
  );
  useEffect(() => {
    if (!cooldown) return;
    const id = setTimeout(() => setCooldown(cooldown - 1), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);
  useEffect(() => {
    if (didInitialSyncRef.current || !user || recovery) return;
    didInitialSyncRef.current = true;
    if (
      needsVerificationSync(
        user,
        Boolean(state.journey?.recoveryEmailRewardClaimed),
      )
    ) {
      void syncEmailVerificationStatus({ reason: "settings_open" });
    }
  }, [user, recovery, state.journey?.recoveryEmailRewardClaimed, syncEmailVerificationStatus]);
  const verified = isRealEmailVerified(user);
  const normalizedEmail = email.trim().toLowerCase();
  const isResend =
    Boolean(user?.new_email) &&
    user?.new_email?.toLowerCase() === normalizedEmail;
  const pendingTargetEmail = getPendingVerificationEmail(
    user,
    submittedEmail ||
      (normalizedEmail.includes("@") && !isSyntheticEmail(normalizedEmail)
        ? normalizedEmail
        : ""),
  );
  const showPendingVerificationPanel =
    !verified || hasPendingEmailChange(user) || Boolean(submittedEmail);
  const handleCheckNow = async () => {
    if (busy || isSyncingVerification || !user) return;
    wait(true);
    status("");
    setOtpError("");
    setCheckFeedback("");
    try {
      const res = await syncEmailVerificationStatus({
        force: true,
        reason: "manual_check",
      });
      if (res.offline) {
        setCheckFeedback(c.offlineVerify);
      } else if (res.verified && !res.pendingNewEmail) {
        setOtpCode("");
        setSubmittedEmail("");
        setCheckFeedback("");
        status(
          res.rewardClaimed ? c.verifiedAndClaimedTitle : c.verifiedToastTitle,
        );
      } else {
        setCheckFeedback(c.notConfirmedYet);
      }
    } finally {
      wait(false);
    }
  };
  const handleVerifyOtp = async () => {
    if (busy || isSyncingVerification || !pendingTargetEmail) return;
    wait(true);
    status("");
    setOtpError("");
    setCheckFeedback("");
    try {
      const res = await verifyEmailOtp({
        email: pendingTargetEmail,
        token: otpCode,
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
      setOtpCode("");
      setOtpError("");
      setSubmittedEmail("");
      setCheckFeedback("");
      status(
        res.syncResult?.rewardClaimed
          ? c.verifiedAndClaimedTitle
          : c.verifiedToastTitle,
      );
    } finally {
      wait(false);
    }
  };
  const run = async (
    action: "email" | "password" | "claim" | "delete" | "reauth",
  ) => {
    if (busy || !supabase || !user) return;
    wait(true);
    status("");
    try {
      if (action === "email") {
        if (
          !normalizedEmail ||
          !normalizedEmail.includes("@") ||
          isSyntheticEmail(normalizedEmail)
        )
          throw Error();
        const result = isResend
          ? await supabase.auth.resend({
              type: "email_change",
              email: normalizedEmail,
              options: { emailRedirectTo: EMAIL_REDIRECT_URL },
            })
          : await supabase.auth.updateUser(
              { email: normalizedEmail },
              { emailRedirectTo: EMAIL_REDIRECT_URL },
            );
        if (result.error) throw Error();
        setEmail(normalizedEmail);
        setSubmittedEmail(normalizedEmail);
        setOtpError("");
        setCheckFeedback("");
        localStorage.setItem(key, String(Date.now() + 60000));
        setCooldown(60);
        status(c.sent);
        void syncEmailVerificationStatus({
          force: true,
          skipClaim: true,
          reason: "email_sent",
        });
      } else if (action === "password") {
        if (recovery && !valid) throw Error();
        const result = await supabase.auth.updateUser({ password: pw });
        if (result.error) throw Error();
        password("");
        clearPendingPasswordRecoveryUid();
        exit();
      } else if (action === "claim") {
        const result = await supabase.rpc("claim_journey", {
          event_key: "email.v1",
        });
        if (result.error || !result.data) throw Error();
        triggerCloudReload();
        status(c.reward);
      } else {
        const result = await supabase.functions.invoke("account", {
          body: {
            action: action === "reauth" ? "reauth" : "delete-request",
            password: pw,
            confirmation: confirm,
          },
        });
        if (result.error || !result.data?.ok) {
          const httpStatus = result.error?.context?.status;
          if (httpStatus === 409) {
            status(c.partial);
            return;
          }
          if (httpStatus === 403) {
            status(c.deleteBlocked);
            return;
          }
          if (httpStatus === 401) {
            status(c.badPassword);
            return;
          }
          throw Error();
        }
        if (action === "reauth") {
          reauth(true);
          return;
        }
        if (result.data.deleted !== true) {
          throw Error();
        }
        const uid = user.id;
        localStorage.removeItem(key);
        localStorage.removeItem("levelia_secure_" + uid);
        clearCachedAuthUser();
        sessionStorage.setItem("levelia_erasing", "1");
        await supabase.auth.signOut({ scope: "local" });
        await clearAllAccountStorage(uid);
        localStorage.removeItem(GUEST_MODE_KEY);
        sessionStorage.removeItem("levelia_erasing");
        sessionStorage.setItem("levelia_deleted", "1");
        location.replace("/");
        return;
      }
    } catch {
      status(c.failed);
    } finally {
      wait(false);
    }
  };
  return (
    <Sheet exit={exit}>
      <h2>{recovery ? c.change : prompt ? c.secure : c.settings}</h2>
      {!recovery && !prompt && (
        <label>
          {c.goal}
          <input
            type="number"
            min={1}
            max={24}
            defaultValue={state.journey?.goal ?? 4}
            onChange={(e) => {
              if (e.target.value && e.target.validity.valid)
                hydrateFromCloud(
                  {
                    ...state,
                    journey: { ...state.journey, goal: Number(e.target.value) },
                  },
                  user?.id ?? "guest",
                );
            }}
          />
        </label>
      )}
      {owner && !recovery && !prompt && <>
        <button aria-expanded={backup} onClick={()=>openBackup(!backup)}>
          {lang==="ar"?"النسخ الاحتياطي والاستعادة":"Backup & Restore"}
        </button>
        {backup&&<Suspense fallback={<p>…</p>}><BackupPanel key={owner} owner={owner} ar={lang==="ar"}/></Suspense>}
      </>}
      {user && !recovery && (
        <>
          <p>
            {verified ? (
              <>
                {c.verified} <bdi>{user.email}</bdi>
              </>
            ) : (
              c.secure
            )}
          </p>
          {user.new_email && (
            <p>
              {c.pending} <bdi dir="ltr">{user.new_email}</bdi>
            </p>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void run("email");
            }}
          >
            <label>
              {c.email}
              <input
                dir="ltr"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            <button disabled={busy || cooldown > 0}>
              {cooldown ? cooldown : isResend ? c.resend : c.verify}
            </button>
          </form>
          {showPendingVerificationPanel && (
            <section className="rounded-xl border border-accent-primary/40 bg-background p-3.5">
              {pendingTargetEmail && !user.new_email && (
                <p className="text-sm text-text-secondary">
                  {c.pending}: <bdi dir="ltr">{pendingTargetEmail}</bdi>
                </p>
              )}
              <button
                type="button"
                disabled={busy || isSyncingVerification}
                onClick={() => void handleCheckNow()}
              >
                {busy || isSyncingVerification ? c.checkingNow : c.checkNow}
              </button>
              {checkFeedback && <p role="status">{checkFeedback}</p>}
              {pendingTargetEmail && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleVerifyOtp();
                  }}
                >
                  <label>
                    {c.otpLabel}
                    <input
                      dir="ltr"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      pattern="[0-9]*"
                      maxLength={6}
                      placeholder={c.otpPlaceholder}
                      className="text-center font-mono text-lg tracking-[0.35em]"
                      value={otpCode}
                      onChange={(e) => {
                        setOtpCode(
                          e.target.value.replace(/\D/g, "").slice(0, 6),
                        );
                        setOtpError("");
                      }}
                    />
                  </label>
                  <button
                    type="submit"
                    className="gold"
                    disabled={
                      busy || isSyncingVerification || otpCode.length !== 6
                    }
                  >
                    {busy || isSyncingVerification
                      ? c.verifyingCode
                      : c.verifyCode}
                  </button>
                  {otpError && <p role="alert">{otpError}</p>}
                </form>
              )}
            </section>
          )}
          {state.journey?.recoveryEmailRewardClaimed ? (
            <p>{c.reward}</p>
          ) : (
            verified && (
              <button
                disabled={busy}
                className="gold"
                onClick={() => run("claim")}
              >
                {c.secure}
              </button>
            )
          )}
        </>
      )}
      {recovery && !valid ? (
        <p role="alert">{c.invalid}</p>
      ) : (
        user &&
        !prompt &&
        !danger && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void run("password");
            }}
          >
            <label>
              {c.change}
              <input
                autoComplete="new-password"
                type="password"
                required
                minLength={6}
                value={pw}
                onChange={(e) => password(e.target.value)}
              />
            </label>
            <button disabled={busy} className="gold">
              {c.change}
            </button>
          </form>
        )
      )}
      {msg && <p role="status">{msg}</p>}
      <button disabled={busy} onClick={exit}>
        {prompt ? c.later : c.close}
      </button>
      {user && !prompt && !recovery && (
        <section className="border-t border-danger pt-3">
          <h2 className="text-danger">{c.danger}</h2>
          <p>{c.details}</p>
          {danger ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void run(checked ? "delete" : "reauth");
              }}
            >
              <label>
                {t.auth.password}
                <input
                  readOnly={checked}
                  autoComplete="current-password"
                  required
                  type="password"
                  value={pw}
                  onChange={(e) => password(e.target.value)}
                />
              </label>
              {!checked ? (
                <button disabled={busy || !pw}>{c.reauth}</button>
              ) : (
                <>
                  <label>
                    DELETE
                    <input
                      dir="ltr"
                      value={confirm}
                      onChange={(e) => type(e.target.value)}
                    />
                  </label>
                  <button
                    className="text-danger"
                    disabled={busy || !pw || confirm.trim() !== "DELETE"}
                  >
                    {c.erase}
                  </button>
                </>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  password("");
                  type("");
                  reauth(false);
                  show(false);
                }}
              >
                {c.back}
              </button>
            </form>
          ) : (
            <button
              className="text-danger"
              onClick={() => {
                password("");
                show(true);
              }}
            >
              {c.deletion}
            </button>
          )}
        </section>
      )}
      <p dir="ltr" className="text-center text-xs text-text-muted">Levelia Focus v{APP_VERSION} · Oasis Combat</p>
    </Sheet>
  );
}
