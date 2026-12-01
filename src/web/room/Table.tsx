import { useEffect, useState } from "react";
import type { PlayerView, RoomView } from "../../shared/protocol.ts";
import { numeric, settledOn, summarise, type Summary } from "../../shared/summary.ts";
import { formatAverage } from "../format.ts";
import { next, reset, reveal } from "../store.ts";
import { Avatar, CardFace, cn, CrownIcon, ExternalIcon, EyeIcon, LinkIcon, primaryButton, TickIcon, useCopyLink } from "../ui.tsx";
import { amHost, hostNames } from "./roles.ts";
import { SeatMenu } from "./Throws.tsx";
import { editNextTopic } from "./Topic.tsx";

/**
 * The felt shows what's happening (who's voted, then the result); the actions to move the round on
 * live in one row between the table and your hand, the same on a desktop and a phone.
 */

/** Who sits at the table, who's watching, who we're waiting on, and the summary once cards are face up. */
export function tally(room: RoomView) {
  const seated = seatOrder(room.players.filter((p) => !p.spectator));
  const cards = room.players.flatMap((p) => (p.card ? [p.card] : []));
  // Turnout counts the people dealt into this round. Anyone who arrived after the reveal waits for the next,
  // and someone who dropped off without voting doesn't hold everyone else up.
  const dealt = seated.filter((p) => !p.late && (p.online || p.voted));
  const waiting = dealt.filter((p) => !p.voted);
  const summary = room.revealed ? summarise(cards, room.deck.cards) : null;
  return {
    you: room.you,
    topic: room.topic,
    seated,
    dealt,
    voted: dealt.length - waiting.length,
    waiting,
    // On your own there's nobody to reveal to, so the table asks you to invite people instead.
    alone: seated.length < 2,
    // Only hosts reveal and re-vote; everyone else is told who they're waiting for.
    host: amHost(room),
    hosts: hostNames(room),
    summary,
    outliers: summary ? outliers(summary, room.deck.cards) : null,
  };
}

type Tally = ReturnType<typeof tally>;

/** The order this page first saw each player in. New arrivals go to the end, so nobody already seated moves. */
const firstSeen = new Map<string, number>();

function seatOrder(players: PlayerView[]): PlayerView[] {
  for (const p of players) if (!firstSeen.has(p.id)) firstSeen.set(p.id, firstSeen.size);
  return [...players].sort((a, b) => (firstSeen.get(a.id) ?? 0) - (firstSeen.get(b.id) ?? 0));
}

/**
 * The lowest and highest estimates played, in deck order so T-shirt sizes work too: the first
 * people to ask why. The most picked card is never an outlier, so only the odd ones out get tagged.
 */
function outliers({ counts, verdict }: Summary, deck: readonly string[]): { low: string | null; high: string | null } | null {
  if (verdict.kind === "agreed" || verdict.kind === "single" || verdict.kind === "none") return null;
  const estimates = counts.filter((c) => c.card !== "?" && c.card !== "☕").map((c) => c.card);
  const order = (card: string) => numeric(card) ?? deck.indexOf(card);
  // With only two values in play it's a split, not a spread, so there's nobody to single out.
  if (estimates.length < 3) return null;
  const sorted = [...estimates].sort((a, b) => order(a) - order(b));
  const usual = verdict.kind === "most" ? [verdict.card] : verdict.cards;
  const low = sorted[0] ?? null;
  const high = sorted.at(-1) ?? null;
  return { low: low && !usual.includes(low) ? low : null, high: high && !usual.includes(high) ? high : null };
}

type Tag = "low" | "high" | null;

const tagFor = (card: string | null, extremes: Tally["outliers"]): Tag =>
  !card || !extremes ? null : card === extremes.low ? "low" : card === extremes.high ? "high" : null;

/** "waiting on Chen", "waiting on you and Isla", "waiting on 5, including you", or "everyone's in". Once someone's voted. */
function waitingOn({ waiting, you }: Tally): string {
  if (waiting.length === 0) return "everyone's in";
  const ordered = [...waiting].sort((a, b) => Number(b.id === you) - Number(a.id === you));
  const names = ordered.map((p) => (p.id === you ? "you" : p.name.split(" ")[0]));
  if (names.length <= 2) return `waiting on ${names.join(" and ")}`;
  return `waiting on ${names.length}${ordered[0]?.id === you ? ", including you" : ""}`;
}

