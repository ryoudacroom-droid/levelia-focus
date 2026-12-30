"use client";
import { characterBoostEnabled } from "@/lib/base-characters";
import {initialJourney} from "@/lib/journey";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  visibleAvatar, getAvatarById, isFreeAvatar, type AvatarAccess,
  equipBoostAuraState,
  selectAvatarState,
  toggleAvatarLowPowerState,
  type AuraSelection,
} from "@/lib/avatars";
import {
  awardStudyCompletionFocusPoints,
  awardStudyEffortUnitsFocusPoints,
  awardStudyHubFocusPoints,
  awardStudyPlanningFocusPoints,
  claimAchievementState,
  type StudyHubPointsEvent,
} from "@/lib/focus-points";
import {
  applyInboxRewardPayload,
  applyStudyHubStars,
  carryOverYesterdayTasksState,
  checkAndLockDailyTasksStreak,
  clampFocusMinutes,
  completePomodoroSession,
  createEmptyDailyLog,
  createId,
  createInitialGameState,
  DEFAULT_FOCUS_MINUTES,
  equipItem,
  formatDateKey,
  getCurrentSeason,
  getEffectiveNow,
  getTaskCompletionStatus,
  openAllCrates,
  openCrate,
  syncSeasonAndStreaks,
  syncTodoStarsForToday,
} from "@/lib/rpg-engine";
import { toRoman } from "@/lib/rarity";
import {
  ensureStorageSchemaVersion,
  equipAvatarOnServer,
  fetchMyAvatarRights,
  getActiveStorageOwner, getGameStorageKey, STORAGE_KEY, GUEST_MODE_KEY,
  setActiveStorageOwner,
  localStorageAdapter,
  updateProfileDisplayName,
} from "@/lib/storage";
import {
  appendFocusSession,
  mergeGameStates,
  stampGameChange,
} from "@/lib/sync-merge";
import { useAuth } from "@/store/useAuthStore";
import { useLanguage } from "@/store/useLanguageStore";
import type {
  CrateDropResult,
  DailyLog,
  DailyTask,
  DeepFocusConfig,
  ExpGrantSummary,
  GameState,
  InboxRewardPayload,
  ItemSlot,
  StorePricingConfig,
  SubscriptionState,
  TaskPriority,
  ToastMessage,
} from "@/types/game";

interface GameContextValue {
  state: GameState;
  displayAvatar: ReturnType<typeof visibleAvatar>;
  isHydrated: boolean;
  effectiveNow: number;
  todayKey: string;
  todayLog: DailyLog;
  todayTasks: DailyTask[];
  activeTaskId: string | null;
  setActiveTaskId: (taskId: string | null) => void;
  toasts: ToastMessage[];
  pushToast: (toast: Omit<ToastMessage, "id">, durationMs?: number) => void;
  dismissToast: (id: string) => void;
  hydrateFromCloud: (cloudState: GameState, uid?: string | null) => GameState;
  applyMergedState: (remote: GameState, uid?: string | null) => GameState;
  resetToGuestState: () => GameState;
  setUsername: (name: string) => void;
  completePomodoro: (
    focusedMinutes?: number,
    linkedTaskId?: string | null,
    startedAt?: number
  ) => {
    grantedGeneralExp: number;
    generalLevelFpEarned: number;
    boostFpEarned: number;
    pomodoroPointsEarned: number;
    incrementedTaskTitle: string | null;
  } | null;
  addTask: (
    title: string,
    estimatedSessions?: number,
    priority?: TaskPriority
  ) => void;
  updateTaskPriority: (taskId: string, priority: TaskPriority) => void;
  toggleTask: (taskId: string) => void;
  deleteTask: (taskId: string) => void;
  carryOverYesterdayTasks: () => number;
  setStudyStars: (stars: 1 | 2 | 3 | 4 | 5) => void;
  openSingleCrate: (crateId?: string) => CrateDropResult | null;
  openAllUnopenedCrates: () => CrateDropResult[];
  equipCosmetic: (itemId: string | null, slot: ItemSlot) => void;
  equipBoostAura: (tier: AuraSelection) => {
    ok: boolean;
    reason?: "INVALID_TIER" | "LOCKED" | "ALREADY_EQUIPPED";
    effectiveTier: number;
  };
  selectAvatar: (
    avatarId: string,
    pricing?: StorePricingConfig
  ) => {
    ok: boolean;
    reason?: string;
    remainingMs?: number;
    lockedFreeAvatarId?: string | null;
  };
  updateDeepFocusConfig: (config: DeepFocusConfig) => void;
  purchaseAvatarWithPoints: (
    avatarId: string,
    pointsCost: number,
    pricing?: StorePricingConfig
  ) => {
    ok: boolean;
    reason?: string;
  };
  toggleAvatarLowPower: () => void;
  recordStudyHubPointsEvent: (event: StudyHubPointsEvent, fileId?: string) => number;
  recordStudyPlanningReward: (params: {
    type: "study" | "mcq";
    eligibleCount: number;
    contentHash: string;
    isSample?: boolean;
    isRecoveryRestore?: boolean;
  }) => { pointsEarned: number; streakWeeklyPoints: number };
  recordStudyCompletionReward: (params: {
    type: "study" | "mcq";
    eligibleCount: number;
    contentHash: string;
    isSample?: boolean;
  }) => { pointsEarned: number; streakWeeklyPoints: number; alreadyRewarded: boolean };
  recordStudyEffortProgress: (params: {
    type: "study" | "mcq" | "flashcard";
    unitHashes: string[];
    isSample?: boolean;
  }) => { pointsEarned: number; newUnitsAdded: number; streakWeeklyPoints: number };
  claimAchievement: (achievementId: string) => { ok: boolean; pointsAwarded: number; reason?: string };
  applyInboxReward: (payload: InboxRewardPayload) => {
    state: GameState;
    cratesAdded: number;
    generalExpGranted: number;
    focusPointsGranted: number;
    boostsGained: number;
    cosmeticsUnlocked: string[];
    avatarsUnlocked: string[];
    grantsFirstTrial: boolean;
    subscriptionGranted: SubscriptionState | null;
    seasonTrackCompCrates: number;
  };
}

