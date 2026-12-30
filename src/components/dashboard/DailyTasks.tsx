"use client";
import {useTour} from "../guide/LiveTour";

import { memo, useEffect, useMemo, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import {
  Archive, Clock, Ellipsis, ListChecks,
  Check,
  CheckCircle2,
  History,
  Info,
  LayoutGrid,
  List,
  Lock,
  Minus,
  Play,
  Plus,
  SlidersHorizontal,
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
      "border-border-subtle bg-background text-text-secondary hover:border-rose-400/60 hover:text-rose-300",
    pillActive:
      "border-rose-400/70 bg-rose-500/15 text-rose-300",
    badge:
      "border-rose-500/35 bg-rose-500/10 text-rose-300 hover:border-rose-400/70",
    cardBorder: "border-rose-500/30",
    cardBg: "bg-background",
    headerAccent: "text-rose-300",
    dot: "bg-rose-400",
    countBadge: "border-rose-500/30 bg-rose-500/10 text-rose-300",
    quickAddBtn:
      "border-border-subtle bg-surface text-rose-300 hover:border-rose-400/60",
  },
  schedule: {
    key: "schedule",
    quadrant: "Q2",
    pillIdle:
      "border-border-subtle bg-background text-text-secondary hover:border-accent-primary/60 hover:text-accent-primary",
    pillActive:
      "border-accent-primary/70 bg-accent-primary/15 text-accent-primary",
    badge:
      "border-accent-primary/35 bg-accent-primary/10 text-accent-primary hover:border-accent-primary/70",
    cardBorder: "border-accent-primary/30",
    cardBg: "bg-background",
    headerAccent: "text-accent-primary",
    dot: "bg-accent-primary",
    countBadge: "border-accent-primary/30 bg-accent-primary/10 text-accent-primary",
    quickAddBtn:
      "border-border-subtle bg-surface text-accent-primary hover:border-accent-primary/60",
  },
  delegate: {
    key: "delegate",
    quadrant: "Q3",
    pillIdle:
      "border-border-subtle bg-background text-text-secondary hover:border-accent-positive/60 hover:text-accent-positive",
    pillActive:
      "border-accent-positive/70 bg-accent-positive/15 text-accent-positive",
    badge:
      "border-accent-positive/35 bg-accent-positive/10 text-accent-positive hover:border-accent-positive/70",
    cardBorder: "border-accent-positive/30",
    cardBg: "bg-background",
    headerAccent: "text-accent-positive",
    dot: "bg-accent-positive",
    countBadge: "border-accent-positive/30 bg-accent-positive/10 text-accent-positive",
    quickAddBtn:
      "border-border-subtle bg-surface text-accent-positive hover:border-accent-positive/60",
  },
  eliminate: {
    key: "eliminate",
    quadrant: "Q4",
    pillIdle:
      "border-border-subtle bg-background text-text-muted hover:border-text-muted hover:text-text-secondary",
    pillActive:
      "border-text-muted bg-surface-elevated text-foreground",
    badge:
      "border-border-subtle bg-surface-elevated text-text-secondary hover:border-text-muted",
    cardBorder: "border-border-subtle",
    cardBg: "bg-background",
    headerAccent: "text-text-secondary",
    dot: "bg-text-muted",
    countBadge: "border-border-subtle bg-surface-elevated text-text-secondary",
    quickAddBtn:
      "border-border-subtle bg-surface text-text-secondary hover:border-text-muted",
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
      cls: "border-accent-primary/40 bg-accent-primary/10 text-accent-primary",
    };
  }
  if (status === "overtime") {
    return {
      label: labels.overtime,
      cls: "border-rose-400/40 bg-rose-500/10 text-rose-300",
    };
  }
  return {
    label: labels.onTarget,
    cls: "border-accent-positive/40 bg-accent-positive/10 text-accent-positive",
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
  const { t, isAr } = useLanguage();
  const [expanded, setExpanded] = useState(false);
  const tour=useTour(); const pointed=task.id===tour.j.taskId;
  const est = task.estimatedSessions ?? 1;
  const done = task.completedSessions ?? 0;
  const isOvertime = done > est;
  const badge = getStatusBadge(task.completionStatus, t.tasks);
  const priority = getTaskPriority(task);
  const style = PRIORITY_STYLES[priority];
  const copy = t.tasks.quadrants[priority];
  const nextCopy = t.tasks.quadrants[NEXT_TASK_PRIORITY[priority]];

  if (!compact) return (
    <>
      <div className="row">
        <button className={task.completed ? "check done" : "check"} aria-pressed={task.completed}
          data-tutorial-id={pointed ? "check" : undefined} aria-label={task.title} onClick={onToggle}>
          {task.completed && <Check/>}
        </button>
        <button className="taskname" onClick={onToggle}>{task.title}</button>
        <span className="duration" title={t.tasks.sessionCount(done, est, isOvertime)}><Clock/><bdi dir="ltr">{done} / {est}</bdi></span>
        {!task.completed && <button className="play" aria-pressed={isLinked}
          aria-label={isLinked ? t.tasks.linkedTitle : t.tasks.linkTitle}
          data-tutorial-id={pointed ? "link" : undefined} onClick={onLinkToggle}><Play/></button>}
        <button className="more" aria-label={isAr ? "خيارات المهمة" : "Task options"} aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}><Ellipsis/></button>
      </div>
      {expanded && <div className="task-details">
        <button className="secondary" onClick={onCyclePriority} title={t.tasks.switchPriorityTitle(nextCopy.label,nextCopy.hashtag)}>{copy.label} · {copy.hashtag}</button>
        <span>{task.completed ? badge.label + " · " + t.tasks.doneIn(done,est) : t.tasks.sessionCount(done,est,isOvertime)}</span>
        <button className="danger" onClick={onDelete} aria-label={t.common.delete}><Trash2/></button>
      </div>}
    </>
  );

  return (
    <div
      className={`group flex items-start gap-2.5 rounded-xl border transition-colors ${
        compact ? "px-2.5 py-2" : "px-3 py-2.5"
      } ${
        task.completed
          ? "border-accent-positive/25 bg-accent-positive/5"
          : isLinked
          ? "border-accent-primary bg-surface-elevated"
          : "border-border-subtle bg-background hover:border-text-muted"
      }`}
    >
      <button
        type="button"
        data-tutorial-id={pointed?"check":undefined} onClick={onToggle}
        aria-label={task.title}
        className={`relative mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors after:absolute after:-inset-3 ${
          task.completed
            ? "border-accent-positive bg-accent-positive text-background"
            : "border-text-muted bg-surface text-transparent hover:border-accent-primary"
        }`}
      >
        <Check className="h-3.5 w-3.5 stroke-[3]" />
      </button>

      <div className="min-w-0 flex-1">
        <button
          type="button"
          onClick={onToggle}
          className={`w-full break-words text-start text-sm font-medium transition-colors ${
            task.completed ? "text-text-muted line-through" : "text-foreground"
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
            className={`rounded-full border px-2 py-0.5 font-mono text-xs font-bold transition ${style.badge}`}
          >
            <span dir="ltr" className="inline-block">
              {copy.hashtag}
            </span>
          </button>

          {task.completed ? (
            <>
              <span
                className={`rounded-full border px-2 py-0.5 font-mono text-xs font-bold ${badge.cls}`}
              >
                {badge.label}
              </span>
              <span className="font-mono text-xs text-text-secondary">
                {t.tasks.doneIn(done, est)}
              </span>
            </>
          ) : (
            <span
              className={`rounded-md border px-1.5 py-0.5 font-mono text-xs font-semibold ${
                isOvertime
                  ? "border-accent-primary/40 bg-accent-primary/10 text-accent-primary"
                  : "border-border-subtle bg-surface text-text-secondary"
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
            data-tutorial-id={pointed?"link":undefined} onClick={onLinkToggle}
            title={isLinked ? t.tasks.linkedTitle : t.tasks.linkTitle}
            className={`inline-flex min-h-11 items-center gap-1 rounded-lg border px-2 py-1 text-xs font-bold transition-colors ${
              isLinked
                ? "border-accent-primary bg-accent-primary text-background"
                : "border-border-subtle bg-surface text-accent-primary hover:border-accent-primary/70"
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
          className="grid size-11 place-items-center rounded-lg text-text-muted transition-colors hover:bg-rose-500/15 hover:text-rose-300"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}

interface DailyTasksProps {
  linkTask?:(id:string|null)=>void;
  todoView?: TodoViewMode;
  onTodoViewChange?: (view: TodoViewMode) => void;
}

export const DailyTasks = memo(function DailyTasks({
  linkTask, todoView: controlledView,
  onTodoViewChange,
}: DailyTasksProps = {}) {
  const {
    state,
    effectiveNow,
    todayKey,
    todayTasks:realTasks,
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
  const tour=useTour(), {j}=tour;
  const stored=j.taskId?Object.values(state.tasksByDate).flat().find(t=>t.id===j.taskId):undefined;
  const todayTasks=tour.active&&j.taskId&&!realTasks.some(t=>t.id===j.taskId)?[...realTasks,...(stored?[stored]:tour.replay?[{id:j.taskId,title:j.draft??"",completed:false,createdAt:0,priority:j.priority,estimatedSessions:j.estimate}]:[])]:realTasks;

  const [archive, setShowArchive] = useState(false);
  const [dismissedCarryOverDate, setDismissedCarryOverDate] = useState<
    string | null
  >(null);
  const showArchive=tour.active?tour.step==="archive":archive;
  const [normalInput, setInput] = useState("");
  const [normalEst, setEstimatedSessions] = useState(1);
  const [normalPriority, setSelectedPriority] = useState<TaskPriority>("do");
  const input=tour.taskTab&&!j.taskId?j.draft??"":normalInput;
  const estimatedSessions=tour.taskTab?j.estimate??1:normalEst;
  const selectedPriority=tour.taskTab?j.priority??"do":normalPriority;
  const [quickAddQuadrant, setQuickAddQuadrant] = useState<TaskPriority | null>(
    null
  );
  const [quickAddInput, setQuickAddInput] = useState("");
  const [quickAddSessions, setQuickAddSessions] = useState(1);
  const [adding, setAdding] = useState(false);
  const [showAddOptions, setShowAddOptions] = useState(false);
  const [showInfoModal, setShowInfoModal] = useState(false);

  useEffect(() => {
    if (!showInfoModal) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowInfoModal(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [showInfoModal]);

  const todoView = tour.active?(tour.step==="matrix"?"matrix":"list"):controlledView ?? internalView;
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
    if(tour.active){if(tour.step==="field")tour.next();else tour.create();return}
    addTask(input, estimatedSessions, selectedPriority);
    setAdding(false);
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
    <section className="oasis-tasks">
      <div className="cardhead">
        <h2><button data-tutorial-id="open" onClick={() => {
          if (tour.step === "open") tour.next();
          else document.getElementById("task-views")?.scrollIntoView({block:"center"});
        }}><ListChecks/>{isAr ? "مهام اليوم" : "Today’s tasks"}</button>
        <span className="count">{completedCount} / {totalCount}</span></h2>
        <button className="secondary" onClick={() => {
          setShowArchive(false);
          setAdding(!adding || showArchive);
          if (!adding || showArchive) requestAnimationFrame(() => document.querySelector<HTMLInputElement>('[data-tutorial-id="field"]')?.focus());
        }}>{adding && !showArchive ? <X/> : <Plus/>}{adding && !showArchive ? t.common.close : isAr ? "إضافة مهمة" : "Add task"}</button>
      </div>
      <div data-host="" id="task-views" className="task-views">
        <div>
          <button
            type="button"
            onClick={() => setShowInfoModal(true)}
            title={isAr ? "قواعد المهام والنجوم" : "Task & Star rules"}
            aria-label={isAr ? "معلومات المهام اليومية" : "Daily Tasks info"}
            className="flex h-7 w-7 items-center justify-center rounded-full border border-border-subtle bg-background text-text-secondary transition-colors hover:border-accent-primary hover:text-accent-primary"
          >
            <Info className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* View Switcher: List | Matrix | Archive */}
        <div
          role="group"
          aria-label={t.tasks.title}
          className="inline-flex items-center rounded-xl border border-border-subtle bg-background p-0.5"
        >
          <button
            type="button"
            data-tutorial-id="list" onClick={() => setTodoView("list")}
            aria-pressed={!showArchive && todoView === "list"}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
              !showArchive && todoView === "list"
                ? "bg-accent-primary text-background"
                : "text-text-secondary hover:text-foreground"
            }`}
          >
            <List className="h-3 w-3" />
            <span>{t.tasks.listView}</span>
          </button>
          <button
            type="button"
            data-tutorial-id="matrix" onClick={() => setTodoView("matrix")}
            aria-pressed={!showArchive && todoView === "matrix"}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
              !showArchive && todoView === "matrix"
                ? "bg-accent-primary text-background"
                : "text-text-secondary hover:text-foreground"
            }`}
          >
            <LayoutGrid className="h-3 w-3" />
            <span>{t.tasks.matrixView}</span>
          </button>
          <button
            type="button"
            data-tutorial-id="archive" onClick={() => setShowArchive(true)}
            aria-pressed={showArchive}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
              showArchive
                ? "bg-accent-primary text-background"
                : "text-text-secondary hover:text-foreground"
            }`}
          >
            <Archive className="h-3 w-3" />
            <span>{t.tasks.archiveView}</span>
          </button>
        </div>
      </div>

      {/* Compact Thin Progress Bar */}
      <div data-host="" className="task-progress mt-3 h-1.5 overflow-hidden rounded-full bg-border-subtle">
        <div
          className={`h-full rounded-full transition-all duration-300 ${
            todayLog.tasksStreakDone ? "bg-accent-positive" : "bg-accent-primary"
          }`}
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {/* Read-Only Archive View OR Today's Tasks */}
      {showArchive ? (
        <div data-host="" className="mt-4 flex-1 space-y-3 overflow-y-auto pe-1">
          {archivedDays.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border-subtle bg-background px-4 py-10 text-center">
              <Archive className="h-8 w-8 text-text-muted" />
              <p className="mt-2 text-sm font-medium text-text-secondary">
                {t.tasks.archiveEmptyTitle}
              </p>
              <p className="mt-1 text-xs text-text-muted">
                {t.tasks.archiveEmptyBody}
              </p>
            </div>
          ) : (
            archivedDays.map((day) => (
              <div
                key={day.dateKey}
                className="rounded-xl border border-border-subtle bg-background p-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-2.5">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-foreground">
                      {formatArchiveDate(day.dateKey)}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full border border-border-subtle bg-surface px-2 py-0.5 text-xs font-medium text-text-secondary">
                      <Lock className="h-2.5 w-2.5" />
                      {t.tasks.archiveReadOnly}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 font-mono text-xs">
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
                        className="flex items-center justify-between gap-2 rounded-lg border border-border-subtle bg-surface px-2.5 py-2 text-xs"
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
                                ? "text-text-muted line-through"
                                : "text-foreground"
                            }`}
                          >
                            {task.title}
                          </span>
                        </div>
                        <span
                          dir="ltr"
                          className={`shrink-0 rounded-full border px-2 py-0.5 font-mono text-xs font-bold ${pStyle.badge}`}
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
              <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-accent-primary/35 bg-accent-primary/10 px-3 py-2 text-xs text-accent-primary">
                <button
                  type="button"
                  onClick={() => {
                    carryOverYesterdayTasks();
                  }}
                  className="inline-flex min-w-0 flex-1 items-center gap-2 text-start font-semibold text-accent-primary transition-opacity hover:opacity-85"
                >
                  <History className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">
                    {t.tasks.carryOverBtn(eligibleCarryOver.length)}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setDismissedCarryOverDate(todayKey)}
                  aria-label={t.tasks.dismissCarryOver}
                  title={t.tasks.dismissCarryOver}
                  className="shrink-0 rounded-md p-1 text-accent-primary/80 transition-colors hover:bg-accent-primary/15"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

          {/* Add Task Form (Clean default input + progressive disclosure options) */}
      <form data-host="" hidden={!adding && !tour.taskTab} onSubmit={handleSubmit} className="mt-3.5 space-y-2">
        <div className="flex gap-2">
          <input
            type="text"
            data-tutorial-id="field" value={input}
            maxLength={120}
            onFocus={() => setShowAddOptions(true)}
            onChange={(e)=>tour.taskTab?tour.save({draft:e.target.value}):setInput(e.target.value)}
            placeholder={isAr ? "أضف مهمة يومية..." : "Add a daily task..."}
            className="min-w-0 flex-1 rounded-xl border border-border-subtle bg-background px-3.5 py-2.5 text-sm text-foreground placeholder:text-text-muted outline-none transition-colors focus:border-accent-primary"
          />
          <button
            type="button"
            onClick={() => setShowAddOptions((v) => !v)}
            aria-expanded={showAddOptions}
            aria-label={isAr ? "خيارات المهمة" : "Task options"}
            title={isAr ? "الأولوية والجلسات" : "Priority & sessions"}
            className={`flex size-11 shrink-0 items-center justify-center rounded-xl border transition-colors ${
              showAddOptions
                ? "border-accent-primary bg-surface-elevated text-accent-primary"
                : "border-border-subtle bg-background text-text-secondary hover:text-foreground"
            }`}
          >
            <SlidersHorizontal className="h-4 w-4" />
          </button>
          <button
            type="submit"
            disabled={!input.trim()}
            data-tutorial-id="add" aria-label={t.tasks.add}
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl bg-accent-primary text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Plus className="h-4 w-4 stroke-[2.5]" />
          </button>
        </div>

        {(showAddOptions || input.trim().length > 0) && (
          <div className="space-y-2 rounded-xl border border-border-subtle bg-background p-2.5">
            {/* Quadrant Selector Pills */}
            <div data-tutorial-id="priority" className="flex w-fit flex-wrap items-center gap-1.5">
              {PRIORITY_ORDER.map((key) => {
                const style = PRIORITY_STYLES[key];
                const copy = t.tasks.quadrants[key];
                const active = selectedPriority === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={()=>tour.taskTab?tour.save({priority:key}):setSelectedPriority(key)}
                    aria-pressed={active}
                    title={
                      key === "eliminate"
                        ? `${style.quadrant}: ${copy.subtitle} — ${t.tasks.ifFreeRuleShort}`
                        : `${style.quadrant}: ${copy.subtitle}`
                    }
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-xs font-bold transition-colors ${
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

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="text-xs font-medium text-text-secondary">
                {t.tasks.estimatedLabel}
              </span>
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs text-accent-primary">
                  {t.tasks.sessionsValue(estimatedSessions, estimatedSessions * 25)}
                </span>
                <div data-tutorial-id="estimate" className="inline-flex items-center rounded-lg border border-border-subtle bg-surface p-0.5">
                  <button
                    type="button"
                    disabled={estimatedSessions <= 1}
                    onClick={() =>
                      tour.taskTab?tour.save({estimate:Math.max(1,estimatedSessions-1)}):setEstimatedSessions((n) => Math.max(1, n - 1))
                    }
                    aria-label="-"
                    className="rounded p-1 text-text-secondary hover:bg-surface-elevated disabled:opacity-35"
                  >
                    <Minus className="h-3 w-3" />
                  </button>
                  <span className="min-w-6 text-center font-mono text-xs font-bold text-foreground">
                    {estimatedSessions}
                  </span>
                  <button
                    type="button"
                    disabled={estimatedSessions >= 20}
                    onClick={() =>
                      tour.taskTab?tour.save({estimate:Math.min(20,estimatedSessions+1)}):setEstimatedSessions((n) => Math.min(20, n + 1))
                    }
                    aria-label="+"
                    className="rounded p-1 text-text-secondary hover:bg-surface-elevated disabled:opacity-35"
                  >
                    <Plus className="h-3 w-3" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </form>

      {/* Content Area: List View or Eisenhower Matrix View */}
      {todoView === "list" ? (
        <div className="oasis-list">
          {todayTasks.length === 0 ? (
            <div data-host="" className="empty-tasks">
              <p className="text-sm font-semibold text-text-secondary">
                {isAr ? "لا توجد مهام مخططة بعد." : "Nothing planned yet."}
              </p>
              <p className="mt-1 text-xs text-text-muted">
                {isAr ? "أضف أول مهمة لك." : "Add your first task."}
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
                  onLinkToggle={() => (linkTask??setActiveTaskId)(isLinked && tour.step!=="link" ? null : task.id)}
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
        <div data-host="" className="mt-4 grid flex-1 grid-cols-1 gap-3.5 md:grid-cols-2">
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
                        className={`rounded-full border px-1.5 py-0.5 font-mono text-xs font-bold ${style.countBadge}`}
                      >
                        {copy.hashtag}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-text-secondary">
                      {copy.subtitle}
                    </p>
                    {key === "eliminate" && (
                      <p className="mt-0.5 text-xs font-medium text-text-muted">
                        {t.tasks.ifFreeRuleShort}
                      </p>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <span
                      className={`rounded-full border px-2 py-0.5 font-mono text-xs font-bold ${style.countBadge}`}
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
                    className="mt-2.5 space-y-1.5 rounded-xl border border-border-subtle bg-background p-2"
                  >
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        autoFocus
                        value={quickAddInput}
                        maxLength={120}
                        onChange={(e) => setQuickAddInput(e.target.value)}
                        placeholder={t.tasks.addToPlaceholder(copy.label)}
                        className="min-w-0 flex-1 rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-xs text-foreground placeholder:text-text-muted outline-none focus:border-accent-primary"
                      />
                      <button
                        type="submit"
                        disabled={!quickAddInput.trim()}
                        className="shrink-0 rounded-lg bg-accent-primary px-2.5 py-1.5 text-xs font-bold text-background transition-opacity hover:opacity-90 disabled:opacity-40"
                      >
                        {t.tasks.add}
                      </button>
                    </div>
                    <div className="flex items-center justify-between text-xs text-text-secondary">
                      <span>{t.tasks.sessionsShort}</span>
                      <div className="inline-flex items-center rounded-md border border-border-subtle bg-surface p-0.5">
                        <button
                          type="button"
                          disabled={quickAddSessions <= 1}
                          onClick={() =>
                            setQuickAddSessions((n) => Math.max(1, n - 1))
                          }
                          aria-label="-"
                          className="rounded p-0.5 text-text-secondary hover:bg-slate-800 disabled:opacity-35"
                        >
                          <Minus className="h-2.5 w-2.5" />
                        </button>
                        <span className="min-w-5 text-center font-mono text-xs font-bold text-foreground">
                          {quickAddSessions}
                        </span>
                        <button
                          type="button"
                          disabled={quickAddSessions >= 20}
                          onClick={() =>
                            setQuickAddSessions((n) => Math.min(20, n + 1))
                          }
                          aria-label="+"
                          className="rounded p-0.5 text-text-secondary hover:bg-slate-800 disabled:opacity-35"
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
                    <div className="flex h-full min-h-[76px] items-center justify-center rounded-xl border border-dashed border-border-subtle bg-background px-3 py-4 text-center text-xs text-text-muted">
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
                            (linkTask??setActiveTaskId)(isLinked && tour.step!=="link" ? null : task.id)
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

      {/* Daily Tasks Rules & Stars Info Modal */}
      {showInfoModal &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="safe-modal-pad fixed inset-0 z-[100] flex items-center justify-center bg-background/90 p-4"
            role="dialog"
            aria-modal="true"
            aria-label={isAr ? "قواعد المهام اليومية" : "Daily Tasks Rules"}
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowInfoModal(false);
            }}
          >
            <div className="w-full max-w-md rounded-2xl border border-border-subtle bg-surface p-5">
              <div className="flex items-center justify-between border-b border-border-subtle pb-3">
                <h3 className="text-sm font-extrabold text-foreground">
                  {t.tasks.title}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowInfoModal(false)}
                  aria-label={t.common.close}
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-border-subtle bg-background text-text-secondary hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="mt-4 space-y-2.5 text-xs leading-relaxed text-text-secondary">
                <div className="rounded-xl border border-border-subtle bg-background p-3">
                  <p className="font-bold text-accent-positive">{t.tasks.subtitle}</p>
                  <p className="mt-1">
                    {todayLog.tasksStreakDone
                      ? t.tasks.streakLocked
                      : totalCount === 0
                      ? renderTextWithLtrHashtags(t.tasks.emptyHint)
                      : t.tasks.leftForStreak(totalCount - completedCount)}
                  </p>
                </div>
                <div className="rounded-xl border border-border-subtle bg-background p-3">
                  <p className="font-bold text-accent-primary">
                    {isAr ? "نجوم اليوم (0–5★)" : "Daily Stars (0–5★)"}
                  </p>
                  <p className="mt-1">
                    {isIfFreeOnlyDay
                      ? renderTextWithLtrHashtags(t.tasks.ifFreeOnlyHint)
                      : coreCount > 0 && coreCount < 3
                      ? renderTextWithLtrHashtags(
                          t.tasks.addMoreCoreHint(maxPossibleStars)
                        )
                      : renderTextWithLtrHashtags(t.tasks.emptyHint)}
                  </p>
                </div>
                <div className="rounded-xl border border-border-subtle bg-background p-3">
                  <p className="mb-1.5 font-bold text-foreground">
                    {isAr ? "وسوم الأولوية" : "Priority Tags"}
                  </p>
                  <div className="space-y-1 text-xs">
                    {PRIORITY_ORDER.map((k) => (
                      <p key={k} className="flex items-center justify-between gap-2">
                        <span dir="ltr" className="font-mono font-bold text-foreground">
                          {t.tasks.quadrants[k].hashtag}
                        </span>
                        <span className="text-end text-text-secondary">
                          {t.tasks.quadrants[k].subtitle}
                        </span>
                      </p>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </section>
  );
});