/** Whether a card is the one everyone agreed on, so the table can pick those cards out. */
const agreedOn = (summary: Summary | null) => (card: string | null) =>
  card !== null && summary?.verdict.kind === "agreed" && card === summary.verdict.card;

/** Seat width in px; the felt grows with the row. */
const SEAT = 120;

/** Splits the table in two with you in the middle of the bottom row, right above your hand; everyone else alternates rows by arrival. */
function seating(seated: PlayerView[], you: string): [PlayerView[], PlayerView[]] {
  const me = seated.find((p) => p.id === you);
  const others = seated.filter((p) => p !== me);
  const top = others.filter((_, i) => i % 2 === 0);
  const bottom = others.filter((_, i) => i % 2 === 1);
  if (me) bottom.splice(Math.ceil(bottom.length / 2), 0, me);
  return [top, bottom];
}

/** Seats round a felt table, half along the top edge and half along the bottom. Tablet and up. */
export function Table({ room }: { room: RoomView }) {
  const counts = tally(room);
  const rows = seating(counts.seated, room.you);
  const perRow = Math.max(rows[0].length, rows[1].length, 3);
  const seat = perRow > 4 ? SEAT + 12 : SEAT;
  const gap = perRow > 4 ? 12 : 44;
  const width = Math.max(760, perRow * (seat + gap) - gap + 200);
  const agreed = agreedOn(counts.summary);
  // Past eight seats full names start to touch, so the table goes to first names like the phone.
  const crowded = counts.seated.length > 8;
  const names = crowded ? shortNames(counts.seated) : null;
  const alone = rows[0].length === 0;

  return (
    <div className="hidden justify-center md:flex">
      {/*
        The felt sits behind the seats, its edge between the names and the cards and its inner line round the middle.
        It starts in the same place with or without anyone across from you, so the table doesn't jump when they arrive;
        on your own it's too shallow for the inner line, so that goes.
      */}
      <div style={{ width }} className="relative flex max-w-[calc(100%-32px)] flex-col gap-4">
        <div className={cn("felt absolute inset-x-0 inset-y-12 rounded-[160px] [--line:96px_112px] [--rail:8px]", alone && "before:hidden")} />
        {rows.map((players, i) => (
          <div key={i} style={{ columnGap: gap }} className={cn("relative flex flex-wrap justify-center gap-y-4", players.length > 0 ? "min-h-[140px]" : "min-h-12", i === 1 && "order-last")}>
            {players.map((player, order) => (
              <Seat
                key={player.id} player={player} name={player.id === room.you ? "You" : names?.get(player.id) ?? player.name} room={room}
                top={i === 0} order={order} width={seat} highlight={agreed(player.card)} tag={tagFor(player.card, counts.outliers)} lift={counts.outliers !== null}
              />
            ))}
          </div>
        ))}
        {/* A fixed height, so nothing on the table moves when the cards turn over. */}
        <div aria-live="polite" className="relative flex h-36 items-center justify-center px-28 text-white">
          <Centre counts={counts} />
        </div>
        {/* Watchers stand at the far end of the table, out of the way of the seats. */}
        <Watchers room={room} />
      </div>
    </div>
  );
}

/** What a seat is up to, in a word, when its card doesn't say: "Waiting", "No vote", "Late" or "Offline". */
function seatNote(player: PlayerView, revealed: boolean, you: boolean): string | null {
  if (!player.online) return "Offline";
  if (!revealed) return player.voted || you ? null : "Waiting";
  return player.card ? null : player.late ? "Late" : "No vote";
}

/**
 * A seat: the card on the felt, and off the edge of the table the name with any note under it.
 * The name block is the same height with or without a note, so every card in a row lines up.
 */
