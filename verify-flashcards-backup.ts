import {verifyRemote} from "./verify-flashcards-remote";
import { backupStatus,reason,day } from "./src/lib/flashcards/reminders";
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import BackupPanel from "./src/components/flashcards/BackupPanel";
import { documentMethods,LocalFileBackup,type Documents } from "./src/lib/flashcards/local-file";
import { packedSize } from "./src/lib/flashcards/archive";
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
async function providerTests(){
  const chunks:string[]=[];
  let finished=0;
  const native:Documents={
    async choose(){return {ticket:"test"};},
    async read(){return {data:chunks.shift()??""};},
    async write({data}){check(data.length<=65536,"bridge block");chunks.push(data);},
    async finish(){finished++;}
  };
  const plugin=new Proxy(native,{get(target,key){
    if(key==="then")throw Error("Capacitor proxy treated as promise");
    return Reflect.get(target,key);
  }});
  const bridge=await Promise.resolve(documentMethods(plugin));
  const file=new LocalFileBackup({native:bridge});
  async function* bytes(){yield new Uint8Array(130000).fill(23);}
  await file.write(bytes());
  let length=0;
  for await(const block of file.read()){check(block.every(b=>b===23),"bridge data");length+=block.length;}
  check(length===130000 && finished===2,"sequential SAF");
  for(const message of ["cancelled","picker unavailable"]){
    const provider=new LocalFileBackup({native:{...native,choose:async()=>{throw Error(message);}}});
    await rejects(()=>provider.write(bytes()));
    await rejects(()=>provider.read().next());
  }
  await rejects(()=>new LocalFileBackup({native:{...native,read:async()=>{throw Error("revoked");}}}).read().next());
  check(finished===3,"closed on revoked grant");
  const cap=16*1024**3;
  check(packedSize(cap-82,500000,2,0)===cap-72,"exact archive boundary");
  await rejects(async()=>packedSize(cap-82,500000,2,1));
  await rejects(async()=>packedSize(0,500001,2,0));
  await rejects(async()=>packedSize(0,1,2,32*1024**2+1));
  let writes=0,closes=0;
  const broken=new LocalFileBackup({native:{...native,
    async write(){if(++writes===2)throw Error("disk full");},
    async read(){throw Error("read failed");},
    async finish(){closes++;throw Error("closed");}
  }});
  check(await broken.write(bytes()).catch(e=>e.message)==="disk full" && writes===2,"partial write");
  check(await broken.read().next().catch(e=>e.message)==="read failed" && closes===2,"original error");
  await rejects(()=>broken.write(bytes()));
  check(closes===3,"close failure");
  const web:Uint8Array[]=[];
  await new LocalFileBackup({picker:async()=>({createWritable:async()=>new WritableStream({write(b){web.push(b);}})})}).write(bytes());
  check(web[0].length===130000,"web stream");
  const reader=new LocalFileBackup({files:[new File(["2"],"test-00002.lvbackup"),new File(["1"],"test-00001.lvbackup")]});
  const parts=await Array.fromAsync(reader.read());
  check(parts.length===2 && parts[0][0]===49,"ordered files");
}
async function panel(owner:string,ar:boolean){
  const target=document.createElement("div");
  document.body.append(target);
  const root=createRoot(target);
  const old=Object.getOwnPropertyDescriptor(window,"showSaveFilePicker");
  const chunks:Uint8Array<ArrayBuffer>[]=[];
  Object.defineProperty(window,"showSaveFilePicker",{configurable:true,value:async()=>({
    createWritable:async()=>new WritableStream<Uint8Array>({write(b){chunks.push(b.slice());}})
  })});
  const button=(s:string)=>[...target.querySelectorAll("button")].find(b=>b.textContent===s);
  async function wait(test:()=>unknown){
    for(let i=0;i<600;i++){if(test())return;await new Promise(r=>setTimeout(r,10));}
    throw Error("panel "+target.innerText.slice(-200));
  }
  async function click(s:string){await wait(()=>button(s));button(s)!.click();}
  try{
    root.render(createElement(BackupPanel,{ar,owner}));
    await wait(()=>target.querySelector("button[aria-haspopup]"));
    const help=target.querySelector<HTMLButtonElement>("button[aria-haspopup]")!;
    check(help.getAttribute("aria-label")?.includes(ar?"النسخة":"Backup"),"help label");
    help.click();
    const dialog=target.querySelector("dialog")!;
    dialog.dispatchEvent(new Event("cancel",{cancelable:true}));
    await wait(()=>document.activeElement===help);
    await click(ar?"نسخة المكتبة الكاملة":"Full library backup");
    await click(ar?"اختار مكان الحفظ أو نزّل الملف":"Choose save location or download");
    await wait(()=>target.querySelector("input[type=file]"));
    check(chunks.length>0,"export UI");
    const input=target.querySelector("input")!;
    Object.defineProperty(input,"files",{value:[new File(chunks,"test.lvbackup")]});
    input.dispatchEvent(new Event("change",{bubbles:true}));
    await wait(()=>button(ar?"استعادة للضيف":"Restore for guest"));
    await click(ar?"رجوع":"Back");
    await wait(()=>target.querySelector("input[type=file]"));
  }finally{
    root.unmount();target.remove();
    if(old)Object.defineProperty(window,"showSaveFilePicker",old);
    else Reflect.deleteProperty(window,"showSaveFilePicker");
  }
}
export async function verifyBackup(){
  await providerTests();
  // Simulate separate browser profiles in the disposable test origin only.
  const open=indexedDB.open.bind(indexedDB);
  let profile="A";
  indexedDB.open=(name,v)=>open(name+"-backup-"+profile,v);
  try{
    profile="remote";await verifyRemote();profile="A";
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
    const fresh=await backupStatus(a);
    check(fresh.cards===2&&fresh.reviews===1&&!fresh.full,"first backup");
    check(reason(2,1,2,Infinity,false)==="first"&&reason(100,0,100,0,false)==="import"&&
      reason(0,50,1,0,false)==="activity"&&reason(0,0,1,14*day,false)==="age"&&
      reason(0,0,1,0,true)==="storage"&&!reason(0,0,1,0,false),"reminder thresholds");
    await rejects(async()=>saveBackup(a,await inspect(a,"full"),{async write(bytes){for await(const chunk of bytes)if(chunk.length)throw Error("interrupted");}}));
    check(!(await backupStatus(a)).full&&await schedules(a)===original,"failed export preserves library");
    const full=await save(a,"full");
    const clean=await backupStatus(a);
    check(!clean.cards&&!clean.reviews&&clean.full,"full receipt");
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
    check((await backupStatus(b)).reviews===1,"undo marker");
    const progress=await save(b,"progress");
    check(!(await backupStatus(b)).full,"progress cannot cover media");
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
    await panel(a.owner,false);await panel(a.owner,true);
    a.close();b.close();other.close();dest.close();
  }finally{indexedDB.open=open;}
}
