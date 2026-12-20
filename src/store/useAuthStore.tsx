"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { User } from "@supabase/supabase-js";
import { DEFAULT_ACCOUNT_BADGES } from "@/lib/items-catalog";
import {
  clearActiveTimerSession,
  getGuestPreference,
  setGuestPreference,
} from "@/lib/storage";
import {
  extractUsernameFromUser,
  isSupabaseConfigured,
  supabase,
  usernameToAuthEmail,
  validatePassword,
  validateUsername,
} from "@/lib/supabase";
import type { AccountBadges } from "@/types/game";

export type AuthMode = "loading" | "authenticated" | "guest";
export type SyncStatus =
  | "local"
  | "loading"
  | "syncing"
  | "synced"
  | "offline"
  | "error";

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
  isAuthModalOpen: boolean;
  authModalTab: "signin" | "signup";
  signIn: (username: string, password: string) => Promise<AuthResult>;
  signUp: (username: string, password: string) => Promise<AuthResult>;
  signOut: () => Promise<void>;
  continueAsGuest: () => void;
  openAuthModal: (tab?: "signin" | "signup") => void;
  closeAuthModal: () => void;
  setSyncState: (status: SyncStatus, error?: string | null) => void;
  setAccountBadges: (badges: AccountBadges) => void;
  markSyncedNow: () => void;
  triggerManualSync: () => void;
  triggerCloudReload: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [mode, setMode] = useState<AuthMode>(() =>
    isSupabaseConfigured ? "loading" : "guest"
  );
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(() =>
    isSupabaseConfigured ? "local" : "local"
  );
  const [syncError, setSyncError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [manualSyncNonce, setManualSyncNonce] = useState(0);
  const [cloudReloadNonce, setCloudReloadNonce] = useState(0);
  const [accountBadges, setAccountBadgesState] = useState<AccountBadges>(
    DEFAULT_ACCOUNT_BADGES
  );
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authModalTab, setAuthModalTab] = useState<"signin" | "signup">(
    "signin"
  );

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

    client.auth.getSession().then(({ data }) => {
      if (!active) return;
      const sessionUser = data.session?.user ?? null;
      if (sessionUser) {
        setUser(sessionUser);
        setMode("authenticated");
        setGuestPreference(false);
        setIsAuthModalOpen(false);
      } else {
        setUser(null);
        setMode("guest");
        setSyncStatus("local");
        // Show the Auth Gate once on first visit if user hasn't picked Guest mode
        if (!getGuestPreference()) {
          setIsAuthModalOpen(true);
        }
      }
    });

    const { data: subscription } = client.auth.onAuthStateChange(
      (_event, session) => {
        if (!active) return;
        const sessionUser = session?.user ?? null;
        if (sessionUser) {
          setUser(sessionUser);
          setMode("authenticated");
          setGuestPreference(false);
          setIsAuthModalOpen(false);
        } else {
          setUser(null);
          setMode("guest");
          setSyncStatus("local");
          setSyncError(null);
        }
      }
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
      const userErr = validateUsername(username);
      if (userErr) return { ok: false, error: userErr };
      const passErr = validatePassword(password);
      if (passErr) return { ok: false, error: passErr };

      const email = usernameToAuthEmail(username);
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (error) {
        const msg =
          error.message.toLowerCase().includes("invalid login")
            ? "Invalid username or password."
            : error.message;
        return { ok: false, error: msg };
      }

      if (data.user) {
        setUser(data.user);
        setMode("authenticated");
        setGuestPreference(false);
        setIsAuthModalOpen(false);
      }
      return { ok: true };
    },
    []
  );

  const signUp = useCallback(
    async (username: string, password: string): Promise<AuthResult> => {
      if (!supabase) {
        return {
          ok: false,
          error: "Supabase is not configured. Continue as Guest instead.",
        };
      }
      const trimmedUser = username.trim();
      const userErr = validateUsername(trimmedUser);
      if (userErr) return { ok: false, error: userErr };
      const passErr = validatePassword(password);
      if (passErr) return { ok: false, error: passErr };

      const email = usernameToAuthEmail(trimmedUser);
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            username: trimmedUser,
          },
        },
      });

      if (error) {
        const lower = error.message.toLowerCase();
        const msg = lower.includes("already registered")
          ? "That username is already taken. Try signing in instead."
          : error.message;
        return { ok: false, error: msg };
      }

      if (data.session && data.user) {
        setUser(data.user);
        setMode("authenticated");
        setGuestPreference(false);
        setIsAuthModalOpen(false);
        return { ok: true };
      }

      if (data.user && !data.session) {
        return {
          ok: false,
          error:
            "Account created, but email confirmation is enabled in Supabase Auth. Disable 'Confirm email' in Supabase Dashboard -> Authentication -> Providers -> Email for instant username sign-up.",
        };
      }

      return { ok: true };
    },
    []
  );

  const signOut = useCallback(async () => {
    if (supabase) {
      await supabase.auth.signOut();
    }
    setUser(null);
    setMode("guest");
    setSyncStatus("local");
    setSyncError(null);
    setLastSyncedAt(null);
    setAccountBadgesState(DEFAULT_ACCOUNT_BADGES);
    setGuestPreference(true);
    clearActiveTimerSession();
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
    []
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
    ]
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
