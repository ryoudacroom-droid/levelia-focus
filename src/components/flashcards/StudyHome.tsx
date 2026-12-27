import { Settings2, LibraryBig } from "lucide-react";
import { useEffect, useState } from "react";
import type { Library } from "../../lib/flashcards/library";
import { overview } from "../../lib/flashcards/overview";
import { configure, study, type Settings, type StudyView } from "../../lib/flashcards/study";
import { Help } from "./Help";
import { DeckTree, deckPath } from "./DeckTree";
import { StudyRound } from "./StudyRound";

type Props={ exit():void; children:React.ReactNode; db:Library; ar:boolean; effort?(hashes:string[]):void; browse(pack:string,preview?:boolean):void };
type Summary=Awaited<ReturnType<typeof overview>>;
export function StudyHome({db,ar,effort,browse,exit,children}:Props) {
  const [pack,choose]=useState<string>();
  const [data,set]=useState<Summary>();
  const [round,open]=useState<StudyView>();
  const [config,edit]=useState(false);
  const [error,fail]=useState(false);
  const [version,reload]=useState(0);
  const t=(en:string,arabic:string)=>ar?arabic:en;
  useEffect(()=>{
    if(round)return;
    let active=true;
    const load=()=>overview(db,pack).then(v=>{if(active)set(v);}).catch(()=>{if(active)fail(true);});
    void load();
    const timer=setInterval(load,30000);
    window.addEventListener("focus",load);
    return ()=>{active=false;clearInterval(timer);window.removeEventListener("focus",load);};
  },[db,pack,round,version]);
  function back(){
    if(config)edit(false);
    else if(pack){choose(undefined);set(undefined);}
    else exit();
  }
  useEffect(()=>{
    function android(e:Event){if(!round){e.preventDefault();back();}}
    window.addEventListener("tour-back",android);
    return ()=>window.removeEventListener("tour-back",android);
  });
  if(round)return <StudyRound db={db} ar={ar} initial={round} effort={effort} exit={()=>{open(undefined);set(undefined);}}/>;
  if(error)return <button onClick={()=>{fail(false);reload(v=>v+1);}}>{t("Local storage error · Retry","مشكلة في التخزين · حاول تاني")}</button>;
  if(!data)return <p role="status">{t("Opening study…","بنجهّز المذاكرة…")}</p>;
  const {selected:p,list}=data;
  const start=(name:string)=>study(db,name,"start").then(open).catch(()=>fail(true));
  const total=p?.states.reduce((a,b)=>a+b,0)??0;
  return <>
    <header className="flex flex-wrap items-center gap-2">
      <button className="flex items-center gap-1 bg-surface-elevated text-sm" onClick={back}>{t("Back","رجوع")}</button>
      <h2 className="min-w-0 flex-1 text-lg font-bold wrap-anywhere" dir="auto">{pack?deckPath(pack).at(-1):t("Flashcards","البطاقات التعليمية")}</h2>
      {!config && <button className="flex items-center gap-1 text-sm text-violet-300" onClick={()=>edit(true)}><Settings2 size={16}/>{t("Settings","الإعدادات")}</button>}
    </header>
    {config ? <Options ar={ar} config={data.config} pack={pack} save={value=>{
      configure(db,pack,value).then(()=>{set(undefined);edit(false);reload(v=>v+1);}).catch(()=>fail(true));
    }}/> : <>
      {!p ? <>
        {children}
        <div className="flex items-center justify-between">
          <h3 className="font-bold">{t("Decks","المجموعات")} · {list.length}</h3>
          <button className="flex items-center gap-2 bg-cyan-400/10 text-sm text-cyan-200" onClick={()=>browse("")}>
            <LibraryBig size={16}/>{t("Browse cards","تصفّح البطاقات")}
          </button>
        </div>
        {!!list.length && <DeckTree list={list} ar={ar} start={start} details={name=>{choose(name);set(undefined);}}/>}
      </> : <div className="space-y-3 rounded-2xl border border-border-subtle bg-surface p-5">
          <progress className="w-full accent-accent-primary" value={total-p.states[0]} max={total}/>
          <p>{t("Seen at least once, not mastery","اتعرضت عليك مرة على الأقل، مش مقياس للإتقان")} · {total-p.states[0]} / {total}</p>
          <label><input type="checkbox" checked={!data.paused} onChange={e=>{
            const enable=e.target.checked;
            void db.run(true,async r=>{
              if(enable)await r.remove("preferences","no-new:"+p.pack);
              else await r.put("preferences","no-new:"+p.pack,"1");
            }).then(()=>reload(v=>v+1)).catch(()=>fail(true));
          }}/> {t("Introduce new cards here · reviews stay available","ابدأ بطاقات جديدة هنا · المراجعات متاحة دايمًا")}</label>
          <div className="grid grid-cols-2 gap-2">{p.states.map((n,i)=><span key={i}>
            {(ar?["جديد","تعلّم","مراجعة","إعادة تعلّم"]:["New","Learning","Review","Relearning"])[i]} · {n}
            {i===1 && <Help term="learning" ar={ar}/>}</span>)}</div>
          <div className="flex flex-wrap items-center gap-2">
            <button className="primary" onClick={()=>start(p.pack)}>{t("Study","مذاكرة")}</button>
            <button className="bg-sky-400/15 text-sky-300" onClick={()=>browse(p.pack)}>{t("Browse","تصفّح")}</button>
            <button className="bg-cyan-400/15 text-cyan-200" onClick={()=>browse(p.pack,true)}>{t("Preview","معاينة")}</button><Help ar={ar} term="preview"/>
          </div>
      </div>}
    </>}
  </>;
}

