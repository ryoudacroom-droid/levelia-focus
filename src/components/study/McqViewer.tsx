"use client";

import { useState } from "react";
import {
  ArrowLeft,
  CalendarCheck,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  List,
  RotateCcw,
  Sparkles,
  Square,
  XCircle,
} from "lucide-react";
import { useLanguage } from "@/store/useLanguageStore";
import { useStudyHub } from "@/store/useStudyHubStore";
import type { McqFileRecord, McqQuestion } from "@/types/study";

interface McqViewerProps {
  file: McqFileRecord;
  todayKey: string;
  onBack: () => void;
}

const OPTION_LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

export function McqViewer({ file, todayKey, onBack }: McqViewerProps) {
  const { answerMcqQuestion, resetMcqAttempts, toggleFileTodayTarget } =
    useStudyHub();
  const { t } = useLanguage();

  const [viewMode, setViewMode] = useState<"single" | "list">("single");
  const [currentIndex, setCurrentIndex] = useState(0);
  const [confirmReset, setConfirmReset] = useState(false);

  const isTodayTarget = file.targetDate === todayKey;
  const totalQuestions = file.questions.length;

  let answeredCount = 0;
  let correctCount = 0;
  for (const q of file.questions) {
    const chosen = file.attempts[q.id];
    if (chosen !== undefined) {
      answeredCount += 1;
      if (chosen === q.correctIndex) correctCount += 1;
    }
  }
  const accuracyPct =
    answeredCount > 0 ? Math.round((correctCount / answeredCount) * 100) : 0;
  const progressPct =
    totalQuestions > 0 ? Math.round((answeredCount / totalQuestions) * 100) : 0;

  const safeIndex = Math.min(currentIndex, Math.max(0, totalQuestions - 1));
  const activeQuestion = file.questions[safeIndex];

  const renderQuestionCard = (question: McqQuestion, index: number) => {
    const chosenIndex = file.attempts[question.id];
    const isAnswered = chosenIndex !== undefined;
    const isCorrect = isAnswered && chosenIndex === question.correctIndex;

    return (
      <article
        key={question.id}
        className="rpg-panel animate-float-in rounded-2xl p-5 sm:p-6"
      >
        {/* Question Header */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-400/35 bg-sky-500/10 px-3 py-1 font-mono text-[11px] font-bold text-sky-300">
            {t.studyHub.questionOf(index + 1, totalQuestions)}
          </span>
          {isAnswered && (
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
                isCorrect
                  ? "border border-emerald-400/50 bg-emerald-500/15 text-emerald-300"
                  : "border border-rose-400/50 bg-rose-500/15 text-rose-300"
              }`}
            >
              {isCorrect ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {t.studyHub.correct}
                </>
              ) : (
                <>
                  <XCircle className="h-3.5 w-3.5" />
                  {t.studyHub.incorrect}
                </>
              )}
            </span>
          )}
        </div>

        {/* Stem */}
        <h3 className="mt-4 text-base font-bold leading-relaxed text-slate-100 sm:text-lg">
          {question.stem}
        </h3>

        {/* Options */}
        <div className="mt-5 space-y-2.5">
          {question.options.map((opt, optIdx) => {
            const letter = OPTION_LETTERS[optIdx] ?? String(optIdx + 1);
            const isChosen = chosenIndex === optIdx;
            const isRightOption = optIdx === question.correctIndex;

            let optionStyle =
              "border-slate-700/80 bg-slate-950/60 text-slate-200 hover:border-sky-400/60 hover:bg-sky-500/10";
            let letterStyle = "border-slate-600 bg-slate-900 text-slate-300";

            if (isAnswered) {
              if (isRightOption) {
                optionStyle =
                  "border-emerald-400/75 bg-emerald-500/15 text-emerald-100 shadow-[0_0_20px_-8px_rgba(52,211,153,0.55)]";
                letterStyle =
                  "border-emerald-400 bg-emerald-500 text-slate-950";
              } else if (isChosen && !isRightOption) {
                optionStyle =
                  "border-rose-400/75 bg-rose-500/15 text-rose-100 shadow-[0_0_20px_-8px_rgba(244,63,94,0.5)]";
                letterStyle = "border-rose-400 bg-rose-500 text-slate-950";
              } else {
                optionStyle =
                  "border-slate-800/80 bg-slate-950/35 text-slate-500";
                letterStyle = "border-slate-800 bg-slate-900/50 text-slate-600";
              }
            }

            return (
              <button
                key={optIdx}
                type="button"
                disabled={isAnswered}
                onClick={() => answerMcqQuestion(file.id, question.id, optIdx)}
                className={`flex w-full items-start gap-3 rounded-xl border px-4 py-3 text-start text-sm transition ${optionStyle} ${
                  isAnswered ? "cursor-default" : "cursor-pointer"
                }`}
              >
                <span
                  className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border font-mono text-xs font-bold ${letterStyle}`}
                >
                  {letter}
                </span>
                <span className="flex-1 leading-relaxed">{opt}</span>
                {isAnswered && isRightOption && (
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
                )}
                {isAnswered && isChosen && !isRightOption && (
                  <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
                )}
              </button>
            );
          })}
        </div>

        {/* Explanation + High-Yield Reveal */}
        {isAnswered && (
          <div className="mt-5 space-y-3 animate-float-in">
            <div className="rounded-xl border border-slate-700/80 bg-slate-950/75 p-4">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                {t.studyHub.explanation}
              </p>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-200">
                {question.explanation}
              </p>
            </div>

            {question.highYield && (
              <div className="rounded-xl border border-amber-400/55 bg-amber-500/10 p-4 shadow-[0_0_24px_-8px_rgba(251,191,36,0.5)]">
                <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-300">
                  <Sparkles className="h-3.5 w-3.5" />
                  {t.studyHub.highYield}
                </p>
                <p className="mt-1.5 text-sm leading-relaxed text-amber-100">
                  {question.highYield}
                </p>
              </div>
            )}
          </div>
        )}
      </article>
    );
  };

  return (
    <div className="space-y-5 animate-float-in">
      {/* Top Control Header */}
      <section className="rpg-panel rounded-2xl p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/70 bg-slate-900/70 px-2.5 py-1 text-xs font-semibold text-slate-300 transition hover:border-sky-400/50 hover:text-sky-200"
            >
              <ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" />
              {t.studyHub.backToHub}
            </button>
            <h1 className="mt-3 text-xl font-extrabold tracking-tight text-slate-100 sm:text-2xl">
              {file.title}
            </h1>
            {file.subtitle && (
              <p className="mt-0.5 text-xs text-slate-400 sm:text-sm">
                {file.subtitle}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => toggleFileTodayTarget(file.id)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                isTodayTarget
                  ? "border-amber-400/60 bg-amber-500/15 text-amber-200 shadow-[0_0_16px_-6px_rgba(251,191,36,0.5)]"
                  : "border-slate-700 bg-slate-900 text-slate-400 hover:border-amber-400/40 hover:text-amber-200"
              }`}
            >
              <CalendarCheck className="h-3.5 w-3.5" />
              {isTodayTarget ? t.studyHub.todayTargetActive : t.studyHub.setAsToday}
            </button>

            <div className="flex rounded-xl border border-slate-700/80 bg-slate-950/70 p-0.5">
              <button
                type="button"
                onClick={() => setViewMode("single")}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                  viewMode === "single"
                    ? "bg-sky-500/20 text-sky-200"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <Square className="h-3 w-3" />
                {t.studyHub.singleMode}
              </button>
              <button
                type="button"
                onClick={() => setViewMode("list")}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                  viewMode === "list"
                    ? "bg-sky-500/20 text-sky-200"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <List className="h-3 w-3" />
                {t.studyHub.allListMode}
              </button>
            </div>
          </div>
        </div>

        {/* Stats & Progress */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/80 pt-4">
          <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
            <span className="rounded-lg border border-slate-700 bg-slate-950/70 px-2.5 py-1 text-slate-200">
              {t.studyHub.answeredStat}{" "}
              <strong dir="ltr" className="text-sky-300">
                {answeredCount}/{totalQuestions}
              </strong>
            </span>
            <span className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1 text-emerald-300">
              {t.studyHub.scoreStat}{" "}
              <span dir="ltr">
                {correctCount}/{answeredCount || 0} ({accuracyPct}%)
              </span>
            </span>
          </div>

          {confirmReset ? (
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-slate-400">
                {t.studyHub.starsStayEarned}
              </span>
              <button
                type="button"
                onClick={() => {
                  resetMcqAttempts(file.id);
                  setCurrentIndex(0);
                  setConfirmReset(false);
                }}
                className="rounded-lg bg-rose-500/20 px-2.5 py-1 text-xs font-semibold text-rose-200 ring-1 ring-rose-500/50 hover:bg-rose-500/30"
              >
                {t.studyHub.confirmReset}
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="rounded-lg bg-slate-800 px-2.5 py-1 text-xs text-slate-400 hover:text-slate-200"
              >
                {t.studyHub.cancel}
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={answeredCount === 0}
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900/70 px-3 py-1 text-xs font-semibold text-slate-300 transition hover:border-rose-400/40 hover:text-rose-200 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {t.studyHub.resetAttempts}
            </button>
          )}
        </div>

        <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-800/90">
          <div
            className="h-full rounded-full bg-gradient-to-r from-sky-500 via-cyan-400 to-emerald-400 transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </section>

      {/* Single Question Navigator + Card */}
      {viewMode === "single" && activeQuestion ? (
        <div className="space-y-4">
          {/* Numbered Jump Strip */}
          <div className="flex flex-wrap gap-2">
            {file.questions.map((q, idx) => {
              const chosen = file.attempts[q.id];
              const isCurrent = idx === safeIndex;
              let pillClass =
                "border-slate-700/80 bg-slate-900/70 text-slate-400 hover:border-slate-500";
              if (chosen !== undefined) {
                pillClass =
                  chosen === q.correctIndex
                    ? "border-emerald-400/60 bg-emerald-500/20 text-emerald-200"
                    : "border-rose-400/60 bg-rose-500/20 text-rose-200";
              }
              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => setCurrentIndex(idx)}
                  className={`h-9 min-w-9 rounded-lg border px-2 font-mono text-xs font-bold transition ${pillClass} ${
                    isCurrent ? "ring-2 ring-sky-400" : ""
                  }`}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>

          {renderQuestionCard(activeQuestion, safeIndex)}

          {/* Previous / Next Controls */}
          <div className="flex items-center justify-between">
            <button
              type="button"
              disabled={safeIndex === 0}
              onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-900/80 px-4 py-2.5 text-sm font-semibold text-slate-200 transition hover:border-slate-500 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4 rtl:rotate-180" />
              {t.studyHub.prev}
            </button>
            <button
              type="button"
              disabled={safeIndex >= totalQuestions - 1}
              onClick={() =>
                setCurrentIndex((i) => Math.min(totalQuestions - 1, i + 1))
              }
              className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500/20 px-4 py-2.5 text-sm font-semibold text-sky-200 ring-1 ring-sky-400/45 transition hover:bg-sky-500/30 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {t.studyHub.nextQuestion}
              <ChevronRight className="h-4 w-4 rtl:rotate-180" />
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {file.questions.map((q, idx) => renderQuestionCard(q, idx))}
        </div>
      )}
    </div>
  );
}