function Seat({ player, name, room, top, order, width, highlight, tag, lift }: {
  player: PlayerView; name: string; room: RoomView; top: boolean; order: number; width: number; highlight: boolean; tag: Tag; lift: boolean;
}) {
  const you = player.id === room.you;
  const note = seatNote(player, room.revealed, you);
  const noted = note || player.host;
  // The name sits next to the felt on both rows and any note goes on the outside, so every name in a
  // row is the same short distance from its card. The block keeps its height with or without a note.
  const label = (
    <div className={cn("flex h-10 max-w-full flex-col items-center", top ? "justify-end" : "justify-start")}>
      {noted && top && <Note note={note} host={player.host} online={player.online} />}
      <span className="flex h-6 max-w-full items-center gap-2 text-[15px]">
        <Avatar name={player.name} image={player.avatar} size={24} ring={you} offline={!player.online} />
        <span title={player.name} className={cn("truncate", you && "font-semibold")}>{name}</span>
      </span>
      {noted && !top && <Note note={note} host={player.host} online={player.online} />}
    </div>
  );
  const slot = <Slot player={player} revealed={room.revealed} order={order} highlight={highlight} tag={tag} lift={lift} mine={you ? room.mine : undefined} size="table" />;
  return (
    <SeatMenu player={player} room={room} above={!top} className="flex flex-col items-center">
      <div style={{ width }} className="flex flex-col items-center gap-6">
        {top ? <>{label}{slot}</> : <>{slot}{label}</>}
      </div>
    </SeatMenu>
  );
}

/**
 * A seat's note on the cream round the desktop table: a crown for a host, then what they're up to.
 * Offline is a warm brown so it reads apart from "Waiting"; hosting alone is the crown's gold-brown.
 */
function Note({ note, host, online }: { note: string | null; host: boolean; online: boolean }) {
  return (
    <span className={cn("flex items-center gap-1 whitespace-nowrap text-sm leading-4", !online ? "font-medium text-warn" : note ? "text-mut" : "font-medium text-brass")}>
      {host && <CrownIcon />}
      {[host && "Host", note].filter(Boolean).join(" · ")}
    </span>
  );
}

/** Seat cards: on the desktop table, on a phone, and on a phone with a crowd to fit. */
const SLOT_SIZES = {
  table: "h-[76px] w-[54px] rounded-lg",
  phone: "h-[60px] w-11 rounded-md",
  crowd: "h-[50px] w-9 rounded-[5px]",
} as const;

// Ochre and navy: distinct from each other and from anything that means "wrong".
const tagColour = { high: "#795015", low: "#244b70" } as const;

/**
 * A player's place on the table: face down, face up, or an empty outline (the seat's note says why).
 * Your own card stays face down like everyone else's, with its value peeking out so you can check it.
 * "high" and "low" print as a band inside the bottom of the card, the same on a desktop and a phone.
 */
