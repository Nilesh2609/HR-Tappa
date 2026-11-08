"use client";

// LOCAL SCREENSHOTS ONLY. Stands in for `@clerk/nextjs` when NEXT_PUBLIC_LOCAL_AUTH=1
// (see next.config.ts and scripts/screenshots.mjs). Never part of the live build.
// "Signed in" = a test token in localStorage, signed by the screenshot script's own key and
// trusted only by the local Convex backend (its CLERK_JWT_ISSUER_DOMAIN points at the script).

import { useRouter } from "next/navigation";
import {
  cloneElement,
  isValidElement,
  useMemo,
  useSyncExternalStore,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
} from "react";

export const LOCAL_TOKEN_KEY = "hr-tappa-local-token";

function readToken(): string | null {
  try {
    return window.localStorage.getItem(LOCAL_TOKEN_KEY);
  } catch {
    return null;
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}

export function useAuth() {
  // undefined on the server, string | null in the browser.
  const token = useSyncExternalStore<string | null | undefined>(
    subscribe,
    readToken,
    () => undefined,
  );
  return useMemo(
    () => ({
      isLoaded: token !== undefined,
      isSignedIn: token !== undefined ? token !== null : undefined,
      sessionId: token ?? null,
      orgId: null,
      orgRole: null,
      sessionClaims: undefined,
      getToken: async () => readToken(),
    }),
    [token],
  );
}

export function ClerkProvider({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

export function ClerkLoaded({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

export function ClerkLoading() {
  return null;
}

export function SignIn() {
  return (
    <p className="max-w-sm border p-4 text-center">
      Local screenshot mode: sign-in is done by the screenshot script.
    </p>
  );
}

type Clickable = ReactElement<{ onClick?: (e: MouseEvent) => void }>;

export function SignOutButton({ children }: { children?: ReactNode }) {
  const router = useRouter();
  const signOut = () => {
    try {
      window.localStorage.removeItem(LOCAL_TOKEN_KEY);
    } catch {
      // Ignore: storage blocked means we weren't signed in anyway.
    }
    window.dispatchEvent(new Event("storage")); // tell useAuth the token is gone
    router.push("/sign-in");
  };
  if (isValidElement(children)) {
    return cloneElement(children as Clickable, { onClick: signOut });
  }
  return (
    <button type="button" onClick={signOut}>
      Sign out
    </button>
  );
}
