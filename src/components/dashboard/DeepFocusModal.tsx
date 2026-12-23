"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle } from "lucide-react";
import { useLanguage } from "@/store/useLanguageStore";

interface DeepFocusModalProps {
  open: boolean;
  onDismiss: () => void;
}

export function DeepFocusModal({ open, onDismiss }: DeepFocusModalProps) {
  const { isAr, dir } = useLanguage();

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onDismiss();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onDismiss]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center bg-background/92 p-4"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="deep-focus-cancelled-title"
      aria-describedby="deep-focus-cancelled-desc"
      dir={dir}
      onClick={(e) => {
        if (e.target === e.currentTarget) onDismiss();
      }}
    >
      <div className="w-full max-w-sm rounded-2xl border border-border-subtle bg-surface p-5 text-center">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-danger/40 bg-danger/10 text-danger">
          <AlertTriangle className="h-5 w-5" />
        </div>
        <h2
          id="deep-focus-cancelled-title"
          className="mt-3.5 text-base font-extrabold text-foreground"
        >
          {isAr ? "تم إلغاء الجلسة" : "Session Cancelled"}
        </h2>
        <p
          id="deep-focus-cancelled-desc"
          className="mt-2 text-xs leading-relaxed text-text-secondary"
        >
          {isAr
            ? "تم إلغاء الجلسة — لقد غادرت لأكثر من 30 ثانية أثناء تفعيل التركيز العميق. ابدأ جلسة جديدة للمحاولة مرة أخرى."
            : "Session Cancelled — you were away for more than 30 seconds while Deep Focus was active. Start a new session to try again."}
        </p>
        <button
          type="button"
          onClick={onDismiss}
          className="mt-4 h-10 w-full rounded-xl bg-accent-primary text-xs font-extrabold text-background transition-opacity hover:opacity-90"
        >
          {isAr ? "حسناً" : "Got it"}
        </button>
      </div>
    </div>,
    document.body
  );
}
