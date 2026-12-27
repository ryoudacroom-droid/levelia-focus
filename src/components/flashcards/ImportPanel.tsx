import { UploadCloud } from "lucide-react";
import { useEffect,useRef,useState } from "react";
import type { Report, Request } from "../../lib/flashcards/import.worker";
import { Library } from "../../lib/flashcards/library";
import { androidDocuments,LocalFileBackup,nativeAndroid } from "../../lib/flashcards/local-file";
import { normalize } from "../../lib/flashcards/content";
import { Media,Rich } from "./Editor";
import { importMessage,issueMessage } from "./import-messages";

const phases:Record<string,string[]>={
  analysis:["Reading local file","تحليل الملف"],selection:["Select topics","اختيار الموضوعات"],
  checking:["Checking existing records","فحص السجلات الموجودة"],copying:["Copying existing records","نسخ السجلات الموجودة"],
  extraction:["Checking attachments","فحص المرفقات"],review:["Review before saving","معاينة قبل الحفظ"],
  staging:["Preparing local copy","تجهيز النسخة المحلية"],validation:["Validating","التحقق"],
  saving:["Saving","الحفظ"],done:["Import complete","تم الاستيراد"],download:["Portable pack","حزمة محمولة"],
  mapping:["Match columns","تحديد الأعمدة"],error:["Could not import","تعذّر الاستيراد"],export:["Preparing part","تجهيز الجزء"],
  exported:["Portable pack saved","تم حفظ الحزمة المحمولة"],
};
const size=(bytes:number)=>bytes<1024?bytes+" B":bytes<1048576?Math.ceil(bytes/1024)+" KiB":(bytes/1048576).toFixed(1)+" MiB";

