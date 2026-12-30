"use client";

import { useEffect, useRef, useState } from "react";
import { AVATAR_CATALOG, isFreeAvatar, needsStarterChoice } from "@/lib/avatars";
import { useGameStore } from "@/store/useGameStore";
import { useLanguage } from "@/store/useLanguageStore";
import { Portrait } from "./Portrait";

export function StarterChoice() {
  const { state, selectAvatar } = useGameStore();
  const { isAr } = useLanguage();
  if (!needsStarterChoice(state.avatar)) return null;
  return <ChoiceDialog key={state.avatar?.selectedId} onSelect={selectAvatar} isAr={isAr} />;
}

function ChoiceDialog({ onSelect, isAr }: { onSelect: (id: string) => void; isAr: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [choice, choose] = useState<string>();
  const [open, setOpen] = useState(true);
  useEffect(() => {
    const el = dialog.current;
    if (!el || !open) return;
    el.showModal();
    return () => el.close();
  }, [open]);
  const title = isAr ? "اختار شخصيتك مجانًا" : "Choose a free character";
  if (!open) return <button type="button" className="glass mt-3 rounded-full px-4 py-2" onClick={() => setOpen(true)}>{title}</button>;
  return (
    <dialog ref={dialog} aria-label={title} onCancel={() => setOpen(false)}
      className="oasis-surface w-[min(94vw,28rem)] rounded-2xl backdrop:bg-black/55" data-host="" data-starter-choice="">
      <h2 className="font-bold">{title}</h2>
      <p className="my-2 text-sm">{isAr
        ? "مقدرناش نطابق اختيارك القديم. هيفضل محفوظ لحد ما تأكّد اختيارك الجديد. تقدر تغيّر الشخصية المجانية بعد ٣ أيام."
        : "We couldn’t match your old character. Your choice stays saved until you confirm. You can switch free characters again in 3 days."}</p>
      <div className="grid grid-cols-3 gap-2">
        {AVATAR_CATALOG.filter(isFreeAvatar).map(item => (
          <button key={item.id} type="button" aria-pressed={choice === item.id}
            className="rounded-xl border border-border-subtle p-1 text-xs aria-pressed:ring-2 aria-pressed:ring-violet-600"
            onClick={() => choose(item.id)}>
            <span className="block h-20"><Portrait id={item.id} /></span>
            {isAr ? item.nameAr : item.nameEn}
          </button>
        ))}
      </div>
      <button type="button" disabled={!choice} onClick={() => choice && onSelect(choice)}
        className="mt-3 w-full rounded-xl bg-accent-primary p-2 font-bold text-background disabled:opacity-50">
        {isAr ? "تأكيد الاختيار" : "Confirm choice"}
      </button>
      <button type="button" className="mt-1 w-full p-2 text-sm" onClick={() => setOpen(false)}>
        {isAr ? "لاحقًا" : "Later"}
      </button>
    </dialog>
  );
}
