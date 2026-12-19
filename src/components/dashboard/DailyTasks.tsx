"use client";

import { useState, type FormEvent } from "react";
import {
  Check,
  CheckCircle2,
  ClipboardList,
  LayoutGrid,
  List,
  Minus,
  Play,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  calculateDailyTasksRawStars,
  getTaskPriority,
  NEXT_TASK_PRIORITY,
} from "@/lib/rpg-engine";
import { useGameStore } from "@/store/useGameStore";
import type {
  DailyTask,
  TaskCompletionStatus,
  TaskPriority,
} from "@/types/game";

export type TodoViewMode = "list" | "matrix";

interface PriorityMeta {
  key: TaskPriority;
  quadrant: string;
  label: string;
  subtitle: string;
  hashtag: string;
  pillIdle: string;
  pillActive: string;
  badge: string;
  cardBorder: string;
  cardBg: string;
  headerAccent: string;
  dot: string;
  countBadge: string;
  quickAddBtn: string;
}

const PRIORITY_ORDER: TaskPriority[] = [
  "do",
  "schedule",
  "delegate",
  "eliminate",
];

const PRIORITY_CONFIG: Record<TaskPriority, PriorityMeta> = {
  do: {
    key: "do",
    quadrant: "Q1",
    label: "Do Now",
    subtitle: "Urgent & Important",
    hashtag: "#DoNow",
    pillIdle:
      "border-rose-500/30 bg-rose-500/5 text-rose-300/80 hover:border-rose-400/60 hover:bg-rose-500/15",
    pillActive:
      "border-rose-400/80 bg-rose-500/20 text-rose-200 ring-1 ring-rose-400/40",
    badge:
      "border-rose-500/40 bg-rose-500/15 text-rose-200 hover:border-rose-400/80 hover:bg-rose-500/25",
    cardBorder: "border-rose-500/35",
    cardBg: "bg-rose-950/15",
    headerAccent: "text-rose-300",
    dot: "bg-rose-400",
    countBadge: "border-rose-500/35 bg-rose-500/15 text-rose-200",
    quickAddBtn:
      "border-rose-500/35 bg-rose-500/10 text-rose-200 hover:border-rose-400/70 hover:bg-rose-500/20",
  },
  schedule: {
    key: "schedule",
    quadrant: "Q2",
    label: "Do Next",
    subtitle: "Important, Not Urgent",
    hashtag: "#DoNext",
    pillIdle:
      "border-cyan-500/30 bg-cyan-500/5 text-cyan-300/80 hover:border-cyan-400/60 hover:bg-cyan-500/15",
    pillActive:
      "border-cyan-400/80 bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-400/40",
    badge:
      "border-cyan-500/40 bg-cyan-500/15 text-cyan-200 hover:border-cyan-400/80 hover:bg-cyan-500/25",
    cardBorder: "border-cyan-500/35",
    cardBg: "bg-cyan-950/15",
    headerAccent: "text-cyan-300",
    dot: "bg-cyan-400",
    countBadge: "border-cyan-500/35 bg-cyan-500/15 text-cyan-200",
    quickAddBtn:
      "border-cyan-500/35 bg-cyan-500/10 text-cyan-200 hover:border-cyan-400/70 hover:bg-cyan-500/20",
  },
  delegate: {
    key: "delegate",
    quadrant: "Q3",
    label: "Quick",
    subtitle: "Urgent, Less Important",
    hashtag: "#Quick",
    pillIdle:
      "border-amber-500/30 bg-amber-500/5 text-amber-300/80 hover:border-amber-400/60 hover:bg-amber-500/15",
    pillActive:
      "border-amber-400/80 bg-amber-500/20 text-amber-200 ring-1 ring-amber-400/40",
    badge:
      "border-amber-500/40 bg-amber-500/15 text-amber-200 hover:border-amber-400/80 hover:bg-amber-500/25",
    cardBorder: "border-amber-500/35",
    cardBg: "bg-amber-950/15",
    headerAccent: "text-amber-300",
    dot: "bg-amber-400",
    countBadge: "border-amber-500/35 bg-amber-500/15 text-amber-200",
    quickAddBtn:
      "border-amber-500/35 bg-amber-500/10 text-amber-200 hover:border-amber-400/70 hover:bg-amber-500/20",
  },
  eliminate: {
    key: "eliminate",
    quadrant: "Q4",
    label: "If Free",
    subtitle: "Optional / Low Priority",
    hashtag: "#IfFree",
    pillIdle:
      "border-slate-600/40 bg-slate-800/40 text-slate-300/80 hover:border-slate-400/60 hover:bg-slate-700/50",
    pillActive:
      "border-slate-400/80 bg-slate-700/60 text-slate-100 ring-1 ring-slate-400/40",
    badge:
      "border-slate-600/60 bg-slate-800/70 text-slate-300 hover:border-slate-400/80 hover:bg-slate-700/70",
    cardBorder: "border-slate-700/70",
    cardBg: "bg-slate-900/40",
    headerAccent: "text-slate-300",
    dot: "bg-slate-400",
    countBadge: "border-slate-700 bg-slate-800/80 text-slate-300",
    quickAddBtn:
      "border-slate-700 bg-slate-800/60 text-slate-300 hover:border-slate-500 hover:bg-slate-800",
  },
};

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

