import type { Metadata } from "next";
import { BrandBar } from "@/components/BrandBar";
import { SignOutLink } from "@/components/SignOutLink";

export const metadata: Metadata = { title: "Not registered" };

// Public page. "/" sends people here when their email isn't on the employee list,
// or with ?reason=deactivated when their account was switched off.
export default async function NotRegisteredPage({
  searchParams,
}: PageProps<"/not-registered">) {
  const { reason } = await searchParams;
  const deactivated = reason === "deactivated";

  return (
    <>
      <BrandBar />
      <main className="flex flex-1 flex-col items-center justify-center gap-6 p-6 text-center">
        <h1 className="text-3xl font-bold tracking-tight">
          {deactivated
            ? "Your account is deactivated"
            : "You're not registered yet"}
        </h1>
        <p className="max-w-sm text-lg">
          {deactivated
            ? "Your account was switched off. If this is a mistake, talk to your manager."
            : "Ask your manager to add you. Use the same email address they add."}
        </p>
        <SignOutLink label="Sign in with a different email" />
      </main>
    </>
  );
}