function Slot({ player, revealed, order, highlight, tag, lift = false, mine, size: kind }: {
  player: PlayerView; revealed: boolean; order: number; highlight: boolean; tag: Tag;
  /** Some card on the table has a high or low ribbon, so every value lifts to the same line. */
  lift?: boolean;
  /** Set on your own seat: the card you've picked (or null), which only you can see before the reveal. */
  mine?: string | null;
  size: keyof typeof SLOT_SIZES;
}) {
  const you = mine !== undefined;
  const small = kind !== "table";
  const size = SLOT_SIZES[kind];
  const peek = !revealed && you ? mine ?? null : null;
  const label = `${you ? "You" : player.name}: ${
    revealed ? (player.card ? `played ${player.card}${tag ? `, the ${tag}est` : ""}` : player.late ? "joined after the reveal" : "didn't vote")
    : peek ? `picked ${peek}, hidden until the reveal`
    : player.voted ? "voted" : "not voted yet"
  }`;
  // A white ring marks your card on the big table. An empty seat doesn't get one, and on a phone's
  // small cards the bold "You" underneath does the job without crowding the card.
  const ring = you && !highlight && !small && "outline-2 outline-offset-2 outline-white";
  let body;
  if (revealed && player.card) {
    const long = player.card.length > 2;
    body = (
      <div
        style={{ animationDelay: `${order * 70}ms` }}
        className={cn(
          size,
          "relative flex animate-flip items-center justify-center overflow-hidden bg-paper font-card font-bold text-ink shadow-[0_2px_4px_rgb(0_0_0/0.3)] motion-reduce:animate-none",
          small ? (long ? "text-xs" : "text-xl") : (long ? "text-base" : "text-[28px]"),
          // Lifted so the value sits centred in the white above a high or low ribbon.
          (tag || lift) && (small ? "pb-4" : "pb-5"),
          highlight && "outline-3 outline-offset-1 outline-[#e8c45a]",
          ring,
        )}
      >
        <CardFace card={player.card} size={small ? 18 : 24} />
        {/* Inset, so the card's white edge still runs all the way round against the felt. */}
        {tag && (
          <span
            style={{ background: tagColour[tag] }}
            className={cn("absolute text-center font-sans font-semibold text-white", small ? "inset-x-0.5 bottom-0.5 rounded-[3px] text-xs leading-4" : "inset-x-[3px] bottom-[3px] rounded-[4px] text-[13px] leading-[18px]")}
          >
            {tag}
          </span>
        )}
      </div>
    );
  } else if (player.voted || peek) {
    body = (
      <div className={cn(size, "card-back flex items-center justify-center", small && "border-2", ring)}>
        {peek && (
          <span
            className={cn(
              "flex max-w-[calc(100%-6px)] items-center justify-center rounded-[4px] bg-paper px-0.5 font-card font-bold text-ink shadow-[0_1px_3px_rgb(0_0_0/0.35)]",
              small ? "h-6 min-w-5" : "h-8 min-w-7",
              peek.length > 2 || small ? "text-xs" : "text-[15px]",
            )}
          >
            {/* Labels too long for the chip get a tick; the line above your hand still names the card. */}
            {peek.length > 3 ? <TickIcon size={12} /> : <CardFace card={peek} size={small ? 12 : 15} />}
          </span>
        )}
      </div>
    );
  } else {
    // Waiting is a bright dashed outline; after the reveal a missing vote turns a softer green with a dash.
    body = (
      <div
        className={cn(
          size,
          "flex items-center justify-center border-2 border-dashed",
          revealed ? "border-[#a7c7b9] font-semibold text-[#dbe9e2]" : "border-[#e2f0e9]",
        )}
      >
        {revealed && "–"}
      </div>
    );
  }
  return <div role="img" aria-label={label} data-seat={player.id}>{body}</div>;
}

/** Someone watching, as a small chip you can press like a seat: their avatar and first name. */
function Watcher({ player, room, above }: { player: PlayerView; room: RoomView; above: boolean }) {
  const you = player.id === room.you;
  return (
    <SeatMenu player={player} room={room} above={above}>
      <span data-seat={player.id} title={player.name} className="flex max-w-24 items-center gap-1.5 rounded-full py-0.5 pl-0.5 pr-2 text-[13px] text-white transition-colors hover:bg-white/10">
        <Avatar name={player.name} image={player.avatar} size={20} ring={you} />
        <span className={cn("truncate", you && "font-semibold")}>{you ? "You" : player.name.split(" ")[0]}</span>
        {player.host && <CrownIcon size={11} />}
      </span>
    </SeatMenu>
  );
}

/** Who's watching rather than playing, at the far end of the desktop table. Past five, the rest are counted. */
function Watchers({ room }: { room: RoomView }) {
  const watching = room.players.filter((p) => p.spectator);
  if (watching.length === 0) return null;
  const shown = watching.length > 5 ? watching.slice(0, 4) : watching;
  const rest = watching.slice(shown.length);
  return (
    // Above the seat rows, so a watcher's menu opens over them rather than under.
    <div role="group" aria-label="Watching" className="absolute right-4 top-1/2 z-20 flex w-24 -translate-y-1/2 flex-col items-center gap-1 text-white">
      <span className="flex items-center gap-1 text-[13px] text-white/90"><EyeIcon />Watching</span>
      {shown.map((p) => <Watcher key={p.id} player={p} room={room} above={false} />)}
      {rest.length > 0 && <span title={rest.map((p) => p.name).join(", ")} className="text-[13px] text-white/80">+{rest.length} more</span>}
    </div>
  );
}

/** A caption under something on the felt. Every block in the middle ends in one, so their baselines line up. */
const caption = "text-[15px] leading-5 text-white";

/** A big number on the felt, sat on the same baseline as its neighbours whatever its size. */
const figure = "flex h-11 items-end font-card font-bold leading-[0.8]";

/** The middle of the felt: who's voted while the round's open, then the result. */
function Centre({ counts }: { counts: Tally }) {
  return counts.summary ? <Result summary={counts.summary} counts={counts} /> : <Status counts={counts} />;
}

