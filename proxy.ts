import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

// Next 16 renamed middleware.ts to proxy.ts. It runs before every page request.
// Signed-out visitors to any non-public page are sent to /sign-in with a redirect_url,
// so a worker tapping /tap?t=… returns to that exact URL after signing in.
// This only guards pages; the real data protection is the auth check in every Convex function.

const isPublicRoute = createRouteMatcher(["/sign-in(.*)", "/not-registered"]);

export default clerkMiddleware(
  async (auth, req) => {
    if (!isPublicRoute(req)) await auth.protect();
  },
  { signInUrl: "/sign-in" },
);

export const config = {
  matcher: [
    // Skip Next internals and static files, unless found in search params (Clerk's default).
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
