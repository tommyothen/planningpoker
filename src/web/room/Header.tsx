import { useEffect, useRef, useState } from "react";
import { BUILT_IN_DECKS, type Deck, type RoomView } from "../../shared/protocol.ts";
import { useAccount } from "../account.ts";
import { DeckEditor } from "../DeckEditor.tsx";
import { useSavedDecks } from "../decks.ts";
import { keepRoom, setDeck, useRoom } from "../store.ts";
import { button, CardFace, ChevronIcon, HistoryIcon, cn, LinkIcon, ListIcon, Logo, menuItem, moveMenuFocus, PlusIcon, popover, primaryButton, TickIcon, useCopyLink, usePopover } from "../ui.tsx";
import { YouMenu } from "../YouMenu.tsx";
import { amHost } from "./roles.ts";

export function RoomHeader({ code, storiesOpen, onToggleStories }: { code: string; storiesOpen: boolean; onToggleStories: () => void }) {
  const room = useRoom((s) => s.room);
  const status = useRoom((s) => s.status);
  const account = useAccount();
  return (
    // Above the pinned hand, so the deck and name menus open over it.
    <header className="relative z-30 flex h-[60px] flex-none items-center gap-1.5 border-b border-line px-2.5 sm:gap-3 sm:px-4 md:px-7">
      {/* Before you've joined, the page's heading names the room, so the header shows the app instead. */}
      <Logo compact={!!room} />
      {room && <RoomCode code={code} />}
      {status === "reconnecting" && <span className="text-[13px] text-mut">Reconnecting</span>}
      <span className="flex-1" />
      {room && <KeepRoom room={room} />}
      {room && <StoriesButton room={room} open={storiesOpen} onToggle={onToggleStories} />}
      {room && (amHost(room) ? <DeckMenu room={room} /> : <DeckName room={room} />)}
      {/* In a new tab, so you stay at the table. Phones reach it from the stories panel, to keep the header to one row. */}
      {room && (
        <a href={`/${code}/record`} target="_blank" rel="noopener" className={cn(button, "max-md:hidden")}>
          <HistoryIcon />History
        </a>
      )}
      {/* In a room, sign in lives under your name and behind Keep room; before joining it's a quiet option. */}
      {account.status === "signedOut" && !room && <button type="button" className={button} onClick={account.signIn}>Sign in</button>}
      {(room || account.status === "signedIn") && <YouMenu />}
    </header>
  );
}

/**
 * The room's code, which copies the invite link when pressed. The same in every state, so the header
 * never shifts when someone joins.
 */
function RoomCode({ code }: { code: string }) {
  const { copied, copy } = useCopyLink();
  return (
    // The code gives way first when a phone's header runs out of room.
    <div className="relative min-w-0 shrink">
      <button type="button" className={cn(button, "max-w-full gap-2.5 max-sm:gap-2 max-sm:px-2.5")} onClick={copy}>
        {/* Codes get read out on calls, so monospace: every character the same width and easy to tell apart. */}
        <span className="min-w-0 max-w-[7rem] truncate font-mono text-[15px] font-semibold sm:max-w-[12rem]">{code}</span>
        <span aria-hidden="true" className="h-4 w-px bg-line" />
        <span className="flex items-center gap-1.5">
          {/* Phones say "Copy" without the icon, to fit; desktops have room for both. */}
          <span className="max-md:hidden">{copied ? <TickIcon size={16} /> : <LinkIcon />}</span>
          <span className="md:hidden">{copied ? "Copied" : "Copy"}</span>
          <span className="max-md:sr-only">{copied ? "Copied" : "Copy link"}</span>
        </span>
      </button>
      {/* Phones show just the icon, so say it worked where you'll see it. */}
      {copied && (
        <span role="status" className="absolute left-0 top-full mt-1.5 whitespace-nowrap rounded-md bg-ink px-2.5 py-1 text-[13px] font-medium text-bg md:hidden">
          Link copied
        </span>
      )}
    </div>
  );
}

