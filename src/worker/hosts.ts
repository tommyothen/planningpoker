/**
 * Who hosts a room. Hosts change the topic and the story list and can make
 * others hosts. A room always has one when anyone's in it: if none is left,
 * whoever has been there longest takes over.
 */

/** When someone arrived, and when they dropped off without leaving (closed the tab, lost signal). */
export interface Presence {
  since: number;
  away: number | null;
}

/** How long a host who dropped off keeps the room before hosting passes on, in case they're back. */
export const HOST_GRACE_MS = 2 * 60 * 1000;

/** Enough for any team; stops the list growing forever in a long-lived room. */
export const MAX_HOSTS = 50;

/** Drops anyone who's been away longer than the grace period. Null when nobody has. */
export function expireAway(present: Record<string, Presence>, now: number): Record<string, Presence> | null {
  const kept = Object.entries(present).filter(([, p]) => p.away === null || now - p.away < HOST_GRACE_MS);
  return kept.length === Object.keys(present).length ? null : Object.fromEntries(kept);
}

/**
 * Makes sure someone here is hosting. While a host is present, or only just dropped
 * off, nothing changes. Otherwise hosting passes to whoever has been here longest of
 * those online, and the hosts who left lose it. Null when nothing changes.
 */
export function settleHosts(
  hosts: readonly string[],
  owner: string | undefined,
  present: Record<string, Presence>,
  online: ReadonlySet<string>,
): string[] | null {
  if (Object.keys(present).some((id) => id === owner || hosts.includes(id))) return null;
  const [longest] = [...online]
    .flatMap((id) => (present[id] ? [{ id, since: present[id].since }] : []))
    .sort((a, b) => a.since - b.since);
  return longest ? [longest.id] : null;
}

/**
 * Starts the grace period for anyone marked here without a socket. That happens when the room
 * restarts (a deploy) and their connection never says goodbye; left alone, a host who never came back
 * would block the hand-over for good. Null when nobody's affected.
 */
export function markGone(present: Record<string, Presence>, online: ReadonlySet<string>, now: number): Record<string, Presence> | null {
  const gone = Object.entries(present).filter(([id, p]) => p.away === null && !online.has(id));
  if (gone.length === 0) return null;
  return { ...present, ...Object.fromEntries(gone.map(([id, p]) => [id, { ...p, away: now }])) };
}

/**
 * Moves someone's hosting and place in the room to their new id, when they sign in or out mid-room.
 * Whoever had been here longer sets how long they've been here. Null when they had neither.
 */
export function moveHost(
  hosts: readonly string[],
  present: Record<string, Presence>,
  from: string,
  to: string,
): { hosts: string[]; present: Record<string, Presence> } | null {
  const was = present[from];
  if (!hosts.includes(from) && !was) return null;
  const { [from]: _, ...rest } = present;
  const now = rest[to];
  return {
    hosts: hosts.includes(from) ? [...new Set(hosts.map((h) => (h === from ? to : h)))] : [...hosts],
    present: was ? { ...rest, [to]: { since: Math.min(was.since, now?.since ?? Infinity), away: null } } : rest,
  };
}

/** Hands hosting to someone, or takes it away. Null when nothing changes. */
export function setHost(hosts: readonly string[], id: string, on: boolean): string[] | null {
  if (hosts.includes(id) === on) return null;
  return on ? [...hosts, id].slice(-MAX_HOSTS) : hosts.filter((h) => h !== id);
}