/** A button on the felt: an outline while people are still choosing, filled cream when it's the next step. */
const feltButton =
  "inline-flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border px-4 text-sm font-semibold transition-colors focus-visible:outline-white max-md:h-11 max-md:px-5 max-md:text-[15px]";
const feltGhost = cn(feltButton, "border-white/80 text-white hover:bg-white/10");
const feltFilled = cn(feltButton, "border-table-button bg-table-button text-table-button-ink hover:brightness-110 max-md:w-full");

/**
 * "5/6 voted, waiting on Chen", and right under it the reveal: quiet while people are still choosing
 * (asking first), filled once everyone's in. Whoever's running the session sees who they'd cut off.
 */
function Status({ counts, compact = false }: { counts: Tally; compact?: boolean }) {
  const asking = useReveal(counts);
  if (counts.alone) {
    return (
      <div className="flex flex-col items-center gap-1.5 text-center">
        <span className={cn(figure, compact ? "text-2xl" : "text-[30px]")}>Just you so far</span>
        <span className={caption}>Invite people to deal them in</span>
      </div>
    );
  }
  const { voted, dealt } = counts;
  // While your own vote is outstanding, picking comes first and the reveal stays an outline.
  const owes = counts.waiting.some((p) => p.id === counts.you);
  if (asking.confirming) {
    return (
      <div className="flex w-full flex-col items-center gap-3 text-center">
        <span className={caption}>
          Reveal {voted} {voted === 1 ? "vote" : "votes"}? {asking.missing} {asking.missing === 1 ? "player hasn't" : "players haven't"} voted{owes && ", including you"}.
        </span>
        <span className="flex gap-2">
          <button type="button" onClick={asking.cancel} className={feltGhost}>Keep waiting</button>
          <button type="button" onClick={reveal} className={cn(feltFilled, "max-md:w-auto")}>Reveal {voted}</button>
        </span>
      </div>
    );
  }
  return (
    <div className="flex w-full flex-col items-center gap-3 text-center">
      <div role="status" aria-label={`${voted} of ${dealt.length} voted`} className="flex flex-col items-center gap-1.5">
        <span className={cn(figure, "tabular-nums", compact ? "h-9 text-[30px]" : "text-[44px]")}>
          {voted}<span className="mx-0.5 text-white/85">/</span>{dealt.length}
        </span>
        <span className={caption}>{voted === 0 ? "waiting for the first vote" : `voted, ${waitingOn(counts)}`}</span>
      </div>
      {counts.host && voted > 0 && voted < dealt.length && (
        <button type="button" onClick={asking.start} className={owes ? feltGhost : feltFilled}>Reveal {voted} {voted === 1 ? "vote" : "votes"} now</button>
      )}
      {counts.host && voted > 0 && voted === dealt.length && <button type="button" onClick={reveal} className={feltFilled}>Reveal all {voted} votes</button>}
      {!counts.host && voted > 0 && voted === dealt.length && <span className="text-sm text-white/90">Waiting for {counts.hosts ?? "a host"} to reveal</span>}
    </div>
  );
}

/**
 * The result in reading order: the headline, then the cards behind it. Bottom-aligned, so the
 * headline's count and each little card's count share a line.
 */
function Result({ summary, counts }: { summary: Summary; counts: Tally }) {
  const unanimous = summary.verdict.kind === "agreed" && summary.counts.length === 1;
  const skipped = counts.seated.filter((p) => !p.late && !p.card).length;
  return (
    <div className="flex flex-col items-center gap-2">
      <div className="flex flex-wrap items-end justify-center gap-x-10 gap-y-3 max-md:flex-col max-md:items-center">
        <Headline summary={summary} />
        {!unanimous && <Evidence summary={summary} />}
      </div>
      {/* Turnout, apart from the cards so nobody adds it into the count; only when someone sat it out. */}
      {skipped > 0 && <span className="text-sm text-white/90">{counts.seated.filter((p) => !p.late).length - skipped} of {counts.seated.filter((p) => !p.late).length} voted</span>}
    </div>
  );
}

/**
 * The one thing to talk about, said before it's shown: "Most picked", then 5, then "3 of 6 votes".
 * Only agreement goes gold and gets its "Snap!".
 */
