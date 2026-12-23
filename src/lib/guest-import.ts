import {
  localStorageAdapter,
  studyHubStorageAdapter,
  fetchCloudSave,
} from "./storage";
import { getStudyBody } from "./study-content-db";
import { supabase } from "./supabase";
import { stableStringify } from "./sync-merge";
import type { User } from "@supabase/supabase-js";
import type { GameState } from "../types/game";
import type { StudyHubState } from "../types/study";
type Snapshot = {
  ticket: string;
  game: GameState;
  hub: StudyHubState;
  uid?: string;
};
const key = (ticket: string) => "levelia_import_" + ticket;
export async function snapshotGuest() {
  const game = localStorageAdapter.load("guest"),
    hub = studyHubStorageAdapter.load("guest");
  if (
    !game ||
    !hub ||
    game.journey?.wizard || game.journey?.tour==="intro" ||
    localStorage.getItem("levelia_imported_" + game.profile.createdAt)
  )
    return;
  for (const file of hub.files) {
    if (!file.bodyStoredInIdb || file.sampleKey) continue;
    const body = await getStudyBody(file.id);
    if (file.type === "study" && body?.pages?.length) file.pages = body.pages;
    else if (file.type === "mcq" && body?.questions?.length)
      file.questions = body.questions;
    else throw Error("missing body");
    file.bodyStoredInIdb = false;
  }
  const identity = "levelia_ticket_" + game.profile.createdAt;
  const ticket = localStorage.getItem(identity) ?? crypto.randomUUID();
  localStorage.setItem(identity, ticket);
  const prior = localStorage.getItem(key(ticket));
  if (prior && JSON.parse(prior).uid) return ticket;
  localStorage.setItem(key(ticket), JSON.stringify({ ticket, game, hub }));
  return ticket;
}
export function bindSnapshot(ticket: string | undefined, uid: string) {
  if (!ticket) return;
  const raw = localStorage.getItem(key(ticket));
  if (!raw) return;
  const s: Snapshot = JSON.parse(raw);
  if (s.uid && s.uid !== uid) return;
  localStorage.setItem(key(ticket), JSON.stringify({ ...s, uid }));
}
export async function importGuest(user: User) {
  const ticket = user.user_metadata?.guest_import;
  if (!supabase || typeof ticket !== "string") return;
  const raw = localStorage.getItem(key(ticket));
  if (!raw) return;
  const s: Snapshot = JSON.parse(raw);
  if (s.ticket !== ticket || (s.uid && s.uid !== user.id)) return;
  const { data, error } = await supabase.rpc("import_journey", {
    ticket,
    game: s.game,
    hub: s.hub,
  });
  if (error || !data) throw Error("import");
  bindSnapshot(ticket, user.id);
  const saved = await fetchCloudSave(user.id);
  const expected = { ...s.game, journey: undefined },
    actual = { ...saved.gameState, journey: undefined };
  const j = saved.gameState?.journey;
  if (
    j?.goal !== s.game.journey?.goal ||
    stableStringify(j?.events ?? []) !==
      stableStringify(s.game.journey?.events ?? [])
  )
    throw Error("verify");
  if (
    saved.error ||
    stableStringify(expected) !== stableStringify(actual) ||
    stableStringify(saved.studyHubState) !== stableStringify(s.hub)
  )
    throw Error("verify");
  localStorage.removeItem(key(ticket));
  localStorage.setItem("levelia_imported_" + s.game.profile.createdAt, user.id);
}
