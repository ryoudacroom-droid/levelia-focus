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
  const [training,practice]=useState(false);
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
      if(training || document.querySelector("dialog[open]") || (e.target as HTMLElement)?.closest?.("audio,select,input,textarea")) return;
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
  if(training)return <Practice db={db} ar={ar} query={query} close={()=>practice(false)}/>;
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
    <div><button onClick={()=>practice(true)}>{t("Free practice","التدريب الحر")}</button><Help ar={ar} term="practice"/></div>
    {failed && <p role="alert">{t("Could not read cards","تعذر قراءة البطاقات")}</p>}
    <div className="space-y-3" onTouchStart={e=>{x.current=e.touches[0].clientX;}}
      onTouchEnd={e=>{const dx=e.changedTouches[0].clientX-x.current;if(Math.abs(dx)>70)step((dx<0)!==ar?1:-1);}}>
      {rows.map(({card,schedule})=><article className="rounded-2xl bg-surface p-5" key={card.id}>
        <div className="flex items-center justify-between text-sm"><bdi>{card.pack}</bdi>
          <button onClick={()=>edit(card.note)}>{t("Edit note","تعديل الملاحظة")}</button></div>
        {card.originalDeck && <p className="break-words text-sm">{t("Original deck","المجموعة الأصلية")} · <bdi>{card.originalDeck}</bdi></p>}
        {!!card.tags?.length && <p dir="auto" className="break-words text-sm">{card.tags.join(" · ")}</p>}
        <div className="text-sm text-text-secondary">{t("Due","مستحق")} · <bdi>{schedule.memory.state===State.New
          ? t("New","جديد"):schedule.memory.state===State.Review?schedule.dueDay:
            new Date(schedule.memory.dueAt).toLocaleString(ar?"ar-EG":"en")}</bdi><Help ar={ar} term="due"/></div>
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

function Practice({db,ar,query,close}:{db:Library;ar:boolean;query:Query;close():void}){
  const t=(en:string,arabic:string)=>ar?arabic:en;
  const [packs,set]=useState<string[]>([]);
  const [queue,update]=useState<string[]>();
  const [card,display]=useState<Row["card"]>();
  const [answer,reveal]=useState(false);
  const [error,fail]=useState(false);
  const [busy,wait]=useState(false);
  const id=queue?.[0];
  useEffect(()=>{
    let live=true;
    db.browse({pack:"",text:"",filter:"all"},0,0).then(v=>{if(live)set(v.packs);}).catch(()=>fail(true));
    return ()=>{live=false;};
  },[db]);
  useEffect(()=>{
    if(!id)return;
    let live=true;
    db.run(false,r=>r.get("cards",id)).then(c=>{if(live)display(c);}).catch(()=>fail(true));
    return ()=>{live=false;};
  },[id,db]);
  function next(miss:boolean){
    reveal(false);
    update(q=>q?.length?(miss?[...q.slice(1),q[0]]:q.slice(1)):q);
  }
  return <>
    <button onClick={close}>{t("Quick Preview","معاينة سريعة")}</button>
    <h2>{t("Free practice","التدريب الحر")}<Help ar={ar} term="practice"/></h2>
    {error&&<p role="alert">{t("Could not load cards","تعذر تحميل الكروت")}</p>}
    {!queue?<form className="grid gap-3" onSubmit={e=>{
      e.preventDefault();
      const form=new FormData(e.currentTarget);
      const pack=String(form.get("pack")),tag=String(form.get("tag")).trim(),mode=form.get("mode");
      wait(true);
      db.run(false,async r=>{
        const result:string[]=[];
        let after="";
        for(;;){
          const page=await r.page("cards",after);
          if(!page.length)return result;
          for(const {value:c} of page){
            after=c.id;
            if(c.deleted||c.omitted||(pack&&pack!==c.pack)||(mode==="favorite"&&!c.favorite))continue;
            if(tag && !(c.tags??(await r.get("notes",c.note))?.tags)?.some(s=>s.toLowerCase()===tag.toLowerCase()))continue;
            if(mode==="difficult" && ((await r.get("progress",c.id))?.memory.lapses??0)<8)continue;
            if(mode==="errors" && !(await r.history(c.id)).some(v=>v.kind==="grade"&&v.rating===1&&!v.attempt?.reversed))continue;
            result.push(c.id);
          }
        }
      }).then(update).catch(()=>fail(true)).finally(()=>wait(false));
    }}>
      <label>{t("Pack","المجموعة")}<select name="pack" key={packs.length} defaultValue={query.pack}>
        <option value="">{t("All","الكل")}</option>{packs.map(p=><option key={p}>{p}</option>)}</select></label>
      <label>{t("Tag","وسم")}<input name="tag" defaultValue={query.text.startsWith("tag:")?query.text.slice(4):""}/></label>
      <select aria-label={t("Filter","تصفية")} name="mode" defaultValue={query.filter}>
        {["all","favorite","difficult","errors"].map((m,i)=><option key={m} value={m}>{(ar?["الكل","المفضلة","صعبة","نسيتها"]:["All","Favorites","Difficult","Missed"])[i]}</option>)}
      </select>
      <button disabled={busy} className="primary">{t("Start practice","ابدأ التدريب")}</button>
    </form>:!id?<button onClick={()=>update(undefined)}>{t("No cards left · choose again","مفيش كروت باقية · اختار تاني")}</button>:
      card?.id===id && <article className="space-y-4 rounded-xl bg-surface p-4">
        <p>{t("Remaining","المتبقي")} · {queue.length}</p>
        <Rich text={card.question}/><Attachments db={db} ar={ar} id={card.note}/>
        {answer?<><Rich text={card.answer}/>
          <button onClick={()=>next(true)}>{t("Try again","محتاج أعيدها")}</button>
          <button onClick={()=>next(false)}>{t("Remembered","افتكرتها")}</button>
        </>:<button onClick={()=>reveal(true)}>{t("Show answer","كشف الإجابة")}</button>}
      </article>}
  </>;
}
