"use client";

import { useCallback, useEffect, useState } from "react";
import { ClipboardList, Timer, Users } from "lucide-react";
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
  const [focusSubTab, setFocusSubTab] = useState<FocusSubTab>("solo");
  const [isGroupRunning, setIsGroupRunning] = useState(false);
  const [pendingJoinCode, setPendingJoinCode] = useState<string | null>(null);
  const [timerStatus, setTimerStatus] = useState<TimerStatusSnapshot | null>(
    null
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
        const savedPending = window.sessionStorage.getItem(PENDING_JOIN_GROUP_KEY);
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
  const isSoloRunning = Boolean(timerStatus?.isRunning);
  const isFocusWide = activeTab === "focus" && focusSubTab === "group";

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
            className="mx-auto grid w-full max-w-sm grid-cols-2 gap-1 rounded-xl border border-[#262A33] bg-[#15171C] p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={focusSubTab === "solo"}
              disabled={isGroupRunning}
              onClick={() => setFocusSubTab("solo")}
              className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                focusSubTab === "solo"
                  ? "bg-[#E5A93C] text-[#0E0F12]"
                  : "text-[#9CA3AF] hover:text-[#F4F5F7]"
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
              onClick={() => setFocusSubTab("group")}
              className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                focusSubTab === "group"
                  ? "bg-[#E5A93C] text-[#0E0F12]"
                  : "text-[#9CA3AF] hover:text-[#F4F5F7]"
              }`}
            >
              <Users className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">
                {isAr ? "مجموعة مذاكرة" : "Study Group"}
              </span>
              <span
                dir="ltr"
                className={`rounded-full px-1.5 py-0.5 font-mono text-[9px] font-bold ${
                  focusSubTab === "group"
                    ? "bg-[#0E0F12]/15 text-[#0E0F12]"
                    : "bg-[#262A33] text-[#9CA3AF]"
                }`}
              >
                2–20
              </span>
            </button>
          </div>

          <div className={focusSubTab === "solo" ? "block" : "hidden"}>
            <PomodoroTimer onTimerStatusChange={setTimerStatus} />
          </div>

          {(focusSubTab === "group" || isGroupRunning || Boolean(pendingJoinCode)) && (
            <div className={focusSubTab === "group" ? "block" : "hidden"}>
              <StudyGroupView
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
            todoView={todoView}
            onTodoViewChange={handleTodoViewChange}
          />
        </div>
      </div>
    </div>
  );
}
