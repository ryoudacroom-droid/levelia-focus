import { useEffect,useState } from "react";
import { State,studyDay } from "../../lib/flashcards/engine";
import { calendar,details,shift } from "../../lib/flashcards/statistics";
import type { Library } from "../../lib/flashcards/library";
import { Help } from "./Help";

export function Statistics({db,ar,close}:{db:Library;ar:boolean;close():void}){
  const t=(en:string,arabic:string)=>ar?arabic:en;
  const locale=ar?"ar-EG":"en";
  const [pack,filter]=useState("");
  const [range,change]=useState(1);
  const [today,tick]=useState(()=>studyDay(Date.now()));
  useEffect(()=>{
    const refresh=()=>tick(studyDay(Date.now()));
    const timer=setInterval(refresh,30000);
    window.addEventListener("focus",refresh);
    return ()=>{clearInterval(timer);window.removeEventListener("focus",refresh);};
  },[]);
  const [day,pick]=useState(today);
  const [overview,set]=useState<Awaited<ReturnType<typeof calendar>>>();
  const [detail,show]=useState<Awaited<ReturnType<typeof details>>>();
  const [error,fail]=useState(false);
  useEffect(()=>{
    let live=true;
    calendar(db,pack,today).then(v=>{if(live)set(v);}).catch(()=>{if(live)fail(true);});
    return ()=>{live=false;};
  },[db,pack,today]);
  useEffect(()=>{
    let live=true;
    details(db,day,pack).then(v=>{if(live)show(v);}).catch(()=>{if(live)fail(true);});
    return ()=>{live=false;};
  },[db,day,pack]);
  const date=new Date(today+"T12:00:00");
  const start=range===2?shift(today,-364):range===1?today.slice(0,8)+"01":shift(today,-date.getDay());
  const n=range===2?365:range===1?new Date(date.getFullYear(),date.getMonth()+1,0).getDate():7;
  const colors=["bg-surface-elevated","bg-accent-primary/30","bg-accent-primary/60","bg-accent-primary"];
  const grades=ar?["نسيت","بصعوبة","جيد","سهل"]:["Again","Hard","Good","Easy"];
  const states=ar?["جديد","تعلّم","مراجعة","إعادة تعلّم"]:["Introduced","Learning","Review","Relearning"];
  const seconds=(ms:number)=>(ms/1000).toFixed(1)+t(" s"," ث");
  const time=(at:number)=>new Date(at).toLocaleString(locale);
  return <div className="space-y-4">
    <header className="flex flex-wrap items-center gap-2">
      <button onClick={close}>{t("Library","المكتبة")}</button>
      <h2 className="font-bold">{t("Statistics","الإحصائيات")}</h2><Help ar={ar} term="statistics"/>
      <select aria-label={t("Pack","المجموعة")} value={pack} onChange={e=>{filter(e.target.value);set(undefined);show(undefined);}}>
        <option value="">{t("Entire library","كل المكتبة")}</option>
        {(overview?.packs??(pack?[pack]:[])).map(p=><option key={p}>{p}</option>)}
      </select>
    </header>
    {error && <p role="alert">{t("Could not load activity","تعذر عرض النشاط")}</p>}
    {overview && <>
      <p>{t("Current streak","أيام متتالية حاليًا")} {overview.current} · {t("Longest","أطول سلسلة")} {overview.longest}</p>
      <div>{(ar?["الأسبوع","الشهر","آخر ٣٦٥ يوم"]:["Week","Month","Last 365 days"]).map((s,i)=>
        <button key={s} aria-pressed={range===i} onClick={()=>{change(i);if(day!==today)show(undefined);pick(today);}}>{s}</button>)}</div>
      <p className="text-sm text-text-secondary" dir="ltr">{start} – {shift(start,n-1)}</p>
      <div className="overflow-x-auto" key={range} ref={el=>{
        if(el && range===2 && day===today)el.scrollLeft=ar?-el.scrollWidth:el.scrollWidth;
      }}>
        <div className={range===2?"grid grid-flow-col grid-rows-7 gap-1 w-max":"grid grid-cols-7 gap-1"}>
          {Array.from({length:n},(_,i)=>{
            const key=shift(start,i),count=overview.counts.get(key)??0,future=key>today;
            const label=key+" · "+(future?t("Future","لسه مجاش"):count+" "+t("grades","تقييم"));
            return <button key={key} aria-label={label} title={label} disabled={future} aria-pressed={day===key}
              style={{gridColumn:!i&&range===1?String(new Date(start+"T12:00:00").getDay()+1):undefined}}
              className={["!p-0 !rounded-md text-xs",range===2?"w-8 !min-h-8":"",
                future?"border border-dashed border-border-subtle":colors[count>=20?3:count>=5?2:count?1:0],
                day===key?"ring-inset ring-2 ring-foreground":"",count>=5?"!text-background":"!text-foreground"].join(" ")}
              onClick={()=>{if(key!==day){show(undefined);pick(key);}}}>{range===2?"":Number(key.slice(-2))}</button>;
          })}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3 text-sm">{["0","1–4","5–19","20+"].map((s,i)=>
        <span key={s}><i className={"inline-block size-3 rounded-sm "+colors[i]}/> <bdi>{s}</bdi></span>)}
        <span>┄ {t("Future","أيام جاية")}</span></div>
      <details><summary>{t("Estimated reviews · today includes overdue","المراجعات المتوقعة · النهارده شامل المتأخر")}</summary>
        {overview.upcoming.map(b=><p key={b.day}>{b.day} · {b.count}</p>)}</details>
    </>}
    {detail && <section className="rounded-xl bg-surface p-4 space-y-3">
      <h3 className="font-bold text-accent-primary">{day}</h3>
      <p>{detail.cards.size} {t("unique cards","كروت مختلفة")} · {detail.count} {t("graded attempts","محاولات متقيّمة")}</p>
      <div className="grid grid-cols-2 gap-2">{[...states,...grades].map((s,i)=>
        <span key={s}>{s} · {[...detail.states,...detail.ratings][i]}</span>)}</div>
      <p>{t("Automatic Again","نسيت تلقائي")} · {detail.automatic}</p>
      <p>{t("Active time","وقت نشط")} · {seconds(detail.active)} · {t("Average recall","متوسط التفكير")} · {detail.count?seconds(detail.average):"—"}</p>
      <p>{t("First scheduled review recall","تذكّر أول مراجعة مستحقة")} <Help ar={ar} term="measured"/> {detail.sample<5?t("Insufficient data","بيانات مش كفاية"):Math.round(detail.passed*100/detail.sample)+"%"} · {detail.passed}/{detail.sample}</p>
      {[...detail.cards].map(([id,list])=><details key={id} className="break-words">
        <summary dir="auto">{detail.names.get(id)??id} · {list.length}</summary>
        {list.map(e=><p key={e.eventId} className="border-t border-border-subtle py-2">
          {time(e.at)} · {states[e.before.memory.state]} · {grades[e.rating-1]} {e.attempt?.automatic?t("(auto)","(تلقائي)"):""} · {t("Recall","تفكير")} {seconds(e.attempt!.recall)} · {t("Active","نشط")} {seconds(e.attempt!.total)}
          {" · "}{t("Next due","الموعد التالي")} {e.after.memory.state===State.Review?e.after.dueDay:time(e.after.memory.dueAt)}
        </p>)}
      </details>)}
    </section>}
  </div>;
}
