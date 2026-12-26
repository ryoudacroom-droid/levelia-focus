import type { Database, Tables } from "./database";
import { State, Rating, studyDay } from "./engine";

export function shift(day:string,n:number){
  const date=new Date(day+"T12:00:00");
  date.setDate(date.getDate()+n);
  return studyDay(date.getTime());
}

export function streaks(counts:Map<string,number>,today:string){
  let longest=0,current=0,last="";
  for(const day of [...counts.keys()].sort()){
    if(day>today)break;
    current=last && shift(last,1)===day?current+1:1;
    longest=Math.max(longest,current);
    last=day;
  }
  return {longest,current:last>=shift(today,-1)?current:0};
}

type Grade=Extract<Tables["events"],{kind:"grade"}>;
export function summarize(events:Tables["events"][],pack:string){
  const cards=new Map<string,Grade[]>(),eligible=new Set<string>(),seen=new Set<string>();
  const states=[0,0,0,0],ratings=[0,0,0,0];
  let active=0,recall=0,automatic=0,passed=0,count=0,sample=0;
  for(const event of [...events].sort((a,b)=>a.at-b.at||a.sequence-b.sequence||a.eventId.localeCompare(b.eventId))){
    const a=event.attempt;
    if(!a || event.kind!=="grade" || seen.has(event.eventId))continue;
    seen.add(event.eventId);
    const first=!a.reversed && event.before.memory.state===State.Review &&
      event.before.dueDay<=event.day && !eligible.has(event.cardId);
    if(first)eligible.add(event.cardId);
    if(pack && a.pack!==pack)continue;
    active+=a.total;
    if(a.reversed)continue;
    const list=cards.get(event.cardId)??[];
    list.push(event);cards.set(event.cardId,list);
    count++;recall+=a.recall;
    const state=event.before.memory.state;
    states[state]++;ratings[event.rating-1]++;
    if(a.automatic)automatic++;
    if(first){
      sample++;
      if(event.rating!==Rating.Again)passed++;
    }
  }
  return {cards,states,ratings,count,active,average:count?recall/count:0,automatic,passed,sample};
}

export function details(db:Database,day:string,pack:string){
  return db.run(false,async r=>{
    const data=summarize(await r.onDay(day),pack);
    const names=new Map<string,string>();
    await Promise.all([...data.cards.keys()].map(async id=>{
      const card=await r.get("cards",id);
      if(card)names.set(id,card.question);
    }));
    return {...data,names};
  });
}

export function calendar(db:Database,pack:string,today:string){
  return db.run(false,async r=>{
    const {counts,packs}=await r.activity(pack);
    const upcoming=Array.from({length:7},(_,i)=>({day:shift(today,i),count:0}));
    let after="";
    for(;;){
      const page=await r.page("cards",after);
      if(!page.length)break;
      after=page[page.length-1].id;
      await Promise.all(page.map(async ({value:c})=>{
        if(c.deleted||c.omitted)return;
        packs.add(c.pack);
        if((pack && c.pack!==pack)||c.suspended)return;
        const s=await r.get("progress",c.id);
        if(s?.memory.state!==State.Review)return;
        const due=c.buried && c.buried>=s.dueDay?shift(c.buried,1):s.dueDay;
        const bucket=upcoming.find(b=>b.day>=due);
        if(bucket)bucket.count++;
      }));
    }
    return {counts,packs:[...packs].sort(),upcoming,...streaks(counts,today)};
  });
}
