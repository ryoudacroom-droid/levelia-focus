"use client";
import {importGuest} from "@/lib/guest-import";
import {needsVerificationSync} from "@/lib/email-verification";
import {journeyCopy,readStoredLanguage} from "@/lib/i18n";

import { useCallback, useEffect, useRef } from "react";
import type { User } from "@supabase/supabase-js";
import { createInitialGameState } from "@/lib/rpg-engine";
import {
  clearActiveTimerSession,
  getGameStorageKey,
  getStudyHubStorageKey,
  retryPendingStorage,
  snapshotIsCurrent,
  takeStorageUpdate,
  createInitialStudyHubState,
  fetchCloudSave,
  getActiveStorageOwner,
  getLocalResetNonce,
  resolveSignInHydrationPlan,
  saveCloudSnapshot,
  setActiveStorageOwner,
  setLocalResetNonce,
  type CloudProfileRow,
} from "@/lib/storage";
import { syncStudyBodiesWithCloud } from "@/lib/study-content-sync";
import {
  didRemoteContributeChanges,
  progressFingerprint,
  stableStringify,
} from "@/lib/sync-merge";
import { useAuth } from "@/store/useAuthStore";
import { useGameStore } from "@/store/useGameStore";
import { useInbox } from "@/store/useInboxStore";
import { useLanguage } from "@/store/useLanguageStore";
import { useStudyHub } from "@/store/useStudyHubStore";
import type { AccountBadges, GameState } from "@/types/game";

const AUTO_SAVE_DEBOUNCE_MS = 1500;
const RESUME_THROTTLE_MS = 10_000;
const MAX_CONFLICT_RETRIES = 3;

type SyncReason =
  | "boot"
  | "progress"
  | "edit"
  | "resume"
  | "online"
  | "exit"
  | "manual"
  | "rerun";

interface SyncResult {
  ok: boolean;
  offline?: boolean;
  skipped?: boolean;
  action?: "loaded" | "initialized" | "pushed" | "up_to_date";
  error?: string;
}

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
 * Safe cross-device Supabase Cloud Sync Bridge:
 * - Always executes Pull -> Monotonic Merge -> Conditional Push (never blindly
 *   overwrites cloud state with a stale local snapshot).
 * - Uses single-flight locking + automatic follow-up rerun if local state
 *   changes mid-sync.
 * - Uses optimistic concurrency (`updated_at`) on `user_saves` updates.
 * - Flushes immediately on high-value progress events (Pomodoro, EXP, crates,
 *   MCQ/study progress), debounces routine edits (1.5s), re-pulls on focus /
 *   visibilitychange(visible) / online, and best-effort flushes on hidden /
 *   pagehide.
 * - Preserves strict server-initiated account reset handling (`reset_nonce`).
 */
