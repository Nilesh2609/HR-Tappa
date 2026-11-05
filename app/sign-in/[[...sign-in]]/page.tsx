import { SignIn } from "@clerk/nextjs";
import { BrandBar } from "@/components/BrandBar";

// Clerk's sign-in form. The [[...sign-in]] folder lets Clerk use sub-steps like /sign-in/factor-one.
// After sign-in, Clerk sends the user back to ?redirect_url (e.g. the /tap link), otherwise to "/".
export default function SignInPage() {
  return (
    <>
      <BrandBar />
      <main className="flex flex-1 flex-col items-center justify-center gap-6 p-6">
        <h1 className="text-4xl font-bold tracking-tight">Sign in</h1>
        {/* Clerk's box in the hotel style: square corners, ink buttons, paper panel. */}
        <SignIn
          appearance={{
            variables: {
              borderRadius: "0",
              colorPrimary: "#141414",
              colorBackground: "#faf9f6",
              fontFamily: "var(--font-sans)",
            },
          }}
        />
      </main>
    </>
  );
}
