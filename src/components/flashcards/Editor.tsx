import { useEffect, useState } from "react";
import { attachment, generate, type Draft } from "../../lib/flashcards/content";
import type { Library } from "../../lib/flashcards/library";
import { Help } from "./Help";

export type Detail = Awaited<ReturnType<Library["detail"]>>;
export function Media({ file, ar, ready, failed }: { file: Blob; ar: boolean; ready?():void; failed?():void }) {
  const [expanded,expand]=useState(false);
  const [url, setUrl] = useState("");
  useEffect(() => {
    const src = URL.createObjectURL(file);
    void Promise.resolve().then(() => setUrl(src));
    return () => URL.revokeObjectURL(src);
  },[file]);
  if (!url) return null;
  return file.type.startsWith("audio/") ? <audio controls preload={ready?"auto":"none"} onCanPlay={ready} onError={failed} src={url} className="max-w-full"/> :
    <button type="button" aria-pressed={expanded} aria-label={ar?"تكبير أو تصغير الصورة":"Toggle image zoom"} className="block max-w-full overflow-auto mx-auto" onClick={()=>expand(!expanded)}>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src={url} onLoad={ready} onError={failed} alt={ar?"صورة الملاحظة":"Note image"} className={expanded?"max-w-none min-w-full":"max-h-64 rounded-xl object-contain"}/></button>;
}

export function Rich({ text }: { text: string }) {
  return <div dir="auto" className="whitespace-pre-wrap [overflow-wrap:anywhere] [unicode-bidi:plaintext] leading-relaxed">
    {text.split(/(\*\*[^*]+\*\*|`[^`]+`|\$[^$]+\$)/g).map((s,i) => {
      if (!(i%2)) return s;
      if (s.startsWith("**")) return <strong key={i}>{s.slice(2,-2)}</strong>;
      if (s.startsWith("`")) return <code key={i} dir="ltr">{s.slice(1,-1)}</code>;
      return <bdi key={i} dir="ltr" className="font-serif italic">{s.slice(1,-1).split(/(\^-?\d+)/).map((part,j) =>
        j%2 ? <sup key={j}>{part.slice(1)}</sup> : part)}</bdi>;
    })}
  </div>;
}

export function Editor({ existing, ar, save, cancel, busy }: {
  existing?: Detail; ar: boolean; busy: boolean; cancel(): void;
  save(draft: Draft, files: Map<string,Blob>): void;
}) {
  const note = existing?.note;
  const [kind,setKind] = useState<Draft["kind"]>(note?.kind ?? "basic");
  const [files,setFiles] = useState(new Map(existing?.files));
  const [error,setError] = useState(false);
  const [adding,setAdding] = useState(false);
  const t = (en:string,arabic:string) => ar ? arabic : en;
  const affected = existing?.cards.filter(c => !c.deleted && !c.omitted) ?? [];
  return <form className="space-y-4" onSubmit={e => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const get = (key:string) => String(data.get(key) ?? "").trim();
    const draft = { kind, front:get("front"), back:get("back"), explanation:get("explanation"), pack:note?.pack ?? get("pack"),
      originals:kind===note?.kind?note.originals:undefined,
      tags:get("tags").split(/[,،]/).map(s=>s.trim()).filter(Boolean), media:[...files.keys()] };
    try {
      const parts = generate(draft);
      if (affected.some(c => !parts.some(p => p.slot === c.slot)) &&
        !confirm(t("Hide cards no longer generated? Their progress will be kept.","إخفاء البطاقات اللي مبقتش موجودة؟ تقدمها هيفضل محفوظ."))) return;
      save(draft,files);
    } catch { setError(true); }
  }}>
    <h2 className="font-bold">{note ? t("Edit note","تعديل الملاحظة") : t("New note","ملاحظة جديدة")} <Help ar={ar} term="note"/></h2>
    {note && <p>{t("Linked cards affected","البطاقات اللي هتتأثر")} · {affected.length}</p>}
    <select aria-label={t("Type","النوع")} value={kind} onChange={e=>setKind(e.target.value as Draft["kind"])}>
      <option value="basic">{t("Basic","عادية")}</option><option value="reverse">{t("Both directions","الاتجاهين")}</option>
      <option value="cloze">{t("Fill the gaps","أكمل الفراغات")}</option>
    </select>
    {!note && <label>{t("Pack","المجموعة")}<input required name="pack" dir="auto" defaultValue={t("My cards","بطاقاتي")}/></label>}
    {kind==="cloze" && <p dir="ltr">{"{{c1::Paris}} → {{c2::France}}"}</p>}
    <label>{t("Question","السؤال")}<textarea dir="auto" name="front" required defaultValue={note?.front}/></label>
    <label>{t("Answer","الإجابة")}<textarea dir="auto" name="back" required={kind!=="cloze"} defaultValue={note?.back}/></label>
    <label>{t("Explanation (optional)","شرح اختياري")}<textarea dir="auto" name="explanation" defaultValue={note?.explanation}/></label>
    <p dir="ltr" className="text-text-secondary">**{t("bold","عريض")}** · `code` · $x^2 + y^2$</p>
    <div>{t("Tags","الوسوم")} <Help ar={ar} term="tag"/>
      <input aria-label={t("Comma-separated tags","وسوم بفواصل")} dir="auto" name="tags" defaultValue={note?.tags.join(", ")}/></div>
    {[...files].map(([id,file])=><div key={id}><Media file={file} ar={ar}/>
      <button type="button" onClick={()=>{const next=new Map(files); next.delete(id); setFiles(next);}}>{t("Remove attachment","إزالة المرفق")}</button></div>)}
    <label>{t("Add local images or audio","إضافة صور أو صوت من الجهاز")}
      <input type="file" multiple disabled={adding} accept="image/png,image/jpeg,image/gif,image/webp,image/avif,audio/*"
        onChange={async e=>{
          const list = Array.from(e.target.files ?? []); e.target.value=""; setAdding(true);
          try {
            const items = await Promise.all(list.map(attachment));
            setFiles(prev=>{const next=new Map(prev); for(const item of items) next.set(item.id,item.file); return next;});
          } catch {setError(true);} finally {setAdding(false);}
        }}/></label>
    {error && <p role="alert">{t("Check the gaps and attachment format.","راجع الفراغات ونوع المرفق.")}</p>}
    <button disabled={busy||adding} className="primary">{t("Save","حفظ")}</button>
    <button type="button" disabled={busy} onClick={cancel}>{t("Cancel","إلغاء")}</button>
  </form>;
}
