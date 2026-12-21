"use client";

import { useMemo, useState } from "react";
import {
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Crown,
  Download,
  Flame,
  Loader2,
  Sparkles,
  Star,
} from "lucide-react";
import { AvatarFrame } from "@/components/AvatarFrame";
import { getNameColorClass } from "@/components/NameColorText";
import { TitleBadge } from "@/components/TitleBadge";
import { exportHistoryFlexCardPng } from "@/lib/history-flex-export";
import { resolveCatalogItem } from "@/lib/items-catalog";
import { toRoman } from "@/lib/rarity";
import {
  DAILY_GENERAL_EXP_CAP,
  DAY_MS,
  formatDateKey,
  getItemCopyCount,
} from "@/lib/rpg-engine";
import { useAuth } from "@/store/useAuthStore";
import { useGameStore } from "@/store/useGameStore";
import { useLanguage } from "@/store/useLanguageStore";
import type { DailyLog } from "@/types/game";

function formatDuration(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m}m`;
  return `${h}h ${m}m`;
}

function getExportNameColorHex(
  rarity: string | undefined,
  exclusive: boolean | undefined
): string {
  if (exclusive) return "#E5A93C";
  if (rarity === "legendary") return "#F5C451";
  if (rarity === "epic") return "#C084FC";
  if (rarity === "rare") return "#38BDF8";
  return "#F4F5F7";
}

export function HistoryFlexCard() {
  const { state, effectiveNow, todayKey, pushToast } = useGameStore();
  const { accountBadges } = useAuth();
  const { lang, t } = useLanguage();
  const h = t.history;

  const [exporting, setExporting] = useState(false);
  const [exportFeedback, setExportFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [showDailyLog, setShowDailyLog] = useState(false);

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

  // Last 14 days activity strip (exact existing calculation)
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

  const titleItem = resolveCatalogItem(
    state.equipped.titleId,
    accountBadges.top3Finishes
  );
  const titleCount = state.equipped.titleId
    ? getItemCopyCount(state, state.equipped.titleId)
    : 1;
  const frameItem = resolveCatalogItem(
    state.equipped.frameId,
    accountBadges.top3Finishes
  );
  const frameCount = state.equipped.frameId
    ? getItemCopyCount(state, state.equipped.frameId)
    : 1;
  const nameColorItem = resolveCatalogItem(
    state.equipped.nameColorId,
    accountBadges.top3Finishes
  );
  const nameColorCount = state.equipped.nameColorId
    ? getItemCopyCount(state, state.equipped.nameColorId)
    : 1;

  const currentPomoStreak = state.streaks.pomodoro.current;
  const exportDateStr = todayKey || formatDateKey(Date.now());

  const handleDownloadCard = async () => {
    if (exporting) return;
    setExporting(true);
    setExportFeedback(null);

    const res = await exportHistoryFlexCardPng({
      lang,
      dateStr: exportDateStr,
      username: state.profile.username,
      level: state.general.level,
      boost: state.general.boost,
      boostLabel: `${t.common.boost} ${toRoman(state.general.boost)}`,
      titleName: titleItem?.name ?? null,
      titleRarity: titleItem?.rarity ?? null,
      frameRarity: frameItem?.rarity ?? null,
      frameExclusive: Boolean(frameItem?.exclusive),
      nameColorHex: getExportNameColorHex(
        nameColorItem?.rarity,
        nameColorItem?.exclusive
      ),
      allTimeStatsTag: h.allTimeStatsTag,
      allTimeExpLabel: h.allTimeExp,
      allTimeExpValue: state.general.allTimeExp.toLocaleString(),
      focusedTimeLabel: h.focusedTime,
      focusedTimeValue: formatDuration(totals.totalMinutes),
      sessionsSub: h.sessionsLogged(totals.totalSessions),
      activeDaysLabel: h.activeDays,
      activeDaysValue: String(totals.activeDays),
      bestPomoSub: h.bestPomo(state.streaks.pomodoro.best),
      totalStarsLabel: h.totalStars,
      totalStarsValue: String(totals.totalStars),
      bestStarsSub: h.bestStars(state.streaks.studyHub.best),
      streakHighlightLabel: h.currentStreakHighlight,
      currentStreakDays: currentPomoStreak,
      heatmapHeading: h.last14Days,
      dailyCapLabel: h.dailyCapLabel(DAILY_GENERAL_EXP_CAP),
      heatmapDays: recentStrip,
    });

    setExporting(false);

    if (res.ok) {
      setExportFeedback({ ok: true, message: h.downloadSuccess });
      pushToast({
        title: h.downloadSuccess,
        description: res.filename,
        tone: "level",
      });
    } else {
      setExportFeedback({ ok: false, message: h.downloadError });
    }
  };

  return (
    <div className="mx-auto w-full max-w-md space-y-4">
      {/* Shareable Portrait Flex Card (Matte Carbon & Warm Amber) */}
      <article className="relative overflow-hidden rounded-3xl border border-[#262A33] bg-[#16181D] p-5 shadow-2xl">
        {/* Subtle top warm amber hairline */}
        <div
          className="absolute inset-x-10 top-0 h-[3px] rounded-b-full bg-[#E5A93C]"
          aria-hidden="true"
        />

        {/* A. Brand Strip */}
        <div className="flex items-center justify-between gap-2 border-b border-[#262A33] pb-3.5 pt-1">
          <div className="flex items-center gap-2" dir="ltr">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/levelia-focus.svg"
              alt="Levelia Focus"
              className="h-7 w-auto shrink-0"
            />
            <span className="flex flex-col leading-none">
              <span className="text-sm font-extrabold tracking-tight text-[#F4F5F7]">
                Levelia
              </span>
              <span className="text-[8px] font-bold uppercase tracking-[0.18em] text-[#E5A93C]">
                FOCUS
              </span>
            </span>
          </div>

          <span className="rounded-full border border-[#262A33] bg-[#0E0F12] px-2.5 py-1 font-mono text-[10px] font-semibold text-[#9CA3AF]">
            {h.allTimeStatsTag}
            <span className="mx-1 text-[#6B7280]">·</span>
            <span dir="ltr">{exportDateStr}</span>
          </span>
        </div>

        {/* B. Player Identity */}
        <div className="flex flex-col items-center py-5 text-center">
          <AvatarFrame
            item={frameItem}
            count={frameCount}
            size="lg"
            boost={state.general.boost}
          />
          <h2
            dir="ltr"
            className={`mt-3 max-w-full truncate text-2xl font-extrabold tracking-tight ${getNameColorClass(
              nameColorItem,
              nameColorCount
            )}`}
          >
            {state.profile.username}
          </h2>
          {titleItem && (
            <div className="mt-1.5">
              <TitleBadge item={titleItem} count={titleCount} size="sm" />
            </div>
          )}

          <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5">
            <span
              dir="ltr"
              className="rounded-full border border-[#262A33] bg-[#0E0F12] px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#F4F5F7]"
            >
              Lv. {state.general.level}
            </span>
            {state.general.boost > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full border border-[#E5A93C]/45 bg-[#E5A93C]/10 px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#E5A93C]">
                <Crown className="h-3 w-3" />
                {t.common.boost} {toRoman(state.general.boost)}
              </span>
            )}
            {currentPomoStreak > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full border border-[#4ADE80]/40 bg-[#4ADE80]/10 px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#4ADE80]">
                <Flame className="h-3 w-3" />
                <span dir="ltr">{currentPomoStreak}d</span>
              </span>
            )}
          </div>
        </div>

        {/* C. Core Achievement Stats (2×2 Grid) */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-2xl border border-[#262A33] bg-[#0E0F12] p-3.5 text-center">
            <p className="flex items-center justify-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[#9CA3AF]">
              <Sparkles className="h-3 w-3 text-[#E5A93C]" />
              {h.allTimeExp}
            </p>
            <p
              dir="ltr"
              className="mt-1 font-mono text-2xl font-extrabold text-[#E5A93C]"
            >
              {state.general.allTimeExp.toLocaleString()}
            </p>
            <p dir="ltr" className="mt-0.5 font-mono text-[10px] text-[#6B7280]">
              {state.general.boost > 0
                ? `${t.common.boost} ${state.general.boost} · Lv. ${state.general.level}`
                : `Lv. ${state.general.level}`}
            </p>
          </div>

          <div className="rounded-2xl border border-[#262A33] bg-[#0E0F12] p-3.5 text-center">
            <p className="flex items-center justify-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[#9CA3AF]">
              <Clock className="h-3 w-3 text-[#F4F5F7]" />
              {h.focusedTime}
            </p>
            <p
              dir="ltr"
              className="mt-1 font-mono text-2xl font-extrabold text-[#F4F5F7]"
            >
              {formatDuration(totals.totalMinutes)}
            </p>
            <p className="mt-0.5 text-[10px] text-[#6B7280]">
              {h.sessionsLogged(totals.totalSessions)}
            </p>
          </div>

          <div className="rounded-2xl border border-[#262A33] bg-[#0E0F12] p-3.5 text-center">
            <p className="flex items-center justify-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[#9CA3AF]">
              <CalendarDays className="h-3 w-3 text-[#4ADE80]" />
              {h.activeDays}
            </p>
            <p
              dir="ltr"
              className="mt-1 font-mono text-2xl font-extrabold text-[#4ADE80]"
            >
              {totals.activeDays}
            </p>
            <p className="mt-0.5 text-[10px] text-[#6B7280]">
              {h.bestPomo(state.streaks.pomodoro.best)}
            </p>
          </div>

          <div className="rounded-2xl border border-[#262A33] bg-[#0E0F12] p-3.5 text-center">
            <p className="flex items-center justify-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[#9CA3AF]">
              <Star className="h-3 w-3 fill-[#E5A93C] text-[#E5A93C]" />
              {h.totalStars}
            </p>
            <p
              dir="ltr"
              className="mt-1 font-mono text-2xl font-extrabold text-[#E5A93C]"
            >
              {totals.totalStars}
            </p>
            <p className="mt-0.5 text-[10px] text-[#6B7280]">
              {h.bestStars(state.streaks.studyHub.best)}
            </p>
          </div>
        </div>

        {/* D. Last 14 Days Activity Heatmap (2 rows × 7 days) */}
        <div className="mt-3 rounded-2xl border border-[#262A33] bg-[#0E0F12] p-3.5">
          <div className="mb-2.5 flex items-center justify-between gap-2 text-[10px]">
            <span className="font-bold text-[#F4F5F7]">{h.last14Days}</span>
            <span className="font-mono text-[#6B7280]">
              {h.dailyCapLabel(DAILY_GENERAL_EXP_CAP)}
            </span>
          </div>

          <div className="grid grid-cols-7 gap-1.5" dir="ltr">
            {recentStrip.map((day) => {
              let tileClass =
                "border-[#262A33] bg-[#1D2028] text-[#6B7280]";
              if (day.capped) {
                tileClass =
                  "border-[#E5A93C] bg-[#4A3410] text-[#E5A93C]";
              } else if (day.exp >= 50) {
                tileClass =
                  "border-[#E5A93C]/55 bg-[#2B2214] text-[#E5A93C]";
              } else if (day.exp > 0) {
                tileClass =
                  "border-[#4ADE80]/45 bg-[#16241B] text-[#4ADE80]";
              }
              return (
                <div
                  key={day.dateKey}
                  title={`${day.dateKey}: ${day.exp}/${DAILY_GENERAL_EXP_CAP} Gen EXP`}
                  className={`flex flex-col items-center justify-center rounded-lg border py-1.5 text-center ${tileClass} ${
                    day.isToday ? "ring-1 ring-[#E5A93C]" : ""
                  }`}
                >
                  <span className="font-mono text-[10px] font-bold leading-tight">
                    {day.exp}
                  </span>
                  <span className="mt-0.5 font-mono text-[7px] text-[#9CA3AF]">
                    {day.shortLabel}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </article>

      {/* External Actions (NOT included in exported PNG) */}
      <div className="space-y-2.5">
        <button
          type="button"
          disabled={exporting}
          onClick={() => void handleDownloadCard()}
          className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#E5A93C] text-xs font-extrabold text-[#0E0F12] transition-opacity hover:opacity-90 disabled:opacity-60"
        >
          {exporting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>{h.generatingCard}</span>
            </>
          ) : (
            <>
              <Download className="h-4 w-4" />
              <span>{h.downloadCardBtn}</span>
            </>
          )}
        </button>

        {exportFeedback && (
          <p
            className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold ${
              exportFeedback.ok
                ? "border-[#4ADE80]/35 bg-[#4ADE80]/10 text-[#4ADE80]"
                : "border-[#EF4444]/40 bg-[#EF4444]/10 text-rose-200"
            }`}
          >
            {exportFeedback.ok && <Check className="h-3.5 w-3.5" />}
            {exportFeedback.message}
          </p>
        )}

        <button
          type="button"
          onClick={() => setShowDailyLog((v) => !v)}
          aria-expanded={showDailyLog}
          className="flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-[#262A33] bg-[#16181D] text-xs font-bold text-[#F4F5F7] transition-colors hover:border-[#E5A93C]/60 hover:text-[#E5A93C]"
        >
          {showDailyLog ? (
            <ChevronUp className="h-4 w-4" />
          ) : (
            <ChevronDown className="h-4 w-4" />
          )}
          <span>{showDailyLog ? h.hideDailyLogBtn : h.viewDailyLogBtn}</span>
        </button>
      </div>

      {/* Expandable Daily Log Ledger (Outside exported PNG) */}
      {showDailyLog && (
        <section className="overflow-hidden rounded-2xl border border-[#262A33] bg-[#16181D]">
          <div className="border-b border-[#262A33] px-4 py-3">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#9CA3AF]">
              {h.dailyLog}
            </h3>
          </div>

          <div className="divide-y divide-[#262A33]">
            {sortedLogs.length === 0 ? (
              <p className="px-4 py-6 text-center text-xs text-[#6B7280]">
                —
              </p>
            ) : (
              sortedLogs.map((log) => {
                const capPct = Math.min(
                  100,
                  (log.generalExpEarned / DAILY_GENERAL_EXP_CAP) * 100
                );
                const isToday = log.date === todayKey;
                return (
                  <div key={log.date} className="space-y-2.5 px-4 py-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          dir="ltr"
                          className="font-mono text-xs font-bold text-[#F4F5F7]"
                        >
                          {log.date}
                        </span>
                        {isToday && (
                          <span className="rounded bg-[#E5A93C]/15 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-[#E5A93C]">
                            {t.common.today}
                          </span>
                        )}
                      </div>
                      <span className="font-mono text-[10px] text-[#9CA3AF]">
                        {h.dayFocusMeta(
                          log.focusedMinutes,
                          log.pomodoroSessions
                        )}
                      </span>
                    </div>

                    <div>
                      <div
                        dir="ltr"
                        className="flex items-baseline justify-between font-mono text-[11px]"
                      >
                        <span className="font-semibold text-[#F4F5F7]">
                          {log.generalExpEarned} / {DAILY_GENERAL_EXP_CAP} Gen
                          EXP
                        </span>
                        <span className="text-[10px] text-[#E5A93C]">
                          +{log.seasonExpEarned} SZN
                        </span>
                      </div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[#262A33]">
                        <div
                          className={`h-full rounded-full ${
                            log.generalExpEarned >= DAILY_GENERAL_EXP_CAP
                              ? "bg-[#4ADE80]"
                              : "bg-[#E5A93C]"
                          }`}
                          style={{ width: `${capPct}%` }}
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                          log.pomodoroStreakDone
                            ? "border-[#4ADE80]/40 bg-[#4ADE80]/10 text-[#4ADE80]"
                            : "border-[#262A33] bg-[#0E0F12] text-[#6B7280]"
                        }`}
                      >
                        <Flame className="h-2.5 w-2.5" />
                        {h.pomoPill}
                      </span>

                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                          log.tasksStreakDone
                            ? "border-[#4ADE80]/40 bg-[#4ADE80]/10 text-[#4ADE80]"
                            : "border-[#262A33] bg-[#0E0F12] text-[#6B7280]"
                        }`}
                      >
                        <CheckCircle2 className="h-2.5 w-2.5" />
                        {h.tasksPill}
                      </span>

                      <span
                        dir="ltr"
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                          log.studyStars > 0
                            ? "border-[#E5A93C]/45 bg-[#E5A93C]/10 text-[#E5A93C]"
                            : "border-[#262A33] bg-[#0E0F12] text-[#6B7280]"
                        }`}
                      >
                        <Star
                          className={`h-2.5 w-2.5 ${
                            log.studyStars > 0
                              ? "fill-[#E5A93C] text-[#E5A93C]"
                              : ""
                          }`}
                        />
                        {log.studyStars}/5★
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
      )}
    </div>
  );
}
