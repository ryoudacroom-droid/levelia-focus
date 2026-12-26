import { State, studyDay, type Schedule } from "./engine";
import type { Id, SourceNote } from "./identity";

export type Draft = {
  kind: "basic" | "reverse" | "cloze";
  front: string; back: string; tags: string[]; pack: string;
  media: string[]; explanation?: string;
  originals?: { slot:string; ordinal:number; deck:string; pack:string }[];
};
export type Note = Draft & {
  id: Id<"note">; revision: string; source?: SourceNote; edited: boolean;
  deleted?: number;
};
export type Card = {
  id: Id<"card">; note: Note["id"]; slot: string; pack: string;
  question: string; answer: string; search: string; originalDeck?:string; ordinal?:number; tags?:string[];
  favorite?: boolean; flagged?: boolean; suspended?: boolean;
  buried?: string; autoBurial?: string; deleted?: number; omitted?: boolean;
};
export type Row = { card: Card; schedule: Schedule };
export const normalize = (s: string) => s.normalize("NFKC").toLowerCase()
  .replace(/[\u064b-\u065f\u0670ـ]/g, "").replace(/[أإآ]/g, "ا").trim();

export function generate(note: Draft) {
  const parts=allSlots(note);
  if(!note.originals)return parts;
  const selected=parts.filter(p=>note.originals!.some(s=>s.slot===p.slot));
  if(!selected.length)throw Error("missing generated card");
  return selected;
}

function allSlots(note: Draft) {
  const { front, back, kind } = note;
  if (!note.pack.trim() || !front.trim() || (kind !== "cloze" && !back.trim())) throw Error("invalid");
  const pair = (slot: string, question: string, answer: string) => ({
    slot, question, answer, search: normalize([question, answer, ...note.tags].join(" ")),
  });
  if (kind !== "cloze") {
    const cards = [pair("front", front, back)];
    if (kind === "reverse") cards.push(pair("reverse", back, front));
    return cards;
  }
  const pattern = /\{\{c([1-9]\d*)::([^{}]+?)\}\}/g;
  const ids = new Set(Array.from(front.matchAll(pattern), m => m[1]));
  if(ids.size>100 || ids.size*front.length>2000000)throw Error("cloze limit");
  if (!ids.size || front.replace(pattern, "").includes("{{c")) throw Error("invalid");
  return [...ids].map(id => pair("c" + id,
    front.replace(pattern, (_, n, text) => n === id ? "[…]" : text),
    front.replace(pattern, "$2") + (back ? "\n" + back : "")));
}

export const filters = ["all","new","learning","review","relearning","due","scheduled","difficult",
  "errors","favorite","flagged","suspended","buried","trash"] as const;
export type Query = { text: string; pack: string; filter: typeof filters[number] };
export function matches({ card, schedule }: Row, query: Query, at: number) {
  const { memory, dueDay } = schedule;
  const today = studyDay(at);
  const text=normalize(query.text);
  const found=text.startsWith("tag:")?card.tags?.some(tag=>normalize(tag)===text.slice(4).trim()):card.search.includes(text);
  if (!!card.deleted !== (query.filter === "trash") || card.omitted ||
      (query.pack && query.pack !== card.pack) || !found) return false;
  const buried = !!card.buried && card.buried >= today;
  const due = memory.state === State.Review ? dueDay <= today : memory.dueAt <= at;
  switch (query.filter) {
    case "due": return !buried && !card.suspended && memory.state !== State.New && due;
    case "scheduled": return memory.state !== State.New && !due;
    case "difficult": return memory.lapses >= 8;
    case "errors": return memory.lapses > 0;
    case "favorite": return !!card.favorite;
    case "flagged": return !!card.flagged;
    case "suspended": return !!card.suspended;
    case "buried": return buried;
    case "all": case "trash": return true;
    default: return filters[memory.state + 1] === query.filter;
  }
}

export async function attachment(file: Blob) {
  if (!/^(image\/(png|jpeg|webp|gif|avif)|audio\/[\w.+-]+)$/.test(file.type)) throw Error("media");
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return { id: Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2,"0")).join(""), file };
}

export interface BackupReader { read(): AsyncIterable<Uint8Array> }
export interface BackupWriter { write(bytes: AsyncIterable<Uint8Array>): Promise<void> }
export type Change = { id: string; operation: string; targets: string[]; at: number };
export interface ChangeLog { pending(): AsyncIterable<Change>; acknowledge(ids: string[]): Promise<void> }
