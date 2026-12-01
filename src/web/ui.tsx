import { useEffect, useRef, useState, type ComponentProps, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { twMerge } from "tailwind-merge";
import { navigate } from "./router.ts";

/** Joins class names, skipping falsy ones. Later classes win clashes, so `cn(button, "h-12")` resizes a button. */
export const cn = (...classes: (string | false | null | undefined)[]) => twMerge(classes);

// Phones get 44px targets; a mouse is happy with 34px. Disabled states are solid colours, not faded, so their text stays readable.
// `pointer-coarse` keeps 44px targets on touch tablets too.
export const button =
  "inline-flex h-9 pointer-coarse:h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-edge bg-paper px-3 text-[13px] font-medium transition-colors hover:bg-sand disabled:bg-sand/60 disabled:text-mut max-sm:h-11 max-sm:text-sm";
export const primaryButton =
  "inline-flex h-9 pointer-coarse:h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-accent px-3 text-[13px] font-semibold text-on-accent transition-colors hover:bg-accent-dk disabled:bg-tint disabled:text-mut max-sm:h-11 max-sm:text-sm";
export const iconButton = cn(button, "size-9 px-0 pointer-coarse:size-11 max-sm:size-11");
export const field =
  "h-[46px] w-full rounded-[10px] border border-edge bg-paper px-3.5 text-base outline-none transition-[border-color,box-shadow] placeholder:text-mut focus:border-accent focus:ring-3 focus:ring-accent/35";
export const menuItem = "flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm hover:bg-sand max-sm:min-h-11";

/** An in-app link: plain clicks navigate without a reload, modified clicks behave as usual. */
export function Link({ href, onClick, ...props }: ComponentProps<"a"> & { href: string }) {
  return (
    <a
      href={href}
      {...props}
      onClick={(event) => {
        onClick?.(event);
        if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
        event.preventDefault();
        navigate(href);
      }}
    />
  );
}

// ---------------------------------------------------------------------------
// Icons. Stroke icons drawn at 24 units, sized by the caller.
// ---------------------------------------------------------------------------

function Icon({ size = 16, label, stroke = 1.8, children }: { size?: number; label?: string; stroke?: number; children: ReactNode }) {
  return (
    <svg
      width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden={label ? undefined : true} aria-label={label} role={label ? "img" : undefined}
    >
      {children}
    </svg>
  );
}

export const ChevronIcon = () => <Icon size={12}><path d="M6 9l6 6 6-6" /></Icon>;
export const ChevronRightIcon = () => <Icon size={18}><path d="M9 6l6 6-6 6" /></Icon>;
export const TickIcon = ({ size = 14 }: { size?: number }) => <Icon size={size}><path d="M5 12.5l4.5 4.5L19 7.5" /></Icon>;
export const CloseIcon = () => <Icon size={14}><path d="M6 6l12 12M18 6L6 18" /></Icon>;
export const LinkIcon = () => (
  <Icon>
    <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" />
    <path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
  </Icon>
);
export const EyeIcon = () => (
  <Icon size={15}>
    <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
    <circle cx="12" cy="12" r="2.8" />
  </Icon>
);
/** A clock turning back: past rounds, not a timer. */
export const HistoryIcon = () => (
  <Icon size={16}>
    <path d="M3.5 12a8.5 8.5 0 1 0 2.5-6L3.5 8.5" />
    <path d="M3.5 4v4.5H8" />
    <path d="M12 8v4l3 2" />
  </Icon>
);
/** GitHub's mark: filled, unlike the stroked icons above. */
export const GitHubIcon = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" className="flex-none">
    <path d="M8 0c4.42 0 8 3.58 8 8a8.01 8.01 0 0 1-5.45 7.59c-.4.08-.55-.17-.55-.38 0-.27.01-1.13.01-2.2 0-.75-.25-1.23-.54-1.48 1.78-.2 3.65-.88 3.65-3.95 0-.88-.31-1.59-.82-2.15.08-.2.36-1.02-.08-2.12 0 0-.67-.22-2.2.82-.64-.18-1.32-.27-2-.27-.68 0-1.36.09-2 .27-1.53-1.03-2.2-.82-2.2-.82-.44 1.1-.16 1.92-.08 2.12-.51.56-.82 1.28-.82 2.15 0 3.06 1.86 3.75 3.64 3.95-.23.2-.44.55-.51 1.07-.46.21-1.61.55-2.33-.66-.15-.24-.6-.83-1.23-.82-.67.01-.27.38.01.53.34.19.73.9.82 1.13.16.45.68 1.31 2.69.94 0 .67.01 1.3.01 1.49 0 .21-.15.45-.55.38A8 8 0 0 1 0 8c0-4.42 3.58-8 8-8Z" />
  </svg>
);
/** Opens somewhere else, in a new tab. */
export const ExternalIcon = () => (
  <Icon size={14} stroke={2}>
    <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
  </Icon>
);
export const PlusIcon = () => <Icon size={14}><path d="M12 5v14M5 12h14" /></Icon>;
/** The story list: lines with bullets. */
export const ListIcon = () => <Icon size={16}><path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01" /></Icon>;
export const LockIcon = () => (
  <Icon size={15}>
    <rect x="5" y="11" width="14" height="9.5" rx="2" />
    <path d="M8.5 11V8a3.5 3.5 0 0 1 7 0v3" />
  </Icon>
);
/** A host's mark: a small gold crown, filled so it reads at 12px. */
export const CrownIcon = ({ size = 13 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className="flex-none">
    <path d="M3 8.5l4.5 4L12 5l4.5 7.5L21 8.5 19 19H5z" fill="#d4a12a" stroke="#8a6410" strokeWidth="1.6" strokeLinejoin="round" />
  </svg>
);
/** Six dots: something you can drag. */
export const GripIcon = () => (
  <svg width="10" height="16" viewBox="0 0 10 16" fill="currentColor" aria-hidden="true" className="flex-none">
    <circle cx="2.5" cy="3" r="1.4" /><circle cx="7.5" cy="3" r="1.4" />
    <circle cx="2.5" cy="8" r="1.4" /><circle cx="7.5" cy="8" r="1.4" />
    <circle cx="2.5" cy="13" r="1.4" /><circle cx="7.5" cy="13" r="1.4" />
  </svg>
);
export const TrashIcon = () => (
  <Icon size={18}>
    <path d="M4.5 7h15M10 7V5h4v2M6.5 7l1 12h9l1-12M10 11v5M14 11v5" />
  </Icon>
);
export const PencilIcon = () => (
  <Icon size={16}>
    <path d="M14.5 5.5l4 4M4 20l1-4.5L15.5 5a2.1 2.1 0 0 1 3 0l.5.5a2.1 2.1 0 0 1 0 3L8.5 19z" />
  </Icon>
);
export const CupIcon = ({ size = 22 }: { size?: number }) => (
  <Icon size={size} label="Coffee break" stroke={size < 12 ? 1.7 : 2.2}>
    <path d="M4 9h12v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z" />
    <path d="M16 11h1.5a2.5 2.5 0 0 1 0 5H16" />
    <path d="M8 3.5v2M12 3.5v2" />
  </Icon>
);

/** A card back behind a face-up card, the same pair as the favicon. */
function Mark() {
  return (
    <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true" className="flex-none">
      <rect x="3" y="4.5" width="11.5" height="15.5" rx="2.2" fill="var(--color-ember)" stroke="#fff" strokeWidth="1.2" transform="rotate(-10 8.75 12.25)" />
      <rect x="9.5" y="3.5" width="11.5" height="15.5" rx="2.2" fill="#fff" stroke="var(--color-accent)" strokeWidth="1.7" transform="rotate(8 15.25 11.25)" />
    </svg>
  );
}

/** The mark and wordmark, linking home. `compact` drops the words below desktop widths to make room. */
export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <Link href="/" aria-label="Planning Poker home" className="-m-2 flex items-center gap-2 rounded-lg p-2">
      <Mark />
      <span className={cn("whitespace-nowrap font-card text-[19px] font-semibold tracking-tight", compact && "max-lg:hidden")}>Planning Poker</span>
    </Link>
  );
}

