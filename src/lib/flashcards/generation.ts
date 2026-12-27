import { Database, tables, type Tables, type Table } from "./database";
import { assertOwner, sourceKey, type Id } from "./identity";
import { attachment, generate } from "./content";
import { initialSchedule } from "./engine";

type Durable = Exclude<Table,"cache">;
type Entry = { [K in Durable]: { table: K; id: string; value: Tables[K] } }[Durable];
type Manifest = { version: 1; owner: string; libraryId: Id<"library">; count: number };

// Input is a decoded, schema-checked local backup. The byte transport has no DB access.
// Validate cross-record links before exposing a replacement to any reader.
export async function restore(db: Database, manifest: Manifest, entries: AsyncIterable<Entry>) {
  if (manifest.version !== 1 || manifest.owner !== db.owner) throw Error("owner");
  assertOwner(db.owner,"library",manifest.libraryId);
  const revision = await db.run(false,async (_,meta)=>meta.revision);
  const generation = crypto.randomUUID();
  let count = 0;
  for await (const entry of entries) {
    if (!tables.includes(entry.table) || !entry.id || ++count > manifest.count) throw Error("manifest");
    if (entry.table === "media" && (await attachment(entry.value.file)).id !== entry.id) throw Error("digest");
    if (entry.table === "notes") {
      assertOwner(db.owner,"note",entry.id);
      if (entry.value.id !== entry.id) throw Error("note");
      generate(entry.value);
    }
    if (entry.table === "cards") {
      assertOwner(db.owner,"card",entry.id);
      if (entry.value.id !== entry.id) throw Error("card");
    }
    if (entry.table === "events") {
      assertOwner(db.owner,"event",entry.id);
      if (entry.value.eventId !== entry.id) throw Error("event");
    }
    await db.run(true,async r=>{
      if (await r.get(entry.table,entry.id) !== undefined) throw Error("duplicate");
      // Imported history is not a fresh reward. Leave the decoded backup untouched.
      const value=entry.table==="events" && entry.value.attempt?.unit
        ? {...entry.value,attempt:{...entry.value.attempt,unit:undefined}} : entry.value;
      await r.put(entry.table,entry.id,value,
        entry.table === "notes" && entry.value.source ? sourceKey(entry.value.source) : undefined);
    },generation);
  }
  if (!count || count !== manifest.count) throw Error("incomplete");
  await validateGeneration(db,generation);
  await db.run(true,async (_,meta)=>{
    if (meta.revision !== revision) throw Error("stale");
    meta.generation = generation;
    meta.libraryId = manifest.libraryId;
  });
}

export async function validateGeneration(db: Database,generation: string,check=()=>{},progress?:(n:number)=>void) {
  let processed=0;
  const refs = new Map<string,number>();
  const version = initialSchedule(Date.now());
  for (const table of ["notes","cards","events","media"] as const) {
    let after = "";
    for (;;) {
      check();
      const last = await db.run(false,async r=>{
        const page = await r.page(table,after,table==="media"?1:50);
        await Promise.all(page.map(async ({ id,value })=>{
          if (table === "notes") {
            const note = value as Tables["notes"];
            const links = await r.get("references",id);
            if (!links || JSON.stringify(links)!==JSON.stringify(note.media)) throw Error("links");
            for (const key of links) refs.set(key,(refs.get(key)??0)+1);
            const cards = (await r.index("cards","note",id)).map(row=>row.value as Tables["cards"]);
            for (const part of generate(note)) {
              if (cards.filter(c=>c.slot===part.slot && !c.omitted).length!==1) throw Error("slot");
            }
          } else if (table === "cards") {
            const card = value as Tables["cards"];
            const state = await r.get("progress",id);
            if (!await r.get("notes",card.note) || await r.get("membership",id)!==card.pack ||
                state?.engine!==version.engine || state.policyVersion!==version.policyVersion ||
                !Number.isFinite(state.memory.dueAt)) throw Error("incomplete card");
          } else if (table === "events") {
            const event = value as Tables["events"];
            if (!await r.get("cards",event.cardId)) throw Error("event target");
          } else {
            if ((value as Tables["media"]).refs!==refs.get(id)) throw Error("reference count");
            refs.delete(id);
          }
        }));
        processed+=page.length;
        if(processed%500<page.length)progress?.(processed);
        return page.at(-1)?.id;
      },generation);
      if (!last) break;
      after = last;
    }
  }
  if (refs.size) throw Error("missing media");
}
