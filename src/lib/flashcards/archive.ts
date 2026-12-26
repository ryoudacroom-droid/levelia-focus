import type { BackupReader } from "./content";
import { digest,encode,decoder,requireValid,MiB } from "./sources";

// Each frame binds its header and payload to the preceding frames. The terminal
// manifest detects missing, reordered or truncated parts, including an empty tail.
export type Frame={header:unknown;bytes?:Uint8Array};
const limit=32*MiB;
function size(n:number){
  const data=new Uint8Array(4);
  new DataView(data.buffer).setUint32(0,n);
  return data;
}
async function chain(previous:string,head:Uint8Array,body:Uint8Array){
  return digest(encode(previous+await digest(head)+await digest(body)));
}
export async function* packFrames(input:AsyncIterable<Frame>){
  let hash="",count=0;
  for await(const {header,bytes=new Uint8Array()} of input){
    const head=encode(JSON.stringify(header));
    requireValid(head.length<=limit && bytes.length<=limit,"frame");
    hash=await chain(hash,head,bytes);count++;
    yield size(head.length);yield head;yield size(bytes.length);
    if(bytes.length)yield bytes;
  }
  yield size(0);
  yield size(count);
  yield encode(hash);
}

export async function* unpackFrames(source:BackupReader,verified:(hash:string)=>void){
  const stream=source.read()[Symbol.asyncIterator]();
  let rest:Uint8Array=new Uint8Array(),total=0;
  async function read(n:number){
    requireValid(n<=limit && (total+=n)<=16*1024*MiB,"archive limit");
    const out=new Uint8Array(n);
    for(let offset=0;offset<n;){
      if(!rest.length){
        const next=await stream.next();
        requireValid(!next.done && next.value.length,"missing part");
        rest=next.value;
      }
      const take=Math.min(rest.length,n-offset);
      out.set(rest.subarray(0,take),offset);
      rest=rest.subarray(take);offset+=take;
    }
    return out;
  }
  const length=async()=>new DataView((await read(4)).buffer).getUint32(0);
  let hash="",count=0;
  try{
    for(;;){
      const n=await length();
      if(!n)break;
      const head=await read(n),bytes=await read(await length());
      hash=await chain(hash,head,bytes);
      requireValid(++count<=500000,"frame count");
      yield {header:JSON.parse(decoder.decode(head)),bytes};
    }
    requireValid(count>0 && await length()===count && decoder.decode(await read(64))===hash &&
      !rest.length && (await stream.next()).done,"checksum");
    verified(hash);
  }finally{await stream.return?.();}
}
