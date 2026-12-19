"use client";

import { useMemo, useState, type FormEvent } from "react";
import {
  Archive,
  BookOpen,
  CalendarCheck,
  Check,
  CheckCircle2,
  Folder,
  FolderOpen,
  FolderPlus,
  ListChecks,
  PackagePlus,
  Pencil,
  Plus,
  Sparkles,
  Star,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { ImportPromptModal } from "@/components/study/ImportPromptModal";
import { McqViewer } from "@/components/study/McqViewer";
import { StudyMaterialViewer } from "@/components/study/StudyMaterialViewer";
import { STUDY_STAR_EXP } from "@/lib/rpg-engine";
import { useGameStore } from "@/store/useGameStore";
import { useStudyHub } from "@/store/useStudyHubStore";
import type { NavView } from "@/types/game";
import type { StudyFileRecord, StudySection } from "@/types/study";

interface StudyHubViewProps {
  onNavigate?: (view: NavView) => void;
}

const STAR_TIERS: Array<{ star: 1 | 2 | 3 | 4 | 5; range: string }> = [
  { star: 1, range: "1–24%" },
  { star: 2, range: "25–49%" },
  { star: 3, range: "50–74%" },
  { star: 4, range: "75–99%" },
  { star: 5, range: "100%" },
];

export function StudyHubView({ onNavigate }: StudyHubViewProps) {
  void onNavigate;
  const { state, todayKey } = useGameStore();
  const {
    hubState,
    isHubHydrated,
    todayProgress,
    earnedTodayStars,
    createFolder,
    renameFolder,
    deleteFolder,
    deleteFile,
    toggleFileTodayTarget,
    loadSamplePack,
  } = useStudyHub();

  const [section, setSection] = useState<StudySection>("mcq");
  const [folderFilter, setFolderFilter] = useState<string>("all");
  const [activeFileId, setActiveFileId] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [modalTab, setModalTab] = useState<"import" | "prompts">("import");

  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [confirmDeleteFolderId, setConfirmDeleteFolderId] = useState<
    string | null
  >(null);
  const [confirmDeleteFileId, setConfirmDeleteFileId] = useState<string | null>(
    null
  );

  const sectionFolders = useMemo(
    () => hubState.folders.filter((f) => f.section === section),
    [hubState.folders, section]
  );

  const sectionFiles = useMemo(
    () => hubState.files.filter((f) => f.type === section),
    [hubState.files, section]
  );

  const folderFileCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const file of sectionFiles) {
      counts[file.folderId] = (counts[file.folderId] ?? 0) + 1;
    }
    return counts;
  }, [sectionFiles]);

  const todaySectionCount = useMemo(
    () => sectionFiles.filter((f) => f.targetDate === todayKey).length,
    [sectionFiles, todayKey]
  );

  const visibleFiles = useMemo(() => {
    if (folderFilter === "all") return sectionFiles;
    if (folderFilter === "today") {
      return sectionFiles.filter((f) => f.targetDate === todayKey);
    }
    return sectionFiles.filter((f) => f.folderId === folderFilter);
  }, [sectionFiles, folderFilter, todayKey]);

  const activeFile = useMemo<StudyFileRecord | null>(() => {
    if (!activeFileId) return null;
    return hubState.files.find((f) => f.id === activeFileId) ?? null;
  }, [hubState.files, activeFileId]);

  const displayStars = Math.max(earnedTodayStars, todayProgress.computedStars);
  const earnedExp = STUDY_STAR_EXP[earnedTodayStars] ?? 0;

  const folderNameMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const f of hubState.folders) {
      map[f.id] = f.name;
    }
    return map;
  }, [hubState.folders]);

  const handleSwitchSection = (nextSection: StudySection) => {
    setSection(nextSection);
    setFolderFilter("all");
    setCreatingFolder(false);
    setRenamingFolderId(null);
    setConfirmDeleteFolderId(null);
  };

  const handleCreateFolderSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    const created = createFolder(section, newFolderName);
    if (created) {
      setFolderFilter(created.id);
    }
    setNewFolderName("");
    setCreatingFolder(false);
  };

  const handleRenameSubmit = (folderId: string) => {
    if (renameDraft.trim()) {
      renameFolder(folderId, renameDraft);
    }
    setRenamingFolderId(null);
    setRenameDraft("");
  };

  const openModal = (tab: "import" | "prompts") => {
    setModalTab(tab);
    setModalOpen(true);
  };

  // Active Viewer Mode
  if (activeFile) {
    if (activeFile.type === "mcq") {
      return (
        <McqViewer
          file={activeFile}
          todayKey={todayKey}
          onBack={() => setActiveFileId(null)}
        />
      );
    }
    return (
      <StudyMaterialViewer
        file={activeFile}
        todayKey={todayKey}
        onBack={() => setActiveFileId(null)}
      />
    );
  }

  return (
    <div className="space-y-5 animate-float-in">
      {/* Top Progress & Live 0-5 Stars Card */}
      <section className="rpg-panel relative overflow-hidden rounded-2xl p-5 sm:p-6">
        <div className="pointer-events-none absolute -right-12 -top-12 h-52 w-52 rounded-full bg-amber-400/10 blur-3xl" />

        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-500/10 px-3 py-1 font-mono text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                <Sparkles className="h-3.5 w-3.5" />
                Study Hub • Live Sync
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-900/80 px-2.5 py-1 font-mono text-[11px] text-slate-300">
                <Star className="h-3 w-3 fill-amber-300 text-amber-300" />
                Streak: {state.streaks.studyHub.current}d
              </span>
            </div>
            <h1 className="mt-2.5 text-2xl font-extrabold tracking-tight text-slate-100 sm:text-3xl">
              Study Hub
            </h1>
            <p className="mt-1 max-w-xl text-xs text-slate-400 sm:text-sm">
              Complete MCQs and Study Pages assigned to{" "}
              <strong className="text-amber-200">Today&apos;s Target</strong> (
              <span className="font-mono">{todayKey || "----"}</span>) to earn
              0–5★ automatically toward your 100/day General EXP cap.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={loadSamplePack}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/45 bg-emerald-500/10 px-3.5 py-2 text-xs font-bold text-emerald-200 transition hover:bg-emerald-500/20"
            >
              <PackagePlus className="h-4 w-4" />
              Load Sample Today&apos;s Pack
            </button>
            <button
              type="button"
              onClick={() => openModal("import")}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-sky-400 to-cyan-300 px-4 py-2 text-xs font-bold text-slate-950 shadow-[0_0_20px_-4px_rgba(56,189,248,0.6)] transition hover:from-sky-300 hover:to-cyan-200"
            >
              <Upload className="h-4 w-4" />
              Import / Adjust Prompt
            </button>
          </div>
        </div>

        {/* Today's Completion Bar + 5-Star Meter */}
        <div className="mt-5 rounded-2xl border border-amber-400/30 bg-slate-950/70 p-4 sm:p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
                Today&apos;s Study Progress
              </span>
              <span className="font-mono text-xs text-slate-400">
                {todayProgress.completedItems} / {todayProgress.totalItems}{" "}
                items
                {todayProgress.totalItems > 0 && (
                  <span className="text-slate-500">
                    {" "}
                    ({todayProgress.completedQuestions}/
                    {todayProgress.totalQuestions} MCQs •{" "}
                    {todayProgress.completedPages}/{todayProgress.totalPages}{" "}
                    Pages)
                  </span>
                )}
              </span>
            </div>

            <div className="flex items-center gap-3 font-mono">
              <span className="text-xs text-amber-200">
                Earned: <strong>+{earnedExp} Gen</strong>{" "}
                <span className="text-purple-300">(+{earnedExp * 2} SZN)</span>
              </span>
              <span className="rounded-lg border border-sky-400/40 bg-sky-500/10 px-2 py-0.5 text-sm font-extrabold text-sky-300">
                {todayProgress.percent}%
              </span>
            </div>
          </div>

          <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-slate-800/90">
            <div
              className="h-full rounded-full bg-gradient-to-r from-sky-500 via-purple-400 to-amber-300 transition-all duration-500"
              style={{ width: `${todayProgress.percent}%` }}
            />
          </div>

          {/* 5 Glowing Star Tiers */}
          <div className="mt-4 grid grid-cols-5 gap-2 sm:gap-3">
            {STAR_TIERS.map(({ star, range }) => {
              const earned = earnedTodayStars >= star;
              const projected = !earned && displayStars >= star;
              return (
                <div
                  key={star}
                  className={`flex flex-col items-center justify-center rounded-xl border px-1.5 py-2.5 text-center transition-all sm:px-3 ${
                    earned
                      ? "border-amber-400/70 bg-amber-500/15 shadow-[0_0_20px_-6px_rgba(251,191,36,0.6)]"
                      : projected
                      ? "border-amber-400/40 bg-amber-500/5"
                      : "border-slate-800 bg-slate-900/55"
                  }`}
                >
                  <Star
                    className={`h-5 w-5 sm:h-6 sm:w-6 ${
                      earned
                        ? "fill-amber-300 text-amber-300 drop-shadow-[0_0_8px_rgba(251,191,36,0.7)]"
                        : "text-slate-600"
                    }`}
                  />
                  <span
                    className={`mt-1 font-mono text-[11px] font-bold sm:text-xs ${
                      earned ? "text-amber-200" : "text-slate-400"
                    }`}
                  >
                    {star}★ +{STUDY_STAR_EXP[star]}
                  </span>
                  <span className="hidden font-mono text-[9px] text-slate-500 sm:inline">
                    {range}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Main Section Tabs + Folder Manager + Files */}
      <section className="rpg-panel rounded-2xl p-5 sm:p-6">
        {/* Two Main Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-4">
          <div className="inline-flex rounded-xl border border-slate-700/80 bg-slate-950/75 p-1">
            <button
              type="button"
              onClick={() => handleSwitchSection("mcq")}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition sm:text-sm ${
                section === "mcq"
                  ? "bg-sky-500/20 text-sky-200 ring-1 ring-sky-400/50"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <ListChecks className="h-4 w-4" />
              MCQs Hub
              <span className="rounded-full bg-slate-900/90 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                {hubState.files.filter((f) => f.type === "mcq").length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => handleSwitchSection("study")}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition sm:text-sm ${
                section === "study"
                  ? "bg-purple-500/20 text-purple-200 ring-1 ring-purple-400/50"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <BookOpen className="h-4 w-4" />
              Study Material Hub
              <span className="rounded-full bg-slate-900/90 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                {hubState.files.filter((f) => f.type === "study").length}
              </span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setCreatingFolder((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-900/80 px-3 py-2 text-xs font-semibold text-slate-200 transition hover:border-sky-400/50 hover:text-sky-200"
          >
            <FolderPlus className="h-4 w-4" />
            New Folder
          </button>
        </div>

        {/* Inline New Folder Form */}
        {creatingFolder && (
          <form
            onSubmit={handleCreateFolderSubmit}
            className="mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-sky-400/35 bg-sky-500/5 p-3"
          >
            <Folder className="h-4 w-4 text-sky-400" />
            <input
              autoFocus
              type="text"
              value={newFolderName}
              maxLength={40}
              onChange={(e) => setNewFolderName(e.target.value)}
              placeholder={`New ${
                section === "mcq" ? "MCQs" : "Study"
              } folder name (e.g. Part 2, Cardiology)...`}
              className="min-w-48 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-100 outline-none focus:border-sky-400"
            />
            <button
              type="submit"
              disabled={!newFolderName.trim()}
              className="inline-flex items-center gap-1 rounded-lg bg-sky-500/20 px-3 py-1.5 text-xs font-bold text-sky-200 ring-1 ring-sky-400/40 hover:bg-sky-500/30 disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" />
              Create
            </button>
            <button
              type="button"
              onClick={() => {
                setCreatingFolder(false);
                setNewFolderName("");
              }}
              className="rounded-lg bg-slate-800 px-2.5 py-1.5 text-xs text-slate-400 hover:text-slate-200"
            >
              Cancel
            </button>
          </form>
        )}

        {/* Folder Filter Bar */}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setFolderFilter("all")}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
              folderFilter === "all"
                ? "border-sky-400/55 bg-sky-500/15 text-sky-200"
                : "border-slate-800 bg-slate-950/60 text-slate-400 hover:border-slate-600 hover:text-slate-200"
            }`}
          >
            <FolderOpen className="h-3.5 w-3.5" />
            All ({sectionFiles.length})
          </button>

          <button
            type="button"
            onClick={() => setFolderFilter("today")}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
              folderFilter === "today"
                ? "border-amber-400/60 bg-amber-500/15 text-amber-200"
                : "border-slate-800 bg-slate-950/60 text-slate-400 hover:border-amber-400/40 hover:text-amber-200"
            }`}
          >
            <CalendarCheck className="h-3.5 w-3.5" />
            Today&apos;s Targets ({todaySectionCount})
          </button>

          {sectionFolders.map((folder) => {
            const active = folderFilter === folder.id;
            const isRenaming = renamingFolderId === folder.id;
            const isConfirmingDelete = confirmDeleteFolderId === folder.id;
            const count = folderFileCounts[folder.id] ?? 0;

            if (isRenaming) {
              return (
                <div
                  key={folder.id}
                  className="inline-flex items-center gap-1 rounded-xl border border-sky-400/60 bg-slate-950 px-2 py-1"
                >
                  <input
                    autoFocus
                    type="text"
                    value={renameDraft}
                    maxLength={40}
                    onChange={(e) => setRenameDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") handleRenameSubmit(folder.id);
                      if (e.key === "Escape") setRenamingFolderId(null);
                    }}
                    className="w-28 bg-transparent text-xs text-slate-100 outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => handleRenameSubmit(folder.id)}
                    aria-label="Save folder name"
                    className="rounded p-0.5 text-emerald-300 hover:bg-emerald-500/15"
                  >
                    <Check className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setRenamingFolderId(null)}
                    aria-label="Cancel rename"
                    className="rounded p-0.5 text-slate-400 hover:bg-slate-800"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            }

            if (isConfirmingDelete) {
              return (
                <div
                  key={folder.id}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/60 bg-rose-950/40 px-2.5 py-1 text-xs"
                >
                  <span className="text-rose-200">
                    Delete &quot;{folder.name}&quot;?
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      deleteFolder(folder.id);
                      if (folderFilter === folder.id) setFolderFilter("all");
                      setConfirmDeleteFolderId(null);
                    }}
                    className="rounded bg-rose-500/30 px-1.5 py-0.5 font-bold text-rose-100 hover:bg-rose-500/50"
                  >
                    Yes
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteFolderId(null)}
                    className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-300 hover:bg-slate-700"
                  >
                    No
                  </button>
                </div>
              );
            }

            return (
              <div
                key={folder.id}
                className={`group inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 text-xs font-semibold transition ${
                  active
                    ? "border-purple-400/55 bg-purple-500/15 text-purple-200"
                    : "border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-600"
                }`}
              >
                <button
                  type="button"
                  onClick={() => setFolderFilter(folder.id)}
                  className="inline-flex items-center gap-1.5 py-0.5"
                >
                  <Folder className="h-3.5 w-3.5 opacity-80" />
                  <span>{folder.name}</span>
                  <span className="font-mono text-[10px] opacity-65">
                    ({count})
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRenamingFolderId(folder.id);
                    setRenameDraft(folder.name);
                  }}
                  title={`Rename ${folder.name}`}
                  aria-label={`Rename folder ${folder.name}`}
                  className="rounded p-1 text-slate-500 transition hover:bg-slate-800 hover:text-sky-300"
                >
                  <Pencil className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteFolderId(folder.id)}
                  title={`Delete ${folder.name}`}
                  aria-label={`Delete folder ${folder.name}`}
                  className="rounded p-1 text-slate-500 transition hover:bg-rose-500/15 hover:text-rose-300"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            );
          })}
        </div>

        {/* File Grid / Empty State */}
        {!isHubHydrated ? (
          <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div className="h-44 animate-pulse rounded-xl border border-slate-800 bg-slate-900/50" />
            <div className="h-44 animate-pulse rounded-xl border border-slate-800 bg-slate-900/50" />
          </div>
        ) : visibleFiles.length === 0 ? (
          <div className="mt-6 flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-700/80 bg-slate-950/40 px-5 py-12 text-center">
            {section === "mcq" ? (
              <ListChecks className="h-10 w-10 text-slate-600" />
            ) : (
              <BookOpen className="h-10 w-10 text-slate-600" />
            )}
            <h3 className="mt-3 text-base font-bold text-slate-200">
              {sectionFiles.length === 0
                ? `No ${
                    section === "mcq" ? "MCQ packs" : "Study Material"
                  } imported yet`
                : "No files match this filter"}
            </h3>
            <p className="mt-1 max-w-md text-xs text-slate-400">
              {sectionFiles.length === 0
                ? "Load the Sample Today's Pack to test the full 0★ → 5★ flow immediately, or copy an AI Adjust Prompt to convert your own PDF."
                : "Switch back to 'All' or import a new pack into this folder."}
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2.5">
              <button
                type="button"
                onClick={loadSamplePack}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/50 bg-emerald-500/15 px-4 py-2 text-xs font-bold text-emerald-200 transition hover:bg-emerald-500/25"
              >
                <PackagePlus className="h-4 w-4" />
                Load Sample Today&apos;s Pack
              </button>
              <button
                type="button"
                onClick={() => openModal("prompts")}
                className="inline-flex items-center gap-1.5 rounded-xl border border-purple-400/45 bg-purple-500/15 px-4 py-2 text-xs font-bold text-purple-200 transition hover:bg-purple-500/25"
              >
                <Sparkles className="h-4 w-4" />
                Copy Adjust Prompt
              </button>
              <button
                type="button"
                onClick={() => openModal("import")}
                className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500/20 px-4 py-2 text-xs font-bold text-sky-200 ring-1 ring-sky-400/45 transition hover:bg-sky-500/30"
              >
                <Upload className="h-4 w-4" />
                Import JSON
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {visibleFiles.map((file) => {
              const isToday = file.targetDate === todayKey;
              const folderLabel = folderNameMap[file.folderId] ?? "General";
              const isConfirmingDel = confirmDeleteFileId === file.id;

              let completed = 0;
              let total = 0;
              let extraStat = "";
              if (file.type === "mcq") {
                total = file.questions.length;
                let correct = 0;
                for (const q of file.questions) {
                  const ans = file.attempts[q.id];
                  if (ans !== undefined) {
                    completed += 1;
                    if (ans === q.correctIndex) correct += 1;
                  }
                }
                if (completed > 0) {
                  extraStat = `${Math.round(
                    (correct / completed) * 100
                  )}% acc`;
                }
              } else {
                total = file.pages.length;
                const validIds = new Set(file.pages.map((p) => p.id));
                completed = file.completedPageIds.filter((id) =>
                  validIds.has(id)
                ).length;
              }
              const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
              const fullyDone = total > 0 && completed >= total;

              return (
                <article
                  key={file.id}
                  className={`group flex flex-col justify-between rounded-2xl border p-4 transition hover:-translate-y-0.5 ${
                    isToday
                      ? "border-amber-400/45 bg-gradient-to-b from-slate-900/90 to-slate-950/90 shadow-[0_0_24px_-12px_rgba(251,191,36,0.45)]"
                      : "border-slate-700/70 bg-slate-950/60 hover:border-slate-500"
                  }`}
                >
                  <div>
                    {/* Meta badges */}
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-400">
                        <Folder className="h-3 w-3" />
                        {folderLabel}
                      </span>

                      <button
                        type="button"
                        onClick={() => toggleFileTodayTarget(file.id)}
                        title={
                          isToday
                            ? "Click to archive out of Today's Target"
                            : "Click to assign to Today's Target"
                        }
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold transition ${
                          isToday
                            ? "border-amber-400/60 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25"
                            : "border-slate-700 bg-slate-900 text-slate-400 hover:border-amber-400/45 hover:text-amber-200"
                        }`}
                      >
                        {isToday ? (
                          <>
                            <CalendarCheck className="h-3 w-3" />
                            Today
                          </>
                        ) : (
                          <>
                            <Archive className="h-3 w-3" />
                            Archived
                          </>
                        )}
                      </button>
                    </div>

                    {/* Title & Subtitle */}
                    <h3 className="mt-3 text-base font-extrabold leading-snug text-slate-100">
                      {file.title}
                    </h3>
                    {file.subtitle && (
                      <p className="mt-0.5 line-clamp-2 text-xs text-slate-400">
                        {file.subtitle}
                      </p>
                    )}

                    {/* Progress */}
                    <div className="mt-4">
                      <div className="flex items-center justify-between font-mono text-[11px]">
                        <span
                          className={
                            fullyDone
                              ? "inline-flex items-center gap-1 font-bold text-emerald-300"
                              : "text-slate-300"
                          }
                        >
                          {fullyDone && <CheckCircle2 className="h-3.5 w-3.5" />}
                          {completed}/{total}{" "}
                          {file.type === "mcq" ? "answered" : "pages"}
                        </span>
                        <span className="text-slate-400">
                          {extraStat ? `${extraStat} • ` : ""}
                          {pct}%
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-800">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            fullyDone
                              ? "bg-emerald-400"
                              : file.type === "mcq"
                              ? "bg-gradient-to-r from-sky-500 to-cyan-300"
                              : "bg-gradient-to-r from-purple-500 to-fuchsia-300"
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Card Actions */}
                  <div className="mt-4 flex items-center gap-2 border-t border-slate-800/80 pt-3">
                    <button
                      type="button"
                      onClick={() => setActiveFileId(file.id)}
                      className={`flex-1 rounded-xl px-3 py-2 text-xs font-bold transition ${
                        file.type === "mcq"
                          ? "bg-sky-500/20 text-sky-200 ring-1 ring-sky-400/40 hover:bg-sky-500/30"
                          : "bg-purple-500/20 text-purple-200 ring-1 ring-purple-400/40 hover:bg-purple-500/30"
                      }`}
                    >
                      {file.type === "mcq" ? "Open MCQ Pack" : "Open Notes"}
                    </button>

                    {isConfirmingDel ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            deleteFile(file.id);
                            setConfirmDeleteFileId(null);
                          }}
                          className="rounded-lg bg-rose-500/25 px-2 py-2 text-[10px] font-bold text-rose-100 ring-1 ring-rose-500/50"
                        >
                          Del
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteFileId(null)}
                          className="rounded-lg bg-slate-800 px-2 py-2 text-[10px] text-slate-300"
                        >
                          No
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteFileId(file.id)}
                        aria-label={`Delete ${file.title}`}
                        className="rounded-xl border border-slate-800 bg-slate-900/80 p-2 text-slate-500 transition hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-300"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Import / Adjust Prompt Modal */}
      {modalOpen && (
        <ImportPromptModal
          isOpen={modalOpen}
          initialTab={modalTab}
          defaultSection={section}
          defaultFolderId={
            folderFilter !== "all" && folderFilter !== "today"
              ? folderFilter
              : sectionFolders[0]?.id ?? null
          }
          onClose={() => setModalOpen(false)}
          onImported={(file) => {
            setSection(file.type);
            setFolderFilter(file.folderId);
          }}
        />
      )}
    </div>
  );
}
