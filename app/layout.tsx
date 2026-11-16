import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { ClerkProvider } from "@clerk/nextjs";
import { cookies, headers } from "next/headers";
import { ConvexClientProvider } from "@/components/ConvexClientProvider";
import { LanguageProvider } from "@/components/LanguageProvider";
import { LOCALE_COOKIE, isLocale, pickLocale } from "@/lib/i18n";
import { Toaster } from "@/components/ui/sonner";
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
  // Each page sets its own title ("Schedule · HR-Tappa"), so open browser tabs can be told apart.
  title: { default: "HR-Tappa", template: "%s · HR-Tappa" },
  description: "Clock in and out with a tap, see your hours and the schedule.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // The language: the saved cookie, else the browser's own (so German phones start in German).
  const saved = (await cookies()).get(LOCALE_COOKIE)?.value;
  const locale = pickLocale(saved, (await headers()).get("accept-language"));
  return (
    <html
      lang={locale}
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        {/* Signed-out users go to our own /sign-in page; after signing out they land there too. */}
        <ClerkProvider signInUrl="/sign-in" afterSignOutUrl="/sign-in">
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
