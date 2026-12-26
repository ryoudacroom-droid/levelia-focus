import { tables,type Tables,type Table } from "./database";
import type { Library } from "./library";
import type { BackupWriter,Card } from "./content";
import { initialSchedule } from "./engine";
import { digest,encode,requireValid } from "./sources";
import { packFrames,type Frame } from "./archive";
import { validateGeneration } from "./generation";

export type Kind="full"|"progress";
export type Header={format:"LeveliaBackup";version:1;kind:Kind;at:number;account:string;library:string;
  engine:string;policy:number;fingerprint:string;cards:number;media:number;events:number;changes:number};
export type Row={id:string;value:Tables[Table]};
export const account=(owner:string)=>owner==="guest"?Promise.resolve("guest"):digest(encode("Levelia/"+owner));
export const metadata=(db:Library)=>db.run(false,async(_,m)=>({...m}));
export const allowed=(key:string)=>/^(settings:|head:|no-new:|walkthrough$)/.test(key);
export function flags(c:Card){
  const {id,note,slot,deleted,omitted,suspended,buried,autoBurial,favorite,flagged}=c;
  return {id,note,slot,deleted,omitted,suspended,buried,autoBurial,favorite,flagged};
}

// Remap only structural identifiers. User-authored text, source IDs and pack names stay literal.
const identifiers=new Set(["id","note","cardId","eventId","original","parentRevision","autoBurial","libraryId","last","pending"]);
export function translate(row:Row,table:Table,from:string,to:string):Row{
  const prefix="fc1/"+encodeURIComponent(from)+"/";
  const id=(s:string)=>s.startsWith(prefix)?"fc1/"+encodeURIComponent(to)+"/"+s.slice(prefix.length):s;
  let key=row.id;
  if(["notes","cards","membership","references","progress","events","changes"].includes(table))key=id(key);
  if(table==="preferences" && key.startsWith("head:"))return {id:"head:"+id(row.id.slice(5)),value:id(String(row.value))};
  if(table==="preferences"||table==="references"||table==="membership")return {id:key,value:row.value};
  const value=JSON.parse(JSON.stringify(row.value,(k,v)=>{
    if(k==="owner" && table==="sessions")return to;
    if(k==="targets"||k==="admitted")return v.map(id);
    if(identifiers.has(k) && typeof v==="string")return id(v);
    return v;
  }));
  return {id:key,value};
}
export async function* pages<K extends Table>(db:Library,table:K,gen:string){
  let after="";
  for(;;){
    const rows=await db.run(false,r=>r.page(table,after,table==="media"?1:64),gen);
    if(!rows.length)return;
    yield rows;
    after=rows[rows.length-1].id;
  }
}
export async function inventory(db:Library,gen:string){
  let fingerprint="",cards=0,media=0,events=0,changes=0;
  for(const table of ["notes","cards","media","events","changes"] as const){
    for await(const page of pages(db,table,gen)){
      if(table==="media"){media+=page.length;continue;}
      if(table==="events"){events+=page.length;continue;}
      if(table==="changes"){changes+=page.length;continue;}
      if(table==="cards")cards+=page.length;
      const body=page.map(row=>{
        const portable=translate(row,table,db.owner,"archive");
        if(table==="cards"){
          const {id,note,slot,pack,originalDeck,ordinal}=portable.value as Card;
          return {id,note,slot,pack,originalDeck,ordinal};
        }
        const note=portable.value as Tables["notes"];
        return {...note,revision:undefined,edited:undefined,deleted:undefined};
      });
      fingerprint=await digest(encode(fingerprint+JSON.stringify(body)));
    }
  }
  return {fingerprint,cards,media,events,changes};
}
export async function inspect(db:Library,kind:Kind){
  const m=await metadata(db);
  await validateGeneration(db,m.generation);
  if(kind==="full")for await(const page of pages(db,"media",m.generation)){
    const {file}=page[0].value;
    requireValid(file.size<=32*1024*1024,"attachment exceeds 32 MiB");
  }
  const state=initialSchedule(Date.now());
  const header:Header={format:"LeveliaBackup",version:1,kind,at:Date.now(),account:await account(db.owner),
    library:m.libraryId.split("/").at(-1)!,engine:state.engine,policy:state.policyVersion,...await inventory(db,m.generation)};
  requireValid((await metadata(db)).revision===m.revision,"stale");
  return {header,revision:m.revision,generation:m.generation};
}
export type Snapshot=Awaited<ReturnType<typeof inspect>>;

async function* frames(db:Library,snapshot:Snapshot):AsyncGenerator<Frame>{
  const {header,generation}=snapshot;
  yield {header};
  const devices=new Map<string,string>();
  for(const table of tables){
    if(table==="cache" || (header.kind==="progress" && ["media","references","membership"].includes(table)))continue;
    for await(const page of pages(db,table,generation)){
      if(table==="media"){
        const {id,value}=page[0],{refs,file}=value as Tables["media"];
        const bytes=new Uint8Array(await file.arrayBuffer());
        requireValid(await digest(bytes)===id,"media checksum");
        yield {header:{table,id,refs,type:file.type},bytes};
        continue;
      }
      const rows:Row[]=[];
      for(const row of page){
        if(table==="preferences" && !allowed(row.id))continue;
        const item=translate(row,table,db.owner,"archive");
        if(table==="notes" && header.kind==="progress"){
          const {id,source,deleted}=item.value as Tables["notes"];
          item.value={id,source,deleted} as Tables["notes"];
        }
        if(table==="cards" && header.kind==="progress")item.value=flags(item.value as Card) as Card;
        if(table==="events"){
          const e=item.value as Tables["events"];
          if(!devices.has(e.deviceId))devices.set(e.deviceId,"history-"+devices.size);
          e.deviceId=devices.get(e.deviceId)!;
          if(e.attempt)delete e.attempt.unit;
        }
        rows.push(item);
      }
      if(rows.length)yield {header:{table,rows}};
    }
  }
  requireValid((await metadata(db)).revision===snapshot.revision,"stale");
}

export async function saveBackup(db:Library,snapshot:Snapshot,writer:BackupWriter){
  let finished=false;
  async function* data(){
    yield* packFrames(frames(db,snapshot));
    finished=true;
  }
  await writer.write(data());
  requireValid(finished,"incomplete save");
  await db.run(true,async(r,m)=>{
    requireValid(m.revision===snapshot.revision,"stale");
    const at=Date.now(),kind=snapshot.header.kind;
    await r.clearMarkers("dirty-grade:");
    if(kind==="full")await r.clearMarkers("dirty-card:");
    m.receipt={at,kind,fullAt:kind==="full"?at:m.receipt?.fullAt??(m.receipt?.kind==="full"?m.receipt.at:undefined),revision:m.revision+1,fullFingerprint:kind==="full"?snapshot.header.fingerprint:m.receipt?.fullFingerprint};
    await r.put("preferences","lastExport",new Date(at).toISOString());
  });
}
