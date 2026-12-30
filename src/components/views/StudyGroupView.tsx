"use client";
import { avatarPoster } from "@/lib/avatars";
import { AppearanceGroups } from "../oasis/AppearanceGroups";

import { Battle } from "../oasis/Battle";
import { FocusPointsIcon } from "@/components/FocusPointsIcon";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import {
  Check,
  CloudOff,
  Copy,
  Crown,
  Link2,
  Loader2,
  LogIn,
  LogOut,
  Minus,
  Play,
  Plus,
  Share2,
  Shield,
  SlidersHorizontal,
  Users,
  X,
} from "lucide-react";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import {
  AVATAR_CATALOG,
  getAvatarById,
  isAvatarUnlocked,
  type AvatarCatalogItem,
} from "@/lib/avatars";
import { clampFocusMinutes } from "@/lib/rpg-engine";
import { playCompletionChime, unlockAudioContext } from "@/lib/sound-engine";
import {
  buildStudyGroupInviteUrl,
  cancelStudyGroupSession,
  completeStudyGroupSession,
  computeGroupRemainingMs,
  createStudyGroup,
  evaluateStudyGroupCompletion,
  fetchMyActiveStudyGroup,
  fetchStudyGroupSnapshot,
  isStudyGroupReadyRoom,
  joinStudyGroupByCode,
  leaveStudyGroup,
  normalizeRoomCode,
  resetStudyGroupToLobby,
  startStudyGroupSession,
  STUDY_GROUP_DURATION_PRESETS,
  STUDY_GROUP_MAX_MEMBERS,
  STUDY_GROUP_MAX_MINUTES,
  STUDY_GROUP_MIN_MEMBERS,
  STUDY_GROUP_MIN_MINUTES,
  updateStudyGroupAvatar,
  updateStudyGroupSettings,
  type StudyGroupMode,
  type StudyGroupSnapshot,
} from "@/lib/study-group";
import { supabase } from "@/lib/supabase";
import { hasSessionCompleted, markSessionCompleted } from "@/lib/timer-persistence";
import { useAuth } from "@/store/useAuthStore";
import { useGameStore } from "@/store/useGameStore";
import { useLanguage } from "@/store/useLanguageStore";

// Realtime reuses a topic until asynchronous unsubscribe completes.
let subscriptionId = 0;

interface StudyGroupViewProps {
  visible?: boolean;
  onJoined?:(joined:boolean)=>void;
  embedded?: boolean;
  pendingJoinCode?: string | null;
  onPendingJoinConsumed?: () => void;
  onSessionRunningChange?: (running: boolean) => void;
}

interface CompletedRoundSummary {
  minutes: number;
  partnerCount: number;
  linkedTaskTitle: string | null;
  grantedGeneralExp: number;
  fpEarned: number;
}

