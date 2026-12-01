import type { ValidClientMessage } from "../shared/messages.ts";
import { DEFAULT_DECK, isBuiltInDeck, type Deck, type PlayerView } from "../shared/protocol.ts";

/**
 * Pure round logic. The room DO loads a Round, runs one of these, and saves
 * the result, so everything here is testable without a runtime.
 */

/** Who is behind a socket once it has joined. Stored as the socket attachment. */
export interface Seat {
  /** Clerk user id when signed in, otherwise "g_" + a hash of the browser's secret. */
  id: string;
  name: string;
  avatar: string | null;
  spectator: boolean;
  account: boolean;
}

/** Name and avatar are copied in so a voter who drops off still shows up. */
export interface Vote {
  name: string;
  avatar: string | null;
  card: string;
}

/** The live round. Stored under one key, so every change is a single write. */
export interface Round {
  deck: Deck;
  topic: string;
  revealed: boolean;
  number: number;
  votes: Record<string, Vote>;
  /**
   * Who was sat at the table when the cards turned over, so turnout stays true when someone
   * joins after the reveal. Empty while voting. Optional because rounds stored before it existed lack it.
   */
  dealt?: string[];
  /** The story from the list being estimated, whose title is the topic. Null for a typed-in topic. */
  story: string | null;
}

export function newRound(deck: Deck = DEFAULT_DECK): Round {
  return { deck, topic: "", revealed: false, number: 1, votes: {}, dealt: [], story: null };
}

/** Changes to the round itself. Voting is anyone's; the room only lets hosts reveal, re-vote or change the deck. The topic and story list are in stories.ts. */
export type RoundAction = Extract<ValidClientMessage, { type: "vote" | "reveal" | "reset" | "deck" }>;

/** Applies one player's action. Returns null when it changes nothing or isn't allowed. */
export function applyAction(round: Round, seat: Seat, action: RoundAction): Round | null {
  switch (action.type) {
    case "vote": {
      if (seat.spectator || round.revealed) return null;
      const { [seat.id]: current, ...others } = round.votes;
      if (action.card === null) return current ? { ...round, votes: others } : null;
      if (!round.deck.cards.includes(action.card) || current?.card === action.card) return null;
      const vote = { name: seat.name, avatar: seat.avatar, card: action.card };
      return { ...round, votes: { ...others, [seat.id]: vote } };
    }
    case "reveal":
      return round.revealed || Object.keys(round.votes).length === 0 ? null : { ...round, revealed: true };
    case "reset":
      return !round.revealed && Object.keys(round.votes).length === 0
        ? null
        : { ...round, revealed: false, votes: {}, number: round.number + 1, dealt: [] };
    case "deck": {
      // Custom decks are an account perk.
      if (!seat.account && !isBuiltInDeck(action.deck)) return null;
      const same = action.deck.name === round.deck.name && action.deck.cards.join("\n") === round.deck.cards.join("\n");
      if (same) return null;
      // Old votes may not exist in the new deck, so a deck change starts a fresh round.
      return { ...round, deck: action.deck, revealed: false, votes: {}, number: round.number + 1 };
    }
  }
}

/**
 * Keeps a player's vote in step with their seat after a (re)join: a new name
 * or avatar is copied in, and switching to spectator before the reveal takes
 * the vote back.
 */
export function syncSeat(round: Round, seat: Seat): Round | null {
  const vote = round.votes[seat.id];
  if (!vote) return null;
  if (seat.spectator && !round.revealed) {
    const { [seat.id]: _, ...others } = round.votes;
    return { ...round, votes: others };
  }
  if (vote.name === seat.name && vote.avatar === seat.avatar) return null;
  return { ...round, votes: { ...round.votes, [seat.id]: { ...vote, name: seat.name, avatar: seat.avatar } } };
}

/**
 * Moves a vote to the player's new id when they sign in or out mid-round, so it isn't left behind
 * as an offline player. A vote already cast under the new id wins. Null when there's nothing to move.
 */
export function moveSeat(round: Round, from: string, to: string): Round | null {
  const { [from]: vote, ...others } = round.votes;
  const dealt = round.dealt?.map((id) => (id === from ? to : id));
  if (!vote && !round.dealt?.includes(from)) return null;
  return { ...round, votes: vote && !others[to] ? { ...others, [to]: vote } : others, dealt: dealt && [...new Set(dealt)] };
}

/**
 * Everyone in the room: connected seats (one per player, however many tabs)
 * plus anyone who voted this round and dropped off. Sorted by name so the
 * table doesn't reshuffle when someone reconnects.
 */
export function playerViews(round: Round, seats: Iterable<Seat>, isHost: (id: string) => boolean): PlayerView[] {
  const players = new Map<string, PlayerView>();
  const dealt = new Set(round.dealt ?? []);
  const view = (id: string, name: string, avatar: string | null, spectator: boolean, online: boolean): PlayerView => ({
    id, name, avatar, spectator, online, host: isHost(id),
    voted: Object.hasOwn(round.votes, id),
    card: round.revealed ? round.votes[id]?.card ?? null : null,
    // Rounds revealed before `dealt` existed count everyone, as they used to.
    late: round.revealed && dealt.size > 0 && !dealt.has(id) && !Object.hasOwn(round.votes, id),
  });
  for (const seat of seats) players.set(seat.id, view(seat.id, seat.name, seat.avatar, seat.spectator, true));
  for (const [id, vote] of Object.entries(round.votes)) {
    if (!players.has(id)) players.set(id, view(id, vote.name, vote.avatar, false, false));
  }
  return [...players.values()].sort(
    (a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }) || a.id.localeCompare(b.id),
  );
}
