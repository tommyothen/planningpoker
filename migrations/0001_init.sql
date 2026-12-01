-- Rooms a signed-in user has kept. The room DO also stores its owner; this
-- table is only the index behind "My rooms".
CREATE TABLE rooms (
  code       TEXT PRIMARY KEY,
  owner      TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX rooms_by_owner ON rooms (owner, created_at);

-- Card decks saved to an account. `cards` is a JSON array of strings.
CREATE TABLE decks (
  id         TEXT PRIMARY KEY,
  owner      TEXT NOT NULL,
  name       TEXT NOT NULL,
  cards      TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX decks_by_owner ON decks (owner, created_at);

-- Daily usage: one row per thing seen per UTC day. kind is 'player' (anyone
-- who joined a room), 'account' (signed in), 'room' or 'round' (a reveal).
-- SELECT day, kind, count(*) FROM seen GROUP BY day, kind ORDER BY day DESC;
CREATE TABLE seen (
  day  TEXT NOT NULL,
  kind TEXT NOT NULL,
  id   TEXT NOT NULL,
  PRIMARY KEY (day, kind, id)
) WITHOUT ROWID;
