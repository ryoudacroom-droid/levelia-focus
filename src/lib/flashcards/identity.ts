type Kind = "library" | "note" | "card" | "event";
export type Id<K extends Kind> = string & { readonly kind: K };

function part(value: string) {
  if (!value.trim()) throw new Error("Missing identity component");
  return encodeURIComponent(value);
}

// Generate once and persist. Independent installations may allocate different IDs.
export function localId<K extends Kind>(owner: string, kind: K, nonce: string = crypto.randomUUID()): Id<K> {
  return `fc1/${part(owner)}/${kind}/${part(nonce)}` as Id<K>;
}

export function assertOwner(owner: string, kind: Kind, id: string) {
  if (!id.startsWith(`fc1/${part(owner)}/${kind}/`)) throw new Error("Invalid owner or ID kind");
}

// Only immutable upstream identifiers belong here. Omit source for unidentified imports.
// A generation ID identifies a template/cloze, independently of the current pack.
export type SourceNote = { namespace: string; collectionId: string; noteId: string };
export type SourceCard = SourceNote & { generationId: string };

export function sourceKey(source: SourceNote | SourceCard) {
  const parts = [source.namespace, source.collectionId, source.noteId];
  if ("generationId" in source) parts.push(source.generationId);
  return "source1/" + parts.map(part).join("/");
}

export type CardIdentity = {
  owner: string;
  libraryId: Id<"library">;
  noteId: Id<"note">;
  cardId: Id<"card">;
  source?: SourceCard;
};
