import { useEffect, useState } from "react";
import { useAccount } from "../account.ts";
import { setName, setSpectator, useRoom } from "../store.ts";
import { cn, field, primaryButton } from "../ui.tsx";

/** First visit to any room: a name, and whether you're voting or just watching. */
export function NamePrompt({ code }: { code: string }) {
  const account = useAccount();
  const [name, setDraft] = useState(account.user?.name ?? "");
  const [watching, setWatching] = useState(() => useRoom.getState().spectator);

  // Clerk loads after first paint; fill the name in when it does, unless you've started typing.
  const accountName = account.user?.name;
  useEffect(() => {
    if (accountName) setDraft((current) => current || accountName);
  }, [accountName]);

  const cleaned = name.replace(/\s+/g, " ").trim();
  // The button stays live; pressing it empty explains what's missing instead of doing nothing.
  const [missing, setMissing] = useState(false);
  return (
    <form
      className="mx-auto mt-10 flex w-full max-w-sm flex-col gap-4 px-4 pb-8 md:my-auto md:pb-24"
      onSubmit={(event) => {
        event.preventDefault();
        if (!cleaned) return setMissing(true);
        setSpectator(watching);
        setName(cleaned);
      }}
    >
      <Dealt />
      <div className="mb-1 flex flex-col items-center gap-1 text-center">
        {/* Codes are read out on calls, so monospace here as in the room's header. */}
        <h1 className="inline-flex flex-wrap items-baseline justify-center gap-x-2 font-card text-[32px] font-semibold leading-tight tracking-tight">
          Join <span className="rounded-lg bg-sand px-2 py-0.5 font-mono text-[0.7em] font-semibold text-link">{code}</span>
        </h1>
        <Lobby />
      </div>
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        Your name
        <input
          autoFocus autoComplete="name" maxLength={24} value={name} placeholder="e.g. Alex" className={field}
          aria-invalid={missing} aria-describedby={missing ? "name-missing" : undefined}
          onChange={(e) => {
            setDraft(e.target.value);
            setMissing(false);
          }}
        />
        {missing && <span id="name-missing" className="text-[13px] font-normal text-error">Pop your name in first, so people know who's who.</span>}
      </label>
      <label className="-mx-2 -my-1.5 flex min-h-11 cursor-pointer items-center gap-2.5 self-start rounded-lg px-2 pr-3 text-[15px] transition-colors hover:bg-sand/70">
        <input type="checkbox" checked={watching} onChange={(e) => setWatching(e.target.checked)} className="checkbox" />
        Watch without voting
      </label>
      <button className={cn(primaryButton, "h-12 rounded-xl text-base")}>{watching ? "Join to watch" : "Join room"}</button>
    </form>
  );
}

/** Three cards dealt face down: your seat, waiting. Just for show. */
function Dealt() {
  return (
    <div aria-hidden="true" className="mb-2 flex justify-center">
      {[-1, 0, 1].map((offset) => (
        <span
          key={offset}
          style={{ rotate: `${offset * 10}deg`, marginTop: offset * offset * 6 }}
          className="card-back -mx-1.5 h-[62px] w-11 origin-bottom rounded-lg ring-1 ring-[rgb(29_27_24/0.14)] md:h-[74px] md:w-[52px]"
        />
      ))}
    </div>
  );
}

/** "Alice, Ben and 3 others are at the table", and the topic they're on, so you know it's the right room. */
function Lobby() {
  const lobby = useRoom((s) => s.lobby);
  const names = lobby?.names.map((name) => name.split(" ")[0] ?? name) ?? [];
  const who =
    !lobby ? null
    : names.length === 0 ? "Nobody's here yet."
    : names.length <= 3 ? `${names.slice(0, -1).join(", ")}${names.length > 1 ? " and " : ""}${names.at(-1)} ${names.length === 1 ? "is" : "are"} at the table.`
    : `${names.slice(0, 2).join(", ")} and ${names.length - 2} others are at the table.`;
  return (
    <div className="flex flex-col items-center gap-0.5 text-[15px]">
      <p className="text-mut">{who && `${who} `}Pull up a chair.</p>
      {lobby?.topic && <p className="line-clamp-2">Now on <span className="font-semibold">{lobby.topic}</span></p>}
    </div>
  );
}
