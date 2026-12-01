import { create } from "zustand";

/**
 * Each person's look, kept in their browser. The colours live in index.css, keyed by `data-theme` on
 * <html>; index.html sets it before the first paint so a dark theme never flashes cream.
 */
export const THEMES = [
  { id: "classic", name: "Classic", swatch: ["#f6f3ee", "#1e5a43", "#c2562f"] },
  { id: "gitlab", name: "GitLab", swatch: ["#18171d", "#1068bf", "#fc6d26"] },
  { id: "midnight", name: "Midnight", swatch: ["#000000", "#0f3a2e", "#b8462a"] },
  { id: "ocean", name: "Ocean", swatch: ["#f3f6fa", "#1f4e79", "#c8901a"] },
] as const;

export type Theme = (typeof THEMES)[number]["id"];

const KEY = "theme";
const isTheme = (value: unknown): value is Theme => THEMES.some((t) => t.id === value);

function saved(): Theme {
  try {
    const value = localStorage.getItem(KEY);
    return isTheme(value) ? value : "classic";
  } catch {
    return "classic";
  }
}

export const useTheme = create<{ theme: Theme }>(() => ({ theme: saved() }));

/** Switches the page to a theme and remembers it for next time. */
export function setTheme(theme: Theme): void {
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    // Private windows can refuse storage; the theme still applies until the tab closes.
  }
  useTheme.setState({ theme });
  apply(theme);
}

/** Puts the theme on <html>, and gives the browser's own chrome the page colour. */
export function apply(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", THEMES.find((t) => t.id === theme)?.swatch[0] ?? "#f6f3ee");
}
