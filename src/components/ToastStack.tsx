"use client";

import {
  AlertTriangle,
  Crown,
  Gift,
  Info,
  Sparkles,
  X,
} from "lucide-react";
import { FocusPointsIcon } from "./FocusPointsIcon";
import { useGameStore } from "@/store/useGameStore";
import { useLanguage } from "@/store/useLanguageStore";
import type { ToastMessage } from "@/types/game";

const TONE_STYLES: Record<
  ToastMessage["tone"],
  {
    wrapper: string;
    iconClass: string;
    Icon: typeof Sparkles;
  }
> = {
  exp: {
    wrapper:
      "border-sky-400/50 bg-slate-900/95 shadow-[0_0_24px_-6px_rgba(56,189,248,0.5)]",
    iconClass: "text-sky-400 bg-sky-500/15",
    Icon: Sparkles,
  },
  level: {
    wrapper:
      "border-amber-400/65 bg-slate-900/95 shadow-[0_0_28px_-4px_rgba(251,191,36,0.55)]",
    iconClass: "text-amber-300 bg-amber-500/15",
    Icon: Crown,
  },
  crate: {
    wrapper:
      "border-purple-400/60 bg-slate-900/95 shadow-[0_0_26px_-4px_rgba(168,85,247,0.55)]",
    iconClass: "text-purple-300 bg-purple-500/15",
    Icon: Gift,
  },
  warning: {
    wrapper:
      "border-orange-400/55 bg-slate-900/95 shadow-[0_0_24px_-6px_rgba(251,146,60,0.45)]",
    iconClass: "text-orange-300 bg-orange-500/15",
    Icon: AlertTriangle,
  },
  info: {
    wrapper:
      "border-slate-600/70 bg-slate-900/95 shadow-[0_8px_24px_-8px_rgba(0,0,0,0.7)]",
    iconClass: "text-slate-300 bg-slate-700/60",
    Icon: Info,
  },
};

export function ToastStack() {
  const { toasts, dismissToast } = useGameStore();
  const { t } = useLanguage();

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed end-4 bottom-20 z-50 flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2.5 lg:bottom-6 lg:end-6"
    >
      {toasts.map((toast) => {
        const style = TONE_STYLES[toast.tone];
        const Icon = toast.focusPointsIcon ? FocusPointsIcon : style.Icon;
        return (
          <div
            key={toast.id}
            className={`pointer-events-auto animate-float-in flex items-start gap-3 rounded-xl border p-3.5  ${style.wrapper}`}
          >
            <div
              className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${style.iconClass}`}
            >
              <Icon className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold leading-snug text-slate-100">
                {toast.title}
              </p>
              {toast.description && (
                <p className="mt-0.5 text-xs leading-relaxed text-slate-400">
                  {toast.description}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label={t.toasts.dismissAria}
              className="rounded-md p-1 text-slate-500 transition hover:bg-slate-800 hover:text-slate-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
