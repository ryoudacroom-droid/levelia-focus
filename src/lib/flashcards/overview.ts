import type { Library } from "./library";
import { State,studyDay } from "./engine";
import { settings } from "./study";

type Summary = { pack:string; states:number[]; due:number; next:number; touched:number; today:number };
export function overview(db:Library,pack?:string,now=Date.now()){
  return db.run(false,async r=>{
    const day=studyDay(now);
    const packs=new Map<string,Summary>();
    let after="";
    for(;;){
      const page=await r.page("cards",after);
      if(!page.length)break;
      const states=await Promise.all(page.map(c=>r.get("progress",c.id)));
      for(const [i,{id,value:c}] of page.entries()){
        after=id;
        const s=states[i];
        if(!s || c.deleted || c.omitted)continue;
        const p=packs.get(c.pack)??{pack:c.pack,states:[0,0,0,0],due:0,next:Infinity,touched:0,today:0};
        packs.set(c.pack,p);
        p.states[s.memory.state]++;
        if(c.suspended || (c.buried && c.buried>=day) || s.memory.state===State.New)continue;
        const due=s.memory.state===State.Review ? new Date(s.dueDay+"T00:00:00").getTime():s.memory.dueAt;
        if(due<=now)p.due++;
        else p.next=Math.min(p.next,due);
      }
    }
    for(const p of packs.values())p.touched=(await r.get("sessions",p.pack))?.touched??0;
    after="";
    for(;;){
      const page=await r.page("events",after);
      if(!page.length)break;
      for(const {id,value:e} of page){
        after=id;
        if(e.day!==day || e.kind!=="grade" || !e.attempt || e.attempt.reversed)continue;
        const p=packs.get(e.attempt.pack);
        if(p)p.today++;
      }
    }
    const list=[...packs.values()].sort((a,b)=>b.touched-a.touched || a.pack.localeCompare(b.pack));
    return {list,selected:pack?packs.get(pack):undefined,config:await settings(r,pack),
      paused:pack && await r.get("preferences","no-new:"+pack),
      exported:await r.get("preferences","lastExport")};
  });
}
