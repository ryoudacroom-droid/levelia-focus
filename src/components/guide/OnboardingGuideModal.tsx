"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Capacitor } from "@capacitor/core";
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Cloud,
  Crown,
  Download,
  Flame,
  Gift,
  LayoutGrid,
  List,
  Play,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Star,
  Timer,
  Trophy,
  X,
  Zap,
} from "lucide-react";

import {
  PRIORITY_HASHTAG_REGEX,
  PRIORITY_HASHTAG_SPLIT_REGEX,
} from "@/lib/i18n";
import { useLanguage } from "@/store/useLanguageStore";

function renderLtrHashtags(text: string) {
  return text.split(PRIORITY_HASHTAG_SPLIT_REGEX).map((part, idx) =>
    PRIORITY_HASHTAG_REGEX.test(part) ? (
      <span key={idx} dir="ltr" className="inline-block font-mono">
        {part}
      </span>
    ) : (
      part
    )
  );
}

export const ONBOARDING_SEEN_KEY = "levelia_focus_onboarding_seen";

export type GuideModalMode = "closed" | "tour" | "guide";
type GuideTabId =
  | "pomodoro"
  | "matrix"
  | "stars"
  | "seasons"
  | "studyhub"
  | "install";

interface OnboardingGuideModalProps {
  mode: GuideModalMode;
  onClose: () => void;
  onSwitchMode: (mode: GuideModalMode) => void;
}

const GUIDE_TABS: Array<{
  id: GuideTabId;
  Icon: typeof Timer;
  labelEn: string;
  labelAr: string;
}> = [
  { id: "pomodoro", Icon: Timer, labelEn: "Pomodoro & EXP", labelAr: "بومودورو و EXP" },
  { id: "matrix", Icon: LayoutGrid, labelEn: "To-Do & Matrix", labelAr: "المهام والمصفوفة" },
  { id: "stars", Icon: Star, labelEn: "Daily Stars", labelAr: "نجوم اليوم" },
  { id: "seasons", Icon: Gift, labelEn: "Seasons & Crates", labelAr: "المواسم والصناديق" },
  { id: "studyhub", Icon: BookOpen, labelEn: "Study Hub", labelAr: "مركز الدراسة" },
  { id: "install", Icon: Smartphone, labelEn: "Install & Sync", labelAr: "التثبيت والمزامنة" },
];

const STAR_REWARDS = [
  { stars: "1★", exp: "+10", season: "+20" },
  { stars: "2★", exp: "+13", season: "+26" },
  { stars: "3★", exp: "+15", season: "+30" },
  { stars: "4★", exp: "+18", season: "+36" },
  { stars: "5★", exp: "+20", season: "+40" },
];

