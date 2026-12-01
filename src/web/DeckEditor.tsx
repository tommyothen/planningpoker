import { useState } from "react";
import { DECK_LIMITS, type SavedDeck } from "../shared/protocol.ts";
import { addDeck, editDeck } from "./decks.ts";
import { button, CardFace, CloseIcon, cn, Dialog, field, iconButton, primaryButton } from "./ui.tsx";

/** The non-estimate cards, always kept at the end of a deck. */
const SPECIALS = ["?", "☕"] as const;
type Special = (typeof SPECIALS)[number];
const isSpecial = (card: string): card is Special => SPECIALS.some((c) => c === card);

interface EditorProps {
  onClose: () => void;
  /** Lets a room switch to the deck straight away. */
  onSaved?: (deck: SavedDeck) => void;
  /** A saved deck to change; without one the editor makes a new deck. */
  deck?: SavedDeck;
}

/** Makes a new deck for the account, or changes a saved one. */
export function DeckEditor({ open, ...props }: EditorProps & { open: boolean }) {
  return (
    <Dialog open={open} onClose={props.onClose} label={props.deck ? "Edit deck" : "New deck"}>
      <DeckForm {...props} />
    </Dialog>
  );
}

function DeckForm({ onClose, onSaved, deck }: EditorProps) {
  const [name, setName] = useState(deck?.name ?? "");
  const [raw, setRaw] = useState(deck?.cards.filter((c) => !isSpecial(c)).join(" ") ?? "");
  const [specials, setSpecials] = useState<Special[]>(deck ? deck.cards.filter(isSpecial) : ["?"]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // The field holds the estimates; "?" and "☕" belong to their toggles, so typing one just switches it on.
  const typed = [...new Set(raw.split(/[\s,]+/).filter(Boolean))];
  const estimates = typed.filter((c) => !isSpecial(c));
  const cards = [...estimates, ...SPECIALS.filter((c) => specials.includes(c) || typed.includes(c))];
  const problem =
    cards.length < DECK_LIMITS.minCards ? `Add at least ${DECK_LIMITS.minCards} cards.`
    : cards.length > DECK_LIMITS.maxCards ? `${DECK_LIMITS.maxCards} cards at most.`
    : cards.some((c) => c.length > DECK_LIMITS.card) ? `Cards are ${DECK_LIMITS.card} characters at most.`
    : null;

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={async (event) => {
        event.preventDefault();
        setBusy(true);
        try {
          const next = { name: name.trim(), cards };
          const saved = deck ? await editDeck(deck.id, next) : await addDeck(next);
          onSaved?.(saved);
          onClose();
        } catch (e) {
          setError(e instanceof Error ? e.message : "Couldn't save the deck.");
          setBusy(false);
        }
      }}
    >
      <div className="flex items-center justify-between">
        <h2 className="font-card text-2xl font-semibold tracking-tight">{deck ? "Edit deck" : "New deck"}</h2>
        <button type="button" aria-label="Close" className={iconButton} onClick={onClose}><CloseIcon /></button>
      </div>
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        Name
        <input required autoFocus maxLength={DECK_LIMITS.name} value={name} onChange={(e) => setName(e.target.value)} placeholder="Hours" className={field} />
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        Cards
        <input
          value={raw} placeholder="1h 2h 4h 1d" aria-describedby="deck-cards-hint" className={field}
          onChange={(e) => {
            const value = e.target.value;
            const found = SPECIALS.filter((c) => value.includes(c));
            if (found.length) setSpecials((on) => [...new Set([...on, ...found])]);
            setRaw(found.reduce((text, c) => text.replaceAll(c, ""), value));
          }}
        />
        <span id="deck-cards-hint" className="flex flex-col text-sm font-normal leading-5 text-mut">
          <span>Lowest to highest, with spaces or commas between.</span>
          <span>Up to {DECK_LIMITS.maxCards} cards, {DECK_LIMITS.card} characters each.</span>
        </span>
      </label>
      {/* The two cards every deck wants, without hunting for an emoji. */}
      <fieldset className="-mt-1 flex flex-wrap gap-x-5">
        <legend className="sr-only">Also include</legend>
        {SPECIALS.map((card) => (
          <label key={card} className="flex min-h-11 items-center gap-2.5 text-sm">
            <input
              type="checkbox" className="checkbox" checked={specials.includes(card)}
              onChange={(e) => setSpecials((on) => (e.target.checked ? [...on, card] : on.filter((c) => c !== card)))}
            />
            <span className="font-card text-base font-bold"><CardFace card={card} size={16} /></span>
            {card === "?" ? "Unsure card" : "Break card"}
          </label>
        ))}
      </fieldset>
      {cards.length > 0 && (
        <div className="flex flex-col gap-2">
          <span className="text-[13px] text-mut">{cards.length} {cards.length === 1 ? "card" : "cards"}</span>
          {/* Dealt onto a strip of felt, so you see the deck as the table will. */}
          <div className="baize flex flex-wrap justify-center gap-2 rounded-xl p-3" aria-label="Preview">
            {cards.map((card) => (
              <span
                key={card}
                className={cn(
                  "flex h-[60px] min-w-[44px] items-center justify-center rounded-md bg-paper px-1 font-card font-bold shadow-[0_2px_4px_rgb(0_0_0/0.3)]",
                  card.length > 4 ? "text-xs" : card.length > 2 ? "text-sm" : "text-xl",
                )}
              >
                <CardFace card={card} size={18} />
              </span>
            ))}
          </div>
        </div>
      )}
      {(error ?? (raw && problem)) && <p className="text-sm text-error">{error ?? problem}</p>}
      <div className="-mx-5 mt-1 flex justify-end gap-2 border-t border-line px-5 pt-4">
        <button type="button" className={cn(button, "h-11 px-4 text-sm")} onClick={onClose}>Cancel</button>
        <button className={cn(primaryButton, "h-11 px-5 text-sm")} disabled={busy || problem !== null || !name.trim()}>{deck ? "Save changes" : onSaved ? "Save and use deck" : "Save deck"}</button>
      </div>
    </form>
  );
}
