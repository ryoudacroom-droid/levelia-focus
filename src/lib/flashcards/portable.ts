import { add, decoder, digest, empty, encode, MiB, requireValid, safeName, type Item } from "./sources";
import { sourceKey } from "./identity";

// Each part is independently bounded. The final index links ordered chunk digests.
// A small conversion fits in a single self-contained file.
const magic="Levelia/1";
type Header={format:string; job:string; part:number; hash:string; end?:string[]};
type Row={name:string;size:number};
async function hash(blob:Blob){
  requireValid(blob.size<=26*MiB,"chunk size");
  return digest(new Uint8Array(await blob.arrayBuffer()));
}
function prefix(obj:unknown){
  const data=encode(JSON.stringify(obj));
  const length=new DataView(new ArrayBuffer(4));length.setUint32(0,data.length);
  return new Blob([length.buffer,data as Uint8Array<ArrayBuffer>]);
}
async function header(blob:Blob){
  const n=new DataView(await blob.slice(0,4).arrayBuffer()).getUint32(0);
  requireValid(n<=4*MiB && n+4<=blob.size,"header");
  return {value:JSON.parse(await blob.slice(4,n+4).text()),body:blob.slice(4+n)};
}
export async function* parts(items:Item[],load:(key:string)=>Promise<Blob>){
  const job=crypto.randomUUID(),hashes:string[]=[];
  let rows:Row[]=[],blobs:Blob[]=[],bytes=0;
  async function finish(last:boolean){
    const body=new Blob([prefix(rows),...blobs]);
    const value:Header={format:magic,job,part:hashes.length,hash:await hash(body)};
    hashes.push(value.hash);
    if(last)value.end=hashes;
    rows=[];blobs=[];bytes=0;
    return {file:new Blob([prefix(value),body]),index:value.part,last};
  }
  const unique=new Set<string>();
  let lines:string[]=[],length=0;
  function append(name:string,file:Blob){
    rows.push({name,size:file.size});blobs.push(file);bytes+=file.size;
  }
  for(const item of items){
    const line=JSON.stringify(item)+"\n";
    length+=encode(line).length;lines.push(line);
    for(const ref of item.refs)unique.add(ref);
    if(length>=MiB){
      append("",new Blob(lines));lines=[];length=0;
      if(bytes>=16*MiB)yield await finish(false);
    }
  }
  if(lines.length)append("",new Blob(lines));
  for(const name of unique){
    const blob=await load(name);
    if(bytes && (bytes+blob.size>20*MiB || rows.length>=4000))yield await finish(false);
    append(name,blob);
  }
  yield await finish(true);
}

export async function portable(files:File[]){
  requireValid(files.length>0 && files.length<=2048,"parts");
  const result=empty(),media=new Map<string,Blob>();
  const chunks:{h:Header;body:Blob}[]=[];
  for(const file of files){
    const {value,body}=await header(file);
    requireValid(typeof value.job==="string" && value.job.length<=128 && typeof value.hash==="string" &&
      value.hash.length===64 && (!value.end || value.part===files.length-1),"part header");
    chunks.push({h:{format:value.format,job:value.job,part:value.part,hash:value.hash,end:value.end},body});
  }
  chunks.sort((a,b)=>a.h.part-b.h.part);
  const end=chunks.at(-1)!.h.end;
  requireValid(Array.isArray(end) && end.length===files.length,"missing parts");
  let volume=0;
  for(const [i,{h,body}] of chunks.entries()){
    requireValid(h.format===magic && h.job===chunks[0].h.job && h.part===i && h.hash===end[i] &&
      await hash(body)===h.hash,"integrity");
    const {value,body:content}=await header(body);
    requireValid(Array.isArray(value),"manifest");
    let pos=0;
    for(const {name,size} of value as Row[]){
      requireValid(Number.isSafeInteger(size) && size>0 && size<=24*MiB,"chunk");
      const blob=content.slice(pos,pos+size);pos+=size;
      if(name){
        requireValid(media.size<120000 && !media.has(safeName(name)),"duplicate media");
        media.set(name,blob);result.sizes.set(name,size);
      }else{
        volume+=size;requireValid(volume<=64*MiB,"data volume");
        for(const line of decoder.decode(await blob.arrayBuffer()).trim().split("\n")){
          const item=JSON.parse(line) as Item;
          const {source,draft,ordinal,deck,refs}=item;
          sourceKey(source);
          requireValid(typeof item.pack==="string" && item.pack.trim() && item.pack.length<=2048 && typeof deck==="string" && Array.isArray(refs) && refs.length<=100 && result.items.length<100000,"item");
          const n=result.items.length;
          add(result,{namespace:source.namespace,collectionId:source.collectionId,noteId:source.noteId},
            {kind:draft.kind,front:draft.front,back:draft.back,explanation:draft.explanation,
              pack:deck,tags:draft.tags,media:[]},refs.map(safeName),new Map([[ordinal,deck]]));
          requireValid(result.items.length===n+1,"ordinal");
          result.items[n].pack=item.pack;
        }
      }
    }
    requireValid(pos===content.size,"chunk length");
  }
  result.read=async name=>{const blob=media.get(name);requireValid(blob,"missing media");return blob;};
  return result;
}
