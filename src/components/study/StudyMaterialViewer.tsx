"use client";

import { useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Brain,
  CalendarCheck,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Info,
  Sparkles,
} from "lucide-react";
import { useLanguage } from "@/store/useLanguageStore";
import { useStudyHub } from "@/store/useStudyHubStore";
import type { StudyBlock, StudyMaterialFileRecord } from "@/types/study";

interface StudyMaterialViewerProps {
  file: StudyMaterialFileRecord;
  todayKey: string;
  onBack: () => void;
}

function renderBlock(
  block: StudyBlock,
  idx: number,
  defaults: {
    highYield: string;
    warning: string;
    info: string;
    mnemonic: string;
  }
) {
  if (block.kind === "paragraph") {
    return (
      <div key={idx} className="space-y-1.5">
        {block.title && (
          <h4 className="text-sm font-bold tracking-wide text-sky-200">
            {block.title}
          </h4>
        )}
        <p className="text-sm leading-7 text-slate-200 sm:text-[15px]">
          {block.content}
        </p>
      </div>
    );
  }

  if (block.kind === "bullets") {
    return (
      <div
        key={idx}
        className="rounded-xl border border-slate-700/60 bg-slate-950/50 p-4"
      >
        {block.title && (
          <h4 className="mb-2.5 text-xs font-bold uppercase tracking-wider text-slate-300">
            {block.title}
          </h4>
        )}
        <ul className="space-y-2">
          {(block.items ?? []).map((item, i) => (
            <li
              key={i}
              className="flex items-start gap-2.5 text-sm leading-relaxed text-slate-200"
            >
              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-sky-400" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  if (block.kind === "callout") {
    const tone = block.tone ?? "info";
    const styles =
      tone === "high-yield"
        ? {
            box: "border-amber-400/60 bg-amber-500/10 shadow-[0_0_24px_-8px_rgba(251,191,36,0.5)]",
            heading: "text-amber-300",
            body: "text-amber-100",
            Icon: Sparkles,
            defaultTitle: defaults.highYield,
          }
        : tone === "warning"
        ? {
            box: "border-orange-400/55 bg-orange-500/10",
            heading: "text-orange-300",
            body: "text-orange-100",
            Icon: AlertTriangle,
            defaultTitle: defaults.warning,
          }
        : {
            box: "border-sky-400/45 bg-sky-500/10",
            heading: "text-sky-300",
            body: "text-sky-100",
            Icon: Info,
            defaultTitle: defaults.info,
          };
    const Icon = styles.Icon;
    return (
      <div key={idx} className={`rounded-xl border p-4 ${styles.box}`}>
        <p
          className={`flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider ${styles.heading}`}
        >
          <Icon className="h-3.5 w-3.5" />
          {block.title ?? styles.defaultTitle}
        </p>
        <p className={`mt-1.5 text-sm leading-relaxed ${styles.body}`}>
          {block.content}
        </p>
      </div>
    );
  }

  if (block.kind === "mnemonic") {
    return (
      <div
        key={idx}
        className="rounded-xl border border-purple-400/55 bg-gradient-to-br from-purple-500/15 via-fuchsia-500/10 to-slate-950/80 p-4 shadow-[0_0_26px_-8px_rgba(168,85,247,0.55)]"
      >
        <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-purple-300">
          <Brain className="h-3.5 w-3.5" />
          {block.title ?? defaults.mnemonic}
        </p>
        <p className="mt-2 font-mono text-sm font-semibold leading-relaxed text-purple-100">
          {block.content}
        </p>
      </div>
    );
  }

  if (block.kind === "table") {
    const headers = block.headers ?? [];
    const rows = block.rows ?? [];
    return (
      <div key={idx} className="space-y-2">
        {block.title && (
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300">
            {block.title}
          </h4>
        )}
        <div className="overflow-x-auto rounded-xl border border-slate-700/80 bg-slate-950/75">
          <table className="w-full min-w-[460px] border-collapse text-start text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-slate-700/80 bg-slate-900/90">
                {headers.map((header, hIdx) => (
                  <th
                    key={hIdx}
                    className="px-4 py-2.5 font-mono text-[11px] font-bold uppercase tracking-wider text-sky-300"
                  >
                    {header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {rows.map((row, rIdx) => (
                <tr key={rIdx} className="hover:bg-slate-800/35">
                  {row.map((cell, cIdx) => (
                    <td
                      key={cIdx}
                      className={`px-4 py-2.5 leading-snug ${
                        cIdx === 0
                          ? "font-semibold text-slate-100"
                          : "text-slate-300"
                      }`}
                    >
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  return null;
}

export function StudyMaterialViewer({
  file,
  todayKey,
  onBack,
}: StudyMaterialViewerProps) {
  const { toggleStudyPageFinished, toggleFileTodayTarget } = useStudyHub();
  const { t } = useLanguage();
  const [activeIndex, setActiveIndex] = useState(0);

  const isTodayTarget = file.targetDate === todayKey;
  const totalPages = file.pages.length;
  const completedSet = new Set(file.completedPageIds);
  const completedCount = file.pages.filter((p) => completedSet.has(p.id)).length;
  const progressPct =
    totalPages > 0 ? Math.round((completedCount / totalPages) * 100) : 0;

  const safeIndex = Math.min(activeIndex, Math.max(0, totalPages - 1));
  const activePage = file.pages[safeIndex];
  const isPageDone = activePage ? completedSet.has(activePage.id) : false;

  return (
    <div className="space-y-5 animate-float-in">
      {/* Header */}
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

            <span className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 font-mono text-xs font-bold text-emerald-300">
              {t.studyHub.pagesFinished(completedCount, totalPages)}
            </span>
          </div>
        </div>

        <div className="mt-4 h-2 overflow-hidden rounded-full bg-slate-800/90">
          <div
            className="h-full rounded-full bg-gradient-to-r from-purple-500 via-sky-400 to-emerald-400 transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </section>

      {/* Main Split Layout: Page Sidebar + Reading Card */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Desktop Sidebar Stepper */}
        <aside className="hidden lg:col-span-4 lg:block xl:col-span-3">
          <div className="rpg-panel sticky top-6 rounded-2xl p-4">
            <p className="mb-3 px-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              {t.studyHub.readingPages}
            </p>
            <div className="space-y-1.5">
              {file.pages.map((page, idx) => {
                const done = completedSet.has(page.id);
                const active = idx === safeIndex;
                return (
                  <button
                    key={page.id}
                    type="button"
                    onClick={() => setActiveIndex(idx)}
                    className={`flex w-full items-center gap-2.5 rounded-xl border px-3 py-2.5 text-start transition ${
                      active
                        ? "border-sky-400/55 bg-sky-500/15 text-slate-100"
                        : "border-transparent bg-slate-900/40 text-slate-400 hover:border-slate-700 hover:text-slate-200"
                    }`}
                  >
                    <span
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md font-mono text-[11px] font-bold ${
                        done
                          ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/50"
                          : "bg-slate-800 text-slate-400"
                      }`}
                    >
                      {done ? <Check className="h-3.5 w-3.5" /> : page.pageNumber}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-xs font-semibold">
                      {page.heading}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </aside>

        {/* Mobile Horizontal Page Strip */}
        <div className="flex gap-2 overflow-x-auto pb-1 lg:hidden">
          {file.pages.map((page, idx) => {
            const done = completedSet.has(page.id);
            const active = idx === safeIndex;
            return (
              <button
                key={page.id}
                type="button"
                onClick={() => setActiveIndex(idx)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-2 font-mono text-xs font-bold transition ${
                  done
                    ? "border-emerald-400/60 bg-emerald-500/15 text-emerald-200"
                    : "border-slate-700 bg-slate-900 text-slate-300"
                } ${active ? "ring-2 ring-sky-400" : ""}`}
              >
                {done && <Check className="h-3.5 w-3.5" />}
                {t.studyHub.pgShort(page.pageNumber)}
              </button>
            );
          })}
        </div>

        {/* Reading Card */}
        {activePage && (
          <article className="rpg-panel flex flex-col rounded-2xl p-5 sm:p-7 lg:col-span-8 xl:col-span-9">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-4">
              <div>
                <span className="inline-flex items-center rounded-full border border-purple-400/40 bg-purple-500/15 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-purple-200">
                  {t.studyHub.pageOf(activePage.pageNumber, totalPages)}
                </span>
                <h2 className="mt-2 text-xl font-extrabold tracking-tight text-slate-100 sm:text-2xl">
                  {activePage.heading}
                </h2>
              </div>
              {isPageDone && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/50 bg-emerald-500/15 px-3 py-1 text-xs font-bold text-emerald-300">
                  <CheckCircle2 className="h-4 w-4" />
                  {t.studyHub.finished}
                </span>
              )}
            </div>

            {activePage.summary && (
              <p className="mt-4 rounded-xl border border-slate-700/60 bg-slate-950/60 px-4 py-3 text-sm italic text-slate-300">
                {activePage.summary}
              </p>
            )}

            {/* Blocks */}
            <div className="mt-5 flex-1 space-y-5">
              {activePage.blocks.map((block, bIdx) =>
                renderBlock(block, bIdx, {
                  highYield: t.studyHub.defaultHighYield,
                  warning: t.studyHub.defaultWarning,
                  info: t.studyHub.defaultInfo,
                  mnemonic: t.studyHub.defaultMnemonic,
                })
              )}
            </div>

            {/* Bottom Mark Finished + Stepper */}
            <div className="mt-8 flex flex-col gap-3 border-t border-slate-800/80 pt-5 sm:flex-row sm:items-center sm:justify-between">
              <button
                type="button"
                onClick={() => toggleStudyPageFinished(file.id, activePage.id)}
                className={`inline-flex items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-bold transition active:scale-[0.98] ${
                  isPageDone
                    ? "border border-emerald-400/60 bg-emerald-500/20 text-emerald-200 shadow-[0_0_20px_-6px_rgba(52,211,153,0.5)] hover:bg-emerald-500/25"
                    : "bg-gradient-to-r from-emerald-400 to-teal-300 text-slate-950 shadow-[0_0_24px_-4px_rgba(52,211,153,0.6)] hover:from-emerald-300 hover:to-teal-200"
                }`}
              >
                <CheckCircle2 className="h-4 w-4" />
                {isPageDone
                  ? t.studyHub.pageFinishedBtn
                  : t.studyHub.markPageFinishedBtn}
              </button>

              <div className="flex items-center justify-between gap-2 sm:justify-end">
                <button
                  type="button"
                  disabled={safeIndex === 0}
                  onClick={() => setActiveIndex((i) => Math.max(0, i - 1))}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-700/80 bg-slate-900/80 px-3.5 py-2.5 text-xs font-semibold text-slate-200 transition hover:border-slate-500 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4 rtl:rotate-180" />
                  {t.studyHub.prev}
                </button>
                <button
                  type="button"
                  disabled={safeIndex >= totalPages - 1}
                  onClick={() =>
                    setActiveIndex((i) => Math.min(totalPages - 1, i + 1))
                  }
                  className="inline-flex items-center gap-1 rounded-xl bg-sky-500/20 px-3.5 py-2.5 text-xs font-semibold text-sky-200 ring-1 ring-sky-400/40 transition hover:bg-sky-500/30 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {t.studyHub.next}
                  <ChevronRight className="h-4 w-4 rtl:rotate-180" />
                </button>
              </div>
            </div>
          </article>
        )}
      </div>
    </div>
  );
}
