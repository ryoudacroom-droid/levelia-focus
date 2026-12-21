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
        className="flex items-center gap-2 rounded-xl border border-[#262A33] bg-[#16181D] px-3.5 py-3 transition-colors hover:border-[#E5A93C]/40"
      >
        <button
          type="button"
          onClick={() => onOpenFile(file)}
          className="flex min-w-0 flex-1 items-center gap-3 text-start"
        >
          <div
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#262A33] bg-[#0E0F12] ${
              status === "completed" ? "text-[#4ADE80]" : "text-[#E5A93C]"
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
            <p dir="auto" className="truncate text-sm font-bold text-[#F4F5F7]">
              {file.title}
            </p>
            <p className="mt-0.5 truncate text-[11px] text-[#9CA3AF]">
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
            <p dir="auto" className="mt-0.5 truncate text-[10px] text-[#6B7280]">
              {path}
            </p>
            {total > 0 && (
              <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-[#262A33]">
                <div
                  className={`h-full rounded-full ${
                    status === "completed" ? "bg-[#4ADE80]" : "bg-[#E5A93C]"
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
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#6B7280] transition-colors hover:bg-[#1D2028] hover:text-[#EF4444]"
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
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#262A33] bg-[#16181D] text-[#F4F5F7] hover:bg-[#1D2028]"
          >
            <BackIcon className="h-4 w-4" />
          </button>
          <div className="min-w-0">
            <h1 className="flex items-center gap-2 text-lg font-extrabold text-[#F4F5F7]">
              <CalendarCheck className="h-4 w-4 text-[#E5A93C]" />
              {isAr ? "مذاكرة اليوم" : "Today's Study"}
            </h1>
            <p className="text-xs text-[#9CA3AF]">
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
          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#E5A93C] px-3.5 py-2 text-xs font-bold text-[#0E0F12] transition-opacity hover:opacity-90"
        >
          <Plus className="h-4 w-4" />
          {isAr ? "إضافة مواد" : "Add Materials"}
        </button>
      </div>

      {/* Progress Bar when populated */}
      {totalCount > 0 && (
        <div className="h-1.5 overflow-hidden rounded-full bg-[#262A33]">
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              completedCount >= totalCount ? "bg-[#4ADE80]" : "bg-[#E5A93C]"
            }`}
            style={{ width: `${progressPct}%` }}
          />
        </div>
      )}

      {/* Groups */}
      {totalCount === 0 ? (
        <div className="rounded-2xl border border-[#262A33] bg-[#16181D] p-8 text-center">
          <CalendarCheck className="mx-auto h-7 w-7 text-[#6B7280]" />
          <p className="mt-3 text-sm font-bold text-[#F4F5F7]">
            {isAr ? "خطط لمذاكرة اليوم" : "Plan Today's Study"}
          </p>
          <p className="mt-1 text-xs text-[#9CA3AF]">
            {isAr
              ? "اختر محاضرات أو بنوك أسئلة من مكتبتك دون تكرار الملفات."
              : "Add materials from your library without duplicating files."}
          </p>
          <button
            type="button"
            onClick={() => setPickerOpen(true)}
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#E5A93C] px-4 py-2 text-xs font-bold text-[#0E0F12]"
          >
            <Plus className="h-3.5 w-3.5" />
            {isAr ? "اختيار من المكتبة" : "Choose from Library"}
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          {groups.inProgress.length > 0 && (
            <section className="space-y-2">
              <h2 className="text-[11px] font-bold uppercase tracking-wider text-[#E5A93C]">
                {isAr ? "قيد المذاكرة" : "In Progress"} ({groups.inProgress.length})
              </h2>
              <div className="space-y-2">
                {groups.inProgress.map(renderRow)}
              </div>
            </section>
          )}
          {groups.notStarted.length > 0 && (
            <section className="space-y-2">
              <h2 className="text-[11px] font-bold uppercase tracking-wider text-[#9CA3AF]">
                {isAr ? "لم تبدأ بعد" : "Not Started"} ({groups.notStarted.length})
              </h2>
              <div className="space-y-2">
                {groups.notStarted.map(renderRow)}
              </div>
            </section>
          )}
          {groups.completed.length > 0 && (
            <section className="space-y-2">
              <h2 className="text-[11px] font-bold uppercase tracking-wider text-[#4ADE80]">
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
          className="fixed inset-0 z-[100] flex items-end justify-center bg-[#0E0F12]/92 sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPickerOpen(false);
          }}
        >
          <div className="flex max-h-[85dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl border border-[#262A33] bg-[#16181D] pb-[env(safe-area-inset-bottom)] sm:rounded-2xl sm:pb-0">
            <div className="flex items-center justify-between border-b border-[#262A33] px-4 py-3">
              <h3 className="text-sm font-bold text-[#F4F5F7]">
                {isAr ? "إضافة مواد من المكتبة" : "Add Materials from Library"}
              </h3>
              <button
                type="button"
                onClick={() => setPickerOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#262A33] bg-[#0E0F12] text-[#9CA3AF]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="border-b border-[#262A33] p-3">
              <div className="flex items-center gap-2 rounded-lg border border-[#262A33] bg-[#0E0F12] px-3 py-2">
                <Search className="h-3.5 w-3.5 text-[#6B7280]" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={isAr ? "ابحث في مكتبتك..." : "Search library..."}
                  className="min-w-0 flex-1 bg-transparent text-xs text-[#F4F5F7] placeholder:text-[#6B7280] focus:outline-none"
                />
              </div>
            </div>
            <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto p-3">
              {availableFiles.length === 0 ? (
                <p className="py-8 text-center text-xs text-[#6B7280]">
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
                          ? "border-[#E5A93C] bg-[#E5A93C]/10"
                          : "border-[#262A33] bg-[#0E0F12] hover:bg-[#1D2028]"
                      }`}
                    >
                      <div className="min-w-0">
                        <p dir="auto" className="truncate text-xs font-bold text-[#F4F5F7]">
                          {f.title}
                        </p>
                        <p className="text-[11px] text-[#9CA3AF]">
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
                            ? "border-[#E5A93C] bg-[#E5A93C] text-[#0E0F12]"
                            : "border-[#262A33] bg-[#16181D]"
                        }`}
                      >
                        {sel && <Check className="h-3.5 w-3.5" />}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
            <div className="flex items-center justify-end gap-2 border-t border-[#262A33] px-4 py-3">
              <button
                type="button"
                onClick={() => setPickerOpen(false)}
                className="rounded-xl border border-[#262A33] bg-[#0E0F12] px-4 py-2 text-xs font-semibold text-[#9CA3AF]"
              >
                {isAr ? "إلغاء" : "Cancel"}
              </button>
              <button
                type="button"
                disabled={selectedIds.length === 0}
                onClick={handleAddSelected}
                className="rounded-xl bg-[#E5A93C] px-4 py-2 text-xs font-bold text-[#0E0F12] disabled:opacity-40"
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
