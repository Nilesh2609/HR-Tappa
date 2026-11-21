import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { ClerkProvider } from "@clerk/nextjs";
import { cookies } from "next/headers";
import { ConvexClientProvider } from "@/components/ConvexClientProvider";
import { LanguageProvider } from "@/components/LanguageProvider";
import { LOCALE_COOKIE, isLocale, pickLocale } from "@/lib/i18n";
import { Toaster } from "@/components/ui/sonner";
import { clerkGerman } from "@/lib/clerkGerman";
import "./globals.css";

// shadcn's globals.css reads the body font from --font-sans.
const geistSans = Geist({
  variable: "--font-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  // Each page sets its own title ("Schedule · Hotel Rennschuh"), so open browser tabs can be told apart.
  title: { default: "Hotel Rennschuh", template: "%s · Hotel Rennschuh" },
  description: "Clock in and out with a tap, see your hours and the schedule.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // The language: the saved cookie, else the browser's own (so German phones start in German).
  const saved = (await cookies()).get(LOCALE_COOKIE)?.value;
  const locale = pickLocale(saved);
  return (
    <html
      lang={locale}
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        {/* Signed-out users go to our own /sign-in page; after signing out they land there too. */}
        {/* Clerk's own form text follows the language too (German wording in lib/clerkGerman.ts). */}
        <ClerkProvider
          signInUrl="/sign-in"
          afterSignOutUrl="/sign-in"
          localization={locale === "de" ? clerkGerman : undefined}
        >
          <ConvexClientProvider>
            <LanguageProvider initial={locale} explicit={isLocale(saved)}>
              {children}
            </LanguageProvider>
          </ConvexClientProvider>
        </ClerkProvider>
        <Toaster />
      </body>
    </html>
  );
}
