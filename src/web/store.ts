import { create } from "zustand";
import type { ClientMessage } from "../shared/messages.ts";
import { CLOSE_REFUSED, STORY_LIMITS, type Deck, type RoomView, type ServerMessage, type Throwable } from "../shared/protocol.ts";
import { saveName, saveSpectator, savedName, savedSpectator, secret } from "./identity.ts";

export type Status = "idle" | "connecting" | "open" | "reconnecting" | "refused";

interface RoomState {
  code: string | null;
  status: Status;
  room: RoomView | null;
  /** Descriptions fetched for editing, by story id. Null when a story has none. */
  storyBodies: Record<string, string | null>;
  /** Who's at the table, sent on connect so the join screen can say. */
  lobby: { names: string[]; topic: string } | null;
  /** Last error from the server, shown until the next state arrives. */
  error: string | null;
  name: string;
  spectator: boolean;
}

export const useRoom = create<RoomState>(() => ({
  code: null,
  status: "idle",
  room: null,
  storyBodies: {},
  lobby: null,
  error: null,
  name: savedName(),
  spectator: savedSpectator(),
}));

// ---------------------------------------------------------------------------
// Socket lifecycle. Lives outside the store so reconnects keep their timers.
// ---------------------------------------------------------------------------

const HEARTBEAT_MS = 25_000;
/** No message (not even a pong) for this long means the socket is dead, e.g. after a laptop sleeps. */
const SILENCE_MS = 60_000;
const MAX_RETRY_MS = 10_000;

let socket: WebSocket | null = null;
let attempts = 0;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
let heartbeat: ReturnType<typeof setInterval> | undefined;
let lastHeard = 0;
let tokenSource: () => Promise<string | null> = async () => null;
/** Where you asked to be (watching or not) until the room confirms it, so an older update can't flip it back. */
let seatPending: boolean | null = null;

export type Throw = Extract<ServerMessage, { type: "throw" }>;
const throwListeners = new Set<(t: Throw) => void>();

/** Calls `listener` for every throw in the room. Returns the unsubscribe. */
export function onThrow(listener: (t: Throw) => void): () => void {
  throwListeners.add(listener);
  return () => {
    throwListeners.delete(listener);
  };
}

/** Clerk hands its token getter here when someone signs in or out; the socket rejoins as them. */
export function setTokenSource(source: () => Promise<string | null>): void {
  tokenSource = source;
  void join();
}

export function getToken(): Promise<string | null> {
  return tokenSource();
}

export function enterRoom(code: string): void {
  if (useRoom.getState().code === code && socket) return;
  leaveRoom();
  useRoom.setState({ code, status: "connecting", room: null, storyBodies: {}, lobby: null, error: null });
  connect();
}

export function leaveRoom(): void {
  clearTimeout(retryTimer);
  clearInterval(heartbeat);
  const old = socket;
  socket = null;
  old?.close(1000);
  attempts = 0;
  useRoom.setState({ code: null, status: "idle", room: null, storyBodies: {}, lobby: null, error: null });
}