function formatClock(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function StudyGroupView({
  embedded = false, visible = true,
  pendingJoinCode = null,
  onPendingJoinConsumed,
  onJoined,onSessionRunningChange,
}: StudyGroupViewProps = {}) {
  const isOnline = useOnlineStatus();
  const { user, mode: authMode, authUsername, accountBadges, openAuthModal } = useAuth();
  const { state, displayAvatar, todayTasks, completePomodoro, selectAvatar, pushToast } = useGameStore();
  const { isAr, dir, t } = useLanguage();

  const isAuthenticated = authMode === "authenticated" && Boolean(user);
  const isAdminOrOwner =
    accountBadges.role === "owner" || accountBadges.role === "admin";
  const currentUserId = user?.id ?? "";
  const currentUsername =
    state.profile.username?.trim() || authUsername || "Wanderer";
  const currentEquippedAvatarId = getAvatarById(displayAvatar.selectedId).id;

  const incompleteTasks = useMemo(
    () => todayTasks.filter((tk) => !tk.completed),
    [todayTasks]
  );

  const [snapshot, setSnapshot] = useState<StudyGroupSnapshot | null>(null);
  const [loading, setLoading] = useState<boolean>(isAuthenticated && isOnline);
  const [busy, setBusy] = useState(false);
  const [joinCode, setJoinCode] = useState("");
  const [entryError, setEntryError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [canNativeShare, setCanNativeShare] = useState(false);
  const [avatarPickerOpen, setAvatarPickerOpen] = useState(false);
  const [updatingAvatarId, setUpdatingAvatarId] = useState<string | null>(null);
  const [showCustomDuration, setShowCustomDuration] = useState(false);
  const [durationDraft, setDurationDraft] = useState<string | null>(null);
  const [linkedTaskId, setLinkedTaskId] = useState<string | null>(null);
  const [remainingMs, setRemainingMs] = useState(0);
  const [lastCompletedSummary, setLastCompletedSummary] =
    useState<CompletedRoundSummary | null>(null);
  const [cancelledNotice, setCancelledNotice] = useState(false);

  const membersRef = useRef<StudyGroupSnapshot["members"]>([]);
  const completedGroupIdsRef = useRef<Set<string>>(new Set());
  const markingCompletedIdsRef = useRef<Set<string>>(new Set());
  const autoJoinedCodeRef = useRef<string | null>(null);
  const linkedTaskIdRef = useRef<string | null>(null);
  const incompleteTasksRef = useRef(incompleteTasks);

  useEffect(() => {
    linkedTaskIdRef.current = linkedTaskId;
  }, [linkedTaskId]);

  useEffect(() => {
    incompleteTasksRef.current = incompleteTasks;
  }, [incompleteTasks]);

  useEffect(() => {
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      queueMicrotask(() => setCanNativeShare(true));
    }
  }, []);

  const activeLinkedTask = useMemo(
    () => (linkedTaskId ? incompleteTasks.find((tk) => tk.id === linkedTaskId) ?? null : null),
    [linkedTaskId, incompleteTasks]
  );

  const ownedAvatars = useMemo<AvatarCatalogItem[]>(() => {
    return AVATAR_CATALOG.filter((item) =>
      isAvatarUnlocked(displayAvatar, item.id, { isAdminOrOwner })
    );
  }, [displayAvatar, isAdminOrOwner]);

  const group = snapshot?.group ?? null;
  const members = useMemo(() => snapshot?.members ?? [], [snapshot?.members]);
  const isHost = Boolean(group && currentUserId && group.host_id === currentUserId);
  const groupId = group?.id ?? null;
  useEffect(()=>{onJoined?.(Boolean(groupId))},[groupId,onJoined]);
  const isGroupRunning = group?.status === "running";

  useEffect(() => {
    membersRef.current = members;
  }, [members]);

  useEffect(() => {
    onSessionRunningChange?.(isGroupRunning);
  }, [isGroupRunning, onSessionRunningChange]);

  useEffect(() => {
    return () => {
      onSessionRunningChange?.(false);
    };
  }, [onSessionRunningChange]);

  // Clear linked task selection if that task was completed or deleted
  useEffect(() => {
    if (linkedTaskId && !incompleteTasks.some((tk) => tk.id === linkedTaskId)) {
      queueMicrotask(() => setLinkedTaskId(null));
    }
  }, [linkedTaskId, incompleteTasks]);

  const refreshSnapshot = useCallback(async (targetGroupId: string, signal?: AbortSignal) => {
    const res = await fetchStudyGroupSnapshot(targetGroupId);
    if (!res.error && !signal?.aborted) {
      setSnapshot(previous => previous?.group.id === targetGroupId ? res.snapshot ?? null : previous);
    }
  }, []);

  // Load any existing active group on mount when authenticated & online
  useEffect(() => {
    if (!isAuthenticated || !isOnline || !currentUserId) {
      queueMicrotask(() => setLoading(false));
      return;
    }
    let active = true;
    queueMicrotask(() => setLoading(true));
    void fetchMyActiveStudyGroup(currentUserId).then((res) => {
      if (!active) return;
      if (res.snapshot) setSnapshot(res.snapshot);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [isAuthenticated, isOnline, currentUserId]);

  const joinByCodeInternal = useCallback(
    async (rawCode: string) => {
      if (!isAuthenticated || !currentUserId || !isOnline) return;
      const clean = normalizeRoomCode(rawCode);
      if (clean.length !== 6) {
        setEntryError(
          isAr
            ? "أدخل كود غرفة مكون من 6 أحرف أو أرقام."
            : "Enter a valid 6-character room code."
        );
        return;
      }
      unlockAudioContext();
      setBusy(true);
      setEntryError(null);
      const res = await joinStudyGroupByCode({
        code: clean,
        userId: currentUserId,
        username: currentUsername,
        avatarId: currentEquippedAvatarId,
      });
      setBusy(false);
      if (res.error || !res.snapshot) {
        const msg =
          res.error === "ROOM_NOT_FOUND"
            ? isAr
              ? "لم يتم العثور على غرفة بهذا الكود."
              : "No room found with that code."
            : res.error === "ROOM_FULL"
              ? isAr
                ? "هذه الغرفة ممتلئة (20/20)."
                : "This room is full (20/20)."
              : res.error === "NOT_LOBBY"
                ? isAr
                  ? "بدأت هذه الجلسة بالفعل ولا يمكن الانضمام الآن."
                  : "This session has already started."
                : res.error ?? (isAr ? "تعذّر الانضمام." : "Could not join room.");
        setEntryError(msg);
        return;
      }
      setJoinCode("");
      setLastCompletedSummary(null);
      setCancelledNotice(false);
      setSnapshot(res.snapshot);
    },
    [
      isAuthenticated,
      currentUserId,
      isOnline,
      currentUsername,
      currentEquippedAvatarId,
      isAr,
    ]
  );

  // Pre-fill & auto-join from ?joinGroup=<CODE> invite link once authenticated and loaded
  useEffect(() => {
    if (!pendingJoinCode) return;
    const clean = normalizeRoomCode(pendingJoinCode);
    if (clean.length !== 6) {
      onPendingJoinConsumed?.();
      return;
    }
    queueMicrotask(() => setJoinCode(clean));
    if (loading || !isAuthenticated || !isOnline || !currentUserId) return;
    if (group) {
      onPendingJoinConsumed?.();
      return;
    }
    if (autoJoinedCodeRef.current === clean) return;
    autoJoinedCodeRef.current = clean;
    void joinByCodeInternal(clean).finally(() => {
      onPendingJoinConsumed?.();
    });
  }, [
    pendingJoinCode,
    loading,
    isAuthenticated,
    isOnline,
    currentUserId,
    group,
    joinByCodeInternal,
    onPendingJoinConsumed,
  ]);

  // Realtime subscription + 5s polling fallback for live lobby/timer updates
  useEffect(() => {
    if (!groupId || !isOnline || !supabase) return;

    const lifetime = new AbortController();
    const refresh = () => {
      if (!lifetime.signal.aborted) void refreshSnapshot(groupId, lifetime.signal);
    };
    const channel = supabase
      .channel(`study-group-${groupId}-${++subscriptionId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "study_groups",
          filter: `id=eq.${groupId}`,
        },
        refresh
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "study_group_members",
          filter: `group_id=eq.${groupId}`,
        },
        refresh
      )
      .subscribe();

    const poll = window.setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      refresh();
    }, 5000);

    const onVisibilityOrFocus = () => {
      if (typeof document !== "undefined" && document.hidden) return;
      refresh();
    };
    document.addEventListener("visibilitychange", onVisibilityOrFocus);
    window.addEventListener("focus", onVisibilityOrFocus);

    return () => {
      lifetime.abort();
      window.clearInterval(poll);
      document.removeEventListener("visibilitychange", onVisibilityOrFocus);
      window.removeEventListener("focus", onVisibilityOrFocus);
      void supabase?.removeChannel(channel).catch(() => {});
    };
  }, [groupId, isOnline, refreshSnapshot]);

  // Close avatar picker on Escape
  useEffect(() => {
    if (!avatarPickerOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAvatarPickerOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [avatarPickerOpen]);

  // Lock avatar picker if session leaves ready room (`lobby` or `completed`)
  useEffect(() => {
    if (group && !isStudyGroupReadyRoom(group.status) && avatarPickerOpen) {
      queueMicrotask(() => setAvatarPickerOpen(false));
    }
  }, [group, avatarPickerOpen]);

  const handleRoundCompletion = useCallback(
    (targetGroup: StudyGroupSnapshot["group"]) => {
      const currentMembers = membersRef.current;
      const myMember = currentMembers.find((m) => m.user_id === currentUserId);
      const tentativeKey = targetGroup.started_at
        ? `sg_${targetGroup.id}_${targetGroup.started_at}`
        : null;
      const alreadyClaimed = tentativeKey
        ? completedGroupIdsRef.current.has(tentativeKey) ||
          hasSessionCompleted(tentativeKey)
        : true;

      const decision = evaluateStudyGroupCompletion({
        group: targetGroup,
        memberJoinedAt: myMember?.joined_at ?? null,
        nowMs: Date.now(),
        alreadyClaimed,
      });

      if (decision.shouldCredit && decision.roundKey) {
        completedGroupIdsRef.current.add(decision.roundKey);
        markSessionCompleted(decision.roundKey);

        const taskId = linkedTaskIdRef.current;
        const fallbackTaskTitle = taskId
          ? (incompleteTasksRef.current.find((tk) => tk.id === taskId)?.title ?? null)
          : null;

        playCompletionChime("focus");
        const reward = completePomodoro(
          targetGroup.duration_minutes,
          taskId,
          decision.startedAtMs
        );
        const totalFpEarned =
          (reward?.pomodoroPointsEarned ?? 0) +
          (reward?.generalLevelFpEarned ?? 0) +
          (reward?.boostFpEarned ?? 0);

        setLastCompletedSummary({
          minutes: targetGroup.duration_minutes,
          partnerCount: currentMembers.length,
          linkedTaskTitle: reward?.incrementedTaskTitle ?? fallbackTaskTitle,
          grantedGeneralExp: reward?.grantedGeneralExp ?? 0,
          fpEarned: totalFpEarned,
        });
        setCancelledNotice(false);

        pushToast({
          title: isAr
            ? `اكتملت جلسة المجموعة مع ${currentMembers.length} شركاء!`
            : `Group session complete with ${currentMembers.length} partners!`,
          tone: "level",
        });
      }

      // Race-free stay-in-room transition:
      // Host sets status = "completed" while PRESERVING started_at & ends_at so
      // any sleeping/backgrounded member still receives full credit on resume.
      if (decision.shouldHostMarkCompleted && decision.roundKey) {
        if (isHost) {
          if (!markingCompletedIdsRef.current.has(decision.roundKey)) {
            markingCompletedIdsRef.current.add(decision.roundKey);
            void completeStudyGroupSession(targetGroup.id).then(() =>
              refreshSnapshot(targetGroup.id)
            );
          }
        } else {
          setSnapshot((prev) =>
            prev && prev.group.id === targetGroup.id && prev.group.status === "running"
              ? {
                  ...prev,
                  group: {
                    ...prev.group,
                    status: "completed",
                  },
                }
              : prev
          );
        }
      }
    },
    [currentUserId, completePomodoro, isAr, isHost, pushToast, refreshSnapshot]
  );

  // Synced wall-clock countdown for running sessions
  useEffect(() => {
    if (!group || group.status !== "running" || !group.ends_at) {
      queueMicrotask(() => setRemainingMs(0));
      return;
    }

    const tick = () => {
      const rem = computeGroupRemainingMs(group.ends_at, Date.now());
      setRemainingMs(rem);
      if (rem <= 0) {
        handleRoundCompletion(group);
      }
    };

    queueMicrotask(tick);
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [group, handleRoundCompletion]);

  // Background wake / reload credit path for rooms already in `status === "completed"`
  useEffect(() => {
    if (!group || group.status !== "completed" || !group.started_at) return;
    queueMicrotask(() => {
      handleRoundCompletion(group);
    });
  }, [group, handleRoundCompletion]);

  // If host cancelled the session, show calm notice and stay in the same lobby
  useEffect(() => {
    if (!group || group.status !== "cancelled") return;
    queueMicrotask(() => setCancelledNotice(true));
    if (isHost) {
      void resetStudyGroupToLobby(group.id).then(() => refreshSnapshot(group.id));
    }
  }, [group, isHost, refreshSnapshot]);

  const handleCreate = async () => {
    if (!isAuthenticated || !currentUserId || !isOnline || busy) return;
    unlockAudioContext();
    setBusy(true);
    setEntryError(null);
    const res = await createStudyGroup({
      hostId: currentUserId,
      username: currentUsername,
      avatarId: currentEquippedAvatarId,
      durationMinutes: 25,
      mode: "focus",
    });
    setBusy(false);
    if (res.error || !res.snapshot) {
      setEntryError(res.error ?? "Could not create room.");
      return;
    }
    setLastCompletedSummary(null);
    setCancelledNotice(false);
    setSnapshot(res.snapshot);
  };

  const handleJoin = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    await joinByCodeInternal(joinCode);
  };

  const handleCopyCode = async () => {
    if (!group) return;
    try {
      await navigator.clipboard.writeText(group.code);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      pushToast({ title: group.code, tone: "info" });
    }
  };

  const handleCopyInviteLink = async () => {
    if (!group) return;
    const url = buildStudyGroupInviteUrl(group.code);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      pushToast({
        title: isAr ? "تم نسخ رابط الدعوة" : "Invite link copied",
        tone: "info",
      });
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      pushToast({ title: url, tone: "info" });
    }
  };

  const handleShareInvite = async () => {
    if (!group || typeof navigator === "undefined" || !navigator.share) return;
    const url = buildStudyGroupInviteUrl(group.code);
    try {
      await navigator.share({
        title: "Levelia Focus — Study Group",
        text: isAr
          ? `انضم معي إلى مجموعة المذاكرة على Levelia Focus (كود: ${group.code})`
          : `Join my Levelia Focus Study Group (code: ${group.code})`,
        url,
      });
    } catch {
      // User cancelled share sheet
    }
  };

  const handleSwapAvatar = async (avatarId: string) => {
    if (!group || !isStudyGroupReadyRoom(group.status) || !currentUserId) return;
    if (!selectAvatar(avatarId).ok) return;
    setUpdatingAvatarId(avatarId);
    const res = await updateStudyGroupAvatar({
      groupId: group.id,
      userId: currentUserId,
      avatarId,
    });
    setUpdatingAvatarId(null);
    if (!res.ok) {
      pushToast({
        title: isAr ? "تعذّر تغيير الأفاتار" : "Could not switch avatar",
        description: res.error,
        tone: "warning",
      });
      return;
    }
    setSnapshot((prev) =>
      prev
        ? {
            ...prev,
            members: prev.members.map((m) =>
              m.user_id === currentUserId ? { ...m, avatar_id: avatarId } : m
            ),
          }
        : prev
    );
    setAvatarPickerOpen(false);
  };

  const handleSettingsChange = async (next: {
    durationMinutes?: number;
    mode?: StudyGroupMode;
  }) => {
    if (!group || !isHost || !isStudyGroupReadyRoom(group.status)) return;
    const durationMinutes = clampFocusMinutes(
      next.durationMinutes ?? group.duration_minutes
    );
    const mode = next.mode ?? group.mode;
    setSnapshot((prev) =>
      prev
        ? {
            ...prev,
            group: { ...prev.group, duration_minutes: durationMinutes, mode },
          }
        : prev
    );
    await updateStudyGroupSettings({ groupId: group.id, durationMinutes, mode });
  };

  const handleStartSession = async () => {
    if (!group || !isHost || members.length < STUDY_GROUP_MIN_MEMBERS || busy) {
      return;
    }
    unlockAudioContext();
    setBusy(true);
    setLastCompletedSummary(null);
    setCancelledNotice(false);
    const res = await startStudyGroupSession({
      groupId: group.id,
      durationMinutes: group.duration_minutes,
      mode: group.mode,
    });
    setBusy(false);
    if (res.error || !res.group) {
      pushToast({
        title: isAr ? "تعذّر بدء الجلسة" : "Could not start session",
        description: res.error,
        tone: "warning",
      });
      return;
    }
    setSnapshot((prev) => (prev ? { ...prev, group: res.group! } : prev));
  };

  const handleCancelSession = async () => {
    if (!group || !isHost || busy) return;
    setBusy(true);
    await cancelStudyGroupSession(group.id);
    setCancelledNotice(true);
    await resetStudyGroupToLobby(group.id);
    setBusy(false);
    await refreshSnapshot(group.id);
  };

  const handleLeaveRoom = async () => {
    if (!group || !currentUserId || busy) return;
    setBusy(true);
    await leaveStudyGroup({ groupId: group.id, userId: currentUserId, isHost });
    setBusy(false);
    setLastCompletedSummary(null);
    setCancelledNotice(false);
    setSnapshot(null);
  };

  // Offline Gate
  if (!isOnline) {
    return (
      <div className={embedded ? "space-y-4" : "mx-auto max-w-2xl space-y-4"}>
        {!embedded && (
          <header className="flex items-center gap-2">
            <Users className="h-5 w-5 text-accent-primary" />
            <h1 className="text-xl font-extrabold tracking-tight text-foreground">
              {isAr ? "مجموعة المذاكرة" : "Study Group"}
            </h1>
          </header>
        )}
        <section
          role="status"
          className="flex flex-col items-center justify-center rounded-2xl border border-border-subtle bg-surface px-6 py-12 text-center"
        >
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-border-subtle bg-background text-accent-primary">
            <CloudOff className="h-6 w-6" />
          </span>
          <h2 className="mt-4 text-base font-extrabold text-foreground">
            {isAr
              ? "مجموعة المذاكرة غير متاحة بدون إنترنت"
              : "Study Group Unavailable Offline"}
          </h2>
          <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-text-secondary">
            {isAr
              ? "أعد الاتصال بالإنترنت لإنشاء أو الانضمام إلى غرفة مذاكرة جماعية."
              : "Reconnect to the internet to create or join a live co-study room."}
          </p>
        </section>
      </div>
    );
  }

  // Guest Gate
  if (!isAuthenticated) {
    return (
      <div className={embedded ? "space-y-4" : "mx-auto max-w-2xl space-y-4"}>
        {!embedded && (
          <header className="flex items-center gap-2">
            <Users className="h-5 w-5 text-accent-primary" />
            <h1 className="text-xl font-extrabold tracking-tight text-foreground">
              {isAr ? "مجموعة المذاكرة" : "Study Group"}
            </h1>
          </header>
        )}
        <section className="flex flex-col items-center justify-center rounded-2xl border border-border-subtle bg-surface px-6 py-12 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-border-subtle bg-background text-accent-primary">
            <Users className="h-6 w-6" />
          </span>
          <h2 className="mt-4 text-base font-extrabold text-foreground">
            {isAr ? "سجّل الدخول للمذاكرة مع فريقك" : "Sign in to study together"}
          </h2>
          <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-text-secondary">
            {pendingJoinCode
              ? isAr
                ? `سجّل الدخول للانضمام تلقائياً إلى الغرفة ${pendingJoinCode}.`
                : `Sign in to auto-join room ${pendingJoinCode}.`
              : isAr
                ? "أنشئ غرفة أو انضم بكود حتى 20 عضواً في وقت واحد."
                : "Create a room or join by code with up to 20 study partners."}
          </p>
          <button
            type="button"
            onClick={() => openAuthModal("signin")}
            className="mt-4 inline-flex h-11 items-center gap-2 rounded-xl bg-accent-primary px-5 text-sm font-extrabold text-background hover:bg-accent-primary"
          >
            <LogIn className="h-4 w-4 rtl:rotate-180" />
            <span>{isAr ? "تسجيل الدخول" : "Sign In"}</span>
          </button>
        </section>
      </div>
    );
  }

  if (loading) {
    return (
      <div
        className={`${
          embedded ? "" : "mx-auto max-w-2xl "
        }flex items-center justify-center gap-2 rounded-2xl border border-border-subtle bg-surface py-16 text-sm text-text-secondary`}
      >
        <Loader2 className="h-5 w-5 animate-spin text-accent-primary" />
        <span>{isAr ? "جاري التحميل..." : "Loading Study Group..."}</span>
      </div>
    );
  }

  // Entry Screen (No Active Room)
  if (!group) {
    return (
      <div className={embedded ? "space-y-3" : "mx-auto max-w-2xl space-y-4"}>
        {!embedded && (
          <header className="space-y-1">
            <div className="flex items-center gap-2">
              <Users className="h-5 w-5 text-accent-primary" />
              <h1 className="text-xl font-extrabold tracking-tight text-foreground sm:text-2xl">
                {isAr ? "مجموعة المذاكرة" : "Study Group"}
              </h1>
              <span
                dir="ltr"
                className="rounded-full border border-accent-primary/40 bg-accent-primary/10 px-2 py-0.5 font-mono text-xs font-bold text-accent-primary"
              >
                2–{STUDY_GROUP_MAX_MEMBERS}
              </span>
            </div>
            <p className="text-xs text-text-secondary">
              {isAr
                ? "ذاكر لايف مع حتى 20 زميلاً بأفاتاراتكم وتايمر متزامن."
                : "Study live with up to 20 partners, shared avatars, and a synced timer."}
            </p>
          </header>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          {/* Create Room Card */}
          <section className="flex flex-col justify-between rounded-2xl border border-border-subtle bg-surface p-5">
            <div>
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-accent-primary/40 bg-accent-primary/10 text-accent-primary">
                <Plus className="h-5 w-5" />
              </span>
              <h2 className="mt-3.5 text-base font-extrabold text-foreground">
                {isAr ? "إنشاء غرفة" : "Create Room"}
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-text-secondary">
                {isAr
                  ? "ابدأ غرفة جديدة حتى 20 عضواً وكن قائد السيشن."
                  : "Start a new room for up to 20 members as Session Leader."}
              </p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleCreate()}
              className="mt-5 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-accent-primary text-xs font-extrabold text-background transition-colors hover:bg-accent-primary disabled:opacity-50"
            >
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Crown className="h-4 w-4" />
              )}
              <span>{isAr ? "إنشاء غرفة جديدة" : "Create Room"}</span>
            </button>
          </section>

          {/* Join Room Card */}
          <form
            onSubmit={(e) => void handleJoin(e)}
            className="flex flex-col justify-between rounded-2xl border border-border-subtle bg-surface p-5"
          >
            <div>
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-border-subtle bg-background text-foreground">
                <LogIn className="h-5 w-5 rtl:rotate-180" />
              </span>
              <h2 className="mt-3.5 text-base font-extrabold text-foreground">
                {isAr ? "انضمام بكود" : "Join Room"}
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-text-secondary">
                {isAr
                  ? "أدخل الكود المكون من 6 أحرف للانضمام للغرفة."
                  : "Enter the 6-character invite code to join the lobby."}
              </p>
              <input
                type="text"
                dir="ltr"
                maxLength={6}
                value={joinCode}
                onChange={(e) => {
                  setJoinCode(normalizeRoomCode(e.target.value));
                  setEntryError(null);
                }}
                placeholder="AB3K9M"
                className="mt-3 h-11 w-full rounded-xl border border-border-subtle bg-background px-3.5 text-center font-mono text-base font-extrabold uppercase tracking-[0.25em] text-foreground placeholder:text-text-muted outline-none focus:border-accent-primary"
              />
            </div>

            <button
              type="submit"
              disabled={busy || joinCode.length !== 6}
              className="mt-4 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-border-subtle bg-surface-elevated text-xs font-extrabold text-foreground transition-colors hover:border-accent-primary/60 hover:text-accent-primary disabled:cursor-not-allowed disabled:opacity-45"
            >
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Users className="h-4 w-4" />
              )}
              <span>{isAr ? "انضم الآن" : "Join Room"}</span>
            </button>
          </form>
        </div>

        {entryError && (
          <p className="rounded-xl border border-danger/40 bg-danger/10 px-3.5 py-2.5 text-xs font-semibold text-danger">
            {entryError}
          </p>
        )}
      </div>
    );
  }

  // Running Session Screen
  if (group.status === "running") {
    const progressPct =
      group.duration_minutes > 0
        ? Math.min(
            100,
            Math.max(
              0,
              Math.round(
                (1 - remainingMs / (group.duration_minutes * 60_000)) * 100
              )
            )
          )
        : 0;

    return (
      <div className={embedded ? "space-y-4" : "mx-auto max-w-3xl space-y-4"}>
        <header className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border-subtle bg-surface px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-accent-primary/40 bg-accent-primary/10 px-2.5 py-1 text-xs font-bold text-accent-primary">
              <Shield className="h-3 w-3" />
              {group.mode === "deep_focus"
                ? isAr
                  ? "تركيز عميق"
                  : "Deep Focus"
                : isAr
                  ? "تركيز"
                  : "Focus"}
            </span>
            <span dir="ltr" className="font-mono text-xs font-bold text-text-secondary">
              {members.length} {isAr ? "يركّزون الآن" : "focusing"}
            </span>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void (isHost ? handleCancelSession() : handleLeaveRoom())
            }
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-danger/40 bg-danger/10 px-3 text-xs font-bold text-danger hover:bg-danger/20 disabled:opacity-50"
          >
            {isHost ? <X className="h-3.5 w-3.5" /> : <LogOut className="h-3.5 w-3.5" />}
            <span>
              {isHost
                ? isAr
                  ? "إلغاء الجلسة"
                  : "Cancel Session"
                : isAr
                  ? "مغادرة"
                  : "Leave"}
            </span>
          </button>
        </header>

        {visible && <Battle group={group} />}
        {/* Synced Timer Card */}
        <section className="oasis-room-clock rounded-2xl border border-border-subtle bg-surface px-6 py-10 text-center">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-accent-primary">
            {isAr ? "المؤقت الجماعي المتزامن" : "Synced Group Timer"}
          </p>
          <p
            dir="ltr"
            className="mt-3 font-mono text-6xl font-extrabold tracking-tight text-foreground sm:text-7xl"
          >
            {formatClock(remainingMs)}
          </p>
          {activeLinkedTask && (
            <div className="mt-3 flex justify-center">
              <span className="inline-flex max-w-xs items-center gap-1.5 rounded-full border border-accent-primary/35 bg-background px-3 py-1 text-xs font-semibold text-foreground">
                <Link2 className="h-3 w-3 shrink-0 text-accent-primary" />
                <span className="truncate">{activeLinkedTask.title}</span>
              </span>
            </div>
          )}
          <div className="mx-auto mt-6 h-2 max-w-md overflow-hidden rounded-full bg-border-subtle">
            <div
              className="h-full rounded-full bg-accent-primary transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <p className="mt-3 font-mono text-xs text-text-secondary" dir="ltr">
            {group.code} · {group.duration_minutes}m
          </p>
        </section>

        {/* Live Focusing Avatars Strip (lightweight WebP only) */}
        <section className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-5">
          {members.map((m) => {
            const meta = getAvatarById(m.avatar_id);
            const memberIsHost = m.user_id === group.host_id;
            return (
              <div
                key={m.id}
                className={`flex flex-col items-center rounded-xl border bg-surface p-2.5 text-center ${
                  memberIsHost ? "border-accent-primary/60" : "border-border-subtle"
                }`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={avatarPoster(meta.id)}
                  alt={m.username}
                  loading="lazy"
                  className="h-14 w-14 rounded-xl bg-background object-contain p-1"
                />
                <p className="mt-1.5 w-full truncate text-xs font-bold text-foreground">
                  {m.username}
                </p>
              </div>
            );
          })}
        </section>
      </div>
    );
  }

  // Ready Room Screen (`status === 'lobby' || status === 'completed'`) — members stay here after every completed round!
  const canStart = isHost && members.length >= STUDY_GROUP_MIN_MEMBERS;
  const isCompletedRoom = group.status === "completed";

  return (
    <div className={embedded ? "space-y-3.5" : "mx-auto max-w-4xl space-y-4"}>
      {/* Dismissible Round Completion Banner (stays inside room — never kicks anyone!) */}
      {lastCompletedSummary && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-accent-positive/45 bg-surface px-4 py-3"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-accent-positive/15 text-accent-positive">
              <Check className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-extrabold text-foreground">
                {isAr
                  ? `تم احتساب الجلسة ✓ (${lastCompletedSummary.minutes}د · ${lastCompletedSummary.partnerCount} شركاء)`
                  : `Session counted ✓ (${lastCompletedSummary.minutes}m · ${lastCompletedSummary.partnerCount} partners)`}
              </p>
              <p className="mt-0.5 text-xs text-text-secondary">
                <bdi dir="ltr">+{lastCompletedSummary.grantedGeneralExp} EXP</bdi>
                {" · "}
                <FocusPointsIcon className="me-1 inline-block align-[-0.12em]" />
                <bdi dir="ltr">+{lastCompletedSummary.fpEarned}</bdi>{" "}
                {isAr ? "نقطة تركيز" : "FP"}
                {lastCompletedSummary.linkedTaskTitle
                  ? isAr
                    ? ` · المهمة: ${lastCompletedSummary.linkedTaskTitle}`
                    : ` · Task: ${lastCompletedSummary.linkedTaskTitle}`
                  : isAr
                    ? " · أنتم ما زلتم في نفس الغرفة للجولة القادمة."
                    : " · Staying in this room for the next round."}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setLastCompletedSummary(null)}
            aria-label={isAr ? "إغلاق" : "Dismiss"}
            className="text-text-secondary hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {cancelledNotice && !lastCompletedSummary && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 rounded-xl border border-danger/40 bg-surface px-4 py-2.5 text-xs font-semibold text-danger"
        >
          <span>
            {isAr
              ? "تم إلغاء الجولة السابقة — ما زلتم في نفس اللوبي."
              : "Previous round cancelled — everyone stayed in the lobby."}
          </span>
          <button
            type="button"
            onClick={() => setCancelledNotice(false)}
            aria-label={isAr ? "إغلاق" : "Dismiss"}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Room Header with Code, Copy Invite Link, Share, Member Count & Avatar/Leave */}
      <header className="space-y-2.5 rounded-2xl border border-border-subtle bg-surface px-4 py-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopyCode()}
              className="inline-flex h-9 items-center gap-2 rounded-xl border border-accent-primary/45 bg-background px-3 font-mono text-sm font-extrabold tracking-[0.18em] text-accent-primary hover:bg-surface-elevated"
            >
              <span dir="ltr">{group.code}</span>
              {copiedCode ? (
                <Check className="h-3.5 w-3.5 text-accent-positive" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
            </button>

            <span
              dir="ltr"
              className="inline-flex items-center gap-1.5 rounded-full border border-border-subtle bg-background px-3 py-1 font-mono text-xs font-bold text-foreground"
            >
              <Users className="h-3.5 w-3.5 text-accent-primary" />
              {members.length} / {group.max_members}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setAvatarPickerOpen(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border-subtle bg-background px-3 text-xs font-bold text-foreground hover:border-accent-primary/60 hover:text-accent-primary"
            >
              <span>{isAr ? "تغيير الأفاتار" : "Change Avatar"}</span>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleLeaveRoom()}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-danger/40 bg-danger/10 px-3 text-xs font-bold text-danger hover:bg-danger/20 disabled:opacity-50"
            >
              <LogOut className="h-3.5 w-3.5 rtl:rotate-180" />
              <span>
                {isHost
                  ? isAr
                    ? "إغلاق الغرفة"
                    : "Close"
                  : isAr
                    ? "مغادرة"
                    : "Leave Room"}
              </span>
            </button>
          </div>
        </div>

        {/* Shareable Invite Link Row */}
        <div className="flex flex-wrap items-center gap-2 border-t border-border-subtle pt-2.5">
          <button
            type="button"
            onClick={() => void handleCopyInviteLink()}
            className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg border border-border-subtle bg-background px-3 text-xs font-bold text-foreground transition-colors hover:border-accent-primary/60 hover:text-accent-primary"
          >
            {copiedLink ? (
              <Check className="h-3.5 w-3.5 text-accent-positive" />
            ) : (
              <Link2 className="h-3.5 w-3.5 text-accent-primary" />
            )}
            <span>
              {copiedLink
                ? isAr
                  ? "تم النسخ!"
                  : "Link Copied!"
                : isAr
                  ? "نسخ رابط الدعوة"
                  : "Copy Invite Link"}
            </span>
          </button>

          {canNativeShare && (
            <button
              type="button"
              onClick={() => void handleShareInvite()}
              className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-border-subtle bg-background px-3 text-xs font-bold text-text-secondary hover:border-accent-primary/60 hover:text-accent-primary"
            >
              <Share2 className="h-3.5 w-3.5" />
              <span>{isAr ? "مشاركة" : "Share"}</span>
            </button>
          )}
        </div>
      </header>

      {/* Independent Per-Participant Link to Task Selector (mirrors Solo Focus) */}
      <div className="flex items-center gap-2 rounded-xl border border-border-subtle bg-surface px-3 py-2">
        <Link2 className="h-3.5 w-3.5 shrink-0 text-accent-primary" />
        <select
          id="study-group-active-task"
          aria-label={t.pomodoro.linkedTaskLabel}
          value={activeLinkedTask?.id ?? ""}
          onChange={(e) => setLinkedTaskId(e.target.value || null)}
          className="min-w-0 flex-1 bg-transparent text-xs font-medium text-foreground outline-none"
        >
          <option value="" className="bg-surface">
            {t.pomodoro.freeFocusOption}
          </option>
          {incompleteTasks.map((task) => {
            const done = task.completedSessions ?? 0;
            const est = task.estimatedSessions ?? 1;
            const remaining = Math.max(0, est - done);
            return (
              <option key={task.id} value={task.id} className="bg-surface">
                {task.title} •{" "}
                {t.pomodoro.optionSessionsLeft(done, est, remaining, done > est)}
              </option>
            );
          })}
        </select>
        {activeLinkedTask && (
          <span
            dir="ltr"
            className="shrink-0 rounded-full bg-accent-primary/15 px-2 py-0.5 font-mono text-xs font-bold text-accent-primary"
          >
            {activeLinkedTask.completedSessions ?? 0}/
            {activeLinkedTask.estimatedSessions ?? 1}
          </span>
        )}
      </div>

      {/* Responsive Avatar Grid (Up to 20 Members — lightweight WebP thumbnails ONLY) */}
      <section className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
        {members.map((m) => {
          const meta = getAvatarById(m.avatar_id);
          const memberIsHost = m.user_id === group.host_id;
          const isSelf = m.user_id === currentUserId;
          return (
            <div
              key={m.id}
              className={`relative flex flex-col items-center rounded-2xl border bg-surface p-3 text-center ${
                memberIsHost ? "border-accent-primary/70" : "border-border-subtle"
              }`}
            >
              {memberIsHost && (
                <span className="absolute start-2.5 top-2.5 inline-flex items-center gap-1 rounded-full border border-accent-primary/45 bg-accent-primary/10 px-2 py-0.5 text-xs font-bold text-accent-primary">
                  <Crown className="h-2.5 w-2.5" />
                  <span>{isAr ? "قائد السيشن" : "Leader"}</span>
                </span>
              )}
              {isSelf && (
                <span className="absolute end-2.5 top-2.5 rounded-full border border-accent-positive/35 bg-accent-positive/10 px-2 py-0.5 text-xs font-bold text-accent-positive">
                  {isAr ? "أنت" : "You"}
                </span>
              )}

              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={avatarPoster(meta.id)}
                alt={isAr ? meta.nameAr : meta.nameEn}
                loading="lazy"
                className="mt-5 h-20 w-20 rounded-xl bg-background object-contain p-1.5"
              />
              <p className="mt-2 w-full truncate text-xs font-extrabold text-foreground">
                {isSelf ? currentUsername : m.username}
              </p>
              <p className="text-xs text-text-secondary">
                {isAr ? meta.nameAr : meta.nameEn}
              </p>
            </div>
          );
        })}
      </section>

      {members.length < STUDY_GROUP_MIN_MEMBERS && (
        <div className="rounded-2xl border border-dashed border-border-subtle bg-surface px-4 py-4 text-center text-xs text-text-secondary">
          {isAr
            ? `شارك الكود ${group.code} لدعوة حتى 19 شريك مذاكرة.`
            : `Share code ${group.code} to invite up to 19 study partners.`}
        </div>
      )}

      {/* Leader Controls (EXACT Solo Focus duration presets + custom slider 10..120m) OR Member Waiting Bar */}
      {isHost ? (
        <section className="space-y-3 rounded-2xl border border-border-subtle bg-surface p-4">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {STUDY_GROUP_DURATION_PRESETS.map((mins) => {
                const active = group.duration_minutes === mins;
                return (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => void handleSettingsChange({ durationMinutes: mins })}
                    className={`h-8 rounded-lg border px-3 font-mono text-xs font-bold transition-colors ${
                      active
                        ? "border-accent-primary bg-accent-primary text-background"
                        : "border-border-subtle bg-background text-text-secondary hover:border-text-muted hover:text-foreground"
                    }`}
                  >
                    {mins}m
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => setShowCustomDuration((v) => !v)}
                aria-expanded={showCustomDuration}
                className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-semibold transition-colors ${
                  showCustomDuration
                    ? "border-accent-primary bg-surface-elevated text-accent-primary"
                    : "border-border-subtle bg-background text-text-secondary hover:text-foreground"
                }`}
              >
                <SlidersHorizontal className="h-3 w-3" />
                <span>{isAr ? "مخصص" : "Custom"}</span>
              </button>
            </div>

            <div className="inline-flex rounded-xl border border-border-subtle bg-background p-1">
              {(["focus", "deep_focus"] as StudyGroupMode[]).map((m) => {
                const active = group.mode === m;
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => void handleSettingsChange({ mode: m })}
                    className={`rounded-lg px-3 py-1 text-xs font-bold transition-colors ${
                      active
                        ? "bg-accent-primary text-background"
                        : "text-text-secondary hover:text-foreground"
                    }`}
                  >
                    {m === "deep_focus"
                      ? isAr
                        ? "تركيز عميق"
                        : "Deep Focus"
                      : isAr
                        ? "تركيز"
                        : "Focus"}
                  </button>
                );
              })}
            </div>
          </div>

          {showCustomDuration && (
            <div className="rounded-xl border border-border-subtle bg-background p-3">
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className="font-semibold text-text-secondary">
                  {t.pomodoro.focusDuration}{" "}
                  <span dir="ltr" className="font-mono text-text-muted">
                    ({STUDY_GROUP_MIN_MINUTES}–{STUDY_GROUP_MAX_MINUTES}m)
                  </span>
                </span>
                <span dir="ltr" className="font-mono font-bold text-accent-primary">
                  {group.duration_minutes}m
                </span>
              </div>
              <div className="flex items-center gap-3">
                <input
                  type="range"
                  min={STUDY_GROUP_MIN_MINUTES}
                  max={STUDY_GROUP_MAX_MINUTES}
                  step={1}
                  value={group.duration_minutes}
                  onChange={(e) =>
                    void handleSettingsChange({
                      durationMinutes: Number(e.target.value),
                    })
                  }
                  aria-label="Adjust group focus duration in minutes"
                  className="h-2 min-w-0 flex-1 cursor-pointer appearance-none rounded-full bg-border-subtle accent-accent-primary"
                />
                <div className="flex shrink-0 items-center rounded-lg border border-border-subtle bg-surface p-0.5">
                  <button
                    type="button"
                    disabled={group.duration_minutes <= STUDY_GROUP_MIN_MINUTES}
                    onClick={() =>
                      void handleSettingsChange({
                        durationMinutes: group.duration_minutes - 5,
                      })
                    }
                    aria-label="Decrease duration by 5 minutes"
                    className="rounded-md p-1.5 text-text-secondary hover:bg-surface-elevated hover:text-foreground disabled:opacity-35"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <input
                    type="number"
                    min={STUDY_GROUP_MIN_MINUTES}
                    max={STUDY_GROUP_MAX_MINUTES}
                    value={durationDraft ?? String(group.duration_minutes)}
                    onFocus={() => setDurationDraft(String(group.duration_minutes))}
                    onChange={(e) => setDurationDraft(e.target.value)}
                    onBlur={() => {
                      if (durationDraft !== null) {
                        const parsed = Number(durationDraft);
                        if (Number.isFinite(parsed) && durationDraft.trim() !== "") {
                          void handleSettingsChange({ durationMinutes: parsed });
                        }
                      }
                      setDurationDraft(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                      else if (e.key === "Escape") {
                        setDurationDraft(null);
                        (e.target as HTMLInputElement).blur();
                      }
                    }}
                    aria-label="Custom group duration in minutes"
                    className="w-12 bg-transparent text-center font-mono text-xs font-bold text-foreground outline-none"
                  />
                  <button
                    type="button"
                    disabled={group.duration_minutes >= STUDY_GROUP_MAX_MINUTES}
                    onClick={() =>
                      void handleSettingsChange({
                        durationMinutes: group.duration_minutes + 5,
                      })
                    }
                    aria-label="Increase duration by 5 minutes"
                    className="rounded-md p-1.5 text-text-secondary hover:bg-surface-elevated hover:text-foreground disabled:opacity-35"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          )}

          <button
            type="button"
            disabled={!canStart || busy}
            onClick={() => void handleStartSession()}
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-accent-primary text-sm font-extrabold text-background transition-colors hover:bg-accent-primary disabled:cursor-not-allowed disabled:opacity-45"
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Play className="h-4 w-4 fill-current" />
            )}
            <span>
              {isCompletedRoom
                ? isAr
                  ? `ابدأ جولة جديدة (${group.duration_minutes}د)`
                  : `Start Next Round (${group.duration_minutes}m)`
                : isAr
                  ? `ابدأ السيشن (${group.duration_minutes}د)`
                  : `Start Session (${group.duration_minutes}m)`}
            </span>
          </button>

          {members.length < STUDY_GROUP_MIN_MEMBERS && (
            <p className="text-center text-xs font-semibold text-text-secondary">
              {isAr
                ? "تحتاج عضوين على الأقل للبدء."
                : "Need at least 2 members to start."}
            </p>
          )}
        </section>
      ) : (
        <div
          role="status"
          className="flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-border-subtle bg-surface px-4 py-4 text-xs font-semibold text-text-secondary"
        >
          <Loader2 className="h-3.5 w-3.5 animate-spin text-accent-primary" />
          <span>
            {isAr
              ? "في انتظار قائد السيشن لبدء الجلسة…"
              : "Waiting for Session Leader to start…"}
          </span>
          <span
            dir="ltr"
            className="rounded-full border border-border-subtle bg-background px-2 py-0.5 font-mono text-xs font-bold text-accent-primary"
          >
            {group.duration_minutes}m ·{" "}
            {group.mode === "deep_focus" ? "Deep Focus" : "Focus"}
          </span>
        </div>
      )}

      {/* Pre-Session Owned Avatar Picker Modal */}
      {avatarPickerOpen &&
        isStudyGroupReadyRoom(group.status) &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="safe-modal-pad fixed inset-0 z-[110] flex items-center justify-center p-4"
            style={{ backgroundColor: "rgba(14, 15, 18, 0.92)" }}
            role="dialog"
            aria-modal="true"
            dir={dir}
            onClick={(e) => {
              if (e.target === e.currentTarget) setAvatarPickerOpen(false);
            }}
          >
            <div className="flex max-h-[85dvh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-border-subtle bg-surface">
              <div className="flex items-center justify-between border-b border-border-subtle px-4 py-3.5">
                <h3 className="text-sm font-extrabold text-foreground">
                  {isAr ? "اختر أفاتارك للجلسة" : "Choose Your Avatar"}
                </h3>
                <button
                  type="button"
                  onClick={() => setAvatarPickerOpen(false)}
                  aria-label={isAr ? "إغلاق" : "Close"}
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-border-subtle bg-background text-text-secondary hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2.5 overflow-y-auto p-4">
                <AppearanceGroups items={ownedAvatars}>{(item) => {
                  const mine = members.find((m) => m.user_id === currentUserId);
                  const selected = mine?.avatar_id === item.id;
                  const savingThis = updatingAvatarId === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      disabled={Boolean(updatingAvatarId)}
                      onClick={() => void handleSwapAvatar(item.id)}
                      className={`flex flex-col items-center rounded-xl border p-2 text-center transition-colors ${
                        selected
                          ? "border-accent-primary bg-accent-primary/10"
                          : "border-border-subtle bg-background hover:border-accent-primary/50"
                      }`}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={avatarPoster(item.id)}
                        alt={isAr ? item.nameAr : item.nameEn}
                        className="h-14 w-14 object-contain"
                      />
                      <span className="mt-1 w-full truncate text-xs font-bold text-foreground">
                        {savingThis
                          ? "..."
                          : isAr
                            ? item.nameAr
                            : item.nameEn}
                      </span>
                    </button>
                  );
                }}</AppearanceGroups>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
