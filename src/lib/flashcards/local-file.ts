import type { BackupReader,BackupWriter } from "./content";
import { MiB,requireValid } from "./sources";

type Ticket={ticket:string};
export type Documents={
  choose(o:{save:boolean;portableName?:string}):Promise<Ticket>;
  read(o:Ticket):Promise<{data:string}>;
  write(o:Ticket & {data:string}):Promise<void>;
  finish(o:Ticket):Promise<void>;
};
type FilePicker=(o:{suggestedName:string})=>Promise<{createWritable():Promise<WritableStream<Uint8Array>>}>;
type Download=(file:Blob,name:string,last:boolean)=>Promise<void>;

export function nativeAndroid(){
  return (window as Window & {Capacitor?:{getPlatform():string}}).Capacitor?.getPlatform()==="android";
}
export async function androidDocuments(){
  const {registerPlugin}=await import("@capacitor/core");
  return documentMethods(registerPlugin<Documents>("LocalBackup"));
}

// A Capacitor proxy synthesizes a method for any property, including "then".
// Expose only the document API before an async return can assimilate the proxy.
export function documentMethods(plugin:Documents):Documents{
  return {
    choose:options=>plugin.choose(options),
    read:ticket=>plugin.read(ticket),
    write:block=>plugin.write(block),
    finish:ticket=>plugin.finish(ticket),
  };
}

async function* blocks(input:AsyncIterable<Uint8Array>,limit:number){
  let buffer=new Uint8Array(limit),n=0;
  for await(const data of input){
    for(let offset=0;offset<data.length;){
      const count=Math.min(limit-n,data.length-offset);
      buffer.set(data.subarray(offset,offset+count),n);
      n+=count;offset+=count;
      if(n===limit){yield buffer;buffer=new Uint8Array(limit);n=0;}
    }
  }
  if(n)yield buffer.subarray(0,n);
}

export class LocalFileBackup implements BackupReader,BackupWriter{
  constructor(private options:{native?:Documents;files?:File[];download?:Download;signal?:AbortSignal;picker?:FilePicker;portableName?:string}){}
  async write(input:AsyncIterable<Uint8Array>){
    const {native,signal,download}=this.options;
    signal?.throwIfAborted();
    if(native){
      const ticket=await native.choose({save:true,portableName:this.options.portableName});
      let failed=false;
      try{
        for await(const chunk of blocks(input,49152)){
          signal?.throwIfAborted();
          let data="";
          for(let i=0;i<chunk.length;i+=4096)data+=String.fromCharCode(...chunk.subarray(i,i+4096));
          await native.write({...ticket,data:btoa(data)});
        }
      }catch(error){failed=true;throw error;}
      finally{await native.finish(ticket).catch(error=>{if(!failed)throw error;});}
      return;
    }
    const name="Levelia-"+Date.now();
    const picker=this.options.picker??(window as Window & {showSaveFilePicker?:FilePicker}).showSaveFilePicker;
    if(picker){
      const stream=await (await picker.call(window,{suggestedName:name+".lvbackup"})).createWritable();
      const writer=stream.getWriter();
      try{
        for await(const chunk of input){signal?.throwIfAborted();await writer.write(chunk);}
        await writer.close();
      }catch(e){await writer.abort().catch(()=>{});throw e;}
      return;
    }
    requireValid(download,"no destination");
    let part=0,previous:Blob|undefined;
    const send=(file:Blob,last:boolean)=>download(file,name+"-"+String(++part).padStart(5,"0")+".lvbackup",last);
    for await(const bytes of blocks(input,16*MiB)){
      signal?.throwIfAborted();
      if(previous)await send(previous,false);
      previous=new Blob([bytes]);
    }
    if(previous)await send(previous,true);
  }
  async *read(){
    const {native,files,signal}=this.options;
    signal?.throwIfAborted();
    if(native){
      const ticket=await native.choose({save:false});
      let failed=false;
      try{
        for(;;){
          signal?.throwIfAborted();
          const {data}=await native.read(ticket);
          if(!data)return;
          yield Uint8Array.from(atob(data),c=>c.charCodeAt(0));
        }
      }catch(error){failed=true;throw error;}
      finally{await native.finish(ticket).catch(error=>{if(!failed)throw error;});}
    }
    requireValid(files?.length,"select files");
    for(const file of [...files].sort((a,b)=>a.name.localeCompare(b.name))){
      for(let n=0;n<file.size;n+=MiB){
        signal?.throwIfAborted();
        yield new Uint8Array(await file.slice(n,n+MiB).arrayBuffer());
      }
    }
  }
}
