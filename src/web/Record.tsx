import { useEffect, useState } from "react";
import type { RecordRound, RoomRecord } from "../shared/protocol.ts";
import { numeric, settledOn, summarise } from "../shared/summary.ts";
import { roomRecord } from "./api.ts";
import { recordCsv, splitKey, tally } from "./format.ts";
import { button, CardFace, cn, download, Link, LinkIcon, Logo, primaryButton, TickIcon, useCopyLink } from "./ui.tsx";

const time = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });
const longDay = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long" });
const longDayYear = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const shortDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric" });

/**
 * A room's history at /<code>/record: every revealed round, newest first, grouped by day. Read-only
 * and public like the room, so the link can go in a ticket or a wiki and keep working.
 */
export function RecordPage({ code }: { code: string }) {
  const [record, setRecord] = useState<RoomRecord | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { copied, copy } = useCopyLink();

  useEffect(() => {
    document.title = `${code} history · Planning Poker`;
    roomRecord(code).then(setRecord, (e: unknown) => setError(e instanceof Error ? e.message : "Couldn't load this room's history."));
    return () => {
      document.title = "Planning Poker";
    };
  }, [code]);

  const exportCsv = () => record && download(`planning-poker-${code}.csv`, recordCsv(record.rounds), "text/csv;charset=utf-8");

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex h-[60px] flex-none items-center gap-1.5 border-b border-line px-2.5 sm:gap-3 sm:px-4 md:px-7">
        <Logo compact />
        <span className="flex-1" />
        <button type="button" className={cn(button, "max-sm:w-11 max-sm:px-0")} onClick={copy}>
          {copied ? <TickIcon size={16} /> : <LinkIcon />}
          <span className="max-sm:sr-only">{copied ? "Copied" : "Copy link"}</span>
        </button>
        <button type="button" className={cn(button, "max-sm:hidden")} disabled={!record?.rounds.length} onClick={exportCsv}>Export CSV</button>
        <Link href={`/${code}`} className={primaryButton}>
          <span className="max-sm:hidden">Back to the table</span>
          <span className="sm:hidden">Table</span>
        </Link>
      </header>
      <main className="mx-auto w-full max-w-[860px] px-4 pb-16 pt-7 md:px-6 md:pt-9">
        <p className="text-xs font-semibold uppercase tracking-[0.06em] text-mut">History</p>
        <h1 className="mt-1 font-card text-[28px] font-semibold tracking-tight md:text-[34px]">
          Room <span className="font-mono text-[0.88em] font-semibold">{code}</span>
        </h1>
        {error ? (
          <p className="mt-3 text-error">{error}</p>
        ) : !record ? (
          <p className="mt-3 text-mut">Loading</p>
        ) : (
          <>
            <p className="mt-1.5 text-[15px] text-mut">{summaryLine(record)}</p>
            {byDay(record.rounds).map(([day, rounds]) => <Day key={day} rounds={rounds} />)}
          </>
        )}
      </main>
    </div>
  );
}

function summaryLine({ rounds, owner }: RoomRecord): string {
  const oldest = rounds.at(-1);
  if (!oldest) return "Nothing's been revealed here yet. Every round shows up here as soon as its cards turn over.";
  return [
    `${rounds.length} ${rounds.length === 1 ? "round" : "rounds"} since ${shortDate.format(oldest.at)}`,
    owner && `kept by ${owner}`,
    "this link keeps working for good",
  ].filter(Boolean).join(" · ");
}

/** Rounds grouped by the day they were revealed, in your time zone. Keeps the newest-first order. */
function byDay(rounds: RecordRound[]): [string, RecordRound[]][] {
  const days = new Map<string, RecordRound[]>();
  for (const round of rounds) {
    const key = new Date(round.at).toDateString();
    days.set(key, [...(days.get(key) ?? []), round]);
  }
  return [...days];
}

