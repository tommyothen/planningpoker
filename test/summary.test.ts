import { describe, expect, it } from "vitest";
import { BUILT_IN_DECKS } from "../src/shared/protocol.ts";
import { summarise } from "../src/shared/summary.ts";

const fibonacci = BUILT_IN_DECKS[1].cards;

describe("summarise", () => {
  it("averages numeric cards, counting ½ and skipping ? and ☕", () => {
    const summary = summarise(["½", "3", "?", "☕", "5"], fibonacci);
    expect(summary.average).toBeCloseTo(8.5 / 3);
    expect(summary.counts.map((c) => c.card)).toEqual(["½", "3", "5", "?", "☕"]);
  });

  it("calls it agreed when every real estimate matches, and only then", () => {
    expect(summarise(["5", "5", "?"], fibonacci).verdict).toEqual({ kind: "agreed", card: "5", count: 2, votes: 3 });
    expect(summarise(["5", "?"], fibonacci).verdict).toEqual({ kind: "single", card: "5" });
    expect(summarise(["?", "☕"], fibonacci).verdict).toEqual({ kind: "none" });
  });

  it("names the most picked card, or every card in a tie", () => {
    expect(summarise(["5", "5", "8", "?", "?", "?"], fibonacci).verdict).toEqual({ kind: "most", card: "5" });
    expect(summarise(["8", "5", "8", "5", "3"], fibonacci).verdict).toEqual({ kind: "split", cards: ["5", "8"] });
  });

  it("has no average for T-shirt sizes", () => {
    expect(summarise(["M", "L"], BUILT_IN_DECKS[2].cards).average).toBeNull();
  });
});