interface TaskItemRowProps {
  task: DailyTask;
  isLinked: boolean;
  onToggle: () => void;
  onLinkToggle: () => void;
  onCyclePriority: () => void;
  onDelete: () => void;
  compact?: boolean;
}

function TaskItemRow({
  task,
  isLinked,
  onToggle,
  onLinkToggle,
  onCyclePriority,
  onDelete,
  compact = false,
}: TaskItemRowProps) {
  const est = task.estimatedSessions ?? 1;
  const done = task.completedSessions ?? 0;
  const isOvertime = done > est;
  const badge = getStatusBadge(task.completionStatus);
  const priority = getTaskPriority(task);
  const meta = PRIORITY_CONFIG[priority];
  const nextMeta = PRIORITY_CONFIG[NEXT_TASK_PRIORITY[priority]];

  return (
    <div
      className={`group flex items-start gap-2.5 rounded-xl border transition ${
        compact ? "px-2.5 py-2" : "px-3 py-2.5"
      } ${
        task.completed
          ? "border-emerald-500/30 bg-emerald-950/15"
          : isLinked
          ? "border-sky-400/60 bg-sky-500/10 shadow-[0_0_16px_-6px_rgba(56,189,248,0.45)]"
          : "border-slate-700/70 bg-slate-900/60 hover:border-slate-600"
      }`}
    >
      <button
        type="button"
        onClick={onToggle}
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
          onClick={onToggle}
          className={`w-full break-words text-left text-sm font-medium transition ${
            task.completed ? "text-slate-400 line-through" : "text-slate-100"
          }`}
        >
          {task.title}
        </button>

        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onCyclePriority}
            title={
              priority === "eliminate"
                ? `No ★ with core tasks · Max 1★ alone — Click to switch to ${nextMeta.label} (${nextMeta.hashtag})`
                : `Switch priority to ${nextMeta.label} (${nextMeta.hashtag})`
            }
            aria-label={`Priority ${meta.label}. Click to switch to ${nextMeta.label}.`}
            className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold transition ${meta.badge}`}
          >
            {meta.hashtag}
          </button>

          {task.completed ? (
            <>
              <span
                className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold ${badge.cls}`}
              >
                {badge.label}
              </span>
              <span className="font-mono text-[10px] text-slate-400">
                Done in {done}/{est} {est === 1 ? "session" : "sessions"}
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
            onClick={onLinkToggle}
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
          onClick={onDelete}
          aria-label={`Delete "${task.title}"`}
          className="rounded-lg p-1.5 text-slate-600 transition hover:bg-rose-500/15 hover:text-rose-300"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}

