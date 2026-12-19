"use client";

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
  applyInboxRewardPayload,
  applyStudyHubStars,
  checkAndLockDailyTasksStreak,
  clampFocusMinutes,
  completePomodoroSession,
  createEmptyDailyLog,
  createId,
  createInitialGameState,
  DEFAULT_FOCUS_MINUTES,
  equipItem,
  formatDateKey,
  getEffectiveNow,
  getTaskCompletionStatus,
  openAllCrates,
  openCrate,
  syncSeasonAndStreaks,
  syncTodoStarsForToday,
} from "@/lib/rpg-engine";
import { toRoman } from "@/lib/rarity";
import { loadOrCreateInitialState, localStorageAdapter } from "@/lib/storage";
import { useAuth } from "@/store/useAuthStore";
import { useLanguage } from "@/store/useLanguageStore";
import type {
  CrateDropResult,
  DailyLog,
  DailyTask,
  ExpGrantSummary,
  GameState,
  InboxRewardPayload,
  ItemSlot,
  SubscriptionState,
  TaskPriority,
  ToastMessage,
} from "@/types/game";

interface GameContextValue {
  state: GameState;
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
  hydrateFromCloud: (cloudState: GameState) => GameState;
  setUsername: (name: string) => void;
  completePomodoro: (
    focusedMinutes?: number,
    linkedTaskId?: string | null
  ) => void;
  addTask: (
    title: string,
    estimatedSessions?: number,
    priority?: TaskPriority
  ) => void;
  updateTaskPriority: (taskId: string, priority: TaskPriority) => void;
  toggleTask: (taskId: string) => void;
  deleteTask: (taskId: string) => void;
  setStudyStars: (stars: 1 | 2 | 3 | 4 | 5) => void;
  openSingleCrate: (crateId?: string) => CrateDropResult | null;
  openAllUnopenedCrates: () => CrateDropResult[];
  equipCosmetic: (itemId: string | null, slot: ItemSlot) => void;
  applyInboxReward: (payload: InboxRewardPayload) => {
    state: GameState;
    cratesAdded: number;
    generalExpGranted: number;
    boostsGained: number;
    cosmeticsUnlocked: string[];
    grantsFirstTrial: boolean;
    subscriptionGranted: SubscriptionState | null;
    seasonTrackCompCrates: number;
  };
}

const GameContext = createContext<GameContextValue | null>(null);

