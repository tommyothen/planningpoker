import type { ValidClientMessage } from "../shared/messages.ts";
import { STORY_LIMITS, type Story } from "../shared/protocol.ts";
import { settledOn, summarise } from "../shared/summary.ts";
import type { Round } from "./round.ts";

/**
 * Pure story list logic. The list and the round are changed together, since the
 * story being estimated is also the round's topic.
 */

export interface Table {
  round: Round;
  stories: Story[];
}

export type StoryAction = Extract<
  ValidClientMessage,
  { type: "topic" | "next" | "stories-add" | "story-edit" | "story-remove" | "stories-clear" | "story-move" | "story-estimate" }
>;

/** What a revealed round says the estimate is, or null when the votes split or nobody estimated. */
export function estimateOf(round: Round): string | null {
  return settledOn(summarise(Object.values(round.votes).map((v) => v.card), round.deck.cards).verdict);
}

/** Applies a host's change to the list. Returns null when nothing changes. */
export function applyStoryAction(table: Table, action: StoryAction, now: number, newId: () => string): Table | null {
  const { round, stories } = table;
  const find = (id: string) => stories.find((s) => s.id === id);
  const update = (id: string, change: Partial<Story>) => stories.map((s) => (s.id === id ? { ...s, ...change } : s));

  switch (action.type) {
    case "topic": {
      if (action.topic === round.topic) return null;
      // Retitling the story being estimated retitles it in the list too, unless the topic's cleared.
      const story = round.story && action.topic ? round.story : null;
      return {
        round: { ...round, topic: action.topic, story },
        stories: story ? update(story, { title: action.topic }) : stories,
      };
    }
    case "stories-add": {
      // Bodies aren't kept in the list: the room stores them by id (see room.ts), in the same order as these.
      const space = STORY_LIMITS.count - stories.length;
      if (space <= 0) return null;
      const added = action.stories.slice(0, space).map(({ title, url }): Story => ({ id: newId(), title, url: url ?? null, estimate: null, doneAt: null }));
      const [first] = added;
      // With nothing on the table yet, the first new story is dealt straight away.
      const idle = !round.story && !round.topic && !round.revealed && Object.keys(round.votes).length === 0;
      return {
        round: idle && first ? { ...round, story: first.id, topic: first.title } : round,
        stories: [...stories, ...added],
      };
    }
    case "story-edit": {
      const story = find(action.id);
      if (!story || story.title === action.title) return null;
      return {
        round: round.story === story.id ? { ...round, topic: action.title } : round,
        stories: update(story.id, { title: action.title }),
      };
    }
    case "story-remove": {
      if (!find(action.id)) return null;
      const rest = stories.filter((s) => s.id !== action.id);
      // Removing the story on the table moves straight on to the next one, as if it had never been dealt.
      return { round: round.story === action.id ? deal(round, rest) : round, stories: rest };
    }
    case "stories-clear":
      return stories.length === 0 ? null : { round: round.story ? deal(round, []) : round, stories: [] };
    case "story-move": {
      const story = find(action.id);
      if (!story || action.before === action.id) return null;
      const rest = stories.filter((s) => s !== story);
      const at = action.before === null ? rest.length : rest.findIndex((s) => s.id === action.before);
      if (at === -1) return null;
      const moved = [...rest.slice(0, at), story, ...rest.slice(at)];
      return moved.every((s, i) => s === stories[i]) ? null : { round, stories: moved };
    }
    case "story-estimate": {
      const story = find(action.id);
      if (!story || story.estimate === action.estimate) return null;
      return { round, stories: update(story.id, { estimate: action.estimate }) };
    }
    case "next": {
      if (!round.revealed) return null;
      // The story just estimated is done, with the table's answer as its estimate.
      const current = round.story ? find(round.story) : undefined;
      const done = current ? update(current.id, { estimate: estimateOf(round), doneAt: now }) : stories;
      return { round: deal(round, done), stories: done };
    }
  }
}

/** A fresh round on the next story still to do, or an empty topic when there isn't one. */
function deal(round: Round, stories: Story[]): Round {
  const upcoming = stories.find((s) => s.doneAt === null);
  return { ...round, revealed: false, votes: {}, number: round.number + 1, dealt: [], story: upcoming?.id ?? null, topic: upcoming?.title ?? "" };
}
