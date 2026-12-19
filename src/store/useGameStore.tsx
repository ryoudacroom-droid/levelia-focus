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
  applyStudyHubStars,
  awardGeneralExp,
  checkAndLockDailyTasksStreak,
  completePomodoroSession,
  createEmptyDailyLog,
  createId,
  createInitialGameState,
  equipItem,
  formatDateKey,
  getEffectiveNow,
  openAllCrates,
  openCrate,
  simulateNextDay,
  syncSeasonAndStreaks,
} from "@/lib/rpg-engine";
import { toRoman } from "@/lib/rarity";
import {
  clearAllStorage,
  loadOrCreateInitialState,
  localStorageAdapter,
} from "@/lib/storage";
import type {
  CrateDropResult,
  DailyLog,
  DailyTask,
  ExpGrantSummary,
  GameState,
  ItemSlot,
  ToastMessage,
} from "@/types/game";

interface GameContextValue {
  state: GameState;
  isHydrated: boolean;
  effectiveNow: number;
  todayKey: string;
  todayLog: DailyLog;
  todayTasks: DailyTask[];
  toasts: ToastMessage[];
  pushToast: (toast: Omit<ToastMessage, "id">, durationMs?: number) => void;
  dismissToast: (id: string) => void;
  resetVersion: number;
  hydrateFromCloud: (cloudState: GameState) => void;
  setUsername: (name: string) => void;
  completePomodoro: (focusedMinutes?: number) => void;
  addTask: (title: string) => void;
  toggleTask: (taskId: string) => void;
  deleteTask: (taskId: string) => void;
  setStudyStars: (stars: 1 | 2 | 3 | 4 | 5) => void;
  openSingleCrate: (crateId?: string) => CrateDropResult | null;
  openAllUnopenedCrates: () => CrateDropResult[];
  equipCosmetic: (itemId: string | null, slot: ItemSlot) => void;
  advanceDayDev: () => void;
  devGrantBonusExp: (amount: number) => void;
  resetAllData: () => void;
}

const GameContext = createContext<GameContextValue | null>(null);

