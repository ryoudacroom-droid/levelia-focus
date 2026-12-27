import type { Draft } from "./content";
import { encode, MiB, requireValid } from "./sources";

type TextPair = [string,string];
const pageLimit=512*1024;
type Page = { blob?: Blob };
type Location = { page:Page; index:number; bytes:number };

// Only the import worker uses paged drafts. Keep tags and identity in the index,
// and decode at most one page of question/answer pairs on demand.
export class NotePages {
  private locations=new WeakMap<Draft,Location>();
  private page:Page={};
  private lines:string[]=[];
  private size=0;
  private total=0;
  private cached?:Page;
  private values:TextPair[]=[];

  put(draft:Draft){
    const line=JSON.stringify([draft.front,draft.back]);
    const bytes=encode(line).length;
    this.total+=bytes;
    requireValid(this.total<=192*MiB,"expanded note text");
    // An oversized individual pair gets a page of its own (field limits still apply).
    if(this.size+bytes+1>pageLimit)this.flush();
    this.locations.set(draft,{page:this.page,index:this.lines.length,bytes});
    this.lines.push(line);
    this.size+=bytes+1;
    draft.front=draft.back="";
    if(this.size>=pageLimit || this.lines.length>=512)this.flush();
  }

  flush(){
    if(!this.lines.length)return;
    this.page.blob=new Blob(["[",this.lines.join(","),"]"]);
    this.lines=[];
    this.size=0;
    this.page={};
  }

  bytes(draft:Draft){return this.locations.get(draft)?.bytes??0;}

  async read(draft:Draft):Promise<Draft>{
    const loc=this.locations.get(draft);
    if(!loc)return draft;
    if(loc.page!==this.cached){
      requireValid(loc.page.blob,"incomplete note page");
      this.values=JSON.parse(await loc.page.blob.text());
      this.cached=loc.page;
    }
    const [front,back]=this.values[loc.index];
    return {...draft,front,back};
  }
}
