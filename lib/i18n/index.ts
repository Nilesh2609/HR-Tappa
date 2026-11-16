// Translations without a library (agreed 2026-11-15: English + German, formal "Sie").
//
// The English text IS the key: screens write t("Clocked in") and German is looked up in
// `de.ts`. A text with no German entry simply shows in English, so nothing breaks half-way.
// Placeholders are written {name}; the same words must appear in the German text.
// `lib/i18n/index.test.ts` checks that every text used in a translated file has a German entry.

import { de } from "./de";

export type Locale = "en" | "de";
export const LOCALES: readonly Locale[] = ["en", "de"];
export const LOCALE_COOKIE = "hr-tappa-lang";
export const LOCALE_NAMES: Record<Locale, string> = {
  en: "English",
  de: "Deutsch",
};

export type Params = Record<string, string | number>;
/** A translate function. It may carry the language it translates to (`useT()` does). */
export type Translate = {
  (text: string, params?: Params): string;
  locale?: Locale;
};

export function isLocale(value: unknown): value is Locale {
  return value === "en" || value === "de";
}

/**
 * Should someone who never chose a language get the one their phone or browser asks for?
 * Off (2026-11-16): everyone starts in English, as before, and German is chosen on the sign-in
 * page or in Settings. Switch on once every screen is translated, so German phones start in
 * German by themselves.
 */
export const FOLLOW_BROWSER_LANGUAGE = false;

/**
 * The language to start with: the saved choice, else (when FOLLOW_BROWSER_LANGUAGE is on) the
 * first language the browser asks for that we have (Accept-Language), else English.
 */
export function pickLocale(
  saved: string | null | undefined,
  acceptLanguage?: string | null,
  followBrowser: boolean = FOLLOW_BROWSER_LANGUAGE,
): Locale {
  if (isLocale(saved)) return saved;
  if (!followBrowser) return "en";
  for (const part of (acceptLanguage ?? "").split(",")) {
    const primary = part.split(";")[0].trim().toLowerCase().split("-")[0];
    if (isLocale(primary)) return primary;
  }
  return "en";
}

/** Replaces {name} with the matching value; unknown placeholders stay as they are. */
export function fill(template: string, params?: Params): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (whole, key: string) =>
    Object.hasOwn(params, key) ? String(params[key]) : whole,
  );
}

function german(text: string): string | undefined {
  return Object.hasOwn(de, text) ? de[text] : undefined;
}

export function translate(locale: Locale, text: string, params?: Params): string {
  const raw = locale === "de" ? (german(text) ?? text) : text;
  return fill(raw, params);
}

/** German and English both use "one" for exactly 1 and "other" for everything else. */
export function translatePlural(
  locale: Locale,
  count: number,
  one: string,
  other: string,
  params?: Params,
): string {
  return translate(locale, count === 1 ? one : other, { n: count, ...params });
}

// ---- Runtime text (e.g. messages the server sends, already in English) ----

type Template = { pattern: RegExp; names: string[]; value: string };
let templates: Template[] | null = null;

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function germanTemplates(): Template[] {
  if (templates) return templates;
  templates = Object.entries(de)
    .filter(([key]) => /\{\w+\}/.test(key))
    .map(([key, value]) => {
      const names: string[] = [];
      const source = key
        .split(/(\{\w+\})/)
        .map((piece) => {
          const m = /^\{(\w+)\}$/.exec(piece);
          if (!m) return escapeRegExp(piece);
          names.push(m[1]);
          return "([\\s\\S]+?)";
        })
        .join("");
      return { pattern: new RegExp(`^${source}$`), names, value };
    });
  return templates;
}

/**
 * Translates a finished English sentence that has real values in it, such as a server error
 * ("Test Worker already uses this email"): first an exact match, then a match against the
 * German entries that have {placeholders}. Unknown text comes back unchanged.
 */
export function translateMessage(locale: Locale, message: string): string {
  if (locale !== "de") return message;
  const exact = german(message);
  if (exact !== undefined) return exact;
  for (const t of germanTemplates()) {
    const m = t.pattern.exec(message);
    if (m)
      return fill(
        t.value,
        Object.fromEntries(t.names.map((name, i) => [name, m[i + 1]])),
      );
  }
  return message;
}

// ---- Small rich text: <b>bold</b> inside a sentence ----

export type RichPart = { tag?: string; text: string };

/** Splits "Your tap was <b>not</b> saved" into plain and tagged parts (no nesting). */
export function richParts(template: string): RichPart[] {
  const parts: RichPart[] = [];
  const re = /<(\w+)>([\s\S]*?)<\/\1>/g;
  let last = 0;
  for (let m = re.exec(template); m; m = re.exec(template)) {
    if (m.index > last) parts.push({ text: template.slice(last, m.index) });
    parts.push({ tag: m[1], text: m[2] });
    last = m.index + m[0].length;
  }
  if (last < template.length) parts.push({ text: template.slice(last) });
  return parts;
}

/** English passes text through unchanged: for shared helpers that default to English. */
export const english: Translate = Object.assign(
  (text: string, params?: Params) => fill(text, params),
  { locale: "en" as Locale },
);
