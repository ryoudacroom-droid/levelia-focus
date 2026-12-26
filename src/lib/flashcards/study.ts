import { State, Rating, studyDay, type Grade, type Preset } from "./engine";
import { grade, undo } from "./history";
import { localId, type Id } from "./identity";
import { buildQueue, requestBatch, burySiblings, type QueueCard, type Batch, type Order } from "./queue";
import type { Card } from "./content";
import type { Library } from "./library";
import type { Records } from "./database";

export type Settings = { preset:Preset; order:Order; siblings:boolean; timer:boolean; auto:boolean };
export const defaults:Settings = { preset:"balanced",order:"reviews-first",siblings:false,timer:false,auto:false };
export type Times = { recall:number; total:number };
export type Attempt = Times & {
  pack:string; automatic:boolean; reading:number; reversed?:boolean;
  burials:{ id:string; previous?:string }[]; unit?:string; delivered?:boolean;
};
export type Session = Batch & {
  token:string; touched:number; last?:Id<"event">; pending?:Id<"card">;
  pausedPrompt?:Times & { cardId:string; revealed:boolean };
};
const settingKey = (pack?:string) => "settings:" + JSON.stringify(pack ?? null);
export async function settings(r:Records, pack?:string) {
  const base = await r.get("preferences",settingKey());
  const override = pack && await r.get("preferences",settingKey(pack));
  return { value:JSON.parse(override || base || JSON.stringify(defaults)) as Settings, override:!!override };
}
export function configure(db:Library,pack:string | undefined,value?:Settings) {
  return db.run(true,async r=>{
    if (value) await r.put("preferences",settingKey(pack),JSON.stringify({...value,auto:value.timer && value.auto}));
    else await r.remove("preferences",settingKey(pack));
  });
}

function asQueue(owner:string,libraryId:Id<"library">,card:Card,schedule:QueueCard["schedule"]):QueueCard {
  return { owner,libraryId,cardId:card.id,noteId:card.note,packId:card.pack,topics:[],schedule,
    history:[],trashed:!!(card.deleted||card.omitted),suspended:card.suspended,buriedOn:card.buried };
}
async function loadCards(r:Records,owner:string,libraryId:Id<"library">,cards:Card[]) {
  const schedules=await Promise.all(cards.map(c=>r.get("progress",c.id)));
  return cards.map((card,i)=>{
    const state=schedules[i];
    if(!state) throw Error("missing progress");
    return asQueue(owner,libraryId,card,state);
  });
}

export type StudyView = Awaited<ReturnType<typeof study>>;
export function study(db:Library,pack:string,action:"start"|"more"|"refresh"="refresh",at=Date.now()) {
  return db.run(action!=="refresh",async (r,meta)=>{
    const scope={owner:db.owner,libraryId:meta.libraryId,packId:pack};
    const raw=(await r.index("cards","pack",pack)).map(c=>c.value as Card);
    const cards=await loadCards(r,db.owner,meta.libraryId,raw);
    if(await r.get("preferences","no-new:"+pack)){
      for(const card of cards)if(card.schedule.memory.state===State.New)card.suspended=true;
    }
    let session=await r.get("sessions",pack);
    if(!session || action==="more"){
      if(action==="refresh")throw Error("missing batch");
      if(session && (session.pending || !buildQueue(cards,scope,at,session).canAdd))throw Error("stale");
      session={...requestBatch(cards,scope,at),token:crypto.randomUUID(),touched:at};
    }
    if(action!=="refresh"){
      session.touched=at;
      await r.put("sessions",pack,session);
    }
    const {value:options}=await settings(r,pack);
    const queue=buildQueue(cards,scope,at,session,options.order);
    const current=session.pending ? cards.find(c=>c.cardId===session.pending) : queue.entries[0];
    const card=raw.find(c=>c.id===current?.cardId);
    const note=card && await r.get("notes",card.note);
    const files:Blob[]=[];
    for(const id of note?.media ?? []){
      const item=await r.get("media",id);
      if(!item) throw Error("media");
      files.push(item.file);
    }
    const counts=[0,0,0];
    for(const entry of queue.entries) counts[category(entry.schedule.memory.state)]++;
    const previous=session.last && await r.get("events",session.last);
    return {pack,session,options,counts,card,files,schedule:current?.schedule,explanation:note?.explanation,
      noteRevision:note?.revision,status:queue.status,nextAt:queue.nextAt,canAdd:queue.canAdd,
      waiting:cards.filter(c=>!c.trashed && !c.suspended && (!c.buriedOn || c.buriedOn<studyDay(at)) &&
        c.schedule.activePreset && c.schedule.memory.dueAt>at && studyDay(c.schedule.memory.dueAt)===studyDay(at)).length,
      walkthrough:!await r.get("preferences","walkthrough"),reading:previous?.attempt?.reading ?? 0,
      hint:previous?.kind==="grade" && previous.difficultHint };
  });
}
export function category(state:number){return state===State.Relearning?1:state;}

