"use client";
import { snapshotGuest, bindSnapshot } from "@/lib/guest-import";
import { journeyCopy, readStoredLanguage } from "@/lib/i18n";

import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  createContext,
  type ReactNode,
} from "react";
import type { User } from "@supabase/supabase-js";
import {
  createVerificationSyncController,
  EMAIL_REDIRECT_URL,
  haveVerificationUserFieldsChanged,
  isPendingEmailChangeFlow,
  needsVerificationSync,
  processAuthCallbackUrl,
  reconcileEmailVerification,
  submitEmailOtpVerification,
  VERIFICATION_SYNC_COOLDOWN_MS,
  type EmailVerificationSyncResult,
  type SyncEmailVerificationOptions,
  type VerificationAuthClient,
  type VerificationSyncReason,
  type VerifyEmailOtpResult,
} from "@/lib/email-verification";
import { DEFAULT_ACCOUNT_BADGES } from "@/lib/items-catalog";
import {
  clearAllAccountStorage,
  hasPendingStorage,
  ensureStorageSchemaVersion,
  clearCachedAuthUser,
  getActiveStorageOwner,
  setActiveStorageOwner,
  loadCachedAuthUser,
  saveCachedAuthUser,
  setGuestPreference,
} from "@/lib/storage";
import {
  clearPendingPasswordRecoveryUid,
  consumeInitialAuthCallbackUrl,
  extractUsernameFromUser,
  getPendingPasswordRecoveryUid,
  isSupabaseConfigured,
  setPendingPasswordRecoveryUid,
  supabase,
  usernameToAuthEmail,
  validatePassword,
  validateUsername,
} from "@/lib/supabase";
import type { AccountBadges, ToastMessage } from "@/types/game";

export type AuthMode = "loading" | "authenticated" | "guest";
export type SyncStatus =
  "local" | "loading" | "syncing" | "synced" | "offline" | "error";

export type VerificationCallbackNotice = {
  kind: "pkce_mismatch" | "expired_or_invalid" | "partial_email_change";
};

export interface VerificationSyncBridgeHooks {
  isCloudReady: () => boolean;
  isRewardClaimedLocally: () => boolean;
  onRewardClaimedOrUpdated: () => void;
  pushToast: (toast: Omit<ToastMessage, "id">, durationMs?: number) => void;
}

interface AuthResult {
  ok: boolean;
  error?: string;
}

