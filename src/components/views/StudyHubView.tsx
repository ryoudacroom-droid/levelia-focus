"use client";

import { FocusPointsIcon } from "@/components/FocusPointsIcon";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import dynamic from "next/dynamic";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Layers3,
  Calendar,
  CalendarCheck,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileJson,
  Folder,
  FolderInput,
  FolderPlus,
  Info,
  ListChecks,
  MoreVertical,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { ImportPromptModal } from "@/components/study/ImportPromptModal";
import { ViewBoundary } from "../ViewBoundary";
import { McqViewer } from "@/components/study/McqViewer";
import { StudyMaterialViewer } from "@/components/study/StudyMaterialViewer";
import { TodaysStudyView } from "@/components/study/TodaysStudyView";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { getDailyFocusPointsSummary } from "@/lib/focus-points";
import {
  buildFlattenedFolderOptions,
  canMoveFolder,
  computeFolderTreeStats,
  getFileCompletedCount,
  getFileProgressPct,
  getFileStatus,
  getFileTotalCount,
  getFolderAncestors,
  getFolderBreadcrumbPath,
  getFolderDisplayName,
  getFolderDescendantIds,
  getMcqAccuracyPct,
  isFileCompleted,
  normalizeParentId,
} from "@/lib/study-library";
import { useAuth } from "@/store/useAuthStore";
import { useGameStore } from "@/store/useGameStore";
import { useLanguage } from "@/store/useLanguageStore";
import { useStudyHub } from "@/store/useStudyHubStore";
import type { NavView } from "@/types/game";
import type { StudyFileRecord, StudyFolder } from "@/types/study";

import {SampleViewer,type StudyTour} from "../guide/Journey";
import { Help } from "../flashcards/Help";
import {inRange,studyLibrary} from "@/lib/study-tour";
const Flashcards = dynamic(() => import("../flashcards/LibraryView"));
interface StudyHubViewProps {
 study:StudyTour;
  onNavigate?: (view: NavView) => void;
  onFocusModeChange?: (focused: boolean) => void;
}

type TypeFilter = "all" | "study" | "mcq";
type StatusFilter = "all" | "not_started" | "in_progress" | "completed";
type SortOrder = "recent" | "name" | "progress";