// IndexedDB serializes writers. Both an old tab and a repeated tap carry a spent token.
export type Command = {kind:"grade";rating:Grade;times:Times;automatic?:boolean} |
  {kind:"undo"|"next"|"reading";reading?:number};
export async function commitStudy(db:Library,view:StudyView,command:Command,at=Date.now()){
  let unit:string|undefined;
  if(command.kind==="grade" && !command.automatic && view.card){
    const text=JSON.stringify([view.card.question.trim(),view.card.answer.trim()]);
    const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text));
    unit="fc:"+Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,"0")).join("");
  }
  return db.run(true,async (r,meta)=>{
    const {pack}=view;
    const session=await r.get("sessions",pack);
    if(!session || session.token!==view.session.token)throw Error("stale");
    const previous=session.last && await r.get("events",session.last);
    if(session.pending && previous?.attempt && command.kind!=="grade"){
      const extra=Math.max(0,(command.reading??0)-previous.attempt.reading);
      previous.attempt.total+=extra;
      previous.attempt.reading+=extra;
      await r.put("events",previous.eventId,previous);
    }
    if(command.kind==="next" || command.kind==="reading"){
      if(!session.pending)throw Error("stale");
      if(command.kind==="reading")return;
      delete session.pending;
    }else{
      const id=command.kind==="undo"?previous?.cardId:view.card?.id;
      const card=id && await r.get("cards",id);
      if(!card || !id || card.pack!==pack)throw Error("stale");
      const [target]=await loadCards(r,db.owner,meta.libraryId,[card]);
      const head=await r.get("preferences","head:"+id);
      const last=head ? await r.get("events",head) : undefined;
      target.history=last?[last]:[];
      const sequence=Number(await r.get("preferences","sequence")??0)+1;
      const deviceId=await r.get("preferences","device")??crypto.randomUUID();
      const stamp={eventId:localId(db.owner,"event"),deviceId,sequence,at,parentRevision:last?.eventId??null};
      let result:QueueCard;
      let attempt:Attempt | undefined;
      if(command.kind==="grade"){
        if(session.pending || target.trashed || target.suspended || (card.buried && card.buried>=studyDay(at)) ||
          (await r.get("notes",card.note))?.revision!==view.noteRevision ||
          JSON.stringify(target.schedule)!==JSON.stringify(view.schedule))throw Error("stale");
        const automatic=!!command.automatic;
        if(automatic && (!view.options.timer || !view.options.auto || command.rating!==Rating.Again))throw Error("timer");
        result=grade(target,stamp,command.rating,view.options.preset);
        await r.put("preferences","dirty-grade:"+stamp.eventId,"1");
        // Keep the original effort digest across edits and retry loops. Event IDs
        // still control delivery and undo. Focus Timer alone writes focus minutes.
        if(unit){
          const key="effort:"+id;
          const known=await r.get("preferences",key);
          if(known)unit=known;
          else await r.put("preferences",key,unit);
        }
        attempt={...command.times,pack,automatic,reading:0,burials:[],unit};
        if(view.options.siblings){
          const siblings=(await r.index("cards","note",card.note)).map(s=>s.value as Card);
          const before=await loadCards(r,db.owner,meta.libraryId,siblings);
          const after=burySiblings(before,result,at,true);
          for(const [i,sibling] of siblings.entries()){
            if(before[i]===after[i])continue;
            attempt.burials.push({id:sibling.id,previous:sibling.buried});
            await r.put("cards",sibling.id,{...sibling,buried:after[i].buriedOn??undefined,autoBurial:stamp.eventId});
          }
        }
        session.last=stamp.eventId;
        if(automatic)session.pending=id;
      }else{
        if(previous?.kind!=="grade" || previous.eventId!==head || !previous.attempt || previous.attempt.delivered ||
          JSON.stringify(target.schedule)!==JSON.stringify(previous.after))throw Error("stale");
        result=undo(target,stamp,previous.eventId);
        for(const {id:key,previous:buried} of previous.attempt.burials){
          const sibling=await r.get("cards",key);
          if(sibling?.autoBurial===previous.eventId)await r.put("cards",key,{...sibling,buried,autoBurial:undefined});
        }
        await r.remove("preferences","dirty-grade:"+previous.eventId);
        previous.attempt.reversed=true;
        await r.put("events",previous.eventId,previous);
        delete session.last;
        delete session.pending;
      }
      const event=result.history[result.history.length-1];
      await r.put("events",stamp.eventId,{...event,attempt});
      await r.put("preferences","device",deviceId);
      await r.put("preferences","sequence",String(sequence));
      await r.put("preferences","head:"+id,stamp.eventId);
      await r.put("progress",id,result.schedule);
      const affected=attempt?.burials ?? previous?.attempt?.burials ?? [];
      await r.put("changes",stamp.eventId,{id:stamp.eventId,operation:event.kind,
        targets:[id,stamp.eventId,...affected.map(b=>b.id)],at});
    }
    delete session.pausedPrompt;
    session.token=crypto.randomUUID();
    session.touched=at;
    await r.put("sessions",pack,session);
  });
}