/** A card's value as it's drawn: the coffee card is an icon, everything else is text. */
export function CardFace({ card, size }: { card: string; size?: number }) {
  return card === "☕" ? <CupIcon size={size} /> : <>{card}</>;
}

/**
 * The small index in a face-up card's top-left corner. One, upright, like a modern deck:
 * a rotated second one reads "M" as "W". The caller decides which labels are short enough. Needs a positioned parent.
 */
export function CornerIndex({ card, className }: { card: string; className?: string }) {
  return (
    <span aria-hidden="true" className={cn("absolute left-2 top-1.5 font-card text-[13px] font-bold leading-none", className)}>
      <CardFace card={card} size={13} />
    </span>
  );
}

// ---------------------------------------------------------------------------
// People
// ---------------------------------------------------------------------------

export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? [words[0], words.at(-1)] : [words[0]];
  return letters.map((w) => w?.[0] ?? "").join("").toUpperCase() || "?";
}

/** Soft tints for initials, picked by name so everyone keeps theirs between rounds. */
const TINTS = ["#f2c6ae", "#c4dcc9", "#e2d2b7", "#efd99c", "#e5bfb4", "#bed8d2", "#d5d9b0"];

function tint(name: string): string {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + (char.codePointAt(0) ?? 0)) | 0;
  return TINTS[Math.abs(hash) % TINTS.length] ?? "#fff";
}

