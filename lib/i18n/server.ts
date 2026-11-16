import { cookies, headers } from "next/headers";
import {
  LOCALE_COOKIE,
  pickLocale,
  translate,
  type Locale,
  type Params,
  type Translate,
} from "./index";

/**
 * The language for server-rendered pages: the saved cookie, else the browser's language.
 * (Reading cookies makes the page dynamic, which these pages already are.)
 */
export async function getServerLocale(): Promise<Locale> {
  const [cookieStore, headerList] = await Promise.all([cookies(), headers()]);
  return pickLocale(
    cookieStore.get(LOCALE_COOKIE)?.value,
    headerList.get("accept-language"),
  );
}

/** A translate function for one server render: `const t = await getServerT()`. */
export async function getServerT() {
  const locale = await getServerLocale();
  const t: Translate = Object.assign(
    (text: string, params?: Params) => translate(locale, text, params),
    { locale },
  );
  return { locale, t };
}
