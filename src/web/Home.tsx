import { useEffect, useState } from "react";
import { newRoomCode, parseRoomCode, type KeptRoom, type SavedDeck } from "../shared/protocol.ts";
import { useAccount } from "./account.ts";
import { forgetRoom, keepNewRoom, keptRooms } from "./api.ts";
import { DeckEditor } from "./DeckEditor.tsx";
import { removeDeck, useSavedDecks } from "./decks.ts";
import { formatWhen } from "./format.ts";
import { navigate } from "./router.ts";
import { useRoom } from "./store.ts";
import { button, CardFace, ChevronRightIcon, cn, CornerIndex, field, GitHubIcon, Link, Logo, PencilIcon, primaryButton, RemoveButton, TickIcon } from "./ui.tsx";
import { YouMenu } from "./YouMenu.tsx";

/** Where the code lives, linked from the home page. */
const SOURCE_URL = "https://github.com/tommyothen/planningpoker";

const message = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong.");

/** "Kept today, 14:32", "Kept yesterday", "Kept on Monday". */
function keptWhen(at: number): string {
  const when = formatWhen(at);
  return /^(Today|Yesterday)/.test(when) ? `Kept ${when.charAt(0).toLowerCase()}${when.slice(1)}` : `Kept on ${when}`;
}

