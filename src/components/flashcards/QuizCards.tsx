import { useLayoutEffect,useState } from "react";
import { Library } from "../../lib/flashcards/library";
import { candidates,type Candidate } from "../../lib/flashcards/quiz";
import type { McqQuestion } from "../../types/study";

type Props={owner:string;collection:string;attempt:string;ar:boolean;questions:McqQuestion[];answers:Record<string,number>};
export default function QuizCards({owner,collection,attempt,ar,questions,answers}:Props){
  const t=(en:string,arabic:string)=>ar?arabic:en;
  const [items,set]=useState<Candidate[]>([]);
  const [preview,open]=useState(false);
  const [pack,choose]=useState(t("Quiz mistakes","أخطاء الاختبارات"));
  const [busy,wait]=useState(false);
  const [failed,fail]=useState(false);
  const [saved,done]=useState<number>();
  const [session]=useState(()=>({owner,attempt,collection,questions,answers}));
  const [db,connect]=useState<Library>();
  useLayoutEffect(()=>{
    const store=new Library(session.owner);
    const list=candidates(session.questions,session.answers,session.collection);
    let live=true;
    if(list.length)void store.questions(list).then(async rows=>{
      if(!live)return;
      const key="quiz-offer:"+session.attempt;
      const first=await store.run(true,async r=>{
        if(await r.get("preferences",key))return false;
        await r.put("preferences",key,"1");
        return true;
      });
      if(first && live){connect(store);set(rows);}
    }).catch(()=>{ /* Optional conversion cannot block quiz results. */ });
    return ()=>{live=false;store.close();};
  },[session]);
  if(!db || owner!==session.owner || attempt!==session.attempt || !items.length)return null;
  const eligible=items.filter(i=>!i.existing).length;
  if(saved!==undefined)return <p role="status">{t("Saved on device","محفوظ على الجهاز")} · {saved}</p>;
  return <section className="space-y-3 rounded-xl bg-surface-elevated p-4 text-sm [&_button]:min-h-11 [&_button]:px-3 [&_textarea]:w-full [&_textarea]:rounded-lg [&_textarea]:bg-background [&_textarea]:p-2">
    {items.filter(i=>i.existing).map(i=><p key={i.source.noteId}>{t("Already in library","موجود في المكتبة")} · <bdi>{i.existing}</bdi></p>)}
    {!!eligible && (!preview?<><p>{t("Turn your mistakes into review cards?","تحب تحوّل أخطاءك لكروت مراجعة؟")} · {eligible}</p>
      <button className="text-accent-primary" onClick={()=>open(true)}>{t("Preview","معاينة")}</button></>:
      <fieldset disabled={busy} className="space-y-4">
        <label>{t("Destination pack","المجموعة")} <input className="w-full rounded-lg bg-background p-2" value={pack} onChange={e=>choose(e.target.value)}/></label>
        {items.map((item,i)=>item.existing?null:<div key={item.source.noteId}>
          <label><input type="checkbox" checked={item.selected} onChange={()=>set(items.map(x=>x===item?{...x,selected:!x.selected}:x))}/> {t("Include card","احفظ الكارت")} {i+1}</label>
          {(["front","back","explanation"] as const).map((key,j)=><label key={key}>
            {(ar?["السؤال","الإجابة","الشرح"]:["Question","Answer","Explanation"])[j]}
            <textarea dir="auto" value={item.draft[key]??""} onChange={e=>set(items.map(x=>x===item?{...x,draft:{...x.draft,[key]:e.target.value}}:x))}/>
          </label>)}
        </div>)}
        <button className="rounded-xl bg-accent-primary text-background" disabled={!pack.trim()||!items.some(i=>i.selected)||items.some(i=>i.selected&&(!i.draft.front.trim()||!i.draft.back.trim()))}
          onClick={async()=>{
            wait(true);fail(false);
            try{const rows=await db.questions(items,pack);done(rows.filter(i=>i.selected).length);}
            catch{fail(true);}finally{wait(false);}
          }}>{t("Save selected cards","احفظ الكروت المحددة")}</button>
      </fieldset>)}
    {failed&&<p role="alert">{t("Couldn't save. Try again.","تعذر الحفظ، جرّب تاني.")}</p>}
    <button disabled={busy} onClick={()=>set([])}>{t("Not now","مش دلوقتي")}</button>
  </section>;
}
