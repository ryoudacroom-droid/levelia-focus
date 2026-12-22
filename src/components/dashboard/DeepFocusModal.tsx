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
      className="fixed inset-0 z-[110] flex items-center justify-center bg-[#0E0F12]/92 p-4"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="deep-focus-cancelled-title"
      aria-describedby="deep-focus-cancelled-desc"
      dir={dir}
      onClick={(e) => {
        if (e.target === e.currentTarget) onDismiss();
      }}
    >
      <div className="w-full max-w-sm rounded-2xl border border-[#262A33] bg-[#16181D] p-5 text-center">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-[#EF4444]/40 bg-[#EF4444]/10 text-[#EF4444]">
          <AlertTriangle className="h-5 w-5" />
        </div>
        <h2
          id="deep-focus-cancelled-title"
          className="mt-3.5 text-base font-extrabold text-[#F4F5F7]"
        >
          {isAr ? "تم إلغاء الجلسة" : "Session Cancelled"}
        </h2>
        <p
          id="deep-focus-cancelled-desc"
          className="mt-2 text-xs leading-relaxed text-[#9CA3AF]"
        >
          {isAr
            ? "تم إلغاء الجلسة — لقد غادرت لأكثر من 30 ثانية أثناء تفعيل التركيز العميق. ابدأ جلسة جديدة للمحاولة مرة أخرى."
            : "Session Cancelled — you were away for more than 30 seconds while Deep Focus was active. Start a new session to try again."}
        </p>
        <button
          type="button"
          onClick={onDismiss}
          className="mt-4 h-10 w-full rounded-xl bg-[#E5A93C] text-xs font-extrabold text-[#0E0F12] transition-opacity hover:opacity-90"
        >
          {isAr ? "حسناً" : "Got it"}
        </button>
      </div>
    </div>,
    document.body
  );
}