/** Opens the story list. Shows how far through it the room is: "3/7" while the third of seven is up. */
function StoriesButton({ room, open, onToggle }: { room: RoomView; open: boolean; onToggle: () => void }) {
  const total = room.stories.length;
  const at = room.stories.filter((s) => s.doneAt !== null).length + (room.story ? 1 : 0);
  return (
    <button type="button" aria-pressed={open} aria-label="Stories" onClick={onToggle} className={cn(button, "max-sm:w-11 max-sm:px-0", open && pressed)}>
      <ListIcon />
      <span className="max-sm:sr-only">Stories</span>
      {total > 0 && <span className="font-semibold tabular-nums max-sm:hidden">{Math.min(at, total)}/{total}</span>}
    </button>
  );
}

/** "Kept" once someone owns the room; otherwise the perk that makes signing in worth it. Smaller screens have it under your name. */
function KeepRoom({ room }: { room: RoomView }) {
  const account = useAccount();
  if (room.owner) {
    return (
      <span title={`Kept by ${room.owner.name}`} className="hidden items-center gap-1 text-[13px] font-medium text-link lg:inline-flex">
        <TickIcon />Kept by {room.owner.name.split(" ")[0]}
      </span>
    );
  }
  if (account.status === "off" || account.status === "loading") return null;
  if (room.signedIn) return <button type="button" className={cn(button, "hidden lg:inline-flex")} onClick={keepRoom}>Keep room</button>;
  return (
    <button type="button" className="hidden h-9 items-center whitespace-nowrap px-1 text-sm font-medium text-link underline decoration-link/75 underline-offset-4 hover:decoration-link lg:inline-flex" onClick={account.signIn}>
      Sign in to keep room
    </button>
  );
}

/** A header button that's switched on or open. */
const pressed = "border-accent/45 bg-tint text-link hover:bg-tint-strong";

/** The deck for anyone who isn't hosting: just its name, since only hosts change it. */
function DeckName({ room }: { room: RoomView }) {
  return (
    <span title="Hosts choose the deck" className={cn(button, "cursor-default hover:bg-paper max-sm:px-2.5")}>
      <span className="max-w-[4.5rem] truncate sm:max-w-[10rem]">{room.deck.name}</span>
    </span>
  );
}

const sameDeck = (a: Deck, b: Deck) => a.name === b.name && a.cards.join("\n") === b.cards.join("\n");

