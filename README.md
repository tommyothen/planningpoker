# Planning Poker

Free planning poker at poker.tommyothen.dev. Open a room, share the link, vote, reveal. No account needed. Hosts line up stories to estimate (typed, pasted, or imported from a GitLab CSV with their descriptions), anyone can throw things at anyone, everyone picks their own theme (Classic, GitLab, Midnight or Ocean), and every room keeps a public history at `/<code>/record`, with CSV export, for good. Signing in keeps rooms on your home page, saves custom decks and adds your avatar.

Runs entirely on Cloudflare: one Worker serves the SPA and a small account API, one Durable Object per room code holds the round and every socket (hibernation API, so idle rooms cost nothing), and D1 holds kept rooms, custom decks and the daily usage count. Clerk handles sign-in.

## Develop

```bash
pnpm install
pnpm dev        # applies local D1 migrations, then Vite with the Worker and DOs in workerd
pnpm verify     # typecheck, unit tests, build
pnpm test:e2e   # two browsers play a round, desktop and phone sizes
```

On Zeus, run Playwright with `PLAYWRIGHT_BROWSERS_PATH=/etc/playwright-browsers PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS=true` (it stays pinned to 1.59.1).

For guest screenshots, use `pnpm shots home` or `pnpm shots table`. Add `--project=phone` or `--project=desktop` to capture just one size. Run `pnpm shots:all` for both scenes at both sizes. Each capture replaces only its own PNG in `shots/`. The table opens a fresh local room each time.

For repeated edits, keep `pnpm dev --port 5199 --strictPort` running in this checkout. Playwright reuses it or starts a temporary server if the port is free.

Without keys the app is guest-only. For accounts locally, copy `.env.example` to `.env.local` and `.dev.vars.example` to `.dev.vars`, filled in from a Clerk development instance.

## Layout

| Path | What |
| --- | --- |
| `src/worker/index.ts` | Worker entry: `/ws/:code` to the room DO, `/api/*` account routes (Bearer Clerk token) |
| `src/worker/room.ts` | `PokerRoom` DO: sockets, round, stories, hosts, owner, the record table, hand-over and tidy-up alarm |
| `src/worker/stories.ts` | Pure story list logic: add, edit, reorder, and Next story saving estimates. Unit tested |
| `src/worker/hosts.ts` | Pure hosting rules: who hosts, and handing it on. Unit tested |
| `src/worker/round.ts` | Pure round logic (votes, reveal, reset, decks, player views). Unit tested |
| `src/worker/auth.ts` | Networkless Clerk token check |
| `src/shared/` | Wire types, decks, ArkType message validators, round summary |
| `src/web/store.ts` | Room socket, reconnects and every room action. Lives outside React |
| `src/web/clerk.tsx` | The only Clerk import, lazy-loaded; fills `account.ts` for everything else |
| `src/web/room/` | The room page: felt table, hand, topic, stories panel, seat menus and throws, deck menu |
| `src/web/Record.tsx` | A room's history page, `/<code>/record` |
| `src/web/theme.ts` | Each person's theme, kept in their browser; the colours are roles in `index.css` |
| `src/web/Home.tsx` | New room, join, and your kept rooms and decks when signed in |
| `e2e/` | Playwright specs |
| `migrations/` | D1 schema |

Rooms: any lowercase slug is a room (`/team-rocket`). Rooms are never deleted, so their links and history keep working; a day after the last person leaves, only an unfinished round is cleared. Keeping a room (signed in) lists it on your home page and makes you its host for good.

Hosts: whoever opens a room hosts it, and hosts can make others hosts. Hosts set the topic, manage the story list, reveal, re-vote, change the deck and move on to the next story; everyone votes and throws things, and can move between the table and watching (hosts can move anyone). If a host leaves on purpose (Leave room) and no other host is there, hosting passes straight to whoever has been there longest. If they just close the tab, it waits two minutes in case they come back.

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
