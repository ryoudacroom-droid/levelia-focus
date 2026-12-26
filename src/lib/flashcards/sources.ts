import { generate, type Draft } from "./content";
import { sourceKey, type SourceNote } from "./identity";

export const MiB=1024*1024;
export type Item={source:SourceNote; draft:Draft; deck:string; slot:string; ordinal:number; pack:string; refs:string[]};
export type Source={ items:Item[]; issues:string[]; sizes:Map<string,number>; read(name:string):Promise<Blob> };
export type Mapping={collection:string;id:number;front:number;back:number;tags:number;deck:number};
export type Mode="topic"|"deck"|"chapter"|"lecture";
export const decoder=new TextDecoder("utf-8",{fatal:true});
export const encode=(s:string)=>new TextEncoder().encode(s);
export function requireValid(ok:unknown,reason:string):asserts ok { if(!ok)throw Error(reason); }
export async function digest(bytes:Uint8Array){
  const hash=await crypto.subtle.digest("SHA-256",bytes as Uint8Array<ArrayBuffer>);
  return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,"0")).join("");
}
export function safeName(s:string){
  requireValid(typeof s==="string" && s.length>0 && s.length<=512 && !/[\\/:\x00-\x1f]/.test(s) &&
    s!=="." && s!=="..","path");
  return s;
}
export function empty():Source{
  return {items:[],issues:[],sizes:new Map(),read:async()=>{throw Error("missing media");}};
}

// Text only. Never parse as DOM or evaluate template markup.
export function plain(input:string,refs:string[]){
  requireValid(typeof input==="string" && input.length<131072,"field");
  return input.replace(/<(script|style|iframe|object)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,"")
    .replace(/\[sound:([^\]]+)\]|<(?:img|audio|source)\b[^>]*?\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))[^>]*>/gi,
      (_,a,b,c,d)=>{refs.push(safeName(a||b||c||d));return "";})
    .replace(/<br\s*\/?>|<\/(?:p|div|li)>/gi,"\n").replace(/<\/?[a-z][^>]*>/gi,"")
    .replace(/&nbsp;/gi," ").replace(/&lt;/gi,"<").replace(/&gt;/gi,">").replace(/&amp;/gi,"&")
    .replace(/\\\((.*?)\\\)/g,(_,math)=>"$"+math+"$").trim();
}

export function add(source:Source,identity:SourceNote,draft:Draft,refs:string[],ordinals?:Map<number,string>){
  sourceKey(identity);
  requireValid([identity.namespace,identity.collectionId,identity.noteId].every(v=>v.length<=1024) &&
    Array.isArray(draft.tags) && typeof draft.pack==="string" && refs.length<=100 &&
    [draft.front,draft.back,draft.explanation??""].every(v=>typeof v==="string" && v.length<=262144),"fields");
  requireValid(["basic","reverse","cloze"].includes(draft.kind) && draft.tags.length<=200 &&
    draft.tags.every(s=>typeof s==="string" && s.length<=512) && draft.pack.length<=1024,"fields");
  const parts=generate(draft);
  requireValid(parts.length<=100,"too many siblings");
  for(const part of parts){
    const ordinal=part.slot==="front"?0:part.slot==="reverse"?1:Number(part.slot.slice(1))-1;
    if(ordinals && !ordinals.has(ordinal))continue;
    requireValid(Number.isSafeInteger(ordinal) && part.question.trim() && part.answer.trim(),"empty");
    requireValid(source.items.length<100000,"card limit");
    source.items.push({source:identity,draft,refs:[...new Set(refs)],slot:part.slot,ordinal,
      deck:ordinals?.get(ordinal) || draft.pack,pack:draft.pack});
  }
}

function csv(text:string,separator:string){
  const rows:string[][]=[];
  let row:string[]=[],field="",quoted=false;
  for(let i=0;i<=text.length;i++){
    const ch=text[i]??"\n";
    if(quoted){
      if(ch==='"' && text[i+1]==='"'){field+='"';i++;}
      else if(ch==='"')quoted=false;
      else field+=ch;
    }else if(ch==='"' && !field)quoted=true;
    else if(ch===separator||ch==="\n"||ch==="\r"){
      row.push(field.trim());field="";
      requireValid(row.length<=256 && rows.length<=100000,"rows");
      if(ch!==separator){
        if(row.some(Boolean))rows.push(row);
        row=[];
        if(ch==="\r" && text[i+1]==="\n")i++;
      }
    }else field+=ch;
  }
  requireValid(!quoted && rows.length,"csv");
  return rows;
}

