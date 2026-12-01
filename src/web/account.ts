import { create } from "zustand";

export interface AccountUser {
  name: string;
  imageUrl: string | null;
}

/**
 * The signed-in user as the rest of the app sees it. Only `clerk.tsx` talks to
 * Clerk; it fills this store in, so nothing else needs Clerk's hooks or bundle.
 */
interface AccountState {
  /** "off" when the build has no Clerk key; "loading" until Clerk answers. */
  status: "off" | "loading" | "signedOut" | "signedIn";
  user: AccountUser | null;
  signIn: () => void;
  signOut: () => void;
  manage: () => void;
}

export const useAccount = create<AccountState>(() => ({
  status: import.meta.env.VITE_CLERK_PUBLISHABLE_KEY ? "loading" : "off",
  user: null,
  signIn: () => {},
  signOut: () => {},
  manage: () => {},
}));
