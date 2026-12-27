"use client";

import { FocusPointsIcon } from "@/components/FocusPointsIcon";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertTriangle,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Copy,
  FileJson,
  Folder,
  FolderPlus,
  ListChecks,
  Upload,
  X,
} from "lucide-react";
import { projectStudyPlanningFocusPoints } from "@/lib/focus-points";
import {
  buildFlattenedFolderOptions,
  computeStudyPackFingerprint,
  formatSmartFolderName,
  getFileContentHash,
  getFolderDisplayName,
  getSmartDateKeys,
} from "@/lib/study-library";
import {
  MCQ_ADJUST_PROMPT,
  STUDY_MATERIAL_ADJUST_PROMPT,
} from "@/lib/study-prompts";
import {
  getFriendlyValidationError,
  parseAndValidateStudyJson,
  readStudyFile,
  type StudyValidationErrorCode,
} from "@/lib/study-validation";
import { useGameStore } from "@/store/useGameStore";
import { useLanguage } from "@/store/useLanguageStore";
import { useStudyHub } from "@/store/useStudyHubStore";
import type { McqPackJson, StudyFileRecord, StudyMaterialJson } from "@/types/study";

interface ImportPromptModalProps {
  guide?:import("../guide/Journey").StudyTour;
  open: boolean;
  onClose: () => void;
  initialStep?: "guide" | "import";
  initialType?: "study" | "mcq";
  /** Contextual folder ID when opened inside a folder; undefined uses smart Month/Day. */
  contextualFolderId?: string | null;
  onImported?: (file: StudyFileRecord, planningPointsEarned: number) => void;
}

interface BatchFileEntry {
  id: string;
  fileName: string;
  result:
    | { ok: true; data: McqPackJson | StudyMaterialJson; hash: string }
    | { ok: false; errorCode: StudyValidationErrorCode; errors: readonly string[] };
}