function Headline({ summary }: { summary: Summary }) {
  const { verdict, counts } = summary;
  const votes = counts.reduce((sum, c) => sum + c.count, 0);
  const countOf = (card: string) => counts.find((c) => c.card === card)?.count ?? 0;
  const [over, value, under] =
    verdict.kind === "agreed" ? [null, verdict.card, verdict.count === verdict.votes ? `Snap! All ${votes} agreed` : `${verdict.count} of ${verdict.votes} agreed`]
    : verdict.kind === "most" ? ["Most picked", verdict.card, `${countOf(verdict.card)} of ${votes} votes`]
    // A wide split would run off a phone, so past three ways it just says how many.
    : verdict.kind === "split" ? ["Split vote", verdict.cards.length > 3 ? `${verdict.cards.length} ways` : verdict.cards.join(" / "), `${countOf(verdict.cards[0] ?? "")} ${countOf(verdict.cards[0] ?? "") === 1 ? "vote" : "votes"} each`]
    : verdict.kind === "single" ? ["Only estimate", verdict.card, "1 vote"]
    : [null, "?", "no estimates"];
  const agreed = verdict.kind === "agreed";
  return (
    <div className="flex flex-none flex-col items-center">
      {over && <span className="mb-1 text-sm leading-4 text-white/90">{over}</span>}
      <span className={cn(figure, value.length > 3 ? "text-[32px]" : agreed ? "h-14 text-[56px]" : "text-[44px] max-md:h-9 max-md:text-[36px]", agreed && "text-gold")}>
        <CardFace card={value} size={36} />
      </span>
      <span className={cn(caption, "mt-2 whitespace-nowrap", agreed && "font-semibold text-gold")}>{under}</span>
    </div>
  );
}

/** What backs the headline up: a little card per value with its count underneath, then the average. */
function Evidence({ summary }: { summary: Summary }) {
  const { verdict, average } = summary;
  return (
    <div role="group" aria-label="How the votes fell" className="flex max-w-[400px] flex-wrap items-end justify-center gap-2">
      {summary.counts.map(({ card, count }) => (
        <div key={card} className="flex flex-col items-center gap-2">
          <span
            className={cn(
              "flex h-11 min-w-8 items-center justify-center rounded-[5px] bg-paper px-1 font-card font-bold text-ink shadow-[0_1px_3px_rgb(0_0_0/0.3)]",
              card.length > 2 ? "text-xs" : "text-lg",
            )}
          >
            <CardFace card={card} size={15} />
          </span>
          <span className={cn(caption, "tabular-nums")} aria-label={`${count} ${count === 1 ? "vote" : "votes"}`}>×{count}</span>
        </div>
      ))}
      {/* The average sits level with the little cards, its divider the same height as them. */}
      {average !== null && verdict.kind !== "agreed" && (
        <>
          <span aria-hidden="true" className="mx-2 mb-7 h-11 w-px bg-white/25" />
          <div className="flex flex-col items-center gap-2">
            <span className="flex h-11 items-center font-card text-[30px] font-bold leading-none tabular-nums">{formatAverage(average)}</span>
            <span className={caption}>average</span>
          </div>
        </>
      )}
    </div>
  );
}

/** First names, plus a last initial wherever two people share one. */
function shortNames(players: PlayerView[]): Map<string, string> {
  const first = (p: PlayerView) => p.name.split(" ")[0] ?? p.name;
  const taken = new Map<string, number>();
  for (const p of players) taken.set(first(p), (taken.get(first(p)) ?? 0) + 1);
  return new Map(players.map((p) => {
    const last = p.name.split(" ").at(-1);
    const clash = (taken.get(first(p)) ?? 0) > 1 && last && last !== first(p);
    return [p.id, clash ? `${first(p)} ${last[0]}.` : first(p)];
  }));
}

/**
 * The same table squeezed onto a phone: the count or result first, then everyone's seat (you first,
 * as "You") with a first name and anything worth knowing. Rows balance like the hand, four a row,
 * and past eight players six a row of smaller cards.
 */
