/** What the daily usage table counts. See migrations/0001_init.sql. */
export type SeenKind = "player" | "account" | "room" | "round";

/**
 * Records that something was seen today. One row per thing per UTC day, so
 * repeats are free. Runs in the background and only logs on failure: a D1
 * hiccup must never hold up a room.
 */
export function markSeen(ctx: { waitUntil(p: Promise<unknown>): void }, db: D1Database, kind: SeenKind, id: string): void {
  const day = new Date().toISOString().slice(0, 10);
  ctx.waitUntil(
    db.prepare("INSERT OR IGNORE INTO seen (day, kind, id) VALUES (?, ?, ?)")
      .bind(day, kind, id)
      .run()
      .catch((error: unknown) => console.error("seen write failed", kind, error)),
  );
}
