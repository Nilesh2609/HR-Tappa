import { cookies } from "next/headers";
import {
  LOCALE_COOKIE,
  pickLocale,
  translate,
  type Locale,
  type Params,
  type Translate,
} from "./index";

/**
 * The language for server-rendered pages: the saved cookie, else German (the default).
 * (Reading cookies makes the page dynamic, which these pages already are.)
 */
export async function getServerLocale(): Promise<Locale> {
  return pickLocale((await cookies()).get(LOCALE_COOKIE)?.value);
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
