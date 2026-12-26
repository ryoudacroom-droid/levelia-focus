import type { Card, Note, Change } from "./content";
import type { Schedule } from "./engine";
import type { StudyEvent } from "./history";
import type { Session, Attempt } from "./study";
import { localId, type Id } from "./identity";

export type Tables = {
  notes: Note; cards: Card; membership: string; references: string[];
  media: { file: Blob; refs: number }; progress: Schedule; events: StudyEvent & { attempt?: Attempt };
  sessions: Session; preferences: string; changes: Change; cache: Blob;
};
export type Table = keyof Tables;
export const tables: Table[] = ["notes","cards","membership","references","media","progress",
  "events","sessions","preferences","changes","cache"];
type Meta = { libraryId: Id<"library">; generation: string; revision: number;
  recovery?:{generation:string;libraryId:Id<"library">};
  receipt?:{at:number;revision:number;kind:string;fullAt?:number;fullFingerprint?:string};
  applied?:{hash:string;revision:number};
};
type Stored<T> = { scope: string; id: string; value: T };
export function request<T>(r: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

function activeDay(event:Tables["events"]){
  return event.kind==="grade" && event.attempt && !event.attempt.reversed ? event.day : undefined;
}
function addIndexes(events:IDBObjectStore){
  events.createIndex("day",["scope","value.day"]);
  events.createIndex("activity",["scope","activeDay","value.attempt.pack"]);
}

function open() {
  const r = indexedDB.open("levelia_flashcards", 2);
  r.onupgradeneeded = () => {
    const db = r.result;
    if(db.objectStoreNames.contains("libraries")){
      const events=r.transaction!.objectStore("events");
      addIndexes(events);
      const cursor=events.openCursor();
      cursor.onsuccess=()=>{
        const row=cursor.result;
        if(!row)return;
        row.update({...row.value,activeDay:activeDay(row.value.value)});
        row.continue();
      };
      return;
    }
    db.createObjectStore("libraries");
    for (const name of tables) {
      const store = db.createObjectStore(name, { keyPath: ["scope","id"] });
      const indexes = name === "cards" ? ["note","pack","search"] :
        name === "progress" ? ["memory.dueAt","dueDay"] : name === "events" ? ["cardId"] : [];
      for (const key of indexes) store.createIndex(key, ["scope","value." + key]);
      if(name==="events")addIndexes(store);
      if (name === "notes") store.createIndex("source", ["scope","source"], { unique: true });
    }
  };
  return request(r);
}

export class Records {
  constructor(private readonly tx: IDBTransaction, readonly scope: string) {}
  count(table:Table,prefix=""){
    return request(this.tx.objectStore(table).count(IDBKeyRange.bound([this.scope,prefix],[this.scope,prefix+"\uffff"])));
  }
  clearMarkers(prefix:"dirty-card:"|"dirty-grade:"){
    return request(this.tx.objectStore("preferences").delete(IDBKeyRange.bound([this.scope,prefix],[this.scope,prefix+"\uffff"])));
  }
  async inactiveBytes(table: Table) {
    const [owner] = JSON.parse(this.scope);
    const prefix = JSON.stringify([owner]).slice(0,-1) + ",";
    const store = this.tx.objectStore(table);
    const ranges = [
      IDBKeyRange.bound([prefix],[this.scope],false,true),
      IDBKeyRange.bound([this.scope,[]],[prefix+"\uffff"]),
    ];
    let bytes = 0;
    for (const range of ranges) {
      await new Promise<void>((resolve,reject)=>{
        const cursor = store.openCursor(range);
        cursor.onerror = ()=>reject(cursor.error);
        cursor.onsuccess = ()=>{
          const item = cursor.result;
          if (!item) return resolve();
          const { value } = item.value;
          bytes += table === "media" ? value.file.size : table === "cache" ? value.size :
            new Blob([JSON.stringify(value)]).size;
          item.continue();
        };
      });
    }
    return bytes;
  }
  async get<K extends Table>(table: K, id: string): Promise<Tables[K] | undefined> {
    return (await request(this.tx.objectStore(table).get([this.scope,id])))?.value;
  }
  put<K extends Table>(table: K, id: string, value: Tables[K], source?: string) {
    const day=table==="events"?activeDay(value as Tables["events"]):undefined;
    return request(this.tx.objectStore(table).put({ scope: this.scope, id, value, source, activeDay:day }));
  }
  remove(table: Table, id: string) {
    return request(this.tx.objectStore(table).delete([this.scope,id]));
  }
  clearStaging(table:Table){
    return request(this.tx.objectStore(table).delete(IDBKeyRange.bound([this.scope],[this.scope,[]])));
  }
  async index(table: "cards" | "notes", index: string, key: string) {
    const store = this.tx.objectStore(table).index(index);
    return request<Stored<Card | Note>[]>(store.getAll([this.scope,key]));
  }
  async onDay(day:string):Promise<Tables["events"][]>{
    const index=this.tx.objectStore("events").index("day");
    return (await request(index.getAll([this.scope,day]))).map(r=>r.value);
  }
  activity(pack:string){
    const counts=new Map<string,number>(),packs=new Set<string>();
    const index=this.tx.objectStore("events").index("activity");
    const cursor=index.openKeyCursor(IDBKeyRange.bound([this.scope],[this.scope,[]]),"nextunique");
    return new Promise<{counts:Map<string,number>;packs:Set<string>}>((resolve,reject)=>{
      cursor.onerror=()=>reject(cursor.error);
      cursor.onsuccess=()=>{
        const row=cursor.result;
        if(!row)return resolve({counts,packs});
        const [,day,name]=row.key as string[];
        packs.add(name);
        if(!pack||pack===name){
          const grades=index.count(row.key);
          grades.onsuccess=()=>counts.set(day,(counts.get(day)??0)+grades.result);
          grades.onerror=()=>reject(grades.error);
        }
        row.continue();
      };
    });
  }
  async history(card: string): Promise<Tables["events"][]> {
    const rows = await request(this.tx.objectStore("events").index("cardId").getAll([this.scope,card]));
    return rows.map(row => row.value);
  }
  async page<K extends Table>(table: K, after = "", size = 100): Promise<Stored<Tables[K]>[]> {
    const range = IDBKeyRange.bound([this.scope,after],[this.scope,[]],true);
    return request(this.tx.objectStore(table).getAll(range,size));
  }
}

// Scope never follows a mutable global auth value. Abort open writes on unmount.
export class Database {
  async discard(generation:string){
    if(!generation || generation==="initial")throw Error("generation");
    await this.run(true,async (r,m)=>{
      if(m.generation===generation||m.recovery?.generation===generation)return;
      for(const table of tables)await r.clearStaging(table);
    },generation);
  }
  private transactions = new Set<IDBTransaction>();
  private closed = false;
  constructor(readonly owner: string) {
    if (!owner) throw Error("owner");
  }
  close() {
    this.closed = true;
    for (const tx of this.transactions) {
      try { tx.abort(); } catch { /* already committed */ }
    }
  }
  async run<T>(write: boolean, work: (r: Records, meta: Meta) => Promise<T>, staging?: string): Promise<T> {
    const db = await open();
    if (this.closed) { db.close(); throw Error("closed"); }
    const tx = db.transaction(["libraries", ...tables], write ? "readwrite" : "readonly");
    this.transactions.add(tx);
    db.close();
    const done = new Promise<void>((resolve,reject) => {
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error ?? Error("aborted"));
    });
    try {
      const store = tx.objectStore("libraries");
      const meta: Meta = await request(store.get(this.owner)) ?? {
        libraryId: localId(this.owner,"library","default"), generation: "initial", revision: 0,
      };
      const scope = JSON.stringify([this.owner, staging ?? meta.generation]);
      const result = await work(new Records(tx,scope),meta);
      if (write && !staging) await request(store.put({ ...meta, revision: meta.revision + 1 },this.owner));
      await done;
      return result;
    } catch (error) {
      try { tx.abort(); } catch { /* request already aborted */ }
      await done.catch(() => {});
      throw error;
    } finally { this.transactions.delete(tx); }
  }
}
