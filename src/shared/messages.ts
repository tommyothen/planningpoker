import { type } from "arktype";
import { DECK_LIMITS } from "./protocol.ts";

/**
 * Validators for everything a client sends. The Worker runs these; the web
 * client only imports the inferred types, so ArkType stays out of its bundle.
 */

/** Strip control and invisible direction characters, collapse whitespace, trim. */
const clean = (s: string) =>
  s.replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩﻿]/g, "").replace(/\s+/g, " ").trim();

const cleanText = (max: number) => type("string").pipe(clean).to(type.string.atMostLength(max));

export const displayName = cleanText(24).to(type.string.atLeastLength(1));
const topic = cleanText(200);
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
  { type: "'history'" },
);

export const parseClientMessage = type("string.json.parse").to(clientMessage);

export type ClientMessage = typeof clientMessage.inferIn;
export type ValidClientMessage = typeof clientMessage.infer;