export function CloudSyncBridge() {
  const {
    user,
    authUsername,
    mode,
    manualSyncNonce,
    cloudReloadNonce,
    verificationCallbackNotice,
    clearVerificationCallbackNotice,
    syncEmailVerificationStatus,
    registerVerificationSyncBridge,
    setSyncState,
    setAccountBadges,
    markSyncedNow,
    triggerCloudReload,
    registerBeforeSignOutFlush,
    registerOnSignOutReset,
  } = useAuth();
  const {
    state,
    isHydrated,
    hydrateFromCloud,
    applyMergedState,
    pushToast,
  } = useGameStore();
  const { hubState, isHubHydrated, hydrateHubFromCloud, applyMergedHub } =
    useStudyHub();
  const { refreshInbox } = useInbox();
  const { isAr } = useLanguage();

  const firstSyncDoneKeyRef = useRef<string | null>(null);
  const bootedKeyRef = useRef<string | null>(null);
  const lastSyncedSignatureRef = useRef<string | null>(null);
  const lastFingerprintRef = useRef<string | null>(null);
  const knownResetNonceRef = useRef<number>(0);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlightRef = useRef<Promise<SyncResult> | null>(null);
  const rerunRef = useRef<boolean>(false);
  const lastResumeAtRef = useRef<number>(0);
  const wasOfflineRef = useRef<boolean>(false);
  const isArRef = useRef<boolean>(isAr);
  const lastBodySyncSigRef = useRef<string | null>(null);
  const bodySyncInFlightRef = useRef<boolean>(false);

  const stateRef = useRef(state);
  const hubRef = useRef(hubState);
  const userRef = useRef(user);
  const authUsernameRef = useRef(authUsername);
  const modeRef = useRef(mode);
  const cloudReloadNonceRef = useRef(cloudReloadNonce);
  const requestSyncRef = useRef<(reason: SyncReason) => Promise<SyncResult>>(
    async () => ({ ok: false, skipped: true })
  );

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    hubRef.current = hubState;
  }, [hubState]);

  useEffect(() => {
    userRef.current = user;
    return () => { userRef.current = null; };
  }, [user]);

  useEffect(() => {
    authUsernameRef.current = authUsername;
  }, [authUsername]);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    cloudReloadNonceRef.current = cloudReloadNonce;
  }, [cloudReloadNonce]);

  useEffect(() => {
    isArRef.current = isAr;
  }, [isAr]);

  const schedulePostBootVerificationSync = useCallback(
    (targetUser: User, gameAfterBoot: GameState, syncReason: SyncReason) => {
      if (syncReason !== "boot") return;
      if (
        needsVerificationSync(
          targetUser,
          Boolean(gameAfterBoot.journey?.recoveryEmailRewardClaimed)
        )
      ) {
        setTimeout(() => {
          if (
            modeRef.current === "authenticated" &&
            userRef.current?.id === targetUser.id
          ) {
            void syncEmailVerificationStatus({ reason: "cloud_boot_ready" });
          }
        }, 0);
      }
    },
    [syncEmailVerificationStatus]
  );

  // Register verification sync hooks so AuthProvider can read reward state and trigger reloads/toasts
  useEffect(() => {
    return registerVerificationSyncBridge({
      isCloudReady: () => {
        const currentUser = userRef.current;
        if (!currentUser || modeRef.current !== "authenticated") return false;
        const syncKey = `${currentUser.id}:${cloudReloadNonceRef.current}`;
        return firstSyncDoneKeyRef.current === syncKey;
      },
      isRewardClaimedLocally: () =>
        Boolean(stateRef.current.journey?.recoveryEmailRewardClaimed),
      onRewardClaimedOrUpdated: () => {
        triggerCloudReload();
        void refreshInbox();
      },
      pushToast: (toast, durationMs) => pushToast(toast, durationMs),
    });
  }, [registerVerificationSyncBridge, triggerCloudReload, refreshInbox, pushToast]);

  // Display localized cross-browser auth callback notices (PKCE mismatch, expired link, step-1 email change)
  useEffect(() => {
    if (!verificationCallbackNotice) return;
    const copy = journeyCopy[readStoredLanguage()];
    if (verificationCallbackNotice.kind === "pkce_mismatch") {
      pushToast(
        {
          title: copy.pkceMismatchTitle,
          description: copy.pkceMismatchDesc,
          tone: "warning",
        },
        8000
      );
    } else if (verificationCallbackNotice.kind === "expired_or_invalid") {
      pushToast(
        {
          title: copy.linkExpiredTitle,
          description: copy.linkExpiredDesc,
          tone: "warning",
        },
        8000
      );
    } else if (verificationCallbackNotice.kind === "partial_email_change") {
      pushToast(
        {
          title: copy.emailChangeStepOne,
          tone: "info",
        },
        8000
      );
    }
    clearVerificationCallbackNotice();
  }, [verificationCallbackNotice, clearVerificationCallbackNotice, pushToast]);

  const cancelPendingWrite = useCallback(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
  }, []);

  const triggerStudyBodySweep = useCallback(
    (uid: string, force = false) => {
      if (bodySyncInFlightRef.current) return;
      if (typeof navigator !== "undefined" && navigator.onLine === false) return;
      const files = hubRef.current.files;
      const sig = `${uid}:${files.map((f) => f.id).sort().join(",")}`;
      if (!force && lastBodySyncSigRef.current === sig) return;
      bodySyncInFlightRef.current = true;
      void syncStudyBodiesWithCloud(uid, files)
        .then((res) => {
          if (!res.error && !res.skipped) {
            lastBodySyncSigRef.current = sig;
          }
        })
        .catch(() => { lastBodySyncSigRef.current = null; })
        .finally(() => {
          bodySyncInFlightRef.current = false;
        });
    },
    []
  );

  const mergeStorageChanges = useCallback((uid: string) => {
    const { game, hub } = takeStorageUpdate(uid);
    if (game) stateRef.current = applyMergedState(game, uid);
    if (hub) hubRef.current = applyMergedHub(hub, uid);
    if (game || hub) setActiveStorageOwner(uid);
  }, [applyMergedState, applyMergedHub]);

  useEffect(() => {
    if (!isHydrated || !isHubHydrated || mode === "loading") return;
    const uid = user?.id ?? "guest";
    const onStorage = (event: StorageEvent) => {
      if (event.key === getGameStorageKey(uid) || event.key === getStudyHubStorageKey(uid)) {
        mergeStorageChanges(uid);
      }
    };
    const recover = () => {
      mergeStorageChanges(uid);
      retryPendingStorage(uid);
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener("focus", recover);
    window.addEventListener("online", recover);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("focus", recover);
      window.removeEventListener("online", recover);
    };
  }, [isHydrated, isHubHydrated, mode, user?.id, mergeStorageChanges]);

  const performSync = useCallback(
    async (reason: SyncReason): Promise<SyncResult> => {
      const currentUser = userRef.current;
      const currentMode = modeRef.current;
      const currentAuthUsername = authUsernameRef.current;
      const currentReloadNonce = cloudReloadNonceRef.current;

      if (!isHydrated || !isHubHydrated || currentMode !== "authenticated" || !currentUser) {
        return { ok: false, skipped: true };
      }

      const syncKey = `${currentUser.id}:${currentReloadNonce}`;
      const isFirstForKey = firstSyncDoneKeyRef.current !== syncKey;

      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        wasOfflineRef.current = true;
        setSyncState("offline");
        return { ok: false, offline: true };
      }

      const reconnectingFromOffline = reason === "online" || wasOfflineRef.current;

      setSyncState(isFirstForKey ? "loading" : "syncing");

      const stillActive = () =>
        modeRef.current === "authenticated" &&
        userRef.current?.id === currentUser.id &&
        cloudReloadNonceRef.current === currentReloadNonce;

      if(isFirstForKey){
        try{await importGuest(currentUser)}
        catch {
          if (stillActive()) setSyncState("error", journeyCopy[readStoredLanguage()].failed);
          return { ok: false, error: "import" };
        }
        if(!stillActive())return {ok:false,skipped:true};
      }
      for (let attempt = 0; attempt < MAX_CONFLICT_RETRIES; attempt += 1) {
        const cloud = await fetchCloudSave(currentUser.id);
        if (!stillActive()) return { ok: false, skipped: true };

        if (cloud.error) {
          const isOffline =
            typeof navigator !== "undefined" && navigator.onLine === false;
          if (isOffline) wasOfflineRef.current = true;
          setSyncState(isOffline ? "offline" : "error", cloud.error);
          if (isFirstForKey && !isOffline && reason === "boot") {
            pushToast(
              {
                title: "Cloud Sync Pending Setup",
                description: cloud.error,
                tone: "warning",
              },
              6000
            );
          }
          return { ok: false, offline: isOffline, error: cloud.error };
        }

        const badges = toAccountBadges(cloud.profile);
        setAccountBadges(badges);

        const baselineNonce = isFirstForKey
          ? getLocalResetNonce(currentUser.id)
          : knownResetNonceRef.current;
        const serverResetDetected = badges.resetNonce > baselineNonce;

        // 1. Resolve strict cross-account hydration plan
        mergeStorageChanges(currentUser.id);
        retryPendingStorage(currentUser.id);
        const localOwnerUid = getActiveStorageOwner();
        const plan = resolveSignInHydrationPlan({
          cloudExists: cloud.exists,
          targetUid: currentUser.id,
          localOwnerUid,
          serverResetDetected,
        });

        // 1a. Server-initiated account reset strictly replaces local state
        if (plan === "reset_from_cloud") {
          clearActiveTimerSession();
          let nextGame = createInitialGameState(Date.now());
          const nextHub = cloud.studyHubState ?? createInitialStudyHubState(Date.now());
          if (cloud.gameState) {
            nextGame = hydrateFromCloud(cloud.gameState, currentUser.id);
          } else {
            nextGame = hydrateFromCloud(nextGame, currentUser.id);
          }
          stateRef.current = nextGame;
          hydrateHubFromCloud(nextHub, currentUser.id);
          hubRef.current = nextHub;
          setActiveStorageOwner(currentUser.id);
          knownResetNonceRef.current = badges.resetNonce;
          setLocalResetNonce(currentUser.id, badges.resetNonce);
          lastSyncedSignatureRef.current = stableStringify({
            g: nextGame,
            h: nextHub,
          });
          lastFingerprintRef.current = progressFingerprint(nextGame, nextHub);
          firstSyncDoneKeyRef.current = syncKey;
          markSyncedNow();
          pushToast({
            title: "Account Reset Applied from Cloud",
            description:
              "Stale local data was cleared to match your fresh cloud save.",
            tone: "warning",
          });
          return { ok: true, action: "loaded" };
        }

        // 2. Brand-new cloud uid: NEVER migrate localStorage into a new account!
        if (plan === "init_new_clean") {
          const now = Date.now();
          // A failed insert may have left newer offline edits under this UID.
          const retry = localOwnerUid === currentUser.id;
          const initial = createInitialGameState(now);
          const freshGame = retry ? stateRef.current : {
            ...initial,
            profile: { ...initial.profile, username: currentAuthUsername || "Wanderer" },
          };
          const freshHub = retry ? hubRef.current : createInitialStudyHubState(now);

          hydrateFromCloud(freshGame, currentUser.id);
          stateRef.current = freshGame;
          hydrateHubFromCloud(freshHub, currentUser.id);
          hubRef.current = freshHub;
          setActiveStorageOwner(currentUser.id);

          setSyncState("syncing");
          const saved = await saveCloudSnapshot(
            currentUser.id,
            currentAuthUsername,
            freshGame,
            freshHub,
            badges.resetNonce,
            null
          );
          if (!stillActive()) return { ok: false, skipped: true };

          if (saved.conflict || saved.staleResetNonce) {
            continue;
          }
          if (!saved.ok) {
            const isOffline =
              typeof navigator !== "undefined" && navigator.onLine === false;
            setSyncState(isOffline ? "offline" : "error", saved.error);
            return {
              ok: false,
              offline: isOffline,
              error: saved.error ?? "Cloud account initialization failed.",
            };
          }

          mergeStorageChanges(currentUser.id);
          if (!snapshotIsCurrent(freshGame, freshHub, stateRef.current, hubRef.current)) {
            rerunRef.current = true;
            return { ok: false, skipped: true };
          }
          const resolvedBadges = saved.profile
            ? toAccountBadges(saved.profile)
            : badges;
          if (saved.profile) {
            setAccountBadges(resolvedBadges);
          }
          knownResetNonceRef.current = resolvedBadges.resetNonce;
          setLocalResetNonce(currentUser.id, resolvedBadges.resetNonce);
          lastSyncedSignatureRef.current = stableStringify({
            g: freshGame,
            h: freshHub,
          });
          lastFingerprintRef.current = progressFingerprint(freshGame, freshHub);
          firstSyncDoneKeyRef.current = syncKey;
          markSyncedNow();
          schedulePostBootVerificationSync(currentUser, freshGame, reason);
          pushToast({
            title: "New Cloud Account Initialized ✓",
            description:
              resolvedBadges.role === "owner"
                ? "Welcome back, Owner! Owner Panel & Trio unlocked."
                : "Started fresh with clean stats. Progress auto-syncs across devices.",
            tone: resolvedBadges.role === "owner" ? "level" : "info",
          });
          return { ok: true, action: "initialized" };
        }

        // 3a. Existing account from a DIFFERENT local owner or Guest: NEVER merge cross-uid!
        if (plan === "hydrate_cloud_only") {
          const now = Date.now();
          const cloudGame =
            cloud.gameState ??
            (() => {
              const g = createInitialGameState(now);
              g.profile.username = currentAuthUsername || "Wanderer";
              return g;
            })();
          const cloudHub = cloud.studyHubState ?? createInitialStudyHubState(now);

          const finalGame = hydrateFromCloud(cloudGame, currentUser.id);
          stateRef.current = finalGame;
          hydrateHubFromCloud(cloudHub, currentUser.id);
          hubRef.current = cloudHub;
          setActiveStorageOwner(currentUser.id);

          const finalSig = stableStringify({ g: finalGame, h: cloudHub });
          knownResetNonceRef.current = badges.resetNonce;
          setLocalResetNonce(currentUser.id, badges.resetNonce);
          lastSyncedSignatureRef.current = finalSig;
          lastFingerprintRef.current = progressFingerprint(finalGame, cloudHub);
          firstSyncDoneKeyRef.current = syncKey;
          markSyncedNow();
          schedulePostBootVerificationSync(currentUser, finalGame, reason);
          pushToast({
            title: "Cloud Profile Loaded ✓",
            description: `Synced as ${currentAuthUsername}.`,
            tone: "info",
          });
          return { ok: true, action: "loaded" };
        }

        // 3b. Same-uid path: Pull -> Monotonic Merge -> Conditional Push
        const localGameBefore = stateRef.current;
        const localHubBefore = hubRef.current;
        const cloudSig = stableStringify({
          g: cloud.gameState,
          h: cloud.studyHubState,
        });

        const finalGame = cloud.gameState
          ? applyMergedState(cloud.gameState, currentUser.id)
          : localGameBefore;
        const finalHub = cloud.studyHubState
          ? applyMergedHub(cloud.studyHubState, currentUser.id)
          : localHubBefore;

        stateRef.current = finalGame;
        hubRef.current = finalHub;
        const finalSig = stableStringify({ g: finalGame, h: finalHub });
        const finalFp = progressFingerprint(finalGame, finalHub);
        const isSelfEcho =
          lastSyncedSignatureRef.current !== null &&
          cloudSig === lastSyncedSignatureRef.current;
        const remoteContributed =
          !isSelfEcho &&
          didRemoteContributeChanges(
            localGameBefore,
            cloud.gameState,
            finalGame,
            localHubBefore,
            finalHub
          );

        if (finalSig === cloudSig) {
          knownResetNonceRef.current = badges.resetNonce;
          setLocalResetNonce(currentUser.id, badges.resetNonce);
          lastSyncedSignatureRef.current = finalSig;
          lastFingerprintRef.current = finalFp;
          firstSyncDoneKeyRef.current = syncKey;
          markSyncedNow();
          schedulePostBootVerificationSync(currentUser, finalGame, reason);
          triggerStudyBodySweep(
            currentUser.id,
            reconnectingFromOffline ||
              isFirstForKey ||
              reason === "manual" ||
              reason === "resume"
          );

          if (reconnectingFromOffline) {
            wasOfflineRef.current = false;
            pushToast({
              title: isArRef.current
                ? "عاد الاتصال · تمت مزامنة التقدم"
                : "Back online · Progress synced",
              tone: "info",
            });
          } else if (isFirstForKey) {
            pushToast({
              title: "Cloud Save Loaded ✓",
              description: `Synced as ${currentAuthUsername}.`,
              tone: "info",
            });
          } else if (remoteContributed) {
            pushToast({
              title: "Progress synced from another device ✓",
              description: "Latest sessions and edits merged safely.",
              tone: "info",
            });
          }
          return { ok: true, action: isFirstForKey ? "loaded" : "up_to_date" };
        }

        // Merged state has newer/additional data — push conditionally on updated_at
        setSyncState("syncing");
        const saved = await saveCloudSnapshot(
          currentUser.id,
          currentAuthUsername,
          finalGame,
          finalHub,
          badges.resetNonce,
          cloud.updatedAt
        );
        if (!stillActive()) return { ok: false, skipped: true };

        if (saved.conflict || saved.staleResetNonce) {
          continue;
        }

        if (!saved.ok) {
          const isOffline =
            typeof navigator !== "undefined" && navigator.onLine === false;
          setSyncState(isOffline ? "offline" : "error", saved.error);
          return {
            ok: false,
            offline: isOffline,
            error: saved.error ?? "Sync failed",
          };
        }

        mergeStorageChanges(currentUser.id);
        if (!snapshotIsCurrent(finalGame, finalHub, stateRef.current, hubRef.current)) {
          rerunRef.current = true;
          return { ok: false, skipped: true };
        }
        const resolvedBadges = saved.profile
          ? toAccountBadges(saved.profile)
          : badges;
        if (saved.profile) {
          setAccountBadges(resolvedBadges);
        }
        knownResetNonceRef.current = resolvedBadges.resetNonce;
        setLocalResetNonce(currentUser.id, resolvedBadges.resetNonce);
        lastSyncedSignatureRef.current = finalSig;
        lastFingerprintRef.current = finalFp;
        firstSyncDoneKeyRef.current = syncKey;
        markSyncedNow();
        schedulePostBootVerificationSync(currentUser, finalGame, reason);
        triggerStudyBodySweep(
          currentUser.id,
          reconnectingFromOffline ||
            isFirstForKey ||
            reason === "manual" ||
            reason === "resume"
        );

        if (reconnectingFromOffline) {
          wasOfflineRef.current = false;
          pushToast({
            title: isArRef.current
              ? "عاد الاتصال · تمت مزامنة التقدم"
              : "Back online · Progress synced",
            tone: "info",
          });
        } else if (isFirstForKey) {
          pushToast({
            title: "Cloud Save Loaded ✓",
            description: `Synced as ${currentAuthUsername}.`,
            tone: "info",
          });
        } else if (remoteContributed) {
          pushToast({
            title: "Progress synced from another device ✓",
            description: "Latest sessions and edits merged safely.",
            tone: "info",
          });
        }
        return { ok: true, action: "pushed" };
      }

      const conflictMsg = "Sync conflict — please try again.";
      setSyncState("error", conflictMsg);
      return { ok: false, error: conflictMsg };
    },
    [
      applyMergedHub,
      applyMergedState,
      hydrateFromCloud,
      hydrateHubFromCloud,
      isHydrated,
      isHubHydrated,
      markSyncedNow,
      mergeStorageChanges,
      pushToast,
      schedulePostBootVerificationSync,
      setAccountBadges,
      setSyncState,
      triggerStudyBodySweep,
    ]
  );

  const scheduleDebouncedSync = useCallback(() => {
    cancelPendingWrite();
    debounceTimerRef.current = setTimeout(() => {
      debounceTimerRef.current = null;
      void requestSyncRef.current("edit");
    }, AUTO_SAVE_DEBOUNCE_MS);
  }, [cancelPendingWrite]);

  const requestSync = useCallback(
    (reason: SyncReason): Promise<SyncResult> => {
      if (inFlightRef.current) {
        rerunRef.current = true;
        return inFlightRef.current;
      }

      cancelPendingWrite();
      const promise = performSync(reason).catch(() => {
        if (userRef.current) setSyncState("error", "Sync failed");
        return { ok: false, error: "Sync failed" };
      });
      inFlightRef.current = promise;

      void promise.finally(() => {
        inFlightRef.current = null;
        const currentUser = userRef.current;
        if (modeRef.current !== "authenticated" || !currentUser) {
          rerunRef.current = false;
          return;
        }
        if (rerunRef.current) {
          rerunRef.current = false;
          void requestSyncRef.current("rerun");
          return;
        }
        const syncKey = `${currentUser.id}:${cloudReloadNonceRef.current}`;
        if (firstSyncDoneKeyRef.current === syncKey) {
          const curSig = stableStringify({
            g: stateRef.current,
            h: hubRef.current,
          });
          if (curSig !== lastSyncedSignatureRef.current) {
            scheduleDebouncedSync();
          }
        }
      });

      return promise;
    },
    [cancelPendingWrite, performSync, scheduleDebouncedSync, setSyncState]
  );

  useEffect(() => {
    requestSyncRef.current = requestSync;
  }, [requestSync]);

  // Register pre-sign-out flush & reset hooks bound to capturedUid
  useEffect(() => {
    const unregFlush = registerBeforeSignOutFlush(async (capturedUid) => {
      cancelPendingWrite();
      if (userRef.current?.id !== capturedUid || modeRef.current !== "authenticated") {
        return { ok: true };
      }
      const syncKey = `${capturedUid}:${cloudReloadNonceRef.current}`;
      if (firstSyncDoneKeyRef.current !== syncKey) {
        return { ok: true };
      }
      const curSig = stableStringify({ g: stateRef.current, h: hubRef.current });
      if (curSig === lastSyncedSignatureRef.current) {
        return { ok: true };
      }
      const res = await requestSyncRef.current("exit");
      const latest = stableStringify({ g: stateRef.current, h: hubRef.current });
      return { ok: res.ok && latest === lastSyncedSignatureRef.current, error: res.error };
    });
    const unregReset = registerOnSignOutReset(() => {
      userRef.current = null;
      firstSyncDoneKeyRef.current = null;
      bootedKeyRef.current = null;
      lastSyncedSignatureRef.current = null;
      lastFingerprintRef.current = null;
      knownResetNonceRef.current = 0;
      rerunRef.current = false;
      lastBodySyncSigRef.current = null;
      cancelPendingWrite();
    });
    return () => {
      cancelPendingWrite();
      unregFlush();
      unregReset();
    };
  }, [registerBeforeSignOutFlush, registerOnSignOutReset, cancelPendingWrite]);

  // Reset tracking when signed out
  useEffect(() => {
    if (mode !== "authenticated" || !user) {
      firstSyncDoneKeyRef.current = null;
      bootedKeyRef.current = null;
      lastSyncedSignatureRef.current = null;
      lastFingerprintRef.current = null;
      knownResetNonceRef.current = 0;
      rerunRef.current = false;
      lastBodySyncSigRef.current = null;
      cancelPendingWrite();
    }
  }, [mode, user, cancelPendingWrite]);

  // 1. Authoritative initial Pull -> Merge -> Push on sign-in, reload, or forced reload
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
    if (bootedKeyRef.current === syncKey) return;
    bootedKeyRef.current = syncKey;
    void requestSync("boot");
  }, [mode, user, cloudReloadNonce, isHydrated, isHubHydrated, requestSync]);

  // 2. Auto-sync on local changes: immediate on high-value progress, debounced (1.5s) on routine edits
  useEffect(() => {
    const syncKey = user ? `${user.id}:${cloudReloadNonce}` : null;
    if (
      mode !== "authenticated" ||
      !user ||
      !isHydrated ||
      !isHubHydrated ||
      firstSyncDoneKeyRef.current !== syncKey
    ) {
      return;
    }

    const curSig = stableStringify({ g: state, h: hubState });
    if (curSig === lastSyncedSignatureRef.current) {
      return;
    }

    const curFp = progressFingerprint(state, hubState);
    if (
      lastFingerprintRef.current !== null &&
      curFp !== lastFingerprintRef.current
    ) {
      // High-value progress event (Pomodoro, EXP, level, crate, MCQ/study progress): flush immediately
      cancelPendingWrite();
      void requestSync("progress");
      return;
    }

    scheduleDebouncedSync();
  }, [
    mode,
    user,
    cloudReloadNonce,
    state,
    hubState,
    isHydrated,
    isHubHydrated,
    cancelPendingWrite,
    requestSync,
    scheduleDebouncedSync,
  ]);

  // 3. Resume (focus / visibilitychange visible / online), offline status, and exit (hidden / pagehide)
  useEffect(() => {
    if (mode !== "authenticated" || !user) return;

    const triggerResume = (isOnlineEvent: boolean) => {
      if (document.visibilityState === "hidden") return;
      const now = Date.now();
      const curSig = stableStringify({ g: stateRef.current, h: hubRef.current });
      const hasPending = curSig !== lastSyncedSignatureRef.current;
      if (
        !isOnlineEvent &&
        !hasPending &&
        now - lastResumeAtRef.current < RESUME_THROTTLE_MS
      ) {
        return;
      }
      lastResumeAtRef.current = now;
      void requestSync(isOnlineEvent ? "online" : "resume");
    };

    const handleFocus = () => triggerResume(false);
    const handleOnline = () => triggerResume(true);
    const handleOffline = () => {
      wasOfflineRef.current = true;
      setSyncState("offline");
    };

    const triggerExitFlush = () => {
      const syncKey = `${user.id}:${cloudReloadNonceRef.current}`;
      if (firstSyncDoneKeyRef.current !== syncKey) return;
      const curSig = stableStringify({ g: stateRef.current, h: hubRef.current });
      if (curSig !== lastSyncedSignatureRef.current) {
        void requestSync("exit");
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        triggerExitFlush();
      } else {
        triggerResume(false);
      }
    };

    const handlePageHide = () => {
      triggerExitFlush();
    };

    window.addEventListener("focus", handleFocus);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    window.addEventListener("pagehide", handlePageHide);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    let disposed = false;
    let appListenerHandle: { remove: () => Promise<void> } | null = null;
    void (async () => {
      try {
        const { Capacitor } = await import("@capacitor/core");
        if (!Capacitor.isNativePlatform()) return;
        const { App } = await import("@capacitor/app");
        const handle = await App.addListener("appStateChange", ({ isActive }) => {
          if (disposed) return;
          if (isActive) triggerResume(wasOfflineRef.current);
          else triggerExitFlush();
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
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("pagehide", handlePageHide);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      if (appListenerHandle) {
        void appListenerHandle.remove().catch(() => {});
      }
    };
  }, [mode, user, requestSync, setSyncState]);

  // 4. Manual sync trigger from UI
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
      const res = await requestSync("manual");
      if (cancelled || res.skipped) return;
      if (res.offline) {
        pushToast({
          title: "Offline — saved locally",
          description: "Will sync automatically when you reconnect.",
          tone: "warning",
        });
        return;
      }
      if (!res.ok) {
        pushToast({
          title: "Manual Sync Failed",
          description: res.error ?? "Saved locally pending sync. Check connection.",
          tone: "warning",
        });
        return;
      }
      if (res.action === "pushed" || res.action === "initialized") {
        pushToast({
          title: "Synced to Cloud ✓",
          description: "Latest stats and Study Hub saved to Supabase.",
          tone: "info",
        });
      } else {
        pushToast({
          title: "Already Up to Date ✓",
          description: "Cloud save matches your current progress.",
          tone: "info",
        });
      }
    };
    void runManual();

    return () => {
      cancelled = true;
    };
  }, [
    manualSyncNonce,
    mode,
    user,
    isHydrated,
    isHubHydrated,
    requestSync,
    pushToast,
  ]);

  return null;
}