export function StudyHubView({ study,onFocusModeChange }: StudyHubViewProps) {
  const { mode: authMode, user } = useAuth();
  const [cardsOpen, setCardsOpen] = useState(false);
  const cardsOwner = authMode === "guest" ? "guest" : authMode === "authenticated" ? user?.id : null;
  const isOnline = useOnlineStatus();
  const { state: gameState, todayKey, pushToast, recordStudyEffortProgress } = useGameStore();
  const {
    hubState:realHub,
    todayFileIds,
    todayFiles,
    yesterdayUnfinished,
    createFolder,
    renameFolder,
    moveFolder,
    deleteFolder,
    renameFile,
    moveFile,
    deleteFile,
    resetFileProgress,
    exportFileJson,
    syncStudyLibraryNow,
    addToTodayStudy,
    removeFromTodayStudy,
    restoreYesterdayMaterials,
    dismissYesterdayRecovery,
    loadSamplePack,
  } = useStudyHub();
  const { isAr, lang } = useLanguage();
  const [syncingLibrary, setSyncingLibrary] = useState(false);

  // Navigation & viewer state
  const [originalFolder, setCurrentFolderId] = useState<string | null>(null);
  const [activeSubView, setActiveSubView] = useState<"library" | "today">("library");
  const [activeFileId, setActiveFileId] = useState<string | null>(null);
  const [returnToTodayAfterViewer, setReturnToTodayAfterViewer] = useState(false);

  // Filters & menus
  const [originalSearch, setSearchQuery] = useState("");
  const [originalType, setTypeFilter] = useState<TypeFilter>("all");
  const [originalStatus, setStatusFilter] = useState<StatusFilter>("all");
  const [sortOrder, setSortOrder] = useState<SortOrder>("recent");
  const [filterMenuOpen, setFilterMenuOpen] = useState(false);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  // Modals
  const [importModalState, setImportModalState] = useState<{
    open: boolean;
    step: "guide" | "import";
    type: "study" | "mcq";
  }>({ open: false, step: "guide", type: "study" });
  const [rewardInfoOpen, setRewardInfoOpen] = useState(false);
  const [recoveryReviewOpen, setRecoveryReviewOpen] = useState(false);
  const [selectedRecoveryIds, setSelectedRecoveryIds] = useState<string[]>([]);

  const [folderDialog, setFolderDialog] = useState<{
    mode: "create" | "rename";
    parentId?: string | null;
    folder?: StudyFolder;
    value: string;
  } | null>(null);

  const [renameFileDialog, setRenameFileDialog] = useState<{
    file: StudyFileRecord;
    value: string;
  } | null>(null);

  const [moveDialog, setMoveDialog] = useState<
    | { kind: "folder"; folder: StudyFolder; target: string }
    | { kind: "file"; file: StudyFileRecord; target: string }
    | null
  >(null);

  const [deleteFolderDialog, setDeleteFolderDialog] = useState<StudyFolder | null>(
    null
  );
  const [deleteFileDialog, setDeleteFileDialog] = useState<StudyFileRecord | null>(
    null
  );
  const [resetFileDialog, setResetFileDialog] = useState<StudyFileRecord | null>(
    null
  );

  // Project a temporary folder through the existing library. The user's view state stays mounted.
 const samples = inRange(study.step, "path", "readerBack");
 const shortcut = study.text("shortcut");
 const hubState = useMemo(
   () => studyLibrary(realHub, study.p, shortcut),
   [realHub, study.p, shortcut],
 );
 const currentFolderId = study.active
   ? samples
     ? "guide:samples"
     : null
   : hubState.folders.some(f => f.id === originalFolder) ? originalFolder : null;
 const searchQuery = study.active ? "" : originalSearch;
 const typeFilter = study.active
   ? study.step === "quizCard"
     ? "mcq"
     : study.step === "notesCard"
       ? "study"
       : "all"
   : originalType;
 const statusFilter = study.active ? "all" : originalStatus;
 const occupied = !!(
   cardsOpen ||
   activeFileId ||
   importModalState.open ||
   activeSubView !== "library" ||
   filterMenuOpen ||
   addMenuOpen ||
   openMenuId ||
   rewardInfoOpen ||
   recoveryReviewOpen ||
   folderDialog ||
   renameFileDialog ||
   moveDialog ||
   deleteFolderDialog ||
   deleteFileDialog ||
   resetFileDialog ||
   syncingLibrary
 );
 const setSafe = study.setSafe;
 useEffect(() => {
   setSafe(!occupied);
   return () => setSafe(false);
 }, [occupied, setSafe]);
 const liveViewer = study.quiz || study.reader;
 const activeFile = useMemo(
    () =>
      activeFileId
        ? hubState.files.find((f) => f.id === activeFileId) ?? null
        : null,
    [activeFileId, hubState.files]
  );

  // Toggle distraction-free full-screen mode in AppShell when Reader or MCQ Runner is open
  useEffect(() => {
    onFocusModeChange?.(liveViewer||Boolean(activeFile)||importModalState.open);
    return () => {
      onFocusModeChange?.(false);
    };
  }, [liveViewer,activeFile,importModalState.open, onFocusModeChange]);

  const rootLabel = isAr ? "مكتبتي" : "My Library";
  const todayIdSet = useMemo(() => new Set(todayFileIds), [todayFileIds]);

  const dailySummary = useMemo(
    () => getDailyFocusPointsSummary(gameState, todayKey),
    [gameState, todayKey]
  );

  const treeStats = useMemo(
    () => computeFolderTreeStats(hubState.folders, hubState.files),
    [hubState.folders, hubState.files]
  );

  const breadcrumbs = useMemo(
    () => getFolderAncestors(hubState.folders, currentFolderId),
    [hubState.folders, currentFolderId]
  );

  const currentFolder =
    breadcrumbs.length > 0 ? breadcrumbs[breadcrumbs.length - 1] : null;

  const isSearching = searchQuery.trim().length > 0;

  // Continue Studying: most recently opened non-completed real material
  const resumeMaterial = useMemo(() => {
    const candidates = hubState.files.filter(
      (f) => Boolean(f.lastOpenedAt) && !isFileCompleted(f)
    );
    if (candidates.length === 0) return null;
    candidates.sort((a, b) => (b.lastOpenedAt ?? 0) - (a.lastOpenedAt ?? 0));
    return candidates[0];
  }, [hubState.files]);

  const todayCompletedCount = useMemo(
    () => todayFiles.filter((f) => isFileCompleted(f)).length,
    [todayFiles]
  );

  // Visible folders
  const visibleFolders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = isSearching
      ? hubState.folders.filter((f) =>
          getFolderDisplayName(f, lang).toLowerCase().includes(q)
        )
      : hubState.folders.filter(
          (f) => normalizeParentId(f.parentId) === currentFolderId
        );
    return [...list].sort((a, b) => {
      if (a.dateKey && b.dateKey) return b.dateKey.localeCompare(a.dateKey);
      if (a.dateKey) return -1;
      if (b.dateKey) return 1;
      return getFolderDisplayName(a, lang).localeCompare(
        getFolderDisplayName(b, lang)
      );
    });
  }, [hubState.folders, currentFolderId, isSearching, searchQuery, lang]);

  // Visible materials (metadata-only filtering & sorting)
  const visibleFiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = hubState.files.filter((f) => {
      if (isSearching) {
        if (!f.title.toLowerCase().includes(q)) return false;
      } else {
        const parentMatch = normalizeParentId(f.folderId) === currentFolderId;
        const filteringTypeOrStatus =
          typeFilter !== "all" || statusFilter !== "all";
        if (!parentMatch && !(currentFolderId === null && filteringTypeOrStatus)) {
          return false;
        }
      }
      if (typeFilter !== "all" && f.type !== typeFilter) return false;
      if (statusFilter !== "all" && getFileStatus(f) !== statusFilter) return false;
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortOrder === "name") return a.title.localeCompare(b.title);
      if (sortOrder === "progress") {
        return getFileProgressPct(b) - getFileProgressPct(a);
      }
      const aTs = a.lastOpenedAt ?? a.updatedAt ?? a.createdAt;
      const bTs = b.lastOpenedAt ?? b.updatedAt ?? b.createdAt;
      return bTs - aTs;
    });
  }, [
    hubState.files,
    currentFolderId,
    isSearching,
    searchQuery,
    typeFilter,
    statusFilter,
    sortOrder,
  ]);

  const moveTargetOptions = useMemo(() => {
    if (!moveDialog) return [];
    if (moveDialog.kind === "folder") {
      const excluded = getFolderDescendantIds(
        hubState.folders,
        moveDialog.folder.id
      );
      excluded.add(moveDialog.folder.id);
      return buildFlattenedFolderOptions(hubState.folders, lang, excluded);
    }
    return buildFlattenedFolderOptions(hubState.folders, lang);
  }, [moveDialog, hubState.folders, lang]);

  const openMaterial = (file: StudyFileRecord, fromToday = false) => {
    setOpenMenuId(null);
    setReturnToTodayAfterViewer(fromToday);
    setActiveFileId(file.id);
  };

  const handleCloseViewer = () => {
    setActiveFileId(null);
    if (returnToTodayAfterViewer) {
      setActiveSubView("today");
    }
    setReturnToTodayAfterViewer(false);
  };

  const handleExport = async (file: StudyFileRecord) => {
    setOpenMenuId(null);
    const json = await exportFileJson(file.id);
    if (!json) {
      pushToast({
        tone: "warning",
        title: isAr ? "تعذر التصدير" : "Export failed",
      });
      return;
    }
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const safeName =
      file.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") ||
      file.id;
    a.href = url;
    a.download = `${safeName}.json`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast({
      tone: "info",
      title: isAr ? "تم تصدير ملف JSON" : "JSON exported",
    });
  };

  const handleImported = (file: StudyFileRecord, planningFp: number) => {
    pushToast({
      tone: planningFp > 0 ? "exp" : "info",
      focusPointsIcon: planningFp > 0,
      title:
        planningFp > 0
          ? isAr
            ? `تمت الإضافة (+${planningFp} نقطة تركيز)`
            : `Material imported (+${planningFp} pts)`
          : isAr
            ? "تم استيراد المادة"
            : "Material imported",
      description: file.title,
    });
  };

  // ── Fullscreen Reader / MCQ Runner Routes ──────────────────────────────────
  if (liveViewer) {
    return (
      <ViewBoundary key="sample" lang={lang} onBack={study.close}>
        <SampleViewer tour={study} />
      </ViewBoundary>
    );
  }
  if (activeFile?.type === "study") {
    return (
      <ViewBoundary key={activeFile.id} lang={lang} onBack={handleCloseViewer}>
        <StudyMaterialViewer
          file={activeFile}
          isInToday={todayIdSet.has(activeFile.id)}
          onBack={handleCloseViewer}
          onBackToToday={() => {
            setActiveFileId(null);
            setActiveSubView("today");
            setReturnToTodayAfterViewer(false);
          }}
        />
      </ViewBoundary>
    );
  }

  if (activeFile?.type === "mcq") {
    return (
      <ViewBoundary key={activeFile.id} lang={lang} onBack={handleCloseViewer}>
        <McqViewer
          key={cardsOwner ?? "offline"}
          cardsOwner={cardsOwner}
          file={activeFile}
          isInToday={todayIdSet.has(activeFile.id)}
          onBack={handleCloseViewer}
          onBackToToday={() => {
            setActiveFileId(null);
            setActiveSubView("today");
            setReturnToTodayAfterViewer(false);
          }}
        />
      </ViewBoundary>
    );
  }

  // ── Dedicated Today's Study Sub-View ───────────────────────────────────────
  if (activeSubView === "today") {
    return (
      <TodaysStudyView
        onBack={() => setActiveSubView("library")}
        onOpenFile={(file) => openMaterial(file, true)}
      />
    );
  }

  if (cardsOpen && !study.active) return cardsOwner
    ? <Flashcards key={cardsOwner} owner={cardsOwner} ar={isAr} back={() => setCardsOpen(false)}
        effort={unitHashes => recordStudyEffortProgress({ type: "flashcard", unitHashes })} />
    : <button onClick={() => setCardsOpen(false)}>{isAr ? "رجوع" : "Back"}</button>;
  const BackIcon = isAr ? ArrowRight : ArrowLeft;
  const RowChevron = isAr ? ChevronLeft : ChevronRight;
  const hasAnyLibraryItems =
    hubState.folders.length > 0 || hubState.files.length > 0;

  return (
    <div
      className="space-y-4"
      onClick={() => {
        if (openMenuId) setOpenMenuId(null);
        if (addMenuOpen) setAddMenuOpen(false);
        if (filterMenuOpen) setFilterMenuOpen(false);
      }}
    >
      {study.pending&&<p role="status">{study.text("pending")}</p>}
      {/* 1. Compact Header Actions Row */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div data-tutorial-id="hub-path" className="min-w-24 flex-1">
          {currentFolder ? (
            <>
              {/* Mobile compact back + current folder name */}
              <div className="flex items-center gap-2 sm:hidden">
                <button
                  type="button"
                  onClick={() =>
                    setCurrentFolderId(normalizeParentId(currentFolder.parentId))
                  }
                  aria-label={isAr ? "رجوع" : "Back"}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border-subtle bg-surface text-foreground"
                >
                  <BackIcon className="h-4 w-4" />
                </button>
                <h1 dir="auto" className="truncate text-sm font-bold text-foreground">
                  {getFolderDisplayName(currentFolder, lang)}
                </h1>
              </div>

              {/* Desktop clean breadcrumbs */}
              <nav
                aria-label="Breadcrumb"
                className="hidden flex-wrap items-center gap-1 text-xs font-semibold sm:flex"
              >
                <button
                  type="button"
                  onClick={() => setCurrentFolderId(null)}
                  className="text-text-secondary hover:text-foreground"
                >
                  {rootLabel}
                </button>
                {breadcrumbs.map((crumb, idx) => {
                  const isLast = idx === breadcrumbs.length - 1;
                  return (
                    <span key={crumb.id} className="inline-flex items-center gap-1">
                      <span className="text-text-muted">/</span>
                      <button
                        type="button"
                        onClick={() => setCurrentFolderId(crumb.id)}
                        dir="auto"
                        className={
                          isLast
                            ? "font-bold text-foreground"
                            : "text-text-secondary hover:text-foreground"
                        }
                      >
                        {getFolderDisplayName(crumb, lang)}
                      </button>
                    </span>
                  );
                })}
              </nav>
            </>
          ) : (
            <h1 data-tutorial-id="hub-greet" className={`truncate text-base font-extrabold text-foreground ${study.active?"":"lg:hidden"}`}>
              {isAr ? "مركز الدراسة" : "Study Hub"}
            </h1>
          )}
        </div>

        {/* Right Controls: Sync Library + AI Guide + Primary warm amber + Add */}
        <div className="flex shrink-0 items-center gap-2">
          {authMode === "authenticated" && (
            <button
              type="button"
              disabled={!isOnline || syncingLibrary}
              onClick={() => {
                setSyncingLibrary(true);
                void syncStudyLibraryNow()
                  .then((res) => {
                    if (res.error) {
                      pushToast({
                        title: isAr ? "فشل مزامنة المكتبة" : "Library Sync Failed",
                        description: res.error,
                        tone: "warning",
                      });
                    } else if (res.skipped) {
                      pushToast({
                        title: isAr ? "غير متصل بالإنترنت" : "You are offline",
                        tone: "warning",
                      });
                    } else {
                      pushToast({
                        title: isAr ? "تمت مزامنة المكتبة ✓" : "Study Library Synced ✓",
                        description: isAr
                          ? `تم رفع ${res.uploaded} وتحميل ${res.downloaded}.`
                          : `Uploaded ${res.uploaded} · Downloaded ${res.downloaded}.`,
                        tone: "info",
                      });
                    }
                  })
                  .finally(() => setSyncingLibrary(false));
              }}
              title={isAr ? "مزامنة المكتبة" : "Sync Study Library"}
              aria-label={isAr ? "مزامنة المكتبة" : "Sync Study Library"}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-border-subtle bg-surface text-text-secondary transition-colors hover:border-accent-primary/60 hover:text-accent-primary disabled:cursor-not-allowed disabled:opacity-45"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${syncingLibrary ? "animate-spin text-accent-primary" : ""}`}
              />
            </button>
          )}

          <button
            data-tutorial-id="hub-guide" type="button"
            onClick={() =>
              study.active?study.next():setImportModalState({ open: true, step: "guide", type: "study" })
            }
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border-subtle bg-surface px-3 text-xs font-semibold text-foreground transition-colors hover:bg-surface-elevated"
          >
            <Sparkles className="h-3.5 w-3.5 text-accent-primary" />
            <span>{isAr ? "دليل التحويل" : "AI Guide"}</span>
          </button>

          <div className="relative" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              data-tutorial-id="hub-addMenu" onClick={() => setAddMenuOpen((v) => !v)}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-accent-primary px-3.5 text-xs font-bold text-background transition-opacity hover:opacity-90"
            >
              <Plus className="h-4 w-4" />
              <span>{isAr ? "إضافة" : "Add"}</span>
            </button>

            {addMenuOpen && (
              <div className="absolute end-0 top-11 z-40 w-52 overflow-hidden rounded-xl border border-border-subtle bg-surface p-1 shadow-xl">
                <button
                  type="button"
                  onClick={() => {
                    setAddMenuOpen(false);
                    setImportModalState({
                      open: true,
                      step: "import",
                      type: "study",
                    });
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-start text-xs font-semibold text-foreground hover:bg-surface-elevated"
                >
                  <FileJson className="h-4 w-4 text-accent-primary" />
                  {isAr ? "استيراد ملف JSON" : "Import JSON"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAddMenuOpen(false);
                    setFolderDialog({
                      mode: "create",
                      parentId: currentFolderId,
                      value: "",
                    });
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-start text-xs font-semibold text-foreground hover:bg-surface-elevated"
                >
                  <FolderPlus className="h-4 w-4 text-accent-primary" />
                  {isAr ? "مجلد جديد" : "Create Folder"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAddMenuOpen(false);
                    setImportModalState({
                      open: true,
                      step: "guide",
                      type: "study",
                    });
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-start text-xs font-semibold text-foreground hover:bg-surface-elevated"
                >
                  <Sparkles className="h-4 w-4 text-text-secondary" />
                  {isAr ? "إنشاء بدليل التحويل" : "Create with AI Guide"}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {!study.active && cardsOwner && !currentFolder && (
          <div className="flex items-center gap-1">
        <button type="button" className="flex w-full items-center gap-3 rounded-2xl border border-amber-400/40 bg-linear-to-l from-amber-400/15 to-surface p-4 text-start hover:border-amber-300"
          onClick={() => setCardsOpen(true)}>
          <span className="rounded-xl bg-amber-400 p-3 text-slate-950"><Layers3 size={23}/></span>
          <span><strong className="block text-amber-300">{isAr ? "البطاقات التعليمية" : "Flashcards"}</strong>
          </span><RowChevron className="ms-auto" size={16}/>
        </button>
          <Help term="decks" ar={isAr}/>
          </div>
      )}
      {/* 2. Compact Study Rewards Card + Prominent Today's Study Row (Root only) */}
      {!currentFolder && (
        <section className="overflow-hidden rounded-2xl border border-border-subtle bg-surface">
          <div data-tutorial-id="hub-limits" className="p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="text-xs font-bold uppercase tracking-wider text-foreground">
                  {isAr ? "مكافآت الدراسة" : "Study Rewards"}
                </h2>
                <button
                  type="button"
                  onClick={() => setRewardInfoOpen(true)}
                  aria-label={isAr ? "قواعد المكافآت" : "Reward rules"}
                  className="flex h-5 w-5 items-center justify-center rounded-full text-text-secondary transition-colors hover:bg-surface-elevated hover:text-accent-primary"
                >
                  <Info className="h-3.5 w-3.5" />
                </button>
              </div>
              <span dir="ltr" className="font-mono text-xs font-bold text-foreground">
                <FocusPointsIcon className="me-1 inline-block align-[-0.12em]" />
                {dailySummary.studyBase} / {dailySummary.studyBaseCap}
                <span className="ms-1 text-xs font-semibold text-text-secondary">
                  FP
                </span>
              </span>
            </div>

            {/* Desktop 3-column breakdown */}
            <div className="mt-3.5 hidden grid-cols-3 gap-4 sm:grid">
              {[
                {
                  label: isAr ? "التخطيط" : "Planning",
                  val: dailySummary.studyPlanning,
                  cap: dailySummary.studyPlanningCap,
                  prefix: "",
                },
                {
                  label: isAr ? "الإنجاز" : "Completion",
                  val: dailySummary.studyCompletion,
                  cap: dailySummary.studyCompletionCap,
                  prefix: "",
                },
                {
                  label: isAr ? "مكافأة الاجتهاد" : "Extra Effort",
                  val: dailySummary.studyOver,
                  cap: dailySummary.studyOverCap,
                  prefix: "+",
                },
              ].map((m) => {
                const done = m.val >= m.cap;
                return (
                  <div key={m.label}>
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-text-secondary">{m.label}</span>
                      <span
                        dir="ltr"
                        className={`font-mono font-bold ${
                          done ? "text-accent-positive" : "text-foreground"
                        }`}
                      >
                        {m.prefix}
                        {m.val} / {m.cap}
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-border-subtle">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          done ? "bg-accent-positive" : "bg-accent-primary"
                        }`}
                        style={{
                          width: `${Math.min(100, (m.val / Math.max(1, m.cap)) * 100)}%`,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Mobile compact summary */}
            <div className="mt-3 sm:hidden">
              <div className="h-1.5 overflow-hidden rounded-full bg-border-subtle">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    dailySummary.studyBase >= dailySummary.studyBaseCap
                      ? "bg-accent-positive"
                      : "bg-accent-primary"
                  }`}
                  style={{
                    width: `${Math.min(
                      100,
                      (dailySummary.studyBase / dailySummary.studyBaseCap) * 100
                    )}%`,
                  }}
                />
              </div>
              <p className="mt-2 flex flex-wrap items-center justify-between gap-x-2 text-xs text-text-secondary">
                <span>
                  {isAr ? "التخطيط" : "Planning"}{" "}
                  <span dir="ltr" className="font-mono font-bold text-foreground">
                    {dailySummary.studyPlanning}/{dailySummary.studyPlanningCap}
                  </span>
                </span>
                <span>
                  {isAr ? "الإنجاز" : "Completion"}{" "}
                  <span dir="ltr" className="font-mono font-bold text-foreground">
                    {dailySummary.studyCompletion}/{dailySummary.studyCompletionCap}
                  </span>
                </span>
                <span>
                  {isAr ? "إضافي" : "Bonus"}{" "}
                  <span dir="ltr" className="font-mono font-bold text-accent-primary">
                    +{dailySummary.studyOver}/{dailySummary.studyOverCap}
                  </span>
                </span>
              </p>
            </div>
          </div>

          {/* Prominent Today's Study Row */}
          <button
            type="button"
            data-tutorial-id="hub-plan" onClick={() => setActiveSubView("today")}
            className="flex w-full items-center justify-between gap-3 border-t border-border-subtle bg-surface-elevated/50 px-4 py-3 text-start transition-colors hover:bg-surface-elevated"
          >
            <span className="flex items-center gap-2.5">
              <CalendarCheck
                className={`h-4 w-4 shrink-0 ${
                  todayFiles.length > 0 && todayCompletedCount >= todayFiles.length
                    ? "text-accent-positive"
                    : "text-accent-primary"
                }`}
              />
              <span className="text-xs font-bold text-foreground">
                {todayFiles.length === 0
                  ? isAr
                    ? "خطط لمذاكرة اليوم"
                    : "Plan Today's Study"
                  : todayCompletedCount >= todayFiles.length
                    ? isAr
                      ? "اكتملت مذاكرة اليوم"
                      : "Today's Study Completed"
                    : isAr
                      ? "مذاكرة اليوم"
                      : "Today's Study"}
              </span>
            </span>

            <span className="flex items-center gap-2">
              {todayFiles.length === 0 ? (
                <span className="text-xs text-text-muted">
                  {isAr ? "لا توجد مواد بعد" : "No materials yet"}
                </span>
              ) : (
                <span
                  dir="ltr"
                  className={`font-mono text-xs font-bold ${
                    todayCompletedCount >= todayFiles.length
                      ? "text-accent-positive"
                      : "text-accent-primary"
                  }`}
                >
                  {todayCompletedCount} / {todayFiles.length}
                </span>
              )}
              <RowChevron className="h-4 w-4 text-text-muted" />
            </span>
          </button>
        </section>
      )}

      {/* 3. Non-Blocking "Continue from yesterday" Recovery Card */}
      {!currentFolder && yesterdayUnfinished.length > 0 && (
        <section className="flex flex-col gap-3 rounded-2xl border border-accent-primary/35 bg-surface p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h3 className="text-xs font-bold text-foreground">
              {isAr ? "متابعة مذاكرة الأمس" : "Continue from yesterday"}
            </h3>
            <p className="mt-0.5 text-xs text-text-secondary">
              {isAr
                ? `لديك ${yesterdayUnfinished.length} مواد غير مكتملة من الأمس.`
                : `You have ${yesterdayUnfinished.length} unfinished material${
                    yesterdayUnfinished.length === 1 ? "" : "s"
                  }.`}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                restoreYesterdayMaterials(yesterdayUnfinished.map((f) => f.id))
              }
              className="rounded-lg bg-accent-primary px-3 py-1.5 text-xs font-bold text-background"
            >
              {isAr ? "إضافة لليوم" : "Add to Today"}
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedRecoveryIds(yesterdayUnfinished.map((f) => f.id));
                setRecoveryReviewOpen(true);
              }}
              className="rounded-lg border border-border-subtle bg-background px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-surface-elevated"
            >
              {isAr ? "مراجعة" : "Review"}
            </button>
            <button
              type="button"
              onClick={dismissYesterdayRecovery}
              className="rounded-lg px-2 py-1.5 text-xs font-semibold text-text-muted hover:text-foreground"
            >
              {isAr ? "تجاهل" : "Dismiss"}
            </button>
          </div>
        </section>
      )}

      {/* 4. Continue Studying Resume Card (real active material only; no exam spoilers) */}
      {!currentFolder && resumeMaterial && (
        <button
          type="button"
          onClick={() => openMaterial(resumeMaterial, false)}
          className="flex w-full items-center justify-between gap-3 rounded-2xl border border-border-subtle bg-surface p-4 text-start transition-colors hover:border-accent-primary/50"
        >
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-accent-primary/30 bg-background text-accent-primary">
              <Play className="h-4 w-4" fill="currentColor" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-wider text-accent-primary">
                {isAr ? "متابعة المذاكرة" : "Continue Studying"}
              </p>
              <p dir="auto" className="truncate text-sm font-bold text-foreground">
                {resumeMaterial.title}
              </p>
              <p className="truncate text-xs text-text-secondary">
                {resumeMaterial.type === "study"
                  ? isAr
                    ? `صفحة ${(resumeMaterial.lastPageIndex ?? 0) + 1} من ${getFileTotalCount(
                        resumeMaterial
                      )}`
                    : `Page ${(resumeMaterial.lastPageIndex ?? 0) + 1} of ${getFileTotalCount(
                        resumeMaterial
                      )}`
                  : isAr
                    ? `سؤال ${(resumeMaterial.lastQuestionIndex ?? 0) + 1} من ${getFileTotalCount(
                        resumeMaterial
                      )}`
                    : `Question ${(resumeMaterial.lastQuestionIndex ?? 0) + 1} of ${getFileTotalCount(
                        resumeMaterial
                      )}`}
                {" · "}
                {getFolderBreadcrumbPath(
                  hubState.folders,
                  resumeMaterial.folderId,
                  lang,
                  rootLabel
                )}
              </p>
            </div>
          </div>
          <span className="shrink-0 rounded-lg border border-border-subtle bg-background px-3 py-1.5 text-xs font-bold text-foreground">
            {resumeMaterial.type === "study"
              ? isAr
                ? "استئناف"
                : "Resume"
              : isAr
                ? "متابعة"
                : "Continue"}
          </span>
        </button>
      )}

      {/* 5. Unified Library */}
      <section className="space-y-3 pt-1">
        <div className="flex items-center justify-between gap-2">
          <h2 data-tutorial-id="hub-library" className="text-sm font-bold text-foreground">
            {currentFolder ? getFolderDisplayName(currentFolder, lang) : rootLabel}
          </h2>
          <button
            data-tutorial-id="hub-folder" type="button"
            onClick={() =>
              setFolderDialog({
                mode: "create",
                parentId: currentFolderId,
                value: "",
              })
            }
            className="inline-flex items-center gap-1 rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-xs font-semibold text-text-secondary transition-colors hover:text-foreground"
          >
            <FolderPlus className="h-3.5 w-3.5 text-accent-primary" />
            {isAr ? "مجلد جديد" : "New Folder"}
          </button>
        </div>

        {study.active&&!samples&&<button type="button" data-tutorial-id="hub-samples" className="rounded-xl border border-accent-primary px-4 py-3 text-sm text-accent-primary" onClick={()=>study.next()}>{study.text("shortcut")}</button>}
        {/* Empty Library Welcome State */}
        {!hasAnyLibraryItems && !currentFolder ? (
          <div className="rounded-2xl border border-border-subtle bg-surface px-5 py-10 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-border-subtle bg-background text-accent-primary">
              <BookOpen className="h-5 w-5" />
            </div>
            <h3 data-tutorial-id="hub-empty" className="mt-3 text-base font-bold text-foreground">
              {isAr
                ? "مكتبتك الدراسية تبدأ من هنا."
                : "Your study library starts here."}
            </h3>
            <p className="mx-auto mt-1 max-w-sm text-xs text-text-secondary">
              {isAr
                ? "نظّم محاضراتك وبنوك الأسئلة في مجلدات ذكية وتابع تقدمك طوال العام."
                : "Organize lectures and question banks in smart folders and track progress all year."}
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() =>
                  setImportModalState({
                    open: true,
                    step: "guide",
                    type: "study",
                  })
                }
                className="rounded-xl bg-accent-primary px-4 py-2.5 text-xs font-bold text-background"
              >
                {isAr ? "إنشاء من PDF" : "Create from PDF"}
              </button>
              <button
                type="button"
                onClick={() =>
                  setImportModalState({
                    open: true,
                    step: "import",
                    type: "study",
                  })
                }
                className="rounded-xl border border-border-subtle bg-background px-4 py-2.5 text-xs font-semibold text-foreground hover:bg-surface-elevated"
              >
                {isAr ? "استيراد JSON" : "Import JSON"}
              </button>
            </div>
            <button
              type="button"
              onClick={() => loadSamplePack("both")}
              className="mt-3 text-xs font-semibold text-text-muted underline hover:text-text-secondary"
            >
              {isAr ? "تجربة مادة نموذجية" : "Try a sample material"}
            </button>
          </div>
        ) : (
          <>
            {/* Compact Search + Type Filter + Filter/Sort Menu */}
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
              <div data-tutorial-id="hub-search" className="flex flex-1 items-center gap-2 rounded-xl border border-border-subtle bg-surface px-3 py-2">
                <Search className="h-3.5 w-3.5 shrink-0 text-text-muted" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={
                    isAr ? "ابحث في المجلدات والمواد..." : "Search folders and materials..."
                  }
                  className="min-w-0 flex-1 bg-transparent text-xs text-foreground placeholder:text-text-muted focus:outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    aria-label={isAr ? "مسح البحث" : "Clear search"}
                    className="text-text-muted hover:text-foreground"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div className="flex items-center justify-between gap-2">
                <div className="flex rounded-xl border border-border-subtle bg-surface p-0.5 text-xs font-semibold">
                  {(
                    [
                      { id: "all", label: isAr ? "الكل" : "All" },
                      { id: "study", label: isAr ? "المحاضرات" : "Study Notes" },
                      { id: "mcq", label: isAr ? "الأسئلة" : "MCQs" },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      data-tutorial-id={tab.id==="mcq"?"hub-questions":tab.id==="study"?"hub-lectures":undefined} onClick={() => study.active?study.next():setTypeFilter(tab.id)}
                      className={`whitespace-nowrap rounded-lg px-2.5 py-1.5 transition-colors ${
                        typeFilter === tab.id
                          ? "bg-accent-primary font-bold text-background"
                          : "text-text-secondary hover:text-foreground"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div className="relative" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    onClick={() => setFilterMenuOpen((v) => !v)}
                    aria-label={isAr ? "تصفية وترتيب" : "Filter and sort"}
                    className={`flex h-9 w-9 items-center justify-center rounded-xl border transition-colors ${
                      statusFilter !== "all" || sortOrder !== "recent"
                        ? "border-accent-primary bg-surface-elevated text-accent-primary"
                        : "border-border-subtle bg-surface text-text-secondary hover:text-foreground"
                    }`}
                  >
                    <SlidersHorizontal className="h-4 w-4" />
                  </button>

                  {filterMenuOpen && (
                    <div className="absolute end-0 top-11 z-40 w-52 space-y-3 rounded-xl border border-border-subtle bg-surface p-3 shadow-xl">
                      <div className="space-y-1">
                        <p className="text-xs font-bold uppercase tracking-wider text-text-muted">
                          {isAr ? "الحالة" : "Status"}
                        </p>
                        {(
                          [
                            { id: "all", label: isAr ? "الكل" : "All" },
                            {
                              id: "not_started",
                              label: isAr ? "لم تبدأ" : "Not Started",
                            },
                            {
                              id: "in_progress",
                              label: isAr ? "قيد المذاكرة" : "In Progress",
                            },
                            {
                              id: "completed",
                              label: isAr ? "مكتملة" : "Completed",
                            },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setStatusFilter(opt.id)}
                            className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-xs ${
                              statusFilter === opt.id
                                ? "bg-surface-elevated font-bold text-accent-primary"
                                : "text-text-secondary hover:text-foreground"
                            }`}
                          >
                            {opt.label}
                            {statusFilter === opt.id && (
                              <Check className="h-3 w-3" />
                            )}
                          </button>
                        ))}
                      </div>
                      <div className="space-y-1 border-t border-border-subtle pt-2">
                        <p className="text-xs font-bold uppercase tracking-wider text-text-muted">
                          {isAr ? "الترتيب" : "Sort"}
                        </p>
                        {(
                          [
                            { id: "recent", label: isAr ? "الأحدث" : "Recent" },
                            { id: "name", label: isAr ? "الاسم" : "Name" },
                            {
                              id: "progress",
                              label: isAr ? "التقدم" : "Progress",
                            },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setSortOrder(opt.id)}
                            className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-xs ${
                              sortOrder === opt.id
                                ? "bg-surface-elevated font-bold text-accent-primary"
                                : "text-text-secondary hover:text-foreground"
                            }`}
                          >
                            {opt.label}
                            {sortOrder === opt.id && (
                              <Check className="h-3 w-3" />
                            )}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Folder Grid */}
            {visibleFolders.length > 0 && typeFilter === "all" && statusFilter === "all" && (
              <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 lg:grid-cols-4">
                {visibleFolders.map((folder) => {
                  const st = treeStats.get(folder.id);
                  const name = getFolderDisplayName(folder, lang);
                  const menuKey = `folder:${folder.id}`;
                  const isMenuOpen = openMenuId === menuKey;

                  return (
                    <div
                      key={folder.id}
                      className="relative flex flex-col justify-between rounded-xl border border-border-subtle bg-surface p-3 transition-colors hover:border-accent-primary/40"
                    >
                      <div className="flex items-start justify-between gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setSearchQuery("");
                            setCurrentFolderId(folder.id);
                          }}
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-border-subtle bg-background text-accent-primary"
                          aria-label={name}
                        >
                          <Folder className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpenMenuId(isMenuOpen ? null : menuKey);
                          }}
                          aria-label={isAr ? "خيارات المجلد" : "Folder actions"}
                          className="flex h-7 w-7 items-center justify-center rounded-lg text-text-muted hover:bg-surface-elevated hover:text-foreground"
                        >
                          <MoreVertical className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery("");
                          setCurrentFolderId(folder.id);
                        }}
                        className="mt-2.5 text-start"
                      >
                        <p dir="auto" className="truncate text-xs font-bold text-foreground">
                          {name}
                        </p>
                        <p className="mt-0.5 truncate text-xs text-text-secondary">
                          {(st?.directSubfolders ?? 0) > 0
                            ? isAr
                              ? `${st!.directSubfolders} مجلد • ${st!.totalMaterials} مادة`
                              : `${st!.directSubfolders} folder${
                                  st!.directSubfolders === 1 ? "" : "s"
                                } • ${st!.totalMaterials} material${
                                  st!.totalMaterials === 1 ? "" : "s"
                                }`
                            : (st?.totalMaterials ?? 0) > 0
                              ? isAr
                                ? `${st!.totalMaterials} مادة`
                                : `${st!.totalMaterials} material${
                                    st!.totalMaterials === 1 ? "" : "s"
                                  }`
                              : isAr
                                ? "فارغ"
                                : "Empty"}
                        </p>

                        {st && st.progressPct !== null && (
                          <div className="mt-2 flex items-center gap-2">
                            <div className="h-1 flex-1 overflow-hidden rounded-full bg-border-subtle">
                              <div
                                className={`h-full rounded-full ${
                                  st.progressPct >= 100
                                    ? "bg-accent-positive"
                                    : "bg-accent-primary"
                                }`}
                                style={{ width: `${st.progressPct}%` }}
                              />
                            </div>
                            <span className="font-mono text-xs text-text-secondary">
                              {st.progressPct}%
                            </span>
                          </div>
                        )}
                      </button>

                      {/* Overflow Menu */}
                      {isMenuOpen && (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="absolute end-2 top-10 z-40 w-44 overflow-hidden rounded-xl border border-border-subtle bg-surface p-1 shadow-xl"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setOpenMenuId(null);
                              setCurrentFolderId(folder.id);
                            }}
                            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-xs text-foreground hover:bg-surface-elevated"
                          >
                            <Folder className="h-3.5 w-3.5 text-accent-primary" />
                            {isAr ? "فتح" : "Open"}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setOpenMenuId(null);
                              setFolderDialog({
                                mode: "rename",
                                folder,
                                value: getFolderDisplayName(folder, lang),
                              });
                            }}
                            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-xs text-foreground hover:bg-surface-elevated"
                          >
                            <Pencil className="h-3.5 w-3.5 text-text-secondary" />
                            {isAr ? "إعادة تسمية" : "Rename"}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setOpenMenuId(null);
                              setFolderDialog({
                                mode: "create",
                                parentId: folder.id,
                                value: "",
                              });
                            }}
                            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-xs text-foreground hover:bg-surface-elevated"
                          >
                            <FolderPlus className="h-3.5 w-3.5 text-text-secondary" />
                            {isAr ? "مجلد فرعي" : "Create Subfolder"}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setOpenMenuId(null);
                              setMoveDialog({
                                kind: "folder",
                                folder,
                                target: normalizeParentId(folder.parentId) ?? "root",
                              });
                            }}
                            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-xs text-foreground hover:bg-surface-elevated"
                          >
                            <FolderInput className="h-3.5 w-3.5 text-text-secondary" />
                            {isAr ? "نقل" : "Move"}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setOpenMenuId(null);
                              setDeleteFolderDialog(folder);
                            }}
                            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-xs text-danger hover:bg-surface-elevated"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            {isAr ? "حذف" : "Delete"}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Material List Rows */}
            {visibleFiles.length > 0 && (
              <div className="space-y-2">
                {visibleFiles.map((file) => {
                  const isStudy = file.type === "study";
                  const done = getFileCompletedCount(file);
                  const total = getFileTotalCount(file);
                  const pct = getFileProgressPct(file);
                  const status = getFileStatus(file);
                  const acc = getMcqAccuracyPct(file);
                  const inToday = todayIdSet.has(file.id);
                  const menuKey = `file:${file.id}`;
                  const isMenuOpen = openMenuId === menuKey;
                  const parentPath = getFolderBreadcrumbPath(
                    hubState.folders,
                    file.folderId,
                    lang,
                    rootLabel
                  );

                  return (
                    <div
                      key={file.id}
                      className="relative flex items-center gap-2 rounded-xl border border-border-subtle bg-surface px-3.5 py-3 transition-colors hover:border-accent-primary/40"
                    >
                      <button
                        type="button"
                        data-tutorial-id={samples?(file.type==="mcq"?"hub-quizCard":"hub-notesCard"):undefined} onClick={() => samples?study.next():openMaterial(file, false)}
                        className="flex min-w-0 flex-1 items-center gap-3 text-start"
                      >
                        <div
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border-subtle bg-background ${
                            status === "completed"
                              ? "text-accent-positive"
                              : "text-accent-primary"
                          }`}
                        >
                          {status === "completed" ? (
                            <CheckCircle2 className="h-4 w-4" />
                          ) : isStudy ? (
                            <BookOpen className="h-4 w-4" />
                          ) : (
                            <ListChecks className="h-4 w-4" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <p
                              dir="auto"
                              className="truncate text-sm font-bold text-foreground"
                            >
                              {file.title}
                            </p>
                            {inToday && (
                              <span className="shrink-0 rounded bg-accent-primary/15 px-1.5 py-0.5 text-xs font-bold text-accent-primary">
                                {isAr ? "اليوم" : "Today"}
                              </span>
                            )}
                            {file.sampleKey && (
                              <span className="shrink-0 rounded border border-border-subtle px-1.5 py-0.5 text-xs font-semibold text-text-muted">
                                {isAr ? "تجريبي" : "Sample"}
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 truncate text-xs text-text-secondary">
                            {isStudy
                              ? isAr
                                ? `المحاضرات • صفحة ${done} / ${total}`
                                : `Study Notes • Page ${done} / ${total}`
                              : isAr
                                ? `بنك الأسئلة • ${done} / ${total} سؤال`
                                : `MCQ Bank • ${done} / ${total} Questions`}
                            {acc !== null && status === "completed"
                              ? isAr
                                ? ` • دقة ${acc}%`
                                : ` • Accuracy ${acc}%`
                              : ""}
                          </p>
                          {(isSearching ||
                            (currentFolderId === null &&
                              (typeFilter !== "all" || statusFilter !== "all"))) && (
                            <p
                              dir="auto"
                              className="mt-0.5 truncate text-xs text-text-muted"
                            >
                              {parentPath}
                            </p>
                          )}
                          {total > 0 && status !== "completed" && (
                            <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-border-subtle">
                              <div
                                className="h-full rounded-full bg-accent-primary"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          )}
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setOpenMenuId(isMenuOpen ? null : menuKey);
                        }}
                        aria-label={isAr ? "خيارات المادة" : "Material actions"}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-text-muted hover:bg-surface-elevated hover:text-foreground"
                      >
                        <MoreVertical className="h-4 w-4" />
                      </button>

                      {isMenuOpen && (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="absolute end-2 top-11 z-40 w-52 overflow-hidden rounded-xl border border-border-subtle bg-surface p-1 shadow-xl"
                        >
                          <button
                            type="button"
                            onClick={() => openMaterial(file, false)}
                            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-xs text-foreground hover:bg-surface-elevated"
                          >
                            <Play className="h-3.5 w-3.5 text-accent-primary" />
                            {isAr ? "فتح / استئناف" : "Open / Resume"}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setOpenMenuId(null);
                              if (inToday) {
                                removeFromTodayStudy(file.id);
                              } else {
                                const res = addToTodayStudy(file.id);
                                if (res.planningPointsEarned > 0) {
                                  pushToast({
                                    focusPointsIcon: true,
                                    tone: "exp",
                                    title: isAr
                                      ? `+${res.planningPointsEarned} نقطة تركيز`
                                      : `+${res.planningPointsEarned} Focus Points`,
                                    description: isAr
                                      ? "تمت الإضافة لمذاكرة اليوم"
                                      : "Added to Today's Study",
                                  });
                                }
                              }
                            }}
                            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-xs text-foreground hover:bg-surface-elevated"
                          >
                            <Calendar className="h-3.5 w-3.5 text-accent-primary" />
                            {inToday
                              ? isAr
                                ? "إزالة من مذاكرة اليوم"
                                : "Remove from Today's Study"
                              : isAr
                                ? "إضافة إلى مذاكرة اليوم"
                                : "Add to Today's Study"}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setOpenMenuId(null);
                              setRenameFileDialog({ file, value: file.title });
                            }}
                            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-xs text-foreground hover:bg-surface-elevated"
                          >
                            <Pencil className="h-3.5 w-3.5 text-text-secondary" />
                            {isAr ? "إعادة تسمية" : "Rename"}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setOpenMenuId(null);
                              setMoveDialog({
                                kind: "file",
                                file,
                                target: normalizeParentId(file.folderId) ?? "root",
                              });
                            }}
                            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-xs text-foreground hover:bg-surface-elevated"
                          >
                            <FolderInput className="h-3.5 w-3.5 text-text-secondary" />
                            {isAr ? "نقل إلى مجلد" : "Move to Folder"}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleExport(file)}
                            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-xs text-foreground hover:bg-surface-elevated"
                          >
                            <Download className="h-3.5 w-3.5 text-text-secondary" />
                            {isAr ? "تصدير JSON" : "Export JSON"}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setOpenMenuId(null);
                              setResetFileDialog(file);
                            }}
                            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-xs text-text-secondary hover:bg-surface-elevated hover:text-foreground"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            {isAr ? "إعادة تعيين التقدم" : "Reset Progress"}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setOpenMenuId(null);
                              setDeleteFileDialog(file);
                            }}
                            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-xs text-danger hover:bg-surface-elevated"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            {isAr ? "حذف" : "Delete"}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Empty Folder / No Filter Results */}
            {visibleFolders.length === 0 && visibleFiles.length === 0 && (
              <div className="rounded-xl border border-border-subtle bg-surface px-4 py-8 text-center">
                <p className="text-xs font-semibold text-text-secondary">
                  {isSearching || typeFilter !== "all" || statusFilter !== "all"
                    ? isAr
                      ? "لا توجد نتائج مطابقة."
                      : "No matching folders or materials."
                    : isAr
                      ? "هذا المجلد فارغ حالياً."
                      : "This folder is empty."}
                </p>
              </div>
            )}
          </>
        )}
      </section>

      {/* AI Guide & Import Modal */}
      <ImportPromptModal
        guide={study.dialog?study:undefined} open={study.dialog||importModalState.open}
        initialStep={study.dialog?"guide":importModalState.step}
        initialType={study.dialog?(study.step==="mode"?"study":"mcq"):importModalState.type}
        contextualFolderId={currentFolderId ?? undefined}
        onClose={() => study.dialog?study.next():setImportModalState((p) => ({ ...p, open: false }))}
        onImported={handleImported}
      />

      {/* Reward Rules Info Modal */}
      {rewardInfoOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-background/92 p-4"
            role="dialog"
            aria-modal="true"
            onClick={(e) => {
              if (e.target === e.currentTarget) setRewardInfoOpen(false);
            }}
          >
            <div className="w-full max-w-md space-y-4 rounded-2xl border border-border-subtle bg-surface p-5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-foreground">
                  {isAr ? "قواعد مكافآت الدراسة" : "Study Rewards Guide"}
                </h3>
                <button
                  type="button"
                  onClick={() => setRewardInfoOpen(false)}
                  className="flex h-7 w-7 items-center justify-center rounded-lg border border-border-subtle bg-background text-text-secondary"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="space-y-2.5 text-xs leading-relaxed text-text-secondary">
                <div className="rounded-xl border border-border-subtle bg-background p-3">
                  <p className="font-bold text-foreground">
                    {isAr ? "التخطيط (حتى 20/يوم)" : "Planning (up to 20/day)"}
                  </p>
                  <p className="mt-0.5">
                    {isAr
                      ? "+10 عند إضافة مادة عادية (1–20 صفحة أو 1–40 سؤال) لمذاكرة اليوم، و+20 للمادة الكبيرة (21+ صفحة أو 41+ سؤال). الحفظ في المكتبة فقط = 0."
                      : "+10 when adding a normal material (1–20 pages or 1–40 MCQs) to Today's Study, +20 for large (21+ pages or 41+ MCQs). Library storage alone = 0."}
                  </p>
                </div>
                <div className="rounded-xl border border-border-subtle bg-background p-3">
                  <p className="font-bold text-foreground">
                    {isAr ? "الإنجاز (حتى 30/يوم)" : "Completion (up to 30/day)"}
                  </p>
                  <p className="mt-0.5">
                    {isAr
                      ? "+15 عند إكمال مادة عادية، و+30 للمادة الكبيرة. لا يشترط الجمع بين المحاضرات والأسئلة."
                      : "+15 for completing a normal material, +30 for large. Study Notes or MCQs alone qualify."}
                  </p>
                </div>
                <div className="rounded-xl border border-border-subtle bg-background p-3">
                  <p className="font-bold text-accent-primary">
                    {isAr
                      ? "مكافأة الاجتهاد (+10 مستقلة)"
                      : "Extra Effort Bonus (+10 independent)"}
                  </p>
                  <p className="mt-0.5">
                    {isAr
                      ? "+1 نقطة لكل 10 صفحات مكتملة أو 20 سؤال مكتمل (مستقلة عن الحد الأساسي 200، فيصبح الحد الأقصى 210/يوم)."
                      : "+1 pt per 10 completed pages or 20 MCQ questions (independent of the 200 base cap → 210 max/day)."}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setRewardInfoOpen(false)}
                className="w-full rounded-xl bg-accent-primary py-2 text-xs font-bold text-background"
              >
                {isAr ? "حسناً" : "Got it"}
              </button>
            </div>
          </div>,
          document.body
        )}

      {/* Yesterday Recovery Review Modal */}
      {recoveryReviewOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] flex items-end justify-center bg-background/92 sm:items-center sm:p-4"
            role="dialog"
            aria-modal="true"
            onClick={(e) => {
              if (e.target === e.currentTarget) setRecoveryReviewOpen(false);
            }}
          >
            <div className="flex max-h-[82dvh] w-full max-w-md flex-col overflow-hidden rounded-t-2xl border border-border-subtle bg-surface pb-[env(safe-area-inset-bottom)] sm:rounded-2xl sm:pb-0">
              <div className="flex items-center justify-between border-b border-border-subtle px-4 py-3">
                <h3 className="text-sm font-bold text-foreground">
                  {isAr ? "مواد الأمس غير المكتملة" : "Yesterday's Unfinished"}
                </h3>
                <button
                  type="button"
                  onClick={() => setRecoveryReviewOpen(false)}
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-border-subtle bg-background text-text-secondary"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-4">
                {yesterdayUnfinished.map((f) => {
                  const sel = selectedRecoveryIds.includes(f.id);
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() =>
                        setSelectedRecoveryIds((prev) =>
                          prev.includes(f.id)
                            ? prev.filter((x) => x !== f.id)
                            : [...prev, f.id]
                        )
                      }
                      className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-start ${
                        sel
                          ? "border-accent-primary bg-accent-primary/10"
                          : "border-border-subtle bg-background"
                      }`}
                    >
                      <div className="min-w-0">
                        <p dir="auto" className="truncate text-xs font-bold text-foreground">
                          {f.title}
                        </p>
                        <p className="text-xs text-text-secondary">
                          {getFileCompletedCount(f)} / {getFileTotalCount(f)}
                        </p>
                      </div>
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
                          sel
                            ? "border-accent-primary bg-accent-primary text-background"
                            : "border-border-subtle bg-surface"
                        }`}
                      >
                        {sel && <Check className="h-3.5 w-3.5" />}
                      </span>
                    </button>
                  );
                })}
                <p className="pt-1 text-xs text-text-muted">
                  {isAr
                    ? "استعادة المواد تحتفظ بتقدمك ولا تعيد صرف نقاط التخطيط السابقة."
                    : "Restoring preserves saved progress and does not repeat Planning points."}
                </p>
              </div>
              <div className="flex items-center justify-end gap-2 border-t border-border-subtle px-4 py-3">
                <button
                  type="button"
                  onClick={() => {
                    dismissYesterdayRecovery();
                    setRecoveryReviewOpen(false);
                  }}
                  className="rounded-xl border border-border-subtle bg-background px-3 py-2 text-xs font-semibold text-text-secondary"
                >
                  {isAr ? "تجاهل" : "Dismiss"}
                </button>
                <button
                  type="button"
                  disabled={selectedRecoveryIds.length === 0}
                  onClick={() => {
                    restoreYesterdayMaterials(selectedRecoveryIds);
                    setRecoveryReviewOpen(false);
                  }}
                  className="rounded-xl bg-accent-primary px-4 py-2 text-xs font-bold text-background disabled:opacity-40"
                >
                  {isAr
                    ? `إضافة (${selectedRecoveryIds.length})`
                    : `Add Selected (${selectedRecoveryIds.length})`}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Create / Rename Folder Modal */}
      {folderDialog &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-background/92 p-4"
            role="dialog"
            aria-modal="true"
            onClick={(e) => {
              if (e.target === e.currentTarget) setFolderDialog(null);
            }}
          >
            <div className="w-full max-w-sm space-y-4 rounded-2xl border border-border-subtle bg-surface p-5">
              <h3 className="text-sm font-bold text-foreground">
                {folderDialog.mode === "create"
                  ? isAr
                    ? "مجلد جديد"
                    : "New Folder"
                  : isAr
                    ? "إعادة تسمية المجلد"
                    : "Rename Folder"}
              </h3>
              <input
                type="text"
                autoFocus
                value={folderDialog.value}
                onChange={(e) =>
                  setFolderDialog({ ...folderDialog, value: e.target.value })
                }
                onKeyDown={(e) => {
                  if (e.key === "Enter" && folderDialog.value.trim()) {
                    if (folderDialog.mode === "create") {
                      createFolder(folderDialog.value, folderDialog.parentId);
                    } else if (folderDialog.folder) {
                      renameFolder(folderDialog.folder.id, folderDialog.value);
                    }
                    setFolderDialog(null);
                  }
                }}
                placeholder={isAr ? "اسم المجلد..." : "Folder name..."}
                className="w-full rounded-xl border border-border-subtle bg-background px-3 py-2.5 text-sm text-foreground placeholder:text-text-muted focus:border-accent-primary focus:outline-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setFolderDialog(null)}
                  className="rounded-xl border border-border-subtle bg-background px-4 py-2 text-xs font-semibold text-text-secondary"
                >
                  {isAr ? "إلغاء" : "Cancel"}
                </button>
                <button
                  type="button"
                  disabled={!folderDialog.value.trim()}
                  onClick={() => {
                    if (folderDialog.mode === "create") {
                      createFolder(folderDialog.value, folderDialog.parentId);
                    } else if (folderDialog.folder) {
                      renameFolder(folderDialog.folder.id, folderDialog.value);
                    }
                    setFolderDialog(null);
                  }}
                  className="rounded-xl bg-accent-primary px-4 py-2 text-xs font-bold text-background disabled:opacity-40"
                >
                  {folderDialog.mode === "create"
                    ? isAr
                      ? "إنشاء"
                      : "Create"
                    : isAr
                      ? "حفظ"
                      : "Save"}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Rename Material Modal */}
      {renameFileDialog &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-background/92 p-4"
            role="dialog"
            aria-modal="true"
            onClick={(e) => {
              if (e.target === e.currentTarget) setRenameFileDialog(null);
            }}
          >
            <div className="w-full max-w-sm space-y-4 rounded-2xl border border-border-subtle bg-surface p-5">
              <h3 className="text-sm font-bold text-foreground">
                {isAr ? "إعادة تسمية المادة" : "Rename Material"}
              </h3>
              <input
                type="text"
                autoFocus
                dir="auto"
                value={renameFileDialog.value}
                onChange={(e) =>
                  setRenameFileDialog({
                    ...renameFileDialog,
                    value: e.target.value,
                  })
                }
                className="w-full rounded-xl border border-border-subtle bg-background px-3 py-2.5 text-sm text-foreground focus:border-accent-primary focus:outline-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRenameFileDialog(null)}
                  className="rounded-xl border border-border-subtle bg-background px-4 py-2 text-xs font-semibold text-text-secondary"
                >
                  {isAr ? "إلغاء" : "Cancel"}
                </button>
                <button
                  type="button"
                  disabled={!renameFileDialog.value.trim()}
                  onClick={() => {
                    renameFile(renameFileDialog.file.id, renameFileDialog.value);
                    setRenameFileDialog(null);
                  }}
                  className="rounded-xl bg-accent-primary px-4 py-2 text-xs font-bold text-background disabled:opacity-40"
                >
                  {isAr ? "حفظ" : "Save"}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Move Folder / Material Modal */}
      {moveDialog &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-background/92 p-4"
            role="dialog"
            aria-modal="true"
            onClick={(e) => {
              if (e.target === e.currentTarget) setMoveDialog(null);
            }}
          >
            <div className="w-full max-w-sm space-y-4 rounded-2xl border border-border-subtle bg-surface p-5">
              <h3 className="text-sm font-bold text-foreground">
                {moveDialog.kind === "folder"
                  ? isAr
                    ? "نقل المجلد"
                    : "Move Folder"
                  : isAr
                    ? "نقل المادة"
                    : "Move Material"}
              </h3>
              <select
                value={moveDialog.target}
                onChange={(e) =>
                  setMoveDialog({ ...moveDialog, target: e.target.value })
                }
                className="w-full rounded-xl border border-border-subtle bg-background px-3 py-2.5 text-xs text-foreground focus:border-accent-primary focus:outline-none"
              >
                <option value="root">{rootLabel}</option>
                {moveTargetOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {"— ".repeat(opt.depth)}
                    {opt.label}
                  </option>
                ))}
              </select>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setMoveDialog(null)}
                  className="rounded-xl border border-border-subtle bg-background px-4 py-2 text-xs font-semibold text-text-secondary"
                >
                  {isAr ? "إلغاء" : "Cancel"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const dest =
                      moveDialog.target === "root" ? null : moveDialog.target;
                    if (moveDialog.kind === "folder") {
                      if (canMoveFolder(hubState.folders, moveDialog.folder.id, dest)) {
                        moveFolder(moveDialog.folder.id, dest);
                      }
                    } else {
                      moveFile(moveDialog.file.id, dest);
                    }
                    setMoveDialog(null);
                  }}
                  className="rounded-xl bg-accent-primary px-4 py-2 text-xs font-bold text-background"
                >
                  {isAr ? "نقل" : "Move"}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Delete Folder Confirmation (Safe Move-to-Parent vs Delete All) */}
      {deleteFolderDialog &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-background/92 p-4"
            role="dialog"
            aria-modal="true"
            onClick={(e) => {
              if (e.target === e.currentTarget) setDeleteFolderDialog(null);
            }}
          >
            <div className="w-full max-w-sm space-y-4 rounded-2xl border border-border-subtle bg-surface p-5">
              <h3 className="text-sm font-bold text-foreground">
                {isAr
                  ? `حذف "${getFolderDisplayName(deleteFolderDialog, lang)}"؟`
                  : `Delete "${getFolderDisplayName(deleteFolderDialog, lang)}"?`}
              </h3>
              <p className="text-xs leading-relaxed text-text-secondary">
                {(() => {
                  const st = treeStats.get(deleteFolderDialog.id);
                  const mat = st?.totalMaterials ?? 0;
                  const sub = st?.totalSubfolders ?? 0;
                  if (mat === 0 && sub === 0) {
                    return isAr
                      ? "هذا المجلد فارغ."
                      : "This folder is empty.";
                  }
                  return isAr
                    ? `يحتوي على ${sub} مجلد فرعي و${mat} مادة. يمكنك نقل المحتويات للمجلد الأب بأمان أو حذف الكل نهائياً.`
                    : `Contains ${sub} subfolder(s) and ${mat} material(s). Safely move contents to parent or delete everything.`;
                })()}
              </p>
              <div className="flex flex-col gap-2">
                {((treeStats.get(deleteFolderDialog.id)?.totalMaterials ?? 0) > 0 ||
                  (treeStats.get(deleteFolderDialog.id)?.totalSubfolders ?? 0) >
                    0) && (
                  <button
                    type="button"
                    onClick={() => {
                      deleteFolder(deleteFolderDialog.id, "move_to_parent");
                      setDeleteFolderDialog(null);
                    }}
                    className="w-full rounded-xl bg-accent-primary py-2.5 text-xs font-bold text-background"
                  >
                    {isAr
                      ? "حذف المجلد ونقل المحتويات للأب"
                      : "Delete Folder & Move Contents Up"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    deleteFolder(deleteFolderDialog.id, "delete_all");
                    setDeleteFolderDialog(null);
                  }}
                  className="w-full rounded-xl border border-danger/40 bg-danger/10 py-2.5 text-xs font-bold text-danger"
                >
                  {isAr ? "حذف المجلد وكل محتوياته" : "Delete Folder & All Contents"}
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteFolderDialog(null)}
                  className="w-full rounded-xl py-2 text-xs font-semibold text-text-secondary"
                >
                  {isAr ? "إلغاء" : "Cancel"}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Delete Material Confirmation */}
      {deleteFileDialog &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-background/92 p-4"
            role="dialog"
            aria-modal="true"
            onClick={(e) => {
              if (e.target === e.currentTarget) setDeleteFileDialog(null);
            }}
          >
            <div className="w-full max-w-sm space-y-4 rounded-2xl border border-border-subtle bg-surface p-5">
              <h3 className="text-sm font-bold text-foreground">
                {isAr ? "حذف المادة؟" : "Delete Material?"}
              </h3>
              <p dir="auto" className="text-xs text-text-secondary">
                {deleteFileDialog.title}
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDeleteFileDialog(null)}
                  className="rounded-xl border border-border-subtle bg-background px-4 py-2 text-xs font-semibold text-text-secondary"
                >
                  {isAr ? "إلغاء" : "Cancel"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    deleteFile(deleteFileDialog.id);
                    setDeleteFileDialog(null);
                  }}
                  className="rounded-xl bg-danger px-4 py-2 text-xs font-bold text-foreground"
                >
                  {isAr ? "حذف" : "Delete"}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Reset Progress Confirmation */}
      {resetFileDialog &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-background/92 p-4"
            role="dialog"
            aria-modal="true"
            onClick={(e) => {
              if (e.target === e.currentTarget) setResetFileDialog(null);
            }}
          >
            <div className="w-full max-w-sm space-y-4 rounded-2xl border border-border-subtle bg-surface p-5">
              <h3 className="text-sm font-bold text-foreground">
                {isAr ? "إعادة تعيين التقدم؟" : "Reset Progress?"}
              </h3>
              <p className="text-xs leading-relaxed text-text-secondary">
                {isAr
                  ? "سيتم مسح الصفحات المكتملة أو الإجابات للبدء من جديد. نقاط التركيز المكتسبة سابقاً تبقى محفوظة ولا تتكرر."
                  : "Clears completed pages or answers so you can review fresh. Previously earned Focus Points stay safe and will not repeat."}
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setResetFileDialog(null)}
                  className="rounded-xl border border-border-subtle bg-background px-4 py-2 text-xs font-semibold text-text-secondary"
                >
                  {isAr ? "إلغاء" : "Cancel"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    resetFileProgress(resetFileDialog.id);
                    setResetFileDialog(null);
                  }}
                  className="rounded-xl bg-accent-primary px-4 py-2 text-xs font-bold text-background"
                >
                  {isAr ? "إعادة تعيين" : "Reset"}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
