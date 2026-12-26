import type {BackupReader,BackupWriter} from "./content";
import {digest,encode,requireValid,MiB} from "./sources";

// Never imported by the release shell. Providers own consent, token lifetime and
// resumable session URLs. Only opaque, account-bound capabilities cross this API.
export const remoteFeatures={drive:false,sync:false} as const;
export const driveScope="https://www.googleapis.com/auth/drive.appdata";
export type Access={
  account:string;
  read(key:string,limit:number):Promise<Uint8Array|undefined>;
  // Atomic create-only. A retry must resume or return the already committed object.
  create(key:string,bytes:Uint8Array):Promise<void>;
  list(prefix:string,cursor?:string):Promise<{keys:string[];cursor?:string}>;
  disconnect():Promise<void>;
};
export type Authorization={
  platform:"gis"|"android-native";
  selectAccount(scope:typeof driveScope):Promise<Access>;
};
export class ProviderFailure extends Error{
  constructor(readonly code:"offline"|"expired"|"revoked"|"denied"|"full"|"rate"|"interrupted"){super(code);}
}
export class Channel{
  private active=true;
  private constructor(private access:Access,readonly namespace:string){}
  static async connect(auth:Authorization,owner:string,native:boolean){
    requireValid(owner&&auth.platform===(native?"android-native":"gis"),"platform");
    const access=await auth.selectAccount(driveScope);
    requireValid(access.account,"account");
    return new Channel(access,await digest(encode(JSON.stringify([owner,access.account]))));
  }
  async disconnect(){this.active=false;await this.access.disconnect();}
  private async retry<T>(job:()=>Promise<T>){
    for(let i=0;;i++){
      requireValid(this.active,"disconnected");
      try{
        const value=await job();
        requireValid(this.active,"disconnected");
        return value;
      }catch(e){
        if(!(e instanceof ProviderFailure)||!["rate","interrupted"].includes(e.code)||i>=4)throw e;
        await new Promise(resolve=>setTimeout(resolve,2**i*250*(1+Math.random())));
      }
    }
  }
  async list(prefix:string,cursor?:string){
    const path=this.namespace+"/"+prefix;
    const page=await this.retry(()=>this.access.list(path,cursor));
    requireValid(page.keys.length<=100&&page.keys.every(k=>k.startsWith(path)),"page");
    return {keys:page.keys.map(k=>k.slice(path.length)),cursor:page.cursor};
  }
  async read(key:string,limit:number){
    const data=await this.retry(()=>this.access.read(this.namespace+"/"+key,limit));
    requireValid(!data||data.length<=limit,"size");
    return data;
  }
  async immutable(key:string,data:Uint8Array){
    const expected=await digest(data);
    let remote=await this.read(key,data.length);
    if(!remote){
      await this.retry(()=>this.access.create(this.namespace+"/"+key,data));
      remote=await this.read(key,data.length);
    }
    requireValid(remote&&await digest(remote)===expected,"verification");
  }
}
const size=MiB,limit=16384;
type Manifest={version:1;owner:string;created:number;bytes:number;chunks:string[]};
const valid=(hash:string)=>/^[a-f0-9]{64}$/.test(hash);
export class Snapshots implements BackupWriter{
  published?:string;
  constructor(private channel:Channel,private progress:(verifiedBytes:number)=>void=()=>{}){}
  async write(input:AsyncIterable<Uint8Array>){
    const m:Manifest={version:1,owner:this.channel.namespace,created:Date.now(),bytes:0,chunks:[]};
    const buffer=new Uint8Array(size);
    let used=0;
    const flush=async()=>{
      requireValid(m.chunks.length<limit,"archive limit");
      const bytes=buffer.slice(0,used),hash=await digest(bytes);
      await this.channel.immutable("chunk/"+hash,bytes);
      m.chunks.push(hash);m.bytes+=used;used=0;this.progress(m.bytes);
    };
    for await(const block of input){
      for(let start=0;start<block.length;){
        const n=Math.min(size-used,block.length-start);
        buffer.set(block.subarray(start,start+n),used);used+=n;start+=n;
        if(used===size)await flush();
      }
    }
    if(used)await flush();
    requireValid(m.bytes,"empty");
    const data=encode(JSON.stringify(m)),id=await digest(data);
    await this.channel.immutable("snapshot/"+id,data);
    this.published=id;
  }
  reader(id:string):BackupReader{
    const channel=this.channel;
    return {async *read(){
      requireValid(valid(id),"id");
      const raw=await channel.read("snapshot/"+id,2*MiB);
      requireValid(raw&&await digest(raw)===id,"manifest");
      const m:Manifest=JSON.parse(new TextDecoder().decode(raw));
      requireValid(m.version===1&&m.owner===channel.namespace&&Array.isArray(m.chunks)&&
        m.bytes>0&&m.chunks.length===Math.ceil(m.bytes/size)&&m.chunks.length<=limit,"snapshot");
      let left=m.bytes;
      for(const hash of m.chunks){
        requireValid(valid(hash),"hash");
        const bytes=await channel.read("chunk/"+hash,size);
        requireValid(bytes&&bytes.length===Math.min(size,left)&&await digest(bytes)===hash,"chunk");
        left-=bytes.length;
        yield bytes;
      }
      requireValid(!left,"incomplete");
    }};
  }
}
