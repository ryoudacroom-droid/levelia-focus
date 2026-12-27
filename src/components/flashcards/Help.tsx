import { createContext, useContext, useRef } from "react";

export const HelpPause = createContext<(open:boolean)=>void>(()=>{});
const terms = {
  decks:["Flashcards","Create cards or import a deck. Expand a folder, then choose Study. Reveal the answer and rate your recall to schedule the next review. Browse cards to search or edit.","البطاقات التعليمية","أنشئ بطاقة أو استورد مجموعة. افتح المجلد واضغط «ذاكر». اكشف الإجابة وقيّم تذكّرك عشان تحدد موعد المراجعة. للبحث والتعديل افتح «تصفّح البطاقات»."],
  backup:["Backup","A backup captures your library at export time. If you study afterwards, export a newer copy.","النسخة الاحتياطية","النسخة الاحتياطية بتحفظ حالتك وقت التصدير. لو ذاكرت بعدها، صدّر نسخة أحدث."],
  statistics:["Study activity","Three grades on one card count as one card and three attempts. Undo keeps active time but removes the grade. Streaks count consecutive days with grades.","نشاط المذاكرة","لو ذاكرت نفس الكارت 3 مرات، ده كارت واحد و3 محاولات. التراجع بيلغي التقييم وبيحافظ على الوقت النشط. السلسلة بتحسب الأيام المتتالية اللي فيها تقييمات."],
  measured:["Review recall","First due Review per card on the selected day. Hard, Good and Easy pass. Again fails even if you succeed later. At least five samples are needed. Past results do not guarantee recall.","تذكّر المراجعة","بنحسب أول مراجعة مستحقة لكل كارت في اليوم. بصعوبة وجيد وسهل نجاح، ونسيت إخفاق حتى لو نجحت بعدها. النسبة بتظهر من ٥ مراجعات ومش ضمان للمستقبل."],
  quick:["Quick review","For familiar facts, Good goes straight to review. Forget a word and it comes back for practice.","مراجعة سريعة","لو المعلومة مألوفة، «جيد» ينقلك للمراجعات الجاية. لو نسيتها هنرجّعهالك."],
  balanced:["Balanced","A new fact comes back after a short break before regular reviews. Try it for a new definition.","طبيعي","هترجع للمعلومة الجديدة بعد فاصل قصير قبل ما تدخل جدول المراجعات. جرّبه مع تعريف جديد."],
  memorization:["Memorization","Recall a fact several times today. Useful when starting a new topic.","حفظ وتثبيت","هتتدرّب على استرجاع المعلومة أكتر من مرة خلال اليوم. مناسب لو بتبدأ موضوع جديد."],
  order:["Display order","Start with reviews, new cards or a mix. A retry that becomes due while studying goes first.","ترتيب العرض","اختار تبدأ بالمراجعات أو الجديد أو تخلطهم. لو جه ميعاد إعادة كارت وإنت بتذاكر، هياخد الأولوية."],
  batch:["New batch","Add up to 20 new cards. Reviews and retries are extra, so 5 reviews can make 25 cards.","دفعة جديدة","بتضيف لحد 20 كارت جديد. المراجعات والمحاولات الإضافية مش محسوبة من الـ20."],
  siblings:["Bury siblings","Cards from the same note are siblings. Study English to Arabic and the reverse waits until tomorrow to avoid giving away the answer. Progress stays saved.","تأجيل الكروت المرتبطة","الكروت المرتبطة طالعة من نفس الملاحظة. لو ذاكرت كلمة من الإنجليزي للعربي، هنأجّل الكارت العكسي لبكرة عشان ما يلمّحش للإجابة. التقدّم محفوظ."],
  bury:["Bury card","Hide until the next study day. Unbury it this evening if you want to return sooner.","تأجيل الكارت","يخفي الكارت من المذاكرة لحد يوم المذاكرة الجاي. تقدر ترجّعه قبلها، مثلًا بالليل."],
  suspend:["Suspend","Keep the card in your library until you resume it, for example after an exam.","إيقاف","الكارت هيفضل في المكتبة ومش هيظهر في المذاكرة لحد ما تشغّله بنفسك، مثلًا بعد الامتحان."],
  reset:["Reset progress","Return this card to New, even after several reviews. Content stays and past reviews remain archived.","تصفير التقدّم","الكارت هيرجع جديد حتى لو راجعته قبل كده. محتواه هيفضل موجود وسجل المراجعات القديم محفوظ."],
  preview:["Quick Preview","Read either side at any time, even before an exam, without changing the next review.","المعاينة","شوف السؤال والإجابة في أي وقت، مثلًا قبل الامتحان، من غير ما تغيّر ميعاد المراجعة."],
  practice:["Free practice","Test yourself and repeat missed words without changing your schedule.","التدريب الحر","اختبر نفسك وكرر اللي نسيته، زي الكلمات الصعبة، من غير ما تغيّر جدولك."],
  ratings:["Ratings","Again if wrong or forgotten. Hard if correct with effort. Good for normal recall. Easy for an instant answer.","التقييم","نسيت لو الإجابة غلط أو مش فاكرها. بصعوبة لو صح بعد مجهود. جيد لو افتكرتها عادي. سهل لو افتكرتها فورًا."],
  timer:["Answer timer","You have 60 seconds to think. Revealing or pausing stops the clock, so you can read at your pace.","مؤقت الإجابة","عندك 60 ثانية للتفكير. الوقت بيقف لما تكشف الإجابة أو توقف المذاكرة عشان تقرأ براحتك."],
  auto:["Automatic Again","If time runs out before you reveal, we record Again and show the answer. You can undo it.","تسجيل «نسيت» تلقائيًا","لو الوقت خلص قبل كشف الإجابة هنسجل «نسيت» ونوريك الإجابة. تقدر تتراجع."],
  due:["Due","Ready to study now. A review scheduled for today counts from local midnight.","مستحق","جاهز للمذاكرة دلوقتي. مثلًا مراجعة النهارده متاحة من نص الليل."],
  learning:["Learning","A new card is still in short practice. A forgotten review enters relearning for another try.","التعلّم وإعادة التعلّم","كارت جديد بتتمرّن عليه على فترات قصيرة. لو نسيت كارت في المراجعة بيرجع لإعادة التعلّم عشان تجرّبه تاني."],
  difficult:["Repeated lapses","After eight forgotten reviews, try rewriting the question. The card stays active.","تكرار النسيان","بعد نسيان الكارت في ٨ مراجعات جرّب تعيد صياغة السؤال. الكارت بيفضل شغّال."],
  retention:["Retention","How much you aim to remember. More practice can help with a new chapter, but recall is never guaranteed.","التذكّر","الهدف إنك تفتكر اللي ذاكرته. التدريب أكتر ممكن يساعد في فصل جديد، لكن التذكّر مش مضمون."],
  note: ["Note","One source for several cards, like both directions of a word. Editing it changes the matching cards together.","ملاحظة","مصدر لبطاقة أو أكتر زي كلمة وترجمتها. تعديلها بيغيّر البطاقات المرتبطة بيها."],
  card: ["Card","One question with its own answer and review schedule.","بطاقة","سؤال له إجابة ومواعيد مراجعة مستقلة."],
  tag: ["Tag","A word that helps you find related cards across packs, like Biology.","وسم","كلمة تساعدك تلاقي البطاقات المرتبطة في مجموعات مختلفة، زي أحياء."],
  delete: ["Delete","Move a card or its whole note to Trash. Restore for at least 30 days.","حذف","انقل بطاقة أو الملاحظة كلها للسلة. تقدر تسترجعها لمدة ٣٠ يوم على الأقل."],
} as const;
export type Term = keyof typeof terms;
export function Help({ term, ar }: { term: Term; ar: boolean }) {
  const pause = useContext(HelpPause);
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const title = terms[term][ar ? 2 : 0];
  return <span onClick={e => e.stopPropagation()} onKeyDown={e => e.stopPropagation()}>
    <button type="button" ref={trigger} aria-haspopup="dialog" aria-label={(ar ? "شرح " : "About ") + title}
      className="size-10 text-xl text-accent-primary" onClick={() => {
        const box = dialog.current!, rect = trigger.current!.getBoundingClientRect();
        box.style.setProperty("--left", Math.max(12,Math.min(innerWidth-332,rect.left-140))+"px");
        box.style.setProperty("--top", Math.max(12,Math.min(innerHeight-220,rect.bottom+6))+"px");
        pause(true); box.showModal();
      }}>{term==="decks"?(ar?"؟":"?"):"ⓘ"}</button>
    <dialog ref={dialog} aria-label={title} onCancel={e => {e.preventDefault(); dialog.current?.close();}}
      onClose={() => {pause(false); trigger.current?.focus();}} onClick={e => {if(e.target === dialog.current) dialog.current.close();}}
      className="fixed inset-auto bottom-0 left-0 m-0 w-full max-w-full rounded-t-2xl bg-surface-elevated text-foreground backdrop:bg-black/60 sm:bottom-auto sm:left-[var(--left)] sm:top-[var(--top)] sm:w-80 sm:rounded-2xl">
      <span className="block p-5 text-start text-sm font-normal">
        <strong className="block text-accent-primary">{title}</strong>
        <span className="my-3 block">{terms[term][ar ? 3 : 1]}</span>
        <button type="button" className="min-h-11 font-bold" onClick={() => dialog.current?.close()}>{ar?"إغلاق":"Close"}</button>
      </span>
    </dialog>
  </span>;
}
