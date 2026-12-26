"use client";

import { useEffect,useRef,useState } from "react";
import { Library } from "../../lib/flashcards/library";
import { inspect,metadata,saveBackup,type Snapshot } from "../../lib/flashcards/backup";
import { prepareRestore,rollback } from "../../lib/flashcards/recover";
import { androidDocuments,LocalFileBackup,nativeAndroid } from "../../lib/flashcards/local-file";
import { Reminders } from "./Reminders";
import { Help } from "./Help";

type Restore=Awaited<ReturnType<typeof prepareRestore>>;
type Download={file:Blob;name:string;last:boolean;clicked?:boolean;complete():void;cancel():void};

export default function BackupPanel({owner,ar}:{owner:string;ar:boolean}){
  const t=(en:string,arabic:string)=>ar?arabic:en;
  const [store,connect]=useState<Library>();
  const [meta,set]=useState<Awaited<ReturnType<typeof metadata>>>();
  const [snapshot,preview]=useState<Snapshot>();
  const [plan,review]=useState<Restore>();
  const [part,offer]=useState<Download>();
  const [message,status]=useState("");
  const [busy,wait]=useState(false);
  const stop=useRef<AbortController|null>(null);
  const staged=useRef<Restore|null>(null);
  useEffect(()=>{
    const db=new Library(owner);
    let live=true;
    metadata(db).then(m=>{if(live){connect(db);set(m);}}).catch(()=>status("IndexedDB"));
    return ()=>{
      live=false;stop.current?.abort();
      const pending=staged.current;
      if(pending)void pending.cancel().catch(()=>{}).finally(()=>db.close());
      else db.close();
    };
  },[owner]);
  if(!store||!meta)return <p role="status">{message||"…"}</p>;
  const db=store;
  const date=(at:number)=>new Date(at).toLocaleString(ar?"ar-EG":"en");
  async function run(task:(signal:AbortSignal)=>Promise<void>){
    if(busy)return;
    const ctrl=new AbortController();stop.current=ctrl;
    wait(true);status(t("Checking local files…","بنفحص الملفات المحلية…"));
    try{
      await task(ctrl.signal);
      set(await metadata(db));
    }catch(e){
      const reason=e instanceof Error?e.message:"";
      status(ctrl.signal.aborted || reason==="cancelled" || (e instanceof Error && e.name==="AbortError")
        ?t("Cancelled","اتلغت العملية"):t("Could not finish. Check space, account, all parts and file access.","تعذّر الإكمال. راجع المساحة والحساب وكل الأجزاء وصلاحية الملف.")+" "+reason);
    }finally{wait(false);offer(undefined);}
  }
  function read(files?:File[]){
    void run(async signal=>{
      const provider=new LocalFileBackup({files,native:files?undefined:await androidDocuments(),signal});
      const result=await prepareRestore(db,provider);
      staged.current=result;review(result);status("");
    });
  }
  const header=plan?.header??snapshot?.header;
  return <section style={{minWidth:0,gridTemplateColumns:"minmax(0,1fr)",overflowWrap:"anywhere"}} className="space-y-3 break-words rounded-xl bg-surface-elevated p-3 text-sm" dir={ar?"rtl":"ltr"}>
    <h3 className="font-bold">{t("Flashcards · Backup & Restore","البطاقات · النسخ الاحتياطي والاستعادة")} <Help term="backup" ar={ar}/></h3>
    <p>{owner==="guest"?t("Guest","ضيف"):t("Current account","الحساب الحالي")} · {t("Last export","آخر تصدير")} {meta.receipt?date(meta.receipt.at):"—"}</p>
    <Reminders db={db} ar={ar} settings revision={meta.revision}/>
    <p>{t("Device only. Signing in won’t restore decks. Clearing app data can erase them. Exports are unencrypted. Store them privately.","الكروت على الجهاز ده بس. تسجيل الدخول مش هيرجّعها، ومسح بيانات التطبيق ممكن يضيّعها. الملفات مش مشفّرة، احفظها في مكان خاص.")}</p>
    <p>{t("Local revisions since export","تعديلات محلية من آخر تصدير")} · {meta.revision-(meta.receipt?.revision??0)}</p>
    {meta.receipt?.kind==="progress"&&<p>{t("Last export covered progress only. Back up content separately.","آخر تصدير للتقدّم بس. احفظ المحتوى في نسخة كاملة.")}</p>}
    <p>{t("Files contain personal study data. Choose a private location. Cloud delivery is not verified.","الملفات فيها بيانات مذاكرتك الشخصية. اختار مكان خاص. التطبيق مش بيتحقق من الرفع للسحابة.")}</p>
    <p role="status">{message}</p>
    {!busy && !header && <div className="grid grid-cols-1 gap-2">
      {(["full","progress"] as const).map(kind=><button key={kind} onClick={()=>run(async()=>{
        preview(await inspect(db,kind));status("");
      })}>{kind==="full"?t("Full library backup","نسخة المكتبة الكاملة"):t("Progress only","التقدّم بس")}</button>)}
      {nativeAndroid()&&<button onClick={()=>read()}>{t("Restore from document","استعادة من ملف")}</button>}
      <label>{t("Open backup or all numbered parts","افتح النسخة أو كل الأجزاء المرقمة")}
        <input className="w-full" type="file" multiple onChange={e=>{if(e.target.files?.length)read([...e.target.files]);}}/></label>
      {meta.recovery&&<button onClick={()=>{if(confirm(t("Switch to the recovery point? The current copy will remain available.","ترجع لنقطة الاستعادة؟ النسخة الحالية هتفضل متاحة.")))void run(async()=>{
        await rollback(db,meta.revision);status(t("Recovery point opened","تم الرجوع للنسخة السابقة"));
      });}}>{t("Recover previous library","استرجاع المكتبة السابقة")}</button>}
    </div>}
    {header && !busy && <>
      <h4>{header.kind==="full"?t("Full library","المكتبة كاملة"):t("Progress only","التقدّم بس")} · v{header.version} · {date(header.at)}</h4>
      <p>{t("Cards / grade and undo events / media in library","الكروت / التقييمات والتراجعات / وسائط المكتبة")} · {header.cards} / {header.events} / {header.media}</p>
      <p>{t("Change records","سجلات التغيير")} · {header.changes} · {header.engine}</p>
      <details><summary>{t("Source fingerprint","بصمة المصدر")}</summary><code className="break-all">{header.fingerprint}</code></details>
      {header.kind==="progress"?<p>{t("No questions, answers, media or content edits. Use a full backup if the other library differs.","من غير الأسئلة والإجابات والوسائط وتعديلات المحتوى. لو المكتبة التانية مختلفة استخدم نسخة كاملة.")}</p>:
        <p>{t("Includes local cards, trash, schedules, history and referenced attachments. Excludes cache, original import files, external resources and account data.","بتشمل الكروت والسلة والمواعيد والسجل والمرفقات المحلية المرتبطة. مش بتشمل الكاش وملفات الاستيراد الأصلية والموارد الخارجية وبيانات الحساب.")}</p>}
      {snapshot?.header.kind==="progress" && meta.receipt?.fullFingerprint!==header.fingerprint &&
        <p role="alert">{t("Content differs from the last full backup or none is recorded. These changes will be excluded.","المحتوى اتغير من آخر نسخة كاملة أو مفيش نسخة مسجّلة. التغييرات دي مش هتتصدر.")}</p>}
      {snapshot&&<button onClick={()=>run(async signal=>{
        const provider=new LocalFileBackup({native:nativeAndroid()?await androidDocuments():undefined,signal,
          download:(file,name,last)=>new Promise<void>((resolve,reject)=>{
            signal.throwIfAborted();
            signal.addEventListener("abort",()=>reject(Error("cancelled")),{once:true});
            offer({file,name,last,complete:()=>{offer(undefined);resolve();},cancel:()=>stop.current?.abort()});
          })});
        await saveBackup(db,snapshot,provider);preview(undefined);
        status(t("Export completed locally","اكتمل التصدير المحلي"));
      })}>{t("Choose save location or download","اختار مكان الحفظ أو نزّل الملف")}</button>}
      {plan&&<>
        <p>{header.account==="guest"?t("Guest snapshot","نسخة ضيف"):t("Same account","نفس الحساب")} · {t("Checksums verified","تم التحقق من البصمات")}</p>
        <code className="block break-all">{plan.hash}</code>
        <p>{t("Matched / missing locally / ambiguous","متطابق / مش موجود محليًا / ملتبس")} · {plan.matched} / {plan.missing} / {plan.ambiguous}</p>
        <p>{t("Current cards / events / changes","الكروت والأحداث والتغييرات الحالية")} · {plan.current.cards} / {plan.current.events} / {plan.current.changes}</p>
        {plan.conflict?<p role="alert">{t("Incompatible identities or content. Restore stopped.","الهويات أو المحتوى مختلفين. الاستعادة اتوقفت.")}</p>:plan.repeated?<p>{t("Already restored","النسخة دي اتفتحت بالفعل")}</p>:<>
          <p>{t("Replacement can overwrite newer work. Your current library becomes the recovery point. No account merge.","الاستبدال ممكن يغيّر شغل أحدث. المكتبة الحالية هتبقى نقطة الرجوع، من غير دمج حسابات.")}</p>
          <button onClick={()=>{if(confirm(t("Replace this profile’s data with this snapshot?","تستبدل بيانات الملف الحالي بالنسخة دي؟")))void run(async()=>{
            await plan.apply(owner);staged.current=null;review(undefined);status(t("Restored on device","تمت الاستعادة على الجهاز"));
          });}}>{owner==="guest"?t("Restore for guest","استعادة للضيف"):t("Restore to this account","استعادة للحساب الحالي")}</button>
        </>}
      </>}
      <button onClick={()=>run(async()=>{await plan?.cancel();staged.current=null;review(undefined);preview(undefined);status("");})}>{t("Back","رجوع")}</button>
    </>}
    {part&&<>
      <button onClick={()=>{
        const link=document.createElement("a");link.download=part.name;link.href=URL.createObjectURL(part.file);link.click();
        setTimeout(()=>URL.revokeObjectURL(link.href),30000);offer({...part,clicked:true});
      }}>{t("Download","تنزيل")} {part.name}</button>
      {part.clicked&&<button onClick={part.complete}>{part.last?t("I saved every part","حفظت كل الأجزاء"):t("Saved · next part","اتحفظ · الجزء التالي")}</button>}
    </>}
    {busy&&<button onClick={()=>stop.current?.abort()}>{t("Cancel file transfer","إلغاء نقل الملف")}</button>}
  </section>;
}
