import type { BackupReader,Card,Note } from "./content";
import type { Library } from "./library";
import { tables,type Table,type Tables } from "./database";
import { assertOwner,localId,sourceKey } from "./identity";
import { initialSchedule } from "./engine";
import { unpackFrames } from "./archive";
import { account,allowed,flags,inventory,metadata,pages,translate,type Header,type Row } from "./backup";
import { digest,requireValid } from "./sources";
import { validateGeneration } from "./generation";
import { generate } from "./content";

function compatible(header:Header){
  const state=initialSchedule(Date.now());
  requireValid(header.format==="LeveliaBackup" && header.version===1 && ["full","progress"].includes(header.kind)
    && header.engine===state.engine && header.policy===state.policyVersion && Number.isFinite(header.at)
    && typeof header.library==="string" && header.library.length>0,"version");
}

function checkRow(db:Library,table:Table,{id,value}:Row){
  requireValid(typeof id==="string" && id && value!==undefined,"record");
  if(table==="preferences"){
    requireValid(allowed(id) && typeof value==="string","setting");
    if(id.startsWith("settings:")){
      const s=JSON.parse(value);
      requireValid(["quick","balanced","memorization"].includes(s.preset) &&
        ["reviews-first","interleave","new-first"].includes(s.order) &&
        [s.auto,s.timer,s.siblings].every(v=>typeof v==="boolean"),"settings");
    }
  }
  if(table==="notes"||table==="cards"){
    assertOwner(db.owner,table==="notes"?"note":"card",id);
    requireValid((value as Note).id===id,"identity");
    if(table==="notes")generate(value as Note);
  }
  if(table==="progress"){
    assertOwner(db.owner,"card",id);
    const s=value as Tables["progress"];
    requireValid([0,1,2,3].includes(s.memory.state) && Number.isFinite(s.memory.dueAt) &&
      /^\d{4}-\d{2}-\d{2}$/.test(s.dueDay),"schedule");
  }
  if(table==="events"){
    assertOwner(db.owner,"event",id);
    const event=value as Tables["events"];
    requireValid(event.eventId===id && Number.isFinite(event.at) &&
      (event.kind==="undo" || (event.kind==="grade" && [1,2,3,4].includes(event.rating))),"event");
    if(event.attempt)delete event.attempt.unit;
  }
  if(table==="sessions"){
    const s=value as Tables["sessions"];
    requireValid(s.scope.owner===db.owner && Array.isArray(s.admitted) && s.admitted.length<=20,"session");
    s.token=crypto.randomUUID();
  }
}

export async function prepareRestore(db:Library,reader:BackupReader){
  const m=await metadata(db),gen=crypto.randomUUID();
  const current=await inventory(db,m.generation);
  let header:Header|undefined,hash="",matched=0,missing=0,ambiguous=0;
  let conflict=false;
  try{
    for await(const frame of unpackFrames(reader,result=>{hash=result;})){
      if(!header){
        header=frame.header as Header;
        compatible(header);
        requireValid(!frame.bytes.length && (header.account==="guest"||header.account===await account(db.owner)),"account");
        if(header.kind==="progress"){
          conflict=header.fingerprint!==current.fingerprint || header.library!==m.libraryId.split("/").at(-1);
          // Reuse local blobs and membership. No media is read from a progress file.
          if(!conflict)for(const table of ["media","membership","references"] as const){
            for await(const rows of pages(db,table,m.generation)){
              await db.run(true,async r=>{for(const row of rows)await r.put(table,row.id,row.value);},gen);
            }
          }
        }
        continue;
      }
      const {table,rows,id,type,refs}=frame.header as {table:Table;rows:Row[];id:string;type:string;refs:number};
      const progress=header.kind==="progress";
      requireValid(tables.includes(table) && table!=="cache" &&
        !(progress && ["media","membership","references"].includes(table)),"table");
      if(table==="media"){
        requireValid(/^(image\/(png|jpeg|webp|gif|avif)|audio\/[\w.+-]+)$/.test(type) &&
          await digest(frame.bytes)===id && refs>0,"media");
        await db.run(true,async r=>{
          requireValid(!await r.get("media",id),"duplicate");
          await r.put("media",id,{refs,file:new Blob([frame.bytes],{type})});
        },gen);
        continue;
      }
      requireValid(Array.isArray(rows) && rows.length<=64 && !frame.bytes.length,"rows");
      const items=rows.map(row=>translate(row,table,"archive",db.owner));
      if(table==="cards" || (progress && table==="notes")){
        await db.run(false,async r=>{
          for(const item of items){
            if(table==="cards"){
              const old=await r.get("cards",item.id),card=item.value as Card;
              if(!old)missing++;
              else if(old.note!==card.note || old.slot!==card.slot)ambiguous++;
              else matched++;
              if(progress && old)item.value={...old,...flags(card)};
            }else{
              const old=await r.get("notes",item.id),note=item.value as Note;
              if(!old || JSON.stringify(old.source)!==JSON.stringify(note.source))conflict=true;
              else item.value={...old,deleted:note.deleted};
            }
          }
        },m.generation);
      }
      if(conflict)continue;
      await db.run(true,async r=>{
        for(const item of items){
          checkRow(db,table,item);
          requireValid(await r.get(table,item.id)===undefined,"duplicate");
          const source=table==="notes" && (item.value as Note).source;
          await r.put<Table>(table,item.id,item.value,source?sourceKey(source):undefined);
        }
      },gen);
    }
    requireValid(header && hash,"incomplete");
    const h=header;
    conflict ||= ambiguous>0 || (h.kind==="progress" && (missing>0||matched!==current.cards));
    if(!conflict){
      const actual=await inventory(db,gen);
      requireValid(Object.keys(actual).every(k=>actual[k as keyof typeof actual]===h[k as keyof typeof actual]),"inventory");
      await validateGeneration(db,gen);
      for await(const page of pages(db,"events",gen)){
        await db.run(false,async r=>{
          for(const {value:e} of page)if(e.kind==="undo"){
            const original=await r.get("events",e.original);
            requireValid(original?.kind==="grade" && original.cardId===e.cardId && original.attempt?.reversed,"undo");
          }
        },gen);
      }
    }
    requireValid((await metadata(db)).revision===m.revision,"stale");
    const repeated=m.applied?.hash===hash && m.applied.revision===m.revision;
    if(conflict||repeated)await db.discard(gen);
    let cancelled=false;
    return {header:h,hash,matched,missing,ambiguous,conflict,repeated,current,revision:m.revision,
      cancel:()=>{cancelled=true;return db.discard(gen);},
      async apply(owner:string){
        requireValid(!cancelled && owner===db.owner && !conflict,"confirmation");
        if(repeated)return;
        await db.run(true,async(_,meta)=>{
          requireValid(meta.revision===m.revision,"stale");
          meta.recovery={generation:m.generation,libraryId:m.libraryId};
          meta.generation=gen;
          meta.libraryId=localId(db.owner,"library",decodeURIComponent(h.library));
          delete meta.receipt;
          meta.applied={hash,revision:meta.revision+1};
        });
      }};
  }catch(error){
    await db.discard(gen).catch(()=>{});
    throw error;
  }
}

export function rollback(db:Library,revision:number){
  return db.run(true,async(_,m)=>{
    requireValid(m.recovery && m.revision===revision,"stale");
    const old=m.recovery;
    m.recovery={generation:m.generation,libraryId:m.libraryId};
    m.generation=old.generation;m.libraryId=old.libraryId;
    delete m.receipt;
    delete m.applied;
  });
}