export function CompactTable({ room }: { room: RoomView }) {
  const counts = tally(room);
  const { summary } = counts;
  const seated = [...counts.seated].sort((a, b) => Number(b.id === room.you) - Number(a.id === room.you));
  const agreed = agreedOn(summary);
  const names = shortNames(seated);
  // Past eight players the seats shrink to six a row, so the hand still starts on the first screen.
  const crowded = seated.length > 8;
  const perRow = Math.ceil(seated.length / Math.ceil(seated.length / (crowded ? 6 : 4)));
  const seat = crowded ? 54 : 76;
  const watching = room.players.filter((p) => p.spectator);
  return (
    <div className="felt relative rounded-[26px] px-5 py-5 text-white [--line:12px] [--rail:7px] md:hidden">
      <div aria-live="polite" className="relative text-balance">
        {summary ? <Result summary={summary} counts={counts} /> : <Status counts={counts} compact />}
      </div>
      <FeltActions counts={counts} room={room} />
      {seated.length > 0 && (
        // The divider runs the width of the table; on your own there's nothing to divide.
        <div className={cn("relative mt-4 pt-4", !counts.alone && "border-t border-white/20")}>
          <div style={{ maxWidth: perRow * (seat + 4) }} className={cn("mx-auto flex flex-wrap justify-center gap-x-1", crowded ? "gap-y-4" : "gap-y-5")}>
            {seated.map((player, i) => {
              const you = player.id === room.you;
              const note = seatNote(player, room.revealed, you);
              return (
                <SeatMenu key={player.id} player={player} room={room} above className="min-w-0">
                  <div style={{ width: seat }} className={cn("flex min-w-0 flex-col items-center", crowded ? "gap-1" : "gap-1.5")}>
                    <Slot player={player} revealed={room.revealed} order={i} highlight={agreed(player.card)} tag={tagFor(player.card, counts.outliers)} lift={counts.outliers !== null} mine={you ? room.mine : undefined} size={crowded ? "crowd" : "phone"} />
                    <span className="flex max-w-full flex-col items-center">
                      <span className={cn("max-w-full truncate text-sm leading-tight", you && "font-semibold")}>{you ? "You" : names.get(player.id)}</span>
                      {note && <span className={cn("text-[13px]", player.online ? "text-[#e2f0e9]" : "font-medium text-[#fae0be]")}>{note}</span>}
                      {player.host && !note && <span className="flex items-center gap-1 text-[13px] font-medium text-[#f3d88a]"><CrownIcon size={12} />Host</span>}
                    </span>
                  </div>
                </SeatMenu>
              );
            })}
          </div>
        </div>
      )}
      {watching.length > 0 && (
        <div role="group" aria-label="Watching" className="relative mt-3 flex flex-wrap items-center justify-center gap-x-1.5 gap-y-1 text-[13px] text-white/90">
          <EyeIcon />
          {watching.map((p) => <Watcher key={p.id} player={p} room={room} above />)}
        </div>
      )}
    </div>
  );
}

/**
 * Reveal straight away once everyone's in. Before that, the first press asks: "4 still choosing,
 * keep waiting or reveal anyway?", so an early reveal is a choice rather than a slip.
 */
function useReveal({ voted, dealt, summary }: Tally) {
  const [confirming, setConfirming] = useState(false);
  // Someone voting (or the round moving on) answers the question for you.
  useEffect(() => setConfirming(false), [voted, summary]);
  const missing = dealt.length - voted;
  return { confirming, missing, start: () => (missing === 0 ? reveal() : setConfirming(true)), cancel: () => setConfirming(false) };
}

/**
 * What moving on does, said before anyone presses it: whether it's the next story or a fresh topic,
 * and what gets saved to the story just played. Non-hosts are told who they're waiting for.
 */
function moveOn(room: RoomView, summary: Summary) {
  const current = room.stories.find((s) => s.id === room.story);
  const upcoming = room.stories.some((s) => s.doneAt === null && s.id !== room.story);
  const value = settledOn(summary.verdict);
  const caption = !amHost(room)
    ? `Waiting for ${hostNames(room) ?? "a host"} to move on`
    : !current ? null
    : value ? `Saves ${value} to this story${upcoming ? ", then deals the next" : ""}`
    : "No clear winner, so it's saved without an estimate for now";
  return {
    host: amHost(room),
    label: upcoming ? "Next story" : "Next topic",
    caption,
    /** The story's issue, for putting the estimate in as its weight. */
    issue: current?.url ? { url: current.url, value } : null,
    // With no story to deal, the next topic gets typed in, so the cursor goes there.
    go: () => {
      next();
      if (!upcoming) editNextTopic();
    },
  };
}

