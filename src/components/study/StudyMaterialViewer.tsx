"use client";

import { FocusPointsIcon } from "@/components/FocusPointsIcon";
import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Check,
  CheckCircle2,
  FileImage,
  Info,
  Lightbulb,
  List,
  Minus,
  Plus,
  RotateCcw,
  Type,
  X,
} from "lucide-react";
import { normalizeStudyBody } from "@/lib/study-validation";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { useLanguage } from "@/store/useLanguageStore";
import { useStudyHub } from "@/store/useStudyHubStore";
import type {
  StudyBlock,
  StudyMaterialFileRecord,
  StudyPage,
} from "@/types/study";

interface StudyMaterialViewerProps {
  guide?:import("../guide/Journey").StudyTour;
  file: StudyMaterialFileRecord;
  isInToday: boolean;
  onBack: () => void;
  onBackToToday?: () => void;
}

const READER_PREFS_KEY = "levelia_reader_prefs_v1";
const MIN_FONT_PX = 15;
const MAX_FONT_PX = 21;
const DEFAULT_FONT_PX = 17;

interface ReaderPrefs {
  fontSize: number;
  showMnemonics: boolean;
}

function loadReaderPrefs(): ReaderPrefs {
  if (typeof window === "undefined") {
    return { fontSize: DEFAULT_FONT_PX, showMnemonics: true };
  }
  try {
    const raw = window.localStorage.getItem(READER_PREFS_KEY);
    if (!raw) return { fontSize: DEFAULT_FONT_PX, showMnemonics: true };
    const parsed = JSON.parse(raw) as Partial<ReaderPrefs>;
    return {
      fontSize:
        typeof parsed.fontSize === "number"
          ? Math.max(MIN_FONT_PX, Math.min(MAX_FONT_PX, Math.round(parsed.fontSize)))
          : DEFAULT_FONT_PX,
      showMnemonics: parsed.showMnemonics !== false,
    };
  } catch {
    return { fontSize: DEFAULT_FONT_PX, showMnemonics: true };
  }
}

function saveReaderPrefs(prefs: ReaderPrefs) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(READER_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota issues
  }
}