export function Home() {
  const account = useAccount();
  const signedIn = account.status === "signedIn";
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [rooms, setRooms] = useState<KeptRoom[] | null>(null);
  const decks = useSavedDecks((s) => s.decks);
  // The deck editor: closed, making a new deck, or changing a saved one.
  const [editing, setEditing] = useState<SavedDeck | "new" | null>(null);

  useEffect(() => {
    if (!signedIn) return setRooms(null);
    keptRooms().then(setRooms, (e: unknown) => setError(message(e)));
  }, [signedIn]);

  /** Guests get a fresh code straight away; signed-in rooms are kept from the start. */
  async function newRoom() {
    if (!signedIn) return navigate(`/${newRoomCode()}`);
    setBusy(true);
    try {
      navigate(`/${await keepNewRoom(useRoom.getState().name || account.user?.name || "Host")}`);
    } catch (e) {
      setError(message(e));
      setBusy(false);
    }
  }

  return (
    <div className="min-h-dvh">
      <header className="flex h-[60px] items-center gap-3 border-b border-line px-4 md:px-7">
        <Logo />
        <span className="flex-1" />
        <a href={SOURCE_URL} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-mut transition-colors hover:text-ink max-sm:h-11">
          <GitHubIcon />GitHub
        </a>
        {account.status === "signedOut" && <button type="button" className={button} onClick={account.signIn}>Sign in</button>}
        {/* Guests have nothing to set here; rooms have their own menu for names. */}
        {signedIn && <YouMenu />}
      </header>

      {/* Centred on its own; signed in, the lists can be long, so everything sits from the top. */}
      <main
        className={cn(
          "mx-auto grid max-w-5xl gap-10 px-4 py-8 md:px-7 md:py-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:gap-20",
          signedIn ? "lg:items-start lg:py-20" : "content-center lg:min-h-[calc(100dvh-60px)] lg:items-center",
        )}
      >
        <div className="flex flex-col gap-7">
          <div className="flex flex-col gap-3">
            <h1 className={cn("font-card font-semibold leading-[1.1] tracking-tight text-balance", signedIn ? "text-[32px] md:text-[40px]" : "text-[36px] md:text-[52px]")}>
              {signedIn ? "Back for another round?" : "Planning poker without the faff"}
            </h1>
            <p className="text-[17px] text-balance text-mut">
              {signedIn ? "Open a room, share the link and vote from any device." : "Free, no sign-up. Open a room, share the link and vote from any device."}
            </p>
          </div>

          <div className="flex flex-col gap-3">
            <button type="button" disabled={busy} onClick={newRoom} className={cn(primaryButton, "h-[52px] rounded-xl text-[17px]")}>New room</button>
            <form
              className="mt-2 flex flex-col gap-1.5"
              onSubmit={(event) => {
                event.preventDefault();
                // Accept a pasted link as well as a bare code.
                const parsed = parseRoomCode(code.trim().split("/").filter(Boolean).pop() ?? "");
                if (parsed) navigate(`/${parsed}`);
                else setError(code.trim() ? "Room codes are 3 to 32 letters, numbers or dashes." : "Paste a room link or type its code first.");
              }}
            >
              <label htmlFor="join-code" className="text-sm font-medium">Or join with a room code or link</label>
              <span className="flex gap-2">
                <input id="join-code" placeholder="e.g. k7p2qx" value={code} onChange={(e) => setCode(e.target.value)} className={field} />
                <button className={cn(button, "h-[46px] rounded-[10px] px-[18px] text-base max-sm:h-[46px] max-sm:text-base")}>Join</button>
              </span>
            </form>
            {error && <p role="status" className="text-sm text-error">{error}</p>}
          </div>

          {account.status === "signedOut" && (
            <p className="text-sm text-balance text-mut">
              <button type="button" className="-my-3 py-3 font-medium text-felt underline decoration-felt/75 underline-offset-2 hover:decoration-felt" onClick={account.signIn}>Sign in</button>{" "}
              to keep rooms, save decks and export history.
            </p>
          )}

        </div>
        {/* Right of the buttons on desktop, under them on phones: your rooms and decks once signed in, a hand of cards before. */}
        {signedIn ? (
          <div className="flex flex-col gap-9">
            <section aria-labelledby="your-rooms">
              <div className="mb-4 flex min-h-9 items-center">
                <h2 id="your-rooms" className="font-card text-xl font-semibold tracking-tight">Your rooms</h2>
              </div>
              {rooms?.length === 0 && <p className="text-sm text-mut">Rooms you make or keep show up here.</p>}
              <ul>
                {rooms?.map((room) => (
                  <li key={room.code} className="flex min-h-12 items-center gap-3 border-t border-line">
                    {/* Led by the latest topic, since a random code alone is hard to recognise. */}
                    <Link href={`/${room.code}`} className="group -ml-2 flex min-w-0 flex-1 items-center gap-3 rounded-lg py-2.5 pl-2 transition-colors hover:bg-sand/70">
                      {/* A little card back, the table's own, so a room reads as a room at a glance. */}
                      <span aria-hidden="true" className="card-back h-[30px] w-[22px] flex-none rounded-[4px] border-2 shadow-[0_1px_2px_rgb(29_27_24/0.25)]" />
                      {/* Led by its latest topic, since a random code alone is hard to recognise; up to two lines of it. */}
                      <span className="flex min-w-0 flex-col gap-0.5">
                        <span className={cn("line-clamp-2 font-medium group-hover:text-felt group-hover:underline group-hover:underline-offset-4", !room.topic && "text-mut")}>
                          {room.topic || "No topics yet"}
                        </span>
                        <span className="text-[13px] text-mut"><span className="font-mono">{room.code}</span> · {keptWhen(room.createdAt)}</span>
                      </span>
                      {/* The same 44px column as a deck's edit button, so the two lists' actions line up. */}
                      <span className="ml-auto flex w-11 flex-none justify-center text-mut transition-colors group-hover:text-felt"><ChevronRightIcon /></span>
                    </Link>
                    <span aria-hidden="true" className="h-6 w-px flex-none bg-line" />
                    <RemoveButton
                      label={`Forget ${room.code}`}
                      onRemove={() => forgetRoom(room.code).then(() => setRooms((r) => r?.filter((x) => x.code !== room.code) ?? null), (e: unknown) => setError(message(e)))}
                    />
                  </li>
                ))}
              </ul>
            </section>

            <section aria-labelledby="your-decks">
              <div className="mb-4 flex min-h-9 items-center justify-between">
                <h2 id="your-decks" className="font-card text-xl font-semibold tracking-tight">Your decks</h2>
                <button type="button" className={button} onClick={() => setEditing("new")}>New deck</button>
              </div>
              {decks?.length === 0 && <p className="text-sm text-mut">Make your own cards, like hours or risk levels.</p>}
              <ul>
                {decks?.map((deck) => (
                  <li key={deck.id} className="flex flex-col items-start gap-1.5 border-t border-line pb-3 pt-1">
                    {/* Name and actions on one line, laid out like a room's row above. */}
                    <span className="flex min-h-11 w-full items-center gap-3">
                      <span className="min-w-0 flex-1 truncate font-medium">{deck.name}</span>
                      <button
                        type="button" aria-label={`Edit ${deck.name}`} title={`Edit ${deck.name}`} onClick={() => setEditing(deck)}
                        className="inline-flex size-11 flex-none items-center justify-center rounded-lg text-mut transition-colors hover:bg-sand hover:text-ink"
                      >
                        <PencilIcon />
                      </button>
                      <span aria-hidden="true" className="h-6 w-px flex-none bg-line" />
                      <RemoveButton label={`Delete ${deck.name}`} onRemove={() => removeDeck(deck.id).catch((e: unknown) => setError(message(e)))} />
                    </span>
                    {/* The deck dealt onto a strip of the table's cloth, like the editor's preview. */}
                    <span className="baize flex w-fit max-w-full items-center gap-1.5 overflow-hidden rounded-[10px] p-2">
                        {deck.cards.slice(0, 10).map((card) => (
                          <span
                            key={card}
                            className={cn(
                              "flex h-11 min-w-8 flex-none items-center justify-center rounded-[5px] bg-paper px-1 font-card font-bold text-ink shadow-[0_1px_2px_rgb(0_0_0/0.3)]",
                              card.length > 2 ? "text-[13px]" : "text-[15px]",
                            )}
                          >
                            <CardFace card={card} size={13} />
                          </span>
                        ))}
                        {deck.cards.length > 10 && <span className="px-1 text-sm text-white">+{deck.cards.length - 10}</span>}
                    </span>
                  </li>
                ))}
              </ul>
              <DeckEditor open={editing !== null} deck={editing === "new" ? undefined : editing ?? undefined} onClose={() => setEditing(null)} />
            </section>
          </div>
        ) : (
          <HeroHand />
        )}
      </main>
    </div>
  );
}

