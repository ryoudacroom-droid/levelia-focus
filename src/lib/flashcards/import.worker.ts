import { NotePages } from "./note-pages";
import { apkg } from "./apkg";
import { Library } from "./library";
import { generate, type Draft } from "./content";
import { sourceKey } from "./identity";
import { parts,portable,portableProblem } from "./portable";
import { prepareMedia,type Quality } from "./import-media";
import { encode,MiB,organize,pathParts,requireValid,textSource,type Source,type Mapping,type Mode,type Item } from "./sources";

export type Request={action:"open"|"select"|"review"|"save"|"export"|"next"|"cancel";owner:string;job:string;
  files?:File[];map?:Mapping;mode?:Mode;keys?:string[];quality?:Quality};
export type Report={phase:string;fields?:string[];groups?:[string,number][];issues?:string[];warnings?:number;
  count?:number;media?:number;final?:number;peak?:number;available?:number;conflicts?:number;conflictIds?:string[];
  question?:string;answer?:string;before?:Blob;after?:Blob;part?:Blob;index?:number;last?:boolean;error?:string;
  converted?:number;processed?:number;applied?:number;originalBytes?:number;mediaBytes?:number;exportError?:string};
const send=(report:Report)=>self.postMessage(report);
let db:Library,source:Source,job:string,revision:number,usage=0,free:number|undefined;
let selected:Item[]=[],reviewed=false,stream:ReturnType<typeof parts>|undefined;
const handles=new Map<string,string>(),edited=new Set<string>();
const exportSizes=new Map<string,number>();
const occupied=new Map<string,number>(),previousPacks=new Map<string,string>();
const stop=new AbortController();
const groupKeys=(item:Item)=>{
  const path=pathParts(item.pack);
  const keys=path.slice(0,Math.min(3,path.length-1)).map((_,i)=>"p:"+path.slice(0,i+1).join(" › "));
  return [...new Set([...keys,"p:"+item.pack,...item.draft.tags.map(t=>"t:"+t)])];
};
const pages=new NotePages();
async function summary(items:Item[]){
  const keys=new Set<string>();
  let text=0;
  for(const item of items){
    text+=(encode(JSON.stringify(item)).length+pages.bytes(item.draft))*3+2048;
    for(const key of item.refs)keys.add(key);
  }
  let media=0;
  for(const key of keys)media+=source.sizes.get(key)??0;
  requireValid(media<=8*1024*MiB,"selected volume");
  const final=text+media;
  const conflicts=items.filter(s=>edited.has(sourceKey(s.source)));
  const sample=items[0];
  const part=sample && generate(await pages.read(sample.draft)).find(p=>p.slot===sample.slot);
  return {count:items.length,media:keys.size,final,peak:Math.ceil((final+media+usage)*1.2)+8*MiB,
    available:free,question:part?.question,answer:part?.answer,
    conflicts:conflicts.length,conflictIds:conflicts.slice(0,20).map(s=>s.source.noteId),
    warnings:source.issues.length,issues:source.issues.slice(0,100)};
}
async function analyze(req:Request){
  const files=req.files!;
  requireValid(files.length,"file");
  db=new Library(req.owner);job=req.job;
  send({phase:"analysis"});
  if(files.every(f=>/\.levelia$/i.test(f.name)))source=await portable(files,pages);
  else{
    requireValid(files.length===1,"single source");
    if(/\.apkg$/i.test(files[0].name))source=await apkg(files[0],{pages,progress:processed=>send({phase:"analysis",processed})});
    else{
      requireValid(/\.(csv|tsv|json)$/i.test(files[0].name),"format");
      const {fields,result}=await textSource(files[0],req.map);
      if(!result){send({phase:"mapping",fields});return;}
      source=result;
    }
  }
  const seen=new Set<string>();
  source.items=source.items.filter(item=>{
    const id=sourceKey(item.source)+"/"+item.ordinal;
    if(seen.has(id)){source.issues.push(item.source.noteId+": duplicate");return false;}
    seen.add(id);return true;
  });
  requireValid(source.items.length<=100000,"card limit");
  const estimate=await navigator.storage?.estimate?.().catch(()=>undefined);
  if(estimate?.quota!==undefined&&estimate.usage!==undefined)free=estimate.quota-estimate.usage;
  const sizes=await db.usage(false,processed=>send({phase:"checking",processed}));
  usage=sizes.content+sizes.media+sizes.progress;
  revision=await db.run(false,async (r,m)=>{
    const noteKeys=new Map<string,string>();
    let after="";
    for(;;){
      const page=await r.page("notes",after);
      if(!page.length)break;
      for(const {id,value:n} of page){
        if(n.source)noteKeys.set(n.id,sourceKey(n.source));
        if(n.source&&(n.edited||n.deleted))edited.add(sourceKey(n.source));
        after=id;
      }
    }
    after="";
    for(;;){
      const page=await r.page("cards",after);
      if(!page.length)break;
      for(const {id,value:c} of page){
        after=id;
        occupied.set(c.pack,(occupied.get(c.pack)??0)+1);
        const key=noteKeys.get(c.note);
        if(key)previousPacks.set(key+"/"+c.slot,c.pack);
      }
    }
    return m.revision;
  });
  if(!/\.levelia$/i.test(files[0].name))organize(source.items,"topic");
  await groups();
}
async function groups(){
  // Include earlier imports and local cards when allocating remaining capacity.
  const used=new Map(occupied),next=new Map<string,number>();
  for(const item of source.items){
    const key=sourceKey(item.source);
    const prior=previousPacks.get(key+"/"+item.slot);
    if(prior===item.pack || edited.has(key))continue;
    const base=item.pack;
    let i=prior?1:next.get(base)??1;
    if(i>1)item.pack=base+" · "+String(i).padStart(2,"0");
    while((used.get(item.pack)??0)>=100 && item.pack!==prior){
      item.pack=base+" · "+String(++i).padStart(2,"0");
    }
    if(!prior)next.set(base,i);
    if(item.pack!==prior)used.set(item.pack,(used.get(item.pack)??0)+1);
  }
  const map=new Map<string,number>();
  for(const item of source.items)for(const key of groupKeys(item))map.set(key,(map.get(key)??0)+1);
  const order=new Intl.Collator(undefined,{numeric:true});
  send({phase:"selection",...await summary(source.items),groups:[...map].sort(([a],[b])=>order.compare(a,b))});
}
async function review(quality:Quality){
  const report=await summary(selected);
  requireValid(selected.length && (free===undefined||free>=report.peak),"quota");
  send({phase:"extraction"});
  const unique=new Set<string>(),bad=new Set<string>();
  let before:Blob|undefined,after:Blob|undefined,total=0,original=0,converted=0;
  const names=new Set<string>();
  for(const item of selected)for(const ref of item.refs)names.add(ref);
  for(const name of names){
    stop.signal.throwIfAborted();
    let media;
    try{media=await prepareMedia(await source.read(name),quality);}
    catch(e){
      if(!(e instanceof Error)||e.message!=="unsupported media")throw e;
      source.issues.push(name+": "+e.message);bad.add(name);continue;
    }
    if(!before || (before===after && media.original!==media.file)){
      before=media.original;after=media.file;
    }
    handles.set(name,media.id);
    exportSizes.set(name,media.file.size);
    if(!unique.has(media.id)){
      unique.add(media.id);
      total+=media.file.size;original+=media.original.size;
      if(media.file!==media.original)converted++;
      await db.run(true,async r=>{await r.put("cache",media.id,media.file);},job);
    }
    if(handles.size%20===0)send({phase:"extraction",processed:handles.size});
  }
  selected=selected.filter(item=>{
    if(!item.refs.some(name=>bad.has(name)))return true;
    source.issues.push(item.source.noteId+": excluded · unsupported media");return false;
  });
  reviewed=true;
  send({phase:"review",...await summary(selected),before,after,converted,originalBytes:original,mediaBytes:total,media:unique.size,
    exportError:portableProblem(selected,pages,exportSizes)});
}

