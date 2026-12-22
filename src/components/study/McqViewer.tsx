"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  FileImage,
  Flag,
  LayoutGrid,
  Lightbulb,
  RotateCcw,
  Shuffle,
  X,
  XCircle,
} from "lucide-react";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { useLanguage } from "@/store/useLanguageStore";
import { useStudyHub } from "@/store/useStudyHubStore";
import type { McqFileRecord, McqQuestion, McqSessionMode } from "@/types/study";

interface McqViewerProps {
  file: McqFileRecord;
  isInToday: boolean;
  onBack: () => void;
  onBackToToday?: () => void;
}

const LETTERS = ["A", "B", "C", "D", "E", "F", "G", "H"];

function shuffleIds(ids: string[]): string[] {
  const arr = [...ids];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function McqViewer({
  file,
  isInToday,
  onBack,
  onBackToToday,
}: McqViewerProps) {
  const {
    loadMaterialBody,
    markMaterialOpened,
    recordMcqAnswer,
    submitMcqExam,
    toggleMcqFlag,
    setMcqSessionMode,
    updateMcqLastIndex,
    setMcqShuffledOrder,
    resetFileProgress,
  } = useStudyHub();
  const { isAr } = useLanguage();
  const isOnline = useOnlineStatus();

  const [questions, setQuestions] = useState<McqQuestion[]>(
    () => file.questions ?? []
  );
  const [loadingBody, setLoadingBody] = useState(file.questions.length === 0);
  const [retryCount, setRetryCount] = useState(0);
  const [viewMode, setViewMode] = useState<"single" | "list">("single");
  const [activeIndex, setActiveIndex] = useState(() =>
    Math.max(0, file.lastQuestionIndex ?? 0)
  );
  const [navigatorOpen, setNavigatorOpen] = useState(false);
  const [showSummary, setShowSummary] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  // Retry wrong answers (local ephemeral session — 0 duplicate rewards!)
  const [retryIds, setRetryIds] = useState<string[] | null>(null);
  const [retryAttempts, setRetryAttempts] = useState<Record<string, number>>({});

  // Track genuinely earned rewards during THIS session for accurate Summary card
  const [earnedCompletionFp, setEarnedCompletionFp] = useState(0);
  const [earnedEffortFp, setEarnedEffortFp] = useState(0);

  const sessionMode: McqSessionMode = file.mcqMode ?? "practice";
  const isExamActive = sessionMode === "exam" && !file.examSubmitted && !retryIds;
  const canRevealFeedback = !isExamActive;

  useEffect(() => {
    markMaterialOpened(file.id);
    if (file.questions.length > 0) {
      setQuestions(file.questions);
      setLoadingBody(false);
      return;
    }
    let active = true;
    setLoadingBody(true);
    void loadMaterialBody(file.id).then((body) => {
      if (!active) return;
      setQuestions(body?.questions ?? []);
      setLoadingBody(false);
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file.id, retryCount]);

  const questionMap = useMemo(
    () => new Map(questions.map((q) => [q.id, q])),
    [questions]
  );

  const orderedQuestions = useMemo(() => {
    if (retryIds) {
      return retryIds
        .map((id) => questionMap.get(id))
        .filter((q): q is McqQuestion => Boolean(q));
    }
    if (file.shuffledOrder && file.shuffledOrder.length > 0) {
      const seen = new Set<string>();
      const out: McqQuestion[] = [];
      for (const id of file.shuffledOrder) {
        const q = questionMap.get(id);
        if (q && !seen.has(id)) {
          seen.add(id);
          out.push(q);
        }
      }
      for (const q of questions) {
        if (!seen.has(q.id)) out.push(q);
      }
      return out;
    }
    return questions;
  }, [retryIds, file.shuffledOrder, questionMap, questions]);

  useEffect(() => {
    if (orderedQuestions.length === 0) return;
    setActiveIndex((prev) =>
      Math.max(0, Math.min(orderedQuestions.length - 1, prev))
    );
  }, [orderedQuestions.length]);

  const flaggedSet = useMemo(
    () => new Set(file.flaggedQuestionIds ?? []),
    [file.flaggedQuestionIds]
  );

  const activeAttempts = retryIds ? retryAttempts : file.attempts;
  const totalCount = orderedQuestions.length;
  const answeredCount = orderedQuestions.filter(
    (q) => activeAttempts[q.id] !== undefined
  ).length;
  const correctCount = orderedQuestions.filter(
    (q) => activeAttempts[q.id] === q.correctIndex
  ).length;
  const incorrectCount = orderedQuestions.filter(
    (q) =>
      activeAttempts[q.id] !== undefined && activeAttempts[q.id] !== q.correctIndex
  ).length;
  const unansweredCount = Math.max(0, totalCount - answeredCount);
  const accuracyPct =
    answeredCount > 0 ? Math.round((correctCount / answeredCount) * 100) : 0;
  const progressPct =
    totalCount > 0 ? Math.min(100, Math.round((answeredCount / totalCount) * 100)) : 0;

  const activeQuestion = orderedQuestions[activeIndex] ?? null;

  const goToIndex = (idx: number) => {
    const safe = Math.max(0, Math.min(Math.max(0, orderedQuestions.length - 1), idx));
    setActiveIndex(safe);
    setNavigatorOpen(false);
    if (!retryIds) updateMcqLastIndex(file.id, safe);
  };

  const handleSelectOption = (question: McqQuestion, optionIndex: number) => {
    if (retryIds) {
      if (retryAttempts[question.id] !== undefined) return;
      setRetryAttempts((prev) => ({ ...prev, [question.id]: optionIndex }));
      return;
    }

    if (sessionMode === "exam" && file.examSubmitted) return;
    if (sessionMode === "practice" && file.attempts[question.id] !== undefined) {
      return;
    }

    const res = recordMcqAnswer(file.id, question.id, optionIndex, question, {
      deferReward: sessionMode === "exam",
    });
    if (res.newlyEarnedEffortFp > 0) {
      setEarnedEffortFp((prev) => prev + res.newlyEarnedEffortFp);
    }
    if (res.newlyEarnedCompletionFp > 0) {
      setEarnedCompletionFp((prev) => prev + res.newlyEarnedCompletionFp);
    }
  };

  const handleSubmitExam = () => {
    const res = submitMcqExam(file.id, questions);
    if (res.newlyEarnedEffortFp > 0) {
      setEarnedEffortFp((prev) => prev + res.newlyEarnedEffortFp);
    }
    if (res.newlyEarnedCompletionFp > 0) {
      setEarnedCompletionFp((prev) => prev + res.newlyEarnedCompletionFp);
    }
    setShowSummary(true);
  };

  const handleToggleShuffle = () => {
    if (retryIds) return;
    if (file.shuffledOrder && file.shuffledOrder.length > 0) {
      setMcqShuffledOrder(file.id, undefined);
    } else {
      setMcqShuffledOrder(
        file.id,
        shuffleIds(questions.map((q) => q.id))
      );
    }
    setActiveIndex(0);
  };

  const handleRetryWrong = () => {
    const wrong = questions
      .filter(
        (q) =>
          file.attempts[q.id] !== undefined &&
          file.attempts[q.id] !== q.correctIndex
      )
      .map((q) => q.id);
    if (wrong.length === 0) return;
    setRetryIds(wrong);
    setRetryAttempts({});
    setActiveIndex(0);
    setShowSummary(false);
    setViewMode("single");
  };

  const handleExitRetry = () => {
    setRetryIds(null);
    setRetryAttempts({});
    setActiveIndex(0);
    setShowSummary(false);
  };

  const handleReset = () => {
    if (!confirmReset) {
      setConfirmReset(true);
      window.setTimeout(() => setConfirmReset(false), 3000);
      return;
    }
    resetFileProgress(file.id);
    setRetryIds(null);
    setRetryAttempts({});
    setActiveIndex(0);
    setShowSummary(false);
    setConfirmReset(false);
    setEarnedCompletionFp(0);
    setEarnedEffortFp(0);
  };

  const BackIcon = isAr ? ArrowRight : ArrowLeft;
  const PrevIcon = isAr ? ArrowRight : ArrowLeft;
  const NextIcon = isAr ? ArrowLeft : ArrowRight;

  const renderQuestionCard = (q: McqQuestion, displayIdx: number) => {
    const chosen = activeAttempts[q.id];
    const hasAnswered = chosen !== undefined;
    const isCorrect = hasAnswered && chosen === q.correctIndex;
    const revealThis = canRevealFeedback && hasAnswered;
    const hasExplanation = Boolean(q.explanation?.trim());
    const mnemonicText = q.mnemonic?.trim() || q.highYield?.trim() || "";
    const isFlagged = flaggedSet.has(q.id);
    const displayNum =
      q.questionNumber !== undefined ? q.questionNumber : displayIdx + 1;

    return (
      <section key={q.id} className="space-y-4">
        {/* Question Stem Card */}
        <div className="rounded-2xl border border-[#262A33] bg-[#16181D] p-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <span className="font-mono text-xs font-bold text-[#E5A93C]">
              {isAr ? `سؤال ${displayNum}` : `Question ${displayNum}`}
            </span>
            <button
              type="button"
              onClick={() => toggleMcqFlag(file.id, q.id)}
              aria-label={isAr ? "تمييز السؤال" : "Flag question"}
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition-colors ${
                isFlagged
                  ? "border-[#E5A93C] bg-[#E5A93C]/15 text-[#E5A93C]"
                  : "border-[#262A33] bg-[#0E0F12] text-[#9CA3AF] hover:text-[#F4F5F7]"
              }`}
            >
              <Flag
                className="h-3 w-3"
                fill={isFlagged ? "currentColor" : "none"}
              />
              {isFlagged
                ? isAr
                  ? "مميز"
                  : "Flagged"
                : isAr
                  ? "تمييز"
                  : "Flag"}
            </button>
          </div>
          <p
            dir="auto"
            className="whitespace-pre-line text-[16px] font-medium leading-[1.68] text-[#F4F5F7]"
          >
            {q.stem}
          </p>
        </div>

        {/* Spoiler-Free Visual Reference (shown BEFORE options) */}
        {q.visualReference && (
          <div className="flex items-start gap-3 rounded-xl border border-[#262A33] bg-[#16181D] px-4 py-3">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#262A33] bg-[#0E0F12] text-[#E5A93C]">
              <FileImage className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#E5A93C]">
                {isAr ? "صورة مطلوبة من الملف الأصلي" : "Image Required"}
              </p>
              <p dir="auto" className="mt-0.5 text-xs font-semibold text-[#F4F5F7]">
                {q.visualReference.title}
              </p>
              <p className="mt-1 text-[11px] text-[#9CA3AF]">
                {isAr
                  ? `راجع الصفحة رقم ${q.visualReference.pdfPage} من الملف الأصلي قبل الإجابة.`
                  : `Refer to original PDF page ${q.visualReference.pdfPage} before answering this question.`}
              </p>
            </div>
          </div>
        )}

        {/* Answer Option Cards */}
        <div className="space-y-2.5">
          {q.options.map((opt, optIdx) => {
            const isSelected = chosen === optIdx;
            const isCorrectOption = optIdx === q.correctIndex;
            let stateClasses =
              "border-[#262A33] bg-[#16181D] text-[#F4F5F7] hover:border-[#E5A93C]/50 hover:bg-[#1D2028]";
            let badgeClasses = "border-[#262A33] bg-[#0E0F12] text-[#9CA3AF]";
            let statusIcon: React.ReactNode = null;
            let statusLabel: string | null = null;

            if (!canRevealFeedback && isSelected) {
              stateClasses =
                "border-[#E5A93C] bg-[#E5A93C]/10 text-[#F4F5F7]";
              badgeClasses = "border-[#E5A93C] bg-[#E5A93C] text-[#0E0F12]";
            } else if (revealThis && isCorrectOption) {
              stateClasses =
                "border-[#4ADE80] bg-[#4ADE80]/10 text-[#F4F5F7]";
              badgeClasses = "border-[#4ADE80] bg-[#4ADE80] text-[#0E0F12]";
              statusIcon = <CheckCircle2 className="h-4 w-4 shrink-0 text-[#4ADE80]" />;
              statusLabel = isAr ? "إجابة صحيحة" : "Correct";
            } else if (revealThis && isSelected && !isCorrectOption) {
              stateClasses =
                "border-[#EF4444] bg-[#EF4444]/10 text-[#F4F5F7]";
              badgeClasses = "border-[#EF4444] bg-[#EF4444] text-[#F4F5F7]";
              statusIcon = <XCircle className="h-4 w-4 shrink-0 text-[#EF4444]" />;
              statusLabel = isAr ? "إجابة خاطئة" : "Incorrect";
            } else if (revealThis) {
              stateClasses =
                "border-[#262A33] bg-[#16181D] text-[#9CA3AF] opacity-75";
            }

            return (
              <button
                key={optIdx}
                type="button"
                disabled={canRevealFeedback && hasAnswered}
                onClick={() => handleSelectOption(q, optIdx)}
                aria-label={`${LETTERS[optIdx] ?? optIdx + 1}: ${opt}${
                  statusLabel ? ` — ${statusLabel}` : ""
                }`}
                className={`flex w-full items-start gap-3 rounded-xl border px-4 py-3.5 text-start transition-colors ${stateClasses}`}
              >
                <span
                  className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border font-mono text-xs font-bold ${badgeClasses}`}
                >
                  {LETTERS[optIdx] ?? optIdx + 1}
                </span>
                <span
                  dir="auto"
                  className="min-w-0 flex-1 text-[15px] leading-relaxed"
                >
                  {opt}
                </span>
                {statusIcon}
              </button>
            );
          })}
        </div>

        {/* Post-Answer Feedback (ONLY when permitted & answered) */}
        {revealThis && (
          <div className="space-y-3 pt-1">
            <p
              className={`flex items-center gap-1.5 text-xs font-bold ${
                isCorrect ? "text-[#4ADE80]" : "text-[#EF4444]"
              }`}
            >
              {isCorrect ? (
                <>
                  <CheckCircle2 className="h-4 w-4" />
                  {isAr ? "إجابة صحيحة" : "Correct"}
                </>
              ) : (
                <>
                  <XCircle className="h-4 w-4" />
                  {isAr
                    ? `إجابة خاطئة · الصحيحة: ${LETTERS[q.correctIndex] ?? q.correctIndex + 1}`
                    : `Incorrect · Correct Answer: ${LETTERS[q.correctIndex] ?? q.correctIndex + 1}`}
                </>
              )}
            </p>

            {/* Original Explanation Card — omitted completely when empty! */}
            {hasExplanation && (
              <div className="rounded-xl border border-[#262A33] bg-[#16181D] p-4">
                <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-[#9CA3AF]">
                  {isAr ? "الشرح الأصلي" : "Explanation"}
                </p>
                <p
                  dir="auto"
                  className="whitespace-pre-line text-sm leading-relaxed text-[#E5E7EB]"
                >
                  {q.explanation}
                </p>
              </div>
            )}

            {/* Separate Post-Answer Mnemonic Card */}
            {mnemonicText && (
              <div className="rounded-xl border border-[#E5A93C]/40 bg-[#1D2028] p-4">
                <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#E5A93C]">
                  <Lightbulb className="h-3.5 w-3.5" />
                  {isAr ? "وسيلة تذكّر" : "Mnemonic"}
                </p>
                <p
                  dir="auto"
                  className="whitespace-pre-line text-sm leading-relaxed text-[#F4F5F7]"
                >
                  {mnemonicText}
                </p>
              </div>
            )}
          </div>
        )}
      </section>
    );
  };

  return (
    <div className="flex min-h-[100dvh] flex-col bg-[#0E0F12] text-[#F4F5F7]">
      {/* Sticky Runner Header */}
      <header className="sticky top-0 z-30 border-b border-[#262A33] bg-[#0E0F12] pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex h-14 max-w-[760px] items-center justify-between gap-2 px-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={retryIds ? handleExitRetry : onBack}
              aria-label={isAr ? "رجوع" : "Back"}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#262A33] bg-[#16181D] text-[#F4F5F7] hover:bg-[#1D2028]"
            >
              <BackIcon className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <h1 dir="auto" className="truncate text-sm font-bold text-[#F4F5F7]">
                {retryIds
                  ? isAr
                    ? `مراجعة الأخطاء · ${file.title}`
                    : `Retry Wrong · ${file.title}`
                  : file.title}
              </h1>
              <p className="font-mono text-[11px] text-[#9CA3AF]">
                {totalCount > 0 ? `${activeIndex + 1} / ${totalCount}` : "—"}
                {canRevealFeedback && answeredCount > 0 && (
                  <span className="ms-2 text-[#4ADE80]">
                    {correctCount}/{answeredCount} ({accuracyPct}%)
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => setNavigatorOpen(true)}
              aria-label={isAr ? "خريطة الأسئلة" : "Question navigator"}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#262A33] bg-[#16181D] text-[#9CA3AF] hover:text-[#F4F5F7]"
            >
              <LayoutGrid className="h-4 w-4" />
            </button>
          </div>
        </div>
        <div className="h-[2px] w-full bg-[#262A33]">
          <div
            className={`h-full transition-all duration-300 ${
              progressPct >= 100 ? "bg-[#4ADE80]" : "bg-[#E5A93C]"
            }`}
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </header>

      <main className="mx-auto w-full max-w-[720px] flex-1 px-4 pb-32 pt-4 sm:px-6 sm:pt-6">
        {/* Compact Mode / Controls Bar */}
        {!showSummary && !loadingBody && orderedQuestions.length > 0 && !retryIds && (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <div className="flex rounded-lg border border-[#262A33] bg-[#16181D] p-0.5 text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setMcqSessionMode(file.id, "practice")}
                  className={`rounded-md px-2.5 py-1 transition-colors ${
                    sessionMode === "practice"
                      ? "bg-[#E5A93C] text-[#0E0F12]"
                      : "text-[#9CA3AF] hover:text-[#F4F5F7]"
                  }`}
                >
                  {isAr ? "تدريب" : "Practice"}
                </button>
                <button
                  type="button"
                  onClick={() => setMcqSessionMode(file.id, "exam")}
                  className={`rounded-md px-2.5 py-1 transition-colors ${
                    sessionMode === "exam"
                      ? "bg-[#E5A93C] text-[#0E0F12]"
                      : "text-[#9CA3AF] hover:text-[#F4F5F7]"
                  }`}
                >
                  {isAr ? "اختبار" : "Exam"}
                </button>
              </div>
              <div className="flex rounded-lg border border-[#262A33] bg-[#16181D] p-0.5 text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => setViewMode("single")}
                  className={`rounded-md px-2 py-1 ${
                    viewMode === "single"
                      ? "bg-[#1D2028] text-[#F4F5F7]"
                      : "text-[#6B7280] hover:text-[#F4F5F7]"
                  }`}
                >
                  {isAr ? "فردي" : "Single"}
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("list")}
                  className={`rounded-md px-2 py-1 ${
                    viewMode === "list"
                      ? "bg-[#1D2028] text-[#F4F5F7]"
                      : "text-[#6B7280] hover:text-[#F4F5F7]"
                  }`}
                >
                  {isAr ? "قائمة" : "List"}
                </button>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleToggleShuffle}
                aria-label={isAr ? "خلط الترتيب" : "Shuffle order"}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                  file.shuffledOrder?.length
                    ? "border-[#E5A93C] bg-[#E5A93C]/15 text-[#E5A93C]"
                    : "border-[#262A33] bg-[#16181D] text-[#9CA3AF] hover:text-[#F4F5F7]"
                }`}
              >
                <Shuffle className="h-3 w-3" />
                {isAr ? "خلط" : "Shuffle"}
              </button>
              <button
                type="button"
                onClick={handleReset}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                  confirmReset
                    ? "border-[#EF4444] bg-[#EF4444]/15 text-[#EF4444]"
                    : "border-[#262A33] bg-[#16181D] text-[#9CA3AF] hover:text-[#F4F5F7]"
                }`}
              >
                <RotateCcw className="h-3 w-3" />
                {confirmReset
                  ? isAr
                    ? "تأكيد"
                    : "Confirm"
                  : isAr
                    ? "إعادة"
                    : "Reset"}
              </button>
            </div>
          </div>
        )}

        {loadingBody ? (
          <div className="space-y-4">
            <div className="h-32 animate-pulse rounded-2xl bg-[#16181D]" />
            <div className="h-14 animate-pulse rounded-xl bg-[#16181D]" />
            <div className="h-14 animate-pulse rounded-xl bg-[#16181D]" />
          </div>
        ) : showSummary ? (
          <div className="mx-auto max-w-md space-y-5 rounded-2xl border border-[#262A33] bg-[#16181D] p-6">
            <div className="text-center">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#E5A93C]">
                {retryIds
                  ? isAr
                    ? "انتهت مراجعة الأخطاء"
                    : "Retry Complete"
                  : isAr
                    ? "ملخص الجلسة"
                    : "Session Summary"}
              </p>
              <h2 dir="auto" className="mt-1 text-lg font-bold text-[#F4F5F7]">
                {file.title}
              </h2>
              <p className="mt-3 font-mono text-4xl font-extrabold text-[#F4F5F7]">
                {accuracyPct}%
              </p>
              <p className="mt-0.5 text-xs text-[#9CA3AF]">
                {isAr
                  ? `الدقة • ${answeredCount} / ${totalCount} سؤال مُجاب`
                  : `Accuracy • ${answeredCount} / ${totalCount} answered`}
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2 rounded-xl border border-[#262A33] bg-[#0E0F12] p-3 text-center">
              <div>
                <p className="font-mono text-lg font-bold text-[#4ADE80]">
                  {correctCount}
                </p>
                <p className="text-[10px] text-[#9CA3AF]">
                  {isAr ? "صحيحة" : "Correct"}
                </p>
              </div>
              <div>
                <p className="font-mono text-lg font-bold text-[#EF4444]">
                  {incorrectCount}
                </p>
                <p className="text-[10px] text-[#9CA3AF]">
                  {isAr ? "خاطئة" : "Incorrect"}
                </p>
              </div>
              <div>
                <p className="font-mono text-lg font-bold text-[#9CA3AF]">
                  {unansweredCount}
                </p>
                <p className="text-[10px] text-[#9CA3AF]">
                  {isAr ? "بدون إجابة" : "Skipped"}
                </p>
              </div>
            </div>

            {!retryIds && (
              <div className="space-y-2 rounded-xl border border-[#262A33] bg-[#0E0F12] p-3.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[#9CA3AF]">
                    {isAr ? "نقاط التركيز المكتسبة" : "Focus Points Earned"}
                  </span>
                  <span
                    dir="ltr"
                    className={`font-mono font-bold ${
                      earnedCompletionFp > 0 ? "text-[#E5A93C]" : "text-[#6B7280]"
                    }`}
                  >
                    {earnedCompletionFp > 0 ? `+${earnedCompletionFp}` : "0"}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#9CA3AF]">
                    {isAr ? "مكافأة الاجتهاد المكتسبة" : "Extra Effort Earned"}
                  </span>
                  <span
                    dir="ltr"
                    className={`font-mono font-bold ${
                      earnedEffortFp > 0 ? "text-[#4ADE80]" : "text-[#6B7280]"
                    }`}
                  >
                    {earnedEffortFp > 0 ? `+${earnedEffortFp}` : "0"}
                  </span>
                </div>
              </div>
            )}

            <div className="flex flex-col gap-2">
              {!retryIds && incorrectCount > 0 && (
                <button
                  type="button"
                  onClick={handleRetryWrong}
                  className="w-full rounded-xl bg-[#E5A93C] py-2.5 text-xs font-bold text-[#0E0F12] transition-opacity hover:opacity-90"
                >
                  {isAr
                    ? `إعادة الأسئلة الخاطئة (${incorrectCount})`
                    : `Retry Wrong Answers (${incorrectCount})`}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setShowSummary(false);
                  setActiveIndex(0);
                }}
                className="w-full rounded-xl border border-[#262A33] bg-[#0E0F12] py-2.5 text-xs font-semibold text-[#F4F5F7] hover:bg-[#1D2028]"
              >
                {isAr ? "مراجعة الأسئلة" : "Review Questions"}
              </button>
              <button
                type="button"
                onClick={retryIds ? handleExitRetry : onBack}
                className="w-full rounded-xl py-2 text-xs font-semibold text-[#9CA3AF] hover:text-[#F4F5F7]"
              >
                {retryIds
                  ? isAr
                    ? "العودة لبنك الأسئلة"
                    : "Exit Retry Mode"
                  : isAr
                    ? "العودة للمكتبة"
                    : "Back to Folder"}
              </button>
              {!retryIds && isInToday && onBackToToday && (
                <button
                  type="button"
                  onClick={onBackToToday}
                  className="w-full rounded-xl py-1.5 text-xs font-semibold text-[#9CA3AF] hover:text-[#F4F5F7]"
                >
                  {isAr ? "العودة لمذاكرة اليوم" : "Back to Today's Study"}
                </button>
              )}
            </div>
          </div>
        ) : orderedQuestions.length === 0 ? (
          <div className="space-y-3 rounded-xl border border-[#262A33] bg-[#16181D] p-6 text-center text-sm text-[#9CA3AF]">
            <p>
              {!isOnline
                ? isAr
                  ? "اتصل بالإنترنت مرة واحدة لتحميل هذا البنك على هذا الجهاز."
                  : "Connect to the internet once to download this bank to this device."
                : isAr
                  ? "تعذر تحميل أسئلة هذه الحزمة. تأكد من رفعها ومزامنتها من الجهاز الأصلي ثم أعد المحاولة."
                  : "Could not load questions for this bank. Make sure it synced from your original device, then retry."}
            </p>
            {isOnline && (
              <button
                type="button"
                onClick={() => setRetryCount((c) => c + 1)}
                className="inline-flex h-9 items-center justify-center rounded-xl bg-[#E5A93C] px-4 text-xs font-extrabold text-[#0E0F12] transition-opacity hover:opacity-90"
              >
                {isAr ? "إعادة المحاولة" : "Retry"}
              </button>
            )}
          </div>
        ) : viewMode === "list" ? (
          <div className="space-y-8">
            {orderedQuestions.map((q, idx) => renderQuestionCard(q, idx))}
          </div>
        ) : (
          activeQuestion && renderQuestionCard(activeQuestion, activeIndex)
        )}
      </main>

      {/* Sticky Bottom Action Bar */}
      {!showSummary && !loadingBody && orderedQuestions.length > 0 && (
        <footer className="fixed inset-x-0 bottom-0 z-30 border-t border-[#262A33] bg-[#0E0F12] pb-[max(0.625rem,env(safe-area-inset-bottom))] pt-2.5">
          <div className="mx-auto flex max-w-[720px] items-center justify-between gap-3 px-4">
            <button
              type="button"
              disabled={viewMode === "list" || activeIndex <= 0}
              onClick={() => goToIndex(activeIndex - 1)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#262A33] bg-[#16181D] px-3.5 py-2.5 text-xs font-semibold text-[#F4F5F7] hover:bg-[#1D2028] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <PrevIcon className="h-3.5 w-3.5" />
              {isAr ? "السابق" : "Previous"}
            </button>

            <button
              type="button"
              onClick={() => setNavigatorOpen(true)}
              className="font-mono text-xs font-bold text-[#9CA3AF] hover:text-[#F4F5F7]"
            >
              {answeredCount} / {totalCount}
            </button>

            {isExamActive &&
            (viewMode === "list" || activeIndex >= orderedQuestions.length - 1) ? (
              <button
                type="button"
                onClick={handleSubmitExam}
                className="rounded-xl bg-[#E5A93C] px-4 py-2.5 text-xs font-bold text-[#0E0F12] transition-opacity hover:opacity-90"
              >
                {isAr ? "تسليم الاختبار" : "Submit Exam"}
              </button>
            ) : viewMode === "list" || activeIndex >= orderedQuestions.length - 1 ? (
              <button
                type="button"
                onClick={() => setShowSummary(true)}
                className="rounded-xl bg-[#E5A93C] px-4 py-2.5 text-xs font-bold text-[#0E0F12] transition-opacity hover:opacity-90"
              >
                {isAr ? "عرض الملخص" : "Finish Session"}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => goToIndex(activeIndex + 1)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#E5A93C] px-4 py-2.5 text-xs font-bold text-[#0E0F12] transition-opacity hover:opacity-90"
              >
                {isAr ? "التالي" : "Next Question"}
                <NextIcon className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </footer>
      )}

      {/* Question Navigator Modal */}
      {navigatorOpen && (
        <div
          className="fixed inset-0 z-[100] flex items-end justify-center bg-[#0E0F12]/92 sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setNavigatorOpen(false);
          }}
        >
          <div className="flex max-h-[82dvh] w-full max-w-md flex-col overflow-hidden rounded-t-2xl border border-[#262A33] bg-[#16181D] pb-[env(safe-area-inset-bottom)] sm:rounded-2xl sm:pb-0">
            <div className="flex items-center justify-between border-b border-[#262A33] px-4 py-3">
              <div>
                <h3 className="text-sm font-bold text-[#F4F5F7]">
                  {isAr ? "خريطة الأسئلة" : "Questions"}
                </h3>
                <p className="font-mono text-[11px] text-[#9CA3AF]">
                  {answeredCount} / {totalCount} {isAr ? "مُجاب" : "answered"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setNavigatorOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#262A33] bg-[#0E0F12] text-[#9CA3AF]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid min-h-0 flex-1 grid-cols-5 gap-2 overflow-y-auto p-4 sm:grid-cols-6">
              {orderedQuestions.map((q, idx) => {
                const ans = activeAttempts[q.id];
                const answered = ans !== undefined;
                const correct = answered && ans === q.correctIndex;
                const flagged = flaggedSet.has(q.id);
                const isCur = idx === activeIndex;
                let cls = "border-[#262A33] bg-[#0E0F12] text-[#9CA3AF]";
                if (canRevealFeedback && answered) {
                  cls = correct
                    ? "border-[#4ADE80]/50 bg-[#4ADE80]/15 text-[#4ADE80]"
                    : "border-[#EF4444]/50 bg-[#EF4444]/15 text-[#EF4444]";
                } else if (answered) {
                  cls = "border-[#E5A93C]/60 bg-[#E5A93C]/15 text-[#E5A93C]";
                }
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => goToIndex(idx)}
                    className={`relative flex h-10 items-center justify-center rounded-lg border font-mono text-xs font-bold transition-colors ${cls} ${
                      isCur ? "ring-2 ring-[#E5A93C]" : ""
                    }`}
                  >
                    {idx + 1}
                    {flagged && (
                      <span className="absolute end-1 top-1 h-1.5 w-1.5 rounded-full bg-[#E5A93C]" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