/**
 * Opens the story's GitLab issue after a reveal. GitLab sets an issue's weight from a "/weight 5"
 * comment, so that's copied on the way: paste it into a comment and send. Weights are whole numbers,
 * so "½", "?" or a split just open the issue.
 */
function WeightLink({ url, value, onFelt = false }: { url: string; value: string | null; onFelt?: boolean }) {
  const [copied, setCopied] = useState(false);
  const weight = value !== null && /^\d+$/.test(value) ? value : null;
  return (
    <div className={cn("flex flex-col items-center gap-0.5 text-center text-[13px]", onFelt ? "text-white/90" : "text-mut")}>
      <a
        href={url} target="_blank" rel="noopener noreferrer"
        onClick={() => {
          if (weight) void navigator.clipboard.writeText(`/weight ${weight}`).then(() => setCopied(true));
        }}
        className={cn("flex items-center gap-1.5 text-sm font-medium underline underline-offset-[3px]", onFelt ? "text-white decoration-white/60" : "text-link decoration-link/50 hover:decoration-link")}
      >
        <ExternalIcon />{weight ? `Set weight ${weight} in GitLab` : "Open in GitLab"}
      </a>
      {weight && <span role="status">{copied ? `Copied /weight ${weight}. Paste it as a comment.` : `Copies /weight ${weight} to paste as a comment`}</span>}
    </div>
  );
}

/**
 * On a phone the round's buttons sit on the felt, right under what they act on: the invite under
 * "Just you so far", and the next topic or another vote under the result, before the seats.
 */
function FeltActions({ counts, room }: { counts: Tally; room: RoomView }) {
  const { copied, copy } = useCopyLink();
  if (counts.summary) {
    const step = moveOn(room, counts.summary);
    return (
      <div className="relative mt-4 flex flex-col gap-2">
        {step.host && <button type="button" onClick={step.go} className={feltFilled}>{step.label}</button>}
        {step.host && <button type="button" onClick={reset} className={cn(feltGhost, "w-full")}>Re-vote</button>}
        {step.caption && <p className="text-center text-[13px] text-white/90">{step.caption}</p>}
        {step.host && step.issue && <WeightLink {...step.issue} onFelt />}
      </div>
    );
  }
  if (!counts.alone) return null;
  return (
    <div className="relative mt-4">
      <button type="button" onClick={copy} className={feltFilled}>
        {copied ? <TickIcon size={16} /> : <LinkIcon />}
        {copied ? "Link copied" : "Copy invite link"}
      </button>
    </div>
  );
}

/** The actions under the desktop table: the invite while you're alone, then the next topic or another vote on this one. */
export function Actions({ room }: { room: RoomView }) {
  const { alone, summary } = tally(room);
  const { copied, copy } = useCopyLink();
  // `max-sm:h-12` beats the shared button's phone height, so every button in the row matches.
  const size = "h-12 max-sm:h-12 w-full rounded-xl text-base md:h-10 md:w-auto md:px-7 md:text-[15px]";
  const primary = cn(primaryButton, size);
  const secondary = cn("inline-flex items-center justify-center gap-2 border border-edge bg-paper font-semibold text-ink transition-colors hover:bg-sand", size);
  const row = "flex w-full flex-col items-center justify-center gap-2 max-md:hidden md:flex-row";

  if (summary) {
    const step = moveOn(room, summary);
    return (
      <div className="flex flex-col items-center gap-2.5 max-md:hidden">
        {step.host && (
          <div className={row}>
            <button type="button" onClick={step.go} className={primary}>{step.label}</button>
            <button type="button" onClick={reset} className={secondary}>Re-vote</button>
          </div>
        )}
        {step.caption && <p className="text-center text-[13px] text-mut">{step.caption}</p>}
        {step.host && step.issue && <WeightLink {...step.issue} />}
      </div>
    );
  }
  if (alone) {
    return (
      <div className={row}>
        <button type="button" onClick={copy} className={primary}>
          {copied ? <TickIcon size={16} /> : <LinkIcon />}
          {copied ? "Link copied" : "Copy invite link"}
        </button>
      </div>
    );
  }
  return null;
}
