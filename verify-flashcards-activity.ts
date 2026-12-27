import { Library } from "./src/lib/flashcards/library";
import { calendar,details,summarize } from "./src/lib/flashcards/statistics";
import { restore } from "./src/lib/flashcards/generation";
import { tables } from "./src/lib/flashcards/database";
import { study,commitStudy,checkpoint } from "./src/lib/flashcards/study";
import { Rating,State,studyDay } from "./src/lib/flashcards/engine";
import { candidates } from "./src/lib/flashcards/quiz";
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import LibraryView from "./src/components/flashcards/LibraryView";
import QuizCards from "./src/components/flashcards/QuizCards";

function check(value:unknown,name:string){if(!value)throw Error(name);}
const all={pack:"",text:"",filter:"all"} as const;
// The harness uses a fresh, disposable Chrome profile.
export async function upgrade(){
  await new Promise<void>((resolve,reject)=>{
    const req=indexedDB.open("levelia_flashcards",1);
    req.onupgradeneeded=()=>{
      const old=req.result;
      old.createObjectStore("libraries");
      for(const name of tables){
        const store=old.createObjectStore(name,{keyPath:["scope","id"]});
        if(name==="notes")store.createIndex("source",["scope","source"],{unique:true});
        for(const field of name==="cards"?["note","pack","search"]:name==="progress"?["memory.dueAt","dueDay"]:name==="events"?["cardId"]:[])
          store.createIndex(field,["scope","value."+field]);
        if(name==="events")for(const reversed of [true,false]){
          store.put({scope:JSON.stringify(["old","initial"]),id:String(reversed),
            value:{kind:"grade",day:"2026-01-01",attempt:{pack:"P",reversed}}});
        }
      }
    };
    req.onsuccess=()=>{req.result.close();resolve();};
    req.onerror=()=>reject(req.error);
  });
  const old=new Library("old");
  check((await calendar(old,"P","2026-01-01")).counts.get("2026-01-01")===1,"old activity");
  check(await old.run(false,async r=>(await r.onDay("2026-01-01")).length===2),"old events");
  old.close();
}