function Options({ar,config,pack,save}:{ar:boolean;config:Summary["config"];pack?:string;save(v?:Settings):void}){
  const [value,set]=useState(config.value);
  const t=(en:string,arabic:string)=>ar?arabic:en;
  return <div className="space-y-4">
    <h3 className="font-bold">{pack?t("Pack settings","إعدادات المجموعة"):t("Library defaults","الإعدادات الأساسية للمكتبة")}</h3>
    {pack && (config.override?<button onClick={()=>save()}>{t("Use library defaults","استخدم إعدادات المكتبة")}</button>:
      <p>{t("Using library defaults. Saving changes only this pack.","بتستخدم إعدادات المكتبة. الحفظ هيغيّر المجموعة دي بس.")}</p>)}
    <fieldset className="space-y-2">
      <legend>{t("Retention goal","هدف التذكّر")}<Help ar={ar} term="retention"/></legend>
      {(["quick","balanced","memorization"] as const).map((preset,i)=>
        <div key={preset} className="flex items-center rounded-xl bg-surface p-3">
          <label className="flex-1"><input className="me-2 !w-auto" type="radio" name="preset" checked={value.preset===preset}
            onChange={()=>set({...value,preset})}/>
            {(ar?["مراجعة سريعة","طبيعي","حفظ وتثبيت"]:["Quick review","Balanced","Memorization"])[i]}
            <span className="block text-sm text-text-secondary">{(ar?["للمعلومات المألوفة","فاصل قصير قبل المراجعة","تدريب أكتر على الجديد"]:
              ["For familiar material","A short practice break","Extra practice for new topics"])[i]}</span></label>
          <Help ar={ar} term={preset}/>
        </div>)}
    </fieldset>
    <div>{t("Display order","ترتيب العرض")}<Help term="order" ar={ar}/>
      <select value={value.order} aria-label={t("Display order","ترتيب العرض")}
        onChange={e=>set({...value,order:e.target.value as Settings["order"]})}>
        <option value="reviews-first">{t("Reviews first","المراجعات الأول")}</option>
        <option value="interleave">{t("Mix evenly","اخلط بالتساوي")}</option>
        <option value="new-first">{t("New first","الجديد الأول")}</option>
      </select>
    </div>
    {(["siblings","timer","auto"] as const).map((key,i)=>key==="auto"&&!value.timer?null:
      <div className="flex items-center" key={key}><label>
        <input type="checkbox" className="me-2" checked={value[key]} onChange={e=>set({...value,[key]:e.target.checked})}/>
        {(ar?["تأجيل الكروت المرتبطة","مؤقت الإجابة","تسجيل «نسيت» تلقائيًا"]:["Bury siblings","Answer timer","Automatic Again"])[i]}
      </label><Help term={key} ar={ar}/></div>)}
    <button className="primary" onClick={()=>save(value)}>{t("Save settings","حفظ الإعدادات")}</button>
  </div>;
}
