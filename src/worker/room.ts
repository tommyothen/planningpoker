import { DurableObject } from "cloudflare:workers";
import { type } from "arktype";
import { parseClientMessage, type ValidClientMessage } from "../shared/messages.ts";
import { CLOSE_REFUSED, type RecordRound, type RoomRecord, type ServerMessage, type Story } from "../shared/protocol.ts";
import { verifyAccount } from "./auth.ts";
import { expireAway, HOST_GRACE_MS, markGone, moveHost, setHost, settleHosts, type Presence } from "./hosts.ts";
import { applyAction, moveSeat, newRound, playerViews, syncSeat, type Round, type RoundAction, type Seat } from "./round.ts";
import { markSeen, type SeenKind } from "./stats.ts";
import { applyStoryAction, type StoryAction, type Table } from "./stories.ts";

/** Sockets per room, spectators included. Stops one room soaking up connections. */
const MAX_SOCKETS = 100;
/** Largest frame we parse. Imported stories with their descriptions are the biggest message. */
const MAX_FRAME_CHARS = 256 * 1024;
/** How long an empty room waits before clearing a half-finished round. Its stories and record stay for good. */
const EMPTY_ROOM_TTL_MS = 24 * 60 * 60 * 1000;
/** Revealed rounds kept per room: years of planning for a busy team, and a ceiling for anyone spamming reveals. */
const RECORD_LIMIT = 5000;
/** Token bucket per socket: a burst of 20 messages, refilling at 5 a second. */
const BUCKET_SIZE = 20;
const BUCKET_REFILL_PER_MS = 5 / 1000;
/** Throws have their own smaller bucket: a handful in a row, then one every 700ms. */
const THROW_BUCKET_SIZE = 4;
const THROW_REFILL_PER_MS = 1 / 700;

export interface Owner {
  id: string;
  name: string;
}

interface Bucket {
  tokens: number;
  at: number;
}

/**
 * One Durable Object per room code. Holds the live round, the story list, who's
 * hosting, the room's owner and its record of revealed rounds, and every socket
 * in the room through the hibernation API, so an idle room costs nothing between
 * messages. Rooms are never deleted, so a room's link and record work for good.
 *
 * Storage: the synchronous KV API for `round`, `stories`, `hosts`, `present`,
 * `owner`, `code`, `emptySince` and each story's description under `body:<id>`
 * (kept out of the list, so it stays small), and a SQL table for the record. KV reads and
 * writes are synchronous, so a handler's read-modify-write can't interleave with
 * another message.
 */