export function StudyMaterialViewer({guide,
  file,
  isInToday,
  onBack,
  onBackToToday,
}: StudyMaterialViewerProps) {
  const {
    loadMaterialBody,
    markMaterialOpened,
    markStudyPageCompleted,
    updateStudyReaderPosition,
    toggleStudyPageBookmark,
  } = useStudyHub();
  const { isAr } = useLanguage();
  const isOnline = useOnlineStatus();

  const [rawPages, setPages] = useState<StudyPage[]>(() => file.pages ?? []);
  const pages = useMemo(
    () => normalizeStudyBody(file.id, "study", { pages: rawPages }, 0)?.pages ?? [],
    [file.id, rawPages]
  );
  const [loadingBody, setLoadingBody] = useState(file.pages.length === 0);
  const [retryCount, setRetryCount] = useState(0);
  const [activeIndex, setActiveIndex] = useState(() =>
    Math.max(0, file.lastPageIndex ?? 0)
  );
  const [prefs, setPrefs] = useState<ReaderPrefs>(() => ({
    fontSize: DEFAULT_FONT_PX,
    showMnemonics: true,
  }));
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [navigatorOpen, setNavigatorOpen] = useState(false);
  const [showSummary, setShowSummary] = useState(false);
  const [earnedCompletionFp, setEarnedCompletionFp] = useState(0);
  const [earnedEffortFp, setEarnedEffortFp] = useState(0);
  const [incompleteNotice, setIncompleteNotice] = useState(false);

  // Hydrate reading preferences once on client
  useEffect(() => {
    setPrefs(loadReaderPrefs());
  }, []);

  // Load material body asynchronously if stored in IndexedDB
  useEffect(() => {
    let active = true;
    markMaterialOpened(file.id);
    if (file.pages.length > 0) {
      setPages(file.pages);
      setLoadingBody(false);
      return;
    }
    setLoadingBody(true);
    void loadMaterialBody(file.id).then((body) => {
      if (!active) return;
      setPages(body?.pages ?? []);
      setLoadingBody(false);
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file.id, retryCount]);

  // Clamp activeIndex once pages arrive
  useEffect(() => {
    if (pages.length === 0) return;
    setActiveIndex((prev) => Math.max(0, Math.min(pages.length - 1, prev)));
  }, [pages.length]);

  const updatePrefs = (next: ReaderPrefs) => {
    setPrefs(next);
    if (!file.id.startsWith("guide:")) saveReaderPrefs(next);
  };

  const completedSet = useMemo(
    () => new Set(file.completedPageIds),
    [file.completedPageIds]
  );
  const bookmarkedSet = useMemo(
    () => new Set(file.bookmarkedPageIds ?? []),
    [file.bookmarkedPageIds]
  );

  const totalPages = pages.length > 0 ? pages.length : file.pageCount ?? 0;
  const completedCount = completedSet.size;
  const progressPct =
    totalPages > 0 ? Math.min(100, Math.round((completedCount / totalPages) * 100)) : 0;

  const activePage = pages[activeIndex] ?? null;
  const isCurrentDone = activePage ? completedSet.has(activePage.id) : false;
  const isCurrentBookmarked = activePage ? bookmarkedSet.has(activePage.id) : false;
  const isFirstPage = activeIndex <= 0;
  const isLastPage = pages.length > 0 && activeIndex >= pages.length - 1;

  const goToPage = (idx: number) => {
    const safe = Math.max(0, Math.min(Math.max(0, pages.length - 1), idx));
    setActiveIndex(safe);
    setShowSummary(false);
    setIncompleteNotice(false);
    setNavigatorOpen(false);
    updateStudyReaderPosition(file.id, safe);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleToggleCompletePage = () => {
    if (!activePage || isCurrentDone) return;
    const res = markStudyPageCompleted(file.id, activePage.id, activePage);
    if (res.newlyEarnedEffortFp > 0) {
      setEarnedEffortFp((prev) => prev + res.newlyEarnedEffortFp);
    }
    if (res.newlyEarnedCompletionFp > 0) {
      setEarnedCompletionFp((prev) => prev + res.newlyEarnedCompletionFp);
    }
    if (res.justCompletedMaterial) {
      setIncompleteNotice(false);
    }
  };

  const handleCompleteMaterialClick = () => {
    if (!activePage) return;
    let totalDone = completedCount;
    if (!isCurrentDone) {
      const res = markStudyPageCompleted(file.id, activePage.id, activePage);
      totalDone += 1;
      if (res.newlyEarnedEffortFp > 0) {
        setEarnedEffortFp((prev) => prev + res.newlyEarnedEffortFp);
      }
      if (res.newlyEarnedCompletionFp > 0) {
        setEarnedCompletionFp((prev) => prev + res.newlyEarnedCompletionFp);
      }
      if (res.justCompletedMaterial || totalDone >= totalPages) {
        setShowSummary(true);
        setIncompleteNotice(false);
        return;
      }
    }
    if (totalDone >= totalPages) {
      setShowSummary(true);
      setIncompleteNotice(false);
    } else {
      setIncompleteNotice(true);
    }
  };

  const firstUnreadIndex = useMemo(
    () => pages.findIndex((p) => !completedSet.has(p.id)),
    [pages, completedSet]
  );

  const BackIcon = isAr ? ArrowRight : ArrowLeft;
  const PrevIcon = isAr ? ArrowRight : ArrowLeft;
  const NextIcon = isAr ? ArrowLeft : ArrowRight;

  const renderBlock = (block: StudyBlock, idx: number) => {
    if (block.kind === "mnemonic" && !prefs.showMnemonics) {
      return null;
    }

    if (block.kind === "paragraph") {
      return (
        <div key={idx} className="space-y-1.5">
          {block.title && (
            <h3
              dir="auto"
              className="text-[15px] font-bold tracking-tight text-foreground"
            >
              {block.title}
            </h3>
          )}
          <p
            dir="auto"
            className="whitespace-pre-line text-[#E5E7EB]"
            style={{ fontSize: `${prefs.fontSize}px`, lineHeight: 1.72 }}
          >
            {block.content}
          </p>
        </div>
      );
    }

    if (block.kind === "bullets") {
      return (
        <div key={idx} className="space-y-2">
          {block.title && (
            <h3
              dir="auto"
              className="text-[15px] font-bold tracking-tight text-foreground"
            >
              {block.title}
            </h3>
          )}
          <ul className="space-y-2 ps-5">
            {(block.items ?? []).map((item, i) => (
              <li
                key={i}
                dir="auto"
                className="relative list-none text-[#E5E7EB] before:absolute before:-start-3.5 before:top-[0.65em] before:h-1.5 before:w-1.5 before:rounded-full before:bg-accent-primary"
                style={{ fontSize: `${prefs.fontSize}px`, lineHeight: 1.68 }}
              >
                {item}
              </li>
            ))}
          </ul>
        </div>
      );
    }

    if (block.kind === "callout") {
      const tone = block.tone ?? "info";
      const borderColor =
        tone === "warning"
          ? "border-s-danger"
          : tone === "high-yield"
            ? "border-s-accent-primary"
            : "border-s-accent-positive";
      const labelColor =
        tone === "warning"
          ? "text-danger"
          : tone === "high-yield"
            ? "text-accent-primary"
            : "text-accent-positive";
      const Icon = tone === "warning" ? AlertTriangle : Info;
      const defaultTitle =
        tone === "warning"
          ? isAr
            ? "تنبيه"
            : "Warning"
          : tone === "high-yield"
            ? isAr
              ? "نقطة مهمة"
              : "Key Point"
            : isAr
              ? "ملاحظة"
              : "Note";

      return (
        <div
          key={idx}
          className={`rounded-r-xl border border-border-subtle border-s-[3px] bg-surface px-4 py-3.5 ${borderColor}`}
        >
          <p
            className={`mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider ${labelColor}`}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" />
            <span dir="auto">{block.title || defaultTitle}</span>
          </p>
          <p
            dir="auto"
            className="whitespace-pre-line text-[#E5E7EB]"
            style={{ fontSize: `${Math.max(14, prefs.fontSize - 1)}px`, lineHeight: 1.68 }}
          >
            {block.content}
          </p>
        </div>
      );
    }

    if (block.kind === "table") {
      return (
        <div key={idx} className="space-y-2">
          {block.title && (
            <h3
              dir="auto"
              className="text-[15px] font-bold tracking-tight text-foreground"
            >
              {block.title}
            </h3>
          )}
          <div className="overflow-x-auto rounded-xl border border-border-subtle bg-surface">
            <table className="w-full min-w-[460px] border-collapse text-start text-sm">
              <thead>
                <tr className="border-b border-border-subtle bg-surface-elevated">
                  {(block.headers ?? []).map((h, i) => (
                    <th
                      key={i}
                      dir="auto"
                      className="px-3.5 py-2.5 text-start text-xs font-bold text-foreground"
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(block.rows ?? []).map((row, rIdx) => (
                  <tr
                    key={rIdx}
                    className="border-b border-border-subtle last:border-b-0"
                  >
                    {row.map((cell, cIdx) => (
                      <td
                        key={cIdx}
                        dir="auto"
                        className="break-words px-3.5 py-2.5 align-top text-[#E5E7EB]"
                        style={{
                          fontSize: `${Math.max(13, prefs.fontSize - 2)}px`,
                          lineHeight: 1.55,
                        }}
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

    if (block.kind === "mnemonic") {
      return (
        <div
          key={idx}
          className="rounded-xl border border-accent-primary/40 bg-surface-elevated px-4 py-3.5"
        >
          <p className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-accent-primary">
            <Lightbulb className="h-3.5 w-3.5 shrink-0" />
            <span dir="auto">{block.title || (isAr ? "وسيلة تذكّر" : "Mnemonic")}</span>
          </p>
          <p
            dir="auto"
            className="whitespace-pre-line text-foreground"
            style={{ fontSize: `${Math.max(14, prefs.fontSize - 1)}px`, lineHeight: 1.65 }}
          >
            {block.content}
          </p>
        </div>
      );
    }

    if (block.kind === "visual_reference" && block.pdfPage) {
      return (
        <div
          key={idx}
          className="flex items-start gap-3 rounded-xl border border-border-subtle bg-surface px-4 py-3"
        >
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border-subtle bg-background text-accent-primary">
            <FileImage className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold uppercase tracking-wider text-accent-primary">
              {isAr ? "مرجع بصري" : "Visual Reference"}
            </p>
            <p dir="auto" className="mt-0.5 text-sm font-semibold text-foreground">
              {block.title}
            </p>
            {block.content && (
              <p dir="auto" className="mt-1 text-xs leading-relaxed text-text-secondary">
                {block.content}
              </p>
            )}
            <p className="mt-1.5 font-mono text-xs text-text-muted">
              {isAr
                ? `الملف الأصلي • صفحة ${block.pdfPage}`
                : `Original PDF • Page ${block.pdfPage}`}
              {block.slideLabel ? ` (${block.slideLabel})` : ""}
            </p>
          </div>
        </div>
      );
    }

    // Safe fallback for any unknown legacy block so content is never silently dropped
    if (block.content) {
      return (
        <p
          key={idx}
          dir="auto"
          className="whitespace-pre-line text-[#E5E7EB]"
          style={{ fontSize: `${prefs.fontSize}px`, lineHeight: 1.7 }}
        >
          {block.content}
        </p>
      );
    }
    return null;
  };

  return (
    <div className="flex min-h-[100dvh] flex-col bg-background text-foreground">
      {/* Sticky Reader Header */}
      <header className="sticky top-0 z-30 border-b border-border-subtle bg-background pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex h-14 max-w-[760px] items-center justify-between gap-2 px-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              data-tutorial-id="hub-readerBack" onClick={onBack}
              aria-label={isAr ? "رجوع" : "Back"}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border-subtle bg-surface text-foreground transition-colors hover:bg-surface-elevated"
            >
              <BackIcon className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <h1 dir="auto" className="truncate text-sm font-bold text-foreground">
                {file.title}
              </h1>
              <p className="font-mono text-xs text-text-secondary">
                {totalPages > 0 ? `${activeIndex + 1} / ${totalPages}` : "—"}
                {activePage?.pdfPage
                  ? isAr
                    ? ` · ملف ص ${activePage.pdfPage}`
                    : ` · PDF p.${activePage.pdfPage}`
                  : ""}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {activePage && (
              <button
                type="button"
                data-tutorial-id="hub-bookmark" onClick={() => toggleStudyPageBookmark(file.id, activePage.id)}
                aria-label={isAr ? "حفظ علامة مرجعية" : "Bookmark page"}
                className={`flex h-9 w-9 items-center justify-center rounded-lg border transition-colors ${
                  isCurrentBookmarked
                    ? "border-accent-primary bg-accent-primary/15 text-accent-primary"
                    : "border-border-subtle bg-surface text-text-secondary hover:text-foreground"
                }`}
              >
                <Bookmark
                  className="h-4 w-4"
                  fill={isCurrentBookmarked ? "currentColor" : "none"}
                />
              </button>
            )}
            <div className="relative">
              <button
                type="button"
                data-tutorial-id={guide?.step==="settingsClose"?"hub-settingsClose":"hub-settingsOpen"} onClick={() => guide?guide.next():setSettingsOpen((v) => !v)}
                aria-label={isAr ? "إعدادات القراءة" : "Reading settings"}
                className={`flex h-9 items-center gap-1 rounded-lg border px-2.5 text-xs font-bold transition-colors ${
                  settingsOpen
                    ? "border-accent-primary bg-surface-elevated text-accent-primary"
                    : "border-border-subtle bg-surface text-text-secondary hover:text-foreground"
                }`}
              >
                <Type className="h-3.5 w-3.5" />
                <span>Aa</span>
              </button>

              {(guide?["font","aids","settingsClose"].includes(guide.step):settingsOpen) && (
                <div data-tutorial-id="hub-font" className="absolute end-0 top-11 z-40 w-60 rounded-xl border border-border-subtle bg-surface p-3.5 shadow-xl">
                  <div className="flex items-center justify-between text-xs font-semibold text-foreground">
                    <span>{isAr ? "حجم الخط" : "Text Size"}</span>
                    <span className="font-mono text-accent-primary">{prefs.fontSize}px</span>
                  </div>
                  <div className="mt-2.5 flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        updatePrefs({
                          ...prefs,
                          fontSize: Math.max(MIN_FONT_PX, prefs.fontSize - 1),
                        })
                      }
                      aria-label={isAr ? "تصغير الخط" : "Decrease text size"}
                      className="flex flex-1 items-center justify-center rounded-lg border border-border-subtle bg-background py-2 text-foreground hover:bg-surface-elevated"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updatePrefs({ ...prefs, fontSize: DEFAULT_FONT_PX })
                      }
                      aria-label={isAr ? "الحجم الافتراضي" : "Reset text size"}
                      className="flex items-center justify-center rounded-lg border border-border-subtle bg-background px-3 py-2 text-xs font-semibold text-text-secondary hover:text-foreground"
                    >
                      <RotateCcw className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updatePrefs({
                          ...prefs,
                          fontSize: Math.min(MAX_FONT_PX, prefs.fontSize + 1),
                        })
                      }
                      aria-label={isAr ? "تكبير الخط" : "Increase text size"}
                      className="flex flex-1 items-center justify-center rounded-lg border border-border-subtle bg-background py-2 text-foreground hover:bg-surface-elevated"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <label className="mt-3.5 flex cursor-pointer items-center justify-between border-t border-border-subtle pt-3 text-xs text-foreground">
                    <span>{isAr ? "إظهار وسائل التذكّر" : "Show Mnemonics"}</span>
                    <input
                      type="checkbox"
                      data-tutorial-id="hub-aids" checked={prefs.showMnemonics}
                      onChange={(e) =>
                        updatePrefs({ ...prefs, showMnemonics: e.target.checked })
                      }
                      className="h-4 w-4 accent-accent-primary"
                    />
                  </label>
                </div>
              )}
            </div>

            <button
              type="button"
              data-tutorial-id="hub-index" onClick={() => setNavigatorOpen(true)}
              aria-label={isAr ? "فهرس الصفحات" : "Page navigator"}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-border-subtle bg-surface text-text-secondary transition-colors hover:text-foreground"
            >
              <List className="h-4 w-4" />
            </button>
          </div>
        </div>
        {/* Thin progress line */}
        <div data-tutorial-id="hub-progress" className="h-[2px] w-full bg-border-subtle">
          <div
            className={`h-full transition-all duration-300 ${
              progressPct >= 100 ? "bg-accent-positive" : "bg-accent-primary"
            }`}
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </header>

      {/* Main Centered Reading Canvas */}
      <main className="mx-auto w-full max-w-[720px] flex-1 px-4 pb-32 pt-6 sm:px-6 sm:pt-8">
        {loadingBody ? (
          <div className="space-y-4">
            <div className="h-8 w-2/3 animate-pulse rounded-lg bg-surface" />
            <div className="h-24 animate-pulse rounded-xl bg-surface" />
            <div className="h-32 animate-pulse rounded-xl bg-surface" />
          </div>
        ) : showSummary ? (
          <div className="mx-auto max-w-md space-y-5 rounded-2xl border border-border-subtle bg-surface p-6 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-accent-positive/40 bg-accent-positive/10 text-accent-positive">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-foreground">
                {isAr ? "تم إكمال المادة الدراسية" : "Study Material Completed"}
              </h2>
              <p dir="auto" className="mt-1 text-sm text-text-secondary">
                {file.title}
              </p>
              <p className="mt-1 font-mono text-xs text-text-muted">
                {totalPages} / {totalPages} {isAr ? "صفحة" : "Pages"}
              </p>
            </div>

            <div className="space-y-2 rounded-xl border border-border-subtle bg-background p-4 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-text-secondary">
                  {isAr ? "نقاط التركيز المكتسبة" : "Focus Points Earned"}
                </span>
                <span
                  dir="ltr"
                  className={`font-mono font-bold ${
                    earnedCompletionFp > 0 ? "text-accent-primary" : "text-text-muted"
                  }`}
                >
                  <FocusPointsIcon className="me-1 inline-block align-[-0.12em]" />
                  {earnedCompletionFp > 0 ? `+${earnedCompletionFp}` : "0"}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-text-secondary">
                  {isAr ? "مكافأة الاجتهاد المكتسبة" : "Extra Effort Earned"}
                </span>
                <span
                  dir="ltr"
                  className={`font-mono font-bold ${
                    earnedEffortFp > 0 ? "text-accent-positive" : "text-text-muted"
                  }`}
                >
                  <FocusPointsIcon className="me-1 inline-block align-[-0.12em]" />
                  {earnedEffortFp > 0 ? `+${earnedEffortFp}` : "0"}
                </span>
              </div>
              {earnedCompletionFp === 0 && earnedEffortFp === 0 && (
                <p className="pt-1 text-xs text-text-muted">
                  {file.sampleKey
                    ? isAr
                      ? "مادة تجريبية — لا تُمنح نقاط تركيز."
                      : "Sample material — 0 Focus Points awarded."
                    : isAr
                      ? "تم احتساب مكافأة الإكمال مسبقاً أو بلغت الحد اليومي."
                      : "Already rewarded earlier or daily cap reached."}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={onBack}
                className="w-full rounded-xl bg-accent-primary py-2.5 text-xs font-bold text-background transition-opacity hover:opacity-90"
              >
                {isAr ? "العودة للمكتبة" : "Back to Folder"}
              </button>
              {isInToday && onBackToToday && (
                <button
                  type="button"
                  onClick={onBackToToday}
                  className="w-full rounded-xl border border-border-subtle bg-background py-2.5 text-xs font-semibold text-foreground hover:bg-surface-elevated"
                >
                  {isAr ? "العودة لمذاكرة اليوم" : "Back to Today's Study"}
                </button>
              )}
              <button
                type="button"
                onClick={() => goToPage(0)}
                className="w-full rounded-xl py-2 text-xs font-semibold text-text-secondary hover:text-foreground"
              >
                {isAr ? "مراجعة من البداية" : "Review Again"}
              </button>
            </div>
          </div>
        ) : !activePage ? (
          <div className="space-y-3 rounded-xl border border-border-subtle bg-surface p-6 text-center text-sm text-text-secondary">
            <p>
              {!isOnline
                ? isAr
                  ? "اتصل بالإنترنت مرة واحدة لتحميل هذه المادة على هذا الجهاز."
                  : "Connect to the internet once to download this material to this device."
                : isAr
                  ? "تعذر تحميل صفحات هذه المادة. تأكد من مزامنتها من الجهاز الأصلي ثم أعد المحاولة."
                  : "Could not load pages for this material. Make sure it synced from your original device, then retry."}
            </p>
            {isOnline && (
              <button
                type="button"
                onClick={() => setRetryCount((c) => c + 1)}
                className="inline-flex h-9 items-center justify-center rounded-xl bg-accent-primary px-4 text-xs font-extrabold text-background transition-opacity hover:opacity-90"
              >
                {isAr ? "إعادة المحاولة" : "Retry"}
              </button>
            )}
          </div>
        ) : (
          <article className="space-y-6">
            <header className="space-y-2 border-b border-border-subtle pb-5">
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-text-secondary">
                <span className="font-mono text-accent-primary">
                  {isAr
                    ? `صفحة ${activePage.pageNumber}`
                    : `Page ${activePage.pageNumber}`}
                </span>
                {activePage.pdfPage && (
                  <span className="rounded border border-border-subtle bg-surface px-2 py-0.5 font-mono text-xs">
                    {isAr
                      ? `الملف الأصلي ص ${activePage.pdfPage}`
                      : `Original PDF p.${activePage.pdfPage}`}
                  </span>
                )}
                {isCurrentDone && (
                  <span className="inline-flex items-center gap-1 rounded border border-accent-positive/30 bg-accent-positive/10 px-2 py-0.5 text-xs font-bold text-accent-positive">
                    <Check className="h-3 w-3" />
                    {isAr ? "مكتملة" : "Finished"}
                  </span>
                )}
              </div>
              <h2 data-tutorial-id="hub-heading"
                dir="auto"
                className="text-xl font-extrabold leading-snug tracking-tight text-foreground sm:text-2xl"
              >
                {activePage.heading}
              </h2>
              {activePage.summary && (
                <p dir="auto" className="text-sm leading-relaxed text-text-secondary">
                  {activePage.summary}
                </p>
              )}
            </header>

            <div className="space-y-6">
              {activePage.blocks.map((block, i) => renderBlock(block, i))}
            </div>

            {/* Genuine Page Completion Action */}
            <div className="border-t border-border-subtle pt-5">
              <button
                type="button"
                data-tutorial-id="hub-mark" onClick={handleToggleCompletePage}
                disabled={isCurrentDone}
                className={`inline-flex w-full items-center justify-center gap-2 rounded-xl border px-4 py-3 text-xs font-bold transition-colors sm:w-auto ${
                  isCurrentDone
                    ? "cursor-default border-accent-positive/40 bg-accent-positive/10 text-accent-positive"
                    : "border-border-subtle bg-surface text-foreground hover:border-accent-primary hover:text-accent-primary"
                }`}
              >
                <CheckCircle2 className="h-4 w-4" />
                {isCurrentDone
                  ? isAr
                    ? "تم إنهاء هذه الصفحة"
                    : "Page Finished"
                  : isAr
                    ? "تحديد الصفحة كمكتملة"
                    : "Mark Page Finished"}
              </button>

              {incompleteNotice && firstUnreadIndex >= 0 && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-accent-primary/40 bg-surface px-3.5 py-2.5 text-xs">
                  <span className="text-accent-primary">
                    {isAr
                      ? `متبقٍ ${totalPages - completedCount} صفحة غير مكتملة.`
                      : `${totalPages - completedCount} page(s) still unfinished.`}
                  </span>
                  <button
                    type="button"
                    onClick={() => goToPage(firstUnreadIndex)}
                    className="font-bold text-foreground underline hover:text-accent-primary"
                  >
                    {isAr
                      ? `انتقل إلى ص ${firstUnreadIndex + 1}`
                      : `Jump to Page ${firstUnreadIndex + 1}`}
                  </button>
                </div>
              )}
            </div>
          </article>
        )}
      </main>

      {/* Sticky Bottom Reading Bar */}
      {!showSummary && pages.length > 0 && (
        <footer className="fixed inset-x-0 bottom-0 z-30 border-t border-border-subtle bg-background pb-[max(0.625rem,env(safe-area-inset-bottom))] pt-2.5">
          <div className="mx-auto flex max-w-[720px] items-center justify-between gap-3 px-4">
            <button
              type="button"
              disabled={isFirstPage}
              onClick={() => goToPage(activeIndex - 1)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-border-subtle bg-surface px-3.5 py-2.5 text-xs font-semibold text-foreground transition-colors hover:bg-surface-elevated disabled:cursor-not-allowed disabled:opacity-40"
            >
              <PrevIcon className="h-3.5 w-3.5" />
              {isAr ? "السابق" : "Previous"}
            </button>

            <button
              type="button"
              onClick={() => setNavigatorOpen(true)}
              className="font-mono text-xs font-bold text-text-secondary hover:text-foreground"
            >
              {activeIndex + 1} / {totalPages}
            </button>

            {isLastPage ? (
              <button
                type="button"
                onClick={handleCompleteMaterialClick}
                className="inline-flex items-center gap-1.5 rounded-xl bg-accent-primary px-4 py-2.5 text-xs font-bold text-background transition-opacity hover:opacity-90"
              >
                <Check className="h-3.5 w-3.5" />
                {isAr ? "إكمال المادة" : "Complete Material"}
              </button>
            ) : (
              <button
                type="button"
                data-tutorial-id="hub-turn" onClick={() => goToPage(activeIndex + 1)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-accent-primary px-4 py-2.5 text-xs font-bold text-background transition-opacity hover:opacity-90"
              >
                {isAr ? "التالي" : "Next"}
                <NextIcon className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </footer>
      )}

      {/* Page Navigator Sheet */}
      {navigatorOpen && (
        <div
          className="fixed inset-0 z-[100] flex items-end justify-center bg-background/92 sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setNavigatorOpen(false);
          }}
        >
          <div className="flex max-h-[82dvh] w-full max-w-md flex-col overflow-hidden rounded-t-2xl border border-border-subtle bg-surface pb-[env(safe-area-inset-bottom)] sm:rounded-2xl sm:pb-0">
            <div className="flex items-center justify-between border-b border-border-subtle px-4 py-3">
              <div>
                <h3 className="text-sm font-bold text-foreground">
                  {isAr ? "فهرس الصفحات" : "Pages"}
                </h3>
                <p className="font-mono text-xs text-text-secondary">
                  {completedCount} / {totalPages}{" "}
                  {isAr ? "مكتملة" : "completed"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setNavigatorOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-border-subtle bg-background text-text-secondary"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto p-3">
              {pages.map((p, idx) => {
                const done = completedSet.has(p.id);
                const bm = bookmarkedSet.has(p.id);
                const active = idx === activeIndex;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => goToPage(idx)}
                    className={`flex w-full items-center justify-between gap-2.5 rounded-xl border px-3 py-2.5 text-start transition-colors ${
                      active
                        ? "border-accent-primary bg-surface-elevated"
                        : "border-border-subtle bg-background hover:bg-surface-elevated"
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md font-mono text-xs font-bold ${
                          done
                            ? "bg-accent-positive/15 text-accent-positive"
                            : active
                              ? "bg-accent-primary text-background"
                              : "bg-surface text-text-secondary"
                        }`}
                      >
                        {done ? <Check className="h-3.5 w-3.5" /> : idx + 1}
                      </span>
                      <div className="min-w-0">
                        <p dir="auto" className="truncate text-xs font-semibold text-foreground">
                          {p.heading}
                        </p>
                        {p.pdfPage && (
                          <p className="font-mono text-xs text-text-muted">
                            PDF p.{p.pdfPage}
                          </p>
                        )}
                      </div>
                    </div>
                    {bm && (
                      <Bookmark
                        className="h-3.5 w-3.5 shrink-0 text-accent-primary"
                        fill="currentColor"
                      />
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
