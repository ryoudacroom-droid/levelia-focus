"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import { Coins, Flame, Gift, Sparkles, Star, Trophy, X } from "lucide-react";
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
      color: "from-orange-400 to-amber-300",
      hint: isAr
        ? `1 نقطة / 5 دقائق + أول 3 جلسات (≥25د) +10 مكافأة (${daily.pomodoroBonusSessions}/3)`
        : `1 pt / 5 min + first 3 sessions (≥25m) +10 bonus (${daily.pomodoroBonusSessions}/3)`,
    },
    {
      label: isAr ? "مركز المذاكرة (أساسي)" : "Study Hub (Base)",
      value: daily.studyBase,
      cap: daily.studyBaseCap,
      color: "from-sky-400 to-cyan-300",
      hint: isAr
        ? "رفع مذاكرة +10 · رفع أسئلة +10 · إكمال مذاكرة +15 · إكمال أسئلة +15"
        : "Upload Study +10 · Upload MCQs +10 · Complete Study +15 · Complete MCQs +15",
    },
    {
      label: isAr ? "مركز المذاكرة (إضافي فوق الحد)" : "Study Hub (Over-Limit)",
      value: daily.studyOver,
      cap: daily.studyOverCap,
      color: "from-purple-400 to-fuchsia-300",
      hint: isAr
        ? "+1 نقطة لكل ملف مكتمل إضافي بعد بلوغ 50 نقطة أساسية"
        : "+1 pt per extra completed file after hitting the 50-pt base cap",
    },
    {
      label: isAr ? "مكافأة مهام 5/5★ اليومية" : "Daily Tasks 5/5★ Bonus",
      value: daily.daily5Star,
      cap: daily.daily5StarCap,
      color: "from-emerald-400 to-teal-300",
      hint: isAr
        ? "+50 نقطة عند إكمال 5/5★ (تُخصم تلقائياً عند التراجع عن المهام)"
        : "+50 pts on reaching 5/5★ (automatically revoked if unchecked)",
    },
  ];

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label={isAr ? "كيف تكسب نقاط التركيز" : "How to Earn Focus Points"}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-amber-400/35 bg-[#0b1020] shadow-[0_24px_80px_rgba(0,0,0,0.75)]">
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-800/80 px-5 py-4">
          <div>
            <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-100 sm:text-lg">
              <Coins className="h-5 w-5 text-amber-300" />
              {isAr ? "نقاط التركيز · كيف تكسبها" : "Focus Points · How to Earn"}
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              {isAr
                ? `رصيدك الحالي: ${balance.toLocaleString()} نقطة · اليوم: ${daily.totalEarned} / ${daily.totalCap} نقطة`
                : `Balance: ${balance.toLocaleString()} pts · Today: ${daily.totalEarned} / ${daily.totalCap} pts`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.common.close}
            className="rounded-xl border border-slate-700/80 bg-slate-900/80 p-2 text-slate-400 transition hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
          {/* Today's live progress bars */}
          <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-950/70 p-4">
            <p className="text-xs font-extrabold uppercase tracking-wider text-amber-200">
              {isAr ? "تقدم اليوم (الحد الأقصى 205 نقطة/يوم)" : "Today's Progress (True Max: 205 pts/day)"}
            </p>
            {bars.map((b) => {
              const pct = Math.min(100, (b.value / Math.max(1, b.cap)) * 100);
              return (
                <div key={b.label}>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-200">{b.label}</span>
                    <span dir="ltr" className="font-mono font-bold text-slate-300">
                      {b.value} / {b.cap}
                    </span>
                  </div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-800">
                    <div
                      className={`h-full rounded-full bg-gradient-to-r ${b.color} transition-all duration-300`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <p className="mt-1 text-[10px] text-slate-400">{b.hint}</p>
                </div>
              );
            })}
          </div>

          {/* Weekly & Extra Sources */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-2xl border border-orange-400/25 bg-orange-950/15 p-3.5 text-xs">
              <p className="flex items-center gap-1.5 font-extrabold text-orange-200">
                <Flame className="h-4 w-4" />
                {isAr ? "ستريك الأسبوع (150/أسبوع)" : "Weekly Streaks (150/wk)"}
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-300">
                {isAr
                  ? "+50 نقطة لكل ستريك عند الوصول لـ 7 أيام (البومودورو · المهام · مركز المذاكرة)."
                  : "+50 pts per track at 7 days (Pomodoro · Daily Tasks · Study Hub)."}
              </p>
            </div>

            <div className="rounded-2xl border border-purple-400/25 bg-purple-950/15 p-3.5 text-xs">
              <p className="flex items-center gap-1.5 font-extrabold text-purple-200">
                <Trophy className="h-4 w-4" />
                {isAr ? "الموسم الأسبوعي والتصنيف" : "Weekly Season & Rank"}
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-300">
                {isAr
                  ? "إكمال الموسم: +75 · المركز #1: 300 · #2: 200 · #3: 150 · المراكز #4–100: +75."
                  : "Season Lv.100: +75 · #1: 300 · #2: 200 · #3: 150 · #4–100: +75."}
              </p>
            </div>

            <div className="rounded-2xl border border-sky-400/25 bg-sky-950/15 p-3.5 text-xs">
              <p className="flex items-center gap-1.5 font-extrabold text-sky-200">
                <Gift className="h-4 w-4" />
                {isAr ? "فتح الصناديق" : "Crate Openings"}
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-300">
                {isAr
                  ? "صندوق 1★: +2 نقطة · صندوق 2★: +4 نقاط · صندوق 3★: +7 نقاط."
                  : "1★ Crate: +2 pts · 2★ Crate: +4 pts · 3★ Crate: +7 pts."}
              </p>
            </div>

            <div className="rounded-2xl border border-amber-400/25 bg-amber-950/15 p-3.5 text-xs">
              <p className="flex items-center gap-1.5 font-extrabold text-amber-200">
                <Sparkles className="h-4 w-4" />
                {isAr ? "الإنجازات (مرة واحدة)" : "Achievements (One-Time)"}
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-300">
                {isAr
                  ? "مكافآت من 50 إلى 300 نقطة للأيام النشطة وجلسات البومودورو والمهام المكتملة."
                  : "50 → 300 pts milestones for Active Days, Pomodoros & Tasks."}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/50 px-3 py-2 text-[11px] text-slate-400">
            <Star className="h-3.5 w-3.5 text-amber-300" />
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
