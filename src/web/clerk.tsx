import { ClerkProvider, useAuth, useClerk, useUser } from "@clerk/react";
import { useEffect } from "react";
import { useAccount } from "./account.ts";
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

export default function ClerkLayer({ publishableKey }: { publishableKey: string }) {
  return (
    <ClerkProvider
      publishableKey={publishableKey}
      appearance={{
        variables: {
          colorPrimary: "#1e5a43",
          colorBackground: "#ffffff",
          colorForeground: "#1d1b18",
          colorMutedForeground: "#6b655c",
          colorBorder: "#e2dcd1",
          borderRadius: "10px",
          fontFamily: "'Inter Variable', system-ui, sans-serif",
        },
      }}
    >
      <Sync />
    </ClerkProvider>
  );
}