/**
 * An account picture when there is one, otherwise tinted initials. `ring` marks you out. Offline goes
 * grey with a dashed edge, keeping the initials dark enough to read.
 */
export function Avatar({ name, image, size = 26, ring = false, offline = false }: { name: string; image: string | null; size?: number; ring?: boolean; offline?: boolean }) {
  const outline = ring ? "outline-2 outline-offset-1 outline-accent" : offline && "outline-1 outline-dashed outline-edge";
  if (image) {
    return <img src={image} alt="" width={size} height={size} referrerPolicy="no-referrer" className={cn("flex-none rounded-full object-cover", offline && "grayscale", outline)} />;
  }
  return (
    <span
      style={{ width: size, height: size, background: offline || initials(name) === "?" ? "#e6e0d6" : tint(name) }}
      className={cn("inline-flex flex-none items-center justify-center rounded-full font-semibold text-[#2b2723]", "text-xs", outline)}
    >
      {initials(name)}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Overlays
// ---------------------------------------------------------------------------

/** Open state for a menu that closes on Escape or a click outside `ref`. */
export function usePopover<T extends HTMLElement>() {
  const [open, setOpen] = useState(false);
  const ref = useRef<T>(null);
  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (event.target instanceof Node && !ref.current?.contains(event.target)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  return { open, setOpen, ref };
}

/** A menu's box. Sets its own text colour, since menus open over the table too, where text is white. */
export const popover = "absolute top-full z-20 mt-2 rounded-xl border border-line bg-paper p-1.5 text-left text-ink shadow-[0_12px_32px_rgb(29_27_24/0.14)]";

/** Arrow keys, Home and End move between a menu's items. */
export function moveMenuFocus(event: ReactKeyboardEvent<HTMLElement>): void {
  const steps: Record<string, number> = { ArrowDown: 1, ArrowUp: -1 };
  if (!(event.key in steps) && event.key !== "Home" && event.key !== "End") return;
  event.preventDefault();
  const items = [...event.currentTarget.querySelectorAll<HTMLElement>('[role^="menuitem"]')];
  const at = items.findIndex((item) => item === document.activeElement);
  const next = event.key === "Home" ? 0 : event.key === "End" ? items.length - 1 : (at + (steps[event.key] ?? 0) + items.length) % items.length;
  items[next]?.focus();
}

/** A native modal dialog: focus trapping, Escape and the backdrop come free. */
export function Dialog({ open, onClose, label, children }: { open: boolean; onClose: () => void; label: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (open && !dialog?.open) dialog?.showModal();
    if (!open && dialog?.open) dialog.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-label={label}
      onClose={onClose}
      onClick={(event) => event.target === ref.current && onClose()}
      className="m-auto w-[min(440px,calc(100vw-32px))] rounded-2xl border border-line bg-paper p-5 text-ink shadow-[0_24px_60px_rgb(20_30_25/0.3)] backdrop:bg-black/50"
    >
      {open && children}
    </dialog>
  );
}

/** Copies this page's address, with a moment of "copied" for feedback. */
export function useCopyLink() {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [copied]);
  return { copied, copy: () => void navigator.clipboard.writeText(location.href).then(() => setCopied(true)) };
}

/** A remove button that asks once: the first press arms it for a few seconds, the second removes. */
export function RemoveButton({ label, onRemove }: { label: string; onRemove: () => void }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const timer = setTimeout(() => setArmed(false), 3000);
    return () => clearTimeout(timer);
  }, [armed]);
  return (
    <button
      type="button" aria-label={armed ? `Confirm: ${label}` : label} title={label}
      onClick={() => (armed ? onRemove() : setArmed(true))} onBlur={() => setArmed(false)}
      className={cn(
        "-mr-2 inline-flex h-11 min-w-11 flex-none items-center justify-center rounded-lg px-2 text-sm transition-colors",
        armed ? "font-semibold text-error hover:bg-error/10" : "text-mut hover:bg-sand hover:text-ink",
      )}
    >
      {armed ? "Remove" : <TrashIcon />}
    </button>
  );
}

/** Saves a text file through the browser's download flow. */
export function download(filename: string, text: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement("a"), { href: url, download: filename });
  a.click();
  URL.revokeObjectURL(url);
}
