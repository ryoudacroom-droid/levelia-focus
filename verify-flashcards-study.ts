import { createInitialGameState } from "./src/lib/rpg-engine";
import { awardStudyEffortUnitsFocusPoints,STUDY_HUB_OVERLIMIT_CAP } from "./src/lib/focus-points";
import { verifyBackup } from "./verify-flashcards-backup";
import { activity } from "./verify-flashcards-activity";
import { Presentation, shortcut } from "./src/lib/flashcards/presentation";
import { Library } from "./src/lib/flashcards/library";
import { checkpoint, commitStudy, configure, defaults, savePrompt, study } from "./src/lib/flashcards/study";
import { Rating } from "./src/lib/flashcards/engine";
import { overview } from "./src/lib/flashcards/overview";
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import LibraryView from "./src/components/flashcards/LibraryView";

function check(value:unknown,label:string) {
  if(!value)throw Error(label);
}
const times={recall:2000,total:4500};
const good={kind:"grade",rating:Rating.Good,times} as const;
const pack="Biology";
const at=new Date(2026,8,1,12).getTime();
const draft={kind:"basic",pack,tags:[],media:[],front:"Question",back:"Answer"} as const;
const make=(i:number)=>({...draft,front:"Question "+i,tags:[],media:[]});

function timerTests(){
  let now=0;
  const timer=new Presentation(()=>now);
  timer.resume();now=59000;timer.pause();
  now+=600000;
  check(!timer.expire(true) && timer.times.recall===59000,"paused on help");
  timer.resume();now+=999;
  check(timer.reveal()&&!timer.expire(true),"reveal wins");
  now+=7000;
  check(timer.submit()&&!timer.submit()&&timer.times.recall===59999&&timer.times.total===66999,"active total");
  const auto=new Presentation(()=>now);
  auto.resume();now+=60000;
  check(auto.expire(true)&&!auto.reveal()&&!auto.submit()&&!auto.expire(true),"timeout wins");
  const visual=new Presentation(()=>now);
  visual.resume();now+=60000;
  check(!visual.expire(false)&&visual.reveal()&&visual.submit(),"visual timeout");
  check(!shortcut(new KeyboardEvent("keydown",{key:" ",repeat:true}),true),"repeat");
  check(!shortcut(new KeyboardEvent("keydown",{key:"1"}),false),"hidden");
}

async function rollback(){
  const db=new Library("undo");
  const note=await db.save({...make(1),kind:"reverse"},new Map());
  const options={...defaults,siblings:true,timer:true,auto:true};
  await configure(db,undefined,options);
  const start=await study(db,pack,"start",at);
  await savePrompt(db,start,times,true);
  const resumed=await study(db,pack,"start",at);
  check(resumed.session.pausedPrompt?.total===4500 && resumed.session.pausedPrompt.revealed,"resume elapsed");
  const other=new Library("undo");
  const cmd={...good,automatic:true,rating:Rating.Again,times:{recall:60000,total:60000}};
  const results=await Promise.allSettled([commitStudy(db,start,cmd,at),commitStudy(other,start,cmd,at)]);
  check(results.filter(r=>r.status==="fulfilled").length===1,"two tabs");
  const saved=await study(other,pack,"start",at);
  check(saved.session.pending && saved.card?.id===start.card?.id,"reload pending");
  const sibling=(await db.detail(note.id)).cards.find(c=>c.id!==saved.card!.id)!;
  check(sibling.buried,"sibling");
  await db.act([sibling.id],"favorite");
  await commitStudy(other,saved,{kind:"undo",reading:2345},at+2345);
  const restored=await study(db,pack,"refresh",at+2345);
  const kept=(await db.detail(note.id)).cards.find(c=>c.id===sibling.id)!;
  check(!kept.buried && kept.favorite && restored.counts[0]===2 &&
    JSON.stringify(restored.schedule)===JSON.stringify(start.schedule),"undo preserves edits");
  const log=await db.run(false,r=>r.history(saved.card!.id));
  const audit=(await db.run(false,r=>r.get("events",saved.session.last!)))?.attempt;
  check(log.length===2 && audit?.reading===2345 && audit.total===62345 && audit.reversed,"audit");
  const original=IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put=function(this:IDBObjectStore,...args:Parameters<typeof original>){
    if(this.name==="changes")throw new DOMException("fixture","QuotaExceededError");
    return original.apply(this,args);
  };
  try{
    await commitStudy(db,restored,good,at+3000).then(()=>{throw Error("should abort");},e=>check(e.name==="QuotaExceededError","quota"));
  }finally{IDBObjectStore.prototype.put=original;}
  check((await study(db,pack,"refresh",at+4000)).counts[0]===2 && (await db.run(false,r=>r.history(saved.card!.id))).length===2,"atomic rollback");
  db.close();other.close();
}

