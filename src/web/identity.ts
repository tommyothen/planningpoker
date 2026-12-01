/**
 * What this browser remembers between visits. Every read and write is wrapped
 * because storage can throw (private windows, blocked site data).
 */

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Not persisted this time; the in-memory value still works.
  }
}

/** Random per-browser secret. The server hashes it into the guest's public id. */
export const secret: string = read("pp.secret") ?? (() => {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  const value = btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  write("pp.secret", value);
  return value;
})();

export const savedName = () => read("pp.name") ?? "";
export const saveName = (name: string) => write("pp.name", name);

export const savedSpectator = () => read("pp.spectator") === "1";
export const saveSpectator = (spectator: boolean) => write("pp.spectator", spectator ? "1" : "0");
