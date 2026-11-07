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