interface DailyTasksProps {
  todoView?: TodoViewMode;
  onTodoViewChange?: (view: TodoViewMode) => void;
}

export function DailyTasks({
  todoView: controlledView,
  onTodoViewChange,
}: DailyTasksProps = {}) {
  const {
    todayTasks,
    todayLog,
    activeTaskId,
    setActiveTaskId,
    addTask,
    updateTaskPriority,
    toggleTask,
    deleteTask,
  } = useGameStore();
  const [internalView, setInternalView] = useState<TodoViewMode>("list");
  const [input, setInput] = useState("");
  const [estimatedSessions, setEstimatedSessions] = useState(1);
  const [selectedPriority, setSelectedPriority] = useState<TaskPriority>("do");
  const [quickAddQuadrant, setQuickAddQuadrant] = useState<TaskPriority | null>(
    null
  );
  const [quickAddInput, setQuickAddInput] = useState("");
  const [quickAddSessions, setQuickAddSessions] = useState(1);

  const todoView = controlledView ?? internalView;
  const setTodoView = (next: TodoViewMode) => {
    if (onTodoViewChange) {
      onTodoViewChange(next);
    } else {
      setInternalView(next);
    }
  };

  const completedCount = todayTasks.filter((t) => t.completed).length;
  const totalCount = todayTasks.length;
  const progressPct =
    totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;
  const { maxPossibleStars, coreCount, isIfFreeOnlyDay } =
    calculateDailyTasksRawStars(todayTasks);

  const tasksByPriority: Record<TaskPriority, DailyTask[]> = {
    do: [],
    schedule: [],
    delegate: [],
    eliminate: [],
  };
  for (const task of todayTasks) {
    tasksByPriority[getTaskPriority(task)].push(task);
  }

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;
    addTask(input, estimatedSessions, selectedPriority);
    setInput("");
    setEstimatedSessions(1);
  };

  const handleQuickAddSubmit = (e: FormEvent, priority: TaskPriority) => {
    e.preventDefault();
    if (!quickAddInput.trim()) return;
    addTask(quickAddInput, quickAddSessions, priority);
    setQuickAddInput("");
    setQuickAddSessions(1);
    setQuickAddQuadrant(null);
  };

  const openQuickAdd = (priority: TaskPriority) => {
    if (quickAddQuadrant === priority) {
      setQuickAddQuadrant(null);
      setQuickAddInput("");
      setQuickAddSessions(1);
      return;
    }
    setQuickAddQuadrant(priority);
    setQuickAddInput("");
    setQuickAddSessions(1);
  };

  return (
    <section className="rpg-panel flex h-full flex-col rounded-2xl p-5 sm:p-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${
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

        <div className="flex items-center gap-2">
          {/* View Switcher */}
          <div
            role="group"
            aria-label="To-Do view mode"
            className="inline-flex items-center rounded-xl border border-slate-700/80 bg-slate-950/70 p-0.5"
          >
            <button
              type="button"
              onClick={() => setTodoView("list")}
              aria-pressed={todoView === "list"}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                todoView === "list"
                  ? "bg-sky-500/20 text-sky-200 ring-1 ring-sky-400/50"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <List className="h-3.5 w-3.5" />
              List
            </button>
            <button
              type="button"
              onClick={() => setTodoView("matrix")}
              aria-pressed={todoView === "matrix"}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                todoView === "matrix"
                  ? "bg-sky-500/20 text-sky-200 ring-1 ring-sky-400/50"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              Matrix
            </button>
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
              Add 3+ core tasks (#DoNow / #DoNext / #Quick) to unlock up to 5★ today
            </span>
          ) : (
            <span className="text-slate-400">
              {totalCount - completedCount} left for +10 Streak EXP
            </span>
          )}
          <span className="font-mono text-slate-500">{progressPct}%</span>
        </div>

        {isIfFreeOnlyDay ? (
          <div className="mt-2.5 flex items-center gap-1.5 rounded-lg border border-slate-600/45 bg-slate-800/45 px-2.5 py-1.5 text-[11px] text-slate-300">
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            <span>
              If Free-only day · Max <strong className="font-mono">1★</strong>{" "}
              (add #DoNow / #DoNext / #Quick tasks to unlock up to 5★)
            </span>
          </div>
        ) : (
          coreCount > 0 &&
          coreCount < 3 && (
            <div className="mt-2.5 flex items-center gap-1.5 rounded-lg border border-amber-400/35 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-200">
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-amber-300" />
              <span>
                Add 3+ core tasks (#DoNow / #DoNext / #Quick) to unlock up to
                5★ today (current max:{" "}
                <strong className="font-mono">{maxPossibleStars}★</strong>)
              </span>
            </div>
          )
        )}
      </div>

      {/* Add Task Form (Title + Estimated Sessions + Eisenhower Priority) */}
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

        {/* Quadrant Selector Pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          {PRIORITY_ORDER.map((key) => {
            const meta = PRIORITY_CONFIG[key];
            const active = selectedPriority === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setSelectedPriority(key)}
                aria-pressed={active}
                title={
                  key === "eliminate"
                    ? `${meta.quadrant}: ${meta.subtitle} — No ★ with core tasks · Max 1★ alone`
                    : `${meta.quadrant}: ${meta.subtitle}`
                }
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10px] font-bold transition ${
                  active ? meta.pillActive : meta.pillIdle
                }`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
                {meta.hashtag}
              </button>
            );
          })}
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

      {/* Content Area: List View or Eisenhower Matrix View */}
      {todoView === "list" ? (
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
              const isLinked = activeTaskId === task.id && !task.completed;
              const currentPriority = getTaskPriority(task);
              return (
                <TaskItemRow
                  key={task.id}
                  task={task}
                  isLinked={isLinked}
                  onToggle={() => toggleTask(task.id)}
                  onLinkToggle={() => setActiveTaskId(isLinked ? null : task.id)}
                  onCyclePriority={() =>
                    updateTaskPriority(
                      task.id,
                      NEXT_TASK_PRIORITY[currentPriority]
                    )
                  }
                  onDelete={() => deleteTask(task.id)}
                />
              );
            })
          )}
        </div>
      ) : (
        <div className="mt-4 grid flex-1 grid-cols-1 gap-3.5 md:grid-cols-2">
          {PRIORITY_ORDER.map((key) => {
            const meta = PRIORITY_CONFIG[key];
            const quadrantTasks = tasksByPriority[key];
            const isAddingHere = quickAddQuadrant === key;

            return (
              <div
                key={key}
                className={`flex min-h-[180px] flex-col rounded-2xl border p-3.5 ${meta.cardBorder} ${meta.cardBg}`}
              >
                {/* Quadrant Header */}
                <div className="flex items-start justify-between gap-2 border-b border-slate-800/70 pb-2.5">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${meta.dot}`}
                      />
                      <h3
                        className={`text-sm font-bold tracking-tight ${meta.headerAccent}`}
                      >
                        {meta.quadrant} — {meta.label}
                      </h3>
                      <span
                        className={`rounded-full border px-1.5 py-0.5 font-mono text-[9px] font-bold ${meta.countBadge}`}
                      >
                        {meta.hashtag}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      {meta.subtitle}
                    </p>
                    {key === "eliminate" && (
                      <p className="mt-0.5 text-[10px] font-medium text-slate-500">
                        No ★ with core tasks · Max 1★ alone
                      </p>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <span
                      className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold ${meta.countBadge}`}
                    >
                      {quadrantTasks.length}
                    </span>
                    <button
                      type="button"
                      onClick={() => openQuickAdd(key)}
                      title={`Add task to ${meta.quadrant} — ${meta.label}`}
                      aria-label={`Add task to ${meta.label}`}
                      className={`flex h-7 w-7 items-center justify-center rounded-lg border transition ${meta.quickAddBtn}`}
                    >
                      <Plus
                        className={`h-3.5 w-3.5 transition-transform ${
                          isAddingHere ? "rotate-45" : ""
                        }`}
                      />
                    </button>
                  </div>
                </div>

                {/* Inline Quick-Add Form */}
                {isAddingHere && (
                  <form
                    onSubmit={(e) => handleQuickAddSubmit(e, key)}
                    className="mt-2.5 space-y-1.5 rounded-xl border border-slate-700/80 bg-slate-950/75 p-2"
                  >
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        autoFocus
                        value={quickAddInput}
                        maxLength={120}
                        onChange={(e) => setQuickAddInput(e.target.value)}
                        placeholder={`Add to ${meta.label}...`}
                        className="min-w-0 flex-1 rounded-lg border border-slate-700/80 bg-slate-900/90 px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 outline-none focus:border-sky-400/70"
                      />
                      <button
                        type="submit"
                        disabled={!quickAddInput.trim()}
                        className="shrink-0 rounded-lg bg-sky-500/20 px-2.5 py-1.5 text-xs font-semibold text-sky-200 ring-1 ring-sky-400/40 transition hover:bg-sky-500/30 disabled:opacity-40"
                      >
                        Add
                      </button>
                    </div>
                    <div className="flex items-center justify-between text-[10px] text-slate-400">
                      <span>Sessions (25m)</span>
                      <div className="inline-flex items-center rounded-md border border-slate-700/80 bg-slate-900 p-0.5">
                        <button
                          type="button"
                          disabled={quickAddSessions <= 1}
                          onClick={() =>
                            setQuickAddSessions((n) => Math.max(1, n - 1))
                          }
                          aria-label="Decrease quick-add sessions"
                          className="rounded p-0.5 text-slate-300 hover:bg-slate-800 disabled:opacity-35"
                        >
                          <Minus className="h-2.5 w-2.5" />
                        </button>
                        <span className="min-w-5 text-center font-mono text-[10px] font-bold text-slate-100">
                          {quickAddSessions}
                        </span>
                        <button
                          type="button"
                          disabled={quickAddSessions >= 20}
                          onClick={() =>
                            setQuickAddSessions((n) => Math.min(20, n + 1))
                          }
                          aria-label="Increase quick-add sessions"
                          className="rounded p-0.5 text-slate-300 hover:bg-slate-800 disabled:opacity-35"
                        >
                          <Plus className="h-2.5 w-2.5" />
                        </button>
                      </div>
                    </div>
                  </form>
                )}

                {/* Quadrant Tasks */}
                <div className="mt-2.5 flex-1 space-y-2">
                  {quadrantTasks.length === 0 ? (
                    <div className="flex h-full min-h-[76px] items-center justify-center rounded-xl border border-dashed border-slate-800/80 bg-slate-950/25 px-3 py-4 text-center text-[11px] text-slate-500">
                      No tasks in {meta.quadrant} yet — tap + to add one.
                    </div>
                  ) : (
                    quadrantTasks.map((task) => {
                      const isLinked =
                        activeTaskId === task.id && !task.completed;
                      const currentPriority = getTaskPriority(task);
                      return (
                        <TaskItemRow
                          key={task.id}
                          task={task}
                          isLinked={isLinked}
                          compact
                          onToggle={() => toggleTask(task.id)}
                          onLinkToggle={() =>
                            setActiveTaskId(isLinked ? null : task.id)
                          }
                          onCyclePriority={() =>
                            updateTaskPriority(
                              task.id,
                              NEXT_TASK_PRIORITY[currentPriority]
                            )
                          }
                          onDelete={() => deleteTask(task.id)}
                        />
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
