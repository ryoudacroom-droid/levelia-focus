"use client";

import { useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CalendarCheck,
  Check,
  CheckCircle2,
  ListChecks,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import {
  getFileCompletedCount,
  getFileProgressPct,
  getFileStatus,
  getFileTotalCount,
  getFolderBreadcrumbPath,
  getMcqAccuracyPct,
} from "@/lib/study-library";
import { useLanguage } from "@/store/useLanguageStore";
import { useStudyHub } from "@/store/useStudyHubStore";
import type { StudyFileRecord } from "@/types/study";

interface TodaysStudyViewProps {
  onBack: () => void;
  onOpenFile: (file: StudyFileRecord) => void;
}

export function TodaysStudyView({ onBack, onOpenFile }: TodaysStudyViewProps) {
  const { hubState, todayFiles, todayFileIds, addToTodayStudy, removeFromTodayStudy } =
    useStudyHub();
  const { isAr, lang } = useLanguage();

  const [pickerOpen, setPickerOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const rootLabel = isAr ? "مكتبتي" : "My Library";
  const todayIdSet = useMemo(() => new Set(todayFileIds), [todayFileIds]);

  const groups = useMemo(() => {
    const inProgress: StudyFileRecord[] = [];
    const notStarted: StudyFileRecord[] = [];
    const completed: StudyFileRecord[] = [];
    for (const file of todayFiles) {
      const st = getFileStatus(file);
      if (st === "completed") completed.push(file);
      else if (st === "in_progress") inProgress.push(file);
      else notStarted.push(file);
    }
    return { inProgress, notStarted, completed };
  }, [todayFiles]);

  const availableFiles = useMemo(() => {
    const q = search.trim().toLowerCase();
    return hubState.files
      .filter((f) => !todayIdSet.has(f.id))
      .filter((f) => !q || f.title.toLowerCase().includes(q));
  }, [hubState.files, todayIdSet, search]);

  const totalCount = todayFiles.length;
  const completedCount = groups.completed.length;
  const progressPct =
    totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleAddSelected = () => {
    for (const id of selectedIds) {
      addToTodayStudy(id);
    }
    setSelectedIds([]);
    setPickerOpen(false);
    setSearch("");
  };

  const BackIcon = isAr ? ArrowRight : ArrowLeft;

  const renderRow = (file: StudyFileRecord) => {
    const isStudy = file.type === "study";
    const done = getFileCompletedCount(file);
    const total = getFileTotalCount(file);
    const pct = getFileProgressPct(file);
    const status = getFileStatus(file);
    const acc = getMcqAccuracyPct(file);
    const path = getFolderBreadcrumbPath(
      hubState.folders,
      file.folderId,
      lang,
      rootLabel
    );

    return (
      <div
        key={file.id}
        className="flex items-center gap-2 rounded-xl border border-border-subtle bg-surface px-3.5 py-3 transition-colors hover:border-accent-primary/40"
      >
        <button
          type="button"
          onClick={() => onOpenFile(file)}
          className="flex min-w-0 flex-1 items-center gap-3 text-start"
        >
          <div
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border-subtle bg-background ${
              status === "completed" ? "text-accent-positive" : "text-accent-primary"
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
            <p dir="auto" className="truncate text-sm font-bold text-foreground">
              {file.title}
            </p>
            <p className="mt-0.5 truncate text-xs text-text-secondary">
              {isStudy
                ? isAr
                  ? `المحاضرات • ${done} / ${total} صفحة`
                  : `Study Notes • ${done} / ${total} Pages`
                : isAr
                  ? `بنك الأسئلة • ${done} / ${total} سؤال`
                  : `MCQ Bank • ${done} / ${total} Questions`}
              {acc !== null && status === "completed"
                ? isAr
                  ? ` • دقة ${acc}%`
                  : ` • Accuracy ${acc}%`
                : ""}
            </p>
            <p dir="auto" className="mt-0.5 truncate text-xs text-text-muted">
              {path}
            </p>
            {total > 0 && (
              <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-border-subtle">
                <div
                  className={`h-full rounded-full ${
                    status === "completed" ? "bg-accent-positive" : "bg-accent-primary"
                  }`}
                  style={{ width: `${pct}%` }}
                />
              </div>
            )}
          </div>
        </button>

        <button
          type="button"
          onClick={() => removeFromTodayStudy(file.id)}
          aria-label={
            isAr ? "إزالة من مذاكرة اليوم" : "Remove from Today's Study"
          }
          title={
            isAr
              ? "إزالة من اليوم (تبقى في المكتبة)"
              : "Remove from Today (stays in library)"
          }
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-text-muted transition-colors hover:bg-surface-elevated hover:text-danger"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={onBack}
            aria-label={isAr ? "رجوع للمكتبة" : "Back to library"}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border-subtle bg-surface text-foreground hover:bg-surface-elevated"
          >
            <BackIcon className="h-4 w-4" />
          </button>
          <div className="min-w-0">
            <h1 className="flex items-center gap-2 text-lg font-extrabold text-foreground">
              <CalendarCheck className="h-4 w-4 text-accent-primary" />
              {isAr ? "مذاكرة اليوم" : "Today's Study"}
            </h1>
            <p className="text-xs text-text-secondary">
              {totalCount > 0
                ? isAr
                  ? `${completedCount} / ${totalCount} مكتملة`
                  : `${completedCount} / ${totalCount} Completed`
                : isAr
                  ? "لا توجد مواد مضافة اليوم"
                  : "No materials planned yet"}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setSelectedIds([]);
            setSearch("");
            setPickerOpen(true);
          }}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-accent-primary px-3.5 py-2 text-xs font-bold text-background transition-opacity hover:opacity-90"
        >
          <Plus className="h-4 w-4" />
          {isAr ? "إضافة مواد" : "Add Materials"}
        </button>
      </div>

      {/* Progress Bar when populated */}
      {totalCount > 0 && (
        <div className="h-1.5 overflow-hidden rounded-full bg-border-subtle">
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              completedCount >= totalCount ? "bg-accent-positive" : "bg-accent-primary"
            }`}
            style={{ width: `${progressPct}%` }}
          />
        </div>
      )}

      {/* Groups */}
      {totalCount === 0 ? (
        <div className="rounded-2xl border border-border-subtle bg-surface p-8 text-center">
          <CalendarCheck className="mx-auto h-7 w-7 text-text-muted" />
          <p className="mt-3 text-sm font-bold text-foreground">
            {isAr ? "خطط لمذاكرة اليوم" : "Plan Today's Study"}
          </p>
          <p className="mt-1 text-xs text-text-secondary">
            {isAr
              ? "اختر محاضرات أو بنوك أسئلة من مكتبتك دون تكرار الملفات."
              : "Add materials from your library without duplicating files."}
          </p>
          <button
            type="button"
            onClick={() => setPickerOpen(true)}
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-accent-primary px-4 py-2 text-xs font-bold text-background"
          >
            <Plus className="h-3.5 w-3.5" />
            {isAr ? "اختيار من المكتبة" : "Choose from Library"}
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          {groups.inProgress.length > 0 && (
            <section className="space-y-2">
              <h2 className="text-xs font-bold uppercase tracking-wider text-accent-primary">
                {isAr ? "قيد المذاكرة" : "In Progress"} ({groups.inProgress.length})
              </h2>
              <div className="space-y-2">
                {groups.inProgress.map(renderRow)}
              </div>
            </section>
          )}
          {groups.notStarted.length > 0 && (
            <section className="space-y-2">
              <h2 className="text-xs font-bold uppercase tracking-wider text-text-secondary">
                {isAr ? "لم تبدأ بعد" : "Not Started"} ({groups.notStarted.length})
              </h2>
              <div className="space-y-2">
                {groups.notStarted.map(renderRow)}
              </div>
            </section>
          )}
          {groups.completed.length > 0 && (
            <section className="space-y-2">
              <h2 className="text-xs font-bold uppercase tracking-wider text-accent-positive">
                {isAr ? "مكتملة اليوم" : "Completed"} ({groups.completed.length})
              </h2>
              <div className="space-y-2">
                {groups.completed.map(renderRow)}
              </div>
            </section>
          )}
        </div>
      )}

      {/* Multi-Select Library Picker Modal */}
      {pickerOpen && (
        <div
          className="fixed inset-0 z-[100] flex items-end justify-center bg-background/92 sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPickerOpen(false);
          }}
        >
          <div className="flex max-h-[85dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl border border-border-subtle bg-surface pb-[env(safe-area-inset-bottom)] sm:rounded-2xl sm:pb-0">
            <div className="flex items-center justify-between border-b border-border-subtle px-4 py-3">
              <h3 className="text-sm font-bold text-foreground">
                {isAr ? "إضافة مواد من المكتبة" : "Add Materials from Library"}
              </h3>
              <button
                type="button"
                onClick={() => setPickerOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-border-subtle bg-background text-text-secondary"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="border-b border-border-subtle p-3">
              <div className="flex items-center gap-2 rounded-lg border border-border-subtle bg-background px-3 py-2">
                <Search className="h-3.5 w-3.5 text-text-muted" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={isAr ? "ابحث في مكتبتك..." : "Search library..."}
                  className="min-w-0 flex-1 bg-transparent text-xs text-foreground placeholder:text-text-muted focus:outline-none"
                />
              </div>
            </div>
            <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto p-3">
              {availableFiles.length === 0 ? (
                <p className="py-8 text-center text-xs text-text-muted">
                  {isAr
                    ? "لا توجد مواد أخرى متاحة للإضافة."
                    : "No other materials available to add."}
                </p>
              ) : (
                availableFiles.map((f) => {
                  const sel = selectedIds.includes(f.id);
                  const total = getFileTotalCount(f);
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => toggleSelect(f.id)}
                      className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-start transition-colors ${
                        sel
                          ? "border-accent-primary bg-accent-primary/10"
                          : "border-border-subtle bg-background hover:bg-surface-elevated"
                      }`}
                    >
                      <div className="min-w-0">
                        <p dir="auto" className="truncate text-xs font-bold text-foreground">
                          {f.title}
                        </p>
                        <p className="text-xs text-text-secondary">
                          {f.type === "study"
                            ? isAr
                              ? `محاضرات • ${total} صفحة`
                              : `Study • ${total} pages`
                            : isAr
                              ? `أسئلة • ${total} سؤال`
                              : `MCQ • ${total} questions`}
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
                })
              )}
            </div>
            <div className="flex items-center justify-end gap-2 border-t border-border-subtle px-4 py-3">
              <button
                type="button"
                onClick={() => setPickerOpen(false)}
                className="rounded-xl border border-border-subtle bg-background px-4 py-2 text-xs font-semibold text-text-secondary"
              >
                {isAr ? "إلغاء" : "Cancel"}
              </button>
              <button
                type="button"
                disabled={selectedIds.length === 0}
                onClick={handleAddSelected}
                className="rounded-xl bg-accent-primary px-4 py-2 text-xs font-bold text-background disabled:opacity-40"
              >
                {isAr
                  ? `إضافة (${selectedIds.length})`
                  : `Add (${selectedIds.length})`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
