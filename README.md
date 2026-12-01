# Planning Poker

Free planning poker at poker.tommyothen.dev. Open a room, share the link, vote, reveal. No account needed; signing in keeps rooms, saves custom decks, adds your avatar and unlocks round history with CSV export.

Runs entirely on Cloudflare: one Worker serves the SPA and a small account API, one Durable Object per room code holds the round and every socket (hibernation API, so idle rooms cost nothing), and D1 holds kept rooms, custom decks and the daily usage count. Clerk handles sign-in.

## Develop

```bash
pnpm install
pnpm dev        # applies local D1 migrations, then Vite with the Worker and DOs in workerd
pnpm verify     # typecheck, unit tests, build
pnpm test:e2e   # two browsers play a round, desktop and phone sizes
```

On Zeus, run Playwright with `PLAYWRIGHT_BROWSERS_PATH=/etc/playwright-browsers PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS=true` (it stays pinned to 1.59.1).

Without keys the app is guest-only. For accounts locally, copy `.env.example` to `.env.local` and `.dev.vars.example` to `.dev.vars`, filled in from a Clerk development instance.

## Layout

| Path | What |
| --- | --- |
| `src/worker/index.ts` | Worker entry: `/ws/:code` to the room DO, `/api/*` account routes (Bearer Clerk token) |
| `src/worker/room.ts` | `PokerRoom` DO: sockets, round, owner, history table, empty-room clean-up alarm |
| `src/worker/round.ts` | Pure round logic (votes, reveal, reset, decks, player views). Unit tested |
| `src/worker/auth.ts` | Networkless Clerk token check |
| `src/shared/` | Wire types, decks, ArkType message validators, round summary |
| `src/web/store.ts` | Room socket, reconnects and every room action. Lives outside React |
| `src/web/clerk.tsx` | The only Clerk import, lazy-loaded; fills `account.ts` for everything else |
| `src/web/room/` | The room page: felt table, hand, topic, history panel, deck menu |
| `src/web/Home.tsx` | New room, join, and your kept rooms and decks when signed in |
| `e2e/` | Playwright specs |
| `migrations/` | D1 schema |

Rooms: any lowercase slug is a room (`/team-rocket`). Guest rooms delete themselves 24 hours after the last person leaves. Kept rooms stay, and only their unfinished round is cleared.

## First deploy

1. Create a Clerk application for `poker.tommyothen.dev` (production instance plus its DNS records). In Sessions, customise the session token with `{ "avatar": "{{user.image_url}}" }`.
2. `wrangler login`, then `pnpm exec wrangler secret put CLERK_JWT_KEY` with the production instance's JWT public key (PEM).
3. Put the production publishable key in `.env.production.local` as `VITE_CLERK_PUBLISHABLE_KEY`.
4. `pnpm run release` (runs `pnpm verify`, then `wrangler deploy`; Wrangler provisions the D1 database), then `pnpm db:migrate`.

## Usage numbers

Clerk's dashboard counts accounts. For everyone, guests included, run this in the D1 console or with `wrangler d1 execute planningpoker --remote --command`:

```sql
SELECT day, kind, count(*) FROM seen GROUP BY day, kind ORDER BY day DESC;
```

`player` is anyone who joined a room, `account` the signed-in subset, `room` rooms used that day and `round` rounds revealed.
