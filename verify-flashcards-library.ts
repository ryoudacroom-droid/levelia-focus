import { upgrade } from "./verify-flashcards-activity";
import { Library } from "./src/lib/flashcards/library";
import { attachment, generate, type BackupReader, type BackupWriter, type Draft, type Query } from "./src/lib/flashcards/content";
import { createRoot } from "react-dom/client";
import { createElement } from "react";
import LibraryView from "./src/components/flashcards/LibraryView";
import { restore } from "./src/lib/flashcards/generation";
import { rollback } from "./src/lib/flashcards/recover";
import { deckPath } from "./src/components/flashcards/DeckTree";
import { tables } from "./src/lib/flashcards/database";

function check(ok:unknown, name:string) {
  if(!ok) throw Error(name);
}
async function rejects(fn:()=>Promise<unknown>) {
  try {await fn();} catch {return;}
  throw Error("Expected failure");
}
async function waitFor(test:()=>boolean) {
  for(let i=0;i<300;i++){
    if(test())return;
    await new Promise(resolve=>setTimeout(resolve,10));
  }
  throw Error("UI timeout "+document.body.innerText.slice(0,120));
}

export async function verifyLibrary(){
  await upgrade();
  check(deckPath("Internal Medicine::Allam Clinical\u001f05 Neurology›09").join("/")===
    "Internal Medicine/Allam Clinical/05 Neurology/09","mixed Anki paths");
  const bytes:number[]=[];
  const reader:BackupReader={async *read(){yield Uint8Array.of(1);yield Uint8Array.of(2,3);}};
  const writer:BackupWriter={async write(stream){for await(const chunk of stream)bytes.push(...chunk);}};
  await writer.write(reader.read());
  check(bytes.join()==="1,2,3","stream");

  const db=new Library("guest"), other=new Library("synthetic");
  const q:Query={filter:"all",pack:"",text:""};
  const {id,file}=await attachment(new Blob(["test"],{type:"audio/mpeg"}));
  const files=new Map([[id,file]]);
  const draft:Draft={kind:"reverse",front:"Hello",back:"أَهلاً",pack:"Study",tags:["Test"],media:[id]};
  const note=await db.save(draft,files);
  const first=await db.browse(q,0,10);
  const ids=first.rows.map(r=>r.card.id);
  check(first.total===2 && !(await other.browse(q,0,1)).total,"owner");
  check((await db.browse({...q,text:"اهلا"},0,10)).total===2,"Arabic");
  check((await db.browse({...q,text:"TEST"},0,10)).total===2,"English");
  await db.save({...draft,front:"New question"},files,note);
  await rejects(()=>db.save(draft,files,note));
  const edited=await db.browse(q,0,10);
  check(edited.rows.every(({card,schedule},i)=>card.id===ids[i] && card.search.includes("new question") &&
    JSON.stringify(schedule)===JSON.stringify(first.rows[i].schedule)),"sibling edit");
  await db.act([ids[0]],"delete");
  const detail=await db.detail(note.id);
  await db.save(draft,files,detail.note);
  check((await db.browse(q,0,5)).total===1,"tombstone");
  await db.act([ids[0]],"restore");
  await db.act([ids[0]],"duplicate");
  check((await db.usage()).media===4,"digest dedup");
  await db.act([ids[0]],"deleteNote");
  check((await db.browse(q,0,5)).total===2,"whole note");
  await db.act([ids[0]],"restoreNote");
  check(await db.run(false,async r=>(await r.get("media",id))?.refs===2),"refs");
  await rejects(()=>db.run(true,async r=>{
    await r.remove("cards",ids[0]);throw new DOMException("fixture","QuotaExceededError");
  }));
  check((await db.browse(q,0,5)).total===4,"rollback");
  const source={namespace:"fixture",collectionId:"a",noteId:"b"};
  async function* input(fail=false){
    yield {draft,source,files};
    if(fail)throw Error("interrupted");
    yield {draft,source,files};
  }
  await rejects(()=>db.importNotes(input(true)));
  check((await db.browse(q,0,5)).total===4,"interrupted");
  const active=()=>db.run(false,async(_,m)=>m.generation);
  const original=await active();
  await rejects(()=>db.importNotes(input(),{phase:phase=>{
    if(phase==="saving")throw new DOMException("simulated full disk","QuotaExceededError");
  }}));
  check(await active()===original && (await db.usage()).inactive===0,"rollback before activation");
  await db.importNotes(input());
  check((await db.browse(q,0,10)).total===6,"source collision");
  const revert=async()=>rollback(db,await db.run(false,async(_,m)=>m.revision));
  await revert();
  check(await active()===original && (await db.browse(q,0,10)).total===4,"import recovery");
  await revert();
  check((await db.browse(q,0,10)).total===6,"reopen import");
  const imported=(await db.browse(q,0,10)).rows.find(row=>row.card.note!==note.id && row.card.id!==ids[0] &&
    row.card.id!==ids[1] && row.card.search.includes("hello"));
  check(imported,"imported");
  const sourceNote=await db.run(false,async r=>(await r.page("notes")).find(row=>row.value.source)?.value);
  const sourceCard=(await db.detail(sourceNote!.id)).cards[0];
  await db.act([sourceCard.id],"delete");
  await db.importNotes(input());
  check((await db.browse(q,0,10)).total===5,"reimport tombstone");
  const libraryId=await db.run(false,async (_,m)=>m.libraryId);
  type Stream=Parameters<typeof restore>[2];
  async function* snapshot(){
    for(const table of tables){
      if(table==="cache")continue;
      for(const {id,value} of await db.run(false,r=>r.page(table)))yield {table,id,value};
    }
  }
  const records=await Array.fromAsync(snapshot());
  const manifest={version:1 as const,owner:"guest",libraryId,count:records.length};
  await rejects(()=>restore(db,{...manifest,count:records.length+1},snapshot() as Stream));
  check((await db.browse(q,0,10)).total===5,"failed restore");
  await restore(db,manifest,snapshot() as Stream);
  check((await db.browse(q,0,10)).total===5,"restored");
  await db.run(true,async r=>{await r.put("cache","fixture",file);});
  const sizes=await db.usage();
  check(sizes.cache===4 && sizes.inactive>0 && sizes.media===4,"usage");
  await db.clearCache();
  const cleaned=await db.usage();
  check(!cleaned.cache && cleaned.media===4 && cleaned.content===sizes.content,"safe cleanup");
  check(generate({...draft,kind:"cloze",front:"{{c5::a}} {{c1::b}} {{c5::c}}"}).map(c=>c.slot).join()==="c5,c1","cloze");
  other.close();
  await rejects(()=>other.save(draft,files));
  const before=JSON.stringify(await db.browse(q,0,10));
  const target=document.createElement("div");document.body.append(target);
  const root=createRoot(target);
  let left=false;
  root.render(createElement(LibraryView,{owner:"guest",ar:false,back:()=>{left=true;}}));
  const button=(s:string)=>Array.from(target.querySelectorAll("button")).find(b=>b.textContent===s);
  await waitFor(()=>!!button("Browse cards"));
  check(!button("Quick Preview")&&!target.querySelector('input[type=search]'),"deck home hides cards");
  button("Browse cards")!.click();
  await waitFor(()=>!!button("Quick Preview"));
  button("Quick Preview")!.click();
  await waitFor(()=>!!button("Next") && !!target.querySelector('[aria-label="Flip card"]'));
  const help=target.querySelector<HTMLButtonElement>('[aria-label="About Quick Preview"]')!;
  help.click();
  const modal=target.querySelector("dialog")!;
  check(modal.open,"open help");
  modal.dispatchEvent(new Event("cancel",{cancelable:true}));
  await waitFor(()=>!modal.open && document.activeElement===help);
  button("Next")!.click();
  button("Library")!.click();
  await waitFor(()=>!!button("← Back")&&!!button("Quick Preview"));
  button("← Back")!.click();
  await waitFor(()=>!!button("Storage"));
  button("Back")!.click();
  check(left && JSON.stringify(await db.browse(q,0,10))===before,"neutral navigation");
  await db.act(ids,"tagNote","batchTag");
  check((await db.browse({...q,text:"batchTag"},0,10)).total===2,"bulk tag");
  await db.act([ids[0]],"copyCard");
  check((await db.browse(q,0,10)).total===6,"single fresh copy");
  root.unmount();db.close();
}
