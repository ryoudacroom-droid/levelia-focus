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
import { DEFAULT_ACCOUNT_BADGES } from "@/lib/items-catalog";
import {
  clearAllAccountStorage,
  clearCachedAuthUser,
  getActiveStorageOwner,
  setActiveStorageOwner,
  loadCachedAuthUser,
  saveCachedAuthUser,
  setGuestPreference,
} from "@/lib/storage";
import {
  clearPendingPasswordRecoveryUid,
  extractUsernameFromUser,
  getPendingPasswordRecoveryUid,
  isSupabaseConfigured,
  supabase,
  usernameToAuthEmail,
  validatePassword,
  validateUsername,
} from "@/lib/supabase";
import type { AccountBadges } from "@/types/game";

export type AuthMode = "loading" | "authenticated" | "guest";
export type SyncStatus =
  "local" | "loading" | "syncing" | "synced" | "offline" | "error";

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
  const userRef = useRef<User | null>(null);
  const explicitSignOutRef = useRef(false);
  const beforeSignOutFlushesRef = useRef<
    Set<(capturedUid: string) => Promise<{ ok: boolean; error?: string }>>
  >(new Set());
  const onSignOutResetsRef = useRef<Set<() => void>>(new Set());

  useEffect(() => {
    userRef.current = user;
  }, [user]);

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
    if (
      mode === "guest" &&
      !sessionStorage.getItem("levelia_erasing") &&
      !explicitSignOutRef.current &&
      getActiveStorageOwner() !== "guest"
    ) {
      setActiveStorageOwner("guest");
      window.location.reload();
    }
  }, [mode]);

  // Initialize Supabase session and subscribe to auth changes
  useEffect(() => {
    const client = supabase;
    if (!client) {
      queueMicrotask(() => {
        setMode("guest");
        setSyncStatus("local");
      });
      return;
    }

    let active = true;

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
        setUser(offlineUser);
        setMode("authenticated");
        setSyncStatus("offline");
        setGuestPreference(false);
        setIsAuthModalOpen(false);
        return true;
      }
      return false;
    };

    client.auth
      .getSession()
      .then(({ data, error }) => {
        if (!active) return;
        const sessionUser = data.session?.user ?? null;
        if (sessionUser) {
          saveCachedAuthUser(sessionUser);
          setUser(sessionUser);
          setMode("authenticated");
          setGuestPreference(false);
          setIsAuthModalOpen(false);
          const pendingRecovery = getPendingPasswordRecoveryUid();
          if (pendingRecovery && pendingRecovery === sessionUser.id) {
            recover(pendingRecovery);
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
      })
      .catch((err: unknown) => {
        if (!active) return;
        const offlineNow =
          typeof navigator !== "undefined" && navigator.onLine === false;
        if (hydrateCachedOfflineUser(offlineNow || isLikelyNetworkError(err))) {
          return;
        }
        setUser(null);
        setMode("guest");
        setSyncStatus("offline");
      });

    const { data: subscription } = client.auth.onAuthStateChange(
      (_event, session) => {
        if (!active) return;
        const sessionUser = session?.user ?? null;
        if (_event === "PASSWORD_RECOVERY" && sessionUser)
          recover(sessionUser.id);
        if (!sessionUser) {
          clearPendingPasswordRecoveryUid();
          recover(null);
        }
        if (sessionUser) {
          explicitSignOutRef.current = false;
          saveCachedAuthUser(sessionUser);
          setUser(sessionUser);
          setMode("authenticated");
          setGuestPreference(false);
          setIsAuthModalOpen(false);
        } else {
          const offlineNow =
            typeof navigator !== "undefined" && navigator.onLine === false;
          // NEVER drop a cached authenticated user because of an offline refresh failure
          if (!explicitSignOutRef.current && offlineNow && userRef.current) {
            setSyncStatus("offline");
            return;
          }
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
  }, []);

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
    const capturedUid = userRef.current?.id ?? null;
    clearCachedAuthUser();

    // 1. While still authenticated, best-effort flush pending saves bound to capturedUid
    if (capturedUid && beforeSignOutFlushesRef.current.size > 0) {
      const flushTasks = Array.from(beforeSignOutFlushesRef.current).map((fn) =>
        fn(capturedUid).catch((err: unknown) => ({
          ok: false,
          error:
            err instanceof Error ? err.message : "Pre-sign-out flush failed.",
        })),
      );
      try {
        const results = await Promise.race([
          Promise.all(flushTasks),
          new Promise<Array<{ ok: boolean; error?: string }>>((resolve) =>
            setTimeout(
              () =>
                resolve([{ ok: false, error: "Sign-out flush timed out." }]),
              4000,
            ),
          ),
        ]);
        const failed = results.find((r) => !r.ok);
        if (failed && typeof console !== "undefined") {
          console.warn(
            "[Levelia Auth] Pre-sign-out flush warning:",
            failed.error,
          );
        }
      } catch (err) {
        if (typeof console !== "undefined") {
          console.warn("[Levelia Auth] Pre-sign-out flush error:", err);
        }
      }
    }

    // 2. Immediately clear in-memory auth refs so in-flight callbacks bail out
    userRef.current = null;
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
      } catch (err) {
        if (typeof console !== "undefined") {
          console.warn("[Levelia Auth] supabase.auth.signOut error:", err);
        }
      }
    }

    // 5. Clear this UID and its session, keeping other local profiles.
    await clearAllAccountStorage(capturedUid);
    setGuestPreference(true);

    // 6. Hard-navigate to entry route so zero stale closures or React state survive
    if (typeof window !== "undefined") {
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

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside an AuthProvider");
  }
  return ctx;
}
