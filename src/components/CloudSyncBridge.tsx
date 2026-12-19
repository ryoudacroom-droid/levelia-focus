"use client";

import { useCallback, useEffect, useRef } from "react";
import {
  clearAllStorage,
  fetchCloudProfile,
  fetchCloudSave,
  getLocalResetNonce,
  hasMeaningfulLocalProgress,
  saveCloudSnapshot,
  setLocalResetNonce,
  type CloudProfileRow,
} from "@/lib/storage";
import { useAuth } from "@/store/useAuthStore";
import { useGameStore } from "@/store/useGameStore";
import { useStudyHub } from "@/store/useStudyHubStore";
import type { AccountBadges } from "@/types/game";

const AUTO_SAVE_DEBOUNCE_MS = 1500;

function toAccountBadges(profile: CloudProfileRow | null): AccountBadges {
  if (!profile) {
    return {
      role: "user",
      isPromoter: false,
      isFirstTrial: false,
      top3Finishes: 0,
      resetNonce: 0,
    };
  }
  return {
    role: profile.role ?? "user",
    isPromoter: Boolean(profile.is_promoter),
    isFirstTrial: Boolean(profile.is_first_trial),
    top3Finishes:
      typeof profile.top3_finishes === "number" ? profile.top3_finishes : 0,
    resetNonce:
      typeof profile.reset_nonce === "number" ? profile.reset_nonce : 0,
  };
}

/**
 * Server-authoritative Supabase Cloud Sync Bridge:
 * - ALWAYS fetches profiles + user_saves BEFORE enabling debounced auto-save.
 * - Compares cloud reset_nonce against localStorage; if cloud is newer, wipes
 *   stale local data and hydrates strictly from cloud.
 * - Checks reset_nonce & role/badge updates on tab focus/visibility change.
 * - Guards every auto-save write so stale open tabs cannot overwrite a reset.
 */
