import type { NotePages } from "./note-pages";
import { BlobReader, ZipReader, type FileEntry } from "@zip.js/zip.js/lib/zip-core-native.js";
import { Decompress } from "fzstd";
import init from "sql.js/dist/sql-wasm-browser.js";
import { add, decoder, empty, encode, MiB, plain, requireValid, safeName, type Source } from "./sources";

class LimitedReader extends BlobReader {
  override readUint8Array(offset:number,length:number){
    requireValid(length<=24*MiB && offset>=0 && length>=0,"ZIP directory");
    return super.readUint8Array(offset,length);
  }
}

// Accept one bounded Zstandard frame. Validate the window before fzstd allocates it.
function expand(input:Uint8Array,limit:number){
  requireValid(input.length>=6,"zstd");
  const view=new DataView(input.buffer,input.byteOffset,input.length);
  requireValid(view.getUint32(0,true)===0xfd2fb528 && !(input[4]&11),"zstd");
  const single=!!(input[4]&32),flag=input[4]>>6;
  let pos=single?5:6;
  if(!single)requireValid(input[5]<=128,"zstd window");
  const width=flag?1<<flag:Number(single);
  let size=flag===1?256:0;
  for(let i=0;i<width;i++)size+=input[pos++]*256**i;
  requireValid(size<=limit,"zstd size");
  let last=false,blocks=0;
  while(!last){
    requireValid(pos+3<=input.length,"zstd block");
    const header=input[pos]|input[pos+1]<<8|input[pos+2]<<16;
    requireValid(++blocks<=131072,"zstd blocks");
    requireValid((header&6)!==6 && (header>>>3)<=128*1024,"zstd block");
    pos+=3+((header&6)===2?1:header>>>3);
    last=!!(header&1);
  }
  requireValid(pos+(input[4]&4)===input.length,"zstd length");
  const output=width?new Uint8Array(size):undefined;
  const chunks:Uint8Array[]=[];
  let bytes=0;
  const stream=new Decompress(part=>{
    bytes+=part.length;
    requireValid(bytes<=limit,"expanded limit");
    if(output){
      requireValid(bytes<=size,"zstd size");
      output.set(part,bytes-part.length);
    }else if(part.length)chunks.push(part);
  });
  stream.push(input,true);
  requireValid(!width||bytes===size,"zstd truncated");
  if(output)return output;
  const result=new Uint8Array(bytes);
  let offset=0;
  for(const part of chunks){result.set(part,offset);offset+=part.length;}
  return result;
}

async function extract(entry:FileEntry,modern:boolean,limit:number){
  requireValid(entry && entry.uncompressedSize<=limit,"entry size");
  const out=new Uint8Array(entry.uncompressedSize);
  let offset=0;
  await entry.getData(new WritableStream<Uint8Array>({write(data){
    requireValid(offset+data.length<=out.length,"expanded limit");
    out.set(data,offset);offset+=data.length;
  }}),{checkSignature:true,useWebWorkers:false});
  requireValid(offset===out.length,"incomplete");
  return modern?expand(out,limit):out;
}

