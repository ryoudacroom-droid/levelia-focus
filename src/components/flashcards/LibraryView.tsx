"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Layers3, ChartColumn, HardDrive, Plus, Upload, Eye } from "lucide-react";
import { Library, type Action } from "../../lib/flashcards/library";
import { filters, type Query } from "../../lib/flashcards/content";
import { Editor, type Detail } from "./Editor";
import { Help, type Term } from "./Help";
import { Statistics } from "./Statistics";
import { Preview } from "./Preview";
import { ImportPanel } from "./ImportPanel";
import { Reminders } from "./Reminders";
import { StudyHome } from "./StudyHome";

const filterNames = ["الكل","جديدة","تعلّم","مراجعة","إعادة تعلّم","مستحقة","مجدولة","صعبة","أخطاء","مفضلة","بعلامة","موقوفة","مؤجلة","السلة"];
const actions = {
  copyCard:["Copy card as new","نسخ البطاقة كجديدة"], tagNote:["Tag linked notes","وسم الملاحظات المرتبطة"],
  favorite:["Toggle favorite","تبديل المفضلة"], flagged:["Toggle flag","تبديل العلامة"], move:["Move","نقل"],
  duplicate:["Copy note as new","نسخ الملاحظة كجديدة"], bury:["Bury","تأجيل"], unbury:["Unbury","إلغاء التأجيل"],
  suspended:["Suspend","إيقاف"], resume:["Resume","استئناف"], reset:["Reset progress","تصفير التقدم"],
  delete:["Delete card","حذف البطاقة"], deleteNote:["Delete whole note","حذف الملاحظة بالكامل"],
  restore:["Restore card","استرجاع البطاقة"], restoreNote:["Restore whole note","استرجاع الملاحظة بالكامل"],
};
type Props = {owner:string; ar:boolean; back():void; effort?(hashes:string[]):void};
type Page = Awaited<ReturnType<Library["browse"]>> & { offset:number };
const blank:Query={text:"",pack:"",filter:"all"};
const height=88;

export default function LibraryView(props:Props) {
  const [db,setDb]=useState<Library>();
  useLayoutEffect(()=>{
    const store=new Library(props.owner);
    void Promise.resolve().then(()=>setDb(store));
    return ()=>store.close();
  },[props.owner]);
  return db && db.owner===props.owner ? <Browser {...props} db={db}/> : null;
}

