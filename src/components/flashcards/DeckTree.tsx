import { ChevronRight, Folder, Layers3, Play } from "lucide-react";
import { pathParts } from "../../lib/flashcards/sources";

type Pack = { pack:string; states:number[]; due:number; touched:number };
type Branch = {
  name:string; children:Map<string,Branch>; decks:Pack[]; fresh:number; due:number;
};

export function deckPath(name:string) {
  const parts=pathParts(name);
  return parts.length ? parts : [name];
}

function branch(name:string):Branch {
  return {name, children:new Map(), decks:[], fresh:0, due:0};
}

function tree(list:Pack[]) {
  const root=branch("");
  for(const item of list){
    let node=root;
    for(const part of deckPath(item.pack)){
      if(!node.children.has(part))node.children.set(part,branch(part));
      node=node.children.get(part)!;
      node.fresh+=item.states[0];
      node.due+=item.due;
    }
    // Preserve exact pack identities even if two separators render the same path.
    node.decks.push(item);
  }
  return root;
}

type Props={list:Pack[];ar:boolean;start(name:string):void;details(name:string):void};
export function DeckTree({list,ar,start,details}:Props){
  const t=(en:string,arabic:string)=>ar?arabic:en;
  const order=new Intl.Collator(ar?"ar":"en",{numeric:true});
  function counts(fresh:number,due:number){
    return <span className="flex flex-wrap gap-x-3 text-xs font-medium">
      <span className="text-sky-300">{fresh} {t("new","جديدة")}</span>
      <span className="text-emerald-300">{due} {t("due","مستحقة")}</span>
    </span>;
  }
  function row(deck:Pack,name:string){
    return <div className="flex items-center gap-1 py-1">
      <button className="flex min-w-0 flex-1 items-center gap-2 text-start" onClick={()=>details(deck.pack)}>
        <Layers3 size={17} className="shrink-0 text-sky-300"/>
        <span className="min-w-0"><bdi className="block wrap-anywhere">{name}</bdi>{counts(deck.states[0],deck.due)}</span>
      </button>
      <button className="primary me-2 flex shrink-0 items-center gap-1 text-sm" onClick={()=>start(deck.pack)}>
        <Play size={14} fill="currentColor"/>{deck.touched?t("Continue","كمّل"):t("Study","ذاكر")}
      </button>
    </div>;
  }
  function children(node:Branch,depth:number):React.ReactNode{
    return [...node.children.values()].sort((a,b)=>order.compare(a.name,b.name)).map(n=>
      <div key={n.name} className="border-b border-border-subtle last:border-0">
        {n.children.size || n.decks.length>1 ? <details>
          <summary className="flex min-h-16 cursor-pointer list-none items-center gap-2 px-3 py-2 [&::-webkit-details-marker]:hidden [&:is(details[open]>summary)>svg:first-child]:rotate-90">
            <ChevronRight size={16} className="shrink-0 rtl:-rotate-180"/>
            <Folder size={19} className="shrink-0 text-amber-300"/>
            <span className="min-w-0"><bdi className="block font-semibold wrap-anywhere">{n.name}</bdi>{counts(n.fresh,n.due)}</span>
          </summary>
          <div className={depth<3?"ms-3 border-s border-border-subtle":""}>
            {n.decks.map(deck=><div key={deck.pack}>{row(deck,n.decks.length>1?deck.pack:t("Direct cards","بطاقات المجلد"))}</div>)}
            {children(n,depth+1)}
          </div>
        </details> : row(n.decks[0],n.name)}
      </div>);
  }
  return <div className="rounded-2xl border border-border-subtle bg-surface">{children(tree(list),0)}</div>;
}
