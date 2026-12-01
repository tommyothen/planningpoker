import { useEffect, type ReactNode } from "react";
import { THROWS, type PlayerView, type RoomView, type Throwable } from "../../shared/protocol.ts";
import { moveSeat, onThrow, setHost, setSpectator, throwAt } from "../store.ts";
import { cn, CrownIcon, EyeIcon, menuItem, moveMenuFocus, popover, usePopover } from "../ui.tsx";
import { amHost } from "./roles.ts";

/** Read out by screen readers, since the emoji alone are announced inconsistently. */
const NAMES: Record<Throwable, string> = {
  "🍅": "a tomato", "🎉": "confetti", "👏": "applause", "☕️": "a coffee", "🤔": "a thinking face", "❤️": "a heart",
  "🫃": "a pregnant man", "😴": "a sleeping face", "🐌": "a snail", "🔥": "fire", "😂": "a laughing face", "🚀": "a rocket",
};

/** A card, for "back to the table". */
const SeatIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
    <rect x="6" y="3.5" width="12" height="17" rx="2.5" />
  </svg>
);

/**
 * Anyone at the table or watching, pressable. For someone else: throw something at them, and if you
 * host, choose whether they host and whether they sit or watch. For you: sit down or watch. Anyone
 * offline is left as they are. The menu opens towards the middle of the table on a desktop, and
 * along the bottom of the screen on a phone.
 */
