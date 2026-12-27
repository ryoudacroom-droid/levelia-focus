import type { NotePages } from "./note-pages";
import { add, decoder, digest, empty, encode, MiB, requireValid, safeName, type Item } from "./sources";
import { sourceKey } from "./identity";

// Each part is independently bounded. The final index links ordered chunk digests.
// A small conversion fits in a single self-contained file.
const magic="Levelia/1";
const textLimit=64*MiB, partLimit=2048;
// At most 512 UTF-16 units per filename, including JSON escaping, under a 4 MiB header.
const rowLimit=1000;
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
export function portableProblem(items:Item[],pages?:NotePages,sizes?:Map<string,number>){
  let volume=0,lines=0,bytes=0,rows=0,parts=1;
  const media=new Set<string>();
  for(const item of items){
    // Paged drafts have two empty strings. Replace their encoded size with the
    // stored pair's size, excluding the brackets and comma in ["",""].
    const pair=pages?.bytes(item.draft);
    const size=encode(JSON.stringify(item)).length+1+(pair?pair-7:0);
    volume+=size;
    if(volume>textLimit)return "data volume";
    if(item.pack.length>2048 || item.deck.length>1024)return "pack length";
    lines+=size;
    if(lines>=MiB){
      bytes+=lines;lines=0;rows++;
      if(bytes>=16*MiB){parts++;bytes=rows=0;}
    }
    for(const name of item.refs)media.add(name);
  }
  if(lines){bytes+=lines;rows++;}
  if(sizes)for(const name of media){
    const size=sizes.get(name);
    if(!size||size>24*MiB)return "media limit";
    if(bytes && (bytes+size>20*MiB || rows>=rowLimit)){parts++;bytes=rows=0;}
    bytes+=size;rows++;
  }
  if(parts>partLimit)return "parts";
}
export async function* parts(items:Item[],load:(key:string)=>Promise<Blob>,pages?:NotePages,sizes?:Map<string,number>){
  const problem=portableProblem(items,pages,sizes);
  if(problem)throw Error(problem);
  const job=crypto.randomUUID(),hashes:string[]=[];
  let rows:Row[]=[],blobs:Blob[]=[],bytes=0;
  async function finish(last:boolean){
    requireValid(hashes.length<partLimit,"parts");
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
    const line=JSON.stringify(pages?{...item,draft:await pages.read(item.draft)}:item)+"\n";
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
    if(bytes && (bytes+blob.size>20*MiB || rows.length>=rowLimit))yield await finish(false);
    append(name,blob);
  }
  yield await finish(true);
}

export async function portable(files:File[],pages?:NotePages){
  requireValid(files.length>0 && files.length<=partLimit,"parts");
  const result=empty(),media=new Map<string,Blob>();
  const drafts=new Map<string,Item["draft"]>();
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
        volume+=size;requireValid(volume<=textLimit,"data volume");
        for(const line of decoder.decode(await blob.arrayBuffer()).trim().split("\n")){
          const item=JSON.parse(line) as Item;
          const {source,draft,ordinal,deck,refs}=item;
          requireValid(typeof item.pack==="string" && item.pack.trim() && item.pack.length<=2048 && typeof deck==="string" && Array.isArray(refs) && refs.length<=100 && result.items.length<100000,"item");
          const n=result.items.length;
          add(result,{namespace:source.namespace,collectionId:source.collectionId,noteId:source.noteId},
            {kind:draft.kind,front:draft.front,back:draft.back,explanation:draft.explanation,
              pack:deck,tags:draft.tags,media:[]},refs.map(safeName),new Map([[ordinal,deck]]));
          requireValid(result.items.length===n+1,"ordinal");
          result.items[n].pack=item.pack;
          if(pages){
            const key=sourceKey(result.items[n].source),draft=result.items[n].draft;
            const shared=drafts.get(key);
            if(shared)result.items[n].draft=shared;
            else{pages.put(draft);drafts.set(key,draft);}
          }
        }
      }
    }
    requireValid(pos===content.size,"chunk length");
  }
  pages?.flush();
  result.read=async name=>{const blob=media.get(name);requireValid(blob,"missing media");return blob;};
  return result;
}