export function ImportPanel({owner,ar,close}:{owner:string;ar:boolean;close():void}){
  const t=(en:string,arabic:string)=>ar?arabic:en;
  const worker=useRef<Worker|null>(null);
  const writing=useRef<AbortController|null>(null);
  const [downloadFailed,failDownload]=useState(false);
  const [job]=useState(()=>crypto.randomUUID());
  const [files,setFiles]=useState<File[]>([]);
  const [report,set]=useState<Report>({phase:""});
  const [groups,list]=useState<[string,number][]>([]);
  const [limit,show]=useState(300);
  const [keys,select]=useState<string[]>([]);
  const [search,filter]=useState("");
  const [quality,pick]=useState<Request["quality"]>("balanced");
  const [waiting,wait]=useState(false);
  const [id,setId]=useState(-1);
  useEffect(()=>{
    const w=new Worker(new URL("../../lib/flashcards/import-entry.js",import.meta.url),{type:"module"});
    worker.current=w;
    w.onmessage=({data}:MessageEvent<Report>)=>{
      if(data.groups){list(data.groups);select([]);}
      set(data);wait(false);
    };
    w.onerror=()=>{set({phase:"error",error:"worker"});wait(false);};
    return ()=>{
      writing.current?.abort();
      w.terminate();
      const db=new Library(owner);
      void db.discard(job).catch(()=>{}).finally(()=>db.close());
    };
  },[job,owner]);
  function send(action:Request["action"],values:Partial<Request>={}){
    wait(true);
    if(action==="export"||action==="next")set({phase:"export"});
    worker.current?.postMessage({action,job,owner,quality,files:action==="open"?files:undefined,...values});
  }
  function choose(next:string[]){select(next);send("select",{keys:next});}
  const {phase,count,part}=report;
  async function download(){
    if(!part||waiting)return;
    const name="Levelia-"+job.slice(0,8)+"-"+(report.index!+1)+".levelia";
    failDownload(false);
    if(nativeAndroid()){
      const ctrl=new AbortController();
      writing.current=ctrl;wait(true);
      try{
        const writer=new LocalFileBackup({native:await androidDocuments(),portableName:name,signal:ctrl.signal});
        await writer.write(new LocalFileBackup({files:[new File([part],name)]}).read());
        if(ctrl.signal.aborted)return;
        if(report.last)set({phase:"exported"});
      }catch(e){
        failDownload(!(e instanceof Error&&e.message==="cancelled"));
        return;
      }finally{wait(false);writing.current=null;}
    }else{
      const a=document.createElement("a");a.href=URL.createObjectURL(part);a.download=name;a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),60000);
    }
    if(!report.last)send("next");
  }
  const visible=groups.filter(([key])=>normalize(key).includes(normalize(search)));
  const canFit=report.available===undefined || report.available>=(report.peak??0);
  return <div className="space-y-4">
    <header className="flex items-center justify-between">
      <h2 className="font-bold">{t("Local import & conversion","استيراد وتحويل على الجهاز")}</h2>
      <button disabled={phase==="saving"} onClick={close}>{!phase||phase==="done"||phase==="exported"?t("Library","المكتبة"):t("Cancel","إلغاء")}</button>
    </header>
    {!phase ? <>
      <p>{t("Choose an Anki deck, a table with a header, Levelia JSON v1 or all parts of one portable pack.",
        "اختار حزمة Anki أو جدول بعناوين أعمدة أو Levelia JSON إصدار ١ أو كل أجزاء حزمة محمولة.")}</p>
      <label className="relative cursor-pointer rounded-2xl border border-dashed border-sky-400/60 bg-sky-400/10 p-6 text-center text-sky-300 focus-within:outline-2">
        <UploadCloud className="mx-auto mb-2" size={32}/>
        <strong>{t("Choose files from your device","اختار ملفات من جهازك")}</strong>
        <span className="mt-2 block text-xs" dir="ltr">APKG · CSV · TSV · JSON · LEVELIA</span>
        {/* Android filters unknown extensions out of the picker. The worker validates the selected files. */}
        <input className="absolute inset-0 h-full cursor-pointer opacity-0" aria-label={t("Local files","ملفات محلية")} type="file" multiple
        accept={nativeAndroid()?undefined:".apkg,.csv,.tsv,.json,.levelia"}
        onChange={e=>{const selected=Array.from(e.target.files??[]);setFiles(selected);if(selected.length)send("open",{files:selected});}}/>
      </label>
      <details><summary>{t("JSON example","مثال JSON")}</summary><code dir="ltr" className="block break-all">{JSON.stringify({
        version:1,collection:"course-id",notes:[{id:"n1",front:"Q",back:"A",tags:["English::Travel"],pack:"English"}]})}</code></details>
      <p className="text-sm text-text-secondary">{t("For a large or non-seekable source, choose a local copy on desktop. Convert selected topics here, then open the .levelia files on mobile.",
        "للملفات الكبيرة أو اللي مش بتسمح بالقراءة الجزئية، اختار نسخة محلية على الكمبيوتر. حوّل الموضوعات هنا وافتح أجزاء .levelia على الموبايل.")}</p>
    </>:<p role="status" className="font-semibold text-accent-primary">{phases[phase]?.[ar?1:0]} {report.processed??""}</p>}
    {phase==="mapping" && <form className="grid gap-3" onSubmit={e=>{
      e.preventDefault();const form=new FormData(e.currentTarget);
      const n=(name:string)=>Number(form.get(name));
      send("open",{map:{collection:String(form.get("collection")).trim(),id,front:n("front"),back:n("back"),deck:n("deck"),tags:n("tags")}});
    }}>
      <label>{t("Stable collection name","اسم ثابت للمصدر")}<input name="collection" required/></label>
      {["id","front","back","deck","tags"].map((key,i)=><label key={key}>
        {(ar?["معرّف ثابت","السؤال","الإجابة","المجموعة","الوسوم"]:["Stable ID","Question","Answer","Pack","Tags"])[i]}{" "}
        <select name={key} defaultValue={i===1?0:i===2?1:-1} onChange={e=>{if(!i)setId(Number(e.target.value));}}>
          {i!==1&&i!==2&&<option value="-1">—</option>}
          {report.fields?.map((s,j)=><option key={j} value={j}>{s}</option>)}
        </select></label>)}
      {id===-1&&<p>{t("Without IDs each import creates fresh copies.","من غير معرّفات كل استيراد هيعمل نسخ جديدة.")}</p>}
      <button className="primary" disabled={waiting}>{t("Analyze","تحليل")}</button>
    </form>}
    {phase==="selection" && <>
      <div className="flex flex-wrap gap-2">
        <select aria-label={t("Organize by","تنظيم حسب")} onChange={e=>send("select",{mode:e.target.value as Request["mode"]})}>
          {["topic","deck","chapter","lecture"].map((v,i)=><option value={v} key={v}>{ar?["الموضوع","المجموعة الأصلية","الفصل","المحاضرة"][i]:v}</option>)}</select>
        <button disabled={waiting} aria-pressed={keys.length===1&&keys[0]==="*"} className="bg-sky-400/15 text-sky-300" onClick={()=>choose(["*"])}>{t("Select all","اختيار الكل")}</button><button disabled={waiting} className="bg-rose-400/15 text-rose-200" onClick={()=>choose([])}>{t("Clear","مسح")}</button>
      </div>
      <input type="search" placeholder={t("Find a path or tag","ابحث عن مسار أو وسم")} value={search} onChange={e=>filter(e.target.value)}/>
      <div className="max-h-64 overflow-auto rounded-xl bg-surface p-2">
        {visible.slice(0,limit).map(([key,n])=>{
          const path=key.slice(2).split(" › "),tag=key.startsWith("t:");
          const title=tag?"#"+key.slice(2):path.length>4?[...path.slice(0,3),"…",path.at(-1)].join(" › "):path.at(-1);
          return <div key={key} style={{paddingInlineStart:tag?0:Math.min(path.length-1,3)*14}}>
            <label className="min-h-10 break-words py-2"><input type="checkbox" className="me-2 size-5 align-middle accent-amber-400"
              checked={keys.includes("*")?!keys.includes("!"+key):keys.includes(key)}
              disabled={waiting} onChange={()=>{
                const token=keys.includes("*")?"!"+key:key;
                choose(keys.includes(token)?keys.filter(k=>k!==token):[...keys,token]);
              }}/>
              <bdi>{title}</bdi> · {n}</label>
            {path.length>1 && <details className="text-sm text-text-secondary"><summary>{t("Full path","المسار كامل")}</summary><bdi>{key.slice(2)}</bdi></details>}
          </div>;
        })}
        {visible.length>limit&&<button onClick={()=>show(limit+300)}>{t("Show more","عرض المزيد")}</button>}
      </div>
      <select aria-label={t("Media","الوسائط")} value={quality} onChange={e=>pick(e.target.value as Request["quality"])}>
        <option value="lite">{t("Lite · text and required media","خفيف · نص ومرفقات ضرورية")}</option>
        <option value="balanced">{t("Balanced · optimize eligible images","متوازن · تحسين الصور المناسبة")}</option>
        <option value="original">{t("Original media","المرفقات الأصلية")}</option>
      </select>
    </>}
    {(phase==="selection"||phase==="review")&&<>
      <section className="space-y-2 rounded-xl bg-surface p-4">
        <strong>{keys.length?count:0} {t("unique cards selected","بطاقة فريدة محددة")} · {keys.length?report.media:0} {t("attachments","مرفق")}</strong>
        {!!keys.length && <>
          <p>{t("Estimated addition / peak extra space including rollback","الإضافة المتوقعة / أقصى مساحة إضافية مع نسخة الرجوع")} · {size(report.final!)} / {size(report.peak!)}</p>
          <p>{t("Available","المتاح")} · {report.available===undefined?t("Unknown","غير معروف"):size(report.available)}</p>
          <p>{t("Local edits and deletions kept unchanged","تعديلات ومحذوفات محلية هتفضل زي ما هي")} · {report.conflicts}</p>
          {!!report.conflicts && <p className="break-all" dir="auto">{report.conflictIds?.join(" · ")}</p>}
          {report.question && <details><summary>{t("Preview a card","معاينة بطاقة")}</summary><Rich text={report.question}/><hr/><Rich text={report.answer!}/></details>}
        </>}
      </section>
      {!!report.warnings && <details open><summary>{t("Warnings and exclusions","تنبيهات واستبعادات")} · {report.warnings}</summary>
        <ul className="max-h-48 overflow-auto wrap-anywhere">{report.issues?.map((s,i)=><li key={i}>{issueMessage(s,ar)}</li>)}</ul></details>}
      {!canFit&&<p role="alert">{t("Choose fewer topics or free up space.","اختار موضوعات أقل أو وفّر مساحة.")}</p>}
      {phase==="selection"?<button disabled={waiting||!keys.length||!count||!canFit} className="primary" onClick={()=>send("review")}>
        {t("Check selection","مراجعة الاختيار")}</button>:<>
        {report.before&&report.after&&<div className="grid grid-cols-2 gap-2">
          <div>{t("Before","قبل")} · {size(report.before.size)}<Media file={report.before} ar={ar}/></div>
          <div>{t("After","بعد")} · {size(report.after.size)}<Media file={report.after} ar={ar}/></div>
        </div>}
        <p>{t("Measured media","حجم المرفقات المقاس")} · {size(report.originalBytes!)} → {size(report.mediaBytes!)}</p>
        <p>{t("New cards start fresh. Existing schedules stay unchanged.","البطاقات الجديدة بتبدأ من الصفر. المواعيد الموجودة مش هتتغيّر.")}</p>
        <button onClick={()=>choose(keys)}>{t("Change selection or quality","تعديل الاختيار أو الجودة")}</button>
        <button disabled={waiting||!count||count===report.conflicts} className="primary" onClick={()=>send("save")}>{t("Confirm import","تأكيد الاستيراد")}</button>
        {report.exportError&&<p role="alert">{importMessage(report.exportError,ar)}</p>}
        <button disabled={waiting||!count||!!report.exportError} onClick={()=>send("export")}>{t("Convert to portable pack","تحويل لحزمة محمولة")}</button>
      </>}
    </>}
    {part && <button disabled={waiting} className="primary" onClick={download}>
      {waiting?t("Saving part","حفظ الجزء"):t("Download part","تنزيل الجزء")} {report.index!+1} {report.last?t("(last)","(الأخير)"):""}</button>}
    {downloadFailed&&<p role="alert">{t("Could not save this part. Check storage and retry.","تعذّر حفظ الجزء. راجع المساحة وحاول تاني.")}</p>}
    {phase==="done"&&<p>{t("Cards processed","بطاقات تم حفظها")} · {report.applied}</p>}
    {phase==="error"&&<p role="alert" className="wrap-anywhere">{importMessage(report.error??"",ar)}</p>}
  </div>;
}
