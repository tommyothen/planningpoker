import { DurableObject } from "cloudflare:workers";
import { type } from "arktype";
import { parseClientMessage, type ValidClientMessage } from "../shared/messages.ts";
import { CLOSE_REFUSED, type HistoryRound, type ServerMessage } from "../shared/protocol.ts";
import { verifyAccount } from "./auth.ts";
import { applyAction, newRound, playerViews, syncSeat, type Round, type RoundAction, type Seat } from "./round.ts";
import { markSeen, type SeenKind } from "./stats.ts";

/** Sockets per room, spectators included. Stops one room soaking up connections. */
const MAX_SOCKETS = 100;
/** Largest frame we parse. A join with a Clerk token is the biggest message. */
const MAX_FRAME_CHARS = 6 * 1024;
/** How long an empty room waits before it deletes itself (or, if kept, clears its round). */
const EMPTY_ROOM_TTL_MS = 24 * 60 * 60 * 1000;
/** Revealed rounds kept per room. */
const HISTORY_LIMIT = 500;
/** Token bucket per socket: a burst of 20 messages, refilling at 5 a second. */
const BUCKET_SIZE = 20;
const BUCKET_REFILL_PER_MS = 5 / 1000;

export interface Owner {
  id: string;
  name: string;
}

/**
 * One Durable Object per room code. Holds the live round, the room's owner and
 * its round history, and every socket in the room through the hibernation API,
 * so an idle room costs nothing between messages.
 *
 * Storage: the synchronous KV API for `round`, `owner` and `code`, and a SQL
 * table for history. KV reads and writes are synchronous, so a handler's
 * read-modify-write can't interleave with another message.
 */