function Browser({ar,back,db,effort}:Props & {db:Library}) {
  const [stats,setStats]=useState(false);
  const [importing,setImporting]=useState(false);
  const [studying,setStudying]=useState(true);
  const [query,setQuery]=useState(blank);
  const [page,setPage]=useState<Page>();
  const [start,setStart]=useState(0);
  const [version,refresh]=useState(0);
  const [selection,select]=useState<string[]>([]);
  const [editor,setEditor]=useState<Detail | "new">();
  const [position,move]=useState<number>();
  const [shuffle,setShuffle]=useState<number[]>([]);
  const [usage,setUsage]=useState<Awaited<ReturnType<Library["usage"]>>>();
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const scroll=useRef(0);
  const list=useRef<HTMLDivElement>(null);
  const t=(en:string,arabic:string)=>ar?arabic:en;
  const trash=query.filter==="trash";
  useEffect(()=>{
    if(studying)return;
    let active=true;
    db.browse(query,start,16).then(data=>{
      if(!active)return;
      if(start>=data.total && start){scroll.current=0;setStart(0);}
      setPage({...data,offset:start});
      if(!data.total)move(undefined);
    }).catch(()=>{if(active)setError("read");});
    return ()=>{active=false;};
  },[db,query,start,version,studying]);
  useLayoutEffect(()=>{if(list.current)list.current.scrollTop=scroll.current;},[editor,position,usage]);
  async function run(fn:()=>Promise<void>) {
    if(busy)return;
    setBusy(true);setError("");
    try {await fn();} catch(e){setError(e instanceof Error ? e.name==="QuotaExceededError" ? "quota" : e.message : "error");}
    finally {setBusy(false);}
  }
  function leave(){
    if(busy)return;
    if(stats)setStats(false);
    else if(importing){setImporting(false);filter(blank);refresh(v=>v+1);}
    else if(editor){if(confirm(t("Discard unsaved changes?","تجاهل التغييرات؟")))setEditor(undefined);}
    else if(usage)setUsage(undefined);
    else if(position!==undefined){move(undefined);setShuffle([]);}
    else if(!studying){filter(blank);setStudying(true);}
    else back();
  }
  useEffect(()=>{
    function android(e:Event){if(!studying||stats||importing||editor||usage){e.preventDefault();leave();}}
    window.addEventListener("tour-back",android);
    return ()=>window.removeEventListener("tour-back",android);
  });
  function filter(values:Partial<Query>){
    setQuery({...query,...values});setStart(0);scroll.current=0;
    if(list.current)list.current.scrollTop=0;
    select([]);setPage(undefined);
  }
  const edit=(id:string)=>run(async()=>setEditor(await db.detail(id)));
  function apply(action:Action){
    if(!selection.length)return;
    const label=actions[action][ar?1:0];
    const warning=action==="reset"?t(" Start as new. Past reviews stay archived."," هتبدأ من جديد وسجل المراجعات القديم هيفضل محفوظ."):"";
    if(["reset","delete","deleteNote"].includes(action) && !confirm(label+" · "+selection.length+"?"+warning))return;
    const pack=action==="move"?prompt(t("Destination pack","المجموعة الجديدة")):
      action==="tagNote"?prompt(t("Tag all cards in the selected notes","وسم كل بطاقات الملاحظات المحددة")):"";
    if(pack===null)return;
    void run(async()=>{await db.act(selection,action,pack);select([]);refresh(v=>v+1);});
  }
  const terms:Partial<Record<Action,Term>>={bury:"bury",suspended:"suspend",reset:"reset",delete:"delete"};
  return <section dir={ar?"rtl":"ltr"} className="mx-auto max-w-4xl space-y-4 pb-12 text-foreground
    [&_button]:rounded-xl [&_button]:px-3 [&_button]:py-2 [&_button]:font-semibold [&_button]:min-h-11
    [&_button:hover]:brightness-125 [&_button:focus-visible]:outline-2 [&_button:focus-visible]:outline-amber-300 [&_button[aria-pressed=true]]:text-accent-primary
    [&_select]:max-w-full [&_select]:rounded-xl [&_select]:bg-surface-elevated [&_select]:p-3
    [&_label]:block [&_input:not([type=checkbox])]:w-full [&_input]:rounded-xl [&_input]:bg-surface-elevated [&_input]:p-3
    [&_textarea]:w-full [&_textarea]:rounded-xl [&_textarea]:bg-surface-elevated [&_textarea]:p-3
    [&_.primary]:bg-accent-primary [&_.primary]:text-background [&_button:disabled]:opacity-60">
    {error && <p role="alert" className="text-danger">{error==="quota"?t("Storage full. Your previous data is safe.","المساحة ممتلئة. بياناتك السابقة محفوظة."):
      error==="restoreNote"?t("Restore the whole note first.","استرجع الملاحظة بالكامل الأول."):
      error==="restoreCard"?t("Use Restore card for individually deleted cards.","استخدم استرجاع البطاقة للبطاقات المحذوفة لوحدها."):
      t("Could not complete this action. Check local storage and reopen the library.","تعذر تنفيذ العملية. راجع التخزين وافتح المكتبة تاني.")}</p>}
    {stats?<Statistics db={db} ar={ar} close={leave}/>:importing?<ImportPanel owner={db.owner} ar={ar} close={leave}/> : studying && !editor && !usage ? <StudyHome exit={back} db={db} ar={ar} effort={effort} browse={(pack,preview)=>{
      filter({...blank,pack});setStudying(false);refresh(v=>v+1);if(preview)move(0);
    }}>
        <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4 [&_button]:flex [&_button]:items-center [&_button]:justify-center [&_button]:gap-2 [&_svg]:shrink-0">
          <button className="bg-emerald-400/15 text-emerald-300" onClick={()=>setEditor("new")}><Plus size={18}/>{t("New card","بطاقة جديدة")}</button>
          <button className="bg-sky-400/15 text-sky-300" onClick={()=>setImporting(true)}><Upload size={18}/>{t("Import","استيراد")}</button>
          <button className="bg-violet-400/15 text-violet-300" onClick={()=>setStats(true)}><ChartColumn size={18}/>{t("Statistics","الإحصائيات")}</button>
          <button className="bg-rose-400/15 text-rose-200" onClick={()=>run(async()=>setUsage(await db.usage()))}><HardDrive size={18}/>{t("Storage","التخزين")}</button>
        </div>
    </StudyHome> : <>
    <header className="flex flex-wrap items-center gap-2">
      <button className="bg-surface-elevated text-sm" onClick={leave}>{ar?"→ رجوع":"← Back"}</button>
      <h1 className="flex items-center gap-2 text-lg font-bold"><Layers3 className="text-amber-300" size={21}/>{t("Flashcards","البطاقات التعليمية")}</h1>
    </header>
    {editor ? <Editor ar={ar} existing={editor==="new"?undefined:editor} busy={busy} cancel={leave}
      save={(draft,files)=>run(async()=>{
        await db.save(draft,files,editor==="new"?undefined:editor.note);
        if(editor==="new")filter(blank);
        setEditor(undefined);refresh(v=>v+1);
      })}/> : usage ? <div className="space-y-4 rounded-xl bg-surface p-5">
      <p>{t("For backups and recovery, open Account settings → Backup & Restore.","للنسخ الاحتياطي والرجوع لنسخة سابقة، افتح إعدادات الحساب ← النسخ الاحتياطي والاستعادة.")} <Help term="backup" ar={ar}/></p>
      <Reminders db={db} ar={ar} settings/>
      <h2>{t("Local payload sizes","حجم البيانات المحلية")}</h2>
      {Object.entries(usage).map(([key,size],i)=><p key={key} className="flex justify-between">
        {ar?["المحتوى","الوسائط","التقدم","ذاكرة مؤقتة","نسخ سابقة ومؤقتة"][i]:key==="inactive"?"Previous and staged copies":key}<bdi>{size.toLocaleString()} B</bdi></p>)}
      <p>{t("Other temporary files and database overhead are unknown.","حجم الملفات المؤقتة الأخرى وتفاصيل قاعدة البيانات غير معروف.")}</p>
      {!!usage.cache && <button onClick={()=>run(async()=>{await db.clearCache();setUsage(await db.usage());})}>{t("Clear rebuildable cache","مسح الذاكرة المؤقتة القابلة للتجديد")}</button>}
    </div> : position!==undefined && page?.total ?
      <Preview db={db} query={query} ar={ar} total={page.total} position={Math.min(position,page.total-1)}
        move={move} close={leave} edit={edit} shuffle={shuffle} setShuffle={setShuffle}/> : <>

      <div className="flex items-center">
        <h2 className="font-bold">{t("Library","المكتبة")} · {page?.total ?? "…"}</h2><Help ar={ar} term="card"/>
      </div>
      <input type="search" aria-label={t("Search","بحث")} placeholder={t("Question, answer or tag:Biology","سؤال، إجابة أو tag:أحياء")}
        value={query.text} onChange={e=>filter({text:e.target.value})}/>
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label={t("Pack","المجموعة")} value={query.pack} onChange={e=>filter({pack:e.target.value})}>
          <option value="">{t("All packs","كل المجموعات")}</option>{page?.packs.map(p=><option key={p}>{p}</option>)}</select>
        <select value={query.filter} aria-label={t("Filter","تصفية")} onChange={e=>filter({filter:e.target.value as Query["filter"]})}>
          {filters.map((f,i)=><option value={f} key={f}>{ar?filterNames[i]:f}</option>)}</select>
        {query.filter==="difficult" && <Help term="difficult" ar={ar}/>}
        {query.filter==="due" && <Help term="due" ar={ar}/>}
        {(query.filter==="learning"||query.filter==="relearning") && <Help term="learning" ar={ar}/>}
        {!!page?.total && !trash && <><button className="inline-flex items-center gap-2 bg-cyan-400/10 text-cyan-200" onClick={()=>move(0)}><Eye size={17}/>{t("Quick Preview","معاينة سريعة")}</button><Help term="preview" ar={ar}/></>}
      </div>
      {trash && <p>{t("Recover deleted items for at least 30 days.","استرجع المحذوفات لمدة ٣٠ يوم على الأقل.")}</p>}
      {!!selection.length && <div className="flex flex-wrap items-center gap-1 rounded-xl bg-surface p-2 text-sm">
        <button onClick={()=>select([])}>× {selection.length}</button>
        {(Object.keys(actions) as Action[]).filter(a=>a.startsWith("restore")===trash).map(a=>
          <span key={a}><button disabled={busy} onClick={()=>apply(a)}>{actions[a][ar?1:0]}</button>
          {terms[a] && <Help term={terms[a]} ar={ar}/>}</span>)}</div>}
      {page && !page.total && <div className="rounded-2xl border border-border-subtle bg-surface p-8 text-center">
        {query.text||query.pack||query.filter!=="all"?<button onClick={()=>filter(blank)}>{t("No matches · Clear filters","مفيش نتائج · امسح الفلاتر")}</button>:
        <p className="text-sm text-text-secondary">{t("No cards","لا توجد بطاقات")}</p>}</div>}
      {!!page?.total && <div ref={list} className="max-h-[min(50vh,880px)] overflow-auto" onScroll={e=>{
        scroll.current=e.currentTarget.scrollTop;setStart(Math.max(0,Math.floor(scroll.current/height)-2));
      }}>
        <div className="relative" style={{height:page.total*height}}>
          {page.rows.map(({card},i)=><div key={card.id} style={{top:(page.offset+i)*height,height}}
            className="absolute flex w-full items-center gap-2 border-b border-border-subtle">
            <input type="checkbox" className="size-5 shrink-0 accent-accent-primary" aria-label={t("Select ","تحديد ")+card.question}
              checked={selection.includes(card.id)} onChange={e=>select(e.target.checked?[...selection,card.id]:selection.filter(id=>id!==card.id))}/>
            <button className="min-w-0 flex-1 text-start" onClick={()=>trash?select([card.id]):move(page.offset+i)}>
              <span dir="auto" className="block truncate">{card.favorite?"★ ":""}{card.flagged?"⚑ ":""}{card.question}</span>
              <span dir="auto" className="block truncate text-sm text-text-secondary">{card.pack} · {card.answer}</span></button>
            {!trash && <button className="text-sky-300" onClick={()=>edit(card.note)}>{t("Edit","تعديل")}</button>}
          </div>)}
        </div>
      </div>}
    </>}
    </>}
  </section>;
}