async function cached(name:string){
  const file=await db.run(false,r=>r.get("cache",handles.get(name)!),job);
  requireValid(file,"missing staged media");return file;
}
async function* rows(){
  const notes=new Map<string,Item[]>(),written=new Set<string>();
  for(const item of selected){
    const key=sourceKey(item.source);
    if(edited.has(key))continue;
    const related=notes.get(key)??[];
    related.push(item);notes.set(key,related);
  }
  let processed=0;
  for(const siblings of notes.values()){
    stop.signal.throwIfAborted();
    const first=siblings[0],files=new Map<string,Blob>();
    const draft:Draft={...await pages.read(first.draft),pack:first.pack,media:[],
      originals:siblings.map(({slot,ordinal,deck,pack})=>({slot,ordinal,deck,pack}))};
    for(const name of new Set(siblings.flatMap(c=>c.refs))){
      const id=handles.get(name)!;
      draft.media.push(id);
      if(!written.has(id)){files.set(id,await cached(name));written.add(id);}
    }
    if(++processed%250===0)send({phase:"staging",processed});
    yield {source:first.source,draft,files};
  }
  await db.run(true,async r=>{await r.clearStaging("cache");},job);
}

async function handle(req:Request){
  if(req.action==="open")return analyze(req);
  requireValid(req.job===job && req.owner===db.owner,"job");
  if(req.action==="select"){
    if(reviewed){await db.discard(job);handles.clear();exportSizes.clear();reviewed=false;}
    if(req.mode){organize(source.items,req.mode);await groups();return;}
    const selectedKeys=new Set(req.keys);
    selected=source.items.filter(c=>{
      const keys=groupKeys(c);
      return selectedKeys.has("*")?!keys.some(k=>selectedKeys.has("!"+k)):keys.some(k=>selectedKeys.has(k));
    });
    send({phase:"selection",...await summary(selected)});return;
  }
  if(req.action==="review")return review(req.quality??"balanced");
  requireValid(reviewed && selected.length,"review first");
  if(req.action==="save"){
    send({phase:"staging"});
    const applied=await db.importNotes(rows(),{job,revision,signal:stop.signal,phase:(phase,processed)=>send({phase,processed})});
    send({phase:"done",applied});return;
  }
  if(req.action==="export")stream=parts(selected,cached,pages,exportSizes);
  const next=await stream!.next();
  if(!next.done)send({phase:"download",part:next.value.file,index:next.value.index,last:next.value.last});
}
let chain=Promise.resolve();
self.onmessage=({data:req}:MessageEvent<Request>)=>{
  if(req.action==="cancel"){stop.abort();return;}
  chain=chain.then(()=>handle(req)).catch(async e=>{
    if(db && job)await db.discard(job).catch(()=>{});
    const error=e?.name==="QuotaExceededError"?"quota":e instanceof Error?e.message:"import";
    send({phase:"error",error});
  });
};
