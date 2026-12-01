import type { RoomView } from "../../shared/protocol.ts";

/** Whether you're hosting: you can change the topic and the story list, and choose other hosts. */
export const amHost = (room: RoomView) => room.players.some((p) => p.id === room.you && p.host);

/** Who's hosting, by first name: "Alice", "Alice and Tommy", "Alice, Ben and Tommy". Null when nobody here is. */
export function hostNames(room: RoomView): string | null {
  const names = room.players.filter((p) => p.host && p.online).map((p) => (p.id === room.you ? "you" : p.name.split(" ")[0] ?? p.name));
  if (names.length === 0) return null;
  return names.length === 1 ? names[0] ?? null : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}