export function GameProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<GameState>(() =>
    createInitialGameState(0)
  );
  const [isHydrated, setIsHydrated] = useState(false);
  const [realNow, setRealNow] = useState<number>(0);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [resetVersion, setResetVersion] = useState(0);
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
        pushToast({
          title: `Season ${synced.season.number} Has Begun!`,
          description:
            "Weekly Season Level reset to 1. Your crates and gear are safe.",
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
          pushToast({
            title: `Season ${synced.season.number} Started!`,
            description: "7-day cycle rolled over. Weekly Season Level reset to 1.",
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
      if (summary.grantedGeneralExp > 0) {
        pushToast({
          title: `${sourceLabel}: +${summary.grantedGeneralExp} Gen / +${summary.grantedSeasonExp} Season EXP`,
          description: summary.capped
            ? `Daily Cap reached (100/100).${extraNote ? ` ${extraNote}` : ""}`
            : extraNote,
          tone: "exp",
        });
      } else if (summary.capped) {
        pushToast({
          title: "Daily EXP Cap Reached (100/100)",
          description: extraNote ?? "Streaks & focus minutes still logged normally.",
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
            title: `Prestige! Character Boost ${toRoman(summary.boostsGained)} Gained!`,
            description: "Reached Lv. 100 General — prestige aura upgraded.",
            tone: "level",
          },
          6000
        );
      }

      if (summary.cratesEarned.length > 0) {
        const goldenCount = summary.cratesEarned.filter(
          (c) => c.type === "golden"
        ).length;
        const total = summary.cratesEarned.length;
        pushToast(
          {
            title: `Earned ${total} Season ${total === 1 ? "Crate" : "Crates"}!`,
            description:
              goldenCount > 0
                ? `Includes ${goldenCount} Golden Milestone ${
                    goldenCount === 1 ? "Crate" : "Crates"
                  }!`
                : "Visit Season & Crates to open your loot.",
            tone: "crate",
          },
          5500
        );
      }
    },
    [pushToast]
  );

  const hydrateFromCloud = useCallback((cloudState: GameState) => {
    const now = Date.now();
    const { state: synced } = syncSeasonAndStreaks(cloudState, now);
    stateRef.current = synced;
    localStorageAdapter.save(synced);
    setState(synced);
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
    (focusedMinutes: number = 25) => {
      const now = Date.now();
      setState((prev) => {
        const result = completePomodoroSession(prev, focusedMinutes, now);
        const note = [
          result.streakAwarded ? "🔥 Pomodoro Streak +1" : null,
          `${result.newBankedMinutes}/10 mins banked`,
        ]
          .filter(Boolean)
          .join(" • ");
        queueMicrotask(() => {
          notifyExpSummary("Pomodoro Complete", result.summary, note);
        });
        return result.state;
      });
    },
    [notifyExpSummary]
  );

  const addTask = useCallback((title: string) => {
    const trimmed = title.trim();
    if (!trimmed) return;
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
      };
      return {
        ...prev,
        tasksByDate: {
          ...prev.tasksByDate,
          [todayKey]: [...existing, newTask],
        },
      };
    });
  }, []);

  const toggleTask = useCallback(
    (taskId: string) => {
      const now = Date.now();
      setState((prev) => {
        const effectiveNow = getEffectiveNow(prev, now);
        const todayKey = formatDateKey(effectiveNow);
        const existing = prev.tasksByDate[todayKey] ?? [];
        const updatedTasks = existing.map((task) =>
          task.id === taskId ? { ...task, completed: !task.completed } : task
        );
        const updatedState: GameState = {
          ...prev,
          tasksByDate: {
            ...prev.tasksByDate,
            [todayKey]: updatedTasks,
          },
        };
        const streakResult = checkAndLockDailyTasksStreak(updatedState, now);
        if (streakResult.streakLockedNow && streakResult.summary) {
          queueMicrotask(() => {
            notifyExpSummary(
              "Daily Tasks Complete!",
              streakResult.summary!,
              "✅ Daily Tasks Streak locked in for today!"
            );
          });
        }
        return streakResult.state;
      });
    },
    [notifyExpSummary]
  );

  const deleteTask = useCallback(
    (taskId: string) => {
      const now = Date.now();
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
        const streakResult = checkAndLockDailyTasksStreak(updatedState, now);
        if (streakResult.streakLockedNow && streakResult.summary) {
          queueMicrotask(() => {
            notifyExpSummary(
              "Daily Tasks Complete!",
              streakResult.summary!,
              "✅ Daily Tasks Streak locked in for today!"
            );
          });
        }
        return streakResult.state;
      });
    },
    [notifyExpSummary]
  );

  const setStudyStars = useCallback(
    (stars: 1 | 2 | 3 | 4 | 5) => {
      const now = Date.now();
      setState((prev) => {
        const result = applyStudyHubStars(prev, stars, now);
        if (!result.summary) {
          queueMicrotask(() => {
            pushToast({
              title: `Already at ${stars}★ or higher today`,
              description: "Use 'Simulate Next Day' in Dev Mode to reset today's stars.",
              tone: "info",
            });
          });
          return result.state;
        }
        queueMicrotask(() => {
          notifyExpSummary(
            `Study Hub ${stars}★ Reward`,
            result.summary!,
            result.streakAwarded ? "⭐ Study Hub Streak +1" : `Upgraded to ${stars}/5 Stars`
          );
        });
        return result.state;
      });
    },
    [notifyExpSummary, pushToast]
  );

  const openSingleCrate = useCallback((crateId?: string): CrateDropResult | null => {
    const now = Date.now();
    const result = openCrate(stateRef.current, crateId, Math.random, now);
    if (!result.drop) return null;
    stateRef.current = result.state;
    setState(result.state);
    return result.drop;
  }, []);

  const openAllUnopenedCrates = useCallback((): CrateDropResult[] => {
    const now = Date.now();
    const result = openAllCrates(stateRef.current, Math.random, now);
    if (result.drops.length === 0) return [];
    stateRef.current = result.state;
    setState(result.state);
    return result.drops;
  }, []);

  const equipCosmetic = useCallback((itemId: string | null, slot: ItemSlot) => {
    setState((prev) => equipItem(prev, itemId, slot));
  }, []);

  const advanceDayDev = useCallback(() => {
    const now = Date.now();
    setState((prev) => {
      const { state: next, seasonReset, newDateKey } = simulateNextDay(prev, now);
      queueMicrotask(() => {
        pushToast({
          title: `Advanced to ${newDateKey}`,
          description: seasonReset
            ? `Daily Cap reset to 0/100 • Season ${next.season.number} started!`
            : "Daily Cap reset to 0/100. Streaks are ready for the new day.",
          tone: "info",
        });
      });
      return next;
    });
  }, [pushToast]);

  const devGrantBonusExp = useCallback(
    (amount: number) => {
      const now = Date.now();
      setState((prev) => {
        const result = awardGeneralExp(prev, amount, now, {
          bypassDailyCap: true,
        });
        queueMicrotask(() => {
          notifyExpSummary(
            "Dev Boost",
            result.summary,
            "Bypassed daily cap (Dev/Test Mode only)."
          );
        });
        return result.state;
      });
    },
    [notifyExpSummary]
  );

  const resetAllData = useCallback(() => {
    const now = Date.now();
    clearAllStorage();
    const fresh = createInitialGameState(now);
    setState(fresh);
    setRealNow(now);
    setResetVersion((v) => v + 1);
    pushToast({
      title: "Save Data Reset",
      description: "Started a fresh Level 1 adventure.",
      tone: "warning",
    });
  }, [pushToast]);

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
      toasts,
      pushToast,
      dismissToast,
      resetVersion,
      hydrateFromCloud,
      setUsername,
      completePomodoro,
      addTask,
      toggleTask,
      deleteTask,
      setStudyStars,
      openSingleCrate,
      openAllUnopenedCrates,
      equipCosmetic,
      advanceDayDev,
      devGrantBonusExp,
      resetAllData,
    }),
    [
      state,
      isHydrated,
      effectiveNow,
      todayKey,
      todayLog,
      todayTasks,
      toasts,
      pushToast,
      dismissToast,
      resetVersion,
      hydrateFromCloud,
      setUsername,
      completePomodoro,
      addTask,
      toggleTask,
      deleteTask,
      setStudyStars,
      openSingleCrate,
      openAllUnopenedCrates,
      equipCosmetic,
      advanceDayDev,
      devGrantBonusExp,
      resetAllData,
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
