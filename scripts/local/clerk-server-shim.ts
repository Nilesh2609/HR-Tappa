// LOCAL SCREENSHOTS ONLY. Stands in for `@clerk/nextjs/server` when NEXT_PUBLIC_LOCAL_AUTH=1
// (see next.config.ts). The page guard lets every request through; Convex still checks the
// test token on every call, exactly like it checks Clerk's token on the live site.

import { NextResponse, type NextRequest } from "next/server";

export function createRouteMatcher(patterns: string[]) {
  void patterns;
  return (req: NextRequest) => {
    void req;
    return false;
  };
}

type Handler = (
  auth: { protect: () => Promise<void> },
  req: NextRequest,
) => unknown;

export function clerkMiddleware(handler?: Handler, options?: object) {
  void handler;
  void options;
  return () => NextResponse.next();
}

/**
 * The signed-in person for server pages (e.g. /not-registered shows their email). Local mode
 * keeps the test token in localStorage, which the server can't read, so the screenshot script
 * also puts it in a cookie. Display only: the payload is read, not verified (Convex verifies).
 */
export async function currentUser() {
  const { cookies } = await import("next/headers");
  const token = (await cookies()).get("hr-tappa-local-token")?.value;
  if (!token) return null;
  try {
    const payload = JSON.parse(
      Buffer.from(token.split(".")[1] ?? "", "base64url").toString("utf8"),
    ) as { email?: string; name?: string };
    if (!payload.email) return null;
    return {
      fullName: payload.name ?? null,
      primaryEmailAddress: { emailAddress: payload.email },
    };
  } catch {
    return null;
  }
}
