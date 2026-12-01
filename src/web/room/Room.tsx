import { useEffect, useState } from "react";
import { enterRoom, keepRoom, leaveRoom, useRoom } from "../store.ts";
import type { RoomView } from "../../shared/protocol.ts";
import { useAccount } from "../account.ts";
import { cn, Link, TickIcon } from "../ui.tsx";
import { RoomHeader } from "./Header.tsx";
import { Hand } from "./Hand.tsx";
import { NamePrompt } from "./NamePrompt.tsx";
import { amHost } from "./roles.ts";
import { StoriesPanel } from "./Stories.tsx";
import { FoldedStoryText, StoryText } from "./StoryText.tsx";
import { Actions, CompactTable, Table } from "./Table.tsx";
import { ThrowLayer } from "./Throws.tsx";
import { Topic } from "./Topic.tsx";

export function Room({ code }: { code: string }) {
  useEffect(() => {
    enterRoom(code);
    document.title = `${code} · Planning Poker`;
    return () => {
      leaveRoom();
      document.title = "Planning Poker";
    };
  }, [code]);

  const room = useRoom((s) => s.room);
  const status = useRoom((s) => s.status);
  const error = useRoom((s) => s.error);
  const name = useRoom((s) => s.name);
  const [storiesOpen, setStoriesOpen] = useState(false);
  // The story on the table, when it has anything to read or a link to follow.
  const current = room?.stories.find((s) => s.id === room.story);
  const story = current && (room?.storyBody || current.url) ? current : null;
  // On a phone, an open round with others at the table puts your hand above the table.
  const handFirst = !!room && !room.revealed && room.players.filter((p) => !p.spectator).length > 1;

  return (
    <div className="flex min-h-dvh flex-col">
      <RoomHeader code={code} storiesOpen={storiesOpen && !!room} onToggleStories={() => setStoriesOpen((open) => !open)} />
      {error && status !== "refused" && <p role="status" className="bg-sand px-4 py-2 text-center text-sm">{error}</p>}
      {!name ? (
        <NamePrompt code={code} />
      ) : status === "refused" ? (
        <div className="mx-auto mt-24 flex max-w-sm flex-col items-center gap-3 px-4 text-center">
          <p>{error}</p>
          <Link href="/" className="underline underline-offset-2">Back home</Link>
        </div>
      ) : !room ? (
        <p className="mt-24 text-center text-mut">Connecting</p>
      ) : (
        <div className="flex flex-1 flex-col lg:flex-row">
          <main className="flex min-w-0 flex-1 flex-col gap-5 px-4 pt-5 md:gap-4 md:px-0 md:pt-3">
            <Topic topic={room.topic} revealed={room.revealed} canEdit={amHost(room)} />
            {/*
              The story's description and link: folded under the topic up to large screens, then beside the
              table. While the stories panel is open beside the room, it shows the story there instead.
            */}
            {story && (
              <div className={cn("mx-auto w-full max-w-[680px] xl:hidden", storiesOpen && "lg:hidden")}>
                <FoldedStoryText key={room.story} body={room.storyBody} url={story.url} />
              </div>
            )}
            <div className="flex items-start justify-center gap-8">
              {story && !storiesOpen && (
                // Stops short of the hand pinned along the bottom; a long story scrolls inside.
                <aside aria-label="Story" className="ml-7 mt-4 hidden max-h-[max(16rem,calc(100dvh-380px))] w-[340px] flex-none overflow-y-auto rounded-2xl border border-line bg-paper px-5 py-4 xl:block">
                  <StoryText body={room.storyBody} url={story.url} linkFirst />
                </aside>
              )}
              <div className="min-w-0 flex-1 max-md:hidden"><Table room={room} /></div>
            </div>
            <div className="max-md:order-3"><CompactTable room={room} /></div>
            {/*
              Straight after the table: the invite while you're alone, or what to do after a reveal, and your hand.
              Revealing itself happens on the felt, under the count. Desktops pin this to the bottom so you can always
              act when a big table runs past the screen. On a phone the hand is too tall to pin, so while a round's
              open it comes first instead, right under the topic, with the table below it.
            */}
            <div
              className={cn(
                "z-20 flex flex-col gap-4 md:sticky md:bottom-0 md:gap-3 md:bg-linear-to-t md:from-bg md:from-80% md:to-bg/0 md:pb-3 md:pt-2",
                handFirst ? "max-md:order-2" : "pb-1 pt-1 max-md:order-4",
              )}
            >
              <Actions room={room} />
              <Hand room={room} />
            </div>
            <div className="pb-[max(1.25rem,env(safe-area-inset-bottom))] max-md:order-5 md:hidden"><KeepPrompt room={room} /></div>
          </main>
          {storiesOpen && <StoriesPanel room={room} code={code} onClose={() => setStoriesOpen(false)} />}
          <ThrowLayer />
        </div>
      )}
    </div>
  );
}

/**
 * A phone's header has no room for keeping, so it's a quiet line at the bottom instead: "Kept by Tommy"
 * once someone has, otherwise the way to.
 */
function KeepPrompt({ room }: { room: RoomView }) {
  const account = useAccount();
  const link = "-my-3 inline-block py-3 font-medium text-link underline decoration-link/75 underline-offset-2 hover:decoration-link";
  if (room.owner) {
    return <p className="flex items-center justify-center gap-1 text-sm font-medium text-link"><TickIcon />Kept by {room.owner.name}</p>;
  }
  if (account.status === "signedIn" || room.signedIn) {
    return <p className="text-center text-sm text-mut"><button type="button" onClick={keepRoom} className={link}>Keep this room</button> on your home page</p>;
  }
  if (account.status !== "signedOut") return null;
  return (
    <p className="text-center text-sm text-mut">
      <button type="button" onClick={account.signIn} className={link}>Sign in</button> to keep this room on your home page
    </p>
  );
}