async function waiting(){
  const db=new Library("waiting");
  await db.save(make(1),new Map());
  await configure(db,pack,{...defaults,preset:"memorization"});
  let view=await study(db,pack,"start",at);
  await commitStudy(db,view,good,at);
  view=await study(db,pack,"refresh",at+600000);
  await commitStudy(db,view,good,at+600000);
  view=await study(db,pack,"refresh",at+600000);
  check(!view.card && view.nextAt===at+4200000 && view.status==="nothing-now","waiting");
  await commitStudy(db,view,{kind:"undo"},at+601000);
  const restored=await study(db,pack,"refresh",at+601000);
  check(restored.card && restored.schedule?.memory.reps===1 && restored.counts[1]===1,"restore retry");
  const hashes:string[]=[];
  await checkpoint(db,pack,items=>hashes.push(...items));
  await checkpoint(db,pack,items=>hashes.push(...items));
  check(hashes.length===1 && /^fc:[a-f0-9]{64}$/.test(hashes[0]),"effort exactly once");
  await commitStudy(db,restored,{...good,rating:Rating.Easy},at+602000);
  const complete=await study(db,pack,"refresh",at+602000);
  check(complete.status==="today-complete","completed");
  await checkpoint(db,pack,()=>{throw Error("unsealed");});
  await checkpoint(db,pack,items=>hashes.push(...items),complete.session.token);
  check(hashes.length===2 && hashes[0]===hashes[1],"stable reward identity");
  db.close();
}

async function rounds(){
  const db=new Library("rounds");
  for(let i=0;i<200;i++)await db.save(make(i),new Map());
  const sent:string[]=[];
  let grades=0;
  for(let batch=0;batch<10;batch++){
    let view=await study(db,pack,batch?"more":"start",at);
    check(view.counts[0]===20,"twenty new");
    while(view.card){
      const rating=view.schedule!.memory.reps===0?Rating.Again:Rating.Easy;
      await commitStudy(db,view,{...good,rating},at+grades++);
      view=await study(db,pack,"refresh",at+grades);
      check(grades<=400,"unexpected loop");
    }
    check(view.status===(batch===9?"today-complete":"batch-finished"),"end state");
    await checkpoint(db,pack,keys=>sent.push(...keys));
  }
  check(grades===400 && (await overview(db,pack,at)).selected?.today===400,"grade count");
  check(new Set(sent).size===200,"checkpoint digests");
  const state=createInitialGameState(at);
  state.focusSessions=[{id:"timer",date:"2026-09-01",minutes:25,completedAt:at+1500000,startedAt:at}];
  const grant=(g:typeof state)=>awardStudyEffortUnitsFocusPoints(g,"2026-09-01","2026-W36",{type:"flashcard",unitHashes:sent});
  const paid=grant(state),replay=grant(paid.state);
  check(paid.state.focusSessions===state.focusSessions && paid.state.focusSessions?.[0].minutes===25,"focus overlap");
  check(paid.pointsEarned<=STUDY_HUB_OVERLIMIT_CAP && replay.state===paid.state && !replay.newUnitsAdded,"effort cap and replay");
  db.close();
  return grades;
}

