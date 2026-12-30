"use client";

import { useEffect, useRef } from "react";
import { boostCopy } from "@/lib/base-characters";
import { useLanguage } from "@/store/useLanguageStore";

export function BoostLabel() {
  const { isAr } = useLanguage();
  const copy = boostCopy[isAr ? "ar" : "en"];
  return <><span className="truncate">{copy.label}</span>
    <span className="shrink-0 rounded-full bg-accent-primary/15 px-1.5 text-accent-primary">{copy.badge}</span></>;
}

export function BoostComingSoon({ onClose }: { onClose: () => void }) {
  const { isAr } = useLanguage();
  const copy = boostCopy[isAr ? "ar" : "en"];
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return <dialog ref={ref} aria-label={copy.label} dir={isAr ? "rtl" : "ltr"}
    className="fixed inset-0 m-auto w-[min(90vw,22rem)] rounded-2xl border border-border-subtle bg-surface p-5 text-start text-foreground shadow-2xl backdrop:bg-black/65"
    onKeyDown={e => e.stopPropagation()} onCancel={onClose}>
    <h2 className="flex items-center gap-2 font-bold"><BoostLabel /></h2>
    <p className="my-4 text-sm leading-6">{copy.message}</p>
    <button type="button" className="w-full rounded-xl bg-accent-primary py-2.5 font-bold text-background" onClick={onClose}>{copy.close}</button>
  </dialog>;
}
