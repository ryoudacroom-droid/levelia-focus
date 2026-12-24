import type { EmailOtpType, VerifyOtpParams } from "@supabase/supabase-js";

export const EMAIL_REDIRECT_URL = "https://levelia-focus.pages.dev/";
export const SYNTHETIC_EMAIL_DOMAIN = "@leveliafocus.app";
export const VERIFICATION_SYNC_COOLDOWN_MS = 3000;

export type VerificationSyncReason =
  | "boot"
  | "auth_event"
  | "focus"
  | "visibility"
  | "app_resume"
  | "settings_open"
  | "email_sent"
  | "manual_check"
  | "otp_verified"
  | "web_callback"
  | "web_callback_pkce"
  | "web_callback_partial"
  | "cloud_boot_ready";

export interface VerificationUserLike {
  id: string;
  email?: string | null;
  email_confirmed_at?: string | null;
  new_email?: string | null;
  updated_at?: string | null;
  user_metadata?: Record<string, unknown>;
}

export interface AuthErrorLike {
  message?: string;
  name?: string;
  status?: number;
  code?: string;
}

export interface RpcErrorLike {
  message?: string;
  code?: string;
  details?: string;
}

export interface VerificationAuthClient<
  TUser extends VerificationUserLike = VerificationUserLike,
> {
  auth: {
    refreshSession: () => Promise<{
      data: { user: TUser | null; session: unknown };
      error: AuthErrorLike | null;
    }>;
    getUser: () => Promise<{
      data: { user: TUser | null };
      error: AuthErrorLike | null;
    }>;
    verifyOtp?: (params: VerifyOtpParams) => Promise<{
      data: { user: TUser | null; session: unknown };
      error: AuthErrorLike | null;
    }>;
    exchangeCodeForSession?: (authCode: string) => Promise<{
      data: { user: TUser | null; session: unknown };
      error: AuthErrorLike | null;
    }>;
    getSession?: () => Promise<{
      data: { session: { user: TUser } | null };
      error: AuthErrorLike | null;
    }>;
    setSession?: (currentSession: {
      access_token: string;
      refresh_token: string;
    }) => Promise<{
      data: { user: TUser | null; session: unknown };
      error: AuthErrorLike | null;
    }>;
  };
  rpc: (
    fn: string,
    args?: Record<string, unknown>,
  ) => PromiseLike<{ data: unknown; error: RpcErrorLike | null }>;
}

export interface SyncEmailVerificationOptions {
  force?: boolean;
  skipClaim?: boolean;
  reason?: VerificationSyncReason;
}

export interface EmailVerificationSyncResult<
  TUser extends VerificationUserLike = VerificationUserLike,
> {
  ok: boolean;
  skipped?: boolean;
  offline?: boolean;
  user: TUser | null;
  verified: boolean;
  justVerified: boolean;
  emailChangedCompleted: boolean;
  pendingNewEmail: string | null;
  rewardClaimed: boolean;
  rewardNewlyGranted: boolean;
  rewardDeferred: boolean;
  rewardIneligible: boolean;
  error?: string;
}

export type VerifyEmailOtpFlow = "email_change" | "signup";

export type VerifyEmailOtpErrorCode =
  | "invalid_code_format"
  | "invalid_email"
  | "offline"
  | "invalid_or_expired"
  | "failed";

export interface VerifyEmailOtpResult<
  TUser extends VerificationUserLike = VerificationUserLike,
> {
  ok: boolean;
  user?: TUser | null;
  errorCode?: VerifyEmailOtpErrorCode;
  error?: string;
}

export type VerificationCallbackResult<
  TUser extends VerificationUserLike = VerificationUserLike,
> =
  | { kind: "none" }
  | { kind: "verified"; user: TUser | null; type?: string }
  | { kind: "recovery"; user: TUser | null }
  | { kind: "pkce_mismatch"; detail?: string }
  | { kind: "expired_or_invalid"; detail?: string }
  | { kind: "partial_email_change"; detail?: string }
  | { kind: "offline"; detail?: string };

