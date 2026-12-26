import { Library } from "./src/lib/flashcards/library";
import { inspect,metadata,saveBackup,type Kind } from "./src/lib/flashcards/backup";
import { prepareRestore,rollback } from "./src/lib/flashcards/recover";
import { attachment } from "./src/lib/flashcards/content";
import { Rating } from "./src/lib/flashcards/engine";
import { study,commitStudy,checkpoint } from "./src/lib/flashcards/study";

function check(ok:unknown,name:string){if(!ok)throw Error(name);}
async function rejects(fn:()=>Promise<unknown>){
  try{await fn();}catch{return;}
  throw Error("expected failure");
}
const all={pack:"",filter:"all",text:""} as const;
async function save(db:Library,kind:Kind){
  const chunks:Uint8Array[]=[];
  await saveBackup(db,await inspect(db,kind),{async write(stream){for await(const b of stream)chunks.push(b);}});
  return {chunks,async *read(){for(const b of chunks)for(let i=0;i<b.length;i+=137)yield b.subarray(i,i+137);}};
}
export async function verifyBackup(){
  // Simulate separate browser profiles in the disposable test origin only.
  const open=indexedDB.open.bind(indexedDB);
  let profile="A";
  indexedDB.open=(name,v)=>open(name+"-backup-"+profile,v);
  try{
    const a=new Library("guest"),pack="Test";
    const asset=await attachment(new Blob(["LOCAL_MEDIA"],{type:"audio/wav"}));
    const draft={kind:"reverse" as const,pack,front:"PRIVATE_QUESTION",back:"PRIVATE_ANSWER",tags:["review"],media:[asset.id]};
    await a.save(draft,new Map([[asset.id,asset.file]]));
    const before=await a.browse(all,0,2);
    await a.act([before.rows[0].card.id],"favorite");
    const now=Date.now();
    const grade={kind:"grade",rating:Rating.Good,times:{recall:1000,total:2000}} as const;
    await commitStudy(a,await study(a,pack,"start",now),grade,now);
    const schedules=async(db:Library)=>JSON.stringify((await db.browse(all,0,3)).rows.map(r=>[r.card.id,r.schedule,r.card.favorite]));
    const original=await schedules(a);
    const device=await a.run(false,r=>r.get("preferences","device"));
    const full=await save(a,"full");
    check(!new TextDecoder().decode(Uint8Array.from(full.chunks.flatMap(b=>[...b]))).includes(device!),"device leak");
    profile="B";
    const b=new Library("guest");
    const reader=await prepareRestore(b,full);
    await rejects(()=>reader.apply("wrong"));
    await reader.apply(b.owner);
    check(await schedules(b)===original && (await b.usage()).media===asset.file.size,"full restore");
    const later=now+700000;
    await commitStudy(b,await study(b,pack,"refresh",later),grade,later);
    await commitStudy(b,await study(b,pack,"refresh",later),{kind:"undo"},later+1);
    await commitStudy(b,await study(b,pack,"refresh",later+2),{...grade,rating:Rating.Easy},later+2);
    const expected=await schedules(b);
    const progress=await save(b,"progress");
    const text=new TextDecoder().decode(Uint8Array.from(progress.chunks.flatMap(b=>[...b])));
    check(!/PRIVATE_|LOCAL_MEDIA/.test(text),"progress leaked content");
    profile="A";
    for(let i=0;i<2;i++){
      const plan=await prepareRestore(a,progress);
      check(plan.matched===2 && !plan.conflict && plan.repeated===(i===1),"matching");
      await plan.apply(a.owner);
      check(await schedules(a)===expected && (await a.usage()).media===asset.file.size,"progress");
    }
    await checkpoint(a,pack,()=>{throw Error("historical payout");});
    await rollback(a,(await metadata(a)).revision);
    check(await schedules(a)===original,"rollback");
    await rejects(()=>prepareRestore(a,{async *read(){yield* full.chunks.slice(0,-1);}}));
    const corrupted=full.chunks.map(v=>v.slice());
    corrupted[corrupted.length-1][0]^=1;
    await rejects(()=>prepareRestore(a,{async *read(){yield* corrupted;}}));
    const revision=(await metadata(a)).revision;
    await rejects(async()=>saveBackup(a,await inspect(a,"full"),{async write(data){for await(const chunk of data)if(chunk.length)throw Error("interrupted");}}));
    check((await metadata(a)).revision===revision,"false receipt");
    const old=IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put=function(){throw new DOMException("test","QuotaExceededError");};
    try{await rejects(()=>prepareRestore(a,full));}finally{IDBObjectStore.prototype.put=old;}
    check(await schedules(a)===original,"failed staging");
    const dest=new Library("account-b");
    const transfer=await prepareRestore(dest,full);
    await transfer.apply(dest.owner);
    check((await dest.browse(all,0,2)).rows.every(r=>r.card.id.startsWith("fc1/account-b/")),"guest transfer");
    await rejects(async()=>prepareRestore(a,await save(dest,"full")));
    const other=new Library("different");
    await other.save({...draft,media:[]},new Map());
    const wrong=await prepareRestore(other,progress);
    check(wrong.conflict && wrong.missing===2,"wrong edition");
    await rejects(()=>wrong.apply(other.owner));
    const stale=await prepareRestore(a,full);
    await a.act([before.rows[1].card.id],"flagged");
    await rejects(()=>stale.apply(a.owner));await stale.cancel();
    a.close();b.close();other.close();dest.close();
  }finally{indexedDB.open=open;}
}
