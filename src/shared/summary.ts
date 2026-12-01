/** A card's value if it counts towards the average. "½" is the only non-decimal one. */
export function numeric(card: string): number | null {
  if (card === "½") return 0.5;
  const n = Number(card);
  return card.trim() !== "" && Number.isFinite(n) ? n : null;
}

/**
 * The result to lead with. "?" and "☕" never count as estimates, so they can't
 * break agreement or win "most picked".
 */
export type Verdict =
  /** Every estimate is the same card, and there are at least two of them. */
  | { kind: "agreed"; card: string; count: number; votes: number }
  /** One card was picked more than any other. */
  | { kind: "most"; card: string }
  /** Two or more cards tied for most picked, in deck order. */
  | { kind: "split"; cards: string[] }
  /** A single estimate, so nothing to agree or disagree with. */
  | { kind: "single"; card: string }
  /** Only "?" and "☕" were played. */
  | { kind: "none" };

export interface Summary {
  /** Mean of the numeric cards, or null when nobody played one (T-shirt sizes, "?"). */
  average: number | null;
  /** How many of each card was played, in deck order. Cards nobody played are left out. */
  counts: { card: string; count: number }[];
  verdict: Verdict;
}

/** Summarises a revealed round. `deck` sets the order of `counts`. */
export function summarise(cards: readonly string[], deck: readonly string[]): Summary {
  const tally = new Map<string, number>();
  for (const card of cards) tally.set(card, (tally.get(card) ?? 0) + 1);
  const order = (card: string) => {
    const i = deck.indexOf(card);
    return i === -1 ? deck.length : i;
  };
  const counts = [...tally]
    .map(([card, count]) => ({ card, count }))
    .sort((a, b) => order(a.card) - order(b.card));

  const numbers = cards.map(numeric).filter((n) => n !== null);
  const average = numbers.length ? numbers.reduce((a, b) => a + b, 0) / numbers.length : null;
  return { average, counts, verdict: verdict(counts, cards.length) };
}

function verdict(counts: Summary["counts"], votes: number): Verdict {
  const estimates = counts.filter((c) => c.card !== "?" && c.card !== "☕");
  const [first] = estimates;
  if (!first) return { kind: "none" };
  if (estimates.length === 1) {
    return first.count > 1 ? { kind: "agreed", card: first.card, count: first.count, votes } : { kind: "single", card: first.card };
  }
  const top = Math.max(...estimates.map((c) => c.count));
  const leaders = estimates.filter((c) => c.count === top).map((c) => c.card);
  return leaders.length === 1 && leaders[0] ? { kind: "most", card: leaders[0] } : { kind: "split", cards: leaders };
}

/** The one card a round settled on, which becomes a story's estimate. Null for a split or no estimates. */
export function settledOn(verdict: Verdict): string | null {
  return verdict.kind === "agreed" || verdict.kind === "most" || verdict.kind === "single" ? verdict.card : null;
}
