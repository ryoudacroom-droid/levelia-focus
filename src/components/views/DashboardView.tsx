"use client";

import { useCallback, useEffect, useState } from "react";
import { ClipboardList, Timer } from "lucide-react";
import { CharacterCard } from "@/components/dashboard/CharacterCard";
import {
  DailyTasks,
  type TodoViewMode,
} from "@/components/dashboard/DailyTasks";
import {
  PomodoroTimer,
  type TimerStatusSnapshot,
} from "@/components/dashboard/PomodoroTimer";
import { useLanguage } from "@/store/useLanguageStore";

const TODO_VIEW_STORAGE_KEY = "levelia_focus_todo_view";

type HomeSectionTab = "focus" | "tasks";

interface DashboardViewProps {
  onOpenSeasons?: (section: "exclusive" | "titles" | "frames") => void;
  onOpenStore?: (section: "treasury") => void;
  onOpenOwnerPanel?: () => void;
}

export function DashboardView({
  onOpenSeasons,
  onOpenStore,
  onOpenOwnerPanel,
}: DashboardViewProps = {}) {
  const { isAr } = useLanguage();
  const [todoView, setTodoView] = useState<TodoViewMode>("list");
  const [activeTab, setActiveTab] = useState<HomeSectionTab>("focus");
  const [timerStatus, setTimerStatus] = useState<TimerStatusSnapshot | null>(
    null
  );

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

  return (
    <div className="space-y-4 animate-float-in">
      <CharacterCard
        onOpenSeasons={onOpenSeasons}
        onOpenStore={onOpenStore}
        onOpenOwnerPanel={onOpenOwnerPanel}
      />

      {/* Centered Segmented Switcher: Focus Timer | Daily Tasks */}
      <div
        role="tablist"
        aria-label={isAr ? "قسم التركيز والمهام" : "Focus and Tasks"}
        className="mx-auto grid w-full max-w-md grid-cols-2 gap-1 rounded-xl border border-[#262A33] bg-[#16181D] p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "focus"}
          onClick={() => setActiveTab("focus")}
          className={`inline-flex h-10 items-center justify-center gap-2 rounded-lg text-xs font-bold transition-colors ${
            activeTab === "focus"
              ? "bg-[#E5A93C] text-[#0E0F12]"
              : "text-[#9CA3AF] hover:text-[#F4F5F7]"
          }`}
        >
          <Timer className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">
            {isAr ? "مؤقت التركيز" : "Focus Timer"}
          </span>
          {activeTab !== "focus" && timerStatus?.isRunning && (
            <span
              dir="ltr"
              className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                timerStatus.mode === "break"
                  ? "bg-[#4ADE80]/15 text-[#4ADE80]"
                  : "bg-[#E5A93C]/15 text-[#E5A93C]"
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
          onClick={() => setActiveTab("tasks")}
          className={`inline-flex h-10 items-center justify-center gap-2 rounded-lg text-xs font-bold transition-colors ${
            activeTab === "tasks"
              ? "bg-[#E5A93C] text-[#0E0F12]"
              : "text-[#9CA3AF] hover:text-[#F4F5F7]"
          }`}
        >
          <ClipboardList className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">
            {isAr ? "المهام اليومية" : "Daily Tasks"}
          </span>
        </button>
      </div>

      {/* Single Active Panel (Both stay mounted via CSS hidden to preserve timer & draft task state) */}
      <div className={isMatrix ? "mx-auto w-full max-w-4xl" : "mx-auto w-full max-w-2xl"}>
        <div
          role="tabpanel"
          className={activeTab === "focus" ? "block" : "hidden"}
        >
          <PomodoroTimer onTimerStatusChange={setTimerStatus} />
        </div>
        <div
          role="tabpanel"
          className={activeTab === "tasks" ? "block" : "hidden"}
        >
          <DailyTasks
            todoView={todoView}
            onTodoViewChange={handleTodoViewChange}
          />
        </div>
      </div>
    </div>
  );
}