async function screen(ar:boolean){
  const db=new Library(ar?"arabic":"english");
  await db.save(make(0),new Map());
  await configure(db,pack,{...defaults,timer:true,auto:true});
  const target=document.createElement("div");document.body.append(target);
  const root=createRoot(target);
  root.render(createElement(LibraryView,{owner:db.owner,ar,back:()=>{}}));
  const button=(text:string)=>Array.from(document.querySelectorAll("button")).find(b=>b.textContent===text||(b.closest("[data-tutorial-id=fc-rating]")&&b.firstChild?.textContent===text));
  async function wait(fn:()=>unknown){
    for(let i=0;i<400;i++){if(fn())return;await new Promise(r=>setTimeout(r,10));}
    throw Error("round timeout "+document.body.innerText.slice(-250));
  }
  const click=async(s:string)=>{await wait(()=>button(s));button(s)!.click();};
  await wait(()=>target.querySelector("bdi")?.textContent===pack);
  check(!target.innerText.includes("Question 0"),"no question on deck home");
  await click(ar?"ذاكر":"Study");
  const reveal=ar?"كشف الإجابة":"Reveal answer";
  await wait(()=>button(reveal)&&!button(reveal)!.disabled);
  function fits(b:HTMLButtonElement){
    const rect=b.getBoundingClientRect();
    return rect.width>0 && rect.left>=0 && rect.right<=innerWidth && rect.bottom<=innerHeight && rect.top>=0;
  }
  check(innerWidth===360 && fits(button(reveal)!),"narrow reveal");
  const real=performance.now.bind(performance);
  let time=real();
  performance.now=()=>time;
  try{
    time+=59000;
    await click(ar?"المزيد":"More");
    await wait(()=>document.querySelector("button[aria-haspopup=dialog]"));
    document.querySelector<HTMLButtonElement>("button[aria-haspopup=dialog]")!.click();
    await wait(()=>document.querySelector("dialog[open]"));
    time+=65000;
    document.querySelector("dialog[open]")!.dispatchEvent(new Event("cancel",{cancelable:true}));
    await wait(()=>!document.querySelector("dialog[open]") && document.activeElement?.getAttribute("aria-haspopup")==="dialog");
    Array.from(document.querySelectorAll("button")).find(b=>!b.closest("dialog")&&b.textContent===(ar?"إغلاق":"Close"))!.click();
    await wait(()=>button(reveal)&&!button(reveal)!.disabled);
    Object.defineProperty(document,"hidden",{configurable:true,value:true});
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("pagehide"));time+=120000;window.dispatchEvent(new Event("pageshow"));
    time+=60000;
    Reflect.deleteProperty(document,"hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    const key=(repeat=false)=>window.dispatchEvent(new KeyboardEvent("keydown",{code:"Space",key:" ",repeat}));
    key(true);
    check(button(reveal),"held space");
    if(ar){
      time+=2000;
      await wait(()=>button("التالي"));
      check(fits(button("التالي")!),"narrow next");
      check(!button("جيد"),"auto locked");
      await click("تراجع");
    }else{
      key();
      await wait(()=>button("Good"));
      check(["Again","Hard","Good","Easy"].every(s=>/^\d+ (min|d)$/.test(button(s)?.querySelector("bdi")?.textContent??"")),"scheduled intervals");
      check(["Again","Hard","Good","Easy"].every(s=>fits(button(s)!)),"narrow ratings");
      key();
      await wait(()=>button("Undo")&&!button("Undo")!.disabled);
      await click("Undo");
    }
    await wait(()=>button(reveal)&&button(ar?"تراجع":"Undo")?.disabled);
  }finally{performance.now=real;root.unmount();target.remove();db.close();}
}
export async function verifyStudy(){
  timerTests();
  const calls:string[]=[];
  const original=window.fetch,send=XMLHttpRequest.prototype.send,socket=window.WebSocket;
  window.fetch=async()=>{calls.push("fetch");throw Error("network");};
  XMLHttpRequest.prototype.send=()=>{calls.push("xhr");throw Error("xhr");};
  window.WebSocket=new Proxy(socket,{construct(){calls.push("socket");throw Error("realtime");}});
  try{
    await verifyBackup();
    await activity();
    await rollback();
    await waiting();
    const count=await rounds();
    await screen(false);await screen(true);
    check(!calls.length,"transport");
    return " BACKUP_OK STUDY_OK grades="+count+" requests="+calls.length+" width="+innerWidth;
  }finally{window.fetch=original;XMLHttpRequest.prototype.send=send;window.WebSocket=socket;}
}
