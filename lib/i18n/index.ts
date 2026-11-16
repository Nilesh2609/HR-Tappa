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
 * The language everyone starts in (Nilesh, 2026-11-16): German. It stays German until a
 * person chooses English (sign-in page or Settings); that choice is saved on their profile and
 * on their phone, and from then on it is theirs. The phone's own language is not looked at.
 */
export const DEFAULT_LOCALE: Locale = "de";

/** The saved choice (cookie or profile), else the default German. */
export function pickLocale(saved: string | null | undefined): Locale {
  return isLocale(saved) ? saved : DEFAULT_LOCALE;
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