function connect(): void {
  const { code } = useRoom.getState();
  if (!code) return;
  const ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws/${code}`);
  socket = ws;

  ws.onopen = () => {
    attempts = 0;
    lastHeard = Date.now();
    clearInterval(heartbeat);
    heartbeat = setInterval(() => {
      if (Date.now() - lastHeard > SILENCE_MS) ws.close();
      else ws.send("ping");
    }, HEARTBEAT_MS);
    void join();
  };

  ws.onmessage = (event: MessageEvent<string>) => {
    lastHeard = Date.now();
    if (event.data === "pong") return;
    const msg: ServerMessage = JSON.parse(event.data);
    switch (msg.type) {
      case "state": {
        // A host can move you between the table and watching; remember that for your next visit too.
        const me = msg.room.players.find((p) => p.id === msg.room.you);
        if (me && seatPending === me.spectator) seatPending = null;
        const follow = me && seatPending === null && me.spectator !== useRoom.getState().spectator;
        if (follow) saveSpectator(me.spectator);
        useRoom.setState({ room: msg.room, status: "open", error: null, ...(follow && { spectator: me.spectator }) });
        break;
      }
      case "story-body": {
        const { id, body } = msg;
        useRoom.setState((s) => ({ storyBodies: { ...s.storyBodies, [id]: body } }));
        break;
      }
      case "throw":
        for (const listener of throwListeners) listener(msg);
        break;
      case "lobby":
        useRoom.setState({ lobby: { names: msg.names, topic: msg.topic } });
        break;
      case "error":
        useRoom.setState({ error: msg.message });
        break;
    }
  };

  ws.onclose = (event) => {
    if (socket !== ws) return; // A socket we replaced or left on purpose.
    clearInterval(heartbeat);
    socket = null;
    if (event.code === CLOSE_REFUSED) {
      useRoom.setState({ status: "refused", error: event.reason || "The room turned you away." });
      return;
    }
    useRoom.setState({ status: "reconnecting" });
    retryTimer = setTimeout(connect, Math.min(MAX_RETRY_MS, 500 * 2 ** attempts++));
  };
}

/** Coming back to the tab or the network: retry now rather than waiting out the backoff. */
function retryNow(): void {
  if (document.visibilityState !== "visible" || socket || !useRoom.getState().code) return;
  clearTimeout(retryTimer);
  attempts = 0;
  connect();
}
document.addEventListener("visibilitychange", retryNow);
window.addEventListener("online", retryNow);

/** Sends (or re-sends) who we are. Waits until there's a name to send. */
async function join(): Promise<void> {
  const { name, spectator } = useRoom.getState();
  if (!name || socket?.readyState !== WebSocket.OPEN) return;
  const token = await tokenSource();
  send({ type: "join", secret, name, spectator, token: token ?? undefined });
}

function send(msg: ClientMessage): void {
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(msg));
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

export function setName(name: string): void {
  saveName(name);
  useRoom.setState({ name });
  void join();
}

/** Takes you to watching or back to the table, here and on your next visit. */
export function setSpectator(spectator: boolean): void {
  saveSpectator(spectator);
  useRoom.setState({ spectator });
  const you = useRoom.getState().room?.you;
  if (!you) return void join();
  seatPending = spectator;
  send({ type: "seat", id: you, spectator });
}

/** Moves someone else between the table and watching. Hosts only. */
export const moveSeat = (id: string, spectator: boolean) => send({ type: "seat", id, spectator });

/** Plays a card, or takes it back when it's the one already played. */
export function vote(card: string): void {
  send({ type: "vote", card: useRoom.getState().room?.mine === card ? null : card });
}

export const reveal = () => send({ type: "reveal" });
export const reset = () => send({ type: "reset" });
export const setTopic = (topic: string) => send({ type: "topic", topic });
export const setDeck = (deck: Deck) => send({ type: "deck", deck: { name: deck.name, cards: [...deck.cards] } });
export const keepRoom = () => send({ type: "claim" });

// Hosts only: the server refuses these from anyone else.
/** After a reveal: saves the result to the story and deals the next one. */
export const next = () => send({ type: "next" });
export type NewStory = Extract<ClientMessage, { type: "stories-add" }>["stories"][number];

/** Adds stories to the end of the list, in batches the server accepts. */
export function addStories(stories: NewStory[]): void {
  for (let i = 0; i < stories.length; i += STORY_LIMITS.paste) send({ type: "stories-add", stories: stories.slice(i, i + STORY_LIMITS.paste) });
}
/** Renames a story, and with `body` sets its description too ("" removes it). */
export function editStory(id: string, title: string, body?: string): void {
  send({ type: "story-edit", id, title, body });
  if (body !== undefined) useRoom.setState((s) => ({ storyBodies: { ...s.storyBodies, [id]: body || null } }));
}
export const removeStory = (id: string) => send({ type: "story-remove", id });
export const clearStories = () => send({ type: "stories-clear" });
/** Asks for a story's description so a host can edit it; it arrives in `storyBodies`. */
export const requestBody = (id: string) => send({ type: "story-body", id });
/** Puts a story just before another, or last when `before` is null. */
export const moveStory = (id: string, before: string | null) => send({ type: "story-move", id, before });
export const estimateStory = (id: string, estimate: string | null) => send({ type: "story-estimate", id, estimate });
export const setHost = (id: string, on: boolean) => send({ type: "host", id, on });

export const throwAt = (to: string, emoji: Throwable) => send({ type: "throw", to, emoji });

/** Leaves on purpose, so hosting passes on now, then shuts the socket. */
export function leave(): void {
  send({ type: "leave" });
  leaveRoom();
}
