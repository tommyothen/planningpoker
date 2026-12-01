import { lazy, StrictMode, Suspense, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { parseRoomCode } from "../shared/protocol.ts";
import { useAccount } from "./account.ts";
import { clearDecks, loadDecks } from "./decks.ts";
import { Home } from "./Home.tsx";
import { Room } from "./room/Room.tsx";
import { navigate, usePath } from "./router.ts";
import { Link } from "./ui.tsx";
import "./index.css";

const publishableKey = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;
// Clerk only downloads when accounts are switched on.
const ClerkLayer = lazy(() => import("./clerk.tsx"));

function slugOf(path: string): string {
  try {
    return decodeURIComponent(path.slice(1));
  } catch {
    return path.slice(1);
  }
}

/** "/" is home; any other path is a room code (lowercased), or not found. */
function Page() {
  const slug = slugOf(usePath());
  const code = slug ? parseRoomCode(slug) : null;
  useEffect(() => {
    if (code && code !== slug) navigate(`/${code}`, true);
  }, [code, slug]);

  if (!slug) return <Home />;
  if (code) return <Room key={code} code={code} />;
  return (
    <main className="mx-auto mt-24 flex max-w-sm flex-col items-center gap-3 px-4 text-center">
      <p>That isn't a room code. Codes are 3 to 32 lowercase letters, numbers or dashes.</p>
      <Link href="/" className="underline underline-offset-2">Back home</Link>
    </main>
  );
}

function Root() {
  const signedIn = useAccount((s) => s.status === "signedIn");
  useEffect(() => {
    if (signedIn) loadDecks().catch((error: unknown) => console.error("Couldn't load decks", error));
    else clearDecks();
  }, [signedIn]);

  return (
    <>
      <Page />
      {publishableKey && (
        <Suspense fallback={null}>
          <ClerkLayer publishableKey={publishableKey} />
        </Suspense>
      )}
    </>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
