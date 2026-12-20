"use client";

import { useCallback, useEffect, useState } from "react";
import { CharacterCard } from "@/components/dashboard/CharacterCard";
import {
  DailyTasks,
  type TodoViewMode,
} from "@/components/dashboard/DailyTasks";
import { PomodoroTimer } from "@/components/dashboard/PomodoroTimer";

const TODO_VIEW_STORAGE_KEY = "levelia_focus_todo_view";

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
  const [todoView, setTodoView] = useState<TodoViewMode>("list");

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

  const isMatrix = todoView === "matrix";

  return (
    <div className="space-y-4 animate-float-in">
      <CharacterCard
        onOpenSeasons={onOpenSeasons}
        onOpenStore={onOpenStore}
        onOpenOwnerPanel={onOpenOwnerPanel}
      />
      <div className="grid gap-4 lg:grid-cols-12">
        <div className={isMatrix ? "lg:col-span-12" : "lg:col-span-7"}>
          <PomodoroTimer />
        </div>
        <div className={isMatrix ? "lg:col-span-12" : "lg:col-span-5"}>
          <DailyTasks
            todoView={todoView}
            onTodoViewChange={handleTodoViewChange}
          />
        </div>
      </div>
    </div>
  );
}