function copyTextFallback(text: string): boolean {
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.top = "-9999px";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export function ImportPromptModal({guide,
  open,
  onClose,
  initialStep = "guide",
  initialType = "study",
  contextualFolderId,
  onImported,
}: ImportPromptModalProps) {
  const { state: gameState, todayKey } = useGameStore();
  const { hubState, createFolder, importFilePack } = useStudyHub();
  const { isAr, lang } = useLanguage();

  const [step, setStep] = useState<"guide" | "import">(initialStep);
  const [packType, setPackType] = useState<"study" | "mcq">(initialType);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [previewExpanded, setPreviewExpanded] = useState(false);

  const [rawJson, setRawJson] = useState("");
  const [uploadedName, setUploadedName] = useState<string | null>(null);
  const [batchFiles, setBatchFiles] = useState<BatchFileEntry[]>([]);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<StudyValidationErrorCode>();
  const revision = useRef<object | null>(null);
  const [batchStatus, setBatchStatus] = useState<
    Array<{ id: string; ok: boolean; message: string }>
  >([]);

  const [destination, setDestination] = useState<string>("smart-date");
  const [addToToday, setAddToToday] = useState(true);
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [isDragging, setIsDragging] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setStep(initialStep);
    setBusy(false);
    setFailure(undefined);
    setPackType(initialType);
    setCopiedPrompt(false);
    setPreviewExpanded(false);
    setRawJson("");
    setUploadedName(null);
    setBatchFiles([]);
    setBatchStatus([]);
    setAddToToday(true);
    setCreatingFolder(false);
    setNewFolderName("");
    if (contextualFolderId && hubState.folders.some((f) => f.id === contextualFolderId)) {
      setDestination(contextualFolderId);
    } else if (contextualFolderId === null) {
      setDestination("root");
    } else {
      setDestination("smart-date");
    }
    return () => { revision.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialStep, initialType, contextualFolderId]);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  const smartLabel = useMemo(() => {
    if (!todayKey) return isAr ? "مجلد اليوم التلقائي" : "Today's auto folder";
    const { monthKey, dayKey } = getSmartDateKeys(todayKey);
    const monthName = formatSmartFolderName("month", monthKey, lang);
    const dayName = formatSmartFolderName("day", dayKey, lang);
    return `${monthName} / ${dayName}`;
  }, [todayKey, lang, isAr]);

  const folderOptions = useMemo(
    () => buildFlattenedFolderOptions(hubState.folders, lang),
    [hubState.folders, lang]
  );

  const existingHashes = useMemo(
    () => new Set(hubState.files.map((f) => getFileContentHash(f))),
    [hubState.files]
  );

  const singleValidation = useMemo(() => {
    if (!rawJson.trim()) return null;
    const res = parseAndValidateStudyJson(rawJson);
    if (!res.ok) return res;
    return {
      ok: true as const,
      data: res.data,
      hash: computeStudyPackFingerprint(res.data),
    };
  }, [rawJson]);

  const validPreviewPack = useMemo(() => {
    if (batchFiles.length === 1 && batchFiles[0].result.ok) {
      return batchFiles[0].result;
    }
    if (singleValidation?.ok) return singleValidation;
    return null;
  }, [batchFiles, singleValidation]);

  const rewardProjection = useMemo(() => {
    if (!validPreviewPack || !addToToday || !todayKey) return null;
    const count =
      validPreviewPack.data.type === "study"
        ? validPreviewPack.data.pages.length
        : validPreviewPack.data.questions.length;
    return projectStudyPlanningFocusPoints(gameState, todayKey, {
      type: validPreviewPack.data.type,
      eligibleCount: count,
      contentHash: validPreviewPack.hash,
      isSample: false,
    });
  }, [validPreviewPack, addToToday, todayKey, gameState]);

  const activePrompt =
    packType === "study" ? STUDY_MATERIAL_ADJUST_PROMPT : MCQ_ADJUST_PROMPT;

  const handleCopyPrompt = async () => {
    let ok = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(activePrompt);
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (!ok) {
      ok = copyTextFallback(activePrompt);
    }
    if (ok) {
      setCopiedPrompt(true);
      window.setTimeout(() => setCopiedPrompt(false), 2000);
    }
  };

  const handlePasteFromClipboard = async () => {
    try {
      if (!navigator.clipboard?.readText) return;
      const previous = revision.current;
      const text = await navigator.clipboard.readText();
      if (text && revision.current === previous) {
        setFailure(undefined);
        setBatchFiles([]);
        setBatchStatus([]);
        setUploadedName(null);
        setRawJson(text);
      }
    } catch {
      // Ignore permission denial gracefully
    }
  };

  const processFileList = async (files: FileList | File[]) => {
    const arr = Array.from(files);
    if (arr.length === 0) return;

    if (busy) return;
    const current = {};
    revision.current = current;
    setBusy(true);
    setFailure(undefined);
    setRawJson("");
    setUploadedName(null);
    setBatchStatus([]);
    setBatchFiles([]);
    const entries: BatchFileEntry[] = [];
    for (const [i, f] of arr.entries()) {
      const read = await readStudyFile(f);
      if (current !== revision.current) return;
      if (arr.length === 1) {
        setUploadedName(f.name);
        if (read.ok) setRawJson(read.text);
        else setFailure(read.errorCode);
        break;
      }
      const parsed = read.ok ? parseAndValidateStudyJson(read.text) : read;
      entries.push({
        id: `${f.name}-${i}-${f.size}`,
        fileName: f.name,
        result: parsed.ok
          ? { ok: true, data: parsed.data, hash: computeStudyPackFingerprint(parsed.data) }
          : parsed,
      });
    }
    setBatchFiles(entries);
    setBusy(false);
  };

  const handleCreateInlineFolder = () => {
    const trimmed = newFolderName.trim();
    if (!trimmed) return;
    const parentId =
      destination !== "smart-date" && destination !== "root" ? destination : null;
    const created = createFolder(trimmed, parentId);
    if (created) {
      setDestination(created.id);
      setNewFolderName("");
      setCreatingFolder(false);
    }
  };

  const resolveDestinationOption = (): string | null | "smart-date" => {
    if (destination === "smart-date") return "smart-date";
    if (destination === "root") return null;
    return destination;
  };

  const importSelection = async (current: object) => {
    const folderTarget = resolveDestinationOption();

    // Multi-file import path
    if (batchFiles.length > 0) {
      const statuses: Array<{ id: string; ok: boolean; message: string }> = [];
      let lastImported: StudyFileRecord | null = null;
      let totalFp = 0;
      let importedCount = 0;

      for (const entry of batchFiles) {
        const prior = batchStatus.find(status => status.id === entry.id);
        if (prior?.ok) {
          statuses.push(prior);
          continue;
        }
        if (!entry.result.ok) {
          statuses.push({
            id: entry.id,
            ok: false,
            message: getFriendlyValidationError(entry.result.errorCode, isAr),
          });
          continue;
        }
        const res = await importFilePack(entry.result.data, {
          folderId: folderTarget,
          addToToday,
        }).catch(() => null);
        if (current !== revision.current) return;
        if (!res) {
          statuses.push({ id: entry.id, ok: false, message: getFriendlyValidationError("save_failed", isAr) });
          continue;
        }
        importedCount += 1;
        totalFp += res.planningPointsEarned;
        lastImported = res.file;
        statuses.push({
          id: entry.id,
          ok: true,
          message:
            res.planningPointsEarned > 0
              ? isAr
                ? `تم الاستيراد (+${res.planningPointsEarned} نقطة)`
                : `Imported (+${res.planningPointsEarned} pts)`
              : isAr
                ? "تم الاستيراد"
                : "Imported",
        });
      }

      setBatchStatus(statuses);
      if (importedCount > 0 && lastImported) {
        onImported?.(lastImported, totalFp);
        if (statuses.every((s) => s.ok)) {
          onClose();
        }
      }
      return;
    }

    // Single JSON import path
    if (!singleValidation?.ok) return;
    const res = await importFilePack(singleValidation.data, {
      folderId: folderTarget,
      addToToday,
    });
    if (current !== revision.current) return;
    if (!res) {
      setFailure("save_failed");
      return;
    }
    onImported?.(res.file, res.planningPointsEarned);
    onClose();
  };

  const handleImport = async () => {
    if (busy) return;
    const current = {};
    revision.current = current;
    setBusy(true);
    setFailure(undefined);
    try {
      await importSelection(current);
    } catch {
      if (current === revision.current) setFailure("save_failed");
    } finally {
      if (current === revision.current) setBusy(false);
    }
  };

  const destinationDisplayLabel = useMemo(() => {
    if (destination === "smart-date") return smartLabel;
    if (destination === "root") return isAr ? "مكتبتي (الجذر)" : "My Library (Root)";
    const folder = hubState.folders.find((f) => f.id === destination);
    return folder ? getFolderDisplayName(folder, lang) : smartLabel;
  }, [destination, smartLabel, hubState.folders, lang, isAr]);

  const canImport =
    (batchFiles.length > 0 && batchFiles.some((b) => b.result.ok && !batchStatus.some(s => s.id === b.id && s.ok))) ||
    Boolean(singleValidation?.ok);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-end justify-center bg-background/92 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={isAr ? "إنشاء مادة دراسية" : "Create Study Material"}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[92dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-2xl border border-border-subtle bg-surface pb-[env(safe-area-inset-bottom)] sm:rounded-2xl sm:pb-0">
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border-subtle px-5 py-3.5">
          <div className="min-w-0">
            <h2 className="truncate text-base font-bold text-foreground">
              {step === "import"
                ? isAr
                  ? "استيراد مادة"
                  : "Import Material"
                : isAr
                  ? "إنشاء مادة دراسية"
                  : "Create Study Material"}
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex rounded-lg border border-border-subtle bg-background p-0.5 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setStep("guide")}
                className={`rounded-md px-2.5 py-1 transition-colors ${
                  step === "guide"
                    ? "bg-accent-primary text-background"
                    : "text-text-secondary hover:text-foreground"
                }`}
              >
                {isAr ? "دليل التحويل" : "AI Guide"}
              </button>
              <button
                type="button"
                onClick={() => setStep("import")}
                className={`rounded-md px-2.5 py-1 transition-colors ${
                  step === "import"
                    ? "bg-accent-primary text-background"
                    : "text-text-secondary hover:text-foreground"
                }`}
              >
                {isAr ? "استيراد JSON" : "Import JSON"}
              </button>
            </div>
            <button
              type="button"
              data-tutorial-id="hub-dismiss" onClick={onClose}
              aria-label={isAr ? "إغلاق" : "Close"}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-border-subtle bg-background text-text-secondary transition-colors hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div data-guide-scroll="" className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
          {step === "guide" && (
            <div className="space-y-4">
              {/* Pack Type Switcher */}
              <div className="grid grid-cols-2 gap-1 rounded-xl border border-border-subtle bg-background p-1">
                <button
                  type="button"
                  onClick={() => {
                    setPackType("study");
                    setCopiedPrompt(false);
                  }}
                  className={`flex items-center justify-center gap-2 rounded-lg py-2 text-xs font-bold transition-colors ${
                    packType === "study"
                      ? "bg-accent-primary text-background"
                      : "text-text-secondary hover:text-foreground"
                  }`}
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  {isAr ? "المحاضرات" : "Study Notes"}
                </button>
                <button
                  type="button"
                  data-tutorial-id="hub-mode" onClick={() => {
                    setPackType("mcq");guide?.next();
                    setCopiedPrompt(false);
                  }}
                  className={`flex items-center justify-center gap-2 rounded-lg py-2 text-xs font-bold transition-colors ${
                    packType === "mcq"
                      ? "bg-accent-primary text-background"
                      : "text-text-secondary hover:text-foreground"
                  }`}
                >
                  <ListChecks className="h-3.5 w-3.5" />
                  {isAr ? "بنك الأسئلة" : "Question Bank"}
                </button>
              </div>

              {/* Step 1 Card */}
              <div className="space-y-3 rounded-xl border border-border-subtle bg-background p-4">
                <div className="flex items-center gap-2">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-accent-primary font-mono text-xs font-extrabold text-background">
                    1
                  </span>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">
                    {isAr ? "حوّل ملف PDF" : "Convert Your PDF"}
                  </h3>
                </div>

                <p className="text-xs leading-relaxed text-foreground">
                  {packType === "study"
                    ? isAr
                      ? "حافظ على محاضرتك كاملة بتنسيق نظيف ومعلومات أصلية ووسائل تذكّر مساعدة."
                      : "Preserve your complete lecture with clean formatting, original information, and helpful memory aids."
                    : isAr
                      ? "حوّل بنك الأسئلة الحالي مع الحفاظ على الأسئلة والخيارات والإجابات والشروح الأصلية."
                      : "Convert your existing question bank while preserving its original questions, options, answers, and explanations."}
                </p>

                <p className="text-xs leading-relaxed text-text-secondary">
                  {isAr
                    ? "أرفق ملف PDF في Gemini أو أي مساعد ذكاء اصطناعي متوافق، ثم الصق البرومبت أدناه. (البرومبت والمحتوى الناتج بالإنجليزية للحفاظ على الدقة العلمية)."
                    : "Attach your PDF to Gemini or another compatible AI assistant, then paste the prompt below."}
                </p>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    data-tutorial-id="hub-copyPrompt" onClick={handleCopyPrompt}
                    className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-accent-primary px-4 py-2.5 text-xs font-bold text-background transition-opacity hover:opacity-90"
                  >
                    {copiedPrompt ? (
                      <>
                        <Check className="h-4 w-4" />
                        {isAr ? "تم النسخ!" : "Copied!"}
                      </>
                    ) : (
                      <>
                        <Copy className="h-4 w-4" />
                        {isAr ? "نسخ البرومبت" : "Copy Prompt"}
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    data-tutorial-id="hub-preview" onClick={() => guide?guide.next():setPreviewExpanded((p) => !p)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-border-subtle bg-surface px-3 py-2.5 text-xs font-semibold text-text-secondary transition-colors hover:text-foreground"
                  >
                    {isAr ? "معاينة البرومبت" : "Preview Prompt"}
                    {previewExpanded ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>

                {(guide? !["mode","preview"].includes(guide.step):previewExpanded) && (
                  <pre data-tutorial-id="hub-promptText"
                    dir="ltr"
                    className="max-h-56 overflow-y-auto whitespace-pre-wrap rounded-lg border border-border-subtle bg-surface p-3 font-mono text-xs leading-relaxed text-text-secondary"
                  >
                    {activePrompt}
                  </pre>
                )}
              </div>

              {/* Jump to Step 2 */}
              <button
                type="button"
                data-tutorial-id="hub-json" onClick={() => setStep("import")}
                className="flex w-full items-center justify-between rounded-xl border border-border-subtle bg-surface-elevated px-4 py-3 text-start transition-colors hover:border-accent-primary/50"
              >
                <span className="flex items-center gap-2.5">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full border border-border-subtle bg-background font-mono text-xs font-bold text-accent-primary">
                    2
                  </span>
                  <span className="text-xs font-bold text-foreground">
                    {isAr ? "استورد ملف JSON الناتج" : "Import Your JSON"}
                  </span>
                </span>
                <FileJson className="h-4 w-4 text-accent-primary" />
              </button>
            </div>
          )}

          {step === "import" && (
            <div className="space-y-4" inert={busy} aria-busy={busy}>
              {/* File Drop / Picker */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  if (e.dataTransfer.files?.length) {
                    void processFileList(e.dataTransfer.files);
                  }
                }}
                onClick={() => fileInputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed px-4 py-5 text-center transition-colors ${
                  isDragging
                    ? "border-accent-primary bg-surface-elevated"
                    : "border-border-subtle bg-background hover:border-accent-primary/60"
                }`}
              >
                <Upload className="h-5 w-5 text-accent-primary" />
                <p className="text-xs font-semibold text-foreground">
                  {uploadedName
                    ? uploadedName
                    : batchFiles.length > 0
                      ? isAr
                        ? `تم اختيار ${batchFiles.length} ملفات JSON`
                        : `${batchFiles.length} JSON files selected`
                      : isAr
                        ? "ارفع ملف JSON أو اسحبه هنا"
                        : "Upload or drop .json file(s) here"}
                </p>
                <p className="text-xs text-text-muted">
                  {isAr
                    ? "يدعم اختيار ملف واحد أو عدة ملفات معاً"
                    : "Supports single or multiple .json files"}
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files?.length) {
                      void processFileList(e.target.files);
                    }
                    e.target.value = "";
                  }}
                />
              </div>

              {/* Paste Raw JSON */}
              {batchFiles.length === 0 && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-text-secondary">
                      {isAr ? "أو الصق كود JSON مباشرة" : "Or paste raw JSON"}
                    </span>
                    <div className="flex items-center gap-2">
                      {typeof navigator !== "undefined" &&
                        Boolean(navigator.clipboard?.readText) && (
                          <button
                            type="button"
                            onClick={handlePasteFromClipboard}
                            className="inline-flex items-center gap-1 font-semibold text-accent-primary hover:underline"
                          >
                            <ClipboardPaste className="h-3 w-3" />
                            {isAr ? "لصق" : "Paste"}
                          </button>
                        )}
                      {rawJson && (
                        <button
                          type="button"
                          onClick={() => {
                            setRawJson("");
                            setUploadedName(null);
                          }}
                          className="font-semibold text-text-muted hover:text-foreground"
                        >
                          {isAr ? "مسح" : "Clear"}
                        </button>
                      )}
                    </div>
                  </div>
                  <textarea
                    dir="ltr"
                    value={rawJson}
                    onChange={(e) => {
                      setUploadedName(null);
                      setFailure(undefined);
                      setRawJson(e.target.value);
                    }}
                    rows={4}
                    placeholder='{"type": "study", "title": "...", "pages": [...]}'
                    className="w-full rounded-xl border border-border-subtle bg-background px-3 py-2 font-mono text-xs text-foreground placeholder:text-text-muted focus:border-accent-primary focus:outline-none"
                  />
                </div>
              )}

              {/* Multi-file preview list */}
              {batchFiles.length > 0 && (
                <div className="space-y-2 rounded-xl border border-border-subtle bg-background p-3">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-bold text-foreground">
                      {isAr ? "نتيجة فحص الملفات" : "File Validation Summary"}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setBatchFiles([]);
                        setBatchStatus([]);
                      }}
                      className="text-xs text-text-secondary hover:text-foreground"
                    >
                      {isAr ? "مسح الكل" : "Clear all"}
                    </button>
                  </div>
                  <div className="max-h-40 space-y-1.5 overflow-y-auto">
                    {batchFiles.map((entry) => {
                      const status = batchStatus.find(
                        (s) => s.id === entry.id
                      );
                      return (
                        <div
                          key={entry.id}
                          className="flex items-start justify-between gap-2 rounded-lg border border-border-subtle bg-surface px-2.5 py-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p dir="auto" className="truncate font-semibold text-foreground">
                              {entry.result.ok ? entry.result.data.title : entry.fileName}
                            </p>
                            <p
                              className={
                                (status?.ok ?? entry.result.ok) ? "text-accent-positive" : "text-danger"
                              }
                            >
                              {status
                                ? status.message
                                : entry.result.ok
                                  ? entry.result.data.type === "study"
                                    ? isAr
                                      ? `${entry.result.data.pages.length} صفحة`
                                      : `${entry.result.data.pages.length} pages`
                                    : isAr
                                      ? `${entry.result.data.questions.length} سؤال`
                                      : `${entry.result.data.questions.length} questions`
                                  : getFriendlyValidationError(
                                      entry.result.errorCode,
                                      isAr
                                    )}
                            </p>
                          </div>
                          {(status?.ok ?? entry.result.ok) ? (
                            <CheckCircle2 className="h-4 w-4 shrink-0 text-accent-positive" />
                          ) : (
                            <AlertTriangle className="h-4 w-4 shrink-0 text-danger" />
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Single-file Validation Preview / Error */}
              {failure && <p role="alert" className="text-sm text-danger">
                {getFriendlyValidationError(failure, isAr)}
              </p>}
              {singleValidation && !singleValidation.ok && (
                <div className="rounded-xl border border-danger/40 bg-background p-3 text-xs">
                  <p className="flex items-center gap-2 font-bold text-danger">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    {getFriendlyValidationError(singleValidation.errorCode, isAr)}
                  </p>
                </div>
              )}

              {validPreviewPack && batchFiles.length === 0 && (
                <div className="rounded-xl border border-accent-positive/40 bg-background p-3.5 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p dir="auto" className="truncate font-bold text-foreground">
                        {validPreviewPack.data.title}
                      </p>
                      <p className="mt-0.5 text-xs text-text-secondary">
                        {validPreviewPack.data.type === "study"
                          ? isAr
                            ? `محاضرات • ${validPreviewPack.data.pages.length} صفحة`
                            : `Study Notes • ${validPreviewPack.data.pages.length} pages`
                          : isAr
                            ? `بنك أسئلة • ${validPreviewPack.data.questions.length} سؤال`
                            : `Question Bank • ${validPreviewPack.data.questions.length} questions`}
                      </p>
                    </div>
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-accent-positive" />
                  </div>
                  {existingHashes.has(validPreviewPack.hash) && (
                    <p className="mt-2 flex items-center gap-1.5 text-xs text-accent-primary">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      {isAr
                        ? "هذه المادة موجودة بالفعل في مكتبتك (لن تتكرر المكافآت)."
                        : "This material is already in your library (rewards won't repeat)."}
                    </p>
                  )}
                </div>
              )}

              {/* Destination Folder Selector */}
              <div className="space-y-2 rounded-xl border border-border-subtle bg-background p-3.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="study-import-folder"
                    className="flex items-center gap-1.5 text-xs font-semibold text-foreground"
                  >
                    <Folder className="h-3.5 w-3.5 text-accent-primary" />
                    {isAr ? "مجلد الحفظ" : "Destination"}
                  </label>
                  <button
                    type="button"
                    onClick={() => setCreatingFolder((v) => !v)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-accent-primary hover:underline"
                  >
                    <FolderPlus className="h-3.5 w-3.5" />
                    {isAr ? "مجلد جديد" : "New Folder"}
                  </button>
                </div>

                <select
                  id="study-import-folder"
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                  className="w-full rounded-lg border border-border-subtle bg-surface px-3 py-2 text-xs text-foreground focus:border-accent-primary focus:outline-none"
                >
                  <option value="smart-date">
                    {smartLabel} ({isAr ? "تلقائي" : "Auto"})
                  </option>
                  <option value="root">
                    {isAr ? "مكتبتي (الجذر)" : "My Library (Root)"}
                  </option>
                  {folderOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {"— ".repeat(opt.depth)}
                      {opt.label}
                    </option>
                  ))}
                </select>

                {creatingFolder && (
                  <div className="flex items-center gap-2 pt-1">
                    <input
                      type="text"
                      value={newFolderName}
                      onChange={(e) => setNewFolderName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") handleCreateInlineFolder();
                      }}
                      placeholder={isAr ? "اسم المجلد..." : "Folder name..."}
                      className="min-w-0 flex-1 rounded-lg border border-border-subtle bg-surface px-3 py-1.5 text-xs text-foreground placeholder:text-text-muted focus:border-accent-primary focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleCreateInlineFolder}
                      className="rounded-lg bg-accent-primary px-3 py-1.5 text-xs font-bold text-background"
                    >
                      {isAr ? "إنشاء" : "Create"}
                    </button>
                  </div>
                )}

                <p className="text-xs text-text-muted">
                  {destination === "smart-date"
                    ? isAr
                      ? `سيتم إنشاء "${destinationDisplayLabel}" فقط عند نجاح الاستيراد.`
                      : `Creates "${destinationDisplayLabel}" only when import succeeds.`
                    : isAr
                      ? `سيتم الحفظ داخل: ${destinationDisplayLabel}`
                      : `Will save inside: ${destinationDisplayLabel}`}
                </p>
              </div>

              {/* Add to Today's Study Checkbox + Live Projected Planning FP */}
              <label className="flex cursor-pointer items-start justify-between gap-3 rounded-xl border border-border-subtle bg-background p-3.5">
                <span className="flex items-start gap-2.5">
                  <input
                    type="checkbox"
                    checked={addToToday}
                    onChange={(e) => setAddToToday(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-accent-primary"
                  />
                  <span>
                    <span className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                      <Calendar className="h-3.5 w-3.5 text-accent-primary" />
                      {isAr ? "إضافة إلى مذاكرة اليوم" : "Add to Today's Study"}
                    </span>
                    <span className="mt-0.5 block text-xs text-text-secondary">
                      {!addToToday
                        ? isAr
                          ? "تُحفظ في المكتبة فقط (0 نقاط تخطيط اليوم)"
                          : "Stored in library only (0 planning points today)"
                        : !rewardProjection
                          ? isAr
                            ? "تُضاف لمجموعة اليوم الذكية دون تكرار الملف"
                            : "Referenced in Today's Study without duplicating storage"
                          : rewardProjection.reason === "already_rewarded"
                            ? isAr
                              ? "تم احتساب مكافأة التخطيط لهذه المادة مسبقاً"
                              : "Already rewarded for this material."
                            : rewardProjection.reason === "planning_cap_reached"
                              ? isAr
                                ? "اكتملت مكافأة التخطيط اليومية (20/20)"
                                : "Daily planning reward completed."
                              : rewardProjection.reason === "global_base_cap_reached"
                                ? isAr
                                  ? "تم الوصول للحد اليومي الأساسي (200/200)"
                                  : "Daily base cap reached (200/200)."
                                : rewardProjection.reason === "partial_cap"
                                  ? isAr
                                    ? `+${rewardProjection.projectedPoints} نقطة متبقية اليوم`
                                    : `+${rewardProjection.projectedPoints} Focus Points remaining today`
                                  : isAr
                                    ? `+${rewardProjection.projectedPoints} نقطة تركيز للتخطيط`
                                    : `+${rewardProjection.projectedPoints} Focus Points`}
                    </span>
                  </span>
                </span>
                {addToToday && rewardProjection && rewardProjection.projectedPoints > 0 && (
                  <span
                    dir="ltr"
                    className="shrink-0 rounded-full bg-accent-primary/15 px-2.5 py-0.5 font-mono text-xs font-bold text-accent-primary"
                  >
                    <FocusPointsIcon className="me-1 inline-block align-[-0.12em]" />
                    +{rewardProjection.projectedPoints} FP
                  </span>
                )}
              </label>
            </div>
          )}
        </div>

        {/* Sticky Footer */}
        <div className="flex shrink-0 items-center justify-end gap-2 border-t border-border-subtle bg-surface px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-border-subtle bg-background px-4 py-2 text-xs font-semibold text-text-secondary transition-colors hover:text-foreground"
          >
            {isAr ? "إلغاء" : "Cancel"}
          </button>
          {step === "import" ? (
            <button
              type="button"
              disabled={busy || !canImport}
              onClick={handleImport}
              className="rounded-xl bg-accent-primary px-5 py-2 text-xs font-bold text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {isAr ? "استيراد المادة" : "Import Material"}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setStep("import")}
              className="rounded-xl bg-accent-primary px-5 py-2 text-xs font-bold text-background transition-opacity hover:opacity-90"
            >
              {isAr ? "التالي: استيراد JSON" : "Next: Import JSON"}
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
