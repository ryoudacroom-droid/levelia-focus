"use client";

import { useEffect, useRef } from "react";
import {
  fetchCloudSave,
  hasMeaningfulLocalProgress,
  saveCloudSnapshot,
} from "@/lib/storage";
import { useAuth } from "@/store/useAuthStore";
import { useGameStore } from "@/store/useGameStore";
import { useStudyHub } from "@/store/useStudyHubStore";

const AUTO_SAVE_DEBOUNCE_MS = 1500;

/**
 * Headless bridge connecting Auth, GameStore, and StudyHubStore to Supabase:
 * - Loads cloud save on sign-in (or migrates local progress if cloud save is empty).
 * - Debounces automatic cloud writes (1.5s) for game_state, study_hub_state, and profiles.
 */
export function CloudSyncBridge() {
  const {
    user,
    authUsername,
    mode,
    manualSyncNonce,
    setSyncState,
    markSyncedNow,
  } = useAuth();
  const { state, isHydrated, hydrateFromCloud, setUsername, pushToast } =
    useGameStore();
  const { hubState, isHubHydrated, hydrateHubFromCloud } = useStudyHub();

  const initializedUserIdRef = useRef<string | null>(null);
  const lastSyncedSignatureRef = useRef<string | null>(null);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stateRef = useRef(state);
  const hubRef = useRef(hubState);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    hubRef.current = hubState;
  }, [hubState]);

  // Reset tracking when signed out
  useEffect(() => {
    if (mode !== "authenticated" || !user) {
      initializedUserIdRef.current = null;
      lastSyncedSignatureRef.current = null;
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    }
  }, [mode, user]);

  // Initial load or local-to-cloud migration once per signed-in user
  useEffect(() => {
    if (
      mode !== "authenticated" ||
      !user ||
      !isHydrated ||
      !isHubHydrated ||
      initializedUserIdRef.current === user.id
    ) {
      return;
    }

    let cancelled = false;
    initializedUserIdRef.current = user.id;

    const runInitialSync = async () => {
      setSyncState("loading");
      const cloud = await fetchCloudSave(user.id);
      if (cancelled) return;

      if (cloud.error) {
        setSyncState("error", cloud.error);
        pushToast(
          {
            title: "Cloud Sync Pending Setup",
            description:
              "Could not reach user_saves. Run supabase/schema.sql in Supabase SQL Editor.",
            tone: "warning",
          },
          6000
        );
        return;
      }

      if (cloud.exists) {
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

        lastSyncedSignatureRef.current = JSON.stringify({
          g: nextGame,
          h: nextHub,
        });
        markSyncedNow();
        pushToast({
          title: "Cloud Save Loaded ✓",
          description: `Synced as ${authUsername}.`,
          tone: "info",
        });
        return;
      }

      // First-time cloud user: migrate local progress (if any) straight to Supabase
      let localGame = stateRef.current;
      const localHub = hubRef.current;
      const hadLocalProgress = hasMeaningfulLocalProgress(localGame, localHub);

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
        localHub
      );
      if (cancelled) return;

      if (!saved.ok) {
        setSyncState("error", saved.error ?? "Cloud migration failed.");
        pushToast(
          {
            title: "Cloud Save Error",
            description: saved.error ?? "Run supabase/schema.sql to enable sync.",
            tone: "warning",
          },
          6000
        );
        return;
      }

      lastSyncedSignatureRef.current = JSON.stringify({
        g: localGame,
        h: localHub,
      });
      markSyncedNow();
      pushToast({
        title: hadLocalProgress
          ? "Local Progress Migrated to Cloud ✓"
          : "Cloud Account Ready ✓",
        description: hadLocalProgress
          ? "Your levels, streaks, crates, and Study Hub are now backed up."
          : "Progress will auto-save to Supabase every 1.5s.",
        tone: "info",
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
    isHydrated,
    isHubHydrated,
    hydrateFromCloud,
    hydrateHubFromCloud,
    setUsername,
    setSyncState,
    markSyncedNow,
    pushToast,
  ]);

  // Debounced auto-save (1.5s) whenever GameState or StudyHubState changes
  useEffect(() => {
    if (
      mode !== "authenticated" ||
      !user ||
      !isHydrated ||
      !isHubHydrated ||
      initializedUserIdRef.current !== user.id ||
      lastSyncedSignatureRef.current === null
    ) {
      return;
    }

    const signature = JSON.stringify({ g: state, h: hubState });
    if (signature === lastSyncedSignatureRef.current) {
      return;
    }

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    debounceTimerRef.current = setTimeout(() => {
      debounceTimerRef.current = null;
      const runSave = async () => {
        setSyncState("syncing");
        const res = await saveCloudSnapshot(
          user.id,
          authUsername,
          stateRef.current,
          hubRef.current
        );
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

    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    };
  }, [
    mode,
    user,
    authUsername,
    state,
    hubState,
    isHydrated,
    isHubHydrated,
    setSyncState,
    markSyncedNow,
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
        hubRef.current
      );
      if (cancelled) return;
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
    setSyncState,
    markSyncedNow,
    pushToast,
  ]);

  return null;
}
