import { initialSchedule, studyDay, transition, type Grade, type Preset, type Schedule } from "./engine";
import { assertOwner, type CardIdentity, type Id } from "./identity";

// The caller allocates sequence numbers per owner/device, across all cards.
export type Stamp = {
  eventId: Id<"event">;
  deviceId: string;
  sequence: number;
  parentRevision: Id<"event"> | null;
  at: number;
};

type Envelope = Stamp & { cardId: Id<"card">; day: string };
export type GradeEvent = Envelope & ReturnType<typeof transition> & {
  kind: "grade";
  rating: Grade;
  before: Schedule;
};
export type UndoEvent = Envelope & { kind: "undo"; original: Id<"event"> };
export type StudyEvent = GradeEvent | UndoEvent;

export type StudyCard = CardIdentity & {
  schedule: Schedule;
  history: readonly StudyEvent[];
};

export function createCard(identity: CardIdentity, at: number): StudyCard {
  assertOwner(identity.owner, "library", identity.libraryId);
  assertOwner(identity.owner, "note", identity.noteId);
  assertOwner(identity.owner, "card", identity.cardId);
  return { ...identity, schedule: initialSchedule(at), history: [] };
}

function latest(card: StudyCard) {
  return card.history[card.history.length - 1];
}

function check(card: StudyCard, stamp: Stamp) {
  assertOwner(card.owner, "event", stamp.eventId);
  if (!stamp.deviceId.trim() || !Number.isSafeInteger(stamp.sequence) || stamp.sequence < 1 ||
      !Number.isFinite(new Date(stamp.at).getTime())) throw new Error("Invalid event stamp");
  if (card.history.some(event => event.eventId === stamp.eventId)) return false;
  if (stamp.parentRevision !== (latest(card)?.eventId ?? null)) throw new Error("Stale revision");
  if (card.history.some(e => e.deviceId === stamp.deviceId && e.sequence >= stamp.sequence)) {
    throw new Error("Stale device sequence");
  }
  return true;
}

function append<T extends StudyCard>(card: T, event: StudyEvent, schedule: Schedule): T {
  return { ...card, schedule, history: [...card.history, event] };
}

export function grade<T extends StudyCard>(card: T, stamp: Stamp, rating: Grade, preset?: Preset): T {
  if (!check(card, stamp)) return card;
  const event: GradeEvent = {
    ...stamp, cardId: card.cardId, day: studyDay(stamp.at), kind: "grade", rating,
    before: card.schedule, ...transition(card.schedule, stamp.at, rating, preset),
  };
  return append(card, event, event.after);
}

// Replay the recorded outcome, even if the device timezone or engine has changed.
// Undo is deliberately limited to the latest grade to avoid orphaning descendants.
export function replay<T extends StudyCard>(card: T, event: StudyEvent): T {
  if (event.cardId !== card.cardId) throw new Error("Wrong target");
  if (!check(card, event)) return card;
  if (event.kind === "grade") return append(card, event, event.after);
  const last = latest(card);
  if (last?.kind !== "grade" || last.eventId !== event.original) throw new Error("Invalid undo");
  return append(card, event, last.before);
}

export function undo<T extends StudyCard>(card: T, stamp: Stamp, original: Id<"event">): T {
  return replay(card, { ...stamp, cardId: card.cardId, day: studyDay(stamp.at), kind: "undo", original });
}
