import { useRef } from "react";
import { useAccount } from "./account.ts";
import { navigate } from "./router.ts";
import { keepRoom, leave, setName, setSpectator, useRoom } from "./store.ts";
import { setTheme, THEMES, useTheme } from "./theme.ts";
import { Avatar, ChevronIcon, cn, field, menuItem, popover, TickIcon, usePopover } from "./ui.tsx";

/** Your avatar, opening your name, the watching switch and account actions. */
export function YouMenu() {
  const { open, setOpen, ref } = usePopover<HTMLDivElement>();
  const account = useAccount();
  const name = useRoom((s) => s.name);
  const spectator = useRoom((s) => s.spectator);
  const room = useRoom((s) => s.room);
  const input = useRef<HTMLInputElement>(null);
  const shown = name || account.user?.name || "";

  const commitName = () => {
    const next = input.current?.value.replace(/\s+/g, " ").trim() ?? "";
    if (next && next !== name) setName(next);
  };

  return (
    <div ref={ref} className="relative flex">
      {/* Your name (or account) on a chip, opening everything about you. */}
      <button
        type="button" aria-label="Your settings" aria-expanded={open} onClick={() => setOpen(!open)}
        className={cn(
          "flex h-9 items-center gap-1.5 rounded-lg border border-edge bg-paper pl-1 pr-2.5 text-[13px] font-medium transition-colors hover:bg-sand pointer-coarse:h-11 max-sm:h-11 max-sm:gap-1 max-sm:px-1.5",
          open && "bg-sand",
        )}
      >
        <Avatar name={shown || "?"} image={account.user?.imageUrl ?? null} size={26} />
        <span className="max-w-[11rem] truncate max-lg:hidden">{shown}</span>
        {/* Guests and accounts look alike otherwise, and only one of them keeps rooms. */}
        {account.status === "signedOut" && <span className="rounded bg-sand px-1.5 py-0.5 text-xs font-medium text-mut max-lg:hidden">Guest</span>}
        <span className="max-sm:hidden"><ChevronIcon /></span>
      </button>
      {open && (
        <div className={cn(popover, "right-0 w-64")}>
          <form
            className="flex flex-col gap-1.5 p-2"
            onSubmit={(event) => {
              event.preventDefault();
              commitName();
              setOpen(false);
            }}
          >
            <label htmlFor="you-name" className="text-[13px] font-semibold">Your name</label>
            <input id="you-name" ref={input} defaultValue={name} maxLength={24} onBlur={commitName} className={cn(field, "h-10 text-sm")} />
          </form>
          <label className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-md px-2 text-sm transition-colors hover:bg-sand">
            <input type="checkbox" checked={spectator} onChange={(event) => setSpectator(event.target.checked)} className="checkbox" />
            Watch without voting
          </label>
          <ThemePicker />
          {/* The header only has room for this on wide screens. */}
          {room && account.status !== "off" && account.status !== "loading" && (
            <div className="border-t border-line pt-1.5 lg:hidden">
              {room.owner ? (
                <p className={cn(menuItem, "text-mut hover:bg-transparent")}><TickIcon />Kept by {room.owner.name}</p>
              ) : (
                <button type="button" className={menuItem} onClick={room.signedIn ? keepRoom : account.signIn}>{room.signedIn ? "Keep room" : "Sign in to keep room"}</button>
              )}
            </div>
          )}
          {/* Leaving on purpose hands hosting on straight away; just closing the tab waits a couple of minutes first. */}
          {room && (
            <div className="border-t border-line pt-1.5">
              <button
                type="button" className={menuItem}
                onClick={() => {
                  leave();
                  navigate("/");
                }}
              >
                Leave room
              </button>
            </div>
          )}
          {account.status === "signedIn" && (
            <div className="border-t border-line pt-1.5">
              <button type="button" className={menuItem} onClick={account.manage}>Account</button>
              <button type="button" className={menuItem} onClick={account.signOut}>Sign out</button>
            </div>
          )}
          {account.status === "signedOut" && (
            <div className="border-t border-line pt-1.5">
              <button type="button" className={menuItem} onClick={account.signIn}>Sign in</button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Your theme, for you alone: it's kept in this browser and nobody else at the table sees it. */
function ThemePicker() {
  const theme = useTheme((s) => s.theme);
  return (
    <div className="border-t border-line px-2 pb-1 pt-2">
      <p id="theme-label" className="mb-1.5 text-[13px] font-semibold">Theme</p>
      <div role="radiogroup" aria-labelledby="theme-label" className="grid grid-cols-4 gap-1.5">
        {THEMES.map((t) => (
          <button
            key={t.id} type="button" role="radio" aria-checked={theme === t.id} onClick={() => setTheme(t.id)}
            className={cn(
              "flex flex-col items-center gap-1 rounded-lg border p-1.5 text-xs font-medium transition-colors hover:bg-sand",
              theme === t.id ? "border-accent bg-tint" : "border-transparent",
            )}
          >
            {/* The page, the table and the card backs, side by side. */}
            <span aria-hidden="true" className="flex h-7 w-full overflow-hidden rounded-md ring-1 ring-edge-soft">
              {t.swatch.map((colour) => <span key={colour} style={{ background: colour }} className="flex-1" />)}
            </span>
            {t.name}
          </button>
        ))}
      </div>
    </div>
  );
}
