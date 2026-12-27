import { Database, Records, tables } from "./database";
import { attachment, generate, matches, type Card, type Draft, type Note, type Query, type Row, type ChangeLog } from "./content";
import { localId, sourceKey, type SourceNote } from "./identity";
import { initialSchedule, studyDay } from "./engine";
import { validateGeneration } from "./generation";

export type Action = "favorite" | "flagged" | "suspended" | "bury" | "unbury" | "resume" |
  "move" | "delete" | "restore" | "reset" | "duplicate" | "copyCard" | "tagNote" | "deleteNote" | "restoreNote";
type Files = Map<string, Blob>;
function change(r: Records, operation: string, targets: string[]) {
  const id = crypto.randomUUID();
  return r.put("changes", id, { id, operation, targets, at: Date.now() });
}
async function siblings(r: Records, note: string): Promise<Card[]> {
  return (await r.index("cards","note",note)).map(row => row.value as Card);
}
async function saveCard(r: Records, card: Card) {
  await r.put("cards",card.id,card);
  await r.put("membership",card.id,card.pack);
  await r.put("preferences","dirty-card:"+card.id,"1");
}
async function media(r: Records, note: Note, files: Files) {
  const before = await r.get("references",note.id) ?? [];
  for (const id of new Set([...before,...note.media])) {
    const item = await r.get("media",id);
    const file = item?.file ?? files.get(id);
    if (!file) throw Error("media");
    const refs = (item?.refs ?? 0) + Number(note.media.includes(id)) - Number(before.includes(id));
    if (refs > 0) await r.put("media",id,{ file, refs });
    else await r.remove("media",id);
  }
  await r.put("references",note.id,note.media);
}

