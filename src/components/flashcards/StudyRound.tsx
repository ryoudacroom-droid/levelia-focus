import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { transition, State, Rating, type Grade } from "../../lib/flashcards/engine";
import { category, checkpoint, commitStudy, savePrompt, study, type StudyView } from "../../lib/flashcards/study";
import { Presentation, shortcut } from "../../lib/flashcards/presentation";
import type { Library } from "../../lib/flashcards/library";
import { Help, HelpPause } from "./Help";
import { Editor, Media, Rich, type Detail } from "./Editor";

type Props={db:Library; ar:boolean; initial:StudyView; effort?(hashes:string[]):void; exit():void};
export function StudyRound(props:Props){
  const [view,set]=useState(props.initial);
  return createPortal(<Prompt key={view.session.token+":"+view.card?.id} {...props} view={view} update={set}/>,document.body);
}

function Prompt({db,ar,effort,exit,view:v,update}:Props & {view:StudyView;update(v:StudyView):void}){
  const t=(en:string,arabic:string)=>ar?arabic:en;
  const {card,session,options,pack,schedule}=v;
  const answerArea=useRef<HTMLDivElement>(null);
  const [previewAt,setPreviewAt]=useState(()=>Date.now());
  function interval(rating:Grade){
    if(!schedule)return "";
    const next=transition(schedule,previewAt,rating,options.preset).after.memory;
    const minutes=Math.max(1,Math.round((next.dueAt-previewAt)/60000));
    return next.scheduledDays>0?next.scheduledDays+t(" d"," يوم"):minutes+t(" min"," د");
  }
  const pending=!!session.pending;
  const saved=session.pausedPrompt?.cardId===card?.id?session.pausedPrompt:undefined;
  const [clock]=useState(()=>new Presentation(undefined,saved));
  const [shown,reveal]=useState(pending||!!saved?.revealed);
  useLayoutEffect(()=>{if(shown)answerArea.current?.scrollIntoView({block:"start"});},[shown]);
  const [seconds,tick]=useState(Math.max(0,60-Math.floor((saved?.recall??0)/1000)));
  const [paused,pause]=useState(false);
  const [menu,more]=useState(false);
  const [help,showHelp]=useState(false);
  const [editor,edit]=useState<Detail>();
  const [tour,guide]=useState(v.walkthrough && !!card && !pending ? 1 : 0);
  const [zoom,scale]=useState(1);
  const [ready,loaded]=useState<Set<number>>(()=>new Set());
  const [broken,brokenMedia]=useState(false);
  const [busy,working]=useState(false);
  const [error,fail]=useState(false);
  const lock=useRef(false);
  const hidden=useRef(false);
  const inactive=useRef(new Set<string>());
  const main=useRef<HTMLDivElement>(null);
  const blocked=busy||error||paused||menu||help||!!editor||!!tour||!card||ready.size<v.files.length;
  const reading=()=>v.reading+clock.times.total;
  const refresh=async()=>update(await study(db,pack));
  const flush=async()=>{if(effort)await checkpoint(db,pack,effort);};
  async function run(fn:()=>Promise<void>){
    if(lock.current)return;
    lock.current=true;
    clock.pause();
    working(true);
    try {await fn();fail(false);} catch {fail(true);}
    finally {working(false);lock.current=false;}
  }
  function submit(rating:Grade,automatic=false){
    if(blocked||pending||lock.current||(!automatic && !clock.submit()))return;
    void run(async()=>{
      await commitStudy(db,v,{kind:"grade",rating,times:clock.times,automatic});
      await refresh();
    });
  }
  function timeout(){
    if(!options.timer||broken||pending||shown||blocked||document.hidden||hidden.current)return false;
    const expired=clock.expire(options.auto);
    tick(Math.max(0,Math.ceil((60000-clock.times.recall)/1000)));
    if(expired)submit(Rating.Again,true);
    return expired;
  }
  function answer(){
    if(blocked||pending||timeout())return;
    if(clock.reveal()){setPreviewAt(Date.now());reveal(true);}
  }
  function action(kind:"next"|"undo"){
    if(kind==="undo"&&!session.last)return;
    void run(async()=>{
      await commitStudy(db,v,{kind,reading:reading()});
      await refresh();
    });
  }
  function beginEdit(){
    if(!card||pending)return;
    void run(async()=>{edit(await db.detail(card.note));more(false);});
  }
  function leave(){
    if(help)return;
    if(editor){if(confirm(t("Discard changes?","تجاهل التعديلات؟")))edit(undefined);return;}
    if(menu){more(false);return;}
    if(tour){finishTour();return;}
    void run(async()=>{
      if(card)await savePrompt(db,v,clock.times,shown);
      await flush();exit();
    });
  }
  function finishTour(){
    void run(async()=>{
      await db.run(true,async r=>{await r.put("preferences","walkthrough","seen");});
      guide(0);
    });
  }

  useLayoutEffect(()=>{
    if(!blocked && !hidden.current && !document.hidden)clock.resume();
    else clock.pause();
    return ()=>clock.pause();
  },[blocked,clock]);
  useEffect(()=>{
    const el=main.current;
    el?.focus();
    const overflow=document.body.style.overflow;
    document.body.style.overflow="hidden";
    return ()=>{document.body.style.overflow=overflow;};
  },[]);
  useEffect(()=>{
    let active=true;
    const background=(reason:string,away:boolean)=>{
      if(!active)return;
      if(away)inactive.current.add(reason);else inactive.current.delete(reason);
      hidden.current=inactive.current.size>0;
      if(hidden.current){
        clock.pause();
        if(v.card && !lock.current)void savePrompt(db,v,clock.times,shown).catch(()=>fail(true));
      }else if(!blocked && !document.hidden)clock.resume();
    };
    const hide=()=>background("page",true), resume=()=>background("page",false), visibility=()=>background("tab",document.hidden);
    document.addEventListener("visibilitychange",visibility);
    window.addEventListener("pagehide",hide);
    window.addEventListener("pageshow",resume);
    const handle=Capacitor.isNativePlatform()?App.addListener("appStateChange",s=>background("app",!s.isActive)):undefined;
    return ()=>{
      active=false;document.removeEventListener("visibilitychange",visibility);
      window.removeEventListener("pagehide",hide);window.removeEventListener("pageshow",resume);
      void handle?.then(h=>h.remove());
    };
  },[blocked,clock,db,shown,v]);
  useEffect(()=>{
    const interval=setInterval(()=>{
      if(!card && !busy && !error && !document.hidden)void refresh().catch(()=>fail(true));
      else if(!broken)timeout();
    },card?200:5000);
    function key(e:KeyboardEvent){
      if(document.querySelector("dialog[open]")||busy||help)return;
      if(e.key==="Escape"&&!e.repeat){leave();return;}
      if(blocked)return;
      const choice=shortcut(e,shown);
      if(!choice)return;
      e.preventDefault();
      if(choice==="undo")action("undo");
      else if(choice==="edit")beginEdit();
      else if(choice==="reveal")answer();
      else submit(choice as Grade);
    }
    function android(e:Event){e.preventDefault();leave();}
    window.addEventListener("tour-back",android);
    window.addEventListener("keydown",key);
    return ()=>{clearInterval(interval);window.removeEventListener("keydown",key);window.removeEventListener("tour-back",android);};
  });
  const date=(ms:number)=>new Date(ms).toLocaleString(ar?"ar-EG":"en");
  const counter=category(schedule?.memory.state??-1);
  const tours=ar?["اقرأ السؤال وفكّر في الإجابة. العدادات بتوضح المتاح دلوقتي.","اكشف الإجابة، وبعدها اختار تقييمك بصراحة. مسافة للكشف وضغطة تانية لجيد.","تقدر تتراجع عن آخر تقييم أو تفتح المزيد للتعديل والشرح."]:
    ["Read the question and recall the answer. The counters show available cards.","Reveal, then rate your recall. Space reveals and a second press chooses Good.","Undo the last rating or open More to edit and replay this guide."];
  return <HelpPause.Provider value={open=>{if(open)clock.pause();showHelp(open);}}>
    <div ref={main} tabIndex={-1} dir={ar?"rtl":"ltr"} className="fixed inset-0 z-[150] flex h-dvh flex-col overflow-hidden bg-background text-foreground outline-none
      [&_button]:min-h-11 [&_button]:rounded-xl [&_button]:px-2 [&_button]:font-semibold [&_button:disabled]:opacity-50
      [&_button:hover]:brightness-110 [&_button:focus-visible]:outline-accent-primary [&_.primary]:bg-accent-primary [&_.primary]:text-background"
      style={{paddingTop:"env(safe-area-inset-top)",paddingBottom:"max(.75rem,env(safe-area-inset-bottom))"}}>
      <header className="mx-auto flex w-full max-w-3xl items-center gap-1 px-2 text-sm" data-tutorial-id="fc-tools"
        style={tour===3?{outline:"2px solid var(--accent-primary)"}:undefined}>
        <button onClick={leave} disabled={busy}>{t("Back","رجوع")}</button>
        <bdi className="min-w-0 flex-1 truncate font-bold">{pack}</bdi>
        <button disabled={!session.last||busy||!!editor||!!tour||error} onClick={()=>action("undo")}>{t("Undo","تراجع")}</button>
        <button disabled={busy||!!editor||!!tour} aria-expanded={menu} onClick={()=>more(!menu)}>{t("More","المزيد")}</button>
      </header>
      {error ? <div role="alert" className="m-auto p-6">
        <p>{t("Could not confirm the save. Reload the local session before continuing.","تعذر تأكيد الحفظ. افتح الجلسة المحلية تاني قبل ما تكمّل.")}</p>
        <button onClick={()=>run(async()=>{await refresh();if(clock.revealed)reveal(true);clock.retry();})}>{t("Reload","إعادة فتح")}</button>
        <button onClick={exit}>{t("Leave","خروج")}</button></div>
      : editor ? <div className="mx-auto w-full max-w-xl overflow-auto p-4 [&_input]:w-full [&_textarea]:w-full [&_input]:bg-surface [&_textarea]:bg-surface [&_select]:bg-surface">
        <Editor ar={ar} existing={editor} busy={busy} cancel={leave} save={(draft,files)=>run(async()=>{
          await db.save(draft,files,editor.note);loaded(new Set());edit(undefined);await refresh();
        })}/></div>
      : menu ? <div className="mx-auto grid w-full max-w-xl gap-2 overflow-auto p-4">
        <p>{t("Saved on device","محفوظ على الجهاز")}</p>
        {schedule && <p>{t("Due","مستحق")} · {schedule.memory.state===State.New?t("New","جديد"):
          schedule.memory.state===State.Review?schedule.dueDay:date(schedule.memory.dueAt)}<Help ar={ar} term="due"/></p>}
        {card && !pending && <>
          <button onClick={beginEdit}>{t("Edit note","تعديل الملاحظة")}</button>
          {(["bury","suspended"] as const).map(a=><div key={a}>
            <button onClick={()=>run(async()=>{await db.act([card.id],a);more(false);await refresh();})}>
              {a==="bury"?t("Bury","تأجيل الكارت"):t("Suspend","إيقاف")}</button>
            <Help ar={ar} term={a==="bury"?"bury":"suspend"}/></div>)}
        </>}
        <button onClick={()=>{more(false);guide(1);}}>{t("Replay guide","إعادة الشرح")}</button>
        <button onClick={()=>{pause(true);more(false);}}>{t("Pause","إيقاف مؤقت")}</button>
        <button onClick={()=>scale(zoom===1?1.35:zoom<1.5?1.7:1)}>{t("Text size","حجم الخط")} · {Math.round(zoom*100)}%</button>
        <button onClick={()=>more(false)}>{t("Close","إغلاق")}</button>
      </div> : paused ? <button className="primary m-auto" onClick={()=>pause(false)}>{t("Resume","كمّل")}</button> : <>
      <div className="flex flex-wrap items-center justify-center gap-2 text-sm">
        {v.counts.map((n,i)=><span className={i===counter?"font-bold text-accent-primary":"text-text-secondary"} key={i}>
          {(ar?["جديد","تعلّم","مراجعة"]:["New","Learning","Review"])[i]} {n}</span>)}
        <Help term="learning" ar={ar}/>
      </div>
      {!!v.waiting && <p className="text-center text-sm">{t("Waiting","في الانتظار")} · {v.waiting} · {v.nextAt && date(v.nextAt)}</p>}
      {tour>0 && <aside className="coach" style={{visibility:"visible",position:"relative",margin:"0 auto"}} role="status">
        {tours[tour-1]} <button onClick={()=>tour<3?guide(tour+1):finishTour()}>{tour<3?t("Next","التالي"):t("Start","ابدأ")}</button>
        {tour<3 && <button className="tour-close" onClick={finishTour}>{t("Skip","تخطّي")}</button>}
      </aside>}
      <div className="mx-auto flex w-full max-w-3xl min-h-0 flex-1 flex-col overflow-auto px-3 py-3">
        {v.hint && <p>{t("Repeated lapses · Try a clearer question","تكرار النسيان · جرّب سؤال أوضح")}<Help term="difficult" ar={ar}/></p>}
        {card ? <article className="my-auto space-y-5 rounded-3xl bg-surface p-5 text-center" data-tutorial-id="fc-prompt"
          style={{fontSize:zoom*1.35+"rem",outline:tour===1?"2px solid var(--accent-primary)":undefined}}>
          {options.timer&&!pending&&!broken && <p className={seconds?"text-sm":"text-base text-accent-primary"} role="timer">
            {seconds?seconds:t("Time is up · Keep going","الوقت خلص · كمّل براحتك")}</p>}
          <Rich text={card.question}/>
          {v.files.map((file,i)=><Media key={i} file={file} ar={ar}
            failed={()=>{brokenMedia(true);loaded(prev=>new Set(prev).add(i));}}
            ready={()=>loaded(prev=>new Set(prev).add(i))}/>)}
          {broken && <p className="text-sm">{t("Media unavailable · Timer off","المرفق مش متاح · المؤقت متوقف")}</p>}
          {shown && <div ref={answerArea} className="border-t border-border-subtle pt-5 text-accent-primary" aria-live="polite">
            <Rich text={card.answer}/>
            {v.explanation && <div className="mt-4 text-base text-text-secondary"><Rich text={v.explanation}/></div>}
          </div>}
        </article> : <div className="m-auto space-y-3 text-center">
          <h2 className="text-xl font-bold">{v.status==="nothing-now"?t("Nothing else available right now","خلصت المتاح دلوقتي"):
            v.status==="batch-finished"?t("Batch finished","خلصت الدفعة"):t("Today complete","خلصت النهارده")}</h2>
          {v.nextAt && <p>{t("Next return","موعد الرجوع")} · {date(v.nextAt)}</p>}
          {v.canAdd && <><button className="primary" disabled={busy} onClick={()=>run(async()=>{
            const next=await study(db,pack,"more");await flush();update(next);
          })}>{t("New batch","دفعة جديدة")}</button><Help term="batch" ar={ar}/></>}
          {effort && session.last && <><p className="text-sm text-text-secondary">
            {t("Finish to count the last answer toward study effort. Leave to keep Undo available.",
              "أنهِ الجلسة عشان آخر إجابة تتحسب ضمن مجهودك. لو خرجت بس هتقدر تتراجع عنها.")}
          </p><button disabled={busy} onClick={()=>run(async()=>{
            await checkpoint(db,pack,effort,session.token);exit();
          })}>{t("Finish session","إنهاء الجلسة")}</button></>}
          <button onClick={leave}>{t("Leave","خروج")}</button>
        </div>}
      </div>
      {card && <footer data-tutorial-id="fc-rating" className="mx-auto w-full max-w-2xl px-2 text-center"
        style={tour===2?{outline:"2px solid var(--accent-primary)"}:undefined}>
        <p className="text-xs text-text-secondary">{t("Saved on device","محفوظ على الجهاز")}</p>
        {pending?<><p role="status">{t("Time ran out · Again recorded","الوقت خلص · سجّلنا نسيت")}</p>
          <button className="primary w-full" disabled={busy} onClick={()=>action("next")}>{t("Next","التالي")}</button></>:
          shown?<><span>{t("Next review if rated now","المراجعة الجاية حسب تقييمك")}</span><Help ar={ar} term="ratings"/>
            <div className="grid grid-cols-4 gap-1 text-sm">
              {(ar?["نسيت","بصعوبة","جيد","سهل"]:["Again","Hard","Good","Easy"]).map((label,i)=>
                <button disabled={blocked} key={i} className={i===2?"primary":"bg-surface-elevated"}
                  onClick={()=>submit((i+1) as Grade)}>{label}<bdi className="block text-xs font-medium">{interval((i+1) as Grade)}</bdi></button>)}
            </div></>:<button data-reveal className="primary w-full" disabled={blocked} onClick={answer}>{t("Reveal answer","كشف الإجابة")}</button>}
      </footer>}
      </>}
    </div>
  </HelpPause.Provider>;
}
