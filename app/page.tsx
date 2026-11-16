"use client";

import { useConvexAuth, useMutation } from "convex/react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api } from "@/convex/_generated/api";
import { SignOutLink } from "@/components/SignOutLink";
import { useT } from "@/components/LanguageProvider";

// Home: links the Clerk account to an employee (linkMe), then redirects by role.
// proxy.ts already sent signed-out visitors to /sign-in, so here we just wait for Convex
// to receive the sign-in token before calling linkMe.
export default function Home() {
  const t = useT();
  const { isLoading, isAuthenticated } = useConvexAuth();
  const linkMe = useMutation(api.employees.linkMe);
  const router = useRouter();
  const [failed, setFailed] = useState(false);
  const started = useRef(false); // React may run effects twice in dev; link only once.

  useEffect(() => {
    if (isLoading || !isAuthenticated || started.current) return;
    started.current = true;
    linkMe()
      .then((result) => {
        if (result.status === "ok") {
          // Admin (owner) → dashboard, manager → schedule, worker → own hours.
          router.replace(
            result.role === "admin"
              ? "/admin"
              : result.role === "manager"
                ? "/schedule"
                : "/me",
          );
        } else if (result.status === "deactivated") {
          router.replace("/not-registered?reason=deactivated");
        } else {
          router.replace("/not-registered");
        }
      })
      .catch(() => setFailed(true));
  }, [isLoading, isAuthenticated, linkMe, router]);

  // Clerk says signed in (proxy.ts let us through) but Convex rejected the token:
  // usually CLERK_JWT_ISSUER_DOMAIN is missing or wrong in the Convex dashboard.
  if (failed || (!isLoading && !isAuthenticated)) {
    return (
      <main className="flex flex-1 flex-col items-center justify-center gap-6 p-6 text-center">
        <h1 className="text-3xl font-bold">{t("Something went wrong")}</h1>
        <p className="text-lg">
          {t("Check your internet connection and try again.")}
        </p>
        <SignOutLink />
      </main>
    );
  }

  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
      <span
        aria-hidden
        className="flex size-16 items-center justify-center bg-brand text-2xl font-bold text-brand-foreground"
      >
        HR
      </span>
      <h1 className="text-center text-4xl font-bold tracking-tight">
        Hotel Rennschuh
      </h1>
      <p role="status" className="label-mono text-base">
        {t("Loading…")}
      </p>
    </main>
  );
}