function DeckMenu({ room }: { room: RoomView }) {
  const { open, setOpen, ref } = usePopover<HTMLDivElement>();
  const [editing, setEditing] = useState(false);
  // A deck picked while votes are down, waiting for a yes before it wipes them.
  const [pending, setPending] = useState<Deck | null>(null);
  const saved = useSavedDecks((s) => s.decks);
  const account = useAccount();
  const votes = room.players.filter((p) => p.voted).length;

  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(false);
  // Opening puts you on the current deck. However it closes (Escape, a pick, a click outside), an
  // unanswered switch is dropped, and if focus had nowhere else to go it returns to the button.
  useEffect(() => {
    if (open) menu.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
    else if (wasOpen.current) {
      setPending(null);
      if (document.activeElement === document.body) trigger.current?.focus();
    }
    wasOpen.current = open;
  }, [open]);
  const close = () => setOpen(false);
  const pick = (deck: Deck) => {
    if (sameDeck(deck, room.deck)) return close();
    if (votes > 0 && !pending) return setPending(deck);
    close();
    setDeck(deck);
  };
  // Someone else's custom deck still shows, ticked, so the menu matches the table.
  const known = [...BUILT_IN_DECKS, ...(saved ?? [])].some((d) => sameDeck(d, room.deck));

  return (
    <div ref={ref} className="relative">
      <button ref={trigger} type="button" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)} className={cn(button, "max-sm:px-2.5", open && pressed)}>
        <span className="max-w-[4.5rem] truncate sm:max-w-[10rem]">{room.deck.name}</span>
        <ChevronIcon />
      </button>
      {open && pending && (
        <div role="alertdialog" aria-label="Switch decks?" className={cn(popover, "right-0 flex w-[22rem] flex-col gap-3 p-4 max-sm:fixed max-sm:inset-x-3 max-sm:top-[64px] max-sm:w-auto")}>
          <p className="text-[15px]">
            <span className="font-semibold">Switch to {pending.name}?</span>{" "}
            {room.revealed ? "This starts a new round." : `This clears this round's ${votes === 1 ? "vote" : `${votes} votes`}.`}
          </p>
          <div className="flex justify-end gap-2">
            <button type="button" className={button} onClick={() => setPending(null)}>Keep {room.deck.name}</button>
            <button type="button" className={primaryButton} onClick={() => pick(pending)}>Switch</button>
          </div>
        </div>
      )}
      {open && !pending && (
        <div
          ref={menu} role="menu" aria-label="Deck" onKeyDown={moveMenuFocus}
          className={cn(popover, "right-0 max-h-[calc(100dvh-80px)] w-[31rem] overflow-y-auto max-sm:fixed max-sm:inset-x-3 max-sm:top-[64px] max-sm:w-auto")}
        >
          {votes > 0 && (
            // Amber only when hidden votes would go; after a reveal it's just a heads-up.
            <p className={cn("mb-1.5 rounded-md px-2.5 py-2 text-[13px]", room.revealed ? "bg-sand text-mut" : "bg-warn-bg text-warn")}>
              {room.revealed ? "Switching decks starts a new round." : `Switching decks clears this round's ${votes === 1 ? "vote" : `${votes} votes`}.`}
            </p>
          )}
          {!known && <DeckOption deck={room.deck} checked onPick={close} />}
          {BUILT_IN_DECKS.map((deck) => (
            <DeckOption key={deck.name} deck={deck} checked={sameDeck(deck, room.deck)} onPick={() => pick(deck)} />
          ))}
          {saved && saved.length > 0 && <div className="my-1 border-t border-line" />}
          {saved?.map((deck) => (
            <DeckOption key={deck.id} deck={deck} checked={sameDeck(deck, room.deck)} onPick={() => pick(deck)} />
          ))}
          {account.status !== "off" && (
            <>
              <div className="my-1 border-t border-line" />
              <button
                type="button" role="menuitem" className={menuItem}
                onClick={() => {
                  close();
                  if (room.signedIn) setEditing(true);
                  else account.signIn();
                }}
              >
                <span className="w-5 flex-none"><PlusIcon /></span>
                {room.signedIn ? "New deck" : "Sign in for custom decks"}
              </button>
            </>
          )}
        </div>
      )}
      {/* With votes down, a new deck is only saved; picking it from the menu asks before clearing them. */}
      <DeckEditor open={editing} onClose={() => setEditing(false)} onSaved={votes > 0 ? undefined : setDeck} />
    </div>
  );
}

function DeckOption({ deck, checked, onPick }: { deck: Deck; checked: boolean; onPick: () => void }) {
  return (
    <button type="button" role="menuitemradio" aria-checked={checked} onClick={onPick} className={cn(menuItem, "items-start", checked && "bg-tint hover:bg-tint-strong")}>
      <span className="mt-0.5 w-5 flex-none text-link">{checked && <TickIcon />}</span>
      <span className="min-w-0">
        <span className="block text-[15px] font-medium">{deck.name}</span>
        {/* Each value on its own little card, so sequences like 20 40 100 are easy to compare. */}
        <span className="mt-1.5 flex flex-wrap items-center gap-1">
          {deck.cards.map((card) => (
            <span
              key={card}
              className={cn(
                "flex h-8 min-w-6 items-center justify-center rounded-[4px] border border-edge bg-paper px-1 font-card text-[13px] font-bold text-ink",
              )}
            >
              {/* Fraunces' "½" turns to a blot this small, so it's set in the sans. */}
              {card === "½" ? <span className="font-sans text-sm font-bold">½</span> : <CardFace card={card} size={13} />}
            </span>
          ))}
        </span>
      </span>
    </button>
  );
}