export function SeatMenu({ player, room, above, className, children }: {
  player: PlayerView; room: RoomView;
  /** Open upwards, for seats along the bottom of the table. */
  above: boolean;
  className?: string; children: ReactNode;
}) {
  const { open, setOpen, ref } = usePopover<HTMLDivElement>();
  if (!player.online) return <div className={className}>{children}</div>;
  const you = player.id === room.you;
  const first = player.name.split(" ")[0] || player.name;
  const host = amHost(room);
  // The owner hosts their room by right, so there's nothing to change for them.
  const canHost = host && !you && player.id !== room.owner?.id;
  const canMove = you || host;
  const move = you
    ? (player.spectator ? "Take a seat" : "Watch instead")
    : (player.spectator ? `Bring ${first} to the table` : `Move ${first} to watching`);

  return (
    <div ref={ref} className={cn("relative", className)}>
      <button
        type="button" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}
        aria-label={you ? `You: ${move.toLowerCase()}` : `${player.name}: throw something${canHost ? " or change hosting" : ""}`}
        // Their card rises a touch on hover, like picking it up.
        className="flex flex-col items-center rounded-xl focus-visible:outline-offset-4 [&_[data-seat]]:transition-transform hover:[&_[data-seat]]:-translate-y-1"
      >
        {children}
      </button>
      {open && (
        <div
          role="menu" aria-label={you ? "You" : `Throw at ${first}`} onKeyDown={moveMenuFocus}
          className={cn(
            popover, "left-1/2 z-30 -translate-x-1/2", you ? "w-56" : "w-[296px]",
            above && "bottom-full top-auto mb-2 mt-0",
            "max-md:fixed max-md:inset-x-3 max-md:bottom-3 max-md:top-auto max-md:mb-0 max-md:w-auto max-md:translate-x-0",
          )}
        >
          {!you && <p className="px-2.5 pt-1 text-[13px] text-mut">Throw at {first}</p>}
          {!you && <div className="grid grid-cols-6 gap-0.5 p-1">
            {THROWS.map((emoji) => (
              <button
                key={emoji} type="button" role="menuitem" aria-label={`Throw ${NAMES[emoji]} at ${first}`} onClick={() => throwAt(player.id, emoji)}
                className="flex size-11 items-center justify-center rounded-lg font-emoji text-[26px] leading-none transition-transform hover:scale-110 hover:bg-sand active:scale-95"
              >
                {emoji}
              </button>
            ))}
          </div>}
          {(canHost || canMove) && (
            <div className={cn(!you && "mt-1 border-t border-line pt-1")}>
              {canHost && (
                <button
                  type="button" role="menuitem" className={menuItem}
                  onClick={() => {
                    setHost(player.id, !player.host);
                    setOpen(false);
                  }}
                >
                  <CrownIcon size={14} />
                  {player.host ? `Stop ${first} hosting` : `Make ${first} a host`}
                  {!player.host && <span className="ml-auto text-[13px] text-mut">can edit stories</span>}
                </button>
              )}
              {canMove && (
                <button
                  type="button" role="menuitem" className={menuItem}
                  onClick={() => {
                    if (you) setSpectator(!player.spectator);
                    else moveSeat(player.id, !player.spectator);
                    setOpen(false);
                  }}
                >
                  <span className="flex w-3.5 justify-center">{player.spectator ? <SeatIcon /> : <EyeIcon />}</span>
                  {move}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Plays every throw in the room: the emoji arcs from the thrower's seat to the target's, then bounces off. */
export function ThrowLayer() {
  useEffect(() => onThrow(({ from, to, emoji }) => fly(from, to, emoji)), []);
  return null;
}

/** A seat's card on screen. The desktop table and the phone one both render every seat, so take the visible one. */
function seat(id: string): HTMLElement | null {
  for (const el of document.querySelectorAll<HTMLElement>(`[data-seat="${CSS.escape(id)}"]`)) {
    if (el.getBoundingClientRect().width > 0) return el;
  }
  return null;
}

/** A one-off animation, gone once it lands: nothing keeps repainting. */
function fly(from: string, to: string, emoji: Throwable): void {
  const target = seat(to);
  if (!target) return;
  const end = target.getBoundingClientRect();
  // Watchers have no seat, so their throws come in from below.
  const start = seat(from)?.getBoundingClientRect() ?? new DOMRect(innerWidth / 2, innerHeight + 20, 0, 0);
  const size = 34;
  const at = (box: DOMRect) => [box.left + box.width / 2 - size / 2, box.top + box.height / 2 - size / 2] as const;
  const [x0, y0] = at(start);
  const [x1, y1] = at(end);

  const el = document.createElement("span");
  el.textContent = emoji;
  el.setAttribute("aria-hidden", "true");
  Object.assign(el.style, { position: "fixed", left: "0", top: "0", fontFamily: "var(--font-emoji)", fontSize: `${size}px`, lineHeight: "1", pointerEvents: "none", zIndex: "60" });
  document.body.append(el);
  const place = (x: number, y: number, turn: number) => `translate(${x}px, ${y}px) rotate(${turn}deg)`;

  if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
    el.animate([{ transform: place(x1, y1, 0), opacity: 0 }, { opacity: 1, offset: 0.2 }, { transform: place(x1, y1, 0), opacity: 0 }], { duration: 900 })
      .finished.finally(() => el.remove());
    return;
  }

  // Straight across, lifted into an arc that's higher the further it goes, spinning on the way.
  const lift = Math.min(170, 50 + Math.hypot(x1 - x0, y1 - y0) / 3);
  const arc = Array.from({ length: 17 }, (_, i) => {
    const t = i / 16;
    return { transform: place(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t - lift * 4 * t * (1 - t), t * 540) };
  });
  // It bounces back the way it came, then drops away.
  const back = Math.sign(x0 - x1) || 1;
  const bounce = [
    { transform: place(x1, y1, 540), opacity: 1 },
    { transform: place(x1 + back * 16, y1 - 28, 600), opacity: 1, offset: 0.35 },
    { transform: place(x1 + back * 30, y1 + 34, 680), opacity: 0 },
  ];
  el.animate(arc, { duration: 620 }).finished
    .then(() => {
      target.animate([{ transform: "none" }, { transform: "translateX(-3px) rotate(-4deg)" }, { transform: "translateX(3px) rotate(3deg)" }, { transform: "none" }], { duration: 280 });
      return el.animate(bounce, { duration: 520, easing: "ease-in", fill: "forwards" }).finished;
    })
    .finally(() => el.remove());
}