export function CloudSyncBridge() {
  const {
    user,
    authUsername,
    mode,
    manualSyncNonce,
    cloudReloadNonce,
    setSyncState,
    setAccountBadges,
    markSyncedNow,
  } = useAuth();
  const { state, isHydrated, hydrateFromCloud, setUsername, pushToast } =
    useGameStore();
  const { hubState, isHubHydrated, hydrateHubFromCloud } = useStudyHub();

  const initializedUserKeyRef = useRef<string | null>(null);
  const lastSyncedSignatureRef = useRef<string | null>(null);
  const knownResetNonceRef = useRef<number>(0);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stateRef = useRef(state);
  const hubRef = useRef(hubState);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    hubRef.current = hubState;
  }, [hubState]);

  const cancelPendingWrite = useCallback(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
  }, []);

  // Reset tracking when signed out
  useEffect(() => {
    if (mode !== "authenticated" || !user) {
      initializedUserKeyRef.current = null;
      lastSyncedSignatureRef.current = null;
      knownResetNonceRef.current = 0;
      cancelPendingWrite();
    }
  }, [mode, user, cancelPendingWrite]);

  // Authoritative initial cloud load (runs on sign-in, reload, or forced cloud reload)
  useEffect(() => {
    if (
      mode !== "authenticated" ||
      !user ||
      !isHydrated ||
      !isHubHydrated
    ) {
      return;
    }

    const syncKey = `${user.id}:${cloudReloadNonce}`;
    if (initializedUserKeyRef.current === syncKey) {
      return;
    }

    let cancelled = false;
    initializedUserKeyRef.current = syncKey;
    // Block auto-save until authoritative cloud fetch finishes
    lastSyncedSignatureRef.current = null;
    cancelPendingWrite();

    const runInitialSync = async () => {
      setSyncState("loading");
      const cloud = await fetchCloudSave(user.id);
      if (cancelled) return;

      if (cloud.error) {
        setSyncState("error", cloud.error);
        pushToast(
          {
            title: "Cloud Sync Pending Setup",
            description: cloud.error,
            tone: "warning",
          },
          6000
        );
        return;
      }

      const badges = toAccountBadges(cloud.profile);
      setAccountBadges(badges);

      const localNonce = getLocalResetNonce(user.id);
      const serverResetDetected = badges.resetNonce > localNonce;
      knownResetNonceRef.current = badges.resetNonce;

      if (cloud.exists) {
        if (serverResetDetected) {
          clearAllStorage();
        }

        let nextGame = stateRef.current;
        const nextHub = cloud.studyHubState ?? hubRef.current;

        if (cloud.gameState) {
          nextGame = hydrateFromCloud(cloud.gameState);
          stateRef.current = nextGame;
        }
        if (cloud.studyHubState) {
          hydrateHubFromCloud(cloud.studyHubState);
          hubRef.current = cloud.studyHubState;
        }

        setLocalResetNonce(user.id, badges.resetNonce);
        lastSyncedSignatureRef.current = JSON.stringify({
          g: nextGame,
          h: nextHub,
        });
        markSyncedNow();

        pushToast({
          title: serverResetDetected
            ? "Account Reset Applied from Cloud"
            : "Cloud Save Loaded ✓",
          description: serverResetDetected
            ? "Stale local data was cleared to match your fresh cloud save."
            : `Synced as ${authUsername}.`,
          tone: serverResetDetected ? "warning" : "info",
        });
        return;
      }

      // First-time cloud user: migrate local progress (unless a server reset occurred)
      let localGame = stateRef.current;
      const localHub = hubRef.current;
      const hadLocalProgress =
        !serverResetDetected &&
        hasMeaningfulLocalProgress(localGame, localHub);

      if (serverResetDetected) {
        clearAllStorage();
      }

      if (localGame.profile.username === "Wanderer" && authUsername) {
        localGame = {
          ...localGame,
          profile: { ...localGame.profile, username: authUsername },
        };
        setUsername(authUsername);
      }

      setSyncState("syncing");
      const saved = await saveCloudSnapshot(
        user.id,
        authUsername,
        localGame,
        localHub,
        badges.resetNonce
      );
      if (cancelled) return;

      if (!saved.ok) {
        setSyncState("error", saved.error ?? "Cloud migration failed.");
        return;
      }

      const resolvedBadges = saved.profile
        ? toAccountBadges(saved.profile)
        : badges;
      if (saved.profile) {
        setAccountBadges(resolvedBadges);
        knownResetNonceRef.current = resolvedBadges.resetNonce;
      }

      setLocalResetNonce(user.id, resolvedBadges.resetNonce);
      lastSyncedSignatureRef.current = JSON.stringify({
        g: localGame,
        h: localHub,
      });
      markSyncedNow();
      pushToast({
        title: hadLocalProgress
          ? "Local Progress Migrated to Cloud ✓"
          : "Cloud Account Ready ✓",
        description:
          resolvedBadges.role === "owner"
            ? "Welcome back, Owner! Owner Panel & Trio unlocked."
            : hadLocalProgress
            ? "Your levels, streaks, crates, and Study Hub are now backed up."
            : "Progress will auto-save to Supabase every 1.5s.",
        tone: resolvedBadges.role === "owner" ? "level" : "info",
      });
    };

    void runInitialSync();

    return () => {
      cancelled = true;
    };
  }, [
    mode,
    user,
    authUsername,
    cloudReloadNonce,
    isHydrated,
    isHubHydrated,
    hydrateFromCloud,
    hydrateHubFromCloud,
    setUsername,
    setSyncState,
    setAccountBadges,
    markSyncedNow,
    cancelPendingWrite,
    pushToast,
  ]);

  // Lightweight focus / visibility check for server resets & badge/role changes
  useEffect(() => {
    if (mode !== "authenticated" || !user) return;

    const checkRemoteProfile = async () => {
      if (document.visibilityState === "hidden") return;
      const { profile } = await fetchCloudProfile(user.id);
      if (!profile) return;
      const remoteBadges = toAccountBadges(profile);
      setAccountBadges(remoteBadges);

      if (remoteBadges.resetNonce > knownResetNonceRef.current) {
        cancelPendingWrite();
        lastSyncedSignatureRef.current = null;
        initializedUserKeyRef.current = null;
        // Re-pull fresh cloud save strictly
        const fresh = await fetchCloudSave(user.id);
        if (fresh.exists) {
          clearAllStorage();
          let nextGame = stateRef.current;
          const nextHub = fresh.studyHubState ?? hubRef.current;
          if (fresh.gameState) {
            nextGame = hydrateFromCloud(fresh.gameState);
            stateRef.current = nextGame;
          }
          if (fresh.studyHubState) {
            hydrateHubFromCloud(fresh.studyHubState);
            hubRef.current = fresh.studyHubState;
          }
          knownResetNonceRef.current = remoteBadges.resetNonce;
          setLocalResetNonce(user.id, remoteBadges.resetNonce);
          initializedUserKeyRef.current = `${user.id}:${cloudReloadNonce}`;
          lastSyncedSignatureRef.current = JSON.stringify({
            g: nextGame,
            h: nextHub,
          });
          markSyncedNow();
          pushToast({
            title: "Account Reset Applied from Cloud",
            description: "Your device was synced to the fresh server reset.",
            tone: "warning",
          });
        }
      }
    };

    window.addEventListener("focus", checkRemoteProfile);
    document.addEventListener("visibilitychange", checkRemoteProfile);
    return () => {
      window.removeEventListener("focus", checkRemoteProfile);
      document.removeEventListener("visibilitychange", checkRemoteProfile);
    };
  }, [
    mode,
    user,
    cloudReloadNonce,
    cancelPendingWrite,
    hydrateFromCloud,
    hydrateHubFromCloud,
    setAccountBadges,
    markSyncedNow,
    pushToast,
  ]);

  // Debounced auto-save (1.5s) whenever GameState or StudyHubState changes
  useEffect(() => {
    const syncKey = user ? `${user.id}:${cloudReloadNonce}` : null;
    if (
      mode !== "authenticated" ||
      !user ||
      !isHydrated ||
      !isHubHydrated ||
      initializedUserKeyRef.current !== syncKey ||
      lastSyncedSignatureRef.current === null
    ) {
      return;
    }

    const signature = JSON.stringify({ g: state, h: hubState });
    if (signature === lastSyncedSignatureRef.current) {
      return;
    }

    cancelPendingWrite();

    debounceTimerRef.current = setTimeout(() => {
      debounceTimerRef.current = null;
      const runSave = async () => {
        setSyncState("syncing");
        const res = await saveCloudSnapshot(
          user.id,
          authUsername,
          stateRef.current,
          hubRef.current,
          knownResetNonceRef.current
        );
        if (res.staleResetNonce) {
          // Remote reset happened while tab was open: discard local and re-hydrate
          lastSyncedSignatureRef.current = null;
          initializedUserKeyRef.current = null;
          const fresh = await fetchCloudSave(user.id);
          if (fresh.exists && fresh.profile) {
            clearAllStorage();
            const freshBadges = toAccountBadges(fresh.profile);
            setAccountBadges(freshBadges);
            knownResetNonceRef.current = freshBadges.resetNonce;
            setLocalResetNonce(user.id, freshBadges.resetNonce);
            let nextGame = stateRef.current;
            const nextHub = fresh.studyHubState ?? hubRef.current;
            if (fresh.gameState) {
              nextGame = hydrateFromCloud(fresh.gameState);
              stateRef.current = nextGame;
            }
            if (fresh.studyHubState) {
              hydrateHubFromCloud(fresh.studyHubState);
              hubRef.current = fresh.studyHubState;
            }
            initializedUserKeyRef.current = `${user.id}:${cloudReloadNonce}`;
            lastSyncedSignatureRef.current = JSON.stringify({
              g: nextGame,
              h: nextHub,
            });
            markSyncedNow();
            pushToast({
              title: "Account Reset Applied from Cloud",
              description: "Stale local changes were discarded.",
              tone: "warning",
            });
          }
          return;
        }
        if (!res.ok) {
          setSyncState("error", res.error ?? "Sync failed");
          return;
        }
        lastSyncedSignatureRef.current = JSON.stringify({
          g: stateRef.current,
          h: hubRef.current,
        });
        markSyncedNow();
      };
      void runSave();
    }, AUTO_SAVE_DEBOUNCE_MS);

    return cancelPendingWrite;
  }, [
    mode,
    user,
    authUsername,
    cloudReloadNonce,
    state,
    hubState,
    isHydrated,
    isHubHydrated,
    cancelPendingWrite,
    hydrateFromCloud,
    hydrateHubFromCloud,
    setAccountBadges,
    setSyncState,
    markSyncedNow,
    pushToast,
  ]);

  // Manual sync trigger from UI
  useEffect(() => {
    if (
      manualSyncNonce === 0 ||
      mode !== "authenticated" ||
      !user ||
      !isHydrated ||
      !isHubHydrated
    ) {
      return;
    }

    let cancelled = false;
    const runManual = async () => {
      setSyncState("syncing");
      const res = await saveCloudSnapshot(
        user.id,
        authUsername,
        stateRef.current,
        hubRef.current,
        knownResetNonceRef.current
      );
      if (cancelled) return;
      if (res.staleResetNonce) {
        const fresh = await fetchCloudSave(user.id);
        if (fresh.exists && fresh.profile) {
          clearAllStorage();
          const freshBadges = toAccountBadges(fresh.profile);
          setAccountBadges(freshBadges);
          knownResetNonceRef.current = freshBadges.resetNonce;
          setLocalResetNonce(user.id, freshBadges.resetNonce);
          if (fresh.gameState) hydrateFromCloud(fresh.gameState);
          if (fresh.studyHubState) hydrateHubFromCloud(fresh.studyHubState);
          markSyncedNow();
          pushToast({
            title: "Account Reset Applied from Cloud",
            description: "Stale local changes were replaced.",
            tone: "warning",
          });
        }
        return;
      }
      if (!res.ok) {
        setSyncState("error", res.error ?? "Sync failed");
        pushToast({
          title: "Manual Sync Failed",
          description: res.error ?? "Check connection or Supabase schema.",
          tone: "warning",
        });
        return;
      }
      lastSyncedSignatureRef.current = JSON.stringify({
        g: stateRef.current,
        h: hubRef.current,
      });
      markSyncedNow();
      pushToast({
        title: "Synced to Cloud ✓",
        description: "Latest stats and Study Hub saved.",
        tone: "info",
      });
    };
    void runManual();

    return () => {
      cancelled = true;
    };
  }, [
    manualSyncNonce,
    mode,
    user,
    authUsername,
    isHydrated,
    isHubHydrated,
    hydrateFromCloud,
    hydrateHubFromCloud,
    setAccountBadges,
    setSyncState,
    markSyncedNow,
    pushToast,
  ]);

  return null;
}
