import type { AuthConfig } from "convex/server";

// Tells Convex to trust sign-in tokens issued by our Clerk app.
// CLERK_JWT_ISSUER_DOMAIN is set in the Convex dashboard (Settings → Environment Variables),
// e.g. https://your-app.clerk.accounts.dev
//
// LOCAL_AUTH_JWKS is only ever set on a throwaway local backend started by
// `scripts/screenshots.mjs` (it signs its own test tokens). It is never set on the live or dev
// cloud deployments, so there this file gives exactly the Clerk provider below.
const localJwks = process.env.LOCAL_AUTH_JWKS;

export default {
  providers: localJwks
    ? [
        {
          type: "customJwt",
          issuer: "https://hr-tappa.local",
          jwks: localJwks,
          algorithm: "RS256",
          applicationID: "convex",
        },
      ]
    : [
        {
          domain: process.env.CLERK_JWT_ISSUER_DOMAIN!,
          applicationID: "convex",
        },
      ],
} satisfies AuthConfig;
