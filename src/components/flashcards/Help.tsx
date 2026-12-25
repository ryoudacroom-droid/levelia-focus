import { useRef } from "react";

const terms = {
  note: ["Note","One source for several cards. Editing it changes the matching cards together.","ملاحظة","مصدر لبطاقة أو أكتر. تعديلها بيغيّر البطاقات المرتبطة بيها."],
  card: ["Card","One question with its own answer and review schedule.","بطاقة","سؤال له إجابة ومواعيد مراجعة مستقلة."],
  tag: ["Tag","A word that helps you find related cards across packs.","وسم","كلمة تساعدك تلاقي البطاقات المرتبطة في مجموعات مختلفة."],
  bury: ["Bury","Hide from study until local midnight. You can bring it back sooner.","تأجيل","بتخفي البطاقة من المذاكرة لحد نص الليل، وممكن ترجعها قبل كده."],
  suspend: ["Suspend","Pause study until you resume. Progress stays saved.","إيقاف","وقف المذاكرة لحد ما ترجع البطاقة بنفس تقدمك."],
  reset: ["Reset","Start this card as new. Past review records remain archived.","تصفير","ابدأ البطاقة من جديد مع الاحتفاظ بسجل المراجعات القديم."],
  preview: ["Quick Preview","Read freely without changing progress or earning points.","معاينة سريعة","اقرأ براحتك من غير تغيير التقدم أو كسب نقاط."],
  delete: ["Delete","Move a card or its whole note to Trash. Restore for at least 30 days.","حذف","انقل بطاقة أو الملاحظة كلها للسلة. تقدر تسترجعها لمدة ٣٠ يوم على الأقل."],
} as const;
export type Term = keyof typeof terms;
export function Help({ term, ar }: { term: Term; ar: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const title = terms[term][ar ? 2 : 0];
  return <span onClick={e => e.stopPropagation()} onKeyDown={e => e.stopPropagation()}>
    <button type="button" ref={trigger} aria-haspopup="dialog" aria-label={(ar ? "شرح " : "About ") + title}
      className="size-10 text-xl text-accent-primary" onClick={() => {
        const box = dialog.current!, rect = trigger.current!.getBoundingClientRect();
        box.style.setProperty("--left", Math.max(12,Math.min(innerWidth-332,rect.left-140))+"px");
        box.style.setProperty("--top", Math.max(12,Math.min(innerHeight-220,rect.bottom+6))+"px");
        box.showModal();
      }}>ⓘ</button>
    <dialog ref={dialog} aria-label={title} onCancel={e => {e.preventDefault(); dialog.current?.close();}}
      onClose={() => trigger.current?.focus()} onClick={e => {if(e.target === dialog.current) dialog.current.close();}}
      className="fixed inset-auto bottom-0 left-0 m-0 w-full max-w-full rounded-t-2xl bg-surface-elevated text-foreground backdrop:bg-black/60 sm:bottom-auto sm:left-[var(--left)] sm:top-[var(--top)] sm:w-80 sm:rounded-2xl">
      <span className="block p-5 text-start text-sm font-normal">
        <strong className="block text-accent-primary">{title}</strong>
        <span className="my-3 block">{terms[term][ar ? 3 : 1]}</span>
        <button type="button" className="min-h-11 font-bold" onClick={() => dialog.current?.close()}>{ar?"إغلاق":"Close"}</button>
      </span>
    </dialog>
  </span>;
}
