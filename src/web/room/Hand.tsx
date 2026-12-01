import { useEffect, useState, type CSSProperties } from "react";
import type { RoomView } from "../../shared/protocol.ts";
import { numeric } from "../../shared/summary.ts";
import { setSpectator, useRoom, vote } from "../store.ts";
import { CardFace, cn, CornerIndex, TickIcon } from "../ui.tsx";

/** Your cards, fanned on a desktop and in a grid on phones. */
export function Hand({ room }: { room: RoomView }) {
  const spectator = useRoom((s) => s.spectator);
  // On a phone your hand folds to one line once you've picked, so the table comes into view; "Change" opens it again.
  const [changing, setChanging] = useState(false);
  useEffect(() => setChanging(false), [room.mine]);
  if (spectator) {
    return (
      <p className="py-6 text-center text-sm text-mut">
        You're watching.{" "}
        <button type="button" className="font-medium text-ink underline underline-offset-2" onClick={() => setSpectator(false)}>Join in</button>
      </p>
    );
  }
  const { cards } = room.deck;
  const picked = room.mine;
  // While you're alone the invite comes first, so picking is offered as the thing to do meanwhile.
  const alone = room.players.filter((p) => !p.spectator).length < 2;
  // Once others have voted and you haven't, the hand says so.
  const turn = !picked && !alone && room.players.some((p) => p.voted);
  const folded = picked !== null && !changing;
  const longest = Math.max(...cards.map((c) => c.length));
  // Corner indices only on a deck of short numbers, like a real one; "XXL" or "1h" would crowd the middle.
  const corners = cards.every((c) => c === "?" || c === "☕" || (c.length <= 2 && numeric(c) !== null));
  // Once the cards are face up the hand folds away; your card's on the table and it's back next round.
  if (room.revealed) return null;
  // A loose fan: each card tilts a little further from the middle and sits a little lower.
  const fan = cards.length <= 16;
  const mid = (cards.length - 1) / 2;
  const tilt = Math.min(2, 24 / cards.length);
  // Phones fit up to six to a row (five with long labels), balanced so eight cards make 4 + 4, not 6 + 2.
  const most = cards.some((c) => c.length > 3) ? 5 : 6;
  const perRow = Math.ceil(cards.length / Math.ceil(cards.length / most));
  return (
    <div className="flex flex-col items-center gap-2 md:gap-1">
      <p aria-live="polite" className={cn("text-center", picked ? "text-[15px]" : alone ? "text-[15px] text-mut" : "text-base font-semibold", turn && "text-felt")}>
        {picked ? <>You picked <Played card={picked} /><span className="text-mut"> · only you can see it</span></>
          : alone ? "Or pick a card while you wait"
          : turn ? "Pick your card" : "Pick a card"}
        {folded && (
          <button type="button" onClick={() => setChanging(true)} className="-my-3 ml-3 inline-block py-3 font-medium text-felt underline decoration-felt/75 underline-offset-2 md:hidden">
            Change
          </button>
        )}
      </p>
      <div
        role="group" aria-label="Your card"
        className={cn("hidden w-full max-w-[1100px] justify-center gap-1.5 px-10 pb-1 pt-5 md:flex", fan ? "items-start" : "flex-wrap")}
      >
        {cards.map((card, i) => {
          const offset = i - mid;
          return (
            <HandCard
              key={card} card={card} picked={picked === card} longest={longest} corner={corners}
              style={fan ? { rotate: `${offset * tilt}deg`, marginTop: offset * offset * tilt * 0.2 } : undefined}
            />
          );
        })}
      </div>
      {/* Capped so a short deck keeps its balanced rows (4 + 4) instead of reflowing into 5 + 3. */}
      <div role="group" aria-label="Your card" style={{ maxWidth: perRow * 64 + (perRow - 1) * 8 }} className={cn("flex w-full flex-wrap justify-center gap-2 pt-3 md:hidden", folded && "hidden")}>
        {cards.map((card) => (
          <HandCard key={card} card={card} picked={picked === card} longest={longest} style={{ width: `min(64px, calc((100% - ${(perRow - 1) * 0.5}rem) / ${perRow}))` }} compact />
        ))}
      </div>
    </div>
  );
}

/** The card you played, inline in a sentence. */
function Played({ card }: { card: string }) {
  return <b className="inline-flex items-center font-card text-lg font-bold text-ink [vertical-align:-1px]"><CardFace card={card} size={18} /></b>;
}

/** Label sizes in px that keep "5", "13", "XL" and "XXL" looking like one set, by the deck's longest label. */
const SIZES = {
  desktop: [32, 27, 21, 18, 15],
  compact: [23, 20, 17, 14, 12],
} as const;

/** One label size per deck, set by its longest card, so "XXL" is never smaller than "S" beside it. */
function HandCard({ card, picked, longest, corner = false, compact = false, style }: {
  card: string; picked: boolean; longest: number; corner?: boolean; compact?: boolean; style?: CSSProperties;
}) {
  const special = card === "?" || card === "☕";
  // Every card, "?" and the cup included, at the deck's one size.
  const size = SIZES[compact ? "compact" : "desktop"][Math.min(longest, 5) - 1] ?? 15;
  return (
    <button
      type="button"
      aria-pressed={picked}
      onClick={() => vote(card)}
      style={{ ...style, fontSize: size }}
      className={cn(
        "relative flex origin-bottom items-center justify-center rounded-[10px] bg-paper font-card font-bold transition-[translate,box-shadow,border-color] duration-150",
        // Phones cap the width instead, so a short deck stays card-shaped without eating the screen.
        compact ? "aspect-[5/7] px-1" : "aspect-[5/7] min-w-0 shrink basis-[64px] px-1.5",
        picked
          // One border, so the keyboard focus ring still shows on top of it.
          ? "z-10 -translate-y-4 border-2 border-felt bg-[#eef5f1] text-felt shadow-[0_10px_22px_rgb(30_90_67/0.3)]"
          // A 3:1 edge, so every card's outline holds up on the cream page.
          : cn("border border-[#8f8678] shadow-[0_1px_3px_rgb(29_27_24/0.1)] hover:border-ink", !compact && "hover:-translate-y-1.5"),
        compact && picked && "-translate-y-1.5 shadow-[0_6px_14px_rgb(30_90_67/0.24)]",
      )}
    >
      {/* "?" and the cup have their captions instead. */}
      {!compact && corner && !special && <CornerIndex card={card} />}
      {picked && <span aria-hidden="true" className="absolute right-1.5 top-1.5"><TickIcon size={14} /></span>}
      {/* The two cards that aren't numbers say what they mean, with the symbol nudged up to make room. */}
      <span className={cn(special && "-translate-y-1.5")}><CardFace card={card} size={Math.round(size * 0.9)} /></span>
      {special && (
        <span className={cn("absolute inset-x-0 bottom-1.5 text-center font-sans font-medium text-mut", compact ? "text-xs" : "text-[13px]")}>{card === "?" ? "unsure" : "break"}</span>
      )}
    </button>
  );
}
