import type { Metadata } from "next";
import { Fragment } from "react";
import { currentUser } from "@clerk/nextjs/server";
import { BrandBar } from "@/components/BrandBar";
import { LanguageSwitch } from "@/components/LanguageSwitch";
import { SignOutLink } from "@/components/SignOutLink";
import { richParts } from "@/lib/i18n";
import { getServerT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerT();
  return { title: t("Not registered") };
}

// Public page. "/" and RoleGate send people here when their email isn't on the staff list,
// or with ?reason=deactivated when their account was switched off. RoleGate adds ?next=
// (e.g. the sticker link), so signing in again with another email returns to that tap.
export default async function NotRegisteredPage({
  searchParams,
}: PageProps<"/not-registered">) {
  const { t } = await getServerT();
  const { reason, next } = await searchParams;
  const deactivated = reason === "deactivated";

  // The email they signed in with: a typo (theirs or the manager's) is the usual cause.
  const user = await currentUser();
  const email = user?.primaryEmailAddress?.emailAddress;

  // Only our own pages ("/tap?t=…"), never another site: browsers read "//evil.example" and
  // "/\evil.example" as another host, and drop tabs/newlines first ("/\t/evil…" → "//evil…"),
  // so: one "/" then a character that isn't "/" or "\", and no "\", spaces or control characters.
  const back =
    typeof next === "string" &&
    /^\/[^/\\]/.test(next) &&
    !/[\\\u0000- \u007f]/.test(next)
      ? next
      : null;
  const signInAgain = back
    ? `/sign-in?redirect_url=${encodeURIComponent(back)}`
    : "/sign-in";

  return (
    <>
      <BrandBar>
        <LanguageSwitch />
      </BrandBar>
      <main className="flex flex-1 flex-col items-center justify-center gap-6 p-6 text-center">
        <h1 className="text-3xl font-bold tracking-tight">
          {deactivated
            ? t("Your account is switched off")
            : t("You're not on the staff list")}
        </h1>
        {email && (
          <p className="max-w-sm text-lg">
            {richParts(t("You signed in as <b>{email}</b>.", { email })).map(
              (part, i) =>
                part.tag === "b" ? (
                  <strong key={i} className="break-all">
                    {part.text}
                  </strong>
                ) : (
                  <Fragment key={i}>{part.text}</Fragment>
                ),
            )}
          </p>
        )}
        <p className="max-w-sm text-lg">
          {deactivated
            ? t(
                "You can't clock in with this account any more. If this is a mistake, talk to your manager.",
              )
            : email
              ? t(
                  "This email isn't on the staff list. Show this screen to your manager, or sign in with a different email.",
                )
              : t(
                  "Ask your manager to add you. Use the same email address they add.",
                )}
        </p>
        {back?.startsWith("/tap") && (
          <p className="max-w-sm text-base text-muted-foreground">
            {t(
              "Your tap was not recorded. Sign in with the right email and you'll come straight back to it.",
            )}
          </p>
        )}
        <SignOutLink
          label={t("Sign in with a different email")}
          redirectUrl={signInAgain}
        />
      </main>
    </>
  );
}
