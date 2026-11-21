import type { ComponentProps } from "react";
import type { ClerkProvider } from "@clerk/nextjs";

type ClerkLocalization = NonNullable<ComponentProps<typeof ClerkProvider>["localization"]>;

/**
 * German wording for Clerk's own sign-in form (formal "Sie"), passed to ClerkProvider when the
 * language is German (Nilesh 2026-11-21). Clerk accepts its texts as a plain object, so no
 * `@clerk/localizations` dependency is needed. Only what our email-code sign-in can show is here;
 * anything missing falls back to Clerk's English. Our own page text (lib/i18n) stays separate.
 */
export const clerkGerman: ClerkLocalization = {
  locale: "de-DE",
  formFieldLabel__emailAddress: "E-Mail-Adresse",
  formFieldInputPlaceholder__emailAddress: "Ihre E-Mail-Adresse",
  formButtonPrimary: "Weiter",
  formButtonPrimary__verify: "Bestätigen",
  backButton: "Zurück",
  footerActionLink__useAnotherMethod: "Andere Methode verwenden",
  signIn: {
    start: {
      title: "Anmelden",
      subtitle: "weiter zu {{applicationName}}",
      actionText: "Noch kein Konto?",
      actionLink: "Registrieren",
    },
    emailCode: {
      title: "Prüfen Sie Ihre E-Mails",
      subtitle: "weiter zu {{applicationName}}",
      formTitle: "Bestätigungscode",
      resendButton: "Keinen Code erhalten? Erneut senden",
    },
    alternativeMethods: {
      title: "Andere Methode verwenden",
      subtitle: "Probleme? Sie können eine dieser Methoden zum Anmelden verwenden.",
      actionText: "Keine davon passt?",
      actionLink: "Hilfe",
      blockButton__emailCode: "Code per E-Mail an {{identifier}} senden",
      getHelp: {
        title: "Hilfe",
        content:
          "Wenn Sie sich nicht anmelden können, fragen Sie Ihre Leitung oder die Admins.",
        blockButton__emailSupport: "E-Mail an den Support",
      },
    },
  },
  signUp: {
    start: {
      title: "Konto erstellen",
      subtitle: "weiter zu {{applicationName}}",
      actionText: "Schon ein Konto?",
      actionLink: "Anmelden",
    },
    emailCode: {
      title: "Bestätigen Sie Ihre E-Mail-Adresse",
      subtitle: "Geben Sie den Code ein, den wir an Ihre E-Mail-Adresse gesendet haben",
      formTitle: "Bestätigungscode",
      formSubtitle: "Geben Sie den Code ein, den wir an Ihre E-Mail-Adresse gesendet haben",
      resendButton: "Keinen Code erhalten? Erneut senden",
    },
  },
  unstable__errors: {
    form_identifier_not_found: "Zu dieser E-Mail-Adresse gibt es kein Konto.",
    form_code_incorrect: "Der Code ist falsch. Bitte prüfen Sie ihn noch einmal.",
    form_param_format_invalid__email_address:
      "Bitte geben Sie eine gültige E-Mail-Adresse ein.",
    form_param_nil: "Bitte füllen Sie dieses Feld aus.",
    form_identifier_exists__email_address: "Diese E-Mail-Adresse ist schon vergeben.",
    not_allowed_access: "Diese E-Mail-Adresse darf sich nicht anmelden.",
  },
};