interface AuthContextValue {
  user: User | null;
  authUsername: string;
  mode: AuthMode;
  syncStatus: SyncStatus;
  syncError: string | null;
  lastSyncedAt: number | null;
  manualSyncNonce: number;
  cloudReloadNonce: number;
  accountBadges: AccountBadges;
  isSupabaseConfigured: boolean;
  recoveryUid: string | null;
  isAuthModalOpen: boolean;
  authModalTab: "signin" | "signup";
  isSyncingVerification: boolean;
  verificationCallbackNotice: VerificationCallbackNotice | null;
  clearVerificationCallbackNotice: () => void;
  syncEmailVerificationStatus: (
    options?: SyncEmailVerificationOptions,
  ) => Promise<EmailVerificationSyncResult<User>>;
  verifyEmailOtp: (params: {
    email: string;
    token: string;
    flow?: "auto" | "email_change" | "signup";
  }) => Promise<
    VerifyEmailOtpResult<User> & {
      syncResult?: EmailVerificationSyncResult<User>;
    }
  >;
  registerVerificationSyncBridge: (
    bridge: VerificationSyncBridgeHooks,
  ) => () => void;
  signIn: (username: string, password: string) => Promise<AuthResult>;
  signUp: (
    username: string,
    password: string,
    recovery: string,
  ) => Promise<AuthResult>;
  signOut: () => Promise<void>;
  continueAsGuest: () => void;
  openAuthModal: (tab?: "signin" | "signup") => void;
  closeAuthModal: () => void;
  setSyncState: (status: SyncStatus, error?: string | null) => void;
  setAccountBadges: (badges: AccountBadges) => void;
  markSyncedNow: () => void;
  triggerManualSync: () => void;
  triggerCloudReload: () => void;
  registerBeforeSignOutFlush: (
    fn: (capturedUid: string) => Promise<{ ok: boolean; error?: string }>,
  ) => () => void;
  registerOnSignOutReset: (fn: () => void) => () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [mode, setMode] = useState<AuthMode>(() =>
    isSupabaseConfigured ? "loading" : "guest",
  );
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(() =>
    isSupabaseConfigured ? "local" : "local",
  );
  const [syncError, setSyncError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [manualSyncNonce, setManualSyncNonce] = useState(0);
  const [cloudReloadNonce, setCloudReloadNonce] = useState(0);
  const [accountBadges, setAccountBadgesState] = useState<AccountBadges>(
    DEFAULT_ACCOUNT_BADGES,
  );
  const [recoveryUid, recover] = useState<string | null>(() =>
    getPendingPasswordRecoveryUid(),
  );
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authModalTab, setAuthModalTab] = useState<"signin" | "signup">(
    "signin",
  );
  const [isSyncingVerification, setIsSyncingVerification] = useState(false);
  const [verificationCallbackNotice, setVerificationCallbackNotice] =
    useState<VerificationCallbackNotice | null>(null);
  const userRef = useRef<User | null>(null);
  const modeRef = useRef<AuthMode>(isSupabaseConfigured ? "loading" : "guest");
  const explicitSignOutRef = useRef(false);
  const verificationBridgeRef = useRef<VerificationSyncBridgeHooks | null>(null);
  const ineligibleRewardUidsRef = useRef<Set<string>>(new Set());
  const notifiedVerifiedTransitionRef = useRef<Set<string>>(new Set());
  const verificationSyncCountRef = useRef(0);
  const beforeSignOutFlushesRef = useRef<
    Set<(capturedUid: string) => Promise<{ ok: boolean; error?: string }>>
  >(new Set());
  const onSignOutResetsRef = useRef<Set<() => void>>(new Set());

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  const registerVerificationSyncBridge = useCallback(
    (bridge: VerificationSyncBridgeHooks) => {
      verificationBridgeRef.current = bridge;
      return () => {
        if (verificationBridgeRef.current === bridge) {
          verificationBridgeRef.current = null;
        }
      };
    },
    [],
  );

  const clearVerificationCallbackNotice = useCallback(() => {
    setVerificationCallbackNotice(null);
  }, []);

  const verificationOwnerRef = useRef<string | undefined>(undefined);
  const verificationControllerRef = useRef<
    | ((
        options?: SyncEmailVerificationOptions,
      ) => Promise<EmailVerificationSyncResult<User>>)
    | null
  >(null);

