"use client";

import { useState, type FormEvent } from "react";
import {
  Check,
  CheckCircle2,
  ClipboardList,
  Plus,
  Trash2,
} from "lucide-react";
import { useGameStore } from "@/store/useGameStore";

export function DailyTasks() {
  const { todayTasks, todayLog, addTask, toggleTask, deleteTask } =
    useGameStore();
  const [input, setInput] = useState("");

  const completedCount = todayTasks.filter((t) => t.completed).length;
  const totalCount = todayTasks.length;
  const progressPct =
    totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;
    addTask(input);
    setInput("");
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
              Daily Quests
            </h2>
            <p className="text-xs text-slate-400">
              Complete all tasks (≥1) for +10 Streak EXP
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
              Add at least 1 quest to begin today&apos;s streak
            </span>
          ) : (
            <span className="text-slate-400">
              {totalCount - completedCount} remaining to lock in +10 Gen EXP
            </span>
          )}
          <span className="font-mono text-slate-500">{progressPct}%</span>
        </div>
      </div>

      {/* Add Task Form */}
      <form onSubmit={handleSubmit} className="mt-4 flex gap-2">
        <input
          type="text"
          value={input}
          maxLength={120}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Add a daily quest..."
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
              Add today&apos;s priorities and check them all off to claim +10
              General EXP (+20 Season EXP).
            </p>
          </div>
        ) : (
          todayTasks.map((task) => (
            <div
              key={task.id}
              className={`group flex items-center gap-3 rounded-xl border px-3 py-2.5 transition ${
                task.completed
                  ? "border-emerald-500/30 bg-emerald-950/15"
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
                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition ${
                  task.completed
                    ? "border-emerald-400 bg-emerald-500 text-slate-950"
                    : "border-slate-500 bg-slate-950/60 text-transparent hover:border-sky-400"
                }`}
              >
                <Check className="h-3.5 w-3.5 stroke-[3]" />
              </button>

              <button
                type="button"
                onClick={() => toggleTask(task.id)}
                className={`min-w-0 flex-1 text-left text-sm transition ${
                  task.completed
                    ? "text-slate-500 line-through"
                    : "text-slate-100"
                }`}
              >
                {task.title}
              </button>

              <button
                type="button"
                onClick={() => deleteTask(task.id)}
                aria-label={`Delete "${task.title}"`}
                className="rounded-lg p-1.5 text-slate-600 transition hover:bg-rose-500/15 hover:text-rose-300"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))
        )}
      </div>
    </section>
  );
}
