import type { Metadata } from "next";
import { ClerkLoaded, ClerkLoading, SignIn } from "@clerk/nextjs";
import { BrandBar } from "@/components/BrandBar";
import { LanguageSwitch } from "@/components/LanguageSwitch";
import { getServerT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerT();
  return { title: t("Sign in") };
}

// Clerk's sign-in form. The [[...sign-in]] folder lets Clerk use sub-steps like /sign-in/factor-one.
// After sign-in, Clerk sends the user back to ?redirect_url (e.g. the /tap link), otherwise to "/".
//
// Workers usually land here from their very first sticker tap, so the page says why, and the
// Clerk form is enlarged for one-handed use at the door (bigger text, inputs and code boxes).

// Clerk's own styles win over plain utility classes, so these use Tailwind's "!" (important);
// Clerk also caps field height (max-height 36px), hence max-h-none.
const appearance = {
  // Clerk's box in the hotel style: square corners, ink buttons, paper panel.
  variables: {
    borderRadius: "0",
    colorPrimary: "#141414",
    colorBackground: "#faf9f6",
    fontFamily: "var(--font-sans)",
  },
  elements: {
    // No floating card (print style, section 8): the form sits on the page between two thin
    // lines, and Clerk's footer ("Secured by Clerk", dev label) loses its grey panel.
    rootBox: "w-full!",
    cardBox: "w-full! max-w-none! shadow-none! border-0! border-y! border-border! rounded-none!",
    card: "w-full! bg-transparent! shadow-none! border-0! px-0! py-5!",
    footer: "bg-none! bg-transparent! px-0!",
    // Flat black button: no gradient, no shadow, no arrow.
    formButtonPrimary:
      "h-12! max-h-none! text-lg! bg-foreground! bg-none! shadow-none! hover:bg-foreground/85! after:hidden! before:hidden!",
    buttonArrowIcon: "hidden!",
    // Our own heading and text say what to do; Clerk's "Welcome back!" is wrong for a
    // first-time worker, so its card title and subtitle are hidden.
    headerTitle: "hidden!",
    headerSubtitle: "hidden!",
    formFieldLabel: "text-base!",
    formFieldInput: "h-12! max-h-none! text-lg!",
    otpCodeFieldInput: "h-14! max-h-none! w-11! text-2xl!",
    identityPreviewText: "text-base!",
    formResendCodeLink: "text-base!",
    footerActionText: "text-base!",
    footerActionLink: "text-base!",
  },
};

export default async function SignInPage({
  searchParams,
}: PageProps<"/sign-in/[[...sign-in]]">) {
  const { t } = await getServerT();
  // Came from a sticker? (proxy.ts and /not-registered send redirect_url=…/tap?t=…)
  const { redirect_url } = await searchParams;
  const fromTap =
    typeof redirect_url === "string" && redirect_url.includes("/tap");
  return (
    <>
      <BrandBar>
        <LanguageSwitch />
      </BrandBar>
      {/* Left-aligned like the tap receipt and My shifts; one narrow column, centred on wide screens. */}
      <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-5 p-5">
        <div className="flex flex-col gap-2">
          <h1 className="text-4xl font-bold tracking-tight">{t("Sign in")}</h1>
          {fromTap && (
            <p className="border-l-4 border-brand bg-card p-3 text-lg font-semibold">
              {t("Your tap will count as soon as you've signed in.")}
            </p>
          )}
          <p className="text-lg">
            {t(
              "Sign in once with the email address your manager added. After that, tapping the sticker is enough.",
            )}
          </p>
          <p className="text-base text-muted-foreground">
            {t("You'll get a 6-digit code by email. No password needed.")}
          </p>
        </div>
        <ClerkLoading>
          <p role="status" className="py-10 text-xl">
            {t("Loading…")}
          </p>
        </ClerkLoading>
        <ClerkLoaded>
          <SignIn appearance={appearance} />
        </ClerkLoaded>
      </main>
    </>
  );
}
