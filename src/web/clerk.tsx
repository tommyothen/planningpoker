import { ClerkProvider, useAuth, useClerk, useUser } from "@clerk/react";
import { useEffect } from "react";
import { CLERK_RELOAD_KEY, useAccount } from "./account.ts";
import { useTheme, type Theme } from "./theme.ts";
import { setTokenSource } from "./store.ts";

/**
 * The only module that imports Clerk. main.tsx lazy-loads it when a
 * publishable key is set, and it mirrors Clerk into the account store.
 */

function Sync() {
  const clerk = useClerk();
  const { isLoaded, isSignedIn, getToken } = useAuth();
  const { user } = useUser();

  useEffect(() => {
    if (!isLoaded) return;
    // Loaded fine, so a later failure (after the next deploy) can reload again.
    sessionStorage.removeItem(CLERK_RELOAD_KEY);
    useAccount.setState({
      status: isSignedIn ? "signedIn" : "signedOut",
      user: isSignedIn && user
        ? { name: user.fullName ?? user.username ?? "", imageUrl: user.hasImage ? user.imageUrl : null }
        : null,
      signIn: () => void clerk.openSignIn(),
      // Stay on the page you signed out from, room included.
      signOut: () => void clerk.signOut({ redirectUrl: location.href }),
      manage: () => void clerk.openUserProfile(),
    });
  }, [isLoaded, isSignedIn, user, clerk]);

  // The room socket rejoins as whoever is signed in now.
  useEffect(() => {
    if (!isLoaded) return;
    setTokenSource(isSignedIn ? () => getToken() : async () => null);
  }, [isLoaded, isSignedIn, getToken]);

  return null;
}

/** Clerk's sign-in and account boxes in each theme's colours. Clerk wants plain values, so these mirror index.css. */
const CLERK_COLOURS: Record<Theme, Record<string, string>> = {
  classic: { colorPrimary: "#1e5a43", colorBackground: "#ffffff", colorForeground: "#1d1b18", colorMutedForeground: "#57514a", colorBorder: "#e2dcd1" },
  ocean: { colorPrimary: "#1f4e79", colorBackground: "#ffffff", colorForeground: "#16202b", colorMutedForeground: "#4f5b67", colorBorder: "#dbe2ea" },
  gitlab: {
    colorPrimary: "#1068bf", colorBackground: "#28272d", colorForeground: "#ececef", colorMutedForeground: "#bfbfc3", colorBorder: "#3a383f",
    colorNeutral: "#ffffff", colorInput: "#1f1e24", colorInputForeground: "#ececef",
  },
  midnight: {
    colorPrimary: "#23795a", colorBackground: "#121212", colorForeground: "#f3f3f3", colorMutedForeground: "#a8a8a8", colorBorder: "#2e2e2e",
    colorNeutral: "#ffffff", colorInput: "#0a0a0a", colorInputForeground: "#f3f3f3",
  },
};

export default function ClerkLayer({ publishableKey }: { publishableKey: string }) {
  const theme = useTheme((s) => s.theme);
  return (
    <ClerkProvider
      publishableKey={publishableKey}
      appearance={{
        variables: { ...CLERK_COLOURS[theme], borderRadius: "10px", fontFamily: "'Inter Variable', system-ui, sans-serif" },
      }}
    >
      <Sync />
    </ClerkProvider>
  );
}
