import type { RecordRound } from "../shared/protocol.ts";
import { numeric, summarise } from "../shared/summary.ts";

/** A ticket key leading a title ("PROJ-142 Export rounds as CSV", "#3 Calendar"), split off so it can be set apart. */
export function splitKey(title: string): { key: string | null; rest: string } {
  const match = /^((?:[A-Z][A-Z0-9]*-|#)\d+)[\s:]+(.+)$/.exec(title);
  return match?.[1] && match[2] ? { key: match[1], rest: match[2] } : { key: null, rest: title };
}

/** 5.25 reads as "5.3", 5 as "5". */
export function formatAverage(n: number): string {
  return String(Math.round(n * 10) / 10);
}

const time = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });
const weekday = new Intl.DateTimeFormat("en-GB", { weekday: "long" });
const dayMonth = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });

/** "Today at 14:32", then "Yesterday", a weekday this week, else "16 Nov". */
export function formatWhen(at: number, now = Date.now()): string {
  const startOfToday = new Date(now).setHours(0, 0, 0, 0);
  const days = Math.floor((startOfToday - new Date(at).setHours(0, 0, 0, 0)) / 86_400_000);
  if (days <= 0) return `Today at ${time.format(at)}`;
  if (days === 1) return "Yesterday";
  if (days < 7) return weekday.format(at);
  return dayMonth.format(at);
}

/** Lowest first, numbers before words, so "3 5 5 8 ?" reads left to right. */
export function sortCards(cards: string[]): string[] {
  return [...cards].sort((a, b) => {
    const x = numeric(a);
    const y = numeric(b);
    if (x !== null && y !== null) return x - y;
    if (x !== null) return -1;
    if (y !== null) return 1;
    return a.localeCompare(b);
  });
}

/** A past round as the table showed it ("Agreed" 5, "Most picked" 5, "Split" 5/8), plus the average if there was one. */
export function roundResult(round: RecordRound): { label: string; value: string | null; agreed: boolean; average: string | null } {
  const { average, verdict } = summarise(round.votes.map((v) => v.card), []);
  const [label, value] =
    verdict.kind === "agreed" ? (verdict.count === verdict.votes ? [`Snap! All ${verdict.votes} agreed on`, verdict.card] : [`${verdict.count} of ${verdict.votes} agreed on`, verdict.card])
    : verdict.kind === "most" ? ["Most picked", verdict.card]
    : verdict.kind === "split" ? ["Split", verdict.cards.join("/")]
    : verdict.kind === "single" ? ["Only", verdict.card]
    : ["No estimate", null];
  const agreed = verdict.kind === "agreed";
  return { label, value, agreed, average: average === null || agreed ? null : formatAverage(average) };
}

/** Each card once, lowest first, with how many people played it. */
export function tally(cards: string[]): [card: string, count: number][] {
  const counts = new Map<string, number>();
  for (const card of sortCards(cards)) counts.set(card, (counts.get(card) ?? 0) + 1);
  return [...counts];
}

export function roundAverage(round: RecordRound): string {
  const { average } = summarise(round.votes.map((v) => v.card), []);
  return average === null ? "" : formatAverage(average);
}

/** Quotes a CSV cell when needed, and defuses formulas a spreadsheet would run. */
function cell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

const stamp = (at: number) => new Date(at - new Date(at).getTimezoneOffset() * 60_000).toISOString().slice(0, 16).replace("T", " ");

/** One row per revealed round, oldest first, ready for a spreadsheet. */
export function recordCsv(rounds: readonly RecordRound[]): string {
  const rows = [...rounds].sort((a, b) => a.at - b.at).map((r) => [
    stamp(r.at),
    r.topic,
    r.deck,
    r.estimate ?? "",
    roundAverage(r),
    r.votes.map((v) => `${v.name}: ${v.card}`).join("; "),
  ]);
  return [["Revealed", "Topic", "Deck", "Estimate", "Average", "Votes"], ...rows].map((row) => row.map(cell).join(",")).join("\r\n");
}
