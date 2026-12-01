import { describe, expect, it } from "vitest";
import type { Story } from "../src/shared/protocol.ts";
import { newRound, type Round } from "../src/worker/round.ts";
import { applyStoryAction, type StoryAction, type Table } from "../src/worker/stories.ts";

let ids = 0;
const newId = () => `s${++ids}`;
const story = (id: string, title = id): Story => ({ id, title, url: null, estimate: null, doneAt: null });

/** Applies an action that must change the table. */
function apply(table: Table, action: StoryAction, now = 0): Table {
  const next = applyStoryAction(table, action, now, newId);
  if (!next) throw new Error(`${action.type} changed nothing`);
  return next;
}

const revealedWith = (round: Round, cards: string[]): Round => ({
  ...round,
  revealed: true,
  votes: Object.fromEntries(cards.map((card, i) => [`p${i}`, { name: `P${i}`, avatar: null, card }])),
});

describe("adding stories", () => {
  it("deals the first one straight away when nothing's on the table", () => {
    const added = [{ title: "PROJ-1 Login", url: "https://gitlab.example.com/t/a/-/work_items/1" }, { title: "PROJ-2 Logout" }];
    const table = apply({ round: newRound(), stories: [] }, { type: "stories-add", stories: added });
    expect(table.stories.map((s) => [s.title, s.url])).toEqual([["PROJ-1 Login", "https://gitlab.example.com/t/a/-/work_items/1"], ["PROJ-2 Logout", null]]);
    expect(table.round).toMatchObject({ story: table.stories[0]?.id, topic: "PROJ-1 Login" });
  });

  it("leaves a typed-in topic alone", () => {
    const table = apply({ round: { ...newRound(), topic: "Warm-up" }, stories: [] }, { type: "stories-add", stories: [{ title: "PROJ-1" }] });
    expect(table.round).toMatchObject({ story: null, topic: "Warm-up" });
  });
});

describe("next", () => {
  const stories = [story("a", "First"), story("b", "Second")];
  const dealt = { ...newRound(), story: "a", topic: "First" };

  it("saves what the table settled on and deals the next story", () => {
    const table = apply({ round: revealedWith(dealt, ["5", "5", "8"]), stories }, { type: "next" }, 1234);
    expect(table.stories[0]).toMatchObject({ estimate: "5", doneAt: 1234 });
    expect(table.round).toMatchObject({ story: "b", topic: "Second", revealed: false, votes: {} });
  });

  it("saves no estimate for a split, and clears the topic when the list runs out", () => {
    const last = { round: revealedWith({ ...dealt, story: "b", topic: "Second" }, ["3", "8"]), stories: [{ ...story("a"), doneAt: 1 }, story("b")] };
    const table = apply(last, { type: "next" });
    expect(table.stories[1]).toMatchObject({ estimate: null, doneAt: 0 });
    expect(table.round).toMatchObject({ story: null, topic: "" });
  });

  it("does nothing before the reveal", () => {
    expect(applyStoryAction({ round: dealt, stories }, { type: "next" }, 0, newId)).toBeNull();
  });
});

describe("editing", () => {
  const table: Table = { round: { ...newRound(), story: "a", topic: "First" }, stories: [story("a", "First"), story("b"), story("c")] };

  it("moves a story before another, or to the end, and ignores a drop in place", () => {
    expect(apply(table, { type: "story-move", id: "c", before: "a" }).stories.map((s) => s.id)).toEqual(["c", "a", "b"]);
    expect(apply(table, { type: "story-move", id: "a", before: null }).stories.map((s) => s.id)).toEqual(["b", "c", "a"]);
    expect(applyStoryAction(table, { type: "story-move", id: "a", before: "b" }, 0, newId)).toBeNull();
  });

  it("keeps the topic and the story being estimated in step", () => {
    expect(apply(table, { type: "story-edit", id: "a", title: "Renamed" }).round.topic).toBe("Renamed");
    expect(apply(table, { type: "topic", topic: "Retitled" }).stories[0]?.title).toBe("Retitled");
    // Removing the story on the table deals the next one; clearing the list leaves nothing on it.
    expect(apply(table, { type: "story-remove", id: "a" }).round).toMatchObject({ story: "b", topic: "b", votes: {} });
    expect(apply(table, { type: "stories-clear" })).toMatchObject({ stories: [], round: { story: null, topic: "" } });
  });
});
