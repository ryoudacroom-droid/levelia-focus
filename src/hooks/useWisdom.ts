"use client";

import { useLayoutEffect, useSyncExternalStore, type RefObject } from "react";
import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import library from "@/lib/wisdom.json";
import { advanceWisdom, restoreWisdom, wisdomKey } from "@/lib/wisdom";
import { PERSISTED_TIMER_SESSION_KEY } from "@/lib/storage";
import { hasSessionCompleted, type PersistedTimerSession } from "@/lib/timer-persistence";

const fallback = {id:"wisdom-0001", ar:"لا تؤجل عمل اليوم إلى الغد", en:"Do today’s work today."};
const texts = new Map(library.map(item => [item.id, item]));
if (!texts.size) texts.set(fallback.id, {...fallback, topic:"start"});
const ids = Array.from(texts.keys());
const listeners = new Set<() => void>();
const memory = new Map<string, string>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
};
const blank = () => "";

type Slot = { owner: string; shown: boolean; focus: string; resting: boolean; finish: string };
let slot: Slot | undefined;
let owner = "";
let foreground = false;
let wasShown = false;
let since: number | undefined;
let snapshot = "";
let groupBusy = false;
let unavailable = false;

function read(key: string) {
  if (!unavailable) {
    try { return localStorage.getItem(key); } catch { unavailable = true; }
  }
  return memory.get(key) ?? null;
}

// Only lifecycle transitions reach this function. No ticking clock or timer writes.
function transition() {
  const now = performance.now();
  const delta = since === undefined ? 0 : now - since;
  const current = slot?.owner === owner ? slot : undefined;
  const shown = Boolean(current?.shown && foreground);
  const entering = shown && !wasShown;
  wasShown = shown;
  since = owner && foreground && !current?.focus && !current?.resting && !groupBusy ? now : undefined;
  if (!owner) return;
  const key = wisdomKey(owner);
  const event = {visible: shown, entering, delta, focus: current?.focus ?? "",
    resting: Boolean(current?.resting || groupBusy), finish: current?.finish ?? ""};
  const update = () => {
    const raw = read(key);
    if (!raw && !shown && !event.focus && !event.finish) return;
    const state = restoreWisdom(raw, ids);
    // A late resume may find that a second tab completed the persisted session.
    if (!event.focus && state.focus && hasSessionCompleted(state.focus)) event.finish = state.focus;
    if (!event.focus && state.focus && !event.finish) {
      if (!current) return;
      // Another tab may still be timing the same focus session.
      try {
        const saved = localStorage.getItem(PERSISTED_TIMER_SESSION_KEY);
        if (saved && JSON.parse(saved).sessionId === state.focus) event.focus = state.focus;
      } catch { /* The local timer snapshot still works without storage. */ }
    }
    advanceWisdom(state, event, ids);
    const value = JSON.stringify(state);
    memory.set(key, value);
    if (!unavailable && value !== raw) {
      try { localStorage.setItem(key, value); } catch { unavailable = true; }
    }
    if (key === wisdomKey(owner) && snapshot !== state.current) {
      snapshot = state.current;
      listeners.forEach(fn => fn());
    }
  };
  // A page may freeze immediately on hide. Flush elapsed time synchronously.
  if (foreground && navigator.locks) void navigator.locks.request(key, update).catch(update);
  else update();
}

// The shell stays mounted while the student works on another screen.
export function useWisdomScope(identity: string, busy: boolean) {
  useLayoutEffect(() => {
    if (!identity) return;
    owner = identity;
    foreground = !document.hidden && (Capacitor.isNativePlatform() || document.hasFocus());
    let disposed = false;
    const resume = () => {
      if (!document.hidden && !foreground) { foreground = true; transition(); }
    };
    const suspend = () => {
      if (foreground) { foreground = false; transition(); }
    };
    const changed = () => document.hidden ? suspend() : resume();
    const sync = (e: StorageEvent) => {
      if (e.key !== wisdomKey(identity) || !e.newValue) return;
      const next = restoreWisdom(e.newValue, ids);
      if (next.current && !slot?.focus && next.current !== snapshot) {
        snapshot = next.current;
        listeners.forEach(fn => fn());
      }
    };
    const native = Capacitor.isNativePlatform();
    const listener = native ? App.addListener("appStateChange", ({isActive}) => {
      if (!disposed) { if (isActive) resume(); else suspend(); }
    }) : null;
    document.addEventListener("visibilitychange", changed);
    window.addEventListener("pagehide", suspend);
    window.addEventListener("pageshow", resume);
    window.addEventListener("storage", sync);
    if (!native) {
      window.addEventListener("focus", resume);
      window.addEventListener("blur", suspend);
    }
    transition();
    return () => {
      disposed = true;
      suspend();
      owner = snapshot = "";
      since = undefined;
      document.removeEventListener("visibilitychange", changed);
      window.removeEventListener("pagehide", suspend);
      window.removeEventListener("pageshow", resume);
      window.removeEventListener("storage", sync);
      window.removeEventListener("focus", resume);
      window.removeEventListener("blur", suspend);
      if (listener) void listener.then(handle => handle.remove());
    };
  }, [identity]);
  useLayoutEffect(() => {
    groupBusy = busy;
    transition();
  }, [busy]);
}

export function useWisdom(identity: string, shown: boolean, session: RefObject<PersistedTimerSession | null>,
  active: boolean, resting: boolean, finish: string, lang: "ar" | "en") {
  useLayoutEffect(() => {
    const cur = session.current;
    if (!identity) return;
    slot = {owner: identity, shown, focus: cur?.mode === "focus" ? cur.sessionId : "",
      resting: resting && active, finish};
    transition();
  }, [identity, shown, session, active, resting, finish]);
  useLayoutEffect(() => () => {
    slot = undefined;
    transition();
  }, []);
  const id = useSyncExternalStore(subscribe, () => identity === owner ? snapshot : "", blank);
  return id ? (texts.get(id) ?? fallback)[lang] : "";
}