export class PokerRoom extends DurableObject<Env> {
  readonly #seats = new WeakMap<WebSocket, Seat | null>();
  readonly #buckets = new WeakMap<WebSocket, Bucket>();
  readonly #throwBuckets = new WeakMap<WebSocket, Bucket>();
  /** D1 usage rows this instance has already written. */
  readonly #seen = new Set<string>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Client heartbeats are answered by the runtime without waking the room.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    this.ctx.storage.sql.exec(
      "CREATE TABLE IF NOT EXISTS rounds (id INTEGER PRIMARY KEY, at INTEGER NOT NULL, topic TEXT NOT NULL, deck TEXT NOT NULL, votes TEXT NOT NULL, story TEXT, estimate TEXT)",
    );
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
    // Someone's here, so the room isn't empty any more.
    if (this.ctx.storage.kv.get("emptySince") !== undefined) {
      this.ctx.storage.kv.delete("emptySince");
      await this.#schedule();
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    if (typeof raw !== "string" || raw.length > MAX_FRAME_CHARS || !take(this.#buckets, ws, BUCKET_SIZE, BUCKET_REFILL_PER_MS)) return;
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
      case "throw":
        return this.#throw(ws, seat, msg);
      case "leave":
        return this.#leave(ws, seat);
      case "host":
        return this.#host(ws, seat, msg);
      case "seat":
        return this.#moveSeat(ws, seat, msg);
      case "story-body":
        if (this.#isHost(seat.id)) send(ws, { type: "story-body", id: msg.id, body: this.ctx.storage.kv.get<string>(`body:${msg.id}`) ?? null });
        return;
      case "vote":
        return this.#act(seat, msg);
      case "reveal":
      case "reset":
      case "deck":
        if (!this.#isHost(seat.id)) {
          send(ws, { type: "error", message: "Only hosts can reveal, re-vote or change the deck." });
          return;
        }
        return this.#act(seat, msg);
      default:
        return this.#hostAct(ws, seat, msg);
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

  /** Fires when a host's grace period runs out, or a day after the room emptied. */
  override async alarm(): Promise<void> {
    const now = Date.now();
    const present = expireAway(this.#present(), now);
    if (present) {
      this.ctx.storage.kv.put("present", present);
      this.#settleHosts();
      this.#broadcast();
    }
    const emptySince = this.ctx.storage.kv.get<number>("emptySince");
    if (emptySince !== undefined && now - emptySince >= EMPTY_ROOM_TTL_MS) {
      this.ctx.storage.kv.delete("emptySince");
      // A half-finished round from last week shouldn't greet the team. The story it was on stays up.
      const round = this.#round();
      if (round.revealed || Object.keys(round.votes).length > 0) {
        this.#saveRound({ ...round, revealed: false, votes: {}, dealt: [], number: round.number + 1 });
      }
    }
    await this.#schedule();
  }

  // ---------------------------------------------------------------------------
  // RPC from the Worker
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

  /** Gives the room up. It stays as it is, just off the owner's list, and they no longer host it by right. */
  release(ownerId: string): boolean {
    const current = this.#owner();
    if (current?.id !== ownerId) return false;
    this.ctx.storage.kv.delete("owner");
    this.#background(
      this.env.DB.prepare("DELETE FROM rooms WHERE code = ? AND owner = ?").bind(this.#code(), ownerId).run(),
    );
    this.#settleHosts();
    this.#broadcast();
    return true;
  }

  /** Every revealed round, newest first, for the room's public record page. */
  record(): Omit<RoomRecord, "code"> {
    const rows = this.ctx.storage.sql.exec<Omit<RecordRound, "votes"> & { votes: string }>(
      "SELECT at, topic, deck, votes, estimate FROM rounds ORDER BY id DESC",
    );
    return { owner: this.#owner()?.name ?? null, rounds: rows.toArray().map((r) => ({ ...r, votes: JSON.parse(r.votes) })) };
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
    // Signing in or out on a socket that had joined changes who it is: bring their vote and hosting along.
    const previous = this.#seat(ws);
    ws.serializeAttachment(seat);
    this.#seats.set(ws, seat);
    if (previous && previous.id !== seat.id && !this.#joined().some((j) => j.seat.id === previous.id)) {
      const round = moveSeat(this.#round(), previous.id, seat.id);
      if (round) this.#saveRound(round);
      const moved = moveHost(this.#hosts(), this.#present(), previous.id, seat.id);
      if (moved) {
        this.ctx.storage.kv.put("hosts", moved.hosts);
        this.ctx.storage.kv.put("present", moved.present);
      }
    }

    // New arrivals start the clock on how long they've been here. Coming back within the grace period keeps it.
    const present = this.#present();
    const was = present[seat.id];
    if (!was || was.away !== null) {
      this.ctx.storage.kv.put("present", { ...present, [seat.id]: { since: was?.since ?? Date.now(), away: null } });
    }
    const next = syncSeat(this.#round(), seat);
    if (next) this.#saveRound(next);
    this.#settleHosts();
    this.#broadcast();
    await this.#schedule();

    this.#markSeen("player", seat.id);
    if (seat.account) this.#markSeen("account", seat.id);
    this.#markSeen("room", this.#code());
  }

  /** Changes to the round. Anyone at the table votes; revealing, re-voting and the deck are checked for hosts first. */
  #act(seat: Seat, action: RoundAction): void {
    let next = applyAction(this.#round(), seat, action);
    if (!next) return;
    // Remember who was at the table for this reveal, so later arrivals don't count as missing votes.
    if (action.type === "reveal") next = { ...next, dealt: this.#seatedIds() };
    this.#saveRound(next);
    if (action.type === "reveal") this.#record(next);
    this.#broadcast();
  }

  /** The topic and the story list: hosts only. */
  #hostAct(ws: WebSocket, seat: Seat, action: StoryAction): void {
    if (!this.#isHost(seat.id)) {
      send(ws, { type: "error", message: "Only hosts can change the topic and the story list." });
      return;
    }
    const before: Table = { round: this.#round(), stories: this.#stories() };
    const after = applyStoryAction(before, action, Date.now(), () => crypto.randomUUID());
    // An edit can change just the description, which lives outside the list.
    const bodyChanged = action.type === "story-edit" && action.body !== undefined && this.#saveBody(action.id, action.body);
    if (!after) {
      if (bodyChanged) this.#broadcast();
      return;
    }
    if (after.round !== before.round) this.#saveRound(after.round);
    if (after.stories !== before.stories) this.ctx.storage.kv.put("stories", after.stories);
    if (action.type === "stories-add") {
      // New stories are appended in the order they were sent, so each lines up with its body.
      after.stories.slice(before.stories.length).forEach((story, i) => {
        const body = action.stories[i]?.body;
        if (body) this.ctx.storage.kv.put(`body:${story.id}`, body);
      });
    }
    if (action.type === "story-remove") this.ctx.storage.kv.delete(`body:${action.id}`);
    if (action.type === "stories-clear") for (const story of before.stories) this.ctx.storage.kv.delete(`body:${story.id}`);
    // The record shows each story's estimate against the last round played for it.
    const estimated = action.type === "next" ? before.round.story : action.type === "story-estimate" ? action.id : null;
    if (estimated) this.#saveEstimate(estimated, after.stories);
    // Kept rooms show their latest topic on the owner's home page; a cleared topic doesn't count.
    if (after.round.topic && after.round.topic !== before.round.topic && this.#owner()) {
      this.#background(this.env.DB.prepare("UPDATE rooms SET topic = ? WHERE code = ?").bind(after.round.topic, this.#code()).run());
    }
    this.#broadcast();
  }

  /** Makes someone a host or stops them hosting. Hosts only, and only for people in the room. */
  #host(ws: WebSocket, seat: Seat, msg: Extract<ValidClientMessage, { type: "host" }>): void {
    if (!this.#isHost(seat.id)) {
      send(ws, { type: "error", message: "Only hosts can choose who hosts." });
      return;
    }
    if (msg.on && !this.#joined().some((j) => j.seat.id === msg.id)) return;
    const hosts = setHost(this.#hosts(), msg.id, msg.on);
    if (!hosts) return;
    this.ctx.storage.kv.put("hosts", hosts);
    this.#settleHosts();
    this.#broadcast();
  }

  /**
   * Moves someone between the table and watching, in every tab they have open. Watching before the
   * reveal takes their vote back, as it does when they switch themselves.
   */
  #moveSeat(ws: WebSocket, seat: Seat, msg: Extract<ValidClientMessage, { type: "seat" }>): void {
    if (msg.id !== seat.id && !this.#isHost(seat.id)) {
      send(ws, { type: "error", message: "Only hosts can move other people." });
      return;
    }
    const theirs = this.#joined().filter((j) => j.seat.id === msg.id && j.seat.spectator !== msg.spectator);
    for (const { ws: socket, seat: before } of theirs) {
      const moved = { ...before, spectator: msg.spectator };
      socket.serializeAttachment(moved);
      this.#seats.set(socket, moved);
    }
    const [first] = theirs;
    if (!first) return;
    const round = syncSeat(this.#round(), { ...first.seat, spectator: msg.spectator });
    if (round) this.#saveRound(round);
    this.#broadcast();
  }

  /** Sends a throw to everyone, so they all see it fly. Only at someone who's here, and not too fast. */
  #throw(ws: WebSocket, seat: Seat, msg: Extract<ValidClientMessage, { type: "throw" }>): void {
    if (msg.to === seat.id || !take(this.#throwBuckets, ws, THROW_BUCKET_SIZE, THROW_REFILL_PER_MS)) return;
    const joined = this.#joined();
    if (!joined.some((j) => j.seat.id === msg.to)) return;
    for (const j of joined) send(j.ws, { type: "throw", from: seat.id, to: msg.to, emoji: msg.emoji });
  }

  /** Leaving on purpose: no grace period, so if they were the last host it passes on straight away. */
  #leave(ws: WebSocket, seat: Seat): void {
    // Still here in another tab, so this is just one tab closing; the grace period covers the rest.
    if (this.#joined(ws).some((j) => j.seat.id === seat.id)) return;
    const { [seat.id]: _, ...present } = this.#present();
    this.ctx.storage.kv.put("present", present);
    const hosts = setHost(this.#hosts(), seat.id, false);
    if (hosts) this.ctx.storage.kv.put("hosts", hosts);
    this.#settleHosts();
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

  async #left(ws: WebSocket): Promise<void> {
    const seat = this.#seat(ws);
    const rest = this.ctx.getWebSockets().filter((w) => w !== ws);
    if (seat && !rest.some((w) => this.#seat(w)?.id === seat.id)) {
      // Dropped off rather than left: they keep their place, and any hosting, for a grace period.
      const present = this.#present();
      const was = present[seat.id];
      if (was) this.ctx.storage.kv.put("present", { ...present, [seat.id]: { ...was, away: Date.now() } });
    }
    if (rest.length === 0) this.ctx.storage.kv.put("emptySince", Date.now());
    else if (seat) this.#broadcast(ws);
    await this.#schedule();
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

  #stories(): Story[] {
    // Stories saved before links existed have none.
    return (this.ctx.storage.kv.get<Story[]>("stories") ?? []).map((s) => ({ ...s, url: s.url ?? null }));
  }

  #hosts(): string[] {
    return this.ctx.storage.kv.get<string[]>("hosts") ?? [];
  }

  /** Everyone here, or only just dropped off, by player id. */
  #present(): Record<string, Presence> {
    return this.ctx.storage.kv.get<Record<string, Presence>>("present") ?? {};
  }

  /** The owner always hosts their own room. */
  #isHost(id: string): boolean {
    return this.#owner()?.id === id || this.#hosts().includes(id);
  }

  /** Hands hosting on if nobody here has it. */
  #settleHosts(): void {
    const online = new Set(this.#joined().map((j) => j.seat.id));
    const gone = markGone(this.#present(), online, Date.now());
    if (gone) {
      this.ctx.storage.kv.put("present", gone);
      this.ctx.waitUntil(this.#schedule());
    }
    const hosts = settleHosts(this.#hosts(), this.#owner()?.id, this.#present(), online);
    if (hosts) this.ctx.storage.kv.put("hosts", hosts);
  }

  /** Sets the alarm for whatever's due first: a host's grace period running out, or an empty room's tidy-up. */
  async #schedule(): Promise<void> {
    const due = Object.values(this.#present()).flatMap((p) => (p.away === null ? [] : [p.away + HOST_GRACE_MS]));
    const emptySince = this.ctx.storage.kv.get<number>("emptySince");
    if (emptySince !== undefined) due.push(emptySince + EMPTY_ROOM_TTL_MS);
    if (due.length === 0) await this.ctx.storage.deleteAlarm();
    else await this.ctx.storage.setAlarm(Math.min(...due));
  }

  /** Adds a revealed round to the record and drops the oldest past RECORD_LIMIT. */
  #record(round: Round): void {
    const votes = Object.values(round.votes)
      .map(({ name, card }) => ({ name, card }))
      .sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
    this.ctx.storage.sql.exec(
      "INSERT INTO rounds (at, topic, deck, votes, story) VALUES (?, ?, ?, ?, ?)",
      Date.now(), round.topic, round.deck.name, JSON.stringify(votes), round.story,
    );
    this.ctx.storage.sql.exec("DELETE FROM rounds WHERE id <= (SELECT max(id) FROM rounds) - ?", RECORD_LIMIT);
    this.#markSeen("round", `${this.#code()}:${round.number}`);
  }

  /** Sets or clears a story's description. Returns whether it changed. */
  #saveBody(id: string, body: string): boolean {
    if (!this.#stories().some((s) => s.id === id)) return false;
    const key = `body:${id}`;
    if ((this.ctx.storage.kv.get<string>(key) ?? "") === body) return false;
    if (body) this.ctx.storage.kv.put(key, body);
    else this.ctx.storage.kv.delete(key);
    return true;
  }

  /** Copies a story's estimate onto the last round played for it. */
  #saveEstimate(storyId: string, stories: Story[]): void {
    const estimate = stories.find((s) => s.id === storyId)?.estimate ?? null;
    this.ctx.storage.sql.exec("UPDATE rounds SET estimate = ? WHERE id = (SELECT max(id) FROM rounds WHERE story = ?)", estimate, storyId);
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

  /** Every socket that has joined, with its seat. */
  #joined(except?: WebSocket): { ws: WebSocket; seat: Seat }[] {
    return this.ctx.getWebSockets().flatMap((ws) => {
      const seat = ws === except ? null : this.#seat(ws);
      return seat ? [{ ws, seat }] : [];
    });
  }

  /** Everyone sat at the table right now (spectators aren't dealt in). */
  #seatedIds(): string[] {
    return [...new Set(this.#joined().flatMap(({ seat }) => (seat.spectator ? [] : [seat.id])))];
  }

  /** Who's at the table and what they're on, for someone still on the join screen. */
  #lobby(): ServerMessage {
    const seated = new Map(this.#joined().flatMap(({ seat }) => (seat.spectator ? [] : [[seat.id, seat.name] as const])));
    return { type: "lobby", names: [...seated.values()], topic: this.#round().topic };
  }

  /** Sends every joined socket its view of the room. Each view differs only in `you`, `mine` and `signedIn`. */
  #broadcast(except?: WebSocket): void {
    const round = this.#round();
    const joined = this.#joined(except);
    const owner = this.#owner() ?? null;
    const hosts = new Set(this.#hosts());
    const shared = {
      code: this.#code(),
      deck: round.deck,
      topic: round.topic,
      revealed: round.revealed,
      round: round.number,
      players: playerViews(round, joined.map((j) => j.seat), (id) => id === owner?.id || hosts.has(id)),
      owner,
      stories: this.#stories(),
      story: round.story,
      storyBody: round.story ? this.ctx.storage.kv.get<string>(`body:${round.story}`) ?? null : null,
    };
    for (const { ws, seat } of joined) {
      const room = { ...shared, you: seat.id, mine: round.votes[seat.id]?.card ?? null, signedIn: seat.account };
      send(ws, { type: "state", room });
    }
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

/** Spends one token from the socket's bucket. False means drop the message. */
function take(buckets: WeakMap<WebSocket, Bucket>, ws: WebSocket, size: number, refillPerMs: number): boolean {
  const now = Date.now();
  const bucket = buckets.get(ws) ?? { tokens: size, at: now };
  bucket.tokens = Math.min(size, bucket.tokens + (now - bucket.at) * refillPerMs);
  bucket.at = now;
  buckets.set(ws, bucket);
  if (bucket.tokens < 1) return false;
  bucket.tokens -= 1;
  return true;
}

/** A guest's public id: a hash of their browser's secret, so knowing the id doesn't let you vote as them. */
async function guestId(secret: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
  const hex = Array.from(new Uint8Array(digest).slice(0, 10), (b) => b.toString(16).padStart(2, "0")).join("");
  return `g_${hex}`;
}
