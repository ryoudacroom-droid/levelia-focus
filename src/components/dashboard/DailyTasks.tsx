"use client";

import { memo, useMemo, useState, type FormEvent } from "react";
import {
  Archive,
  Check,
  CheckCircle2,
  ClipboardList,
  History,
  LayoutGrid,
  List,
  Lock,
  Minus,
  Play,
  Plus,
  Sparkles,
  Star,
  Trash2,
  X,
} from "lucide-react";
import {
  PRIORITY_HASHTAG_REGEX,
  PRIORITY_HASHTAG_SPLIT_REGEX,
} from "@/lib/i18n";
import {
  calculateDailyTasksRawStars,
  DAY_MS,
  getEligibleCarryOverTasks,
  getTaskPriority,
  NEXT_TASK_PRIORITY,
} from "@/lib/rpg-engine";
import { useGameStore } from "@/store/useGameStore";
import { useLanguage } from "@/store/useLanguageStore";
import type {
  DailyTask,
  TaskCompletionStatus,
  TaskPriority,
} from "@/types/game";

export type TodoViewMode = "list" | "matrix";

interface PriorityStyle {
  key: TaskPriority;
  quadrant: string;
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

const PRIORITY_STYLES: Record<TaskPriority, PriorityStyle> = {
  do: {
    key: "do",
    quadrant: "Q1",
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

function renderTextWithLtrHashtags(text: string) {
  const parts = text.split(PRIORITY_HASHTAG_SPLIT_REGEX);
  return parts.map((part, idx) =>
    PRIORITY_HASHTAG_REGEX.test(part) ? (
      <span key={idx} dir="ltr" className="inline-block font-mono">
        {part}
      </span>
    ) : (
      part
    )
  );
}

function getStatusBadge(
  status: TaskCompletionStatus | undefined,
  labels: { early: string; overtime: string; onTarget: string }
) {
  if (status === "early") {
    return {
      label: labels.early,
      cls: "border-sky-400/50 bg-sky-500/15 text-sky-200",
    };
  }
  if (status === "overtime") {
    return {
      label: labels.overtime,
      cls: "border-amber-400/50 bg-amber-500/15 text-amber-200",
    };
  }
  return {
    label: labels.onTarget,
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
  const { t } = useLanguage();
  const est = task.estimatedSessions ?? 1;
  const done = task.completedSessions ?? 0;
  const isOvertime = done > est;
  const badge = getStatusBadge(task.completionStatus, t.tasks);
  const priority = getTaskPriority(task);
  const style = PRIORITY_STYLES[priority];
  const copy = t.tasks.quadrants[priority];
  const nextCopy = t.tasks.quadrants[NEXT_TASK_PRIORITY[priority]];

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
        aria-label={task.title}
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
          className={`w-full break-words text-start text-sm font-medium transition ${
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
                ? `${t.tasks.ifFreeRuleShort} — ${t.tasks.switchPriorityTitle(
                    nextCopy.label,
                    nextCopy.hashtag
                  )}`
                : t.tasks.switchPriorityTitle(nextCopy.label, nextCopy.hashtag)
            }
            aria-label={`${copy.label} — ${t.tasks.switchPriorityTitle(
              nextCopy.label,
              nextCopy.hashtag
            )}`}
            className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold transition ${style.badge}`}
          >
            <span dir="ltr" className="inline-block">
              {copy.hashtag}
            </span>
          </button>

          {task.completed ? (
            <>
              <span
                className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold ${badge.cls}`}
              >
                {badge.label}
              </span>
              <span className="font-mono text-[10px] text-slate-400">
                {t.tasks.doneIn(done, est)}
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
              {t.tasks.sessionCount(done, est, isOvertime)}
            </span>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1">
        {!task.completed && (
          <button
            type="button"
            onClick={onLinkToggle}
            title={isLinked ? t.tasks.linkedTitle : t.tasks.linkTitle}
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-bold transition ${
              isLinked
                ? "border-sky-400/70 bg-sky-400 text-slate-950"
                : "border-slate-700 bg-slate-950/70 text-sky-300 hover:border-sky-400/60 hover:bg-sky-500/15"
            }`}
          >
            <Play className="h-2.5 w-2.5 fill-current" />
            {isLinked ? t.tasks.activeBtn : t.tasks.focusBtn}
          </button>
        )}

        <button
          type="button"
          onClick={onDelete}
          aria-label={t.common.delete}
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

export const DailyTasks = memo(function DailyTasks({
  todoView: controlledView,
  onTodoViewChange,
}: DailyTasksProps = {}) {
  const {
    state,
    effectiveNow,
    todayKey,
    todayTasks,
    todayLog,
    activeTaskId,
    setActiveTaskId,
    addTask,
    updateTaskPriority,
    toggleTask,
    deleteTask,
    carryOverYesterdayTasks,
  } = useGameStore();
  const { isAr, t } = useLanguage();
  const [internalView, setInternalView] = useState<TodoViewMode>("list");
  const [showArchive, setShowArchive] = useState(false);
  const [dismissedCarryOverDate, setDismissedCarryOverDate] = useState<
    string | null
  >(null);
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
    setShowArchive(false);
    if (onTodoViewChange) {
      onTodoViewChange(next);
    } else {
      setInternalView(next);
    }
  };

  const archivedDays = useMemo(() => {
    if (!todayKey) return [];
    return Object.entries(state.tasksByDate)
      .filter(([dateKey, list]) => dateKey < todayKey && list.length > 0)
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([dateKey, list]) => {
        const log = state.dailyHistory[dateKey];
        const done = list.filter((item) => item.completed).length;
        return {
          dateKey,
          tasks: list,
          done,
          total: list.length,
          stars: log?.studyStars ?? 0,
        };
      });
  }, [state.tasksByDate, state.dailyHistory, todayKey]);

  const eligibleCarryOver = useMemo(() => {
    if (!todayKey || !effectiveNow) return [];
    const baseNow = effectiveNow - state.dev.simulatedDayOffset * DAY_MS;
    return getEligibleCarryOverTasks(state, baseNow).tasks;
  }, [state, todayKey, effectiveNow]);

  const formatArchiveDate = (dateKey: string) => {
    try {
      return new Intl.DateTimeFormat(isAr ? "ar-EG" : "en-US", {
        weekday: "short",
        month: "short",
        day: "numeric",
        year: "numeric",
      }).format(new Date(`${dateKey}T12:00:00`));
    } catch {
      return dateKey;
    }
  };

  const completedCount = todayTasks.filter((task) => task.completed).length;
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
              {t.tasks.title}
            </h2>
            <p className="text-xs text-slate-400">{t.tasks.subtitle}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* View Switcher */}
          <div
            role="group"
            aria-label={t.tasks.title}
            className="inline-flex items-center rounded-xl border border-slate-700/80 bg-slate-950/70 p-0.5"
          >
            <button
              type="button"
              onClick={() => setTodoView("list")}
              aria-pressed={!showArchive && todoView === "list"}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                !showArchive && todoView === "list"
                  ? "bg-sky-500/20 text-sky-200 ring-1 ring-sky-400/50"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <List className="h-3.5 w-3.5" />
              {t.tasks.listView}
            </button>
            <button
              type="button"
              onClick={() => setTodoView("matrix")}
              aria-pressed={!showArchive && todoView === "matrix"}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                !showArchive && todoView === "matrix"
                  ? "bg-sky-500/20 text-sky-200 ring-1 ring-sky-400/50"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              {t.tasks.matrixView}
            </button>
            <button
              type="button"
              onClick={() => setShowArchive(true)}
              aria-pressed={showArchive}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                showArchive
                  ? "bg-amber-500/20 text-amber-200 ring-1 ring-amber-400/50"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <Archive className="h-3.5 w-3.5" />
              {t.tasks.archiveView}
            </button>
          </div>

          <span
            dir="ltr"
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
              {t.tasks.streakLocked}
            </span>
          ) : totalCount === 0 ? (
            <span className="text-slate-500">
              {renderTextWithLtrHashtags(t.tasks.emptyHint)}
            </span>
          ) : (
            <span className="text-slate-400">
              {t.tasks.leftForStreak(totalCount - completedCount)}
            </span>
          )}
          <span dir="ltr" className="font-mono text-slate-500">
            {progressPct}%
          </span>
        </div>

