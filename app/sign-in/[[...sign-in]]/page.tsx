import { SignIn } from "@clerk/nextjs";

// Clerk's sign-in form. The [[...sign-in]] folder lets Clerk use sub-steps like /sign-in/factor-one.
// After sign-in, Clerk sends the user back to ?redirect_url (e.g. the /tap link), otherwise to "/".
export default function SignInPage() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 p-6">
      <h1 className="text-4xl font-bold tracking-tight">HR-Tappa</h1>
      <SignIn />
    </main>
  );
}
