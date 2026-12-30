export type WisdomState = {
  current: string;
  remaining: string[];
  seen: string[];
  elapsed: number;
  pending: boolean;
  lastFinish: string;
  focus: string;
};

export type WisdomEvent = {
  visible: boolean;
  entering: boolean;
  focus: string;
  resting: boolean;
  finish: string;
  delta: number;
};

export const wisdomKey = (owner: string) => "levelia.wisdom.v1." + owner;
export const intervalMs = 300_000;

function shuffle(ids: string[], random: () => number) {
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  return ids;
}

export function restoreWisdom(raw: string | null, ids: string[], random = Math.random): WisdomState {
  const valid = new Set(ids);
  const empty: WisdomState = {current: "", seen: [], remaining: [], elapsed: 0,
    pending: false, lastFinish: "", focus: ""};
  let saved: WisdomState;
  try {
    saved = raw ? JSON.parse(raw) : empty;
    if (!Array.isArray(saved.seen) || !Array.isArray(saved.remaining) ||
      typeof saved.focus !== "string" || typeof saved.lastFinish !== "string" ||
      typeof saved.pending !== "boolean" || !Number.isFinite(saved.elapsed)) saved = empty;
  } catch { saved = empty; }
  const current = valid.has(saved.current) ? saved.current : "";
  const seen = Array.from(new Set([...saved.seen, current].filter(id => valid.has(id))));
  for (const id of seen) valid.delete(id);
  const remaining = saved.remaining.filter(id => valid.delete(id));
  if (valid.size) {
    remaining.push(...valid);
    shuffle(remaining, random);
  }
  return { ...saved, current, seen, remaining, elapsed: Math.max(0, Math.min(intervalMs, saved.elapsed)) };
}

export function advanceWisdom(s: WisdomState, event: WisdomEvent, ids: string[], random = Math.random) {
  s.elapsed = Math.min(intervalMs, s.elapsed + Math.max(0, event.delta));
  const newFinish = event.finish && event.finish !== s.lastFinish;
  if (newFinish) {
    s.lastFinish = event.finish;
    s.pending = true;
    s.elapsed = 0;
  }
  if (event.focus || s.focus || event.resting) s.elapsed = 0;
  s.focus = event.focus;
  if (event.focus) s.pending = false;
  if (!event.visible) return;
  const due = !event.focus && (s.pending || (!event.resting && event.entering && s.elapsed >= intervalMs));
  if (s.current && !due) return;
  if (!s.remaining.length) {
    s.remaining = shuffle([...ids], random);
    s.seen = [];
    const end = s.remaining.length - 1;
    if (end > 0 && s.remaining[end] === s.current) {
      const j = Math.floor(random() * end);
      [s.remaining[j], s.remaining[end]] = [s.remaining[end], s.remaining[j]];
    }
  }
  s.current = s.remaining.pop()!;
  s.seen.push(s.current);
  s.pending = false;
  s.elapsed = 0;
}