export function savePrompt(db:Library,v:StudyView,times:Times,revealed:boolean){
  if(v.session.pending)return commitStudy(db,v,{kind:"reading",reading:v.reading+times.total});
  return db.run(true,async r=>{
    const session=await r.get("sessions",v.pack);
    if(!session || session.token!==v.session.token || !v.card)return;
    session.pausedPrompt={...times,cardId:v.card.id,revealed};
    await r.put("sessions",v.pack,session);
  });
}

// Only sealed grades leave the undo window. The game registry deduplicates retries by digest.
export async function checkpoint(db:Library,pack:string,deliver:(hashes:string[])=>void,finishToken?:string){
  if(finishToken)await db.run(true,async r=>{
    const session=await r.get("sessions",pack);
    if(!session || session.token!==finishToken || session.pending)throw Error("stale");
    delete session.last;
    session.token=crypto.randomUUID();
    await r.put("sessions",pack,session);
  });
  const pending=await db.run(false,async r=>{
    const last=(await r.get("sessions",pack))?.last;
    const items:{id:string;unit:string}[]=[];
    let after="";
    for(;;){
      const page=await r.page("events",after);
      if(!page.length)return items;
      for(const {id,value:{attempt:a}} of page){
        after=id;
        if(id!==last && a?.pack===pack && !a.automatic && a.unit && !a.reversed && !a.delivered)items.push({id,unit:a.unit});
      }
    }
  });
  if(!pending.length)return;
  await db.run(true,async r=>{
    const hashes=new Set<string>();
    for(const {id,unit} of pending){
      const event=await r.get("events",id);
      if(!event?.attempt || event.attempt.automatic || event.attempt.reversed || event.attempt.delivered || event.attempt.unit!==unit)continue;
      hashes.add(unit);
      event.attempt.delivered=true;
      await r.put("events",id,event);
    }
    if(hashes.size)deliver([...hashes]);
  });
}