  const syncEmailVerificationStatus = useCallback(
    async (
      options: SyncEmailVerificationOptions = {},
    ): Promise<EmailVerificationSyncResult<User>> => {
      const client = supabase;
      if (!client) {
        return {
          ok: false,
          user: userRef.current,
          verified: false,
          justVerified: false,
          emailChangedCompleted: false,
          pendingNewEmail: null,
          rewardClaimed: false,
          rewardNewlyGranted: false,
          rewardDeferred: false,
          rewardIneligible: false,
          error: "Supabase is not configured.",
        };
      }

      const uid = userRef.current?.id;
      if (verificationOwnerRef.current !== uid) {
        verificationOwnerRef.current = uid;
        verificationControllerRef.current = null;
      }
      if (!verificationControllerRef.current) {
        verificationControllerRef.current =
          createVerificationSyncController<User>(async (opts) => {
            const controller = verificationControllerRef.current;
            const isCurrentSession = () => controller === verificationControllerRef.current &&
              userRef.current?.id === uid && !explicitSignOutRef.current;
            verificationSyncCountRef.current += 1;
            setIsSyncingVerification(true);
            try {
              const res = await reconcileEmailVerification<User>(
                {
                  client: client as unknown as VerificationAuthClient<User>,
                  getCurrentUser: () => userRef.current,
                  isCurrentSession,
                  onUserUpdated: (freshUser) => {
                    const prev = userRef.current;
                    userRef.current = freshUser;
                    explicitSignOutRef.current = false;
                    saveCachedAuthUser(freshUser);
                    setMode("authenticated");
                    setGuestPreference(false);
                    setIsAuthModalOpen(false);
                    if (haveVerificationUserFieldsChanged(prev, freshUser)) {
                      setUser(freshUser);
                    }
                  },
                  isRewardClaimedLocally: () =>
                    Boolean(
                      verificationBridgeRef.current?.isRewardClaimedLocally(),
                    ),
                  isRewardIneligibleLocally: (uid) =>
                    ineligibleRewardUidsRef.current.has(uid),
                  markRewardIneligibleLocally: (uid) => {
                    ineligibleRewardUidsRef.current.add(uid);
                  },
                  onRewardClaimedOrUpdated: () => {
                    verificationBridgeRef.current?.onRewardClaimedOrUpdated();
                  },
                  isOnline: () =>
                    typeof navigator === "undefined" ||
                    navigator.onLine !== false,
                },
                opts,
              );

              if (
                isCurrentSession() &&
                res.ok &&
                res.user &&
                (res.rewardNewlyGranted ||
                  res.justVerified ||
                  res.emailChangedCompleted)
              ) {
                const toastKey = `${res.user.id}:${res.rewardNewlyGranted ? "reward" : (res.user.email ?? "").toLowerCase()}`;
                if (!notifiedVerifiedTransitionRef.current.has(toastKey)) {
                  notifiedVerifiedTransitionRef.current.add(toastKey);
                  const copy = journeyCopy[readStoredLanguage()];
                  if (res.rewardNewlyGranted) {
                    verificationBridgeRef.current?.pushToast(
                      {
                        title: copy.verifiedAndClaimedTitle,
                        description: copy.verifiedAndClaimedDesc,
                        tone: "crate",
                      },
                      6000,
                    );
                  } else {
                    verificationBridgeRef.current?.pushToast(
                      {
                        title: copy.verifiedToastTitle,
                        tone: "info",
                      },
                      5000,
                    );
                  }
                }
              }

              return res;
            } finally {
              verificationSyncCountRef.current = Math.max(
                0,
                verificationSyncCountRef.current - 1,
              );
              if (verificationSyncCountRef.current === 0) {
                setIsSyncingVerification(false);
              }
            }
          }, VERIFICATION_SYNC_COOLDOWN_MS);
      }

      return verificationControllerRef.current(options);
    },
    [],
  );

  const verifyEmailOtp = useCallback(
    async (params: {
      email: string;
      token: string;
      flow?: "auto" | "email_change" | "signup";
    }): Promise<
      VerifyEmailOtpResult<User> & {
        syncResult?: EmailVerificationSyncResult<User>;
      }
    > => {
      if (!supabase) {
        return {
          ok: false,
          errorCode: "failed",
          error: "Supabase is not configured.",
        };
      }
      const resolvedFlow =
        !params.flow || params.flow === "auto"
          ? isPendingEmailChangeFlow(userRef.current)
            ? "email_change"
            : "signup"
          : params.flow;

      const otpRes = await submitEmailOtpVerification<User>(
        supabase as unknown as VerificationAuthClient<User>,
        {
          email: params.email,
          token: params.token,
          flow: resolvedFlow,
        },
      );
      if (!otpRes.ok) {
        return otpRes;
      }

      const syncResult = await syncEmailVerificationStatus({
        force: true,
        reason: "otp_verified",
      });
      return { ...otpRes, syncResult };
    },
    [syncEmailVerificationStatus],
  );

