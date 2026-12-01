import { type } from "arktype";
import { DECK_LIMITS, STORY_LIMITS, THROWS } from "./protocol.ts";

/**
 * Validators for everything a client sends. The Worker runs these; the web
 * client only imports the inferred types, so ArkType stays out of its bundle.
 */

/** Strip control and invisible direction characters, collapse whitespace, trim. */
const clean = (s: string) =>
  s.replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩﻿]/g, "").replace(/\s+/g, " ").trim();

const cleanText = (max: number) => type("string").pipe(clean).to(type.string.atMostLength(max));

export const displayName = cleanText(24).to(type.string.atLeastLength(1));
const topic = cleanText(STORY_LIMITS.title);
const storyTitle = topic.to(type.string.atLeastLength(1));
/** Markdown keeps its line breaks, so only control characters go, and Windows line endings. */
const storyBody = type("string")
  .pipe((s) => s.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim())
  .to(type.string.atMostLength(STORY_LIMITS.body));
const storyUrl = type.string.atMostLength(STORY_LIMITS.url).narrow((s, ctx) => /^https:\/\/[^\s]+$/.test(s) || ctx.mustBe("an https link"));
const newStory = type({ title: storyTitle, "url?": storyUrl, "body?": storyBody });
/** A player's or story's id. The server makes both, so anything longer is a mistake. */
const ref = type("string <= 64");
const card = cleanText(DECK_LIMITS.card).to(type.string.atLeastLength(1));

export const deck = type({
  name: cleanText(DECK_LIMITS.name).to(type.string.atLeastLength(1)),
  cards: card.array().atLeastLength(DECK_LIMITS.minCards).atMostLength(DECK_LIMITS.maxCards),
}).narrow((d, ctx) => new Set(d.cards).size === d.cards.length || ctx.mustBe("a deck without repeated cards"));

/** The browser's own random secret. Its hash is the guest's public id. */
const secret = type(/^[\w-]{20,64}$/);

export const clientMessage = type.or(
  {
    type: "'join'",
    secret,
    name: displayName,
    spectator: "boolean",
    /** A Clerk session token, when signed in. */
    "token?": "string <= 4096",
  },
  { type: "'vote'", card: card.or("null") },
  { type: "'reveal'" },
  { type: "'reset'" },
  { type: "'topic'", topic },
  { type: "'deck'", deck },
  /** Keep this room: a signed-in player becomes its owner. */
  { type: "'claim'" },
  /** After a reveal: save the result to the story and deal the next one. Hosts only, like everything below but throwing and leaving. */
  { type: "'next'" },
  { type: "'stories-add'", stories: newStory.array().atLeastLength(1).atMostLength(STORY_LIMITS.paste) },
  /** A body of "" removes the description. Left out, the description stays as it is. */
  { type: "'story-edit'", id: ref, title: storyTitle, "body?": storyBody },
  { type: "'story-remove'", id: ref },
  { type: "'stories-clear'" },
  /** A story's description, for editing it. Only the story on the table has its sent with the room. */
  { type: "'story-body'", id: ref },
  /** Moves a story to just before another, or to the end when `before` is null. */
  { type: "'story-move'", id: ref, before: ref.or("null") },
  { type: "'story-estimate'", id: ref, estimate: card.or("null") },
  { type: "'host'", id: ref, on: "boolean" },
  /** Moves someone between the table and watching. Anyone can move themselves; hosts can move anyone. */
  { type: "'seat'", id: ref, spectator: "boolean" },
  { type: "'throw'", to: ref, emoji: type.enumerated(...THROWS) },
  /** Leaving on purpose, so hosting passes on now rather than after the grace period. */
  { type: "'leave'" },
);

export const parseClientMessage = type("string.json.parse").to(clientMessage);

export type ClientMessage = typeof clientMessage.inferIn;
export type ValidClientMessage = typeof clientMessage.infer;
