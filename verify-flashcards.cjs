/* eslint-disable @typescript-eslint/no-require-imports */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const ts = require("typescript");
const fs = require("node:fs");
require.extensions[".ts"] = (mod, file) => mod._compile(ts.transpileModule(fs.readFileSync(file, "utf8"), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText, file);

const { localId, sourceKey } = require("./src/lib/flashcards/identity");
const { createCard, grade, replay, undo } = require("./src/lib/flashcards/history");
const { studyDay, Rating: { Again, Hard, Good, Easy }, State } = require("./src/lib/flashcards/engine");
const { buildQueue, requestBatch, bury, unbury, suspend, burySiblings } = require("./src/lib/flashcards/queue");
const minute = 60000, day = 1440 * minute;
const now = new Date(2026, 5, 12, 12).getTime();
const id = (kind, n) => localId("guest", kind, String(n));
const scope = { owner: "guest", libraryId: id("library", 1), packId: "p" };
function card(n = 1, note = n) {
  return { ...createCard({ ...scope, cardId: id("card", n), noteId: id("note", note) }, now - 50 * day),
    packId: "p", topics: ["a", "b"] };
}
function stamp(c, at) {
  const sequence = c.history.length + 1;
  return { at, sequence, deviceId: "test", eventId: id("event", c.cardId + sequence),
    parentRevision: c.history.at(-1)?.eventId ?? null };
}
const answer = (c, rating, at = now, preset) => grade(c, stamp(c, at), rating, preset);
const memory = c => c.schedule.memory;
const due = c => memory(c).dueAt;
const past = (n, note) => answer(card(n, note), Easy, now - 12 * day);
const queue = (cards, at = now, batch, order) => buildQueue(cards, scope, at, batch, order);
const copy = value => JSON.parse(JSON.stringify(value));

test("source mapping survives independent local allocation and distinguishes templates", () => {
  const source = { namespace: "provider/a", collectionId: "b", noteId: "n", generationId: "front" };
  const a = { ...card(1), source }, b = { ...card(2), source: copy(source), packId: "moved" };
  assert.notEqual(a.cardId, b.cardId);
  assert.equal(sourceKey(a.source), sourceKey(b.source));
  assert.notEqual(sourceKey(source), sourceKey({ ...source, generationId: "back" }));
  assert.throws(() => createCard({ ...a, owner: "other" }, now), /owner/);
});

test("first Good, native Hard, restart, Easy and policy pinning through graduation", () => {
  const quick = answer(card(), Good, now, "quick");
  assert.equal(memory(quick).state, State.Review);
  assert.equal(memory(quick).scheduledDays, 2);
  assert.equal(due(answer(card(), Again, now, "quick")), now + 5 * minute);
  const balanced = answer(card(), Good);
  assert.equal(due(balanced), now + 10 * minute);
  assert.equal(memory(answer(balanced, Good, due(balanced))).state, State.Review);
  const first = answer(card(), Good, now, "memorization");
  assert.equal(due(first), now + 10 * minute);
  const hard = answer(first, Hard, due(first));
  assert.equal(memory(hard).learningStep, 1);
  assert.equal(due(hard) - due(first), 330000);
  const second = answer(copy(first), Good, due(first) + minute, "quick");
  assert.equal(due(second), due(first) + 61 * minute);
  assert.equal(second.history[1].parameters.desiredRetention[Good], .93);
  assert.equal(due(answer(second, Again, due(second))), due(second) + minute);
  const graduated = answer(second, Good, due(second), "quick");
  assert.equal(memory(graduated).state, State.Review);
  assert.equal(graduated.schedule.activePreset, null);
  const easy = answer(first, Easy, due(first));
  assert.equal(memory(easy).state, State.Review);
  assert.ok(memory(easy).scheduledDays > 1);
  const lapse = answer(graduated, Again, due(graduated), "quick");
  assert.equal(due(lapse), due(graduated) + 5 * minute);
  assert.equal(memory(lapse).state, State.Relearning);
});

test("one transition per grade, replay across JSON, stale parent and undo", () => {
  const c = card(), a = answer(c, Good), b = answer(a, Easy, due(a));
  const [one, two] = copy(b.history);
  assert.deepEqual(replay(replay(c, one), two), b);
  assert.equal(replay(b, one), b);
  assert.equal(grade(b, one, Good), b);
  assert.throws(() => replay(c, two), /Stale/);
  assert.throws(() => replay(card(2), one), /target/);
  const undone = undo(b, stamp(b, due(a) + 1), two.eventId);
  assert.deepEqual(undone.schedule, a.schedule);
  assert.equal(replay(undone, two), undone);
  assert.deepEqual(copy(undone.history).reduce(replay, c), undone);
});

test("eight distinct review lapses, repeated Again, relearning and one hint", () => {
  let c = past(1);
  for (let i = 1; i <= 9; i++) {
    c = answer(c, Again, due(c), "memorization");
    assert.equal(memory(c).state, State.Relearning);
    assert.equal(c.history.at(-1).difficultHint, i === 8);
    c = replay(c, copy(c.history.at(-1)));
    c = answer(c, Again, due(c));
    assert.equal(memory(c).lapses, i);
    const t = due(c);
    c = answer(c, Good, t);
    assert.equal(due(c), t + 30 * minute);
    c = answer(c, Good, due(c));
    assert.equal(memory(c).state, State.Review);
    assert.ok(memory(c).stability > 0 && !c.suspended);
  }
});

test("strict lookahead, lone retry, later today, late wake and no future review", () => {
  const first = answer(card(), Good, now - 50 * minute, "memorization");
  const later = answer(first, Good, now - 40 * minute);
  const fresh = card(2);
  const q = queue([fresh, later]);
  assert.equal(q.status, "nothing-now");
  assert.equal(q.nextAt, now + 20 * minute);
  assert.ok(q.canAdd);
  assert.equal(queue([later], now + 1000).early, true);
  assert.equal(queue([later], now + 4 * day).entries[0], later);
  assert.equal(queue([answer(card(), Again)]).early, true);
  assert.equal(queue([answer(card(), Easy)]).status, "today-complete");
  assert.deepEqual(queue([later, past(2)], now + 1000).entries.map(c => c.cardId), [id("card", 2)]);
  assert.equal(due(later), q.nextAt);
});

test("midnight crossing, DST, timezone change, immutable instants and calendar review", () => {
  const old = process.env.TZ;
  try {
    process.env.TZ = "America/New_York";
    const late = new Date(2026, 2, 7, 23, 55).getTime();
    const crossing = answer(card(), Good, late);
    assert.equal(queue([crossing], late).entries.length, 0);
    assert.equal(queue([crossing], late + 6 * minute).early, true);
    const intra = answer(card(2), Again, late + 12 * minute);
    assert.deepEqual(queue([crossing, intra], late + 15 * minute).entries, [intra, crossing]);
    const review = answer(card(), Good, late, "quick");
    assert.equal(review.schedule.dueDay, "2026-03-09");
    assert.equal(queue([review], new Date(2026, 2, 9, 0, 1).getTime()).entries.length, 1);
    const spring = new Date(2026, 2, 8, 1, 55).getTime();
    const step = answer(card(), Good, spring);
    assert.equal(due(step), spring + 10 * minute);
    assert.equal(new Date(due(step)).getHours(), 3);
    process.env.TZ = "Asia/Tokyo";
    assert.notEqual(studyDay(late), crossing.schedule.gradedDay);
    assert.equal(queue([crossing], due(crossing)).entries[0], crossing);
    assert.equal(due(crossing), late + 10 * minute);
  } finally {
    if (old === undefined) delete process.env.TZ;
    else process.env.TZ = old;
  }
});

test("scope, ordering, 30 reviews + 5 retries + 20 new and reopen", () => {
  const reviews = Array.from({ length: 30 }, (_, i) => past(i));
  const retries = Array.from({ length: 5 }, (_, i) => answer(past(i + 30), Again, now - 11 * minute));
  const fresh = Array.from({ length: 25 }, (_, i) => card(i + 35));
  const all = [...fresh, ...reviews, ...retries, fresh[0]];
  const batch = copy(requestBatch(all, scope, now));
  const result = queue(all, now, batch).entries;
  assert.equal(result.length, 55);
  assert.ok(result.slice(0, 5).every(c => memory(c).state === State.Relearning));
  assert.ok(result.slice(5, 35).every(c => memory(c).state === State.Review));
  assert.equal(memory(queue(all, now, batch, "new-first").entries[5]).state, State.New);
  const mixed = queue(all, now, batch, "interleave").entries;
  assert.equal(mixed.slice(5, 30).filter(c => memory(c).state === State.New).length, 10);
  const topic = { owner: scope.owner, libraryId: scope.libraryId, topicId: "b" };
  assert.equal(buildQueue(all, topic, now, requestBatch(all, topic, now)).entries.length, 55);
  assert.throws(() => buildQueue(all, topic, now, batch), /scope/);
  assert.equal(queue([{ ...past(1), packId: "other" }]).entries.length, 0);
});

test("200 new in ten explicit batches, no automatic refill and a smaller final batch", () => {
  const all = Array.from({ length: 200 }, (_, i) => card(i));
  for (let i = 0; i < 10; i++) {
    assert.equal(queue(all).entries.length, 0);
    const batch = requestBatch(all, scope, now);
    for (let j = 20; j > 0; j--) {
      const entries = queue(all, now, copy(batch)).entries;
      assert.equal(entries.length, j);
      all[all.indexOf(entries[0])] = answer(entries[0], Easy);
    }
    assert.equal(queue(all, now, batch).status, i === 9 ? "today-complete" : "batch-finished");
  }
  assert.equal(requestBatch([...all, card(201)], scope, now).admitted.length, 1);
});

test("rebuilding interleave after every grade, oldest due first and retry precedence", () => {
  const older = answer(card(3), Easy, now - 14 * day);
  const all = [past(1), card(2), older, card(4)];
  const batch = requestBatch(all, scope, now);
  for (const expected of [older, all[1], all[0], all[3]]) {
    const [next] = queue(all, now, copy(batch), "interleave").entries;
    assert.equal(next, expected);
    all[all.indexOf(next)] = answer(next, Easy);
  }
  const retry = answer(card(5), Again);
  assert.deepEqual(queue([retry, older]).entries, [older]);
  assert.deepEqual(queue([retry, older], due(retry)).entries, [retry, older]);
});

test("sibling burial across packs, exclusions and reversible controls", () => {
  const retry = answer(card(1), Again);
  const sibling = { ...card(2, 1), packId: "other" };
  const active = answer(card(3, 1), Again);
  const inter = answer(card(4, 1), Good, now - day);
  const cards = [retry, sibling, active, inter, past(5, 1), card(6)];
  assert.deepEqual(burySiblings(cards, retry, now), cards);
  const buried = burySiblings(cards, retry, now, true);
  assert.deepEqual(buried.map(c => !!c.buriedOn), [false, true, false, true, true, false]);
  assert.deepEqual(queue(buried).entries, [retry]);
  assert.equal(queue([buried[4]], now + day).entries.length, 1);
  assert.equal(queue([suspend(inter)], now + 365 * day).entries.length, 0);
  assert.equal(unbury(bury(suspend(suspend(inter), false), now)).schedule, inter.schedule);
  assert.equal(queue([{ ...retry, trashed: true }]).entries.length, 0);
});