  const registerBeforeSignOutFlush = useCallback(
    (fn: (capturedUid: string) => Promise<{ ok: boolean; error?: string }>) => {
      beforeSignOutFlushesRef.current.add(fn);
      return () => {
        beforeSignOutFlushesRef.current.delete(fn);
      };
    },
    [],
  );

  const registerOnSignOutReset = useCallback((fn: () => void) => {
    onSignOutResetsRef.current.add(fn);
    return () => {
      onSignOutResetsRef.current.delete(fn);
    };
  }, []);

  useEffect(() => {
    if (mode === "guest" && getActiveStorageOwner() !== "guest") {
      setActiveStorageOwner("guest");
    }
  }, [mode]);

  // Initialize Supabase session and subscribe to auth changes
  useEffect(() => {
    ensureStorageSchemaVersion();
    const client = supabase;
    if (!client) {
      queueMicrotask(() => {
        setMode("guest");
        setSyncStatus("local");
      });
      return;
    }

    let active = true;
    let authRevision = 0;

    const isLikelyNetworkError = (err: unknown): boolean => {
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
        lower.includes("network") ||
        lower.includes("load failed")
      );
    };

    const hydrateCachedOfflineUser = (reasonOffline: boolean) => {
      const cached = loadCachedAuthUser();
      if (cached && reasonOffline) {
        const offlineUser = cached as unknown as User;
        userRef.current = offlineUser;
        setUser(offlineUser);
        setMode("authenticated");
        setSyncStatus("offline");
        setGuestPreference(false);
        setIsAuthModalOpen(false);
        return true;
      }
      return false;
    };

    const shouldAutoSyncVerification = (targetUser: User | null): boolean => {
      if (!targetUser) return false;
      const rewardClaimed = Boolean(
        verificationBridgeRef.current?.isRewardClaimedLocally(),
      );
      return needsVerificationSync(
        targetUser,
        rewardClaimed,
        ineligibleRewardUidsRef.current.has(targetUser.id),
      );
    };

    const initAuth = async () => {
      const initialUrl = consumeInitialAuthCallbackUrl();
      let callbackKind:
        | "none"
        | "verified"
        | "recovery"
        | "pkce_mismatch"
        | "expired_or_invalid"
        | "partial_email_change"
        | "offline" = "none";

      if (initialUrl && typeof window !== "undefined") {
        const callbackRes = await processAuthCallbackUrl<User>(
          client as unknown as VerificationAuthClient<User>,
          initialUrl,
          (cleanRelativeUrl) => {
            window.history.replaceState(
              window.history.state,
              "",
              cleanRelativeUrl,
            );
          },
        );
        if (!active) return;
        callbackKind = callbackRes.kind;
        if (callbackRes.kind === "recovery" && callbackRes.user) {
          setPendingPasswordRecoveryUid(callbackRes.user.id);
          recover(callbackRes.user.id);
        } else if (
          callbackRes.kind === "pkce_mismatch" ||
          callbackRes.kind === "expired_or_invalid" ||
          callbackRes.kind === "partial_email_change"
        ) {
          setVerificationCallbackNotice({ kind: callbackRes.kind });
        }
      }

      const revision = authRevision;
      try {
        const { data, error } = await client.auth.getSession();
        if (!active || (revision !== authRevision && data.session?.user.id !== userRef.current?.id)) return;
        const sessionUser = data.session?.user ?? null;
        if (sessionUser) {
          userRef.current = sessionUser;
          saveCachedAuthUser(sessionUser);
          setUser(sessionUser);
          setMode("authenticated");
          setGuestPreference(false);
          setIsAuthModalOpen(false);
          const pendingRecovery = getPendingPasswordRecoveryUid();
          if (pendingRecovery && pendingRecovery === sessionUser.id) {
            recover(pendingRecovery);
          }

          if (callbackKind === "verified") {
            void syncEmailVerificationStatus({
              force: true,
              reason: "web_callback",
            });
          } else if (callbackKind === "pkce_mismatch") {
            void syncEmailVerificationStatus({
              force: true,
              reason: "web_callback_pkce",
            });
          } else if (callbackKind === "partial_email_change") {
            void syncEmailVerificationStatus({
              force: true,
              reason: "web_callback_partial",
            });
          } else if (shouldAutoSyncVerification(sessionUser)) {
            const bridge = verificationBridgeRef.current;
            const skipClaim = Boolean(bridge && !bridge.isCloudReady());
            setTimeout(() => {
              if (!active || userRef.current?.id !== sessionUser.id || !shouldAutoSyncVerification(userRef.current)) {
                return;
              }
              void syncEmailVerificationStatus({
                skipClaim,
                reason: "boot",
              });
            }, 0);
          }
          return;
        }
        const offlineNow =
          typeof navigator !== "undefined" && navigator.onLine === false;
        if (
          hydrateCachedOfflineUser(offlineNow || isLikelyNetworkError(error))
        ) {
          return;
        }
        setUser(null);
        setMode("guest");
        setSyncStatus(offlineNow ? "offline" : "local");
        if (callbackKind === "verified") {
          void syncEmailVerificationStatus({
            force: true,
            reason: "web_callback",
          });
        }
      } catch (err: unknown) {
        if (!active || revision !== authRevision) return;
        const offlineNow =
          typeof navigator !== "undefined" && navigator.onLine === false;
        if (hydrateCachedOfflineUser(offlineNow || isLikelyNetworkError(err))) {
          return;
        }
        setUser(null);
        setMode("guest");
        setSyncStatus("offline");
      }
    };

    void initAuth();

    const { data: subscription } = client.auth.onAuthStateChange(
      (_event, session) => {
        if (!active) return;
        if (_event !== "INITIAL_SESSION") authRevision++;
        const sessionUser = session?.user ?? null;
        if (_event === "PASSWORD_RECOVERY" && sessionUser)
          recover(sessionUser.id);
        if (!sessionUser) {
          clearPendingPasswordRecoveryUid();
          recover(null);
        }
        if (sessionUser) {
          if (explicitSignOutRef.current && _event !== "SIGNED_IN") return;
          if (userRef.current?.id !== sessionUser.id) {
            verificationControllerRef.current = null;
            setAccountBadgesState(DEFAULT_ACCOUNT_BADGES);
            setLastSyncedAt(null);
            setSyncError(null);
          }
          explicitSignOutRef.current = false;
          userRef.current = sessionUser;
          saveCachedAuthUser(sessionUser);
          setUser(sessionUser);
          setMode("authenticated");
          setGuestPreference(false);
          setIsAuthModalOpen(false);
          if (
            _event === "USER_UPDATED" ||
            _event === "TOKEN_REFRESHED" ||
            _event === "SIGNED_IN"
          ) {
            setTimeout(() => {
              if (!active || userRef.current?.id !== sessionUser.id) return;
              const current = userRef.current;
              if (!shouldAutoSyncVerification(current)) return;
              const bridge = verificationBridgeRef.current;
              const skipClaim = Boolean(bridge && !bridge.isCloudReady());
              void syncEmailVerificationStatus({
                skipClaim,
                reason: "auth_event",
              });
            }, 0);
          }
        } else {
          const offlineNow =
            typeof navigator !== "undefined" && navigator.onLine === false;
          // NEVER drop a cached authenticated user because of an offline refresh failure
          if (_event !== "SIGNED_OUT" && !explicitSignOutRef.current && offlineNow && userRef.current) {
            setSyncStatus("offline");
            return;
          }
          if (_event === "SIGNED_OUT") clearCachedAuthUser();
          setAccountBadgesState(DEFAULT_ACCOUNT_BADGES);
          setLastSyncedAt(null);
          verificationControllerRef.current = null;
          userRef.current = null;
          setUser(null);
          setMode("guest");
          setSyncStatus("local");
          setSyncError(null);
        }
      },
    );

    return () => {
      active = false;
      subscription.subscription.unsubscribe();
    };
  }, [syncEmailVerificationStatus]);

  // Auto-trigger email verification sync on Capacitor app resume, window focus, and visibilitychange
  useEffect(() => {
    if (!supabase || mode !== "authenticated" || !user) return;

    const triggerAutoVerificationSync = (reason: VerificationSyncReason) => {
      if (modeRef.current !== "authenticated") return;
      const current = userRef.current;
      if (!current) return;
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        return;
      }
      if (
        !needsVerificationSync(
          current,
          Boolean(verificationBridgeRef.current?.isRewardClaimedLocally()),
          ineligibleRewardUidsRef.current.has(current.id),
        )
      ) {
        return;
      }
      const bridge = verificationBridgeRef.current;
      const skipClaim = Boolean(bridge && !bridge.isCloudReady());
      void syncEmailVerificationStatus({ skipClaim, reason });
    };

    const handleFocus = () => triggerAutoVerificationSync("focus");
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        triggerAutoVerificationSync("visibility");
      }
    };

    window.addEventListener("focus", handleFocus);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    let disposed = false;
    let appListenerHandle: { remove: () => Promise<void> } | null = null;
    void (async () => {
      try {
        const { Capacitor } = await import("@capacitor/core");
        if (!Capacitor.isNativePlatform()) return;
        const { App } = await import("@capacitor/app");
        const handle = await App.addListener("appStateChange", ({ isActive }) => {
          if (disposed || !isActive) return;
          triggerAutoVerificationSync("app_resume");
        });
        if (disposed) {
          void handle.remove().catch(() => {});
        } else {
          appListenerHandle = handle;
        }
      } catch {
        // Not running in native Capacitor environment
      }
    })();

    return () => {
      disposed = true;
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      if (appListenerHandle) {
        void appListenerHandle.remove().catch(() => {});
      }
    };
  }, [mode, user, syncEmailVerificationStatus]);

  const signIn = useCallback(
    async (username: string, password: string): Promise<AuthResult> => {
      if (!supabase) {
        return {
          ok: false,
          error: "Supabase is not configured. Continue as Guest instead.",
        };
      }
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        return { ok: false, error: "OFFLINE_AUTH_REQUIRED" };
      }
      const userErr = username.includes("@")
        ? null
        : validateUsername(username);
      if (userErr) return { ok: false, error: userErr };
      const passErr = validatePassword(password);
      if (passErr) return { ok: false, error: passErr };

      const email = username.includes("@")
        ? username.trim().toLowerCase()
        : usernameToAuthEmail(username);
      let data: { user: User | null } = { user: null };
      let error: { message: string } | null = null;
      try {
        const res = await supabase.auth.signInWithPassword({
          email,
          password,
        });
        if (res.error && !username.includes("@")) {
          const session = await supabase.functions.invoke("account", {
            body: { action: "login", identifier: username, password },
          });
          if (!session.error && session.data?.access_token) {
            const restored = await supabase.auth.setSession(session.data);
            if (restored.data.user) return { ok: true };
          }
        }
        data = res.data;
        error = res.error;
      } catch {
        return { ok: false, error: "OFFLINE_AUTH_REQUIRED" };
      }

      if (error) {
        const lower = error.message.toLowerCase();
        if (lower.includes("failed to fetch") || lower.includes("network")) {
          return { ok: false, error: "OFFLINE_AUTH_REQUIRED" };
        }
        const msg = lower.includes("invalid login")
          ? "Invalid username or password."
          : error.message;
        return { ok: false, error: msg };
      }

      if (data.user) {
        explicitSignOutRef.current = false;
        saveCachedAuthUser(data.user);
        setUser(data.user);
        setMode("authenticated");
        setGuestPreference(false);
        setIsAuthModalOpen(false);
      }
      return { ok: true };
    },
    [],
  );

  const signUp = useCallback(
    async (
      username: string,
      password: string,
      recovery: string,
    ): Promise<AuthResult> => {
      if (!supabase) {
        return {
          ok: false,
          error: "Supabase is not configured. Continue as Guest instead.",
        };
      }
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        return { ok: false, error: "OFFLINE_AUTH_REQUIRED" };
      }
      const trimmedUser = username.trim();
      const userErr = validateUsername(trimmedUser);
      if (userErr) return { ok: false, error: userErr };
      const passErr = validatePassword(password);
      if (passErr) return { ok: false, error: passErr };

      const email = recovery.trim().toLowerCase();
      const c = journeyCopy[readStoredLanguage()];
      if (!email.includes("@") || email.endsWith("@leveliafocus.app"))
        return { ok: false, error: c.email };
      let ticket: string | undefined;
      try {
        ticket = await snapshotGuest();
      } catch {
        return { ok: false, error: c.failed };
      }
      let data: { user: User | null; session: unknown } = {
        user: null,
        session: null,
      };
      let error: { message: string } | null = null;
      try {
        const res = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: EMAIL_REDIRECT_URL,
            data: {
              username: trimmedUser,
              guest_import: ticket,
            },
          },
        });
        data = res.data;
        error = res.error;
      } catch {
        return { ok: false, error: "OFFLINE_AUTH_REQUIRED" };
      }

      if (error) {
        const lower = error.message.toLowerCase();
        if (lower.includes("failed to fetch") || lower.includes("network")) {
          return { ok: false, error: "OFFLINE_AUTH_REQUIRED" };
        }
        const msg = lower.includes("already registered")
          ? "That username is already taken. Try signing in instead."
          : error.message;
        return { ok: false, error: msg };
      }

      if (data.user?.identities?.length) bindSnapshot(ticket, data.user.id);
      if (data.session && data.user) {
        explicitSignOutRef.current = false;
        saveCachedAuthUser(data.user);
        setUser(data.user);
        setMode("authenticated");
        setGuestPreference(false);
        setIsAuthModalOpen(false);
        return { ok: true };
      }

      if (data.user && !data.session) {
        return {
          ok: false,
          error: c.verify,
        };
      }

      return { ok: true };
    },
    [],
  );

  const signOut = useCallback(async () => {
    explicitSignOutRef.current = true;
    verificationControllerRef.current = null;
    const capturedUid = userRef.current?.id ?? null;
    clearCachedAuthUser();

    // 1. While still authenticated, best-effort flush pending saves bound to capturedUid
    if (capturedUid && beforeSignOutFlushesRef.current.size > 0) {
      const flushTasks = Array.from(beforeSignOutFlushesRef.current, fn =>
        Promise.resolve().then(() => fn(capturedUid)),
      );
      await Promise.race([
        Promise.allSettled(flushTasks),
        new Promise<void>((resolve) => setTimeout(resolve, 4000)),
      ]);
    }
    if (userRef.current && userRef.current.id !== capturedUid) return;

    // 2. Immediately clear in-memory auth refs so in-flight callbacks bail out
    userRef.current = null;
    ineligibleRewardUidsRef.current.clear();
    notifiedVerifiedTransitionRef.current.clear();
    setUser(null);
    setMode("guest");
    setSyncStatus("local");
    setSyncError(null);
    setLastSyncedAt(null);
    setAccountBadgesState(DEFAULT_ACCOUNT_BADGES);

    // 3. Cancel pending timers/debounces and reset in-memory stores to clean Guest
    onSignOutResetsRef.current.forEach((resetFn) => {
      try {
        resetFn();
      } catch {
        // Ignore individual reset errors
      }
    });

    // 4. Sign out from Supabase Auth
    if (supabase) {
      try {
        await supabase.auth.signOut();
      } catch { /* Continue local sign-out when offline. */ }
    }

    // Session preferences are disposable. UID-scoped offline saves are not.
    if (userRef.current) return;
    await clearAllAccountStorage(capturedUid, true);
    setGuestPreference(true);

    // Keep volatile edits alive if persistence failed. The keyed subtree resets either way.
    if (typeof window !== "undefined" && !hasPendingStorage()) {
      window.location.replace("/");
    }
  }, []);

  const continueAsGuest = useCallback(() => {
    setGuestPreference(true);
    setMode("guest");
    setSyncStatus("local");
    setIsAuthModalOpen(false);
  }, []);

  const openAuthModal = useCallback((tab: "signin" | "signup" = "signin") => {
    setAuthModalTab(tab);
    setIsAuthModalOpen(true);
  }, []);

  const closeAuthModal = useCallback(() => {
    setIsAuthModalOpen(false);
  }, []);

  const setSyncState = useCallback(
    (status: SyncStatus, error: string | null = null) => {
      setSyncStatus(status);
      setSyncError(error);
    },
    [],
  );

  const setAccountBadges = useCallback((badges: AccountBadges) => {
    setAccountBadgesState((prev) => {
      if (
        prev.role === badges.role &&
        prev.isPromoter === badges.isPromoter &&
        prev.isFirstTrial === badges.isFirstTrial &&
        prev.top3Finishes === badges.top3Finishes &&
        prev.resetNonce === badges.resetNonce
      ) {
        return prev;
      }
      return badges;
    });
  }, []);

  const markSyncedNow = useCallback(() => {
    setSyncStatus("synced");
    setSyncError(null);
    setLastSyncedAt(Date.now());
  }, []);

  const triggerManualSync = useCallback(() => {
    setManualSyncNonce((n) => n + 1);
  }, []);

  const triggerCloudReload = useCallback(() => {
    setCloudReloadNonce((n) => n + 1);
  }, []);

  const authUsername = useMemo(() => extractUsernameFromUser(user), [user]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      authUsername,
      mode,
      syncStatus,
      syncError,
      lastSyncedAt,
      manualSyncNonce,
      cloudReloadNonce,
      accountBadges,
      isSupabaseConfigured,
      recoveryUid,
      isAuthModalOpen,
      authModalTab,
      isSyncingVerification,
      verificationCallbackNotice,
      clearVerificationCallbackNotice,
      syncEmailVerificationStatus,
      verifyEmailOtp,
      registerVerificationSyncBridge,
      signIn,
      signUp,
      signOut,
      continueAsGuest,
      openAuthModal,
      closeAuthModal,
      setSyncState,
      setAccountBadges,
      markSyncedNow,
      triggerManualSync,
      triggerCloudReload,
      registerBeforeSignOutFlush,
      registerOnSignOutReset,
    }),
    [
      user,
      authUsername,
      mode,
      syncStatus,
      syncError,
      lastSyncedAt,
      manualSyncNonce,
      cloudReloadNonce,
      accountBadges,
      recoveryUid,
      isAuthModalOpen,
      authModalTab,
      isSyncingVerification,
      verificationCallbackNotice,
      clearVerificationCallbackNotice,
      syncEmailVerificationStatus,
      verifyEmailOtp,
      registerVerificationSyncBridge,
      signIn,
      signUp,
      signOut,
      continueAsGuest,
      openAuthModal,
      closeAuthModal,
      setSyncState,
      setAccountBadges,
      markSyncedNow,
      triggerManualSync,
      triggerCloudReload,
      registerBeforeSignOutFlush,
      registerOnSignOutReset,
    ],
  );

  return <AuthContext.Provider key={user?.id ?? mode} value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside an AuthProvider");
  }
  return ctx;
}
