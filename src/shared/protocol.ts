/**
 * Types and constants shared by the Worker and the web client. No runtime
 * dependencies, so the client bundle stays small.
 */

export interface Deck {
  name: string;
  cards: readonly string[];
}

/** Decks every room can use. The first is the default for new rooms. */
export const BUILT_IN_DECKS = [
  { name: "Fibonacci", cards: ["0", "1", "2", "3", "5", "8", "13", "21", "34", "55", "?", "☕"] },
  { name: "Modified Fibonacci", cards: ["0", "½", "1", "2", "3", "5", "8", "13", "20", "40", "100", "?", "☕"] },
  { name: "T-shirt", cards: ["XS", "S", "M", "L", "XL", "XXL", "?", "☕"] },
  { name: "Powers of 2", cards: ["0", "1", "2", "4", "8", "16", "32", "64", "?", "☕"] },
] as const satisfies readonly Deck[];

export const DEFAULT_DECK: Deck = BUILT_IN_DECKS[0];

/** Limits for custom decks, checked on both sides. */
export const DECK_LIMITS = { name: 32, minCards: 2, maxCards: 24, card: 6 } as const;

export function isBuiltInDeck(deck: Deck): boolean {
  return BUILT_IN_DECKS.some(
    (d) => d.name === deck.name && d.cards.length === deck.cards.length && d.cards.every((c, i) => c === deck.cards[i]),
  );
}

// ---------------------------------------------------------------------------
// Room codes
// ---------------------------------------------------------------------------

/** Any lowercase slug works as a room, so teams can pick their own (/team-rocket). */
export const ROOM_CODE_RE = /^[a-z0-9][a-z0-9-]{2,31}$/;

/** No 0/o, 1/l/i, so codes survive being read aloud on a call. */
const CODE_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

export function newRoomCode(length = 6): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  // 256 % 31 leaves a slight bias towards the first few letters. Fine for room codes.
  return Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");
}

/** Lowercases and trims user input; returns null when it can't be a room code. */
export function parseRoomCode(raw: string): string | null {
  const code = raw.trim().toLowerCase();
  return ROOM_CODE_RE.test(code) ? code : null;
}

// ---------------------------------------------------------------------------
// Server -> client
// ---------------------------------------------------------------------------

export interface PlayerView {
  id: string;
  name: string;
  avatar: string | null;
  spectator: boolean;
  /** False for someone who voted this round and then dropped off. */
  online: boolean;
  voted: boolean;
  /** Only filled in once the round is revealed. */
  card: string | null;
  /** Joined after this round's cards were revealed, so they weren't dealt in. */
  late: boolean;
  /** Can change the topic and story list, and hand hosting to others. */
  host: boolean;
}

/** Something to estimate, queued up by a host. */
export interface Story {
  id: string;
  title: string;
  /** Where the story lives, like its GitLab issue. Only imported stories have one. */
  url: string | null;
  /** What it was estimated at: set by Next story, and changeable by hosts afterwards. */
  estimate: string | null;
  /** When it was estimated; null while it's still to do. */
  doneAt: number | null;
}

/** Limits on the story list, checked by the server. A body is the story's description, as Markdown. */
export const STORY_LIMITS = { title: 200, count: 200, paste: 50, body: 4000, url: 500 } as const;

/** What can be thrown at someone across the table. */
export const THROWS = ["🍅", "🎉", "👏", "☕️", "🤔", "❤️", "🫃", "😴", "🐌", "🔥", "😂", "🚀"] as const;
export type Throwable = (typeof THROWS)[number];

export interface RoomView {
  code: string;
  deck: Deck;
  topic: string;
  revealed: boolean;
  /** Counts up on every reset, so clients can tell rounds apart. */
  round: number;
  players: PlayerView[];
  owner: { id: string; name: string } | null;
  /** The list, in order. Done stories stay in it, so the panel can show what's been estimated. */
  stories: Story[];
  /** The story being estimated right now, if the topic came from the list. */
  story: string | null;
  /** That story's description. Only the one on the table is sent, so a long list stays light. */
  storyBody: string | null;
  /** Your own player id and card, so a reload shows what you picked. */
  you: string;
  mine: string | null;
  /** Whether this socket joined with a verified account. */
  signedIn: boolean;
}

/** One revealed round, as kept in the room's record. */
export interface RecordRound {
  at: number;
  topic: string;
  deck: string;
  votes: { name: string; card: string }[];
  /** The estimate saved to the story this round was for, if any. */
  estimate: string | null;
}

/** Everything a room has revealed, newest first. Anyone with the link can read it. */
export interface RoomRecord {
  code: string;
  owner: string | null;
  rounds: RecordRound[];
}

export type ServerMessage =
  | { type: "state"; room: RoomView }
  /** Sent as soon as a socket connects, so the join screen can say who's at the table before you sit down. */
  | { type: "lobby"; names: string[]; topic: string }
  /** A story's description, sent to a host who asked for it to edit. */
  | { type: "story-body"; id: string; body: string | null }
  /** Someone threw something at someone. Everyone in the room sees it fly. */
  | { type: "throw"; from: string; to: string; emoji: Throwable }
  | { type: "error"; message: string };

/** Close code for a socket the room refused (full, or a bad join). */
export const CLOSE_REFUSED = 4000;

// ---------------------------------------------------------------------------
// Account API responses
// ---------------------------------------------------------------------------

export interface KeptRoom {
  code: string;
  createdAt: number;
  /** The room's latest topic, "" when it hasn't had one. */
  topic: string;
}

export interface SavedDeck extends Deck {
  id: string;
}