/** A hand of cards on the felt, one picked. Just for show. */
function HeroHand() {
  const cards = ["2", "3", "5", "8", "13"];
  return (
    <div
      aria-hidden="true"
      className="felt relative flex h-[220px] items-center justify-center rounded-[110px] md:h-[300px] md:rounded-[150px]"
    >
      <div className="flex">
        {cards.map((card, i) => {
          const offset = i - 2;
          const picked = card === "5";
          return (
            <span
              key={card}
              style={{ rotate: `${offset * 7}deg`, marginTop: offset * offset * 4 }}
              className={cn(
                "relative -mx-1 flex origin-bottom items-center justify-center rounded-lg bg-paper font-card font-bold text-ink shadow-[0_4px_10px_rgb(0_0_0/0.3)]",
                "h-[72px] w-[51px] text-[24px] md:-mx-1.5 md:h-[112px] md:w-[80px] md:rounded-xl md:text-[38px]",
                // Picked the way a card in your hand is: lifted, outlined and ticked in felt green. Gold stays for agreement.
                picked && "z-10 -translate-y-3 border-2 border-felt bg-[#eef5f1] text-felt outline-2 outline-white md:-translate-y-5",
              )}
            >
              {/* Phones' real hands have no corner index, so neither does this one. */}
              <CornerIndex card={card} className="max-md:hidden md:left-2.5 md:top-2 md:text-sm" />
              {picked && <span className="absolute right-1.5 top-1.5 md:right-2 md:top-2"><TickIcon size={14} /></span>}
              {card}
            </span>
          );
        })}
      </div>
    </div>
  );
}
