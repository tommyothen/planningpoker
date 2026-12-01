import type { Deck, KeptRoom, RoomRecord, SavedDeck } from "../shared/protocol.ts";
import { getToken } from "./store.ts";

/** Calls the account API with the current Clerk token. Throws with the server's message on failure. */
async function request(path: string, init: { method?: string; body?: unknown } = {}): Promise<Response> {
  const token = await getToken();
  if (!token) throw new Error("Sign in first.");
  const res = await fetch(`/api${path}`, {
    method: init.method ?? "GET",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  if (res.ok) return res;
  const body: { error?: string } = await res.json().catch(() => ({}));
  throw new Error(body.error ?? `Request failed (${res.status})`);
}

const done = () => {};

export const keptRooms = (): Promise<KeptRoom[]> => request("/rooms").then((r) => r.json());
/** Keeps a new room, with a random code unless you name it. Returns the code. */
export const keepNewRoom = (name: string, code?: string): Promise<string> =>
  request("/rooms", { method: "POST", body: { name, code } }).then((r) => r.json()).then((r: { code: string }) => r.code);
export const forgetRoom = (code: string) => request(`/rooms/${code}`, { method: "DELETE" }).then(done);

export const savedDecks = (): Promise<SavedDeck[]> => request("/decks").then((r) => r.json());
export const saveDeck = (deck: Deck): Promise<SavedDeck> => request("/decks", { method: "POST", body: deck }).then((r) => r.json());
export const updateDeck = (id: string, deck: Deck): Promise<SavedDeck> => request(`/decks/${id}`, { method: "PUT", body: deck }).then((r) => r.json());
export const deleteDeck = (id: string) => request(`/decks/${id}`, { method: "DELETE" }).then(done);

/** A room's record. Public like the room, so it needs no token. */
export async function roomRecord(code: string): Promise<RoomRecord> {
  const res = await fetch(`/api/record/${code}`);
  if (!res.ok) throw new Error(`Couldn't load this room's history (${res.status}).`);
  return res.json();
}
