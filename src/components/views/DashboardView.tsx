"use client";
import { useTour, Welcome, Goal } from "../guide/LiveTour";

import { useCallback, useEffect, useState } from "react";
import { StarterChoice } from "../avatar/StarterChoice";
import { Timer, X } from "lucide-react";
import { useOasis } from "../oasis/Oasis";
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

type FocusSubTab = "solo" | "group";

interface DashboardViewProps {
  onBusy?: (busy: boolean) => void;
  visible: boolean;
  onOpenSeasons?: (section: "exclusive" | "titles" | "frames") => void;
  onOpenStore?: (section: "treasury") => void;
  onOpenOwnerPanel?: () => void;
}

export function DashboardView({
  onBusy,
  visible,
  onOpenSeasons,
  onOpenStore,
  onOpenOwnerPanel,
}: DashboardViewProps) {
  const { panel, show } = useOasis();
  const { isAr, t } = useLanguage();
  const { setActiveTaskId } = useGameStore();
  const [todoView, setTodoView] = useState<TodoViewMode>("list");
  const tour = useTour();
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


  const isSoloRunning = Boolean(timerStatus?.locked);
  useEffect(() => {
    onBusy?.(isSoloRunning || isGroupRunning);
  }, [isSoloRunning, isGroupRunning, onBusy]);

  const character = panel === "character";
  const group = focusSubTab === "group" && panel !== "session";
  const tasksOpen = !isSoloRunning || panel === "tasks" || tour.taskTab;

  return (
    <main>
      {visible && !tour.active && !isSoloRunning && !isGroupRunning && <StarterChoice />}
      {character && (
        <section className="card oasis-character">
          <div className="sheethead">
            <h2>{isAr ? "الشخصية والتطوير" : "Character & growth"}</h2>
            <button className="round" aria-label={t.common.close} onClick={() => show(null)}><X/></button>
          </div>
          <div data-host="">
            <CharacterCard onOpenSeasons={onOpenSeasons} onOpenStore={onOpenStore} onOpenOwnerPanel={onOpenOwnerPanel} />
          </div>
        </section>
      )}
      <div className="oasis-solo" hidden={character || group}>
        <PomodoroTimer onTimerStatusChange={setTimerStatus}
          visible={visible && !character && !group}
          onGroup={() => setFocusSubTab("group")} />
      </div>
      {(group || joined || isGroupRunning || Boolean(pendingJoinCode)) && (
        <div hidden={!group || character} className="oasis-room" data-host="">
          {!isGroupRunning && <button data-tutorial-id="solo" disabled={joined} className="oasis-link" onClick={() => setFocusSubTab("solo")}>
            <Timer size={18}/>{isAr ? "تركيز فردي" : "Solo focus"}
          </button>}
          <StudyGroupView onJoined={setJoined} embedded
            visible={visible && group && !character}
            pendingJoinCode={pendingJoinCode}
            onPendingJoinConsumed={handlePendingJoinConsumed}
            onSessionRunningChange={setIsGroupRunning} />
        </div>
      )}
      <section id="tasks" className="glass card" hidden={character || !tasksOpen || (group && isGroupRunning)}
        data-expanded={todoView === "matrix"} data-running={isSoloRunning}>
        <div data-host=""><Welcome /></div>
        {isSoloRunning && <button className="secondary" onClick={() => show(null)}>{t.common.close}</button>}
            <DailyTasks
              linkTask={(id) => {
                if (isSoloRunning || isGroupRunning || joined) return;
                if (tour.step === "link" && id === tour.j.taskId) {
                  if (!tour.replay) setActiveTaskId(id);
                  tour.next();
                  return;
                }
                setActiveTaskId(id);
                if (id) { show(null); setFocusSubTab("solo"); window.scrollTo(0, 0); }
              }}
              todoView={todoView}
              onTodoViewChange={handleTodoViewChange}
            />

        <div data-host="" className="oasis-goal"><Goal /></div>
      </section>
    </main>
  );
}
