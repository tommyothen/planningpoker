import { create } from "zustand";
import type { Deck, SavedDeck } from "../shared/protocol.ts";
import { deleteDeck, saveDeck, savedDecks, updateDeck } from "./api.ts";

/** The signed-in user's saved decks. Null while signed out or not yet loaded. */
export const useSavedDecks = create<{ decks: SavedDeck[] | null }>(() => ({ decks: null }));

export async function loadDecks(): Promise<void> {
  useSavedDecks.setState({ decks: await savedDecks() });
}

export function clearDecks(): void {
  useSavedDecks.setState({ decks: null });
}

export async function addDeck(deck: Deck): Promise<SavedDeck> {
  const saved = await saveDeck(deck);
  useSavedDecks.setState(({ decks }) => ({ decks: [...(decks ?? []), saved] }));
  return saved;
}

export async function editDeck(id: string, deck: Deck): Promise<SavedDeck> {
  const saved = await updateDeck(id, deck);
  useSavedDecks.setState(({ decks }) => ({ decks: decks?.map((d) => (d.id === id ? saved : d)) ?? null }));
  return saved;
}

export async function removeDeck(id: string): Promise<void> {
  await deleteDeck(id);
  useSavedDecks.setState(({ decks }) => ({ decks: decks?.filter((d) => d.id !== id) ?? null }));
}
