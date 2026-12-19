"use client";

import {
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from "react";
import { createPortal } from "react-dom";
import {
  AlertCircle,
  BookOpen,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  FileJson,
  FolderPlus,
  ListChecks,
  Upload,
  X,
} from "lucide-react";
import {
  MCQ_ADJUST_PROMPT,
  STUDY_MATERIAL_ADJUST_PROMPT,
} from "@/lib/study-prompts";
import { parseAndValidateStudyJson } from "@/lib/study-validation";
import { useGameStore } from "@/store/useGameStore";
import { useLanguage } from "@/store/useLanguageStore";
import { useStudyHub } from "@/store/useStudyHubStore";
import type { StudyFileRecord, StudySection } from "@/types/study";

interface ImportPromptModalProps {
  isOpen: boolean;
  initialTab?: "import" | "prompts";
  defaultSection: StudySection;
  defaultFolderId: string | null;
  onClose: () => void;
  onImported?: (file: StudyFileRecord) => void;
}

export function ImportPromptModal({
  isOpen,
  initialTab = "import",
  defaultSection,
  defaultFolderId,
  onClose,
  onImported,
}: ImportPromptModalProps) {
  const { pushToast } = useGameStore();
  const { t } = useLanguage();
  const { hubState, createFolder, importStudyJson } = useStudyHub();

  const [tab, setTab] = useState<"import" | "prompts">(initialTab);
  const [rawJson, setRawJson] = useState("");
  const [loadedFileMeta, setLoadedFileMeta] = useState<{
    name: string;
    sizeKb: string;
  } | null>(null);
  const deferredRawJson = useDeferredValue(rawJson);
  const [selectedFolderId, setSelectedFolderId] = useState<string>(
    defaultFolderId ?? ""
  );
  const [setAsToday, setSetAsToday] = useState(true);
  const [isDragging, setIsDragging] = useState(false);
  const [submitErrors, setSubmitErrors] = useState<string[]>([]);
  const [copiedKey, setCopiedKey] = useState<"mcq" | "study" | null>(null);
  const [newFolderName, setNewFolderName] = useState("");
  const [showNewFolder, setShowNewFolder] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const preview = useMemo(() => {
    if (!deferredRawJson.trim()) return null;
    return parseAndValidateStudyJson(deferredRawJson);
  }, [deferredRawJson]);

  const targetSection: StudySection =
    preview && preview.ok ? preview.data.type : defaultSection;

  const matchingFolders = useMemo(
    () => hubState.folders.filter((f) => f.section === targetSection),
    [hubState.folders, targetSection]
  );

  const effectiveFolderId = matchingFolders.some(
    (f) => f.id === selectedFolderId
  )
    ? selectedFolderId
    : matchingFolders[0]?.id ?? "";

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  if (!isOpen || typeof document === "undefined") return null;

  const loadFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setRawJson(reader.result);
        setLoadedFileMeta({
          name: file.name,
          sizeKb: (file.size / 1024).toFixed(file.size >= 102400 ? 0 : 1),
        });
        setSubmitErrors([]);
      }
    };
    reader.readAsText(file);
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) loadFile(file);
    e.target.value = "";
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) loadFile(file);
  };

  const handleCreateInlineFolder = () => {
    if (!newFolderName.trim()) return;
    const created = createFolder(targetSection, newFolderName);
    if (created) {
      setSelectedFolderId(created.id);
      setNewFolderName("");
      setShowNewFolder(false);
    }
  };

  const handleImport = () => {
    const result = importStudyJson(rawJson, effectiveFolderId, setAsToday);
    if (!result.ok) {
      setSubmitErrors(result.errors);
      return;
    }
    setRawJson("");
    setSubmitErrors([]);
    onImported?.(result.file);
    onClose();
  };

  const handleCopyPrompt = async (kind: "mcq" | "study") => {
    const text =
      kind === "mcq" ? MCQ_ADJUST_PROMPT : STUDY_MATERIAL_ADJUST_PROMPT;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(kind);
      pushToast({
        title:
          kind === "mcq"
            ? "MCQ Adjust Prompt Copied!"
            : "Study Material Prompt Copied!",
        description: "Paste it alongside any PDF in your AI chat.",
        tone: "info",
      });
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      pushToast({
        title: "Copy failed",
        description: "Please select the prompt text manually and press Ctrl+C.",
        tone: "warning",
      });
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex h-[100dvh] w-screen items-center justify-center bg-slate-950/80 p-3 backdrop-blur-sm sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Import or Adjust Prompt"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="rpg-panel animate-float-in flex max-h-[90dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-700/90 shadow-2xl">
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-slate-800/90 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-sky-400/40 bg-sky-500/15 text-sky-300">
              <FileJson className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-slate-100">
                {t.studyHub.modalTitle}
              </h2>
              <p className="text-xs text-slate-400">
                {t.studyHub.modalSubtitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.common.close}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Modal Tabs */}
        <div className="flex gap-2 border-b border-slate-800/80 bg-slate-950/50 px-5 py-2.5">
          <button
            type="button"
            onClick={() => setTab("import")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition ${
              tab === "import"
                ? "bg-sky-500/20 text-sky-200 ring-1 ring-sky-400/50"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <Upload className="h-3.5 w-3.5" />
            {t.studyHub.tabImport}
          </button>
          <button
            type="button"
            onClick={() => setTab("prompts")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition ${
              tab === "prompts"
                ? "bg-purple-500/20 text-purple-200 ring-1 ring-purple-400/50"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <Copy className="h-3.5 w-3.5" />
            {t.studyHub.tabPrompts}
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {tab === "import" ? (
            <div className="space-y-4">
              {/* Primary Method: Upload .json File Dropzone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-5 py-7 text-center transition ${
                  isDragging
                    ? "border-sky-400 bg-sky-500/15 shadow-[0_0_30px_-10px_rgba(56,189,248,0.5)]"
                    : "border-sky-400/50 bg-sky-950/20 hover:border-sky-400/80 hover:bg-sky-950/30"
                }`}
              >
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-sky-400/45 bg-sky-500/15 text-sky-300 shadow-[0_0_20px_-6px_rgba(56,189,248,0.55)]">
                  <Upload className="h-6 w-6" />
                </div>
                <p className="mt-3 text-sm font-bold text-slate-100 sm:text-base">
                  {t.studyHub.dropHint}
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  {t.studyHub.dropSubHint}
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-sky-400 to-cyan-300 px-5 py-2.5 text-xs font-extrabold text-slate-950 shadow-[0_0_20px_-4px_rgba(56,189,248,0.65)] transition hover:from-sky-300 hover:to-cyan-200"
                  >
                    <Upload className="h-4 w-4" />
                    {t.studyHub.chooseJson}
                  </button>
                  {loadedFileMeta && (
                    <span
                      dir="ltr"
                      className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/50 bg-emerald-500/15 px-3 py-2 font-mono text-[11px] font-bold text-emerald-200"
                    >
                      <FileJson className="h-3.5 w-3.5" />
                      {loadedFileMeta.name} ({loadedFileMeta.sizeKb} KB)
                    </span>
                  )}
                </div>
              </div>

              {/* Secondary Method: Unlimited Paste JSON Textarea */}
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label
                    htmlFor="study-json-input"
                    className="text-xs font-semibold text-slate-300"
                  >
                    {t.studyHub.orPaste}
                  </label>
                  {rawJson && (
                    <button
                      type="button"
                      onClick={() => {
                        setRawJson("");
                        setLoadedFileMeta(null);
                        setSubmitErrors([]);
                      }}
                      className="text-[11px] text-slate-500 hover:text-slate-300"
                    >
                      {t.studyHub.clear}
                    </button>
                  )}
                </div>
                <textarea
                  id="study-json-input"
                  dir="ltr"
                  spellCheck={false}
                  value={rawJson}
                  onChange={(e) => {
                    setRawJson(e.target.value);
                    setLoadedFileMeta(null);
                    setSubmitErrors([]);
                  }}
                  rows={6}
                  placeholder='{ "type": "mcq", "title": "...", "questions": [ ... ] }'
                  className="w-full rounded-xl border border-slate-700/80 bg-slate-950/80 p-3 text-left font-mono text-xs text-slate-200 placeholder:text-slate-600 outline-none focus:border-sky-400/70 focus:ring-2 focus:ring-sky-500/20"
                />
              </div>

              {/* Live Validation Status */}
              {preview && preview.ok && (
                <div className="flex items-start gap-2.5 rounded-xl border border-emerald-400/50 bg-emerald-500/10 p-3 text-xs text-emerald-200">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                  <div>
                    <p className="font-bold">
                      {t.studyHub.validDetected(
                        preview.data.type === "mcq",
                        preview.data.title
                      )}
                    </p>
                    <p className="mt-0.5 text-emerald-300/80">
                      {t.studyHub.validCount(
                        preview.data.type === "mcq",
                        preview.data.type === "mcq"
                          ? preview.data.questions.length
                          : preview.data.pages.length
                      )}
                    </p>
                  </div>
                </div>
              )}

              {(submitErrors.length > 0 || (preview && !preview.ok)) && (
                <div className="rounded-xl border border-rose-400/55 bg-rose-500/10 p-3 text-xs text-rose-200">
                  <p className="flex items-center gap-1.5 font-bold text-rose-300">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    {t.studyHub.validationErrors}
                  </p>
                  <ul className="mt-1.5 list-disc space-y-1 ps-5 text-rose-200/90" dir="ltr">
                    {(submitErrors.length > 0
                      ? submitErrors
                      : preview && !preview.ok
                      ? preview.errors
                      : []
                    ).map((err, idx) => (
                      <li key={idx}>{err}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Folder Selector + Today's Target Checkbox */}
              <div className="grid gap-3 rounded-xl border border-slate-700/70 bg-slate-950/55 p-4 sm:grid-cols-2">
                <div>
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="target-folder-select"
                      className="text-xs font-semibold text-slate-300"
                    >
                      {t.studyHub.targetFolder(targetSection === "mcq")}
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowNewFolder((v) => !v)}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-300 hover:text-sky-200"
                    >
                      <FolderPlus className="h-3 w-3" />
                      {t.studyHub.newBtn}
                    </button>
                  </div>

                  {showNewFolder ? (
                    <div className="mt-1.5 flex gap-1.5">
                      <input
                        type="text"
                        value={newFolderName}
                        onChange={(e) => setNewFolderName(e.target.value)}
                        placeholder={t.studyHub.folderPlaceholder}
                        className="min-w-0 flex-1 rounded-lg border border-sky-400/50 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 outline-none"
                      />
                      <button
                        type="button"
                        onClick={handleCreateInlineFolder}
                        className="rounded-lg bg-sky-500/20 px-2.5 py-1.5 text-xs font-bold text-sky-200 hover:bg-sky-500/30"
                      >
                        {t.studyHub.addBtn}
                      </button>
                    </div>
                  ) : (
                    <select
                      id="target-folder-select"
                      value={effectiveFolderId}
                      onChange={(e) => setSelectedFolderId(e.target.value)}
                      className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100 outline-none focus:border-sky-400"
                    >
                      {matchingFolders.map((folder) => (
                        <option key={folder.id} value={folder.id}>
                          {folder.name}
                        </option>
                      ))}
                      {matchingFolders.length === 0 && (
                        <option value="">{t.studyHub.autoCreatedFolder}</option>
                      )}
                    </select>
                  )}
                </div>

                <label className="flex cursor-pointer items-center gap-3 self-end rounded-lg border border-slate-700/70 bg-slate-900/70 px-3 py-2.5">
                  <input
                    type="checkbox"
                    checked={setAsToday}
                    onChange={(e) => setSetAsToday(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-600 accent-amber-400"
                  />
                  <div>
                    <p className="text-xs font-bold text-slate-200">
                      {t.studyHub.setTodayTitle}
                    </p>
                    <p className="text-[10px] text-slate-400">
                      {t.studyHub.setTodaySubtitle}
                    </p>
                  </div>
                </label>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* MCQ Master Prompt */}
              <div className="rounded-xl border border-sky-500/40 bg-slate-950/65 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ListChecks className="h-4 w-4 text-sky-400" />
                    <h3 className="text-sm font-bold text-sky-200">
                      {t.studyHub.mcqPromptTitle}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyPrompt("mcq")}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                      copiedKey === "mcq"
                        ? "bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-400/50"
                        : "bg-sky-500/20 text-sky-200 ring-1 ring-sky-400/45 hover:bg-sky-500/30"
                    }`}
                  >
                    {copiedKey === "mcq" ? (
                      <>
                        <ClipboardCheck className="h-3.5 w-3.5" />
                        {t.studyHub.copied}
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        {t.studyHub.copyPrompt}
                      </>
                    )}
                  </button>
                </div>
                <pre
                  dir="ltr"
                  className="mt-3 max-h-48 overflow-auto rounded-lg border border-slate-800 bg-slate-950 p-3 text-left font-mono text-[11px] leading-relaxed text-slate-300 whitespace-pre-wrap"
                >
                  {MCQ_ADJUST_PROMPT}
                </pre>
              </div>

              {/* Study Material Master Prompt */}
              <div className="rounded-xl border border-purple-500/40 bg-slate-950/65 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <BookOpen className="h-4 w-4 text-purple-400" />
                    <h3 className="text-sm font-bold text-purple-200">
                      {t.studyHub.studyPromptTitle}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyPrompt("study")}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                      copiedKey === "study"
                        ? "bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-400/50"
                        : "bg-purple-500/20 text-purple-200 ring-1 ring-purple-400/45 hover:bg-purple-500/30"
                    }`}
                  >
                    {copiedKey === "study" ? (
                      <>
                        <ClipboardCheck className="h-3.5 w-3.5" />
                        {t.studyHub.copied}
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        {t.studyHub.copyPrompt}
                      </>
                    )}
                  </button>
                </div>
                <pre
                  dir="ltr"
                  className="mt-3 max-h-48 overflow-auto rounded-lg border border-slate-800 bg-slate-950 p-3 text-left font-mono text-[11px] leading-relaxed text-slate-300 whitespace-pre-wrap"
                >
                  {STUDY_MATERIAL_ADJUST_PROMPT}
                </pre>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-slate-800/90 bg-slate-950/60 px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-semibold text-slate-300 transition hover:text-slate-100"
          >
            {t.common.close}
          </button>
          {tab === "import" && (
            <button
              type="button"
              disabled={!rawJson.trim()}
              onClick={handleImport}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-sky-400 to-cyan-300 px-5 py-2 text-xs font-bold text-slate-950 shadow-[0_0_20px_-4px_rgba(56,189,248,0.6)] transition hover:from-sky-300 hover:to-cyan-200 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Check className="h-4 w-4" />
              {t.studyHub.importPack}
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
