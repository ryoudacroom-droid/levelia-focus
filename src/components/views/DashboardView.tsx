"use client";
import { useTour, Welcome, Goal } from "../guide/LiveTour";

import { useCallback, useEffect, useState } from "react";
import { ClipboardList, Timer, Users } from "lucide-react";
import { useGameStore } from "@/store/useGameStore";
import { CharacterCard } from "@/components/dashboard/CharacterCard";
import {
  DailyTasks,
  type TodoViewMode,
} from "@/components/dashboard/DailyTasks";
import {
  PomodoroTimer,
  type TimerStatusSnapshot,
} from "@/components/dashboard/PomodoroTimer";
import { StudyGroupView } from "@/components/views/StudyGroupView";
import { normalizeRoomCode, PENDING_JOIN_GROUP_KEY } from "@/lib/study-group";
import { useLanguage } from "@/store/useLanguageStore";

const TODO_VIEW_STORAGE_KEY = "levelia_focus_todo_view";

type HomeSectionTab = "focus" | "tasks";
type FocusSubTab = "solo" | "group";

interface DashboardViewProps {
  onBusy?: (busy: boolean) => void;
  onHistory?: () => void;
  onOpenSeasons?: (section: "exclusive" | "titles" | "frames") => void;
  onOpenStore?: (section: "treasury") => void;
  onOpenOwnerPanel?: () => void;
}