export function normalizeEmail(email?: string | null): string {
  return typeof email === "string" ? email.trim().toLowerCase() : "";
}

export function isSyntheticEmail(email?: string | null): boolean {
  const normalized = normalizeEmail(email);
  return Boolean(normalized) && normalized.endsWith(SYNTHETIC_EMAIL_DOMAIN);
}

export function isRealEmailVerified(
  user?: VerificationUserLike | null,
): boolean {
  if (!user) return false;
  const email = normalizeEmail(user.email);
  return Boolean(
    email && !isSyntheticEmail(email) && user.email_confirmed_at,
  );
}

export function hasPendingEmailChange(
  user?: VerificationUserLike | null,
): boolean {
  return Boolean(normalizeEmail(user?.new_email));
}

export function needsVerificationSync(
  user: VerificationUserLike | null | undefined,
  rewardClaimed: boolean,
  rewardIneligible = false,
): boolean {
  if (!user) return false;
  if (!isRealEmailVerified(user)) return true;
  if (hasPendingEmailChange(user)) return true;
  return !rewardClaimed && !rewardIneligible;
}

export function getPendingVerificationEmail(
  user?: VerificationUserLike | null,
  fallbackEmail?: string | null,
): string {
  const newEmail = normalizeEmail(user?.new_email);
  if (newEmail && !isSyntheticEmail(newEmail)) return newEmail;

  const currentEmail = normalizeEmail(user?.email);
  if (currentEmail && !isSyntheticEmail(currentEmail) && !user?.email_confirmed_at) {
    return currentEmail;
  }

  const fallback = normalizeEmail(fallbackEmail);
  if (fallback && fallback.includes("@") && !isSyntheticEmail(fallback)) {
    return fallback;
  }

  return "";
}

export function isPendingEmailChangeFlow(
  user?: VerificationUserLike | null,
): boolean {
  if (!user) return false;
  return Boolean(
    hasPendingEmailChange(user) ||
      isSyntheticEmail(user.email) ||
      user.email_confirmed_at,
  );
}

export function isLikelyNetworkError(err: unknown): boolean {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return true;
  }
  if (!err) return false;
  const msg =
    err instanceof Error
      ? `${err.name} ${err.message}`
      : typeof err === "object" && "message" in err
        ? `${String((err as { name?: unknown }).name ?? "")} ${String((err as { message?: unknown }).message ?? "")}`
        : String(err);
  const lower = msg.toLowerCase();
  return (
    lower.includes("failed to fetch") ||
    lower.includes("networkerror") ||
    lower.includes("authretryablefetcherror") ||
    lower.includes("load failed") ||
    lower.includes("network")
  );
}

export function haveVerificationUserFieldsChanged(
  a?: VerificationUserLike | null,
  b?: VerificationUserLike | null,
): boolean {
  if (!a && !b) return false;
  if (!a || !b) return true;
  return (
    a.id !== b.id ||
    normalizeEmail(a.email) !== normalizeEmail(b.email) ||
    normalizeEmail(a.new_email) !== normalizeEmail(b.new_email) ||
    (a.email_confirmed_at ?? null) !== (b.email_confirmed_at ?? null) ||
    (a.updated_at ?? null) !== (b.updated_at ?? null)
  );
}

function emptySyncResult<
  TUser extends VerificationUserLike = VerificationUserLike,
>(
  user: TUser | null,
  overrides: Partial<EmailVerificationSyncResult<TUser>> = {},
): EmailVerificationSyncResult<TUser> {
  return {
    ok: false,
    user,
    verified: isRealEmailVerified(user),
    justVerified: false,
    emailChangedCompleted: false,
    pendingNewEmail: normalizeEmail(user?.new_email) || null,
    rewardClaimed: false,
    rewardNewlyGranted: false,
    rewardDeferred: false,
    rewardIneligible: false,
    ...overrides,
  };
}

export interface ReconcileEmailVerificationDeps<
  TUser extends VerificationUserLike = VerificationUserLike,