export class PokerRoom extends DurableObject<Env> {
  readonly #seats = new WeakMap<WebSocket, Seat | null>();
  readonly #buckets = new WeakMap<WebSocket, { tokens: number; at: number }>();
  /** D1 usage rows this instance has already written. */
  readonly #seen = new Set<string>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Client heartbeats are answered by the runtime without waking the room.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    this.#createHistoryTable();
  }

  /** WebSocket upgrades from the Worker, at /ws/<code>. */
  override async fetch(request: Request): Promise<Response> {
    const code = new URL(request.url).pathname.split("/").pop() ?? "";
    if (this.ctx.storage.kv.get("code") !== code) this.ctx.storage.kv.put("code", code);

    const { 0: client, 1: server } = new WebSocketPair();
    if (this.ctx.getWebSockets().length >= MAX_SOCKETS) {
      // Accept then close, so the browser gets a reason instead of a bare failure.
      server.accept();
      server.close(CLOSE_REFUSED, "This room is full");
      return new Response(null, { status: 101, webSocket: client });
    }
    this.ctx.acceptWebSocket(server);
    send(server, this.#lobby());
    // Someone's here, so the room is no longer due for clean-up.
    await this.ctx.storage.deleteAlarm();
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    if (typeof raw !== "string" || raw.length > MAX_FRAME_CHARS || !this.#take(ws)) return;
    const msg = parseClientMessage(raw);
    if (msg instanceof type.errors) {
      send(ws, { type: "error", message: "The server didn't understand that message." });
      return;
    }
    if (msg.type === "join") return this.#join(ws, msg);

    const seat = this.#seat(ws);
    if (!seat) return;
    switch (msg.type) {
      case "claim":
        return this.#claimFromRoom(ws, seat);
      case "history":
        return this.#sendHistory(ws, seat);
      default:
        return this.#act(seat, msg);
    }
  }

  override async webSocketClose(ws: WebSocket): Promise<void> {
    try {
      ws.close();
    } catch {
      // Already closed by the runtime.
    }
    await this.#left(ws);
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    await this.#left(ws);
  }

  /** Fires EMPTY_ROOM_TTL_MS after the last socket left. */
  override async alarm(): Promise<void> {
    if (this.ctx.getWebSockets().length > 0) return;
    if (this.#owner()) {
      // Kept rooms stay, but a half-finished round from last week shouldn't greet the team.
      const round = this.#round();
      this.#saveRound({ ...newRound(round.deck), number: round.number + 1 });
      return;
    }
    await this.ctx.storage.deleteAll();
    this.#createHistoryTable();
  }

  // ---------------------------------------------------------------------------
  // RPC from the Worker's account API
  // ---------------------------------------------------------------------------

  /** Makes `owner` this room's owner unless someone else already is. Returns whether they own it now. */
  claim(code: string, owner: Owner): boolean {
    this.ctx.storage.kv.put("code", code);
    const current = this.#owner();
    if (current) return current.id === owner.id;
    this.ctx.storage.kv.put("owner", owner);
    this.#background(
      this.env.DB.prepare("INSERT OR REPLACE INTO rooms (code, owner, created_at, topic) VALUES (?, ?, ?, ?)")
        .bind(code, owner.id, Date.now(), this.#round().topic).run(),
    );
    this.#broadcast();
    return true;
  }

  /** Gives the room up. An empty room then cleans itself up like any guest room. */
  async release(ownerId: string): Promise<boolean> {
    const current = this.#owner();
    if (current?.id !== ownerId) return false;
    this.ctx.storage.kv.delete("owner");
    this.#background(
      this.env.DB.prepare("DELETE FROM rooms WHERE code = ? AND owner = ?").bind(this.#code(), ownerId).run(),
    );
    if (this.ctx.getWebSockets().length === 0) await this.ctx.storage.setAlarm(Date.now() + EMPTY_ROOM_TTL_MS);
    else this.#broadcast();
    return true;
  }

  // ---------------------------------------------------------------------------
  // Messages
  // ---------------------------------------------------------------------------

  async #join(ws: WebSocket, msg: Extract<ValidClientMessage, { type: "join" }>): Promise<void> {
    const account = await verifyAccount(this.env, msg.token);
    const seat: Seat = {
      id: account?.id ?? await guestId(msg.secret),
      name: msg.name,
      avatar: account?.avatar ?? null,
      spectator: msg.spectator,
      account: account !== null,
    };
    ws.serializeAttachment(seat);
    this.#seats.set(ws, seat);

    const next = syncSeat(this.#round(), seat);
    if (next) this.#saveRound(next);
    this.#broadcast();

    this.#markSeen("player", seat.id);
    if (seat.account) this.#markSeen("account", seat.id);
    this.#markSeen("room", this.#code());
  }

  #act(seat: Seat, action: RoundAction): void {
    let next = applyAction(this.#round(), seat, action);
    if (!next) return;
    // Remember who was at the table for this reveal, so later arrivals don't count as missing votes.
    if (action.type === "reveal") next = { ...next, dealt: this.#seatedIds() };
    this.#saveRound(next);
    if (action.type === "reveal") this.#record(next);
    // Kept rooms show their last real topic on the owner's home page; a new round blanking it doesn't count.
    if (action.type === "topic" && next.topic && this.#owner()) {
      this.ctx.waitUntil(this.env.DB.prepare("UPDATE rooms SET topic = ? WHERE code = ?").bind(next.topic, this.#code()).run());
    }
    this.#broadcast();
  }

  #claimFromRoom(ws: WebSocket, seat: Seat): void {
    if (!seat.account) {
      send(ws, { type: "error", message: "Sign in to keep this room." });
      return;
    }
    if (!this.claim(this.#code(), { id: seat.id, name: seat.name })) {
      send(ws, { type: "error", message: "Someone else already keeps this room." });
    }
  }

  #sendHistory(ws: WebSocket, seat: Seat): void {
    if (!seat.account) {
      send(ws, { type: "error", message: "Sign in to see past rounds." });
      return;
    }
    const rows = this.ctx.storage.sql.exec<{ at: number; topic: string; deck: string; votes: string }>(
      "SELECT at, topic, deck, votes FROM history ORDER BY id DESC LIMIT ?", HISTORY_LIMIT,
    );
    const rounds: HistoryRound[] = rows.toArray().map((r) => ({ ...r, votes: JSON.parse(r.votes) }));
    send(ws, { type: "history", rounds });
  }

  async #left(ws: WebSocket): Promise<void> {
    const rest = this.ctx.getWebSockets().filter((w) => w !== ws);
    if (rest.length === 0) await this.ctx.storage.setAlarm(Date.now() + EMPTY_ROOM_TTL_MS);
    else if (this.#seat(ws)) this.#broadcast(ws);
  }

  // ---------------------------------------------------------------------------
  // State
  // ---------------------------------------------------------------------------

  #code(): string {
    return this.ctx.storage.kv.get<string>("code") ?? "";
  }

  #owner(): Owner | undefined {
    return this.ctx.storage.kv.get<Owner>("owner");
  }

  #round(): Round {
    return this.ctx.storage.kv.get<Round>("round") ?? newRound();
  }

  #saveRound(round: Round): void {
    this.ctx.storage.kv.put("round", round);
  }

  #createHistoryTable(): void {
    this.ctx.storage.sql.exec(
      "CREATE TABLE IF NOT EXISTS history (id INTEGER PRIMARY KEY, at INTEGER NOT NULL, topic TEXT NOT NULL, deck TEXT NOT NULL, votes TEXT NOT NULL)",
    );
  }

  /** Saves a revealed round to history and drops the oldest past HISTORY_LIMIT. */
  #record(round: Round): void {
    const votes = Object.values(round.votes)
      .map(({ name, card }) => ({ name, card }))
      .sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
    this.ctx.storage.sql.exec(
      "INSERT INTO history (at, topic, deck, votes) VALUES (?, ?, ?, ?)",
      Date.now(), round.topic, round.deck.name, JSON.stringify(votes),
    );
    this.ctx.storage.sql.exec("DELETE FROM history WHERE id <= (SELECT max(id) FROM history) - ?", HISTORY_LIMIT);
    this.#markSeen("round", `${this.#code()}:${round.number}`);
  }

  // ---------------------------------------------------------------------------
  // Sockets
  // ---------------------------------------------------------------------------

  /** The seat behind a socket, or null before it has joined. Survives hibernation via the attachment. */
  #seat(ws: WebSocket): Seat | null {
    const cached = this.#seats.get(ws);
    if (cached !== undefined) return cached;
    const seat: Seat | null = ws.deserializeAttachment();
    this.#seats.set(ws, seat);
    return seat;
  }

  /** Everyone sat at the table right now (spectators aren't dealt in). */
  #seatedIds(): string[] {
    const ids = this.ctx.getWebSockets().flatMap((ws) => {
      const seat = this.#seat(ws);
      return seat && !seat.spectator ? [seat.id] : [];
    });
    return [...new Set(ids)];
  }

  /** Who's at the table and what they're on, for someone still on the join screen. */
  #lobby(): ServerMessage {
    const seated = new Map<string, string>();
    for (const ws of this.ctx.getWebSockets()) {
      const seat = this.#seat(ws);
      if (seat && !seat.spectator) seated.set(seat.id, seat.name);
    }
    return { type: "lobby", names: [...seated.values()], topic: this.#round().topic };
  }

  /** Sends every joined socket its view of the room. Each view differs only in `you`, `mine` and `signedIn`. */
  #broadcast(except?: WebSocket): void {
    const round = this.#round();
    const joined = this.ctx.getWebSockets().flatMap((ws) => {
      const seat = ws === except ? null : this.#seat(ws);
      return seat ? [{ ws, seat }] : [];
    });
    const shared = {
      code: this.#code(),
      deck: round.deck,
      topic: round.topic,
      revealed: round.revealed,
      round: round.number,
      players: playerViews(round, joined.map((j) => j.seat)),
      owner: this.#owner() ?? null,
    };
    for (const { ws, seat } of joined) {
      const room = { ...shared, you: seat.id, mine: round.votes[seat.id]?.card ?? null, signedIn: seat.account };
      send(ws, { type: "state", room });
    }
  }

  /** Spends one token from the socket's bucket. False means drop the message. */
  #take(ws: WebSocket): boolean {
    const now = Date.now();
    const bucket = this.#buckets.get(ws) ?? { tokens: BUCKET_SIZE, at: now };
    bucket.tokens = Math.min(BUCKET_SIZE, bucket.tokens + (now - bucket.at) * BUCKET_REFILL_PER_MS);
    bucket.at = now;
    this.#buckets.set(ws, bucket);
    if (bucket.tokens < 1) return false;
    bucket.tokens -= 1;
    return true;
  }

  #markSeen(kind: SeenKind, id: string): void {
    const key = `${new Date().toISOString().slice(0, 10)}:${kind}:${id}`;
    if (this.#seen.has(key)) return;
    this.#seen.add(key);
    markSeen(this.ctx, this.env.DB, kind, id);
  }

  /** D1 writes never hold up the room; failures only log. */
  #background(work: Promise<unknown>): void {
    this.ctx.waitUntil(work.catch((error: unknown) => console.error("background write failed", error)));
  }
}

function send(ws: WebSocket, msg: ServerMessage): void {
  try {
    ws.send(JSON.stringify(msg));
  } catch {
    // Socket is closing.
  }
}

/** A guest's public id: a hash of their browser's secret, so knowing the id doesn't let you vote as them. */
async function guestId(secret: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
  const hex = Array.from(new Uint8Array(digest).slice(0, 10), (b) => b.toString(16).padStart(2, "0")).join("");
  return `g_${hex}`;
}