const GameContext = createContext<GameContextValue | null>(null);

export function GameProvider({ children }: { children: ReactNode }) {
  const { user, mode, accountBadges, registerOnSignOutReset } = useAuth();
  const { t, isAr } = useLanguage();
  const tRef = useRef(t);
  useEffect(() => {
    tRef.current = t;
  }, [t]);
  const currentUidRef = useRef<string | null>(user?.id ?? null);
  useEffect(() => {
    currentUidRef.current = mode === "authenticated" && user ? user.id : null;
  }, [mode, user]);
  const [state, setState] = useState<GameState>(() =>
    createInitialGameState(0)
  );
  const [isHydrated, setIsHydrated] = useState(false);
  const [realNow, setRealNow] = useState<number>(0);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [activeTaskId, setActiveTaskId] = useState<string | null>(null);
  const stateRef = useRef<GameState>(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);
  const toastTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map()
  );

  const dismissToast = useCallback((id: string) => {
    const timer = toastTimersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      toastTimersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (toast: Omit<ToastMessage, "id">, durationMs = 4500) => {
      const id = createId("toast");
      setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
      const timer = setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
        toastTimersRef.current.delete(id);
      }, durationMs);
      toastTimersRef.current.set(id, timer);
    },
    []
  );

  // Clean up toast timers on unmount
  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => {
      timers.forEach((timer) => clearTimeout(timer));
      timers.clear();
    };
  }, []);

  // Hydrate from namespaced localStorage on client mount (after schema version check)
  useEffect(() => {
    if (mode === "loading") return;
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      let legacy = true;
      try {
        legacy = [STORAGE_KEY, GUEST_MODE_KEY, "levelia_focus_onboarding_seen", getGameStorageKey("guest")]
          .some(k => localStorage.getItem(k) !== null);
      } catch { /* Keep existing onboarding when storage is inaccessible. */ }
      ensureStorageSchemaVersion();
      const now = Date.now();
      const owner = user?.id ?? "guest";
      const cached = localStorageAdapter.load(owner);
      setActiveStorageOwner(cached ? owner : "guest");
      const loaded = cached ?? createInitialGameState(now);
      const { state: synced, seasonReset } = syncSeasonAndStreaks(loaded, now);
      if(owner==="guest" && !synced.journey) synced.journey = initialJourney(legacy,synced.general.level);
      setState(synced);
      setRealNow(now);
      setIsHydrated(true);
      if (seasonReset) {
        const tt = tRef.current.toasts;
        pushToast({
          title: tt.seasonBegunTitle(synced.season.number),
          description: tt.seasonBegunDesc,
          tone: "info",
        });
      }
    });
    return () => { active = false; };
  }, [pushToast, mode, user?.id]);

  // Persist to namespaced localStorage whenever state updates after hydration
  useEffect(() => {
    if (!isHydrated) return;
    if (mode === "loading") return;
    const owner = mode === "authenticated" && user ? user.id : "guest";
    // Never write guest defaults over an authenticated owner bucket
    if (stateRef.current === state && getActiveStorageOwner() === owner) {
      localStorageAdapter.save(state, owner);
    }
  }, [state, isHydrated, mode, user]);

  // 60-second rollover check (plus immediate check on tab re-entry)
  // Live 1-second countdown displays live inside isolated <LiveCountdown /> leaves
  // so the whole app tree never re-renders every second.
  useEffect(() => {
    if (!isHydrated) return;
    const runRolloverCheck = () => {
      if (typeof document !== "undefined" && document.hidden) return;
      const now = Date.now();
      setRealNow(now);
      setState((prev) => {
        const { state: synced, seasonReset } = syncSeasonAndStreaks(prev, now);
        if (seasonReset) {
          const tt = tRef.current.toasts;
          pushToast({
            title: tt.seasonStartedTitle(synced.season.number),
            description: tt.seasonStartedDesc,
            tone: "info",
          });
        }
        return synced;
      });
    };
    const interval = setInterval(runRolloverCheck, 60_000);
    const onVisibility = () => {
      if (!document.hidden) runRolloverCheck();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [isHydrated, pushToast]);

  const notifyExpSummary = useCallback(
    (sourceLabel: string, summary: ExpGrantSummary, extraNote?: string) => {
      const tt = tRef.current.toasts;
      if (summary.grantedGeneralExp > 0) {
        pushToast({
          title: tt.expSummaryTitle(
            sourceLabel,
            summary.grantedGeneralExp,
            summary.grantedSeasonExp
          ),
          description: summary.capped
            ? `${tt.dailyCapNotePrefix}${extraNote ? ` ${extraNote}` : ""}`
            : extraNote,
          tone: "exp",
        });
      } else if (summary.capped) {
        pushToast({
          title: tt.dailyCapReachedTitle,
          description: extraNote ?? tt.dailyCapReachedDesc,
          tone: "warning",
        });
      } else if (extraNote) {
        pushToast({
          title: sourceLabel,
          description: extraNote,
          tone: "info",
        });
      }

      const levelFp = summary.generalLevelFpEarned ?? 0;
      const boostFp = summary.boostFpEarned ?? 0;

      if (levelFp > 0 && summary.boostsGained === 0) {
        pushToast(
          {
            title: tt.levelUpFpTitle(levelFp),
            focusPointsIcon: true,
            tone: "level",
          },
          4500
        );
      }

      if (summary.boostsGained > 0) {
        const descParts = [tt.prestigeDesc];
        if (boostFp > 0) descParts.push(tt.boostFpNote(boostFp));
        if (levelFp > 0) descParts.push(tt.levelUpFpTitle(levelFp));
        pushToast(
          {
            title: tt.prestigeTitle(toRoman(summary.boostsGained)),
            focusPointsIcon: boostFp > 0 || levelFp > 0,
            description: descParts.join(" • "),
            tone: "level",
          },
          6000
        );
      }

      if (summary.cratesEarned.length > 0) {
        const star2Count = summary.cratesEarned.filter(
          (c) => c.type === "star2"
        ).length;
        const star3Count = summary.cratesEarned.filter(
          (c) => c.type === "star3"
        ).length;
        const total = summary.cratesEarned.length;
        pushToast(
          {
            title: tt.cratesEarnedTitle(total),
            description:
              star2Count > 0 || star3Count > 0
                ? tt.cratesEarnedMilestoneDesc(star2Count, star3Count)
                : tt.cratesEarnedNormalDesc,
            tone: "crate",
          },
          5500
        );
      }
    },
    [pushToast]
  );

  const commit = useCallback((updater: (prev: GameState) => GameState) => {
    setState((prev) => {
      const next = updater(prev);
      return next === prev ? prev : stampGameChange(prev, next, Date.now());
    });
  }, []);

  const hydrateFromCloud = useCallback(
    (cloudState: GameState, uid?: string | null): GameState => {
      const now = Date.now();
      const { state: synced } = syncSeasonAndStreaks(cloudState, now);
      if(synced.general.level>1&&!synced.journey?.tour&&!synced.journey?.dashboardTutorialCompleted)synced.journey={...synced.journey,dashboardTutorialCompleted:true};
      const targetUid = uid ?? currentUidRef.current ?? "guest";
      stateRef.current = synced;
      localStorageAdapter.save(synced, targetUid);
      setState(synced);
      return synced;
    },
    []
  );

  const applyMergedState = useCallback(
    (remote: GameState, uid?: string | null): GameState => {
      const now = Date.now();
      const base = stateRef.current;
      const merged = syncSeasonAndStreaks(
        mergeGameStates(base, remote, now),
        now
      ).state;
      const targetUid = uid ?? currentUidRef.current ?? "guest";
      stateRef.current = merged;
      localStorageAdapter.save(merged, targetUid);
      setState((prev) =>
        prev === base
          ? merged
          : syncSeasonAndStreaks(mergeGameStates(prev, remote, now), now).state
      );
      return merged;
    },
    []
  );

  const resetToGuestState = useCallback((): GameState => {
    const now = Date.now();
    const clean = localStorageAdapter.load("guest") ?? createInitialGameState(now);
    stateRef.current = clean;
    setActiveTaskId(null);
    setState(clean);
    return clean;
  }, []);

  useEffect(() => {
    return registerOnSignOutReset(() => {
      resetToGuestState();
    });
  }, [registerOnSignOutReset, resetToGuestState]);

  const setUsername = useCallback(
    (name: string) => {
      const trimmed = name.trim().slice(0, 24);
      if (!trimmed) return;
      commit((prev) => ({
        ...prev,
        profile: { ...prev.profile, username: trimmed },
      }));
      if (
        mode === "authenticated" &&
        currentUidRef.current &&
        (typeof navigator === "undefined" || navigator.onLine !== false)
      ) {
        void updateProfileDisplayName(currentUidRef.current, trimmed);
      }
    },
    [commit, mode]
  );

  const completePomodoro = useCallback(
    (
      focusedMinutes: number = DEFAULT_FOCUS_MINUTES,
      linkedTaskId?: string | null,
      startedAt?: number
    ) => {
      const safeMinutes = clampFocusMinutes(focusedMinutes);
      const targetTaskId =
        linkedTaskId !== undefined ? linkedTaskId : activeTaskId;
      const now = Date.now();
      setRealNow(now);
      const endedAt = now;
      const resolvedStartedAt =
        typeof startedAt === "number" &&
        Number.isFinite(startedAt) &&
        startedAt <= endedAt
          ? startedAt
          : endedAt - safeMinutes * 60_000;
      const result = completePomodoroSession(
        stateRef.current,
        safeMinutes,
        now,
        targetTaskId
      );
      const returnSummary = {
        grantedGeneralExp: result.summary.grantedGeneralExp,
        generalLevelFpEarned: result.summary.generalLevelFpEarned ?? 0,
        boostFpEarned: result.summary.boostFpEarned ?? 0,
        pomodoroPointsEarned: result.pomodoroPointsEarned,
        incrementedTaskTitle: result.incrementedTaskTitle,
      };
      commit((prev) => {
        const prevResult = completePomodoroSession(
          prev,
          safeMinutes,
          now,
          targetTaskId
        );
        const withSession = appendFocusSession(prevResult.state, {
          id: createId("session"),
          date: formatDateKey(getEffectiveNow(prev, now)),
          minutes: safeMinutes,
          completedAt: endedAt,
          startedAt: resolvedStartedAt,
          endedAt,
        });
        stateRef.current = withSession;
        const tt = tRef.current.toasts;
        const note = [
          prevResult.incrementedTaskTitle
            ? tt.pomodoroLinkedNote(prevResult.incrementedTaskTitle)
            : null,
          prevResult.streakAwarded ? tt.pomodoroStreakNote : null,
          tt.bankedMinsNote(prevResult.newBankedMinutes),
        ]
          .filter(Boolean)
          .join(" • ");
        queueMicrotask(() => {
          notifyExpSummary(
            tt.pomodoroCompleteSource(safeMinutes),
            prevResult.summary,
            note
          );
        });
        return withSession;
      });
      return returnSummary;
    },
    [activeTaskId, commit, notifyExpSummary]
  );

  const addTask = useCallback(
    (
      title: string,
      estimatedSessions: number = 1,
      priority: TaskPriority = "do"
    ) => {
      const trimmed = title.trim();
      if (!trimmed) return;
      const safeEst = Math.min(
        20,
        Math.max(
          1,
          Number.isFinite(estimatedSessions)
            ? Math.floor(estimatedSessions)
            : 1
        )
      );
      const now = Date.now();
      commit((prev) => {
        const effectiveNow = getEffectiveNow(prev, now);
        const todayKey = formatDateKey(effectiveNow);
        const existing = prev.tasksByDate[todayKey] ?? [];
        const newTask: DailyTask = {
          id: createId("task"),
          title: trimmed.slice(0, 120),
          completed: false,
          createdAt: effectiveNow,
          estimatedSessions: safeEst,
          completedSessions: 0,
          completionStatus: null,
          priority,
        };
        const withTask: GameState = {
          ...prev,
          tasksByDate: {
            ...prev.tasksByDate,
            [todayKey]: [...existing, newTask],
          },
        };
        return syncTodoStarsForToday(withTask, now, { allowAward: false }).state;
      });
    },
    [commit]
  );

  const updateTaskPriority = useCallback(
    (taskId: string, priority: TaskPriority) => {
      const now = Date.now();
      commit((prev) => {
        const effectiveNow = getEffectiveNow(prev, now);
        const todayKey = formatDateKey(effectiveNow);
        const existing = prev.tasksByDate[todayKey] ?? [];
        if (!existing.some((task) => task.id === taskId)) return prev;
        const updatedState: GameState = {
          ...prev,
          tasksByDate: {
            ...prev.tasksByDate,
            [todayKey]: existing.map((task) =>
              task.id === taskId ? { ...task, priority } : task
            ),
          },
        };
        return syncTodoStarsForToday(updatedState, now, { allowAward: false }).state;
      });
    },
    [commit]
  );

  const toggleTask = useCallback(
    (taskId: string) => {
      const now = Date.now();
      let completedNow = false;
      commit((prev) => {
        const effectiveNow = getEffectiveNow(prev, now);
        const todayKey = formatDateKey(effectiveNow);
        const existing = prev.tasksByDate[todayKey] ?? [];
        const updatedTasks = existing.map((task) => {
          if (task.id !== taskId) return task;
          const nextCompleted = !task.completed;
          completedNow = nextCompleted;
          const est = task.estimatedSessions ?? 1;
          const done = task.completedSessions ?? 0;
          return {
            ...task,
            completed: nextCompleted,
            completionStatus: nextCompleted
              ? getTaskCompletionStatus(done, est)
              : null,
          };
        });
        const updatedState: GameState = {
          ...prev,
          tasksByDate: {
            ...prev.tasksByDate,
            [todayKey]: updatedTasks,
          },
        };
        const tt = tRef.current.toasts;
        if (completedNow) {
          const streakResult = checkAndLockDailyTasksStreak(updatedState, now);
          if (streakResult.streakLockedNow && streakResult.summary) {
            queueMicrotask(() => {
              notifyExpSummary(
                tt.tasksCompleteSource,
                streakResult.summary!,
                tt.tasksStreakNote
              );
            });
          }
          const starResult = syncTodoStarsForToday(streakResult.state, now, {
            allowAward: true,
          });
          if (starResult.summary) {
            queueMicrotask(() => {
              notifyExpSummary(
                tt.dailyStarsUnlocked(starResult.newStarTier),
                starResult.summary!,
                starResult.streakAwarded
                  ? tt.dailyStarsStreakNote
                  : tt.dailyStarsUpgradedNote(starResult.newStarTier)
              );
            });
          }
          return starResult.state;
        }
        return syncTodoStarsForToday(updatedState, now, { allowAward: false }).state;
      });
      if (completedNow) {
        setActiveTaskId((cur) => (cur === taskId ? null : cur));
      }
    },
    [commit, notifyExpSummary]
  );

  const deleteTask = useCallback(
    (taskId: string) => {
      const now = Date.now();
      setActiveTaskId((cur) => (cur === taskId ? null : cur));
      commit((prev) => {
        const effectiveNow = getEffectiveNow(prev, now);
        const todayKey = formatDateKey(effectiveNow);
        const existing = prev.tasksByDate[todayKey] ?? [];
        const updatedTasks = existing.filter((task) => task.id !== taskId);
        const updatedState: GameState = {
          ...prev,
          tasksByDate: {
            ...prev.tasksByDate,
            [todayKey]: updatedTasks,
          },
        };
        return syncTodoStarsForToday(updatedState, now, { allowAward: false }).state;
      });
    },
    [commit]
  );

  const carryOverYesterdayTasks = useCallback((): number => {
    const now = Date.now();
    const preview = carryOverYesterdayTasksState(stateRef.current, now);
    if (preview.carriedCount === 0) return 0;
    commit((prev) => carryOverYesterdayTasksState(prev, now).state);
    return preview.carriedCount;
  }, [commit]);

  const setStudyStars = useCallback(
    (stars: 1 | 2 | 3 | 4 | 5) => {
      const now = Date.now();
      const tt = tRef.current.toasts;
      commit((prev) => {
        const result = applyStudyHubStars(prev, stars, now);
        if (!result.summary) {
          queueMicrotask(() => {
            pushToast({
              title: tt.alreadyStarTitle(stars),
              description: tt.alreadyStarDesc,
              tone: "info",
            });
          });
          return result.state;
        }
        queueMicrotask(() => {
          notifyExpSummary(
            tt.studyHubRewardSource(stars),
            result.summary!,
            result.streakAwarded
              ? tt.studyHubStreakNote
              : tt.upgradedToStarsNote(stars)
          );
        });
        return result.state;
      });
    },
    [commit, notifyExpSummary, pushToast]
  );

  const notifyCrateDrops = useCallback(
    (drops: CrateDropResult[]) => {
      const tt = tRef.current.toasts;
      for (const drop of drops) {
        for (const alloc of drop.allocations) {
          if (alloc.tierUpgraded && alloc.newTier) {
            if (alloc.newTier === 5) {
              pushToast(
                {
                  title: tt.awakenedTitle(alloc.item.name),
                  description: tt.awakenedDesc,
                  tone: "level",
                },
                6500
              );
            } else {
              pushToast(
                {
                  title: tt.tierUpTitle(alloc.item.name, alloc.newTier),
                  description: tt.tierUpDesc(alloc.newCount, 100),
                  tone: "crate",
                },
                5500
              );
            }
          }
        }
        if (drop.overflowBonusExp > 0) {
          pushToast({
            title: tt.overflowTitle(drop.item.name, drop.overflowBonusExp),
            description: tt.overflowDesc(drop.overflowCopies),
            tone: "exp",
          });
        }
      }
    },
    [pushToast]
  );

  const openSingleCrate = useCallback(
    (crateId?: string): CrateDropResult | null => {
      const now = Date.now();
      const base = stateRef.current;
      const result = openCrate(base, crateId, Math.random, now);
      if (!result.drop) return null;
      const stamped = stampGameChange(base, result.state, now);
      stateRef.current = stamped;
      setState(stamped);
      const drop = result.drop;
      queueMicrotask(() => notifyCrateDrops([drop]));
      return drop;
    },
    [notifyCrateDrops]
  );

  const openAllUnopenedCrates = useCallback((): CrateDropResult[] => {
    const now = Date.now();
    const base = stateRef.current;
    const result = openAllCrates(base, Math.random, now);
    if (result.drops.length === 0) return [];
    const stamped = stampGameChange(base, result.state, now);
    stateRef.current = stamped;
    setState(stamped);
    queueMicrotask(() => notifyCrateDrops(result.drops));
    return result.drops;
  }, [notifyCrateDrops]);

  const equipCosmetic = useCallback(
    (itemId: string | null, slot: ItemSlot) => {
      commit((prev) => equipItem(prev, itemId, slot, accountBadges));
    },
    [accountBadges, commit]
  );

  const equipBoostAura = useCallback(
    (tier: AuraSelection) => {
      if (!characterBoostEnabled) return { ok: false, reason: "LOCKED" as const, effectiveTier: 0 };
      const now = Date.now();
      const preview = equipBoostAuraState(stateRef.current, tier, now);
      if (!preview.ok) {
        return {
          ok: false,
          reason: preview.reason,
          effectiveTier: preview.effectiveTier,
        };
      }
      commit((prev) => {
        const res = equipBoostAuraState(prev, tier, now);
        return res.ok ? res.state : prev;
      });
      return {
        ok: true,
        effectiveTier: preview.effectiveTier,
      };
    },
    [commit]
  );

  const isAdminOrOwner =
    accountBadges.role === "owner" || accountBadges.role === "admin";

  const uid = isHydrated && mode === "authenticated" ? user?.id ?? null : null;
  const [access, setAccess] = useState<AvatarAccess | null>(null);
  const [rightsRevision, refreshRights] = useState(0);
  const displayAvatar = useMemo(() => visibleAvatar(state.avatar, uid, access), [state.avatar, uid, access]);

  useEffect(() => {
    let active = true;
    let sequence = 0;
    async function recover() {
      const request = ++sequence;
      const items = uid ? await fetchMyAvatarRights(uid) : null;
      if (!active || sequence !== request || currentUidRef.current !== uid) return;
      if (uid && items) setAccess({ uid, items });
      else setAccess(prev => prev?.uid === uid ? prev : null);
    }
    void recover();
    window.addEventListener("online", recover);
    window.addEventListener("focus", recover);
    return () => {
      active = false;
      window.removeEventListener("online", recover);
      window.removeEventListener("focus", recover);
    };
  }, [uid, rightsRevision]);

  const equipRequest = useRef(0);
  const selectAvatar = useCallback(
    (avatarId: string, pricing?: StorePricingConfig) => {
      const now = Date.now();
      const item = getAvatarById(avatarId);
      if (!isFreeAvatar(item) && (!uid || currentUidRef.current !== uid ||
          access?.uid !== uid || !access.items.includes(item.id))) {
        return { ok: false, reason: "LOCKED" };
      }
      const opts = { isAdminOrOwner, pricing };
      const choose = (base: GameState) => selectAvatarState({
        ...base, avatar: visibleAvatar(base.avatar, uid, access),
      }, avatarId, now, opts);
      const preview = choose(stateRef.current);
      if (!preview.ok) {
        return {
          ok: false,
          reason: preview.reason,
          remainingMs: preview.remainingMs,
          lockedFreeAvatarId: preview.lockedFreeAvatarId,
        };
      }
      commit((prev) => {
        const res = choose(prev);
        if (!res.ok || !res.state.avatar) return prev;
        // Selection must never grant or erase a legacy claim.
        return { ...res.state, avatar: { ...res.state.avatar, ownedIds: prev.avatar?.ownedIds ?? [] } };
      });
      const sequence = ++equipRequest.current;
      // Fire-and-reconcile server-validated RPC when authenticated & online only (guarded by capturedUid)
      const isOnlineNow =
        typeof navigator === "undefined" || navigator.onLine !== false;
      if (mode === "authenticated" && currentUidRef.current && isOnlineNow) {
        const capturedUid = currentUidRef.current;
        void equipAvatarOnServer(avatarId).then((serverRes) => {
          if (currentUidRef.current !== capturedUid || sequence !== equipRequest.current) return;
          if (serverRes.reason === "LOCKED") {
            setAccess(prev => prev?.uid === capturedUid
              ? { ...prev, items: prev.items.filter(id => id !== item.id) } : prev);
            refreshRights(n => n + 1);
          }
          if (serverRes.unavailable || serverRes.reason === "LOCKED") {
            pushToast({
              title: isAr ? "المظهر محلي فقط" : "Local appearance only",
              description: isAr ? "لم يتأكد التغيير في التصنيف." : "The leaderboard change was not verified.",
              tone: "info",
            });
            return;
          }
          if (serverRes.ok) {
            commit((prev) => ({
              ...prev,
              avatar: {
                ...(prev.avatar ?? {
                  selectedId: serverRes.selectedId ?? avatarId,
                  hasPickedInitial: true,
                  lastChangedAt: now,
                  ownedIds: [],
                }),
                selectedId: serverRes.selectedId ?? avatarId,
                lockedFreeAvatarId: serverRes.lockedFreeAvatarId ?? null,
                freeAvatarCooldownUntil: serverRes.freeAvatarCooldownUntil ?? null,
              },
            }));
          } else if (serverRes.reason === "COOLDOWN") {
            commit((prev) => ({
              ...prev,
              avatar: {
                ...(prev.avatar ?? {
                  selectedId: serverRes.lockedFreeAvatarId ?? null,
                  hasPickedInitial: true,
                  lastChangedAt: now,
                  ownedIds: [],
                }),
                lockedFreeAvatarId: serverRes.lockedFreeAvatarId ?? null,
                freeAvatarCooldownUntil: serverRes.freeAvatarCooldownUntil ?? null,
              },
            }));
          }
        });
      }
      return { ok: true };
    },
    [commit, isAdminOrOwner, mode, isAr, pushToast, uid, access]
  );

  const updateDeepFocusConfig = useCallback(
    (config: DeepFocusConfig) => {
      const sanitized: DeepFocusConfig = {
        enabled: Boolean(config.enabled),
        updatedAt:
          typeof config.updatedAt === "number" && Number.isFinite(config.updatedAt)
            ? config.updatedAt
            : Date.now(),
      };
      commit((prev) => ({
        ...prev,
        deepFocusConfig: sanitized,
      }));
    },
    [commit]
  );

  // A local FP total cannot authorize a debit. Never charge for a pending claim.
  const purchaseAvatarWithPoints = useCallback(() => {
    pushToast({
      title: isAr ? "شراء المظاهر متوقف مؤقتًا" : "Avatar purchases are paused",
      description: isAr ? "لم تُخصم نقاطك. المظاهر السابقة محفوظة للمراجعة." :
        "No points were spent. Existing claims are kept for review.",
      tone: "warning",
    });
    return { ok: false, reason: "UNVERIFIED_BALANCE" };
  }, [isAr, pushToast]);

  const toggleAvatarLowPower = useCallback(() => {
    commit((prev) => toggleAvatarLowPowerState(prev));
  }, [commit]);

  const recordStudyHubPointsEvent = useCallback(
    (event: StudyHubPointsEvent, fileId?: string) => {
      const now = Date.now();
      const base = stateRef.current;
      const effNow = getEffectiveNow(base, now);
      const dateKey = formatDateKey(effNow);
      const weekKey = getCurrentSeason(effNow).seasonId;
      const preview = awardStudyHubFocusPoints(base, event, dateKey, weekKey, fileId);
      const earned = preview.pointsEarned + preview.streakWeeklyPoints;
      if (earned > 0 || preview.state !== base) {
        commit((prev) => {
          const res = awardStudyHubFocusPoints(prev, event, dateKey, weekKey, fileId);
          return res.pointsEarned > 0 || res.streakWeeklyPoints > 0 || res.state !== prev
            ? res.state
            : prev;
        });
      }
      return earned;
    },
    [commit]
  );

  const recordStudyPlanningReward = useCallback(
    (params: {
      type: "study" | "mcq";
      eligibleCount: number;
      contentHash: string;
      isSample?: boolean;
      isRecoveryRestore?: boolean;
    }) => {
      const now = Date.now();
      const base = stateRef.current;
      const effNow = getEffectiveNow(base, now);
      const dateKey = formatDateKey(effNow);
      const weekKey = getCurrentSeason(effNow).seasonId;
      const preview = awardStudyPlanningFocusPoints(base, dateKey, weekKey, params);
      if (preview.state !== base) {
        commit((prev) => {
          const res = awardStudyPlanningFocusPoints(prev, dateKey, weekKey, params);
          return res.state !== prev ? res.state : prev;
        });
      }
      return {
        pointsEarned: preview.pointsEarned,
        streakWeeklyPoints: preview.streakWeeklyPoints,
      };
    },
    [commit]
  );

  const recordStudyCompletionReward = useCallback(
    (params: {
      type: "study" | "mcq";
      eligibleCount: number;
      contentHash: string;
      isSample?: boolean;
    }) => {
      const now = Date.now();
      const base = stateRef.current;
      const effNow = getEffectiveNow(base, now);
      const dateKey = formatDateKey(effNow);
      const weekKey = getCurrentSeason(effNow).seasonId;
      const preview = awardStudyCompletionFocusPoints(base, dateKey, weekKey, params);
      if (preview.state !== base) {
        commit((prev) => {
          const res = awardStudyCompletionFocusPoints(prev, dateKey, weekKey, params);
          return res.state !== prev ? res.state : prev;
        });
      }
      return {
        pointsEarned: preview.pointsEarned,
        streakWeeklyPoints: preview.streakWeeklyPoints,
        alreadyRewarded: preview.alreadyRewarded,
      };
    },
    [commit]
  );

  const recordStudyEffortProgress = useCallback(
    (params: {
      type: "study" | "mcq" | "flashcard";
      unitHashes: string[];
      isSample?: boolean;
    }) => {
      const now = Date.now();
      const base = stateRef.current;
      const effNow = getEffectiveNow(base, now);
      const dateKey = formatDateKey(effNow);
      const weekKey = getCurrentSeason(effNow).seasonId;
      const preview = awardStudyEffortUnitsFocusPoints(base, dateKey, weekKey, params);
      if (preview.state !== base) {
        commit((prev) => {
          const res = awardStudyEffortUnitsFocusPoints(prev, dateKey, weekKey, params);
          return res.state !== prev ? res.state : prev;
        });
      }
      return {
        pointsEarned: preview.pointsEarned,
        newUnitsAdded: preview.newUnitsAdded,
        streakWeeklyPoints: preview.streakWeeklyPoints,
      };
    },
    [commit]
  );

  const claimAchievement = useCallback(
    (achievementId: string) => {
      const preview = claimAchievementState(stateRef.current, achievementId);
      if (!preview.ok) {
        return { ok: false, pointsAwarded: 0, reason: preview.reason };
      }
      commit((prev) => {
        const res = claimAchievementState(prev, achievementId);
        return res.ok ? res.state : prev;
      });
      return { ok: true, pointsAwarded: preview.pointsAwarded };
    },
    [commit]
  );

  const applyInboxReward = useCallback((payload: InboxRewardPayload) => {
    const now = Date.now();
    const base = stateRef.current;
    const res = applyInboxRewardPayload(base, payload, now);
    if (res.avatarsUnlocked.length) refreshRights(n => n + 1);
    const stamped = stampGameChange(base, res.state, now);
    stateRef.current = stamped;
    setState(stamped);
    return { ...res, state: stamped };
  }, []);

  const effectiveNow = isHydrated ? getEffectiveNow(state, realNow) : 0;
  const todayKey = isHydrated ? formatDateKey(effectiveNow) : "";
  const todayLog = useMemo(() => {
    if (!todayKey) return createEmptyDailyLog("----");
    return state.dailyHistory[todayKey] ?? createEmptyDailyLog(todayKey);
  }, [state.dailyHistory, todayKey]);
  const todayTasks = useMemo(() => {
    if (!todayKey) return [];
    return state.tasksByDate[todayKey] ?? [];
  }, [state.tasksByDate, todayKey]);

  const value = useMemo<GameContextValue>(
    () => ({
      state,
      displayAvatar,
      isHydrated,
      effectiveNow,
      todayKey,
      todayLog,
      todayTasks,
      activeTaskId,
      setActiveTaskId,
      toasts,
      pushToast,
      dismissToast,
      hydrateFromCloud,
      applyMergedState,
      resetToGuestState,
      setUsername,
      completePomodoro,
      addTask,
      updateTaskPriority,
      toggleTask,
      deleteTask,
      carryOverYesterdayTasks,
      setStudyStars,
      openSingleCrate,
      openAllUnopenedCrates,
      equipCosmetic,
      equipBoostAura,
      selectAvatar,
      updateDeepFocusConfig,
      purchaseAvatarWithPoints,
      toggleAvatarLowPower,
      recordStudyHubPointsEvent,
      recordStudyPlanningReward,
      recordStudyCompletionReward,
      recordStudyEffortProgress,
      claimAchievement,
      applyInboxReward,
    }),
    [
      state,
      displayAvatar,
      isHydrated,
      effectiveNow,
      todayKey,
      todayLog,
      todayTasks,
      activeTaskId,
      toasts,
      pushToast,
      dismissToast,
      hydrateFromCloud,
      applyMergedState,
      resetToGuestState,
      setUsername,
      completePomodoro,
      addTask,
      updateTaskPriority,
      toggleTask,
      deleteTask,
      carryOverYesterdayTasks,
      setStudyStars,
      openSingleCrate,
      openAllUnopenedCrates,
      equipCosmetic,
      equipBoostAura,
      selectAvatar,
      updateDeepFocusConfig,
      purchaseAvatarWithPoints,
      toggleAvatarLowPower,
      recordStudyHubPointsEvent,
      recordStudyPlanningReward,
      recordStudyCompletionReward,
      recordStudyEffortProgress,
      claimAchievement,
      applyInboxReward,
    ]
  );

  return <GameContext.Provider value={value}>{children}</GameContext.Provider>;
}

export function useGameStore(): GameContextValue {
  const ctx = useContext(GameContext);
  if (!ctx) {
    throw new Error("useGameStore must be used inside a GameProvider");
  }
  return ctx;
}