export function OnboardingGuideModal({
  mode,
  onClose,
  onSwitchMode,
}: OnboardingGuideModalProps) {
  const { lang, setLang, isAr, dir, t } = useLanguage();
  const [step, setStep] = useState(0);
  const [activeTab, setActiveTab] = useState<GuideTabId>("pomodoro");
  const [isNativeApp, setIsNativeApp] = useState(false);

  useEffect(() => {
    queueMicrotask(() => {
      setIsNativeApp(Capacitor.isNativePlatform());
    });
  }, []);

  const handleLangChange = (next: "en" | "ar") => {
    setLang(next);
  };

  const markTourSeen = () => {
    try {
      window.localStorage.setItem(ONBOARDING_SEEN_KEY, "true");
    } catch {
      // Ignore storage errors
    }
  };

  const handleClose = () => {
    if (mode === "tour") {
      markTourSeen();
    }
    onClose();
  };

  const handleReplayTour = () => {
    setStep(0);
    onSwitchMode("tour");
  };

  const handleOpenFullGuide = () => {
    markTourSeen();
    setActiveTab("pomodoro");
    onSwitchMode("guide");
  };

  useEffect(() => {
    if (mode === "closed") return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (mode === "tour") {
          try {
            window.localStorage.setItem(ONBOARDING_SEEN_KEY, "true");
          } catch {
            // Ignore
          }
        }
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [mode, onClose]);

  if (mode === "closed" || typeof document === "undefined") return null;

  const PrevIcon = isAr ? ChevronRight : ChevronLeft;
  const NextIcon = isAr ? ChevronLeft : ChevronRight;

  const tourSlides = isAr
    ? [
        {
          id: "welcome",
          badge: "أهلاً بك",
          title: "مرحباً بك في Levelia Focus",
          subtitle: "حوّل دراستك اليومية إلى مغامرة RPG ممتعة ومحفّزة",
          points: [
            "اكسب خبرة عامة (General 1×) وخبرة موسم أسبوعي (Season 2×) مع كل جلسة تركيز.",
            "نافس الآخرين في لوحة المتصدرين الأسبوعية والعامة.",
            "افتح ألقاباً وإطارات صور وألوان أسماء نادرة وحصرية لتزيين شخصيتك.",
          ],
          accent: "border-border-subtle bg-background text-accent-primary",
          Icon: Sparkles,
        },
        {
          id: "matrix",
          badge: "التنظيم الذكي",
          title: "قائمة المهام ومصفوفة الأولويات",
          subtitle: "خطّط يومك بوضوح عبر عرض القائمة أو المصفوفة 2×2",
          points: [
            "أضف كل مهمة مع عدد جلسات البومودورو المتوقعة لإنجازها.",
            "بدّل بحرية بين عرض القائمة (List) ومصفوفة 2×2 (Matrix).",
            "صنّف مهامك باستخدام الوسوم: #DoNow (عاجل ومهم)، #DoNext (مهم غير عاجل)، #Quick (سريع)، و #IfFree (اختياري).",
          ],
          accent: "border-border-subtle bg-background text-accent-primary",
          Icon: LayoutGrid,
        },
        {
          id: "stars",
          badge: "نظام النجوم",
          title: "نجوم اليوم (0★–5★) وبنك نصف النجمة",
          subtitle: "مهامك الأساسية هي التي ترفع نجومك اليومية",
          points: [
            "أضف 3 مهام أساسية أو أكثر (#DoNow / #DoNext / #Quick) لفتح ما يصل إلى 5★ (مهمة واحدة = 1★، مهمتان = 3★).",
            "مهام #IfFree لا تخصم من نجومك أبداً، وفي الأيام التي تضم #IfFree فقط يكون الحد الأقصى 1★.",
            "أي نصف نجمة (0.5★) متبقية تُحفظ تلقائياً في البنك وتُدمج مع نصف النجمة التالية لتصبح +1★ كاملة!",
          ],
          accent: "border-accent-primary/40 bg-accent-primary/10 text-accent-primary",
          Icon: Star,
        },
        {
          id: "pomodoro",
          badge: "ابدأ التركيز",
          title: "ساحة البومودورو، الصناديق ومركز الدراسة",
          subtitle: "تحكم كامل في وقتك ومكافآتك اليومية",
          points: [
            "خصّص وقت التركيز (10–120 دقيقة) والراحة (5–60 دقيقة) واربط أي جلسة بمهمة لتتبع Early / On Target / Overtime.",
            "اكسب +1 EXP لكل 10 دقائق تركيز + ستريك يومي (بحد أقصى 100 General EXP يومياً).",
            "افتح صناديق الموسم بعد كل ترقية، واستخدم مركز الدراسة (Study Hub) اختيارياً للأسئلة والملاحظات.",
          ],
          accent: "border-border-subtle bg-background text-accent-primary",
          Icon: Timer,
        },
      ]
    : [
        {
          id: "welcome",
          badge: "Welcome",
          title: "Welcome to Levelia Focus",
          subtitle: "Turn daily studying into a sleek, rewarding RPG",
          points: [
            "Earn permanent General EXP (1×) and Weekly Season EXP (2×) every time you study.",
            "Climb the Live Leaderboard across Weekly Season and All-Time rankings.",
            "Unlock cosmetic Titles, Avatar Frames, and Name Colors to showcase your progress.",
          ],
          accent: "border-border-subtle bg-background text-accent-primary",
          Icon: Sparkles,
        },
        {
          id: "matrix",
          badge: "Prioritize",
          title: "To-Do List & Priority Matrix",
          subtitle: "Plan smarter with List View or the 2×2 Matrix",
          points: [
            "Add daily tasks with estimated Pomodoro sessions (25m units).",
            "Switch anytime between List View and the responsive 2×2 Matrix View.",
            "Organize with #DoNow (Urgent & Important), #DoNext (Important, Not Urgent), #Quick (Urgent, Less Important), and #IfFree (Optional).",
          ],
          accent: "border-border-subtle bg-background text-accent-primary",
          Icon: LayoutGrid,
        },
        {
          id: "stars",
          badge: "Daily Goal",
          title: "Daily Stars (0★–5★) & Half-Star Bank",
          subtitle: "Fair, motivating progression built for real days",
          points: [
            "Complete 3+ core tasks (#DoNow, #DoNext, #Quick) to unlock up to 5★ (1 task = max 1★, 2 tasks = max 3★).",
            "#IfFree tasks never penalize core stars — and cap at 1★ max on #IfFree-only days.",
            "Any leftover 0.5★ is banked automatically and combines with your next 0.5★ for +1★.",
          ],
          accent: "border-accent-primary/40 bg-accent-primary/10 text-accent-primary",
          Icon: Star,
        },
        {
          id: "pomodoro",
          badge: "Level Up",
          title: "Pomodoro Arena, Crates & Optional Study Hub",
          subtitle: "Focus your way, earn loot, and stay consistent",
          points: [
            "Customize Focus (10–120m) and Break (5–60m), and link sessions to tasks to track Early / On Target / Overtime.",
            "Earn +1 EXP per 10 focused minutes plus daily streaks (100 General EXP/day global cap).",
            "Open Season Crates on every level-up, and optionally use Study Hub for MCQs & notes.",
          ],
          accent: "border-border-subtle bg-background text-accent-primary",
          Icon: Timer,
        },
      ];

  const LangToggle = (
    <div
      role="group"
      aria-label="Language toggle"
      className="inline-flex items-center rounded-xl border border-border-subtle bg-background p-0.5"
    >
      <button
        type="button"
        onClick={() => handleLangChange("en")}
        aria-pressed={lang === "en"}
        className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${
          lang === "en"
            ? "bg-accent-primary text-background"
            : "text-text-secondary hover:text-foreground"
        }`}
      >
        EN
      </button>
      <button
        type="button"
        onClick={() => handleLangChange("ar")}
        aria-pressed={lang === "ar"}
        className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${
          lang === "ar"
            ? "bg-accent-primary text-background"
            : "text-text-secondary hover:text-foreground"
        }`}
      >
        عربي
      </button>
    </div>
  );

  if (mode === "tour") {
    const slide = tourSlides[step] ?? tourSlides[0];
    const SlideIcon = slide.Icon;
    const isFirst = step === 0;
    const isLast = step === tourSlides.length - 1;

    return createPortal(
      <div
        className="safe-modal-pad fixed inset-0 z-[100] flex h-[100dvh] w-screen items-center justify-center bg-background/90  sm:p-4"
        role="dialog"
        aria-modal="true"
        aria-label={isAr ? "جولة الترحيب في Levelia Focus" : "Levelia Focus Welcome Tour"}
        dir={dir}
        onClick={handleClose}
      >
        <div
          className="animate-float-in relative flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-border-subtle bg-surface shadow-2xl"
          onClick={(e) => e.stopPropagation()}
        >


          {/* Header */}
          <div className="flex items-center justify-between gap-3 border-b border-border-subtle px-5 py-4">
            <div className="flex items-center gap-2">
              <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-bold ${slide.accent}`}>
                <SlideIcon className="h-3.5 w-3.5" />
                {slide.badge}
              </span>
              <span className="font-mono text-xs text-text-muted">
                {step + 1} / {tourSlides.length}
              </span>
            </div>

            <div className="flex items-center gap-2">
              {LangToggle}
              <button
                type="button"
                onClick={handleClose}
                aria-label={isAr ? "إغلاق" : "Close"}
                className="rounded-lg p-1.5 text-text-secondary transition hover:bg-surface-elevated hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Slide Body */}
          <div className="flex-1 overflow-y-auto px-6 py-6">
            <div className={`mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border ${slide.accent}`}>
              <SlideIcon className="h-6 w-6" />
            </div>

            <h2 className="text-xl font-extrabold tracking-tight text-foreground sm:text-2xl">
              {slide.title}
            </h2>
            <p className="mt-1.5 text-sm text-text-secondary">{slide.subtitle}</p>

            <ul className="mt-5 space-y-2.5">
              {slide.points.map((point, idx) => (
                <li
                  key={idx}
                  className="flex items-start gap-2.5 rounded-xl border border-border-subtle bg-background px-3.5 py-2.5 text-sm leading-relaxed text-foreground"
                >
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent-primary" />
                  <span>{renderLtrHashtags(point)}</span>
                </li>
              ))}
            </ul>

            {isLast && (
              <button
                type="button"
                onClick={handleOpenFullGuide}
                className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-accent-primary transition hover:text-accent-primary"
              >
                <BookOpen className="h-3.5 w-3.5" />
                {isAr ? "اقرأ الدليل الكامل المفصّل" : "Read the full detailed guide"}
              </button>
            )}
          </div>

          {/* Progress Dots & Controls */}
          <div className="flex flex-col gap-3 border-t border-border-subtle bg-background px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center justify-center gap-2 sm:justify-start">
              {tourSlides.map((s, idx) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setStep(idx)}
                  aria-label={isAr ? `الانتقال إلى الخطوة ${idx + 1}` : `Go to step ${idx + 1}`}
                  className={`h-2 rounded-full transition-all ${
                    idx === step
                      ? "w-6 bg-accent-primary"
                      : "w-2 bg-border-subtle hover:bg-text-muted"
                  }`}
                />
              ))}
            </div>

            <div className="flex items-center justify-between gap-2 sm:justify-end">
              {isFirst ? (
                <button
                  type="button"
                  onClick={handleClose}
                  className="rounded-xl px-3 py-2 text-xs font-semibold text-text-secondary transition hover:bg-surface-elevated hover:text-foreground"
                >
                  {isAr ? "تخطي" : "Skip"}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setStep((s) => Math.max(0, s - 1))}
                  className="inline-flex items-center gap-1 rounded-xl border border-border-subtle bg-surface-elevated px-3 py-2 text-xs font-semibold text-foreground transition hover:border-text-muted"
                >
                  <PrevIcon className="h-3.5 w-3.5" />
                  {isAr ? "السابق" : "Back"}
                </button>
              )}

              {!isLast ? (
                <button
                  type="button"
                  onClick={() =>
                    setStep((s) => Math.min(tourSlides.length - 1, s + 1))
                  }
                  className="inline-flex items-center gap-1 rounded-xl bg-accent-primary px-4 py-2 text-xs font-extrabold text-background transition-opacity hover:opacity-90"
                >
                  {isAr ? "التالي" : "Next"}
                  <NextIcon className="h-3.5 w-3.5" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleClose}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-accent-primary px-4 py-2 text-xs font-extrabold text-background transition-opacity hover:opacity-90"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  {isAr ? "ابدأ التركيز" : "Start Focusing"}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>,
      document.body
    );
  }

  // mode === "guide"
  return createPortal(
    <div
      className="safe-modal-pad fixed inset-0 z-[100] flex h-[100dvh] w-screen items-center justify-center bg-background/90  sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={isAr ? "دليل استخدام Levelia Focus" : "How Levelia Focus Works"}
      dir={dir}
      onClick={handleClose}
    >
      <div
        className="animate-float-in relative flex max-h-[90dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-border-subtle bg-surface shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >


        {/* Modal Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-subtle px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border-subtle bg-background text-accent-primary">
              <BookOpen className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold tracking-tight text-foreground sm:text-lg">
                {isAr ? "كيف يعمل Levelia Focus" : "How Levelia Focus Works"}
              </h2>
              <p className="text-xs text-text-secondary">
                {isAr
                  ? "الدليل الكامل لقواعد الخبرة والمهام والنجوم والصناديق"
                  : "Complete guide to EXP, tasks, stars, crates & cloud sync"}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {LangToggle}
            <button
              type="button"
              onClick={handleReplayTour}
              className="inline-flex items-center gap-1.5 rounded-xl border border-border-subtle bg-background px-3 py-1.5 text-xs font-bold text-accent-primary transition-colors hover:border-accent-primary"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {isAr ? "إعادة الجولة" : "Replay Quick Tour"}
            </button>
            <button
              type="button"
              onClick={handleClose}
              aria-label={isAr ? "إغلاق" : "Close"}
              className="rounded-lg p-1.5 text-text-secondary transition hover:bg-surface-elevated hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Tab Bar */}
        <div
          role="tablist"
          aria-label={isAr ? "أقسام الدليل" : "Guide sections"}
          className="flex gap-1.5 overflow-x-auto border-b border-border-subtle bg-background px-4 py-2.5"
        >
          {GUIDE_TABS.map(({ id, Icon, labelEn, labelAr }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(id)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                  active
                    ? "border-accent-primary bg-accent-primary text-background"
                    : "border-transparent bg-surface text-text-secondary hover:border-border-subtle hover:text-foreground"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {isAr ? labelAr : labelEn}
              </button>
            );
          })}
        </div>

        {/* Tab Content */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5 text-sm leading-relaxed text-foreground">
          {activeTab === "pomodoro" && (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-border-subtle bg-background p-4">
                  <div className="flex items-center gap-2 font-bold text-accent-primary">
                    <Timer className="h-4 w-4" />
                    {isAr ? "مؤقت قابل للتخصيص" : "Customizable Timer"}
                  </div>
                  <p className="mt-1.5 text-xs text-text-secondary">
                    {isAr
                      ? "وقت التركيز من 10 إلى 120 دقيقة (الافتراضي 25)، والراحة من 5 إلى 60 دقيقة (الافتراضي 5). يتم قفل تعديل الوقت أثناء تشغيل الجلسة لحماية نزاهة لوحة المتصدرين."
                      : "Focus runs from 10–120 minutes (default 25m) and Break runs from 5–60 minutes (default 5m). Duration controls lock while a session is active or paused for fair play."}
                  </p>
                </div>

                <div className="rounded-xl border border-border-subtle bg-background p-4">
                  <div className="flex items-center gap-2 font-bold text-accent-positive">
                    <Zap className="h-4 w-4" />
                    {isAr ? "قواعد الخبرة والحد اليومي" : "EXP & Global Daily Cap"}
                  </div>
                  <p className="mt-1.5 text-xs text-text-secondary">
                    {isAr
                      ? "تكسب +1 General EXP لكل 10 دقائق تركيز، وتُحفظ الدقائق المتبقية تلقائياً للجلسة القادمة (مثلاً 25د = +2 EXP و5د محفوظة). الحد اليومي الشامل 100 General EXP (= 200 Season EXP)."
                      : "Earn +1 General EXP per 10 focused minutes, with leftover minutes banked across sessions (e.g., 25m = +2 EXP & 5m banked). Global cap: 100 General EXP/day (= 200 Season EXP/day)."}
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-border-subtle bg-background p-4">
                <div className="flex items-center gap-2 font-bold text-accent-primary">
                  <Flame className="h-4 w-4 text-orange-400" />
                  {isAr ? "الستريك اليومي وربط المهام" : "Daily Streak & Task Linking"}
                </div>
                <ul className="mt-2 space-y-2 text-xs text-text-secondary">
                  <li>
                    •{" "}
                    {isAr
                      ? "إكمال أول جلسة تركيز (≥10 دقائق) في اليوم يُثبّت ستريك البومودورو ويمنح +10 General EXP مرة يومياً."
                      : "Completing your first ≥10m focus session locks today's Pomodoro Streak and awards +10 General EXP (once/day)."}
                  </li>
                  <li>
                    •{" "}
                    {isAr
                      ? "اضغط Focus بجانب أي مهمة لربطها بالمؤقت. عند انتهاء الجلسة يزداد عداد الجلسات تلقائياً."
                      : "Tap Focus on any task to link it to the timer. Completing a session increments that task's session count automatically."}
                  </li>
                  <li>
                    •{" "}
                    {isAr
                      ? "اكسب +1 نقطة تركيز لكل مستوى عام (Lv 2 ← 100) وتُعاد المكافأة في كل دورة، بالإضافة إلى +10 نقاط تركيز عند فتح تعزيز الشخصية (Character Boost) وكل ترقية له."
                      : "Earn +1 FP per General Level gained (Lv 2–100, repeating every cycle reset), plus +10 FP on unlocking Character Boost and +10 FP for each subsequent Boost upgrade."}
                  </li>
                  <li>
                    •{" "}
                    {isAr
                      ? "عند إنهاء المهمة تظهر شارة الإنجاز تلقائياً: "
                      : "Checking off a task displays its exact pacing badge: "}
                    <span className="rounded border border-border-subtle bg-background px-1.5 py-0.5 font-mono text-xs font-bold text-accent-primary">
                      Early
                    </span>{" "}
                    <span className="rounded border border-emerald-400/40 bg-accent-positive/10 px-1.5 py-0.5 font-mono text-xs font-bold text-emerald-200">
                      On Target
                    </span>{" "}
                    <span className="rounded border border-amber-400/40 bg-amber-500/15 px-1.5 py-0.5 font-mono text-xs font-bold text-accent-primary">
                      Overtime
                    </span>
                  </li>
                </ul>
              </div>
            </div>
          )}

          {activeTab === "matrix" && (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2 rounded-xl border border-border-subtle bg-background p-3.5 text-xs text-text-secondary">
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-border-subtle bg-background px-2.5 py-1 font-semibold text-accent-primary">
                  <List className="h-3.5 w-3.5" />
                  {isAr ? "عرض القائمة (List)" : "List View"}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-border-subtle bg-background px-2.5 py-1 font-semibold text-accent-primary">
                  <LayoutGrid className="h-3.5 w-3.5" />
                  {isAr ? "مصفوفة 2×2 (Matrix)" : "2×2 Matrix View"}
                </span>
                <p className="w-full pt-1 text-text-secondary">
                  {isAr
                    ? "بدّل بين العرضين من أعلى قائمة المهام. اضغط على وسم أي مهمة في أي وقت لتغيير أولويتها فوراً. إتمام جميع المهام (≥1) يمنح +10 EXP ستريك المهام."
                    : "Switch anytime from the header toggle. Click any task's hashtag pill to cycle its priority inline. Completing all tasks (≥1) locks the Daily Tasks Streak (+10 Gen EXP)."}
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-border-subtle bg-background p-3.5">
                  <div className="flex items-center gap-2">
                    <span dir="ltr" className="inline-block rounded-full border border-rose-400/50 bg-rose-500/20 px-2 py-0.5 font-mono text-xs font-bold text-rose-200">
                      #DoNow
                    </span>
                    <span className="font-bold text-rose-200">
                      {isAr ? "Q1 — دلوقتي" : "Q1 — Do Now"}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-text-secondary">
                    {isAr
                      ? "عاجل ومهم. ابدأ بهذه المهام أولاً — تُحتسب ضمن المهام الأساسية للنجوم."
                      : "Urgent & Important. Highest impact tasks — counts as a core task for Daily Stars."}
                  </p>
                </div>

                <div className="rounded-xl border border-border-subtle bg-background p-3.5">
                  <div className="flex items-center gap-2">
                    <span dir="ltr" className="inline-block rounded-full border border-accent-primary/40 bg-accent-primary/10 px-2 py-0.5 font-mono text-xs font-bold text-accent-primary">
                      #DoNext
                    </span>
                    <span className="font-bold text-cyan-200">
                      {isAr ? "Q2 — الخطوة الجاية" : "Q2 — Do Next"}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-text-secondary">
                    {isAr
                      ? "مهم لكن غير عاجل. خطّط له بتركيز — يُحتسب ضمن المهام الأساسية للنجوم."
                      : "Important, Not Urgent. Deep study & planning — counts as a core task for Daily Stars."}
                  </p>
                </div>

                <div className="rounded-xl border border-border-subtle bg-background p-3.5">
                  <div className="flex items-center gap-2">
                    <span dir="ltr" className="inline-block rounded-full border border-amber-400/50 bg-amber-500/20 px-2 py-0.5 font-mono text-xs font-bold text-accent-primary">
                      #Quick
                    </span>
                    <span className="font-bold text-accent-primary">
                      {isAr ? "Q3 — سريع" : "Q3 — Quick"}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-text-secondary">
                    {isAr
                      ? "عاجل لكن أقل أهمية. مهام قصيرة وسريعة — تُحتسب ضمن المهام الأساسية للنجوم."
                      : "Urgent, Less Important. Fast errands & wrap-ups — counts as a core task for Daily Stars."}
                  </p>
                </div>

                <div className="rounded-xl border border-slate-600/50 bg-surface-elevated/55 p-3.5">
                  <div className="flex items-center gap-2">
                    <span dir="ltr" className="inline-block rounded-full border border-slate-500/50 bg-slate-800 px-2 py-0.5 font-mono text-xs font-bold text-foreground">
                      #IfFree
                    </span>
                    <span className="font-bold text-foreground">
                      {isAr ? "Q4 — لو فضيت" : "Q4 — If Free"}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-text-secondary">
                    {renderLtrHashtags(
                      isAr
                        ? "اختياري / أولوية منخفضة. لا يُحسب مع المهام الأساسية، وحد أقصى 1★ لوحده."
                        : "Optional / Low Priority. Excluded from core stars; capped at 1★ max on #IfFree-only days."
                    )}
                  </p>
                </div>
              </div>
            </div>
          )}

          {activeTab === "stars" && (
            <div className="space-y-4">
              {/* Max Stars Mini Table */}
              <div className="overflow-hidden rounded-xl border border-border-subtle bg-background">
                <div className="border-b border-border-subtle px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-accent-primary">
                  {isAr ? "الحد الأقصى للنجوم حسب عدد المهام الأساسية" : "Max Stars by Core Task Count"}
                </div>
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-border-subtle text-text-secondary">
                      <th className={`px-4 py-2 font-semibold ${isAr ? "text-right" : "text-left"}`}>
                        {isAr ? "عدد المهام الأساسية" : "Core Tasks (#DoNow / #DoNext / #Quick)"}
                      </th>
                      <th className="px-4 py-2 text-center font-semibold">
                        {isAr ? "الحد الأقصى" : "Max Stars"}
                      </th>
                      <th className={`px-4 py-2 font-semibold ${isAr ? "text-left" : "text-right"}`}>
                        {isAr ? "ملاحظة" : "Progression"}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 font-mono">
                    <tr>
                      <td className="px-4 py-2 text-foreground">{isAr ? "مهمة 1" : "1 task"}</td>
                      <td className="px-4 py-2 text-center font-bold text-accent-primary">1★</td>
                      <td className={`px-4 py-2 font-sans text-text-secondary ${isAr ? "text-left" : "text-right"}`}>1★</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-2 text-foreground">{isAr ? "مهمتان 2" : "2 tasks"}</td>
                      <td className="px-4 py-2 text-center font-bold text-accent-primary">3★</td>
                      <td className={`px-4 py-2 font-sans text-text-secondary ${isAr ? "text-left" : "text-right"}`}>1★ → 3★</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-2 text-foreground">{isAr ? "3 مهام أو أكثر" : "3+ tasks"}</td>
                      <td className="px-4 py-2 text-center font-bold text-accent-positive">5★</td>
                      <td className={`px-4 py-2 font-sans text-text-secondary ${isAr ? "text-left" : "text-right"}`}>
                        {isAr ? "يفتح كامل النجوم 5★" : "Unlocks full 5★"}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* #IfFree Rule Callout */}
              <div className="rounded-xl border border-slate-600/50 bg-surface p-3.5 text-xs text-text-secondary">
                <span className="font-bold text-foreground">
                  {renderLtrHashtags(isAr ? "قاعدة #IfFree: " : "#IfFree Rule: ")}
                </span>
                {renderLtrHashtags(
                  isAr
                    ? "إذا كان لديك أي مهمة أساسية (#DoNow / #DoNext / #Quick)، يتم تجاهل #IfFree تماماً في حساب النجوم حتى لا تنقصك. وإذا كان يومك يحتوي على #IfFree فقط، يُقفل الحد الأقصى عند 1★ بمجرد إنهاء مهمة واحدة."
                    : "When any core task exists, #IfFree tasks are completely excluded from both the numerator and denominator. On an #IfFree-only day, completing 1+ task earns 1★ max."
                )}
              </div>

              {/* Star EXP Chips */}
              <div className="grid grid-cols-5 gap-2">
                {STAR_REWARDS.map((row) => (
                  <div
                    key={row.stars}
                    className="rounded-xl border border-amber-400/25 bg-amber-950/15 py-2 text-center"
                  >
                    <div className="font-mono text-xs font-extrabold text-accent-primary">
                      {row.stars}
                    </div>
                    <div className="mt-0.5 font-mono text-xs text-foreground">
                      {row.exp} Gen
                    </div>
                    <div className="font-mono text-xs text-accent-primary">
                      {row.season} SZN
                    </div>
                  </div>
                ))}
              </div>

              {/* 2-Day Half-Star Bank Example */}
              <div className="rounded-xl border border-accent-primary/40 bg-amber-950/15 p-4">
                <div className="flex items-center gap-2 text-xs font-bold text-accent-primary">
                  <Sparkles className="h-4 w-4 text-accent-primary" />
                  {isAr ? "مثال بنك نصف النجمة (0.5★ + 0.5★ = +1★)" : "Half-Star Bank Example (0.5★ + 0.5★ = +1★)"}
                </div>
                <div className="mt-2.5 grid gap-2.5 text-xs sm:grid-cols-2">
                  <div className="rounded-lg border border-border-subtle bg-background p-3">
                    <div className="font-mono text-xs font-bold text-accent-primary">
                      {isAr ? "اليوم 1" : "Day 1"}
                    </div>
                    <p className="mt-1 text-text-secondary">
                      {isAr
                        ? "حققت 2.5★ خام → تحصل على 2★ (+13 EXP) اليوم، وتُحفظ 0.5★ تلقائياً في البنك."
                        : "You earn 2.5★ raw → 2★ (+13 EXP) rewarded today, and +0.5★ is banked automatically."}
                    </p>
                  </div>
                  <div className="rounded-lg border border-border-subtle bg-background p-3">
                    <div className="font-mono text-xs font-bold text-accent-positive">
                      {isAr ? "اليوم 2" : "Day 2"}
                    </div>
                    <p className="mt-1 text-text-secondary">
                      {isAr
                        ? "حققت 2.5★ خام + 0.5★ محفوظة = 3.0★ → تحصل فوراً على 3★ (+15 EXP) ويُصفَّر البنك!"
                        : "You earn 2.5★ raw + 0.5★ banked = 3.0★ → immediately rewarded 3★ (+15 EXP), clearing the bank!"}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === "seasons" && (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-border-subtle bg-background p-4">
                  <div className="flex items-center gap-2 font-bold text-accent-primary">
                    <Trophy className="h-4 w-4" />
                    {isAr ? "الموسم الأسبوعي والمستوى العام" : "Weekly Season & Prestige"}
                  </div>
                  <p className="mt-1.5 text-xs text-text-secondary">
                    {isAr
                      ? "10 EXP = مستوى واحد. المستوى العام دائم (1× EXP) وعند المستوى 100 يعود إلى 1 مع زيادة Boost +1. الموسم الأسبوعي يعطي 2× EXP ويعاد تصفيره كل 7 أيام مع حفظ مقتنياتك."
                      : "10 EXP = 1 Level (flat). General Level is permanent (1× EXP); hitting Lv. 100 resets to Lv. 1 with Boost +1. Weekly Season earns 2× EXP and resets every 7 days while keeping all your gear."}
                  </p>
                </div>

                <div className="rounded-xl border border-border-subtle bg-background p-4">
                  <div className="flex items-center gap-2 font-bold text-accent-primary">
                    <Gift className="h-4 w-4" />
                    {isAr ? "نظام 100 صندوق نجوم (1★ / 2★ / 3★)" : "100-Crate 3-Star Evolution System"}
                  </div>
                  <p className="mt-1.5 text-xs text-text-secondary">
                    {isAr
                      ? "100 صندوق كل موسم: هدية Lv. 1 مجانية (1★) + 95 صندوق 1★ (80% تبقى 1★ • 18% ← 2★ • 2% ← 3★) + 3 صناديق 2★ مضمونة عند Lv. 25/50/75 (90% 2★ • 10% ← 3★) + صندوق 3★ جاكبوت مضمون 100% عند Lv. 100."
                      : "100 crates per season: Lv. 1 free 1★ gift + 95 Standard 1★ (80% stay 1★ · 18% → 2★ · 2% → 3★) + 3 Guaranteed 2★ at Lv. 25/50/75 (90% 2★ · 10% → 3★) + 1 Guaranteed 3★ Jackpot at Lv. 100."}
                  </p>
                  <p className="mt-1.5 text-xs text-text-secondary">
                    {isAr
                      ? "النسخ: 1★ (نسخة واحدة) • 2★ (C7 / R4 / E2 / L1) • 3★ (C30 / R18 / E9 / L4) مع حماية Anti-Max تُعيد توزيع نسب C/R/E الممتلئة بالتساوي وتحمي Legendary (E9 ← R18 ← C30 ← +40 General EXP)."
                      : "Copies: 1★ (1 copy) · 2★ (C7 / R4 / E2 / L1) · 3★ (C30 / R18 / E9 / L4) with Anti-Max equal redistribution across eligible rarities & maxed Legendary cascade (E9 → R18 → C30 → +40 Gen EXP)."}
                  </p>
                  <p className="mt-1.5 text-xs text-accent-primary/90">
                    {isAr
                      ? "باقات 2× EXP (الشحن): تمنح ضعف General EXP و400/يوم لمسار الصناديق وتفتح صناديق Loop 2 (Standard: 100 • Premium: 150 • Legendary: 200)، بينما تبقى لوحة المتصدرين الأسبوعية عادلة بحد 200/يوم للجميع."
                      : "2× EXP Subscriptions (Top-Up): 2× General EXP & 400/day Crate Track + Loop 2 crates (Standard: 100 · Premium: 150 · Legendary: 200), while Weekly Leaderboards stay fairly capped at 200/day for everyone."}
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-border-subtle bg-background p-4">
                <div className="flex items-center gap-2 font-bold text-foreground">
                  <Crown className="h-4 w-4 text-accent-primary" />
                  {isAr
                    ? "الأطقم الحصرية والهيبة (لا تسقط من الصناديق أبداً)"
                    : "Exclusive & Prestige Trios (Never drop from crates)"}
                </div>
                <div className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
                  <div className="rounded-lg border border-border-subtle bg-background px-3 py-2">
                    <span className="font-bold text-accent-primary">Owner Trio</span>
                    <p className="text-text-secondary">
                      {isAr ? "حصري لمالك الموقع." : "Exclusive to the Site Owner."}
                    </p>
                  </div>
                  <div className="rounded-lg border border-border-subtle bg-background px-3 py-2">
                    <span className="font-bold text-cyan-200">Admin Trio</span>
                    <p className="text-text-secondary">
                      {isAr ? "يُمنح لمشرفي المنصة من المالك." : "Granted to Admins by the Owner."}
                    </p>
                  </div>
                  <div className="rounded-lg border border-fuchsia-500/35 bg-fuchsia-950/15 px-3 py-2">
                    <span className="font-bold text-fuchsia-200">Levelia Ambassador</span>
                    <p className="text-text-secondary">
                      {isAr ? "للمروّجين الرسميين للموقع." : "For official site promoters."}
                    </p>
                  </div>
                  <div className="rounded-lg border border-border-subtle bg-background px-3 py-2">
                    <span className="font-bold text-accent-primary">Evolving Top 3 (Tier I–V)</span>
                    <p className="text-text-secondary">
                      {isAr
                        ? "يتطور عبر 5 مراحل مع إنهاء الموسم ضمن أفضل 3 (1–9، 10–24، 25–50، 51–100، +100)."
                        : "Evolves across 5 apex tiers with Top 3 finishes (1–9, 10–24, 25–50, 51–100, 100+)."}
                    </p>
                  </div>
                  <div className="rounded-lg border border-emerald-400/35 bg-emerald-950/20 px-3 py-2 sm:col-span-2">
                    <span className="font-bold text-emerald-200">
                      {isAr
                        ? "الترتيب العالمي RANK() ومكافآت الشهري والأسبوعي"
                        : "Standard Competition RANK() & Automated Period Rewards"}
                    </span>
                    <p className="mt-1 text-text-secondary">
                      {isAr
                        ? "جميع القوائم تستخدم RANK() (المتعادلون يتشاركون المركز والمكافأة، والمركز التالي يقفز بعددهم). الجينرال الشهري (حد 100/يوم من المذاكرة فقط): #1 الأسطورية 30د • #2 المميزة 30د • #3 العادية 30د + 100 صندوق 1★ • #4–#10,000 صناديق 1★ (75 ← 10). الموسمي الأسبوعي (حد 200/يوم): #1–#3 شارة Top 3 فقط (0 صناديق) • #4–#10,000 صناديق 1★ (25 ← 5) مع الهبوط الذكي عند عدم تحقيق أقل EXP."
                        : "All leaderboards use RANK() (ties share rank & reward; next lower rank skips). Monthly General (100/day study EXP only): #1 Legendary 30d · #2 Premium 30d · #3 Standard 30d + 100× 1★ · #4–#10,000 get 75 → 10 1★ crates. Weekly Season (200/day): #1–#3 Top 3 prestige ONLY (0 crates) · #4–#10,000 get 25 → 5 1★ crates with smart downward fallback if Min EXP isn't met."}
                    </p>
                  </div>
                  <div className="rounded-lg border border-border-subtle bg-sky-950/20 px-3 py-2 sm:col-span-2">
                    <span className="font-bold text-accent-primary">
                      {isAr
                        ? "تطوّر جميع عناصر الصناديق (5 أطوار حتى 100 نسخة + فائض General EXP فقط)"
                        : "5-Tier Cosmetic Evolution & General-EXP-Only Overflow"}
                    </span>
                    <p className="mt-1 text-text-secondary">
                      {isAr
                        ? "الألقاب وإطارات الصورة وألوان الاسم تتطور عبر 5 أطوار (I: 1–9 • II: 10–24 • III: 25–50 • IV: 51–99 • V MAX: 100). بعد 100/100 تتحوّل النسخ الفائضة إلى General EXP فقط (دون أي زيادة على Season EXP لحفظ عدالة الترتيب الأسبوعي): Common +2 • Rare +3 • Epic +5 • Legendary +10."
                        : "Titles, Avatar Frames & Name Colors ALL evolve across 5 tiers (I: 1–9 · II: 10–24 · III: 25–50 · IV: 51–99 · V MAX: 100). Overflow past 100/100 awards General EXP ONLY (0 Season EXP for fair Weekly Leaderboards): Common +2 · Rare +3 · Epic +5 · Legendary +10."}
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-500/40 bg-surface-elevated/70 px-3 py-2 sm:col-span-2">
                    <span className="platinum-pearl-badge inline-flex rounded-full px-2 py-0.5 font-mono text-xs font-semibold">
                      First Trial
                    </span>
                    <p className="mt-1 text-text-secondary">
                      {isAr
                        ? "طقم بلاتيني هادئ محدود الوقت لكل من سجّل خلال فترة التجربة الأولى."
                        : "Limited-time calm frosted-platinum trio gifted to accounts registered during the First Trial window."}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === "studyhub" && (
            <div className="space-y-4">
              <div className="rounded-xl border border-border-subtle bg-sky-950/20 p-4">
                <div className="flex items-center gap-2 font-bold text-accent-primary">
                  <BookOpen className="h-4 w-4 text-accent-primary" />
                  {isAr ? "مساحة دراسة إضافية (اختيارية بالكامل)" : "Optional Bonus Study Workspace"}
                </div>
                <p className="mt-1.5 text-xs text-text-secondary">
                  {isAr
                    ? "مركز الدراسة (Study Hub) اختياري تماماً وليس مطلوباً لكسب نجوم اليوم (0★–5★). النجوم اليومية الآن تأتي من قائمة المهام فقط."
                    : "Study Hub is 100% optional and is NOT required to earn Daily Stars (0★–5★). Daily Stars are earned strictly from your Daily To-Do List."}
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-border-subtle bg-background p-4">
                  <div className="font-bold text-foreground">
                    {isAr ? "مركز الأسئلة (MCQs Hub)" : "MCQs Hub"}
                  </div>
                  <p className="mt-1.5 text-xs text-text-secondary">
                    {isAr
                      ? "نظّم ملفاتك في مجلدات مخصصة واستورد حزم أسئلة بصيغة JSON مع تصحيح فوري وشرح وتنبيهات High-Yield."
                      : "Organize decks in custom folders, import JSON question packs, and get instant emerald/rose feedback with explanations & high-yield notes."}
                  </p>
                </div>
                <div className="rounded-xl border border-border-subtle bg-background p-4">
                  <div className="font-bold text-foreground">
                    {isAr ? "مركز الشرح (Study Material Hub)" : "Study Material Hub"}
                  </div>
                  <p className="mt-1.5 text-xs text-text-secondary">
                    {isAr
                      ? "اقرأ ملخصات مرتبة ببطاقات داكنة وجداول ومربعات حفظ، مع أداة جاهزة لنسخ برومبت التحويل (Adjust Prompt)."
                      : "Read dark-RPG formatted pages with tables, callouts, and mnemonics, plus a built-in Adjust Prompt generator to convert any PDF into JSON."}
                  </p>
                </div>
              </div>
            </div>
          )}

          {activeTab === "install" && (
            <div className="space-y-4">
              {!isNativeApp && (
                <div className="flex flex-col gap-3 rounded-xl border border-accent-positive/40 bg-emerald-950/20 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="flex items-center gap-2 font-bold text-emerald-200">
                      <Download className="h-4 w-4 text-accent-positive" />
                      {t.nav.downloadAndroidApk}
                    </div>
                    <p className="mt-1 text-xs text-text-secondary">
                      {t.nav.downloadAndroidApkSub}
                    </p>
                  </div>
                  <a
                    href="https://github.com/ryoudacroom-droid/levelia-focus/releases/latest/download/Levelia-Focus.apk"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-400 to-teal-300 px-4 py-2 text-xs font-extrabold text-slate-950 transition hover:from-emerald-300 hover:to-teal-200"
                  >
                    <Download className="h-3.5 w-3.5" />
                    {t.nav.downloadAndroidApkShort}
                  </a>
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-border-subtle bg-background p-4">
                  <div className="flex items-center gap-2 font-bold text-foreground">
                    <Smartphone className="h-4 w-4 text-accent-primary" />
                    {isAr ? "تثبيت على iPhone" : "Install on iPhone (iOS)"}
                  </div>
                  <ol className="mt-2 space-y-1.5 text-xs text-text-secondary">
                    <li>
                      <strong className="text-accent-primary">1.</strong>{" "}
                      {isAr
                        ? "افتح الموقع في متصفح Safari واضغط زر المشاركة (Share)."
                        : "Open in Safari and tap the Share button."}
                    </li>
                    <li>
                      <strong className="text-accent-primary">2.</strong>{" "}
                      {isAr
                        ? 'اختر "إضافة إلى الشاشة الرئيسية" (Add to Home Screen).'
                        : 'Select "Add to Home Screen" to install as an app.'}
                    </li>
                  </ol>
                </div>

                <div className="rounded-xl border border-border-subtle bg-background p-4">
                  <div className="flex items-center gap-2 font-bold text-foreground">
                    <Smartphone className="h-4 w-4 text-accent-positive" />
                    {isAr ? "تثبيت على Android" : "Install on Android"}
                  </div>
                  <ol className="mt-2 space-y-1.5 text-xs text-text-secondary">
                    <li>
                      <strong className="text-accent-positive">1.</strong>{" "}
                      {isAr
                        ? "افتح الموقع في Chrome واضغط القائمة (⋮)."
                        : "Open in Chrome and tap the Menu icon (⋮)."}
                    </li>
                    <li>
                      <strong className="text-accent-positive">2.</strong>{" "}
                      {isAr
                        ? 'اختر "تثبيت التطبيق" (Install App).'
                        : 'Tap "Install App" (or Add to Home Screen).'}
                    </li>
                  </ol>
                </div>
              </div>

              <div className="rounded-xl border border-border-subtle bg-background p-4">
                <div className="flex items-center gap-2 font-bold text-accent-primary">
                  <Cloud className="h-4 w-4 text-accent-primary" />
                  {isAr ? "المزامنة السحابية عبر الأجهزة" : "Cloud Sync Across Devices"}
                </div>
                <div className="mt-2 flex items-start gap-2 text-xs text-text-secondary">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-accent-positive" />
                  <p>
                    {isAr
                      ? "سجّل دخولك باسم المستخدم وكلمة المرور فقط (لا نحتاج بريد إلكتروني) لحفظ مستواك ومهامك ومقتنياتك تلقائياً والانتقال بها بين الهاتف والكمبيوتر. وضع الضيف يحفظ محلياً على الجهاز فقط."
                      : "Sign in with just a Username & Password (no email required) to auto-sync your levels, tasks, streaks, and crates between phone and desktop. Guest mode saves locally on this device only."}
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