export async function activity(){
  const db=new Library("activity"),pack="Physics";
  await db.save({pack,kind:"basic",front:"F?",back:"ma",tags:["units"],media:[]},new Map());
  const at=new Date(2026,10,1,23,59,59).getTime(),later=at+62000;
  const day=studyDay(at),tomorrow=studyDay(later);
  const first=await study(db,pack,"start",at);
  const command={kind:"grade",rating:Rating.Again,times:{total:4000,recall:3000}} as const;
  await commitStudy(db,first,command,at);
  await commitStudy(db,await study(db,pack,"refresh",later),{kind:"undo"},later);
  const undone=await details(db,day,pack);
  check(!undone.count && undone.active===4000 && !(await calendar(db,pack,day)).current,"undo day");
  await commitStudy(db,await study(db,pack,"refresh",later),command,later);
  await commitStudy(db,await study(db,pack,"refresh",later+61000),{...command,rating:Rating.Easy},later+61000);
  const data=await details(db,tomorrow,pack);
  check(data.cards.size===1&&data.count===2&&data.average===3000&&data.states.join()==="1,1,0,0"&&
    data.ratings.join()==="1,0,0,1"&&data.active===8000&&!data.sample,"drill down");
  check(!(await details(db,tomorrow,"Other")).count,"pack isolation");
  const review=(await db.browse(all,0,1)).rows[0].schedule;
  const due=new Date(review.dueDay+"T12:00:00").getTime();
  check(review.memory.state===State.Review && (await calendar(db,pack,review.dueDay)).upcoming[0].count===1,"forecast");
  await commitStudy(db,await study(db,pack,"start",due),command,due);
  const events=await db.run(false,r=>r.onDay(review.dueDay));
  const e=events[0];
  check(e.kind==="grade","review");
  if(e.kind!=="grade")throw Error("grade");
  check(summarize([{...e,attempt:{...e.attempt!,automatic:true}}],pack).automatic===1,"auto subset");
  const retry={...e,eventId:crypto.randomUUID() as typeof e.eventId,at:due+100,rating:Rating.Hard};
  const metric=summarize([retry,e,e],pack);
  check(metric.sample===1 && !metric.passed && metric.count===2 && summarize([retry],pack).passed===1,"first review");
  const records:unknown[]=[];
  for(const table of tables){
    if(table==="cache")continue;
    for(const {id,value} of await db.run(false,r=>r.page(table)))records.push({id,value,table});
  }
  const manifest={version:1 as const,owner:db.owner,libraryId:await db.run(false,async(_,m)=>m.libraryId),count:records.length};
  const before=await calendar(db,pack,review.dueDay);
  for(let i=0;i<2;i++){
    async function* snapshot(){yield* records;}
    await restore(db,manifest,snapshot() as Parameters<typeof restore>[2]);
    await checkpoint(db,pack,()=>{throw Error("duplicate XP");});
    const view=await calendar(db,pack,review.dueDay);
    check(view.counts.get(tomorrow)===2 && view.counts.get(review.dueDay)===1 && view.longest===before.longest && view.current===before.current &&
      (await details(db,tomorrow,pack)).active===8000,"restore twice");
  }
  const rootNode=document.createElement("div");document.body.append(rootNode);
  const root=createRoot(rootNode);
  const button=(name:string)=>[...rootNode.querySelectorAll("button")].find(b=>b.textContent===name);
  async function wait(fn:()=>unknown){
    for(let i=0;i<300;i++){if(fn())return;await new Promise(resolve=>setTimeout(resolve,10));}
    throw Error("activity timeout "+rootNode.innerText.slice(0,180));
  }
  async function click(s:string){await wait(()=>button(s));button(s)!.click();}
  root.render(createElement(LibraryView,{owner:db.owner,ar:false,back:()=>{}}));
  await click("Statistics");await click("Last 365 days");
  await wait(()=>rootNode.querySelectorAll("button[title]").length>=365);
  await click("Library");
  const revision=()=>db.run(false,async(_,m)=>m.revision);
  const rev=await revision();
  await click("Browse cards");
  await click("Quick Preview");await wait(()=>rootNode.querySelector('[aria-label="Flip card"]'));
  check(!button("Remembered"),"plain preview");
  await click("Free practice");await click("Start practice");await click("Show answer");await click("Try again");
  await click("Show answer");await click("Remembered");await wait(()=>button("No cards left · choose again"));
  check(await revision()===rev,"practice writes");
  const q={id:"one",stem:"What is 1 km in metres?",options:["100 m","1000 m"],correctIndex:1,explanation:"1 km = 1000 m."};
  const questions=[q,{...q,id:"two",stem:"ما عاصمة مصر؟",options:["دمشق","القاهرة"]},
    {...q,id:"three",stem:"Which of the following is correct?"},{...q,id:"four",options:["one","B"]}];
  const answers={one:0,two:0,three:0,four:0};
  const list=candidates(questions,answers,"quiz");
  check(list.length===2 && list[0].draft.explanation===q.explanation && !candidates([q],{one:1},"quiz").length,"eligibility");
  const quiz=new Library("quiz");
  const bad={...q,stem:"What is shown in the diagram?"};
  check(!candidates([bad],answers,"quiz").length,"media-dependent");
  check(!candidates([{...q,options:["B","B"]}],answers,"quiz").length,"ambiguous");
  const render=(owner:string,attempt:string)=>root.render(createElement(QuizCards,{key:owner+attempt,owner,attempt,collection:"quiz",questions,answers,ar:false}));
  render(quiz.owner,"1");await click("Not now");await wait(()=>!button("Preview"));
  check(!(await quiz.browse(all,0,1)).total,"decline");
  render(quiz.owner,"2");await click("Preview");await wait(()=>button("Save selected cards"));
  render("different","3");await wait(()=>button("Preview"));
  check(!button("Save selected cards") && !(await quiz.browse(all,0,1)).total,"owner switch");
  await click("Preview");await click("Save selected cards");await wait(()=>rootNode.innerText.includes("Saved on device"));
  const other=new Library("different");
  check((await other.browse(all,0,3)).total===2,"consent");
  await Promise.all([quiz.questions(list,pack),quiz.questions(list,pack)]);
  await quiz.questions(candidates(questions,answers,"repeat"),pack);
  check((await quiz.browse(all,0,3)).total===2,"repeat quiz");
  root.unmount();rootNode.remove();db.close();other.close();quiz.close();
}