        {isIfFreeOnlyDay ? (
          <div className="mt-2.5 flex items-center gap-1.5 rounded-lg border border-slate-600/45 bg-slate-800/45 px-2.5 py-1.5 text-[11px] text-slate-300">
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            <span>{renderTextWithLtrHashtags(t.tasks.ifFreeOnlyHint)}</span>
          </div>
        ) : (
          coreCount > 0 &&
          coreCount < 3 && (
            <div className="mt-2.5 flex items-center gap-1.5 rounded-lg border border-amber-400/35 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-200">
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-amber-300" />
              <span>
                {renderTextWithLtrHashtags(
                  t.tasks.addMoreCoreHint(maxPossibleStars)
                )}
              </span>
            </div>
          )
        )}
      </div>

      {/* Read-Only Archive View OR Today's Tasks */}
      {showArchive ? (
        <div className="mt-4 flex-1 space-y-3 overflow-y-auto pe-1">
          {archivedDays.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-700/80 bg-slate-950/35 px-4 py-10 text-center">
              <Archive className="h-8 w-8 text-slate-600" />
              <p className="mt-2 text-sm font-medium text-slate-400">
                {t.tasks.archiveEmptyTitle}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {t.tasks.archiveEmptyBody}
              </p>
            </div>
          ) : (
            archivedDays.map((day) => (
              <div
                key={day.dateKey}
                className="rounded-xl border border-slate-800/90 bg-slate-950/45 p-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-2.5">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-200">
                      {formatArchiveDate(day.dateKey)}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full border border-slate-700/80 bg-slate-900/90 px-2 py-0.5 text-[10px] font-medium text-slate-400">
                      <Lock className="h-2.5 w-2.5" />
                      {t.tasks.archiveReadOnly}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 font-mono text-[10px]">
                    <span className="rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 font-semibold text-emerald-300">
                      {t.tasks.archiveCompletedBadge(day.done, day.total)}
                    </span>
                    {day.stars > 0 && (
                      <span
                        dir="ltr"
                        className="inline-flex items-center gap-0.5 rounded-full border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 font-semibold text-amber-200"
                      >
                        <Star className="h-2.5 w-2.5 fill-amber-300 text-amber-300" />
                        {day.stars}★
                      </span>
                    )}
                  </div>
                </div>
                <ul className="mt-2.5 space-y-1.5">
                  {day.tasks.map((task) => {
                    const priority = getTaskPriority(task);
                    const pStyle = PRIORITY_STYLES[priority];
                    const pCopy = t.tasks.quadrants[priority];
                    return (
                      <li
                        key={task.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-800/60 bg-slate-900/50 px-2.5 py-2 text-xs"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          {task.completed ? (
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                          ) : (
                            <span className="h-3.5 w-3.5 shrink-0 rounded-full border border-slate-600" />
                          )}
                          <span
                            className={`truncate ${
                              task.completed
                                ? "text-slate-500 line-through"
                                : "text-slate-200"
                            }`}
                          >
                            {task.title}
                          </span>
                        </div>
                        <span
                          dir="ltr"
                          className={`shrink-0 rounded-full border px-2 py-0.5 font-mono text-[9px] font-bold ${pStyle.badge}`}
                        >
                          {pCopy.hashtag}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))
          )}
        </div>
      ) : (
        <>
          {/* Optional Carry Over Yesterday's Unfinished Tasks Banner */}
          {eligibleCarryOver.length > 0 &&
            dismissedCarryOverDate !== todayKey && (
              <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-sky-400/35 bg-sky-500/10 px-3 py-2 text-xs text-sky-100">
                <button
                  type="button"
                  onClick={() => {
                    carryOverYesterdayTasks();
                  }}
                  className="inline-flex min-w-0 flex-1 items-center gap-2 text-start font-semibold text-sky-200 transition hover:text-white"
                >
                  <History className="h-3.5 w-3.5 shrink-0 text-sky-300" />
                  <span className="truncate">
                    {t.tasks.carryOverBtn(eligibleCarryOver.length)}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setDismissedCarryOverDate(todayKey)}
                  aria-label={t.tasks.dismissCarryOver}
                  title={t.tasks.dismissCarryOver}
                  className="shrink-0 rounded-md p-1 text-sky-300/70 transition hover:bg-sky-500/20 hover:text-sky-100"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

          {/* Add Task Form (Title + Estimated Sessions + Eisenhower Priority) */}
      <form onSubmit={handleSubmit} className="mt-4 space-y-2">
        <div className="flex gap-2">
          <input
            type="text"
            value={input}
            maxLength={120}
            onChange={(e) => setInput(e.target.value)}
            placeholder={t.tasks.addPlaceholder}
            className="min-w-0 flex-1 rounded-xl border border-slate-700/80 bg-slate-950/70 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 outline-none transition focus:border-sky-400/70 focus:ring-2 focus:ring-sky-500/20"
          />
          <button
            type="submit"
            disabled={!input.trim()}
            aria-label={t.tasks.add}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-sky-500/20 px-3.5 py-2.5 text-sm font-semibold text-sky-200 ring-1 ring-sky-400/40 transition hover:bg-sky-500/30 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Plus className="h-4 w-4" />
            <span className="hidden sm:inline">{t.tasks.add}</span>
          </button>
        </div>

        {/* Quadrant Selector Pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          {PRIORITY_ORDER.map((key) => {
            const style = PRIORITY_STYLES[key];
            const copy = t.tasks.quadrants[key];
            const active = selectedPriority === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setSelectedPriority(key)}
                aria-pressed={active}
                title={
                  key === "eliminate"
                    ? `${style.quadrant}: ${copy.subtitle} — ${t.tasks.ifFreeRuleShort}`
                    : `${style.quadrant}: ${copy.subtitle}`
                }
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10px] font-bold transition ${
                  active ? style.pillActive : style.pillIdle
                }`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />
                <span dir="ltr" className="inline-block">
                  {copy.hashtag}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800/90 bg-slate-950/50 px-3 py-1.5">
          <span className="text-[11px] font-medium text-slate-400">
            {t.tasks.estimatedLabel}
          </span>
          <div className="flex items-center gap-2">
            <span className="font-mono text-[11px] text-sky-300">
              {t.tasks.sessionsValue(estimatedSessions, estimatedSessions * 25)}
            </span>
            <div className="inline-flex items-center rounded-lg border border-slate-700/80 bg-slate-900 p-0.5">
              <button
                type="button"
                disabled={estimatedSessions <= 1}
                onClick={() =>
                  setEstimatedSessions((n) => Math.max(1, n - 1))
                }
                aria-label="-"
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
                aria-label="+"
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
        <div className="mt-4 flex-1 space-y-2 overflow-y-auto pe-1">
          {todayTasks.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-700/80 bg-slate-950/35 px-4 py-10 text-center">
              <ClipboardList className="h-8 w-8 text-slate-600" />
              <p className="mt-2 text-sm font-medium text-slate-400">
                {t.tasks.emptyTitle}
              </p>
              <p className="mt-1 text-xs text-slate-500">{t.tasks.emptyBody}</p>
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
            const style = PRIORITY_STYLES[key];
            const copy = t.tasks.quadrants[key];
            const quadrantTasks = tasksByPriority[key];
            const isAddingHere = quickAddQuadrant === key;

            return (
              <div
                key={key}
                className={`flex min-h-[180px] flex-col rounded-2xl border p-3.5 ${style.cardBorder} ${style.cardBg}`}
              >
                {/* Quadrant Header */}
                <div className="flex items-start justify-between gap-2 border-b border-slate-800/70 pb-2.5">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${style.dot}`}
                      />
                      <h3
                        className={`text-sm font-bold tracking-tight ${style.headerAccent}`}
                      >
                        {style.quadrant} — {copy.label}
                      </h3>
                      <span
                        dir="ltr"
                        className={`rounded-full border px-1.5 py-0.5 font-mono text-[9px] font-bold ${style.countBadge}`}
                      >
                        {copy.hashtag}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      {copy.subtitle}
                    </p>
                    {key === "eliminate" && (
                      <p className="mt-0.5 text-[10px] font-medium text-slate-500">
                        {t.tasks.ifFreeRuleShort}
                      </p>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <span
                      className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold ${style.countBadge}`}
                    >
                      {quadrantTasks.length}
                    </span>
                    <button
                      type="button"
                      onClick={() => openQuickAdd(key)}
                      title={t.tasks.addToPlaceholder(copy.label)}
                      aria-label={t.tasks.addToPlaceholder(copy.label)}
                      className={`flex h-7 w-7 items-center justify-center rounded-lg border transition ${style.quickAddBtn}`}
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
                        placeholder={t.tasks.addToPlaceholder(copy.label)}
                        className="min-w-0 flex-1 rounded-lg border border-slate-700/80 bg-slate-900/90 px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 outline-none focus:border-sky-400/70"
                      />
                      <button
                        type="submit"
                        disabled={!quickAddInput.trim()}
                        className="shrink-0 rounded-lg bg-sky-500/20 px-2.5 py-1.5 text-xs font-semibold text-sky-200 ring-1 ring-sky-400/40 transition hover:bg-sky-500/30 disabled:opacity-40"
                      >
                        {t.tasks.add}
                      </button>
                    </div>
                    <div className="flex items-center justify-between text-[10px] text-slate-400">
                      <span>{t.tasks.sessionsShort}</span>
                      <div className="inline-flex items-center rounded-md border border-slate-700/80 bg-slate-900 p-0.5">
                        <button
                          type="button"
                          disabled={quickAddSessions <= 1}
                          onClick={() =>
                            setQuickAddSessions((n) => Math.max(1, n - 1))
                          }
                          aria-label="-"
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
                          aria-label="+"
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
                      {t.tasks.emptyQuadrant(style.quadrant)}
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
        </>
      )}
    </section>
  );
});
