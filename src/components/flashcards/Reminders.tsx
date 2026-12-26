import {useEffect,useState} from "react";
import type {Library} from "../../lib/flashcards/library";
import {backupStatus,day,reason,type Reminder} from "../../lib/flashcards/reminders";

export function Reminders({db,ar,settings=false,revision}:{db:Library;ar:boolean;settings?:boolean;revision?:number}){
  const t=(en:string,arabic:string)=>ar?arabic:en;
  const key="levelia:backup-reminders:"+db.owner;
  const [prefs,set]=useState<Reminder>(()=>{try{return JSON.parse(localStorage.getItem(key)||"{}")||{};}catch{return {};}});
  const [now]=useState(()=>Date.now());
  const [data,show]=useState<Awaited<ReturnType<typeof backupStatus>>>();
  const [error,fail]=useState(false);
  useEffect(()=>{
    let live=true;
    backupStatus(db).then(s=>{if(live)show(s);}).catch(()=>{if(live)fail(true);});
    return ()=>{live=false;};
  },[db,revision]);
  function save(change:Reminder){
    const value={...prefs,...change};
    try{localStorage.setItem(key,JSON.stringify(value));set(value);}catch{fail(true);}
  }
  if(error)return <p role="alert">{t("Reminder unavailable","التذكير مش متاح")}</p>;
  if(!data)return null;
  const {cards,reviews,total,full,pressure,at}=data;
  const why=reason(cards,reviews,total,full?now-full:Infinity,pressure,prefs.days);
  const fingerprint=JSON.stringify([why,full,Math.floor(cards/10),Math.floor(reviews/50)]);
  if(!settings && (!why||prefs.disabled||(prefs.until??0)>now||prefs.dismissed===fingerprint))return null;
  return <aside className="min-w-0 space-y-2 rounded-xl border border-border-subtle bg-surface p-3 text-sm">
    {settings?<><p>{t("Last full backup including media","آخر نسخة كاملة بالوسائط")} · {full?new Date(full).toLocaleString(ar?"ar-EG":"en"):"—"}</p>
      <label>{t("Backup reminders","تذكير بالنسخ الاحتياطي")} <select className="min-h-11 max-w-full bg-surface" value={prefs.disabled?0:prefs.days??14}
        onChange={e=>save({days:Number(e.target.value)||14,disabled:e.target.value==="0",until:0,dismissed:""})}>
        <option value={0}>{t("Off","إيقاف")}</option>
        {[7,14,30].map(n=><option key={n} value={n}>{n} {t("days","يوم")}</option>)}
      </select></label>
      {!prefs.disabled&&<p>{t("Also after major changes or when space is low. Counts track activity from this update onward.","كمان بعد تغييرات كبيرة أو لو المساحة قلّت. العدّادات بتتابع النشاط من التحديث ده.")}</p>}</>:<p className="font-bold text-accent-primary">{pressure?t("Storage almost full","المساحة قربت تخلص"):t("Protect your cards","احفظ نسخة من كروتك")}</p>}
    <p>{full?t("New or changed cards since full backup","كروت جديدة أو اتعدّلت من آخر نسخة كاملة"):t("Cards without a recorded full backup","كروت من غير نسخة كاملة مسجّلة")} · {cards}</p>
    <p>{t("Tracked reviews since export","مراجعات متسجّلة من آخر تصدير")} · {reviews} {!at&&t("(on this installation)","(على النسخة دي)")}</p>
    {!settings&&<><p>{t("Only on this device. Open Account settings → Backup & Restore.","على الجهاز ده بس. افتح إعدادات الحساب ← النسخ الاحتياطي والاستعادة.")}</p>
      <button onClick={()=>save({until:Date.now()+3*day})}>{t("In 3 days","بعد ٣ أيام")}</button>
      <button onClick={()=>save({dismissed:fingerprint})}>{t("Dismiss","إخفاء")}</button></>}
  </aside>;
}
