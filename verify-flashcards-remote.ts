import {Channel,driveScope,ProviderFailure,Snapshots,type Access} from "./src/lib/flashcards/remote";
import {Replica} from "./src/lib/flashcards/replica";
import {Library} from "./src/lib/flashcards/library";
import {inspect,saveBackup} from "./src/lib/flashcards/backup";
import {prepareRestore} from "./src/lib/flashcards/recover";
import {localId} from "./src/lib/flashcards/identity";
import {createCard,grade,undo} from "./src/lib/flashcards/history";
import {Rating} from "./src/lib/flashcards/engine";

function check(ok:unknown,label:string){if(!ok)throw Error(label);}
async function rejects(fn:()=>Promise<unknown>){
  try{await fn();}catch{return;}
  throw Error("expected rejection");
}
export async function verifyRemote(native=false){
  const objects=new Map<string,Uint8Array>();
  let fault:ProviderFailure["code"]|undefined,interrupted=true,rate=true;
  const checkAccess=()=>{if(fault)throw new ProviderFailure(fault);};
  const access:Access={
    account:"isolated Google",
    async read(k){checkAccess();if(rate){rate=false;throw new ProviderFailure("rate");}return objects.get(k)?.slice();},
    async list(path){checkAccess();return {keys:[...objects.keys()].filter(k=>k.startsWith(path)).reverse()};},
    async create(k,b){
      checkAccess();
      if(!objects.has(k))objects.set(k,b.slice());
      if(interrupted){interrupted=false;throw new ProviderFailure("interrupted");}
    },
    async disconnect(){}
  };
  const connect=(owner:string,account=access.account)=>Channel.connect({
    platform:native?"android-native":"gis",
    async selectAccount(scope){
      check(scope===driveScope,"scope");checkAccess();return {...access,account};
    }
  },owner,native);
  fault="denied";await rejects(()=>connect("student"));fault=undefined;
  const channel=await connect("student"),snapshots=new Snapshots(channel);
  const source=new Library("guest");
  await source.save({front:"synthetic",back:"sample",pack:"remote",kind:"basic",media:[],tags:[]},new Map());
  await saveBackup(source,await inspect(source,"full"),snapshots);
  const id=snapshots.published!;
  const original=objects.size;
  async function* stream(){yield new Uint8Array(1048577);}
  await snapshots.write(stream());
  const unique=objects.size;
  await snapshots.write(stream());
  check(unique===original+3&&objects.size<=unique+1,"reuse");
  const target=new Library("target");
  const restore=async()=>prepareRestore(target,snapshots.reader(id));
  await (await restore()).apply(target.owner);
  check((await restore()).repeated,"repeat restore");
  const revision=await target.run(false,async(_,m)=>m.revision);
  for(const code of ["offline","revoked","expired"] as const){fault=code;await rejects(restore);}
  fault="full";await rejects(()=>snapshots.write(stream()));fault=undefined;
  for(const other of [await connect("other"),await connect("student","other")]){
    await rejects(()=>prepareRestore(target,new Snapshots(other).reader(id)));
  }
  for(const key of [...objects.keys()].slice(0,2)){
    const data=objects.get(key)!;
    objects.delete(key);await rejects(restore);
    objects.set(key,new Uint8Array([0]));await rejects(restore);
    objects.set(key,data);
  }
  check(await target.run(false,async(_,m)=>m.revision)===revision,"failed restore changed library");
  const open=(device:string)=>Replica.open(channel,"synthetic",device);
  let a=await open("A");
  const b=await open("B");
  const edit=(value:string)=>({kind:"note" as const,value});
  const one=await a.enqueue("note",[],edit("A"));
  const two=await b.enqueue("note",[],edit("B"));
  fault="offline";await a.sync();check(a.state==="offline","offline");
  a.close();a=await open("A");fault=undefined;
  const base=createCard({owner:"guest",cardId:localId("guest","card"),noteId:localId("guest","note"),libraryId:localId("guest","library")},Date.now());
  const stamp={at:Date.now(),deviceId:"A",sequence:1,eventId:localId("guest","event"),parentRevision:null};
  const first=grade(base,stamp,Rating.Good);
  const event=first.history[0];
  const reversed=undo(first,{...stamp,sequence:2,eventId:localId("guest","event"),parentRevision:event.eventId},event.eventId);
  await a.enqueue(base.cardId,[],{kind:"review",value:event});
  await a.enqueue(base.cardId,[],{kind:"review",value:event});
  await a.enqueue(base.cardId,[event.eventId],{kind:"review",value:reversed.history[1]});
  const second=createCard({...base,cardId:localId("guest","card")},stamp.at);
  const independent=grade(second,{...stamp,eventId:localId("guest","event"),deviceId:"B"},Rating.Easy);
  await b.enqueue(second.cardId,[],{kind:"review",value:independent.history[0]});
  await a.sync();await b.sync();await a.sync();
  for(const client of [a,b]){
    check((await client.heads("note")).heads.length===2&&client.state==="conflict","keep both edits");
    check(JSON.stringify(await client.schedule(base))===JSON.stringify(reversed),"undo replay");
    check(JSON.stringify(await client.schedule(second))===JSON.stringify(independent),"independent grade");
  }
  const resolved=await a.enqueue("note",[one,two],edit("both"));
  const deleted=await a.enqueue("note",[resolved],{kind:"delete",value:""});
  const restored=await a.enqueue("note",[deleted],{kind:"restore",value:"both"});
  await a.sync();await b.sync();await b.sync();
  for(const client of [a,b]){
    const {heads}=await client.heads("note");
    check(heads.length===1&&heads[0].id===restored,"causal convergence");
    client.close();
  }
  await channel.disconnect();await rejects(restore);
  target.close();source.close();
  return "REMOTE_SIMULATION_OK";
}
