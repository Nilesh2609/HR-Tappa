"use client";

import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { useRouter } from "next/navigation";
import {
  createContext,
  Fragment,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { api } from "@/convex/_generated/api";
import {
  LOCALE_COOKIE,
  richParts,
  translate,
  translateMessage,
  translatePlural,
  type Locale,
  type Params,
} from "@/lib/i18n";

/** How a <tag>…</tag> in a text is drawn, e.g. { b: (c) => <strong>{c}</strong> }. */
type Tags = Record<string, (children: ReactNode) => ReactNode>;

export type T = {
  (text: string, params?: Params): string;
  /** "1 shift" / "{n} shifts": picks by the number, then translates. {n} is filled in. */
  plural(count: number, one: string, other: string, params?: Params): string;
  /** A text with <b>…</b> parts, as React nodes. */
  rich(text: string, tags: Tags, params?: Params): ReactNode;
  /** A finished English sentence from the server, translated when we know it. */
  message(text: string): string;
  locale: Locale;
};

type Ctx = { locale: Locale; setLocale: (next: Locale) => void };
const LanguageContext = createContext<Ctx>({ locale: "en", setLocale: () => {} });

function writeCookie(locale: Locale) {
  try {
    document.cookie = `${LOCALE_COOKIE}=${locale}; path=/; max-age=31536000; samesite=lax`;
  } catch {
    // cookies blocked: the language still works until the page is reloaded
  }
}

/**
 * Holds the language for the whole app. The server picks the first one (cookie, else the
 * browser's language) so there's no flash of English. Once someone is signed in, their saved
 * language (Settings) wins and follows them to every phone; the cookie covers the pages
 * before sign-in (sign-in, "not registered") and is kept in step.
 */
export function LanguageProvider({
  initial,
  explicit,
  children,
}: {
  initial: Locale;
  explicit: boolean; // true when `initial` came from a saved cookie, not the browser's language
  children: ReactNode;
}) {
  const [locale, setLocaleState] = useState<Locale>(initial);
  const router = useRouter();
  const { isAuthenticated } = useConvexAuth();
  const me = useQuery(api.employees.me, isAuthenticated ? {} : "skip");
  const save = useMutation(api.employees.setMyLanguage);
  const applied = useRef<string | undefined>(undefined);

  // Their saved language wins (once per change, so a click in Settings isn't undone).
  const saved = me?.language;
  useEffect(() => {
    if (saved && saved !== applied.current) {
      applied.current = saved;
      setLocaleState(saved);
      writeCookie(saved);
    }
  }, [saved]);

  // Someone who picked a language before signing in keeps it: save it on their profile.
  useEffect(() => {
    if (me && !me.language && explicit && applied.current === undefined) {
      applied.current = locale;
      void save({ language: locale }).catch(() => {});
    }
  }, [me, explicit, locale, save]);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const setLocale = useCallback(
    (next: Locale) => {
      setLocaleState(next);
      writeCookie(next);
      applied.current = next;
      if (me) void save({ language: next }).catch(() => {});
      router.refresh(); // pages drawn on the server (sign-in, titles) pick up the new cookie
    },
    [me, save, router],
  );

  const value = useMemo(() => ({ locale, setLocale }), [locale, setLocale]);
  return (
    <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>
  );
}

/** The current language and a way to change it (Settings). */
export function useLocale() {
  return useContext(LanguageContext);
}

/** `const t = useT();` then `t("Clocked in")`, `t.plural(n, "{n} day", "{n} days")`. */
export function useT(): T {
  const { locale } = useContext(LanguageContext);
  return useMemo(
    () =>
      Object.assign(
        (text: string, params?: Params) => translate(locale, text, params),
        {
          plural: (count: number, one: string, other: string, params?: Params) =>
            translatePlural(locale, count, one, other, params),
          rich: (text: string, tags: Tags, params?: Params): ReactNode =>
            richParts(translate(locale, text, params)).map((part, i) => (
              <Fragment key={i}>
                {part.tag && tags[part.tag] ? tags[part.tag](part.text) : part.text}
              </Fragment>
            )),
          message: (text: string) => translateMessage(locale, text),
          locale,
        },
      ),
    [locale],
  );
}
