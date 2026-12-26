import {Library} from "./library";
import {Channel,ProviderFailure} from "./remote";
import {digest,encode,requireValid} from "./sources";
import {replay,type StudyEvent,type StudyCard} from "./history";

export const states={
  local:["Saved locally","محفوظ على الجهاز"],pending:["Changes pending","تغييرات مستنية المزامنة"],
  running:["Synchronizing","جاري المزامنة"],current:["Up to date","كل التغييرات وصلت"],
  offline:["Offline","مفيش اتصال"],conflict:["Choose which changes to keep","اختار التعديلات اللي عايز تحتفظ بيها"],
  auth:["Authorization required","محتاج إذن من جديد"],failed:["Sync failed","المزامنة ما تمّتش"]
};
type Edit={kind:"deck"|"note"|"card"|"media"|"delete"|"restore";value:string}|{kind:"review";value:StudyEvent};
type Op={id:string;entity:string;parents:string[];edit:Edit};
const max=1024*1024;
function check(o:Op){
  requireValid(o&&typeof o.id==="string"&&o.id&&typeof o.entity==="string"&&o.entity&&
    Array.isArray(o.parents)&&o.parents.length<=100&&o.parents.every(p=>typeof p==="string"&&p!==o.id),"identity");
  const e=o.edit;
  if(e.kind==="review"){
    requireValid(e.value.eventId===o.id&&e.value.cardId===o.entity&&
      (e.value.kind==="undo"||e.value.kind==="grade")&&!("attempt" in e.value),"review");
  }else requireValid(["deck","note","card","media","delete","restore"].includes(e.kind)&&typeof e.value==="string","edit");
  requireValid(encode(JSON.stringify(o)).length<=max,"operation size");
}

// Isolated journal. No writes to live cards, sessions, effort or reward tables.
// Heads are causal siblings. An explicit resolution references every chosen head.
export class Replica{
  private db:Library;
  private timer?:ReturnType<typeof setInterval>;
  private running=false;
  state:keyof typeof states="local";
  private constructor(private channel:Channel,private path:string,device:string){
    this.db=new Library("replica/"+channel.namespace+"/"+path+device);
  }
  static async open(channel:Channel,library:string,device:string){
    requireValid(library&&device,"scope");
    return new Replica(channel,"ops/"+await digest(encode(library))+"/",device);
  }
  async enqueue(entity:string,parents:string[],edit:Edit){
    const op={entity,parents,edit,id:edit.kind==="review"?edit.value.eventId:crypto.randomUUID()};
    check(op);
    await this.accept([op],true);
    this.state="pending";
    return op.id;
  }
  private accept(ops:Op[],local:boolean){
    return this.db.run(true,async r=>{
      for(const op of ops){
        check(op);
        const key="op:"+op.id,body=JSON.stringify(op),prior=await r.get("preferences",key);
        requireValid(!prior||prior===body,"identity collision");
        if(!prior)await r.put("preferences",key,body);
        if(local&&!prior)await r.put("changes",op.id,{id:op.id,operation:"publish",targets:[key],at:Date.now()});
      }
    });
  }
  async heads(entity:string){
    const rows=new Map<string,Op>(),parents=new Set<string>();
    let after="";
    for(;;){
      const page=await this.db.run(false,r=>r.page("preferences",after));
      if(!page.length)break;
      for(const row of page){
        after=row.id;
        const op:Op=JSON.parse(row.value);
        if(op.entity!==entity)continue;
        rows.set(op.id,op);
        for(const parent of op.parents)parents.add(parent);
      }
    }
    const heads=[...rows.values()].filter(o=>!parents.has(o.id)).sort((a,b)=>a.id<b.id?-1:1);
    const queue=heads.map(o=>o.id),seen=new Set<string>();
    while(queue.length){
      const key=queue.pop()!;
      if(seen.has(key))continue;
      const op=rows.get(key);
      requireValid(op,"missing parent");seen.add(key);queue.push(...op.parents);
    }
    requireValid(seen.size===rows.size,"cycle");
    if(heads.length>1)this.state="conflict";
    return {heads,rows};
  }
  async schedule(base:StudyCard){
    const {heads,rows}=await this.heads(base.cardId);
    requireValid(heads.length<=1,"concurrent histories");
    const events:StudyEvent[]=[];
    let current:Op|undefined=heads[0];
    while(current){
      requireValid(current.edit.kind==="review"&&current.parents.length<=1&&events.length<rows.size,"history");
      events.push(current.edit.value);
      current=rows.get(current.parents[0]);
    }
    return events.reverse().reduce((card,event)=>replay(card,event),base);
  }
  enable(){if(!this.timer)this.timer=setInterval(()=>void this.sync(),60000);}
  close(){clearInterval(this.timer);this.db.close();}
  async sync(){
    if(this.running)return;
    this.running=true;this.state="running";
    try{
      const batch:Op[]=[];
      let bytes=2;
      for await(const change of this.db.pending()){
        const body=await this.db.run(false,r=>r.get("preferences",change.targets[0]));
        requireValid(body,"journal");
        bytes+=encode(body).length+1;
        if(batch.length&&bytes>max)break;
        batch.push(JSON.parse(body));
        if(batch.length===64)break;
      }
      if(batch.length){
        const payload=encode(JSON.stringify(batch)),hash=await digest(payload);
        await this.channel.immutable(this.path+hash,payload);
        await this.db.acknowledge(batch.map(o=>o.id));
      }
      let cursor:string|undefined;
      const touched=new Set<string>();
      do{
        const page=await this.channel.list(this.path,cursor);
        for(const hash of page.keys){
          requireValid(/^[a-f0-9]{64}$/.test(hash),"key");
          const payload=await this.channel.read(this.path+hash,max+2);
          requireValid(payload&&await digest(payload)===hash,"batch");
          const ops:Op[]=JSON.parse(new TextDecoder().decode(payload));
          requireValid(Array.isArray(ops)&&ops.length<=64,"operations");
          await this.accept(ops,false);
          for(const o of ops)touched.add(o.entity);
        }
        cursor=page.cursor;
      }while(cursor);
      this.state=(await this.db.pending().next()).done?"current":"pending";
      for(const entity of touched)await this.heads(entity);
    }catch(e){
      this.state=e instanceof ProviderFailure&&e.code==="offline"?"offline":
        e instanceof ProviderFailure&&["expired","revoked","denied"].includes(e.code)?"auth":"failed";
    }finally{this.running=false;}
  }
}