export class Library extends Database implements ChangeLog {
  private results?: { key: string; ids: string[]; packs: string[] };
  private async writeNote(r: Records, draft: Draft, files: Files, previous?: Note, source?: SourceNote) {
    const note: Note = {
      ...draft, id: previous?.id ?? localId(this.owner,"note"), revision: crypto.randomUUID(),
      source: source ?? previous?.source, edited: !source, media: [...new Set(draft.media)],
    };
    if(previous?.originals && note.originals){
      const incoming=new Set(note.originals.map(s=>s.slot));
      note.originals=[...note.originals,...previous.originals.filter(s=>!incoming.has(s.slot))];
    }
    const slots = generate(note);
    const old = await siblings(r,note.id);
    await media(r,note,files);
    await r.put("notes",note.id,note,note.source && sourceKey(note.source));
    for (const part of slots) {
      const prior = old.find(c => c.slot === part.slot);
      const id = prior?.id ?? localId(this.owner,"card");
      const origin=note.originals?.find(s=>s.slot===part.slot);
      await saveCard(r,{ id, note: note.id, ...prior, ...part, omitted: false,tags:note.tags,
        pack:(source?origin?.pack:undefined)??prior?.pack??draft.pack,originalDeck:origin?.deck??prior?.originalDeck,
        ordinal:origin?.ordinal??prior?.ordinal });
      if (!prior) await r.put("progress",id,initialSchedule(Date.now()));
    }
    for (const c of old) {
      if (!slots.some(s => s.slot === c.slot)) await saveCard(r,{ ...c, omitted: true });
    }
    await change(r,"note",[note.id]);
    return note;
  }
  // Read matches again inside the confirmation transaction to serialize competing tabs.
  questions(items:import("./quiz").Candidate[],destination?:string){
    return this.run(destination!==undefined,async r=>{
      const key=(front:string,back:string)=>JSON.stringify([front.trim(),back.trim()]);
      const matches=new Map<string,string>();
      const wanted=new Set(items.map(i=>key(i.draft.front,i.draft.back)));
      let after="";
      for(;;){
        const page=await r.page("cards",after);
        if(!page.length)break;
        for(const {value:c} of page){
          after=c.id;
          const k=key(c.question,c.answer);
          if(wanted.has(k))matches.set(k,c.question+" · "+c.answer);
        }
      }
      const result=[];
      for(const item of items){
        const {source,draft}=item;
        const prior=(await r.index("notes","source",sourceKey(source)))[0]?.value as Note|undefined;
        const k=key(draft.front,draft.back);
        const existing=prior?prior.front+" · "+prior.back:matches.get(k);
        if(destination!==undefined && item.selected && !existing){
          await this.writeNote(r,{...draft,pack:destination.trim()},new Map(),undefined,source);
          matches.set(k,draft.front);
        }
        result.push({...item,existing,selected:!existing && item.selected});
      }
      return result;
    });
  }
  save(draft: Draft, files: Files, previous?: Note) {
    return this.run(true,async r => {
      if (previous && (await r.get("notes",previous.id))?.revision !== previous.revision) throw Error("stale");
      return this.writeNote(r,draft,files,previous);
    });
  }
  detail(id: string) {
    return this.run(false,async r => {
      const note = await r.get("notes",id);
      if (!note) throw Error("missing");
      const cards = await siblings(r,id);
      const files = new Map<string,Blob>();
      for (const key of note.media) {
        const item = await r.get("media",key);
        if (item) files.set(key,item.file);
      }
      return { note, cards, files };
    });
  }
  browse(query: Query, start: number, limit: number, at = Date.now()) {
    return this.run(false,async (r,meta) => {
      // Keep only matching keys outside React. Time-sensitive filters must be rechecked.
      const key = JSON.stringify([meta.revision,query,studyDay(at)]);
      if (this.results?.key === key && !["due","scheduled"].includes(query.filter)) {
        const { ids,packs } = this.results;
        const rows = await Promise.all(ids.slice(start,start+limit).map(async id => {
          const [card,schedule] = await Promise.all([r.get("cards",id),r.get("progress",id)]);
          if (!card || !schedule) throw Error("missing");
          return { card,schedule };
        }));
        return { total:ids.length, rows, packs };
      }
      let after = "";
      const ids: string[] = [];
      const rows: Row[] = [], packs = new Set<string>();
      for (;;) {
        const page = await r.page("cards",after);
        if (!page.length) break;
        const states = await Promise.all(page.map(c => r.get("progress",c.id)));
        page.forEach(({ value: card },i) => {
          after = card.id;
          packs.add(card.pack);
          const schedule = states[i];
          if (schedule && matches({ card,schedule },query,at)) {
            if (ids.length >= start && rows.length < limit) rows.push({ card,schedule });
            ids.push(card.id);
          }
        });
      }
      this.results = { key,ids,packs:[...packs].sort() };
      return { total:ids.length, rows, packs:this.results.packs };
    });
  }
  act(ids: string[], action: Action, pack = "", at = Date.now()) {
    return this.run(true,async r => {
      const visited = new Set<string>();
      for (const id of new Set(ids)) {
        const c = await r.get("cards",id);
        if (!c) throw Error("missing");
        const note = await r.get("notes",c.note);
        if (!note) throw Error("missing");
        if (action.endsWith("Note") || action === "duplicate") {
          if (visited.has(note.id)) continue;
          visited.add(note.id);
        }
        switch (action) {
          case "copyCard":
            await this.writeNote(r,{ front:c.question,back:c.answer,kind:"basic",tags:note.tags,
              explanation:note.explanation,media:note.media,pack:c.pack },new Map());
            continue;
          case "tagNote":
            if (!pack.trim()) throw Error("invalid");
            await this.writeNote(r,{ ...note,tags:[...new Set([...note.tags,pack.trim()])] },new Map(),note);
            continue;
          case "duplicate": {
            const { front, back, tags, media, kind } = note;
            await this.writeNote(r,{ front, back, tags, media, kind, explanation:note.explanation,pack: c.pack },new Map());
            continue;
          }
          case "deleteNote": case "restoreNote": {
            if (action === "restoreNote" && !note.deleted) throw Error("restoreCard");
            const deleted = action === "deleteNote" ? at : undefined;
            for (const sibling of await siblings(r,note.id)) {
              if (sibling.deleted === note.deleted) await saveCard(r,{ ...sibling, deleted });
            }
            note.deleted = deleted;
            break;
          }
          case "delete": c.deleted = at; break;
          case "restore": if (note.deleted) throw Error("restoreNote"); delete c.deleted; break;
          case "reset": await r.put("progress",id,initialSchedule(at)); break;
          case "bury": delete c.autoBurial; c.buried = studyDay(at); break;
          case "unbury": delete c.autoBurial; delete c.buried; break;
          case "resume": c.suspended = false; break;
          case "suspended": c.suspended = true; break;
          case "move": if (!pack.trim()) throw Error("invalid"); c.pack = pack.trim(); break;
          default: c[action] = !c[action];
        }
        if (!action.endsWith("Note")) await saveCard(r,c);
        note.edited = true;
        note.revision = crypto.randomUUID();
        await r.put("notes",note.id,note,note.source && sourceKey(note.source));
      }
      await change(r,action,ids);
    });
  }