export async function textSource(file:File,map?:Mapping){
  requireValid(file.size<=24*MiB,"text size");
  const text=await file.text(), result=empty();
  const json=/\.json$/i.test(file.name);
  const data=json?JSON.parse(text):null;
  if(json)requireValid(data?.version===1 && Array.isArray(data.notes) && typeof data.collection==="string","JSON v1");
  const rows=json?[]:csv(text,/\.tsv$/i.test(file.name)?"\t":",");
  const fields=rows.shift();
  if(!json && !map)return {fields};
  const entries:Partial<Draft & {id:string}>[]=json?data.notes:rows.map(row=>({
    id:map!.id<0?crypto.randomUUID():row[map!.id],front:row[map!.front],back:row[map!.back],pack:row[map!.deck],
    tags:(row[map!.tags]??"").split(/[ ,،]+/).filter(Boolean),
  }));
  const collection=json?data.collection:map!.collection;
  requireValid(collection?.trim() && entries.length<=100000,"collection");
  for(const [i,n] of entries.entries()){
    try{
      requireValid(typeof n.id==="string" && n.id.trim(),"missing stable ID");
      const refs:string[]=[];
      const draft:Draft={kind:n.kind??"basic",front:plain(n.front!,refs),back:plain(n.back??"",refs),
        pack:n.pack||collection,tags:n.tags??[],media:[],explanation:plain(n.explanation??"",refs)};
      requireValid(!n.media?.length && !refs.length,"missing media");
      add(result,{namespace:json?"levelia-v1":"table",collectionId:collection,noteId:n.id},draft,refs);
    }catch(e){result.issues.push((i+1)+": "+(e as Error).message);}
  }
  return {result};
}

const metadata=/^(?:#?(?:source|status|flag|marked|suspended|difficulty|year|priority|anking|unused|metadata)|\d{4})(?:$|::)/i;
export const pathParts=(path:string)=>path.split(/::|\u001f| › /).map(x=>x.trim()).filter(Boolean);
export function organize(items:Item[],mode:Mode){
  const count=new Map<string,number>(),pairs=new Map<string,number>();
  const tags=(item:Item)=>item.draft.tags.filter(t=>!metadata.test(t)).slice(0,12);
  for(const item of items){
    const list=tags(item);
    for(const t of list){
      const root=pathParts(t)[0];
      count.set(root,(count.get(root)??0)+1);
      if(list.length<=5 && !t.includes("::"))for(const u of list){
        const k=JSON.stringify([t,u]);pairs.set(k,(pairs.get(k)??0)+1);
      }
    }
  }
  const groups=new Map<string,Item[]>();
  for(const item of items){
    const list=tags(item);
    const coverage=(s:string)=>count.get(pathParts(s)[0])??0;
    const nested=list.filter(t=>t.includes("::")).sort((a,b)=>coverage(b)-coverage(a)||b.length-a.length);
    let path=pathParts(item.deck);
    const preferred=nested.find(t=>mode==="lecture"?/lecture|محاضر/i.test(t):mode==="chapter"?/chapter|فصل/i.test(t):true);
    if(mode!=="deck" && preferred)path=pathParts(preferred);
    else if(mode==="topic" && path.length===1){
      // Require repeated containment and a single unambiguous broader tag.
      const child=list.slice().sort((a,b)=>coverage(a)-coverage(b))[0];
      const parents=list.filter(p=>coverage(child)>=3 && coverage(p)>coverage(child) &&
        coverage(p)<items.length*.9 && pairs.get(JSON.stringify([child,p]))===coverage(child));
      if(parents.length===1)path=[parents[0],child];
      else if(list.length===1)path=list;
    }
    const name=path.join(" › ")||item.deck;
    const group=groups.get(name)??[];group.push(item);groups.set(name,group);
  }
  for(const [name,group] of groups){
    const n=group.length<=100?1:Math.ceil(group.length/80);
    group.forEach((item,i)=>{item.pack=name+(n>1?" · "+String(1+Math.floor(i*n/group.length)).padStart(2,"0"):"");});
  }
}
