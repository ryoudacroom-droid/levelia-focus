"use client";

import { FocusPointsIcon } from "@/components/FocusPointsIcon";
import { useEffect } from "react";
import { createPortal } from "react-dom";
import { Flame, Gift, Sparkles, Star, Trophy, X } from "lucide-react";
import { getDailyFocusPointsSummary } from "@/lib/focus-points";
import { useGameStore } from "@/store/useGameStore";
import { useLanguage } from "@/store/useLanguageStore";

interface FocusPointsModalProps {
  open: boolean;
  onClose: () => void;
}

export function FocusPointsModal({ open, onClose }: FocusPointsModalProps) {
  const { state, todayKey } = useGameStore();
  const { isAr, t } = useLanguage();

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose]);

  if (!open || typeof document === "undefined") return null;

  const balance = Math.max(0, Math.floor(state.focusPoints ?? 0));
  const daily = getDailyFocusPointsSummary(state, todayKey);

  const bars = [
    {
      label: isAr ? "جلسات البومودورو" : "Pomodoro Sessions",
      value: daily.pomodoro,
      cap: daily.pomodoroCap,
      color: "bg-accent-primary",
      hint: isAr
        ? `1 نقطة / 5 دقائق + أول 3 جلسات (≥25د) +10 مكافأة (${daily.pomodoroBonusSessions}/3)`
        : `1 pt / 5 min + first 3 sessions (≥25m) +10 bonus (${daily.pomodoroBonusSessions}/3)`,
    },
    {
      label: isAr ? "مركز الدراسة (أساسي)" : "Study Hub (Base)",
      value: daily.studyBase,
      cap: daily.studyBaseCap,
      color: "bg-accent-primary",
      hint: isAr
        ? `التخطيط: ${daily.studyPlanning}/${daily.studyPlanningCap} (+10/+20) · الإنجاز: ${daily.studyCompletion}/${daily.studyCompletionCap} (+15/+30)`
        : `Planning: ${daily.studyPlanning}/${daily.studyPlanningCap} (+10/+20) · Completion: ${daily.studyCompletion}/${daily.studyCompletionCap} (+15/+30)`,
    },
    {
      label: isAr ? "مكافأة الاجتهاد (مستقلة عن الحد الأساسي)" : "Extra Effort Bonus (Independent)",
      value: daily.studyOver,
      cap: daily.studyOverCap,
      color: "bg-text-secondary",
      hint: isAr
        ? "+1 نقطة لكل 10 صفحات أو 20 سؤال مكتمل (بحد أقصى +10/يوم فوق الـ 200)"
        : "+1 pt per 10 completed pages or 20 MCQ questions (max +10/day above 200)",
    },
    {
      label: isAr ? "مكافأة مهام 5/5★ اليومية" : "Daily Tasks 5/5★ Bonus",
      value: daily.daily5Star,
      cap: daily.daily5StarCap,
      color: "bg-accent-positive",
      hint: isAr
        ? "+50 نقطة عند إكمال 5/5★ (تُخصم تلقائياً عند التراجع عن المهام)"
        : "+50 pts on reaching 5/5★ (automatically revoked if unchecked)",
    },
  ];

  return createPortal(
    <div
      className="safe-modal-pad fixed inset-0 z-[100] flex items-center justify-center bg-background/90 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label={isAr ? "كيف تكسب نقاط التركيز" : "How to Earn Focus Points"}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative flex max-h-[88dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-border-subtle bg-surface shadow-2xl">
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-border-subtle px-5 py-4">
          <div>
            <h2 className="flex items-center gap-2 text-base font-extrabold text-foreground">
              <FocusPointsIcon className="h-4.5 w-4.5 text-accent-primary" />
              {isAr ? "نقاط التركيز · كيف تكسبها" : "Focus Points · How to Earn"}
            </h2>
            <p className="mt-0.5 text-xs text-text-secondary">
              {isAr
                ? `رصيدك الحالي: ${balance.toLocaleString()} نقطة · اليوم: ${daily.totalEarned} / ${daily.totalCap} نقطة`
                : `Balance: ${balance.toLocaleString()} pts · Today: ${daily.totalEarned} / ${daily.totalCap} pts`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.common.close}
            className="flex h-8 w-8 items-center justify-center rounded-full border border-border-subtle bg-background text-text-secondary transition-colors hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-3.5 overflow-y-auto p-5">
          {/* Today's live progress bars */}
          <div className="space-y-3 rounded-xl border border-border-subtle bg-background p-4">
            <p className="text-xs font-bold uppercase tracking-wider text-accent-primary">
              {isAr
                ? "تقدم اليوم (200 أساسي + 10 اجتهاد = 210 حد أقصى)"
                : "Today's Progress (200 base + 10 bonus = 210 max/day)"}
            </p>
            {bars.map((b) => {
              const pct = Math.min(100, (b.value / Math.max(1, b.cap)) * 100);
              return (
                <div key={b.label}>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-foreground">{b.label}</span>
                    <span dir="ltr" className="font-mono font-bold text-text-secondary">
                      {b.value} / {b.cap}
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-border-subtle">
                    <div
                      className={`h-full rounded-full ${b.color} transition-all duration-300`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <p className="mt-1 text-xs text-text-muted">{b.hint}</p>
                </div>
              );
            })}
          </div>

          {/* Weekly & Extra Sources */}
          <div className="grid gap-2.5 sm:grid-cols-2">
            <div className="rounded-xl border border-border-subtle bg-background p-3 text-xs">
              <p className="flex items-center gap-1.5 font-bold text-foreground">
                <Flame className="h-3.5 w-3.5 text-accent-primary" />
                {isAr ? "ستريك الأسبوع (150/أسبوع)" : "Weekly Streaks (150/wk)"}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-text-secondary">
                {isAr
                  ? "+50 نقطة لكل ستريك عند الوصول لـ 7 أيام (البومودورو · المهام · مركز المذاكرة)."
                  : "+50 pts per track at 7 days (Pomodoro · Daily Tasks · Study Hub)."}
              </p>
            </div>

            <div className="rounded-xl border border-border-subtle bg-background p-3 text-xs">
              <p className="flex items-center gap-1.5 font-bold text-foreground">
                <Trophy className="h-3.5 w-3.5 text-accent-primary" />
                {isAr ? "الموسم الأسبوعي والتصنيف" : "Weekly Season & Rank"}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-text-secondary">
                {isAr
                  ? "إكمال الموسم: +75 · المركز #1: 300 · #2: 200 · #3: 150 · المراكز #4–100: +75."
                  : "Season Lv.100: +75 · #1: 300 · #2: 200 · #3: 150 · #4–100: +75."}
              </p>
            </div>

            <div className="rounded-xl border border-border-subtle bg-background p-3 text-xs">
              <p className="flex items-center gap-1.5 font-bold text-foreground">
                <Gift className="h-3.5 w-3.5 text-accent-primary" />
                {isAr ? "فتح الصناديق" : "Crate Openings"}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-text-secondary">
                {isAr
                  ? "صندوق 1★: +2 نقطة · صندوق 2★: +4 نقاط · صندوق 3★: +7 نقاط."
                  : "1★ Crate: +2 pts · 2★ Crate: +4 pts · 3★ Crate: +7 pts."}
              </p>
            </div>

            <div className="rounded-xl border border-border-subtle bg-background p-3 text-xs sm:col-span-2">
              <p className="flex items-center gap-1.5 font-bold text-foreground">
                <Star className="h-3.5 w-3.5 text-accent-primary" />
                {isAr
                  ? "ترقية المستوى العام وتعزيز الشخصية"
                  : "General Level-Ups & Character Boost"}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-text-secondary">
                {isAr
                  ? "+1 نقطة تركيز لكل مستوى عام جديد (Lv 2 ← 100، يتكرر مع كل دورة جديدة) · +10 نقاط تركيز عند فتح تعزيز الشخصية (Character Boost) وعند كل ترقية لاحقة له."
                  : "+1 FP per General Level gained (Lv 2–100, repeating every cycle reset) · +10 FP on unlocking Character Boost and +10 FP for each subsequent Boost level-up."}
              </p>
            </div>

            <div className="rounded-xl border border-border-subtle bg-background p-3 text-xs">
              <p className="flex items-center gap-1.5 font-bold text-foreground">
                <Sparkles className="h-3.5 w-3.5 text-accent-primary" />
                {isAr ? "الإنجازات (مرة واحدة)" : "Achievements (One-Time)"}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-text-secondary">
                {isAr
                  ? "مكافآت من 50 إلى 300 نقطة للأيام النشطة وجلسات البومودورو والمهام المكتملة."
                  : "50 → 300 pts milestones for Active Days, Pomodoros & Tasks."}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-center gap-1.5 rounded-xl border border-border-subtle bg-background px-3 py-2 text-xs text-text-secondary">
            <Star className="h-3.5 w-3.5 text-accent-primary" />
            {isAr
              ? "استخدم نقاطك لفتح الشخصيات الحصرية ثلاثية الأبعاد من قائمة الشخصيات!"
              : "Spend Focus Points to permanently unlock exclusive 3D avatars!"}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
