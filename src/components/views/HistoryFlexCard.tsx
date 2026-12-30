"use client";

import { characterBoostEnabled } from "@/lib/base-characters";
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
import { getBoostAuraMeta, getEffectiveBoostAuraTier } from "@/lib/avatars";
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
  if (exclusive) return "#F5B942";
  if (rarity === "legendary") return "#F5C451";
  if (rarity === "epic") return "#C084FC";
  if (rarity === "rare") return "#38BDF8";
  return "#F3F4F6";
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
  const effectiveAuraTier = characterBoostEnabled ? getEffectiveBoostAuraTier(state) : 0;
  const effectiveAuraMeta = getBoostAuraMeta(effectiveAuraTier);
  const [initialDate] = useState(() => formatDateKey(Date.now()));
  const exportDateStr = todayKey || initialDate;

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
      <article data-oasis-stats="" className="relative overflow-hidden rounded-3xl border border-border-subtle bg-surface p-5 shadow-2xl">
        {/* Subtle top warm amber hairline */}
        <div
          className="absolute inset-x-10 top-0 h-[3px] rounded-b-full bg-accent-primary"
          aria-hidden="true"
        />

        {/* A. Brand Strip */}
        <div className="flex items-center justify-between gap-2 border-b border-border-subtle pb-3.5 pt-1">
          <div className="flex items-center gap-2" dir="ltr">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/levelia-focus.svg"
              alt="Levelia Focus"
              className="h-7 w-auto shrink-0"
            />
            <span className="flex flex-col leading-none">
              <span className="text-sm font-extrabold tracking-tight text-foreground">
                Levelia
              </span>
              <span className="text-xs font-bold uppercase tracking-[0.18em] text-accent-primary">
                FOCUS
              </span>
            </span>
          </div>

          <span className="rounded-full border border-border-subtle bg-background px-2.5 py-1 font-mono text-xs font-semibold text-text-secondary">
            {h.allTimeStatsTag}
            <span className="mx-1 text-text-muted">·</span>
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
              className="rounded-full border border-border-subtle bg-background px-2.5 py-0.5 font-mono text-xs font-bold text-foreground"
            >
              Lv. {state.general.level}
            </span>
            {state.general.boost > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full border border-accent-primary/45 bg-accent-primary/10 px-2.5 py-0.5 font-mono text-xs font-bold text-accent-primary">
                <Crown className="h-3 w-3" />
                {t.common.boost} {toRoman(state.general.boost)}
              </span>
            )}
            {effectiveAuraMeta && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-border-subtle bg-background px-2.5 py-0.5 text-xs font-bold text-foreground">
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{
                    backgroundColor: effectiveAuraMeta.accentHex,
                    boxShadow: `0 0 8px ${effectiveAuraMeta.accentHex}`,
                  }}
                />
                <span>
                  {lang === "ar"
                    ? effectiveAuraMeta.nameAr
                    : effectiveAuraMeta.nameEn}
                </span>
              </span>
            )}
            {currentPomoStreak > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full border border-accent-positive/40 bg-accent-positive/10 px-2.5 py-0.5 font-mono text-xs font-bold text-accent-positive">
                <Flame className="h-3 w-3" />
                <span dir="ltr">{currentPomoStreak}d</span>
              </span>
            )}
          </div>
        </div>

        {/* C. Core Achievement Stats (2×2 Grid) */}
        <div data-metrics="" className="grid grid-cols-2 gap-2.5">
          <div data-metric="" className="rounded-2xl border border-border-subtle bg-background p-3.5 text-center">
            <p className="flex items-center justify-center gap-1 text-xs font-bold uppercase tracking-wider text-text-secondary">
              <Sparkles className="h-3 w-3 text-accent-primary" />
              {h.allTimeExp}
            </p>
            <p
              dir="ltr"
              data-value="" className="mt-1 font-mono text-2xl font-extrabold text-accent-primary"
            >
              {state.general.allTimeExp.toLocaleString()}
            </p>
            <p dir="ltr" className="mt-0.5 font-mono text-xs text-text-muted">
              {state.general.boost > 0
                ? `${t.common.boost} ${state.general.boost} · Lv. ${state.general.level}`
                : `Lv. ${state.general.level}`}
            </p>
          </div>

          <div data-metric="" className="rounded-2xl border border-border-subtle bg-background p-3.5 text-center">
            <p className="flex items-center justify-center gap-1 text-xs font-bold uppercase tracking-wider text-text-secondary">
              <Clock className="h-3 w-3 text-foreground" />
              {h.focusedTime}
            </p>
            <p
              dir="ltr"
              data-value="" className="mt-1 font-mono text-2xl font-extrabold text-foreground"
            >
              {formatDuration(totals.totalMinutes)}
            </p>
            <p className="mt-0.5 text-xs text-text-muted">
              {h.sessionsLogged(totals.totalSessions)}
            </p>
          </div>

          <div data-metric="" className="rounded-2xl border border-border-subtle bg-background p-3.5 text-center">
            <p className="flex items-center justify-center gap-1 text-xs font-bold uppercase tracking-wider text-text-secondary">
              <CalendarDays className="h-3 w-3 text-accent-positive" />
              {h.activeDays}
            </p>
            <p
              dir="ltr"
              data-value="" className="mt-1 font-mono text-2xl font-extrabold text-accent-positive"
            >
              {totals.activeDays}
            </p>
            <p className="mt-0.5 text-xs text-text-muted">
              {h.bestPomo(state.streaks.pomodoro.best)}
            </p>
          </div>

          <div data-metric="" className="rounded-2xl border border-border-subtle bg-background p-3.5 text-center">
            <p className="flex items-center justify-center gap-1 text-xs font-bold uppercase tracking-wider text-text-secondary">
              <Star className="h-3 w-3 fill-accent-primary text-accent-primary" />
              {h.totalStars}
            </p>
            <p
              dir="ltr"
              data-value="" className="mt-1 font-mono text-2xl font-extrabold text-accent-primary"
            >
              {totals.totalStars}
            </p>
            <p className="mt-0.5 text-xs text-text-muted">
              {h.bestStars(state.streaks.studyHub.best)}
            </p>
          </div>
        </div>

        {/* D. Last 14 Days Activity Heatmap (2 rows × 7 days) */}
        <div className="mt-3 rounded-2xl border border-border-subtle bg-background p-3.5">
          <div className="mb-2.5 flex items-center justify-between gap-2 text-xs">
            <span className="font-bold text-foreground">{h.last14Days}</span>
            <span className="font-mono text-text-muted">
              {h.dailyCapLabel(DAILY_GENERAL_EXP_CAP)}
            </span>
          </div>

          <div className="grid grid-cols-7 gap-1.5" dir="ltr">
            {recentStrip.map((day) => {
              let tileClass =
                "border-border-subtle bg-surface-elevated text-text-muted";
              if (day.capped) {
                tileClass =
                  "border-accent-primary bg-[#4A3410] text-accent-primary";
              } else if (day.exp >= 50) {
                tileClass =
                  "border-accent-primary/55 bg-[#2B2214] text-accent-primary";
              } else if (day.exp > 0) {
                tileClass =
                  "border-accent-positive/45 bg-[#16241B] text-accent-positive";
              }
              return (
                <div
                  key={day.dateKey}
                  title={`${day.dateKey}: ${day.exp}/${DAILY_GENERAL_EXP_CAP} Gen EXP`}
                  className={`flex flex-col items-center justify-center rounded-lg border py-1.5 text-center ${tileClass} ${
                    day.isToday ? "ring-1 ring-accent-primary" : ""
                  }`}
                >
                  <span className="font-mono text-xs font-bold leading-tight">
                    {day.exp}
                  </span>
                  <span className="mt-0.5 font-mono text-[7px] text-text-secondary">
                    {day.shortLabel}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </article>

      {/* External Actions (NOT included in exported PNG) */}
      <div data-tools="" className="space-y-2.5">
        <button
          type="button"
          disabled={exporting}
          onClick={() => void handleDownloadCard()}
          className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-accent-primary text-xs font-extrabold text-background transition-opacity hover:opacity-90 disabled:opacity-60"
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
                ? "border-accent-positive/35 bg-accent-positive/10 text-accent-positive"
                : "border-danger/40 bg-danger/10 text-rose-200"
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
          className="flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-border-subtle bg-surface text-xs font-bold text-foreground transition-colors hover:border-accent-primary/60 hover:text-accent-primary"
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
        <section className="overflow-hidden rounded-2xl border border-border-subtle bg-surface">
          <div className="border-b border-border-subtle px-4 py-3">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-text-secondary">
              {h.dailyLog}
            </h3>
          </div>

          <div className="divide-y divide-border-subtle">
            {sortedLogs.length === 0 ? (
              <p className="px-4 py-6 text-center text-xs text-text-muted">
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
                          className="font-mono text-xs font-bold text-foreground"
                        >
                          {log.date}
                        </span>
                        {isToday && (
                          <span className="rounded bg-accent-primary/15 px-1.5 py-0.5 font-mono text-xs font-bold uppercase text-accent-primary">
                            {t.common.today}
                          </span>
                        )}
                      </div>
                      <span className="font-mono text-xs text-text-secondary">
                        {h.dayFocusMeta(
                          log.focusedMinutes,
                          log.pomodoroSessions
                        )}
                      </span>
                    </div>

                    <div>
                      <div
                        dir="ltr"
                        className="flex items-baseline justify-between font-mono text-xs"
                      >
                        <span className="font-semibold text-foreground">
                          {log.generalExpEarned} / {DAILY_GENERAL_EXP_CAP} Gen
                          EXP
                        </span>
                        <span className="text-xs text-accent-primary">
                          +{log.seasonExpEarned} SZN
                        </span>
                      </div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-border-subtle">
                        <div
                          className={`h-full rounded-full ${
                            log.generalExpEarned >= DAILY_GENERAL_EXP_CAP
                              ? "bg-accent-positive"
                              : "bg-accent-primary"
                          }`}
                          style={{ width: `${capPct}%` }}
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold ${
                          log.pomodoroStreakDone
                            ? "border-accent-positive/40 bg-accent-positive/10 text-accent-positive"
                            : "border-border-subtle bg-background text-text-muted"
                        }`}
                      >
                        <Flame className="h-2.5 w-2.5" />
                        {h.pomoPill}
                      </span>

                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold ${
                          log.tasksStreakDone
                            ? "border-accent-positive/40 bg-accent-positive/10 text-accent-positive"
                            : "border-border-subtle bg-background text-text-muted"
                        }`}
                      >
                        <CheckCircle2 className="h-2.5 w-2.5" />
                        {h.tasksPill}
                      </span>

                      <span
                        dir="ltr"
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-xs font-semibold ${
                          log.studyStars > 0
                            ? "border-accent-primary/45 bg-accent-primary/10 text-accent-primary"
                            : "border-border-subtle bg-background text-text-muted"
                        }`}
                      >
                        <Star
                          className={`h-2.5 w-2.5 ${
                            log.studyStars > 0
                              ? "fill-accent-primary text-accent-primary"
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
