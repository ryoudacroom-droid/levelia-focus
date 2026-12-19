"use client";

import { useState, type FormEvent } from "react";
import {
  Check,
  CheckCircle2,
  ClipboardList,
  Minus,
  Play,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import { calculateTodoRawStars } from "@/lib/rpg-engine";
import { useGameStore } from "@/store/useGameStore";
import type { TaskCompletionStatus } from "@/types/game";

function getStatusBadge(status: TaskCompletionStatus | undefined) {
  if (status === "early") {
    return {
      label: "Early",
      cls: "border-sky-400/50 bg-sky-500/15 text-sky-200",
    };
  }
  if (status === "overtime") {
    return {
      label: "Overtime",
      cls: "border-amber-400/50 bg-amber-500/15 text-amber-200",
    };
  }
  return {
    label: "On Target",
    cls: "border-emerald-400/50 bg-emerald-500/15 text-emerald-200",
  };
}

export function DailyTasks() {
  const {
    todayTasks,
    todayLog,
    activeTaskId,
    setActiveTaskId,
    addTask,
    toggleTask,
    deleteTask,
  } = useGameStore();
  const [input, setInput] = useState("");
  const [estimatedSessions, setEstimatedSessions] = useState(1);

  const completedCount = todayTasks.filter((t) => t.completed).length;
  const totalCount = todayTasks.length;
  const progressPct =
    totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;
  const maxStarsForToday = calculateTodoRawStars(totalCount, totalCount);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;
    addTask(input, estimatedSessions);
    setInput("");
    setEstimatedSessions(1);
  };

  return (
    <section className="rpg-panel flex h-full flex-col rounded-2xl p-5 sm:p-6">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div
            className={`flex h-9 w-9 items-center justify-center rounded-xl border ${
              todayLog.tasksStreakDone
                ? "border-emerald-500/45 bg-emerald-500/15 text-emerald-300"
                : "border-slate-700 bg-slate-800/80 text-slate-300"
            }`}
          >
            <ClipboardList className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-100 sm:text-lg">
              Daily To-Do List
            </h2>
            <p className="text-xs text-slate-400">
              All done (≥1) = +10 Streak EXP • Drives Daily 0–5★ Meter
            </p>
          </div>
        </div>

        <span
          className={`shrink-0 rounded-full px-2.5 py-1 font-mono text-[11px] font-semibold ${
            todayLog.tasksStreakDone
              ? "border border-emerald-400/50 bg-emerald-500/15 text-emerald-300"
              : "border border-slate-700 bg-slate-900 text-slate-400"
          }`}
        >
          {completedCount}/{totalCount}
        </span>
      </div>

      {/* Progress & Streak Status */}
      <div className="mt-4">
        <div className="h-1.5 overflow-hidden rounded-full bg-slate-800/90">
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              todayLog.tasksStreakDone
                ? "bg-gradient-to-r from-emerald-500 to-teal-300"
                : "bg-gradient-to-r from-sky-500 to-emerald-400"
            }`}
            style={{ width: `${progressPct}%` }}
          />
        </div>
        <div className="mt-2 flex items-center justify-between text-[11px]">
          {todayLog.tasksStreakDone ? (
            <span className="inline-flex items-center gap-1 font-semibold text-emerald-300">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Daily Tasks Streak locked in (+10 Gen EXP)
            </span>
          ) : totalCount === 0 ? (
            <span className="text-slate-500">
              Add 3+ tasks to unlock up to 5★ today
            </span>
          ) : (
            <span className="text-slate-400">
              {totalCount - completedCount} left for +10 Streak EXP
            </span>
          )}
          <span className="font-mono text-slate-500">{progressPct}%</span>
        </div>

        {totalCount > 0 && totalCount < 3 && (
          <div className="mt-2.5 flex items-center gap-1.5 rounded-lg border border-amber-400/35 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-200">
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-amber-300" />
            <span>
              Add 3+ tasks to unlock up to 5★ today (current max:{" "}
              <strong className="font-mono">{maxStarsForToday}★</strong>)
            </span>
          </div>
        )}
      </div>

      {/* Add Task Form (Title + Estimated Sessions) */}
      <form onSubmit={handleSubmit} className="mt-4 space-y-2">
        <div className="flex gap-2">
          <input
            type="text"
            value={input}
            maxLength={120}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Add a daily task..."
            className="min-w-0 flex-1 rounded-xl border border-slate-700/80 bg-slate-950/70 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 outline-none transition focus:border-sky-400/70 focus:ring-2 focus:ring-sky-500/20"
          />
          <button
            type="submit"
            disabled={!input.trim()}
            aria-label="Add task"
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-sky-500/20 px-3.5 py-2.5 text-sm font-semibold text-sky-200 ring-1 ring-sky-400/40 transition hover:bg-sky-500/30 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Plus className="h-4 w-4" />
            <span className="hidden sm:inline">Add</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800/90 bg-slate-950/50 px-3 py-1.5">
          <span className="text-[11px] font-medium text-slate-400">
            Estimated Focus Sessions (25m units)
          </span>
          <div className="flex items-center gap-2">
            <span className="font-mono text-[11px] text-sky-300">
              {estimatedSessions}{" "}
              {estimatedSessions === 1 ? "session" : "sessions"} (~
              {estimatedSessions * 25}m)
            </span>
            <div className="inline-flex items-center rounded-lg border border-slate-700/80 bg-slate-900 p-0.5">
              <button
                type="button"
                disabled={estimatedSessions <= 1}
                onClick={() =>
                  setEstimatedSessions((n) => Math.max(1, n - 1))
                }
                aria-label="Decrease estimated sessions"
                className="rounded p-1 text-slate-300 hover:bg-slate-800 disabled:opacity-35"
              >
                <Minus className="h-3 w-3" />
              </button>
              <span className="min-w-6 text-center font-mono text-xs font-bold text-slate-100">
                {estimatedSessions}
              </span>
              <button
                type="button"
                disabled={estimatedSessions >= 20}
                onClick={() =>
                  setEstimatedSessions((n) => Math.min(20, n + 1))
                }
                aria-label="Increase estimated sessions"
                className="rounded p-1 text-slate-300 hover:bg-slate-800 disabled:opacity-35"
              >
                <Plus className="h-3 w-3" />
              </button>
            </div>
          </div>
        </div>
      </form>

      {/* Task List */}
      <div className="mt-4 flex-1 space-y-2 overflow-y-auto pr-1">
        {todayTasks.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-700/80 bg-slate-950/35 px-4 py-10 text-center">
            <ClipboardList className="h-8 w-8 text-slate-600" />
            <p className="mt-2 text-sm font-medium text-slate-400">
              Your quest log is empty
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Add 3+ tasks to unlock up to 5★ today and link them to your
              Pomodoro timer.
            </p>
          </div>
        ) : (
          todayTasks.map((task) => {
            const est = task.estimatedSessions ?? 1;
            const done = task.completedSessions ?? 0;
            const isOvertime = done > est;
            const isLinked = activeTaskId === task.id && !task.completed;
            const badge = getStatusBadge(task.completionStatus);

            return (
              <div
                key={task.id}
                className={`group flex items-start gap-3 rounded-xl border px-3 py-2.5 transition ${
                  task.completed
                    ? "border-emerald-500/30 bg-emerald-950/15"
                    : isLinked
                    ? "border-sky-400/60 bg-sky-500/10 shadow-[0_0_16px_-6px_rgba(56,189,248,0.45)]"
                    : "border-slate-700/70 bg-slate-900/60 hover:border-slate-600"
                }`}
              >
                <button
                  type="button"
                  onClick={() => toggleTask(task.id)}
                  aria-label={
                    task.completed
                      ? `Mark "${task.title}" incomplete`
                      : `Complete "${task.title}"`
                  }
                  className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition ${
                    task.completed
                      ? "border-emerald-400 bg-emerald-500 text-slate-950"
                      : "border-slate-500 bg-slate-950/60 text-transparent hover:border-sky-400"
                  }`}
                >
                  <Check className="h-3.5 w-3.5 stroke-[3]" />
                </button>

                <div className="min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => toggleTask(task.id)}
                    className={`w-full text-left text-sm font-medium transition ${
                      task.completed
                        ? "text-slate-400 line-through"
                        : "text-slate-100"
                    }`}
                  >
                    {task.title}
                  </button>

                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    {task.completed ? (
                      <>
                        <span
                          className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold ${badge.cls}`}
                        >
                          {badge.label}
                        </span>
                        <span className="font-mono text-[10px] text-slate-400">
                          Done in {done}/{est}{" "}
                          {est === 1 ? "session" : "sessions"}
                        </span>
                      </>
                    ) : (
                      <span
                        className={`rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                          isOvertime
                            ? "border-amber-400/50 bg-amber-500/15 text-amber-200"
                            : "border-slate-700/80 bg-slate-950/70 text-slate-400"
                        }`}
                      >
                        {done}/{est} {est === 1 ? "session" : "sessions"}
                        {isOvertime ? " • Overtime" : ""}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  {!task.completed && (
                    <button
                      type="button"
                      onClick={() =>
                        setActiveTaskId(isLinked ? null : task.id)
                      }
                      title={
                        isLinked
                          ? "Currently linked to Pomodoro"
                          : "Link this task to Pomodoro"
                      }
                      className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-bold transition ${
                        isLinked
                          ? "border-sky-400/70 bg-sky-400 text-slate-950"
                          : "border-slate-700 bg-slate-950/70 text-sky-300 hover:border-sky-400/60 hover:bg-sky-500/15"
                      }`}
                    >
                      <Play className="h-2.5 w-2.5 fill-current" />
                      {isLinked ? "Active" : "Focus"}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => deleteTask(task.id)}
                    aria-label={`Delete "${task.title}"`}
                    className="rounded-lg p-1.5 text-slate-600 transition hover:bg-rose-500/15 hover:text-rose-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
