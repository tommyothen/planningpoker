import { type } from "arktype";
import { Hono } from "hono";
import { deck, displayName } from "../shared/messages.ts";
import { newRoomCode, parseRoomCode, type KeptRoom, type RoomRecord, type SavedDeck } from "../shared/protocol.ts";
import { bearer, verifyAccount, type Account } from "./auth.ts";

export { PokerRoom } from "./room.ts";

/** Saved decks per account. Plenty for anyone, small enough to list in one go. */
const MAX_DECKS = 50;

const app = new Hono<{ Bindings: Env }>();

/** A room's socket. Every player of a room code lands on the same Durable Object. */
app.get("/ws/:code", async (c) => {
  const code = parseRoomCode(c.req.param("code"));
  if (!code) return c.text("Not a room code", 400);
  if (c.req.header("Upgrade") !== "websocket") return c.text("Expected a WebSocket upgrade", 426);
  return c.env.ROOM.getByName(code).fetch(c.req.raw);
});

/** A room's record: every revealed round. Public, like the room itself: anyone with the code can read it. */
app.get("/api/record/:code", async (c) => {
  const code = parseRoomCode(c.req.param("code"));
  if (!code) return c.json({ error: "not_found" }, 404);
  c.header("Cache-Control", "no-store");
  const record = await c.env.ROOM.getByName(code).record();
  return c.json({ code, ...record } satisfies RoomRecord);
});

// ---------------------------------------------------------------------------
// Account API. Every route needs `Authorization: Bearer <Clerk session token>`.
// ---------------------------------------------------------------------------

const api = new Hono<{ Bindings: Env; Variables: { account: Account } }>();

api.use(async (c, next) => {
  c.header("Cache-Control", "private, no-store");
  const account = await verifyAccount(c.env, bearer(c.req.raw));
  if (!account) return c.json({ error: "signed_out" }, 401);
  c.set("account", account);
  await next();
});

/** Rooms this account keeps, newest first. */
api.get("/rooms", async (c) => {
  const { results } = await c.env.DB.prepare(
    "SELECT code, created_at AS createdAt, topic FROM rooms WHERE owner = ? ORDER BY created_at DESC LIMIT 100",
  ).bind(c.var.account.id).all<KeptRoom>();
  return c.json(results);
});

const newRoom = type({ name: displayName, "code?": "string" });

/** Keeps a room: a fresh random code, or a chosen one if nobody else keeps it. */
api.post("/rooms", async (c) => {
  const body = newRoom(await c.req.json());
  if (body instanceof type.errors) return c.json({ error: body.summary }, 400);
  const code = body.code === undefined ? newRoomCode() : parseRoomCode(body.code);
  if (!code) return c.json({ error: "Room names are 3 to 32 lowercase letters, numbers or dashes." }, 400);
  const owned = await c.env.ROOM.getByName(code).claim(code, { id: c.var.account.id, name: body.name });
  if (!owned) return c.json({ error: "Someone else already keeps that room." }, 409);
  return c.json({ code }, 201);
});

/** Stops keeping a room. The room and its record stay; it just leaves your list. */
api.delete("/rooms/:code", async (c) => {
  const code = parseRoomCode(c.req.param("code"));
  if (!code) return c.json({ error: "not_found" }, 404);
  const released = await c.env.ROOM.getByName(code).release(c.var.account.id);
  return released ? c.body(null, 204) : c.json({ error: "not_found" }, 404);
});

api.get("/decks", async (c) => {
  const { results } = await c.env.DB.prepare(
    "SELECT id, name, cards FROM decks WHERE owner = ? ORDER BY created_at LIMIT ?",
  ).bind(c.var.account.id, MAX_DECKS).all<{ id: string; name: string; cards: string }>();
  return c.json(results.map((d): SavedDeck => ({ ...d, cards: JSON.parse(d.cards) })));
});

api.post("/decks", async (c) => {
  const body = deck(await c.req.json());
  if (body instanceof type.errors) return c.json({ error: body.summary }, 400);
  const owner = c.var.account.id;
  const count = await c.env.DB.prepare("SELECT count(*) AS n FROM decks WHERE owner = ?").bind(owner).first<number>("n");
  if ((count ?? 0) >= MAX_DECKS) return c.json({ error: `You can save up to ${MAX_DECKS} decks.` }, 400);
  const id = crypto.randomUUID();
  await c.env.DB.prepare("INSERT INTO decks (id, owner, name, cards, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind(id, owner, body.name, JSON.stringify(body.cards), Date.now()).run();
  return c.json({ id, ...body } satisfies SavedDeck, 201);
});

/** Replaces a deck's name and cards. Rooms already using the old version keep it until someone picks again. */
api.put("/decks/:id", async (c) => {
  const body = deck(await c.req.json());
  if (body instanceof type.errors) return c.json({ error: body.summary }, 400);
  const id = c.req.param("id");
  const { meta } = await c.env.DB.prepare("UPDATE decks SET name = ?, cards = ? WHERE id = ? AND owner = ?")
    .bind(body.name, JSON.stringify(body.cards), id, c.var.account.id).run();
  return meta.changes > 0 ? c.json({ id, ...body } satisfies SavedDeck) : c.json({ error: "not_found" }, 404);
});

api.delete("/decks/:id", async (c) => {
  const { meta } = await c.env.DB.prepare("DELETE FROM decks WHERE id = ? AND owner = ?")
    .bind(c.req.param("id"), c.var.account.id).run();
  return meta.changes > 0 ? c.body(null, 204) : c.json({ error: "not_found" }, 404);
});

app.route("/api", api);

export default app;