export function DashboardView({
  onBusy,
  onHistory,
  onOpenSeasons,
  onOpenStore,
  onOpenOwnerPanel,
}: DashboardViewProps = {}) {
  const { isAr, t } = useLanguage();
  const { setActiveTaskId, todayLog, state } = useGameStore();
  const [todoView, setTodoView] = useState<TodoViewMode>("list");
  const tour = useTour();
  const [tab, setActiveTab] = useState<HomeSectionTab>("focus");
  const activeTab = tour.active ? (tour.taskTab ? "tasks" : "focus") : tab;
  const [subTab, setFocusSubTab] = useState<FocusSubTab>("solo");
  const focusSubTab = tour.active ? "solo" : subTab;
  const [joined, setJoined] = useState(false);
  const [isGroupRunning, setIsGroupRunning] = useState(false);
  const [pendingJoinCode, setPendingJoinCode] = useState<string | null>(null);
  const [timerStatus, setTimerStatus] = useState<TimerStatusSnapshot | null>(
    null,
  );

  // Detect ?joinGroup=<CODE> invite link (or saved pending code after sign-in)
  useEffect(() => {
    if (typeof window === "undefined") return;
    queueMicrotask(() => {
      try {
        const params = new URLSearchParams(window.location.search);
        const fromUrl = params.get("joinGroup");
        if (fromUrl) {
          const clean = normalizeRoomCode(fromUrl);
          params.delete("joinGroup");
          const qs = params.toString();
          const cleanUrl = `${window.location.pathname}${qs ? `?${qs}` : ""}${window.location.hash}`;
          window.history.replaceState({}, "", cleanUrl);
          if (clean.length === 6) {
            window.sessionStorage.setItem(PENDING_JOIN_GROUP_KEY, clean);
            setPendingJoinCode(clean);
            setActiveTab("focus");
            setFocusSubTab("group");
            return;
          }
        }
        const savedPending = window.sessionStorage.getItem(
          PENDING_JOIN_GROUP_KEY,
        );
        if (savedPending) {
          const clean = normalizeRoomCode(savedPending);
          if (clean.length === 6) {
            setPendingJoinCode(clean);
            setActiveTab("focus");
            setFocusSubTab("group");
          } else {
            window.sessionStorage.removeItem(PENDING_JOIN_GROUP_KEY);
          }
        }
      } catch {
        // Ignore storage/history errors
      }
    });
  }, []);

  const handlePendingJoinConsumed = useCallback(() => {
    setPendingJoinCode(null);
    try {
      window.sessionStorage.removeItem(PENDING_JOIN_GROUP_KEY);
    } catch {
      // Ignore
    }
  }, []);

  useEffect(() => {
    queueMicrotask(() => {
      try {
        const saved = window.localStorage.getItem(TODO_VIEW_STORAGE_KEY);
        if (saved === "matrix" || saved === "list") {
          setTodoView(saved);
        }
      } catch {
        // Ignore storage errors (private mode / SSR)
      }
    });
  }, []);

  const handleTodoViewChange = useCallback((next: TodoViewMode) => {
    setTodoView(next);
    try {
      window.localStorage.setItem(TODO_VIEW_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const isMatrix = activeTab === "tasks" && todoView === "matrix";
  const isSoloRunning = Boolean(timerStatus?.locked);
  useEffect(() => {
    onBusy?.(isSoloRunning || isGroupRunning);
  }, [isSoloRunning, isGroupRunning, onBusy]);
  const isFocusWide = activeTab === "focus" && focusSubTab === "group";

  return (
    <div
      className={
        "dashboard space-y-4 animate-float-in " +
        (!isMatrix && !isFocusWide ? "split-dashboard" : "")
      }
    >
      <Welcome />
      <div className="space-y-4">
        {/* Centered Segmented Switcher: Focus Timer | Daily Tasks */}
        <div
          role="tablist"
          aria-label={isAr ? "قسم التركيز والمهام" : "Focus and Tasks"}
          className="mx-auto grid w-full max-w-md grid-cols-2 gap-1 rounded-xl border border-border-subtle bg-surface p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "focus"}
            onClick={() => setActiveTab("focus")}
            className={`inline-flex h-10 items-center justify-center gap-2 rounded-lg text-xs font-bold transition-colors ${
              activeTab === "focus"
                ? "bg-accent-primary text-background"
                : "text-text-secondary hover:text-foreground"
            }`}
          >
            <Timer className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">
              {isAr ? "مؤقت التركيز" : "Focus Timer"}
            </span>
            {activeTab !== "focus" && timerStatus?.isRunning && (
              <span
                dir="ltr"
                className={`rounded-full px-1.5 py-0.5 font-mono text-xs font-bold ${
                  timerStatus.mode === "break"
                    ? "bg-accent-positive/15 text-accent-positive"
                    : "bg-accent-primary/15 text-accent-primary"
                }`}
              >
                {timerStatus.formatted}
              </span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "tasks"}
            data-tutorial-id="open"
            onClick={() => {
              if (tour.step === "open") tour.next();
              else setActiveTab("tasks");
            }}
            className={`inline-flex h-10 items-center justify-center gap-2 rounded-lg text-xs font-bold transition-colors ${
              activeTab === "tasks"
                ? "bg-accent-primary text-background"
                : "text-text-secondary hover:text-foreground"
            }`}
          >
            <ClipboardList className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">
              {isAr ? "المهام اليومية" : "Daily Tasks"}
            </span>
          </button>
        </div>

        {/* Single Active Panel (Both stay mounted via CSS hidden to preserve timer & draft task state) */}
        <div
          className={
            isMatrix
              ? "mx-auto w-full max-w-4xl"
              : isFocusWide
                ? "mx-auto w-full max-w-3xl"
                : "mx-auto w-full max-w-2xl"
          }
        >
          <div
            role="tabpanel"
            className={activeTab === "focus" ? "space-y-3" : "hidden"}
          >
            {/* Centered 2-Tab Switcher: Solo Focus | Study Group (2–20) */}
            <div
              role="tablist"
              aria-label={isAr ? "نوع جلسة التركيز" : "Focus mode"}
              className="mx-auto grid w-full max-w-sm grid-cols-2 gap-1 rounded-xl border border-border-subtle bg-surface p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={focusSubTab === "solo"}
                disabled={isGroupRunning || joined}
                data-tutorial-id="solo"
                onClick={() => setFocusSubTab("solo")}
                className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                  focusSubTab === "solo"
                    ? "bg-accent-primary text-background"
                    : "text-text-secondary hover:text-foreground"
                }`}
              >
                <Timer className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">
                  {isAr ? "تركيز فردي" : "Solo Focus"}
                </span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={focusSubTab === "group"}
                disabled={isSoloRunning}
                data-tutorial-id="group"
                onClick={() => setFocusSubTab("group")}
                className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                  focusSubTab === "group"
                    ? "bg-accent-primary text-background"
                    : "text-text-secondary hover:text-foreground"
                }`}
              >
                <Users className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">
                  {isAr ? "مجموعة مذاكرة" : "Study Group"}
                </span>
                <span
                  dir="ltr"
                  className={`rounded-full px-1.5 py-0.5 font-mono text-xs font-bold ${
                    focusSubTab === "group"
                      ? "bg-background/15 text-background"
                      : "bg-border-subtle text-text-secondary"
                  }`}
                >
                  2–20
                </span>
              </button>
            </div>

            <div className={focusSubTab === "solo" ? "block" : "hidden"}>
              <PomodoroTimer onTimerStatusChange={setTimerStatus} />
            </div>

            {(focusSubTab === "group" ||
              joined ||
              isGroupRunning ||
              Boolean(pendingJoinCode)) && (
              <div className={focusSubTab === "group" ? "block" : "hidden"}>
                <StudyGroupView
                  onJoined={setJoined}
                  embedded
                  pendingJoinCode={pendingJoinCode}
                  onPendingJoinConsumed={handlePendingJoinConsumed}
                  onSessionRunningChange={setIsGroupRunning}
                />
              </div>
            )}
          </div>
          <div
            role="tabpanel"
            className={activeTab === "tasks" ? "block" : "hidden"}
          >
            <DailyTasks
              linkTask={(id) => {
                if (isSoloRunning || isGroupRunning || joined) return;
                if (tour.step === "link" && id === tour.j.taskId) {
                  if (!tour.replay) setActiveTaskId(id);
                  tour.next();
                  return;
                }
                setActiveTaskId(id);
                if (id) {
                  setActiveTab("focus");
                  setFocusSubTab("solo");
                }
              }}
              todoView={todoView}
              onTodoViewChange={handleTodoViewChange}
            />
          </div>
        </div>
        <div className="flex flex-wrap justify-between gap-2 text-sm">
          <button
            className="rounded-xl bg-surface-elevated p-3"
            data-tutorial-id="history"
            onClick={onHistory}
          >
            {t.nav.streakHistory}
          </button>
          <Goal />
        </div>
      </div>
      <CharacterCard
        onOpenSeasons={onOpenSeasons}
        onOpenStore={onOpenStore}
        onOpenOwnerPanel={onOpenOwnerPanel}
      />
    </div>
  );
}
