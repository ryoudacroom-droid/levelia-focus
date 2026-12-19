"use client";

import { useMemo } from "react";
import {
  CalendarDays,
  CheckCircle2,
  Clock,
  Flame,
  History,
  Sparkles,
  Star,
} from "lucide-react";
import {
  DAILY_GENERAL_EXP_CAP,
  formatDateKey,
  DAY_MS,
} from "@/lib/rpg-engine";
import { useGameStore } from "@/store/useGameStore";
import { useLanguage } from "@/store/useLanguageStore";
import type { DailyLog } from "@/types/game";

function formatDuration(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m}m`;
  return `${h}h ${m}m`;
}

export function StreakHistoryView() {
  const { state, effectiveNow, todayKey } = useGameStore();
  const { t } = useLanguage();

  const sortedLogs = useMemo<DailyLog[]>(() => {
    return Object.values(state.dailyHistory).sort((a, b) =>
      b.date.localeCompare(a.date)
    );
  }, [state.dailyHistory]);

  const totals = useMemo(() => {
    let totalMinutes = 0;
    let totalSessions = 0;
    let activeDays = 0;
    let totalStars = 0;
    for (const log of sortedLogs) {
      totalMinutes += log.focusedMinutes;
      totalSessions += log.pomodoroSessions;
      totalStars += log.studyStars;
      if (
        log.generalExpEarned > 0 ||
        log.focusedMinutes > 0 ||
        log.pomodoroStreakDone ||
        log.tasksStreakDone ||
        log.studyStreakDone
      ) {
        activeDays += 1;
      }
    }
    return { totalMinutes, totalSessions, activeDays, totalStars };
  }, [sortedLogs]);

  // Last 14 days activity strip
  const recentStrip = useMemo(() => {
    if (!effectiveNow) return [];
    const anchor = effectiveNow;
    return Array.from({ length: 14 }, (_, idx) => {
      const offset = 13 - idx;
      const dateKey = formatDateKey(anchor - offset * DAY_MS);
      const log = state.dailyHistory[dateKey];
      const exp = log?.generalExpEarned ?? 0;
      return {
        dateKey,
        shortLabel: dateKey.slice(5),
        exp,
        isToday: dateKey === todayKey,
        capped: exp >= DAILY_GENERAL_EXP_CAP,
      };
    });
  }, [effectiveNow, state.dailyHistory, todayKey]);

  return (
    <div className="space-y-5 animate-float-in">
      {/* Header */}
      <section className="rpg-panel rounded-2xl p-5 sm:p-6">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-400/40 bg-emerald-500/15 text-emerald-300">
            <History className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-100">
              {t.history.title}
            </h1>
            <p className="text-xs text-slate-400 sm:text-sm">
              {t.history.subtitle}
            </p>
          </div>
        </div>

        {/* Summary KPI Cards */}
        <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-700/70 bg-slate-950/60 p-4">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <Sparkles className="h-3.5 w-3.5 text-sky-400" />
              {t.history.allTimeExp}
            </p>
            <p dir="ltr" className="mt-1.5 font-mono text-2xl font-bold text-slate-100 text-start">
              {state.general.allTimeExp}
            </p>
            <p dir="ltr" className="text-[11px] text-slate-500 text-start">
              {t.common.boost} {state.general.boost} • Lv. {state.general.level}
            </p>
          </div>

          <div className="rounded-xl border border-slate-700/70 bg-slate-950/60 p-4">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <Clock className="h-3.5 w-3.5 text-cyan-400" />
              {t.history.focusedTime}
            </p>
            <p dir="ltr" className="mt-1.5 font-mono text-2xl font-bold text-slate-100 text-start">
              {formatDuration(totals.totalMinutes)}
            </p>
            <p className="text-[11px] text-slate-500">
              {t.history.sessionsLogged(totals.totalSessions)}
            </p>
          </div>

          <div className="rounded-xl border border-slate-700/70 bg-slate-950/60 p-4">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <CalendarDays className="h-3.5 w-3.5 text-emerald-400" />
              {t.history.activeDays}
            </p>
            <p dir="ltr" className="mt-1.5 font-mono text-2xl font-bold text-slate-100 text-start">
              {totals.activeDays}
            </p>
            <p className="text-[11px] text-slate-500">
              {t.history.bestPomo(state.streaks.pomodoro.best)}
            </p>
          </div>

          <div className="rounded-xl border border-slate-700/70 bg-slate-950/60 p-4">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <Star className="h-3.5 w-3.5 text-amber-300" />
              {t.history.totalStars}
            </p>
            <p dir="ltr" className="mt-1.5 font-mono text-2xl font-bold text-amber-300 text-start">
              {totals.totalStars}
            </p>
            <p className="text-[11px] text-slate-500">
              {t.history.bestStars(state.streaks.studyHub.best)}
            </p>
          </div>
        </div>

        {/* 14-Day Heatmap Strip */}
        <div className="mt-5 rounded-xl border border-slate-700/60 bg-slate-950/55 p-4">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">
              {t.history.last14Days}
            </span>
            <span className="text-[11px] text-slate-500">
              {t.history.dailyCapLabel(DAILY_GENERAL_EXP_CAP)}
            </span>
          </div>
          <div className="mt-3 grid grid-cols-7 gap-2 sm:grid-cols-14">
            {recentStrip.map((day) => {
              let tileClass = "border-slate-800 bg-slate-900/60 text-slate-600";
              if (day.capped) {
                tileClass =
                  "border-amber-400/70 bg-amber-500/25 text-amber-200 shadow-[0_0_12px_-4px_rgba(251,191,36,0.5)]";
              } else if (day.exp >= 50) {
                tileClass = "border-sky-400/60 bg-sky-500/25 text-sky-200";
              } else if (day.exp > 0) {
                tileClass =
                  "border-emerald-500/45 bg-emerald-500/15 text-emerald-300";
              }
              return (
                <div
                  key={day.dateKey}
                  title={`${day.dateKey}: ${day.exp}/${DAILY_GENERAL_EXP_CAP} Gen EXP`}
                  className={`flex flex-col items-center justify-center rounded-lg border py-2 text-center ${tileClass} ${
                    day.isToday ? "ring-1 ring-sky-400/70" : ""
                  }`}
                >
                  <span className="font-mono text-[10px] font-bold">
                    {day.exp}
                  </span>
                  <span className="mt-0.5 font-mono text-[8px] opacity-75">
                    {day.shortLabel}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Daily Log Ledger */}
      <section className="rpg-panel overflow-hidden rounded-2xl">
        <div className="border-b border-slate-800/80 px-5 py-3.5">
          <h2 className="text-sm font-bold text-slate-200">{t.history.dailyLog}</h2>
        </div>

        <div className="divide-y divide-slate-800/70">
          {sortedLogs.map((log) => {
            const capPct = Math.min(
              100,
              (log.generalExpEarned / DAILY_GENERAL_EXP_CAP) * 100
            );
            const isToday = log.date === todayKey;
            return (
              <div
                key={log.date}
                className={`flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between ${
                  isToday ? "bg-sky-500/5" : ""
                }`}
              >
                {/* Date + Focus */}
                <div className="min-w-0 sm:w-44">
                  <div className="flex items-center gap-2">
                    <span dir="ltr" className="font-mono text-sm font-bold text-slate-100">
                      {log.date}
                    </span>
                    {isToday && (
                      <span className="rounded bg-sky-500/20 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-sky-300">
                        {t.common.today}
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                    {t.history.dayFocusMeta(log.focusedMinutes, log.pomodoroSessions)}
                  </p>
                </div>

                {/* EXP Bar */}
                <div className="flex-1 sm:max-w-xs">
                  <div dir="ltr" className="flex items-baseline justify-between font-mono text-xs">
                    <span className="font-semibold text-sky-300">
                      {log.generalExpEarned} / {DAILY_GENERAL_EXP_CAP} Gen EXP
                    </span>
                    <span className="text-[11px] text-purple-300">
                      +{log.seasonExpEarned} SZN
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-800">
                    <div
                      className={`h-full rounded-full ${
                        log.generalExpEarned >= DAILY_GENERAL_EXP_CAP
                          ? "bg-gradient-to-r from-amber-400 to-orange-400"
                          : "bg-gradient-to-r from-sky-500 to-emerald-400"
                      }`}
                      style={{ width: `${capPct}%` }}
                    />
                  </div>
                </div>

                {/* Streak & Star Pills */}
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                      log.pomodoroStreakDone
                        ? "border-orange-500/45 bg-orange-500/15 text-orange-300"
                        : "border-slate-800 bg-slate-900/50 text-slate-600"
                    }`}
                  >
                    <Flame className="h-3 w-3" />
                    {t.history.pomoPill}
                  </span>

                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                      log.tasksStreakDone
                        ? "border-emerald-500/45 bg-emerald-500/15 text-emerald-300"
                        : "border-slate-800 bg-slate-900/50 text-slate-600"
                    }`}
                  >
                    <CheckCircle2 className="h-3 w-3" />
                    {t.history.tasksPill}
                  </span>

                  <span
                    dir="ltr"
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-mono text-[11px] font-semibold ${
                      log.studyStars > 0
                        ? "border-amber-400/50 bg-amber-500/15 text-amber-200"
                        : "border-slate-800 bg-slate-900/50 text-slate-600"
                    }`}
                  >
                    <Star
                      className={`h-3 w-3 ${
                        log.studyStars > 0 ? "fill-amber-300 text-amber-300" : ""
                      }`}
                    />
                    {log.studyStars}/5★
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