// Only wire types used in Anki's MediaEntries and Template.Config.
function fields(data:Uint8Array){
  let p=0;
  function integer(){
    let sum=0;
    for(let i=0;i<10 && p<data.length;i++){
      const b=data[p++];sum+=(b&127)*128**i;
      if(b<128)return sum;
    }
    throw Error("protobuf");
  }
  const result=new Map<number,(number|Uint8Array)[]>();
  while(p<data.length){
    const tag=integer(),key=tag>>>3,wire=tag&7;
    requireValid(key>0 && (wire===0||wire===2),"protobuf type");
    const n=integer();
    const values=result.get(key)??[];
    values.push(wire?data.subarray(p,p+n):n);
    if(wire)p+=n;
    requireValid(p<=data.length && values.length<=120000,"protobuf length");
    result.set(key,values);
  }
  return result;
}
type Model={flds:{name:string}[];tmpls:{qfmt:string;afmt:string}[]};
type DB=InstanceType<Awaited<ReturnType<typeof init>>["Database"]>;
function* query(db:DB,sql:string){
  const stmt=db.prepare(sql);
  try{while(stmt.step())yield stmt.get();}
  finally{stmt.free();}
}
type Paging={pages:NotePages; progress(n:number):void};
function parse(db:DB,source:Source,paging?:Paging){
  db.run("PRAGMA trusted_schema=OFF; PRAGMA query_only=ON; PRAGMA cache_size=-2048; PRAGMA temp_store=MEMORY;");
  const schema=new Set<string>();
  for(const [name,type,sql] of query(db,"SELECT name,type,sql FROM sqlite_master")){
    if(type==="table" && /^CREATE TABLE/i.test(String(sql)))schema.add(String(name));
  }
  requireValid(schema.has("notes") && schema.has("cards"),"schema");
  const models=new Map<string,Model>(),decks=new Map<string,string>();
  if(schema.has("templates")){
    requireValid(schema.has("fields")&&schema.has("decks"),"schema");
    for(const [id,name] of query(db,"SELECT id,name FROM decks"))decks.set(String(id),String(name).replaceAll("\u001f","::"));
    for(const [id,ord,name] of query(db,"SELECT ntid,ord,name FROM fields")){
      const key=String(id),m=models.get(key)??{flds:[],tmpls:[]};
      requireValid(Number(ord)>=0 && Number(ord)<256,"field ordinal");
      m.flds[Number(ord)]={name:String(name)};models.set(key,m);
    }
    for(const [id,ord,config] of query(db,"SELECT ntid,ord,config FROM templates")){
      const m=models.get(String(id));
      if(!m || Number(ord)>100)continue;
      const proto=fields(config as Uint8Array);
      m.tmpls[Number(ord)]={qfmt:decoder.decode(proto.get(1)?.[0] as Uint8Array),afmt:decoder.decode(proto.get(2)?.[0] as Uint8Array)};
    }
  }else{
    requireValid(schema.has("col"),"schema");
    const row=query(db,"SELECT models,decks FROM col LIMIT 1").next().value;
    requireValid(row,"collection");
    for(const [id,m] of Object.entries(JSON.parse(String(row[0]))))models.set(id,m as Model);
    for(const [id,d] of Object.entries(JSON.parse(String(row[1]))))decks.set(id,(d as {name:string}).name);
  }
  const cards=new Map<string,Map<number,string>>();
  let count=0;
  for(const [nid,ord,did] of query(db,"SELECT nid,ord,did FROM cards ORDER BY id")){
    requireValid(++count<=100000,"card limit");
    const key=String(nid),map=cards.get(key)??new Map<number,string>();
    if(map.has(Number(ord)))source.issues.push(key+": duplicate ordinal");
    map.set(Number(ord),decks.get(String(did))||"Anki");cards.set(key,map);
  }
  let processed=0,tagVolume=0,inlineVolume=0;
  for(const [id,guid,mid,tagText,values] of query(db,"SELECT id,guid,mid,tags,flds FROM notes ORDER BY id")){
    const ords=cards.get(String(id));
    if(!ords)continue;
    if(++processed%500===0)paging?.progress(processed);
    tagVolume+=encode(String(tagText)).length;
    requireValid(tagVolume<=40*MiB,"tag volume");
    // Callers without a page store retain the entire draft in memory.
    if(!paging){
      inlineVolume+=String(values).length+String(tagText).length;
      requireValid(inlineVolume<=40*MiB,"note volume");
    }
    const before=source.items.length;
    try{
      const model=models.get(String(mid));
      requireValid(model?.tmpls[0] && typeof guid==="string" && guid,"unsupported model");
      const raw=String(values).split("\u001f",256),refs:string[]=[];
      const names=model.flds.map(f=>f.name);
      const get=(s:string)=>Array.from(s.matchAll(/\{\{([^{}]+)\}\}/g),m=>m[1]).filter(v=>v!=="FrontSide");
      const q=get(model.tmpls[0].qfmt),a=get(model.tmpls[0].afmt);
      const cloze=q[0]?.startsWith("cloze:");
      const front=names.indexOf(q[0]?.replace(/^cloze:/,""));
      const back=names.indexOf(cloze?a.find(v=>!v.startsWith("cloze:"))??"":a[0]);
      requireValid(q.length===1 && front>=0 && (cloze || back>=0) &&
        a.every(v=>names.includes(v) || (cloze && v===q[0])) &&
        !/[#^/]/.test(q[0]) && !/<(?:script|iframe)/i.test(model.tmpls[0].qfmt+model.tmpls[0].afmt),"unsupported template");
      const reverse=model.tmpls[1];
      const both=reverse && !/<(?:script|iframe)/i.test(reverse.qfmt+reverse.afmt) && get(reverse.qfmt).join()===names[back] && get(reverse.afmt).join()===names[front];
      const draft={kind:cloze?"cloze" as const:both?"reverse" as const:"basic" as const,
        front:plain(raw[front],refs).replace(/\{\{c(\d+)::([^{}]*?)::[^{}]*\}\}/g,"{{c$1::$2}}"),
        back:plain(raw[back]??"",refs),tags:String(tagText).trim().split(/\s+/).filter(Boolean),
        pack:[...ords.values()][0],media:[]};
      const extra=a.filter(v=>names.includes(v) && names.indexOf(v)!==back);
      if(extra.length)draft.back+="\n"+extra.map(v=>plain(raw[names.indexOf(v)],refs)).join("\n");
      for(const ref of refs)requireValid(source.sizes.has(ref),"missing media "+ref);

      add(source,{namespace:"anki",collectionId:"guid",noteId:guid},draft,refs,ords);
      const excluded=ords.size-(source.items.length-before);
      if(excluded)source.issues.push(id+": unsupported ordinal ×"+excluded);
    }catch(e){source.issues.push(id+": "+(e as Error).message+" ×"+ords.size);}
    // Sibling cards share one draft. Paging errors abort the whole import.
    if(source.items.length>before)paging?.pages.put(source.items[before].draft);
  }
  paging?.pages.flush();
  if(processed)paging?.progress(processed);
}

export async function apkg(file:Blob,paging?:Paging){
  const zip=new ZipReader(new LimitedReader(file),{useWebWorkers:false,maxAppendedDataSize:0});
  const entries=new Map<string,FileEntry>();
  let total=0;
  for await(const entry of zip.getEntriesGenerator()){
    const name=safeName(entry.filename);
    requireValid(!entry.directory && !entry.encrypted && [0,8].includes(entry.compressionMethod) &&
      !entries.has(name) && entries.size<120010,"ZIP entry");
    total+=entry.uncompressedSize;
    requireValid(total<=12*1024*MiB,"volume");
    entries.set(name,entry);
  }
  const modern=entries.has("collection.anki21b");
  const dbEntry=entries.get("collection.anki21b")??entries.get("collection.anki21")??entries.get("collection.anki2");
  requireValid(dbEntry,"collection");
  const source=empty(),media=new Map<string,FileEntry>();
  function link(name:string,index:string,size?:number){
    const entry=entries.get(index);
    if(!entry)return;
    requireValid(!media.has(safeName(name)),"duplicate media");
    media.set(name,entry);source.sizes.set(name,size??entry.uncompressedSize);
  }
  if(entries.has("media")){
    const bytes=await extract(entries.get("media")!,modern,16*MiB).catch(error=>{
      if(["entry size","expanded limit","zstd size"].includes(error.message))throw Error("media index");
      throw error;
    });
    if(modern){
      for(const [i,item] of (fields(bytes).get(1)??[]).entries()){
        const f=fields(item as Uint8Array);
        link(decoder.decode(f.get(1)?.[0] as Uint8Array),String(f.get(255)?.[0]??i),Number(f.get(2)?.[0]??0));
      }
    }else for(const [index,name] of Object.entries(JSON.parse(decoder.decode(bytes))))link(name as string,index);
  }
  const sql=await init({locateFile:()=>new URL("sql.js/dist/sql-wasm-browser.wasm",import.meta.url).href});
  const database=await extract(dbEntry,modern,(paging?160:96)*MiB).catch(error=>{
    if(["entry size","expanded limit","zstd size"].includes(error.message))throw Error(paging?"SQLite 160 MiB":"SQLite 96 MiB");
    throw error;
  });
  requireValid(decoder.decode(database.subarray(0,16))==="SQLite format 3\0","schema");
  const db=new sql.Database(database);
  try{parse(db,source,paging);}finally{db.close();}
  source.read=async name=>{
    const data=await extract(media.get(name)!,modern,24*MiB).catch(error=>{
      if(["entry size","expanded limit","zstd size"].includes(error.message))throw Error("Attachment 24 MiB: "+name);
      throw error;
    });
    requireValid(data.length===source.sizes.get(name),"media size");
    return new Blob([data as Uint8Array<ArrayBuffer>]);
  };
  return source;
}