export function GameProvider({ children }: { children: ReactNode }) {
  const { accountBadges } = useAuth();
  const { t } = useLanguage();
  const tRef = useRef(t);
  useEffect(() => {
    tRef.current = t;
  }, [t]);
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

  // Hydrate from localStorage on client mount
  useEffect(() => {
    queueMicrotask(() => {
      const now = Date.now();
      const loaded = loadOrCreateInitialState(now);
      const { state: synced, seasonReset } = syncSeasonAndStreaks(loaded, now);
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
  }, [pushToast]);

  // Persist to localStorage whenever state updates after hydration
  useEffect(() => {
    if (!isHydrated) return;
    localStorageAdapter.save(state);
  }, [state, isHydrated]);

  // 1-second tick for live Season countdown & rollover detection
  useEffect(() => {
    if (!isHydrated) return;
    const interval = setInterval(() => {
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
    }, 1000);
    return () => clearInterval(interval);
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

      if (summary.boostsGained > 0) {
        pushToast(
          {
            title: tt.prestigeTitle(toRoman(summary.boostsGained)),
            description: tt.prestigeDesc,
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

  const hydrateFromCloud = useCallback((cloudState: GameState): GameState => {
    const now = Date.now();
    const { state: synced } = syncSeasonAndStreaks(cloudState, now);
    stateRef.current = synced;
    localStorageAdapter.save(synced);
    setState(synced);
    return synced;
  }, []);

  const setUsername = useCallback((name: string) => {
    const trimmed = name.trim().slice(0, 24);
    if (!trimmed) return;
    setState((prev) => ({
      ...prev,
      profile: { ...prev.profile, username: trimmed },
    }));
  }, []);

  const completePomodoro = useCallback(
    (
      focusedMinutes: number = DEFAULT_FOCUS_MINUTES,
      linkedTaskId?: string | null
    ) => {
      const safeMinutes = clampFocusMinutes(focusedMinutes);
      const targetTaskId =
        linkedTaskId !== undefined ? linkedTaskId : activeTaskId;
      const now = Date.now();
      setState((prev) => {
        const result = completePomodoroSession(
          prev,
          safeMinutes,
          now,
          targetTaskId
        );
        const tt = tRef.current.toasts;
        const note = [
          result.incrementedTaskTitle
            ? tt.pomodoroLinkedNote(result.incrementedTaskTitle)
            : null,
          result.streakAwarded ? tt.pomodoroStreakNote : null,
          tt.bankedMinsNote(result.newBankedMinutes),
        ]
          .filter(Boolean)
          .join(" • ");
        queueMicrotask(() => {
          notifyExpSummary(
            tt.pomodoroCompleteSource(safeMinutes),
            result.summary,
            note
          );
        });
        return result.state;
      });
    },
    [activeTaskId, notifyExpSummary]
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
      setState((prev) => {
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
        return syncTodoStarsForToday(withTask, now).state;
      });
    },
    []
  );

  const updateTaskPriority = useCallback(
    (taskId: string, priority: TaskPriority) => {
      const now = Date.now();
      setState((prev) => {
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
        const tt = tRef.current.toasts;
        const starResult = syncTodoStarsForToday(updatedState, now);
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
      });
    },
    [notifyExpSummary]
  );

  const toggleTask = useCallback(
    (taskId: string) => {
      const now = Date.now();
      let completedNow = false;
      setState((prev) => {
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
        const starResult = syncTodoStarsForToday(streakResult.state, now);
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
      });
      if (completedNow) {
        setActiveTaskId((cur) => (cur === taskId ? null : cur));
      }
    },
    [notifyExpSummary]
  );

  const deleteTask = useCallback(
    (taskId: string) => {
      const now = Date.now();
      setActiveTaskId((cur) => (cur === taskId ? null : cur));
      setState((prev) => {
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
        const tt = tRef.current.toasts;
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
        const starResult = syncTodoStarsForToday(streakResult.state, now);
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
      });
    },
    [notifyExpSummary]
  );

  const setStudyStars = useCallback(
    (stars: 1 | 2 | 3 | 4 | 5) => {
      const now = Date.now();
      const tt = tRef.current.toasts;
      setState((prev) => {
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
    [notifyExpSummary, pushToast]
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
      const result = openCrate(stateRef.current, crateId, Math.random, now);
      if (!result.drop) return null;
      stateRef.current = result.state;
      setState(result.state);
      const drop = result.drop;
      queueMicrotask(() => notifyCrateDrops([drop]));
      return drop;
    },
    [notifyCrateDrops]
  );

  const openAllUnopenedCrates = useCallback((): CrateDropResult[] => {
    const now = Date.now();
    const result = openAllCrates(stateRef.current, Math.random, now);
    if (result.drops.length === 0) return [];
    stateRef.current = result.state;
    setState(result.state);
    queueMicrotask(() => notifyCrateDrops(result.drops));
    return result.drops;
  }, [notifyCrateDrops]);

  const equipCosmetic = useCallback(
    (itemId: string | null, slot: ItemSlot) => {
      setState((prev) => equipItem(prev, itemId, slot, accountBadges));
    },
    [accountBadges]
  );

  const applyInboxReward = useCallback((payload: InboxRewardPayload) => {
    const res = applyInboxRewardPayload(stateRef.current, payload, Date.now());
    stateRef.current = res.state;
    setState(res.state);
    return res;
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
      setUsername,
      completePomodoro,
      addTask,
      updateTaskPriority,
      toggleTask,
      deleteTask,
      setStudyStars,
      openSingleCrate,
      openAllUnopenedCrates,
      equipCosmetic,
      applyInboxReward,
    }),
    [
      state,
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
      setUsername,
      completePomodoro,
      addTask,
      updateTaskPriority,
      toggleTask,
      deleteTask,
      setStudyStars,
      openSingleCrate,
      openAllUnopenedCrates,
      equipCosmetic,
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
