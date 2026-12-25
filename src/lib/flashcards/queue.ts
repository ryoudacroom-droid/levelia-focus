import { isStep, State, studyDay } from "./engine";
import type { StudyCard } from "./history";
import type { Id } from "./identity";

export type QueueCard = StudyCard & {
  packId: string;
  topics: readonly string[];
  suspended?: boolean;
  trashed?: boolean;
  buriedOn?: string | null;
};
export type Scope = { owner: string; libraryId: Id<"library"> } & (
  { packId: string } | { topicId: string }
);
export type Batch = {
  scope: Scope;
  admitted: readonly Id<"card">[];
  reviewCount: number;
};
export type Order = "reviews-first" | "interleave" | "new-first";

function eligible(card: QueueCard, today: string) {
  return !card.suspended && !card.trashed && (!card.buriedOn || card.buriedOn < today);
}

function interday(card: QueueCard, today: string) {
  const { gradedDay, dueDay } = card.schedule;
  return gradedDay !== null && (gradedDay < today || gradedDay < dueDay);
}

export function bury(card: QueueCard, at: number): QueueCard {
  return { ...card, buriedOn: studyDay(at) };
}

export function unbury(card: QueueCard): QueueCard {
  return { ...card, buriedOn: null };
}

export function suspend(card: QueueCard, suspended = true): QueueCard {
  return { ...card, suspended };
}

// Apply to the whole library after a grade, before filtering by scope.
export function burySiblings(cards: readonly QueueCard[], graded: StudyCard, at: number, enabled = false) {
  const today = studyDay(at);
  return cards.map(card => {
    if (!enabled || card.owner !== graded.owner || card.libraryId !== graded.libraryId ||
        card.noteId !== graded.noteId || card.cardId === graded.cardId || !eligible(card, today)) return card;
    if (isStep(card.schedule) && !interday(card, today)) return card;
    if (card.schedule.memory.state === State.Review && card.schedule.dueDay > today) return card;
    return bury(card, at);
  });
}

function byDue(a: QueueCard, b: QueueCard) {
  return a.schedule.memory.dueAt - b.schedule.memory.dueAt ||
    (a.cardId === b.cardId ? 0 : a.cardId < b.cardId ? -1 : 1);
}

function collect(cards: readonly QueueCard[], scope: Scope, at: number) {
  const today = studyDay(at);
  const seen = new Set<string>();
  const fresh: QueueCard[] = [], reviews: QueueCard[] = [], intra: QueueCard[] = [], inter: QueueCard[] = [];
  let next: QueueCard | undefined;
  for (const card of cards) {
    if (card.owner !== scope.owner || card.libraryId !== scope.libraryId || !eligible(card, today)) continue;
    if ("packId" in scope ? card.packId !== scope.packId : !card.topics.includes(scope.topicId)) continue;
    if (seen.has(card.cardId)) continue;
    seen.add(card.cardId);
    const { memory, dueDay } = card.schedule;
    if (memory.state === State.New) fresh.push(card);
    else if (memory.state === State.Review) {
      if (dueDay <= today) reviews.push(card);
    } else if (memory.dueAt <= at) {
      (interday(card, today) ? inter : intra).push(card);
    } else if (studyDay(memory.dueAt) === today && (!next || byDue(card, next) < 0)) {
      next = card;
    }
  }
  reviews.sort((a, b) => a.schedule.dueDay.localeCompare(b.schedule.dueDay) || byDue(a, b));
  return { fresh: fresh.sort(byDue), reviews, intra: intra.sort(byDue), inter: inter.sort(byDue), next };
}

// Call only on explicit admission. Persist the result and pass it back on reopen.
export function requestBatch(cards: readonly QueueCard[], scope: Scope, at: number): Batch {
  const { fresh, reviews } = collect(cards, scope, at);
  return { scope, admitted: fresh.slice(0, 20).map(c => c.cardId), reviewCount: reviews.length };
}

function ordered(reviews: QueueCard[], fresh: QueueCard[], batch: Batch | undefined, order: Order) {
  if (order === "new-first") return [...fresh, ...reviews];
  if (order !== "interleave" || !batch || !fresh.length || !reviews.length) return [...reviews, ...fresh];

  // Anchor positions to the original batch so rebuilding after each answer
  // doesn't keep choosing the first category. Newly due reviews remain uncapped.
  const count = Math.max(reviews.length, batch.reviewCount);
  const done = count - reviews.length;
  const result: QueueCard[] = [];
  let i = 0;
  for (const card of fresh) {
    const index = batch.admitted.indexOf(card.cardId);
    const limit = Math.round((index + .5) * count / batch.admitted.length);
    while (i + done < limit) result.push(reviews[i++]);
    result.push(card);
  }
  return result.concat(reviews.slice(i));
}

function sameScope(a: Scope, b: Scope) {
  return a.owner === b.owner && a.libraryId === b.libraryId &&
    ("packId" in a ? "packId" in b && a.packId === b.packId : "topicId" in b && a.topicId === b.topicId);
}

export function buildQueue(cards: readonly QueueCard[], scope: Scope, at: number,
  batch?: Batch, order: Order = "reviews-first") {
  if (batch && !sameScope(batch.scope, scope)) throw new Error("Wrong batch scope");
  const { fresh, reviews, intra, inter, next } = collect(cards, scope, at);
  const admitted = fresh.filter(card => batch?.admitted.includes(card.cardId));
  const entries = [...intra, ...inter, ...ordered(reviews, admitted, batch, order)];
  const early = !entries.length && next && next.schedule.memory.dueAt - at < 20 * 60_000 ? next : null;
  if (early) entries.push(early);
  const canAdd = !admitted.length && fresh.length > 0;
  const status = entries.length ? "ready" : next ? "nothing-now" :
    canAdd ? "batch-finished" : "today-complete";
  return { entries, status, nextAt: next?.schedule.memory.dueAt ?? null, canAdd, early: !!early };
}