function dayName(at: number): string {
  const today = new Date().setHours(0, 0, 0, 0);
  const day = new Date(at).setHours(0, 0, 0, 0);
  if (day === today) return "Today";
  if (today - day === 86_400_000) return "Yesterday";
  return new Date(at).getFullYear() === new Date().getFullYear() ? longDay.format(at) : longDayYear.format(at);
}

/** The card a round's row leads with: the story's saved estimate, else what the votes settled on. */
const shown = (round: RecordRound) => round.estimate ?? settledOn(summarise(round.votes.map((v) => v.card), []).verdict);

function Day({ rounds }: { rounds: RecordRound[] }) {
  const [first] = rounds;
  if (!first) return null;
  // Only estimates saved to stories count, so a story that was re-voted isn't added up twice.
  const points = rounds.reduce((sum, r) => sum + (numeric(r.estimate ?? "") ?? 0), 0);
  return (
    <section className="mt-8">
      <div className="flex items-baseline gap-3 border-b border-[#cfc6b7] pb-2">
        <h2 className="font-card text-[19px] font-semibold">{dayName(first.at)}</h2>
        <span className="text-sm text-mut">
          {rounds.length} {rounds.length === 1 ? "round" : "rounds"}{points > 0 && ` · ${Math.round(points * 10) / 10} points`}
        </span>
      </div>
      <ol>{rounds.map((round, i) => <Row key={`${round.at}-${i}`} round={round} />)}</ol>
    </section>
  );
}

/** One round: its estimate, the topic, how the votes fell and when. Opens to show who voted what. */
function Row({ round }: { round: RecordRound }) {
  const { verdict } = summarise(round.votes.map((v) => v.card), []);
  const agreed = verdict.kind === "agreed" && verdict.count === verdict.votes;
  const value = shown(round);
  const { key, rest } = splitKey(round.topic);
  const split = agreed ? `All ${round.votes.length} agreed` : tally(round.votes.map((v) => v.card)).map(([card, n]) => `${card} ×${n}`).join(" · ");
  return (
    <li className="border-b border-line">
      <details className="group">
        <summary className="grid cursor-pointer list-none grid-cols-[40px_1fr] items-center gap-x-4 gap-y-0.5 py-3 marker:hidden md:grid-cols-[44px_1fr_auto_52px]">
          <span
            aria-label={value ? `Estimate ${value}` : "No estimate"}
            className={cn(
              "row-span-2 flex h-[46px] w-[34px] items-center justify-center rounded-[4px] border bg-paper font-card text-[19px] font-bold md:row-span-1",
              agreed ? "border-2 border-[#9a6f0e] bg-[#fffbeb]" : "border-[#948a7c]",
            )}
          >
            {value ? <CardFace card={value} size={16} /> : <span className="font-sans text-base font-medium text-mut">–</span>}
          </span>
          <span className="min-w-0">
            {key && <span className="block font-mono text-[13px] font-semibold text-mut">{key}</span>}
            <span className={cn("text-base font-medium", !round.topic && "text-mut")}>{rest || "Untitled round"}</span>
          </span>
          <span className={cn("text-sm max-md:col-start-2", agreed ? "font-semibold text-[#7a5a12]" : "text-mut")}>
            {split || "No votes"}
            <span className="text-mut md:hidden"> · {time.format(round.at)}</span>
          </span>
          <span className="text-right text-[13px] tabular-nums text-mut max-md:hidden">{time.format(round.at)}</span>
        </summary>
        <p className="flex flex-wrap gap-x-5 gap-y-1 pb-3.5 text-sm md:pl-[60px]">
          {round.votes.map((v) => (
            <span key={v.name}>
              <span className="text-mut">{v.name}</span> <b className="font-card text-[15px] font-bold"><CardFace card={v.card} size={13} /></b>
            </span>
          ))}
          <span className="text-mut">· {round.deck}</span>
        </p>
      </details>
    </li>
  );
}