  // Copy a consistent base in bounded transactions. Any concurrent edit prevents activation.
  async importNotes(input: AsyncIterable<{ source: SourceNote; draft: Draft; files: Files }>,
    options:{job?:string;signal?:AbortSignal;revision?:number;phase?:(s:string,processed?:number)=>void}={}) {
    const generation = options.job??crypto.randomUUID();
    const revision = await this.run(false,async (_,m) => m.revision);
    if(options.revision!==undefined && options.revision!==revision)throw Error("stale");
    const check=()=>options.signal?.throwIfAborted();
    let applied=0,copied=0;
    try {
    for (const table of tables) {
      if (table === "cache") continue;
      let after = "";
      for (;;) {
        check();
        const page = await this.run(false,r => r.page(table,after,table === "media" ? 1 : 100));
        if (!page.length) break;
        await this.run(true,async r => {
          await Promise.all(page.map(row=>r.put(table,row.id,row.value,
            table === "notes" && (row.value as Note).source ? sourceKey((row.value as Note).source!) : undefined)));
        },generation);
        copied+=page.length;
        if(copied%500<page.length)options.phase?.("copying",copied);
        after = page[page.length - 1].id;
      }
    }
    type Input={source:SourceNote;draft:Draft;files:Files};
    const batch:Input[]=[];
    const flush=async()=>{
      check();
      if(!batch.length)return;
      await this.run(true,async r=>{
        // Independent new text notes share no media counters or prior records.
        // Queue their IDB requests together, still in this single staging transaction.
        const keys=batch.map(item=>sourceKey(item.source));
        if(batch.every(item=>!item.draft.media.length) && new Set(keys).size===batch.length){
          const matches=await Promise.all(keys.map(key=>r.index("notes","source",key)));
          if(matches.every(rows=>!rows.length)){
            check();
            await Promise.all(batch.map(({source,draft,files})=>this.writeNote(r,draft,files,undefined,source)));
            for(const {draft} of batch)applied+=generate(draft).length;
            return;
          }
        }
        for(const {source,draft,files} of batch){
          check();
          const prior=(await r.index("notes","source",sourceKey(source)))[0]?.value as Note|undefined;
          if(!prior?.edited && !prior?.deleted){
            await this.writeNote(r,draft,files,prior,source);
            applied+=generate(draft).length;
          }
        }
      },generation);
      batch.length=0;
    };
    for await (const item of input) {
      const {files}=item;
      for (const [id,file] of files) {
        if ((await attachment(file)).id !== id) throw Error("invalid digest");
      }
      batch.push(item);
      if(batch.length>=80||files.size)await flush();
    }
    await flush();
    options.phase?.("validation");
    await validateGeneration(this,generation,check,n=>options.phase?.("validation",n));
    check();
    options.phase?.("saving");
    await this.run(true,async (_,meta) => {
      check();
      if (meta.revision !== revision) throw Error("stale");
      meta.recovery = {generation:meta.generation,libraryId:meta.libraryId};
      meta.generation = generation;
    });
    return applied;
    }catch(error){
      await this.discard(generation).catch(()=>{});
      throw error;
    }
  }
  async *pending() {
    let after = "";
    for (;;) {
      const page = await this.run(false,r => r.page("changes",after));
      if (!page.length) return;
      for (const row of page) { after = row.id; yield row.value; }
    }
  }
  acknowledge(ids: string[]) {
    return this.run(true,async r => { for (const id of ids) await r.remove("changes",id); });
  }
  usage(includeInactive=true,progress?:(n:number)=>void) {
    return this.run(false,async r => {
      let processed=0;
      const encoder=new TextEncoder();
      const sizes = { content: 0, media: 0, progress: 0, cache: 0, inactive: 0 };
      for (const table of tables) {
        if(includeInactive)sizes.inactive += await r.inactiveBytes(table);
        let after = "";
        for (;;) {
          const page = await r.page(table,after,table==="media"||table==="cache"?20:100);
          if (!page.length) break;
          processed+=page.length;
          if(processed%1000<page.length)progress?.(processed);
          for (const row of page) {
            after = row.id;
            if (table === "media") sizes.media += (row.value as { file: Blob }).file.size;
            else if (table === "cache") sizes.cache += (row.value as Blob).size;
            else {
              const key = ["progress","events","sessions","changes"].includes(table) ? "progress" : "content";
              sizes[key] += encoder.encode(JSON.stringify(row.value)).length;
            }
          }
        }
      }
      return sizes;
    });
  }
  clearCache() {
    return this.run(true,async r => {
      for (;;) {
        const page = await r.page("cache");
        if (!page.length) return;
        for (const row of page) await r.remove("cache",row.id);
      }
    });
  }
}
