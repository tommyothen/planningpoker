import { verifyToken } from "@clerk/backend";

export interface Account {
  /** Clerk user id, e.g. "user_2abc…". */
  id: string;
  avatar: string | null;
}

const USER_ID = /^user_[A-Za-z0-9]{1,64}$/;

/**
 * Verifies a Clerk session token locally against CLERK_JWT_KEY (no network
 * call). Returns null for no token, a bad or expired one, or when accounts are
 * switched off, so callers simply treat the player as a guest.
 *
 * The avatar needs a custom session claim in Clerk:
 * `{ "avatar": "{{user.image_url}}" }`.
 */
export async function verifyAccount(env: Env, token: string | null | undefined): Promise<Account | null> {
  if (!env.CLERK_JWT_KEY || !token) return null;
  try {
    const claims = await verifyToken(token, { jwtKey: env.CLERK_JWT_KEY, authorizedParties: [env.APP_ORIGIN] });
    if (!USER_ID.test(claims.sub) || claims.sts === "pending") return null;
    return { id: claims.sub, avatar: clerkImage(claims.avatar) };
  } catch {
    return null;
  }
}

/** Only Clerk-hosted images, so a room never loads a URL from anywhere else. */
function clerkImage(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > 512) return null;
  try {
    const url = new URL(raw);
    return url.protocol === "https:" && url.hostname === "img.clerk.com" ? raw : null;
  } catch {
    return null;
  }
}

/** The token from an `Authorization: Bearer …` header. */
export function bearer(request: Request): string | null {
  const header = request.headers.get("Authorization") ?? "";
  return header.startsWith("Bearer ") ? header.slice(7) : null;
}
