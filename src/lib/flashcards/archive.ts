import type { BackupReader } from "./content";
import { digest,encode,decoder,requireValid,MiB } from "./sources";

// Each frame binds its header and payload to the preceding frames. The terminal
// manifest detects missing, reordered or truncated parts, including an empty tail.
export type Frame={header:unknown;bytes?:Uint8Array};
const limit=32*MiB;
const archiveLimit=16*1024*MiB;
const frameLimit=500000;
// Reserve the terminator, count and SHA-256 hex digest before emitting a frame.
export function packedSize(previous:number,count:number,head:number,body:number){
  const total=previous+8+head+body;
  requireValid(head>0 && head<=limit && body<=limit,"frame");
  requireValid(count<=frameLimit && total+72<=archiveLimit,"archive limit");
  return total;
}
function size(n:number){
  const data=new Uint8Array(4);
  new DataView(data.buffer).setUint32(0,n);
  return data;
}
async function chain(previous:string,head:Uint8Array,body:Uint8Array){
  return digest(encode(previous+await digest(head)+await digest(body)));
}
export async function* packFrames(input:AsyncIterable<Frame>){
  let hash="",count=0,total=0;
  for await(const {header,bytes=new Uint8Array()} of input){
    const head=encode(JSON.stringify(header));
    total=packedSize(total,++count,head.length,bytes.length);
    hash=await chain(hash,head,bytes);
    yield size(head.length);yield head;yield size(bytes.length);
    if(bytes.length)yield bytes;
  }
  requireValid(count>0,"empty archive");
  yield size(0);
  yield size(count);
  yield encode(hash);
}

export async function* unpackFrames(source:BackupReader,verified:(hash:string)=>void){
  const stream=source.read()[Symbol.asyncIterator]();
  let rest:Uint8Array=new Uint8Array(),total=0;
  async function read(n:number){
    requireValid(n<=limit && (total+=n)<=archiveLimit,"archive limit");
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
      requireValid(++count<=frameLimit,"frame count");
      yield {header:JSON.parse(decoder.decode(head)),bytes};
    }
    requireValid(count>0 && await length()===count && decoder.decode(await read(64))===hash &&
      !rest.length && (await stream.next()).done,"checksum");
    verified(hash);
  }finally{await stream.return?.();}
}
