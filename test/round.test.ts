import { describe, expect, it } from "vitest";
import { BUILT_IN_DECKS } from "../src/shared/protocol.ts";
import { applyAction, moveSeat, newRound, playerViews, syncSeat, type Round, type Seat } from "../src/worker/round.ts";

const nobodyHosts = () => false;

const seat = (id: string, extra: Partial<Seat> = {}): Seat => ({
  id, name: id, avatar: null, spectator: false, account: false, ...extra,
});
const alice = seat("alice");
const bob = seat("bob");

/** Applies an action that must change the round. */
function apply(round: Round, who: Seat, action: Parameters<typeof applyAction>[2]): Round {
  const next = applyAction(round, who, action);
  if (!next) throw new Error(`${action.type} by ${who.id} changed nothing`);
  return next;
}

describe("voting", () => {
  it("plays and takes back a card from the deck", () => {
    const voted = apply(newRound(), alice, { type: "vote", card: "5" });
    expect(voted.votes.alice?.card).toBe("5");
    expect(apply(voted, alice, { type: "vote", card: null }).votes).toEqual({});
  });

  it("refuses cards outside the deck, spectators and votes after the reveal", () => {
    const round = newRound();
    expect(applyAction(round, alice, { type: "vote", card: "7" })).toBeNull();
    expect(applyAction(round, seat("sam", { spectator: true }), { type: "vote", card: "5" })).toBeNull();
    const revealed = apply(apply(round, alice, { type: "vote", card: "5" }), bob, { type: "reveal" });
    expect(applyAction(revealed, bob, { type: "vote", card: "8" })).toBeNull();
  });
});

describe("rounds", () => {
  it("won't reveal an empty round, and a reset starts the next one", () => {
    expect(applyAction(newRound(), alice, { type: "reveal" })).toBeNull();
    const revealed = apply(apply(newRound(), alice, { type: "vote", card: "3" }), alice, { type: "reveal" });
    const next = apply(revealed, bob, { type: "reset" });
    expect(next).toMatchObject({ revealed: false, votes: {}, number: 2 });
  });

  it("clears votes on a deck change and keeps custom decks for accounts", () => {
    const voted = apply(newRound(), alice, { type: "vote", card: "5" });
    const tshirt = { ...BUILT_IN_DECKS[2], cards: [...BUILT_IN_DECKS[2].cards] };
    expect(apply(voted, alice, { type: "deck", deck: tshirt }).votes).toEqual({});

    const custom = { name: "Mine", cards: ["S", "L"] };
    expect(applyAction(voted, alice, { type: "deck", deck: custom })).toBeNull();
    expect(apply(voted, seat("acc", { account: true }), { type: "deck", deck: custom }).deck).toEqual(custom);
  });
});

describe("seats", () => {
  it("drops a vote when the player turns spectator before the reveal, and follows renames", () => {
    const voted = apply(newRound(), alice, { type: "vote", card: "5" });
    expect(syncSeat(voted, { ...alice, spectator: true })?.votes).toEqual({});
    expect(syncSeat(voted, { ...alice, name: "Alice" })?.votes.alice?.name).toBe("Alice");
    expect(syncSeat(voted, alice)).toBeNull();
  });

  it("hides cards until the reveal and keeps voters who dropped off", () => {
    const voted = apply(apply(newRound(), alice, { type: "vote", card: "5" }), bob, { type: "vote", card: "8" });
    // Bob voted then left; Alice has two tabs open.
    const hidden = playerViews(voted, [alice, alice], nobodyHosts);
    expect(hidden).toEqual([
      expect.objectContaining({ id: "alice", online: true, voted: true, card: null }),
      expect.objectContaining({ id: "bob", online: false, voted: true, card: null }),
    ]);
    const shown = playerViews(apply(voted, alice, { type: "reveal" }), [alice], nobodyHosts);
    expect(shown.map((p) => p.card)).toEqual(["5", "8"]);
  });
});

describe("joining after a reveal", () => {
  it("marks late arrivals so they don't count as missed votes", () => {
    const revealed = { ...apply(apply(newRound(), alice, { type: "vote", card: "5" }), alice, { type: "reveal" }), dealt: ["alice", "bob"] };
    const views = playerViews(revealed, [alice, bob, seat("cat")], nobodyHosts);
    expect(views.map((p) => [p.id, p.late])).toEqual([["alice", false], ["bob", false], ["cat", true]]);
    expect(apply(revealed, alice, { type: "reset" }).dealt).toEqual([]);
  });
});

describe("moveSeat", () => {
  it("moves a vote to the player's new id, and keeps one already cast there", () => {
    const voted = apply(newRound(), alice, { type: "vote", card: "5" });
    expect(moveSeat(voted, "alice", "user_1")?.votes).toEqual({ user_1: { name: "alice", avatar: null, card: "5" } });
    const both = apply(voted, seat("user_1"), { type: "vote", card: "8" });
    expect(moveSeat(both, "alice", "user_1")?.votes).toEqual({ user_1: { name: "user_1", avatar: null, card: "8" } });
    expect(moveSeat(newRound(), "alice", "user_1")).toBeNull();
  });
});
