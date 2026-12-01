import { Component, lazy, StrictMode, Suspense, useEffect, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { parseRoomCode } from "../shared/protocol.ts";
import { CLERK_RELOAD_KEY, useAccount } from "./account.ts";
import { clearDecks, loadDecks } from "./decks.ts";
import { Home } from "./Home.tsx";
import { RecordPage } from "./Record.tsx";
import { Room } from "./room/Room.tsx";
import { navigate, usePath } from "./router.ts";
import { apply, useTheme } from "./theme.ts";
import { Link } from "./ui.tsx";
import "./index.css";

apply(useTheme.getState().theme);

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

/** "/" is home, "/<code>" a room (lowercased) and "/<code>/record" its history; anything else is not found. */
function Page() {
  const slug = slugOf(usePath());
  const [head = "", page, ...rest] = slug.split("/");
  const code = head ? parseRoomCode(head) : null;
  const record = page === "record" && rest.length === 0;
  useEffect(() => {
    if (code && code !== head) navigate(`/${code}${record ? "/record" : ""}`, true);
  }, [code, head, record]);

  if (!slug) return <Home />;
  if (code && record) return <RecordPage key={code} code={code} />;
  if (code && page === undefined) return <Room key={code} code={code} />;
  return (
    <main className="mx-auto mt-24 flex max-w-sm flex-col items-center gap-3 px-4 text-center">
      <p>That isn't a room code. Codes are 3 to 32 lowercase letters, numbers or dashes.</p>
      <Link href="/" className="underline underline-offset-2">Back home</Link>
    </main>
  );
}

/**
 * Clerk loads on its own, so if its script can't (a tab left open across a deploy, a blocked request)
 * only accounts go. The first failure reloads once, which picks up the new version; after that the
 * app carries on with everyone as a guest instead of going blank.
 */
class ClerkBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch(error: unknown) {
    console.error("Accounts failed to load", error);
    if (!sessionStorage.getItem(CLERK_RELOAD_KEY)) {
      sessionStorage.setItem(CLERK_RELOAD_KEY, "1");
      location.reload();
      return;
    }
    useAccount.setState({ status: "off" });
  }
  override render() {
    return this.state.failed ? null : this.props.children;
  }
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
        <ClerkBoundary>
          <Suspense fallback={null}>
            <ClerkLayer publishableKey={publishableKey} />
          </Suspense>
        </ClerkBoundary>
      )}
    </>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