> {
  client: VerificationAuthClient<TUser>;
  getCurrentUser: () => TUser | null;
  onUserUpdated: (user: TUser) => void;
  isRewardClaimedLocally: () => boolean;
  isRewardIneligibleLocally: (uid: string) => boolean;
  markRewardIneligibleLocally: (uid: string) => void;
  onRewardClaimedOrUpdated: () => void;
  isOnline?: () => boolean;
  isCurrentSession?: () => boolean;
}

export async function reconcileEmailVerification<
  TUser extends VerificationUserLike = VerificationUserLike,
>(
  deps: ReconcileEmailVerificationDeps<TUser>,
  options: SyncEmailVerificationOptions = {},
): Promise<EmailVerificationSyncResult<TUser>> {
  const prevUser = deps.getCurrentUser();
  const stale = () => deps.isCurrentSession?.() === false ||
    deps.getCurrentUser()?.id !== prevUser?.id;
  const skipped = () => emptySyncResult<TUser>(null, { skipped: true });
  if (deps.isOnline && !deps.isOnline()) {
    return emptySyncResult(prevUser, {
      offline: true,
      rewardClaimed: deps.isRewardClaimedLocally(),
    });
  }

  const wasVerified = isRealEmailVerified(prevUser);
  const hadPendingNewEmail = hasPendingEmailChange(prevUser);
  const prevEmail = normalizeEmail(prevUser?.email);

  let refreshedUser: TUser | null = null;
  try {
    const refreshed = await deps.client.auth.refreshSession();
    if (refreshed.error && isLikelyNetworkError(refreshed.error)) {
      return emptySyncResult(prevUser, {
        offline: true,
        rewardClaimed: deps.isRewardClaimedLocally(),
        error: refreshed.error.message,
      });
    }
    refreshedUser = refreshed.data?.user ?? null;
  } catch (err) {
    if (isLikelyNetworkError(err)) {
      return emptySyncResult(prevUser, {
        offline: true,
        rewardClaimed: deps.isRewardClaimedLocally(),
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  if (stale() || (prevUser && refreshedUser && refreshedUser.id !== prevUser.id)) return skipped();
  let fetchedUser: TUser | null = null;
  let fetchError: string | undefined;
  try {
    const fetched = await deps.client.auth.getUser();
    if (fetched.error) {
      if (isLikelyNetworkError(fetched.error)) {
        return emptySyncResult(refreshedUser ?? prevUser, {
          offline: true,
          rewardClaimed: deps.isRewardClaimedLocally(),
          error: fetched.error.message,
        });
      }
      fetchError = fetched.error.message;
    } else {
      fetchedUser = fetched.data?.user ?? null;
    }
  } catch (err) {
    if (isLikelyNetworkError(err)) {
      return emptySyncResult(refreshedUser ?? prevUser, {
        offline: true,
        rewardClaimed: deps.isRewardClaimedLocally(),
        error: err instanceof Error ? err.message : String(err),
      });
    }
    fetchError = err instanceof Error ? err.message : String(err);
  }

  const freshUser = fetchedUser ?? refreshedUser;
  if (!freshUser) {
    return emptySyncResult<TUser>(null, {
      error: fetchError ?? "No authenticated user",
    });
  }

  if (stale() || (prevUser && freshUser.id !== prevUser.id)) return skipped();
  deps.onUserUpdated(freshUser);

  const nowVerified = isRealEmailVerified(freshUser);
  const pendingNewEmail = normalizeEmail(freshUser.new_email) || null;
  const freshEmail = normalizeEmail(freshUser.email);
  const justVerified = !wasVerified && nowVerified;
  const emailChangedCompleted =
    justVerified ||
    (hadPendingNewEmail &&
      !pendingNewEmail &&
      freshEmail !== prevEmail &&
      nowVerified);

  let rewardClaimed = deps.isRewardClaimedLocally();
  let rewardNewlyGranted = false;
  let rewardDeferred = false;
  let rewardIneligible = deps.isRewardIneligibleLocally(freshUser.id);
  let claimError: string | undefined;

  if (
    nowVerified &&
    !options.skipClaim &&
    !rewardClaimed &&
    !rewardIneligible
  ) {
    try {
      const claimRes = await deps.client.rpc("claim_journey", {
        event_key: "email.v1",
      });
      if (stale()) return skipped();
      if (!claimRes.error && claimRes.data) {
        rewardClaimed = true;
        rewardNewlyGranted = true;
      } else if (claimRes.error) {
        const code = String(claimRes.error.code ?? "").toUpperCase();
        const lowerMsg = String(claimRes.error.message ?? "").toLowerCase();
        if (
          code === "P0002" ||
          lowerMsg.includes("no rows") ||
          lowerMsg.includes("no_data_found") ||
          lowerMsg.includes("0 rows")
        ) {
          rewardDeferred = true;
        } else if (lowerMsg.includes("verification or review required")) {
          deps.markRewardIneligibleLocally(freshUser.id);
          rewardIneligible = true;
        } else {
          claimError = claimRes.error.message;
        }
      }
    } catch (err) {
      if (isLikelyNetworkError(err)) {
        return emptySyncResult(freshUser, {
          offline: true,
          justVerified,
          emailChangedCompleted,
          pendingNewEmail,
          rewardClaimed,
          error: err instanceof Error ? err.message : String(err),
        });
      }
      claimError = err instanceof Error ? err.message : String(err);
    }
  }

  if (stale()) return skipped();
  if (deps.isRewardClaimedLocally()) {
    rewardClaimed = true;
  }

  if (rewardNewlyGranted || justVerified || emailChangedCompleted) {
    deps.onRewardClaimedOrUpdated();
  }

  return {
    ok: true,
    user: freshUser,
    verified: nowVerified,
    justVerified,
    emailChangedCompleted,
    pendingNewEmail,
    rewardClaimed,
    rewardNewlyGranted,
    rewardDeferred,
    rewardIneligible,
    ...(claimError ? { error: claimError } : {}),
  };
}

export function createVerificationSyncController<
  TUser extends VerificationUserLike = VerificationUserLike,
>(
  runFn: (
    options: SyncEmailVerificationOptions,
  ) => Promise<EmailVerificationSyncResult<TUser>>,
  cooldownMs: number = VERIFICATION_SYNC_COOLDOWN_MS,
  nowFn: () => number = Date.now,
): (
  options?: SyncEmailVerificationOptions,
) => Promise<EmailVerificationSyncResult<TUser>> {
  let inFlight: Promise<EmailVerificationSyncResult<TUser>> | null = null;
  let lastStartedAt = 0;
  let lastFinishedAt = 0;

  return (options: SyncEmailVerificationOptions = {}) => {
    if (inFlight) {
      return inFlight;
    }
    const now = nowFn();
    if (
      !options.force &&
      lastStartedAt > 0 &&
      now - lastFinishedAt < cooldownMs
    ) {
      return Promise.resolve(
        emptySyncResult<TUser>(null, {
          ok: true,
          skipped: true,
        }),
      );
    }

    lastStartedAt = now;
    const promise = runFn(options).finally(() => {
      lastFinishedAt = nowFn();
      inFlight = null;
    });
    inFlight = promise;
    return promise;
  };
}

export async function submitEmailOtpVerification<
  TUser extends VerificationUserLike = VerificationUserLike,
>(
  client: VerificationAuthClient<TUser>,
  params: { email: string; token: string; flow: VerifyEmailOtpFlow },
): Promise<VerifyEmailOtpResult<TUser>> {
  const email = normalizeEmail(params.email);
  if (!email || !email.includes("@") || isSyntheticEmail(email)) {
    return { ok: false, errorCode: "invalid_email" };
  }

  const cleaned = params.token.replace(/\D/g, "");
  if (!/^\d{6}$/.test(cleaned)) {
    return { ok: false, errorCode: "invalid_code_format" };
  }

  if (!client.auth.verifyOtp) {
    return { ok: false, errorCode: "failed", error: "OTP verification unavailable" };
  }

  const attemptTypes: EmailOtpType[] =
    params.flow === "email_change" ? ["email_change"] : ["signup", "email"];

  let lastError: AuthErrorLike | null = null;
  for (const otpType of attemptTypes) {
    try {
      const res = await client.auth.verifyOtp({
        email,
        token: cleaned,
        type: otpType,
      });
      if (!res.error) {
        return { ok: true, user: res.data?.user ?? null };
      }
      if (isLikelyNetworkError(res.error)) {
        return {
          ok: false,
          errorCode: "offline",
          error: res.error.message,
        };
      }
      lastError = res.error;
    } catch (err) {
      if (isLikelyNetworkError(err)) {
        return {
          ok: false,
          errorCode: "offline",
          error: err instanceof Error ? err.message : String(err),
        };
      }
      return {
        ok: false,
        errorCode: "failed",
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  const lowerMsg = String(lastError?.message ?? "").toLowerCase();
  const isInvalidOrExpired =
    lowerMsg.includes("expired") ||
    lowerMsg.includes("invalid") ||
    lowerMsg.includes("token") ||
    lowerMsg.includes("otp") ||
    lastError?.status === 401 ||
    lastError?.status === 403;

  return {
    ok: false,
    errorCode: isInvalidOrExpired ? "invalid_or_expired" : "failed",
    error: lastError?.message,
  };
}

const AUTH_QUERY_PARAMS = [
  "token_hash",
  "type",
  "code",
  "error",
  "error_code",
  "error_description",
  "token",
  "message",
  "state",
] as const;

const AUTH_HASH_MARKERS = [
  "access_token=",
  "refresh_token=",
  "expires_in=",
  "token_type=",
  "error=",
  "error_code=",
  "error_description=",
  "message=",
  "type=",
] as const;

const VALID_TOKEN_HASH_TYPES = new Set<string>([
  "email_change",
  "signup",
  "email",
  "recovery",
  "magiclink",
  "invite",
]);

const PKCE_ERROR_REGEX =
  /code verifier|pkce|flow state|both auth code|not a valid/i;

export function stripAuthParamsFromUrl(urlStr: string): string {
  const url = new URL(urlStr, "https://levelia-focus.pages.dev");
  for (const key of AUTH_QUERY_PARAMS) {
    url.searchParams.delete(key);
  }
  const rawHash = url.hash.startsWith("#") ? url.hash.slice(1) : url.hash;
  if (rawHash && AUTH_HASH_MARKERS.some((marker) => rawHash.includes(marker))) {
    url.hash = "";
  }
  return `${url.pathname}${url.search}${url.hash}`;
}

export async function processAuthCallbackUrl<
  TUser extends VerificationUserLike = VerificationUserLike,
>(
  client: VerificationAuthClient<TUser>,
  urlStr: string,
  replaceUrl: (cleanRelativeUrl: string) => void,
): Promise<VerificationCallbackResult<TUser>> {
  if (!urlStr) return { kind: "none" };
  let url: URL;
  try {
    url = new URL(urlStr, "https://levelia-focus.pages.dev");
  } catch {
    return { kind: "none" };
  }

  const queryParams = new URLSearchParams(url.search);
  const rawHash = url.hash.startsWith("#") ? url.hash.slice(1) : url.hash;
  const hashParams = new URLSearchParams(rawHash);
  const cleanUrl = stripAuthParamsFromUrl(urlStr);

  // 1. Explicit auth errors in hash or query
  const errParam =
    hashParams.get("error") ??
    hashParams.get("error_code") ??
    queryParams.get("error") ??
    queryParams.get("error_code");
  const errDesc =
    hashParams.get("error_description") ?? queryParams.get("error_description");
  if (errParam || errDesc) {
    replaceUrl(cleanUrl);
    return {
      kind: "expired_or_invalid",
      detail: errDesc ?? errParam ?? undefined,
    };
  }

  // 2. Cross-browser PKCE-safe ?token_hash=...&type=...
  const tokenHash = queryParams.get("token_hash");
  const rawType = queryParams.get("type");
  if (tokenHash && rawType && VALID_TOKEN_HASH_TYPES.has(rawType)) {
    if (!client.auth.verifyOtp) {
      replaceUrl(cleanUrl);
      return { kind: "expired_or_invalid", detail: "verifyOtp unavailable" };
    }
    try {
      const res = await client.auth.verifyOtp({
        token_hash: tokenHash,
        type: rawType as EmailOtpType,
      });
      if (res.error) {
        replaceUrl(cleanUrl);
        return {
          kind: isLikelyNetworkError(res.error)
            ? "offline"
            : "expired_or_invalid",
          detail: res.error.message,
        };
      }
      if (rawType === "recovery") {
        const recoveryUrl = new URL(cleanUrl, url.origin);
        recoveryUrl.searchParams.set("resetPassword", "1");
        replaceUrl(
          `${recoveryUrl.pathname}${recoveryUrl.search}${recoveryUrl.hash}`,
        );
        return { kind: "recovery", user: res.data?.user ?? null };
      }
      replaceUrl(cleanUrl);
      return { kind: "verified", user: res.data?.user ?? null, type: rawType };
    } catch (err) {
      replaceUrl(cleanUrl);
      return {
        kind: isLikelyNetworkError(err) ? "offline" : "expired_or_invalid",
        detail: err instanceof Error ? err.message : String(err),
      };
    }
  }

  // 3. PKCE ?code=... exchange
  const code = queryParams.get("code");
  if (code) {
    if (!client.auth.exchangeCodeForSession) {
      replaceUrl(cleanUrl);
      return { kind: "pkce_mismatch", detail: "PKCE exchange unavailable" };
    }
    try {
      const res = await client.auth.exchangeCodeForSession(code);
      replaceUrl(cleanUrl);
      if (res.error) {
        const msg = String(res.error.message ?? "");
        if (PKCE_ERROR_REGEX.test(msg)) {
          return { kind: "pkce_mismatch", detail: msg };
        }
        return {
          kind: isLikelyNetworkError(res.error)
            ? "offline"
            : "expired_or_invalid",
          detail: msg,
        };
      }
      return { kind: "verified", user: res.data?.user ?? null };
    } catch (err) {
      replaceUrl(cleanUrl);
      const msg = err instanceof Error ? err.message : String(err);
      if (PKCE_ERROR_REGEX.test(msg)) {
        return { kind: "pkce_mismatch", detail: msg };
      }
      return {
        kind: isLikelyNetworkError(err) ? "offline" : "expired_or_invalid",
        detail: msg,
      };
    }
  }

  // 4. Implicit #access_token=... callback
  const accessToken = hashParams.get("access_token");
  if (accessToken) {
    const refreshToken = hashParams.get("refresh_token");
    const hashType = hashParams.get("type");
    let resolvedUser: TUser | null = null;
    try {
      const existing = await client.auth.getSession?.();
      resolvedUser = existing?.data?.session?.user ?? null;
      if (!resolvedUser && refreshToken && client.auth.setSession) {
        const restored = await client.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken,
        });
        resolvedUser = restored.data?.user ?? null;
      }
    } catch (err) {
      replaceUrl(cleanUrl);
      return {
        kind: isLikelyNetworkError(err) ? "offline" : "expired_or_invalid",
        detail: err instanceof Error ? err.message : String(err),
      };
    }
    replaceUrl(cleanUrl);
    if (hashType === "recovery") {
      return { kind: "recovery", user: resolvedUser };
    }
    return {
      kind: "verified",
      user: resolvedUser,
      ...(hashType ? { type: hashType } : {}),
    };
  }

  // 5. Double-confirmation step 1 (#message=...)
  const message = hashParams.get("message");
  if (message) {
    replaceUrl(cleanUrl);
    return { kind: "partial_email_change", detail: message };
  }

  return { kind: "none" };
}
