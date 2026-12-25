import { useEffect, useRef, useState } from "react";
import type { Library } from "../../lib/flashcards/library";
import type { Row, Query } from "../../lib/flashcards/content";
import { Rich, Media } from "./Editor";
import { Help } from "./Help";
import { State } from "../../lib/flashcards/engine";

function Attachments({ db, id, ar }: { db:Library; id:string; ar:boolean }) {
  const [files,set] = useState<Blob[]>([]);
  useEffect(()=>{
    let active=true;
    db.detail(id).then(d=>{if(active) set([...d.files.values()]);}).catch(()=>{});
    return ()=>{active=false;};
  },[db,id]);
  return files.map((file,i)=><Media key={i} file={file} ar={ar}/>);
}

export function Preview({ db, ar, query, position, total, move, close, edit, shuffle, setShuffle }: {
  db:Library; ar:boolean; query:Query; position:number; total:number;
  move(n:number):void; close():void; edit(id:string):void;
  shuffle:number[]; setShuffle(order:number[]):void;
}) {
  const [mode,setMode]=useState("flip");
  const [flipped,setFlipped]=useState(false);
  const [repeat,setRepeat]=useState<number[]>([]);
  const [rows,setRows]=useState<Row[]>([]);
  const [failed,fail]=useState(false);
  const x=useRef(0);
  const t=(en:string,arabic:string)=>ar?arabic:en;
  const count=mode==="read"?6:1;
  const step=(delta:number)=>{
    setFlipped(false);
    move((position+delta+total)%total);
  };
  useEffect(()=>{
    let active=true;
    const indices=shuffle.length===total ? shuffle.slice(position,position+count) : [];
    const load=indices.length ? Promise.all(indices.map(i=>db.browse(query,i,1))).then(p=>p.flatMap(v=>v.rows))
      : db.browse(query,position,count).then(v=>v.rows);
    load.then(data=>{if(active)setRows(data);}).catch(()=>{if(active)fail(true);});
    return ()=>{active=false;};
  },[db,query,position,count,shuffle,total]);
  useEffect(()=>{
    function key(e:KeyboardEvent) {
      if(document.querySelector("dialog[open]") || (e.target as HTMLElement)?.closest?.("audio,select,input,textarea")) return;
      if(e.key==="Escape") close();
      if(e.key==="ArrowRight" || e.key==="ArrowLeft") {
        e.preventDefault(); step((e.key==="ArrowRight")!==ar ? 1 : -1);
      }
      if(e.key===" " && mode==="flip" && !(e.target as HTMLElement)?.closest?.("button")) {
        e.preventDefault(); setFlipped(v=>!v);
      }
    }
    window.addEventListener("keydown",key);
    return ()=>window.removeEventListener("keydown",key);
  });
  return <>
    <div className="flex flex-wrap items-center gap-2">
      <button onClick={close}>{t("Library","المكتبة")}</button>
      {t("Quick Preview","معاينة سريعة")}<Help ar={ar} term="preview"/>
      <select aria-label={t("Reading mode","طريقة القراءة")} value={mode} onChange={e=>{setMode(e.target.value);setFlipped(false);}}>
        <option value="flip">{t("Flip","اقلب")}</option><option value="both">{t("Both sides","الوجهين")}</option>
        <option value="read">{t("Continuous reading","قراءة متصلة")}</option>
      </select>
      <button aria-pressed={shuffle.length===total} onClick={()=>{
        const order=Array.from({length:total},(_,i)=>i);
        for(let i=total-1;i>0;i--){const j=Math.floor(Math.random()*(i+1)); [order[i],order[j]]=[order[j],order[i]];}
        setShuffle(shuffle.length===total?[]:order);setFlipped(false);
      }}>{t("Shuffle","خلط")}</button>
    </div>
    {mode==="flip" && <div className="flex flex-wrap items-center gap-1 text-sm">
      {t("Free practice","التدريب الحر")}<Help ar={ar} term="practice"/>
      {flipped && <button onClick={()=>{
        const index=shuffle.length===total?shuffle[position]:position;
        setRepeat(old=>[...new Set([...old,index])]);step(1);
      }}>{t("Repeat later","كرّر بعدين")}</button>}
      {!!repeat.length && <button onClick={()=>{
        const [index,...rest]=repeat;
        setRepeat(rest);setFlipped(false);
        move(shuffle.length===total?Math.max(0,shuffle.indexOf(index)):Math.min(index,total-1));
      }}>{t("Try again","جرّب تاني")} · {repeat.length}</button>}
    </div>}
    {failed && <p role="alert">{t("Could not read cards","تعذر قراءة البطاقات")}</p>}
    <div className="space-y-3" onTouchStart={e=>{x.current=e.touches[0].clientX;}}
      onTouchEnd={e=>{const dx=e.changedTouches[0].clientX-x.current;if(Math.abs(dx)>70)step((dx<0)!==ar?1:-1);}}>
      {rows.map(({card,schedule})=><article className="rounded-2xl bg-surface p-5" key={card.id}>
        <div className="flex items-center justify-between text-sm"><bdi>{card.pack}</bdi>
          <button onClick={()=>edit(card.note)}>{t("Edit note","تعديل الملاحظة")}</button></div>
        {card.originalDeck && <p className="break-words text-sm">{t("Original deck","المجموعة الأصلية")} · <bdi>{card.originalDeck}</bdi></p>}
        {!!card.tags?.length && <p dir="auto" className="break-words text-sm">{card.tags.join(" · ")}</p>}
        <p className="text-sm text-text-secondary">{t("Due","مستحق")} · <bdi>{schedule.memory.state===State.New
          ? t("New","جديد"):schedule.memory.state===State.Review?schedule.dueDay:
            new Date(schedule.memory.dueAt).toLocaleString(ar?"ar-EG":"en")}</bdi><Help ar={ar} term="due"/></p>
        <div className="my-6 text-xl">{mode==="flip" ?
          <button className="min-h-40 w-full" onClick={()=>setFlipped(!flipped)} aria-label={t("Flip card","اقلب البطاقة")}>
            <Rich text={flipped?card.answer:card.question}/></button> :
          <><Rich text={card.question}/><hr className="my-4 border-border-subtle"/><Rich text={card.answer}/></>}</div>
        <Attachments db={db} id={card.note} ar={ar}/>
      </article>)}
    </div>
    <div className="flex items-center justify-between"><button onClick={()=>step(position ? -Math.min(count,position) : -(total%count || count))}>{t("Previous","السابق")}</button>
      <span dir="ltr">{position+1} / {total}</span>
      <button onClick={()=>step(Math.min(count,total-position))}>{t("Next","التالي")}</button></div>
  </>;
}
