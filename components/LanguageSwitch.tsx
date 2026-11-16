"use client";

import { Segmented } from "@/components/Segmented";
import { useLocale, useT } from "@/components/LanguageProvider";
import type { Locale } from "@/lib/i18n";

/**
 * A small EN | DE switch for the pages people see before they sign in (sign-in, "not on the
 * staff list"), where Settings can't be reached yet. The choice is remembered in a cookie and
 * saved on their profile after they sign in.
 */
export function LanguageSwitch() {
  const t = useT();
  const { locale, setLocale } = useLocale();
  return (
    <Segmented<Locale>
      label={t("Language")}
      options={[
        { value: "en", label: "EN" },
        { value: "de", label: "DE" },
      ]}
      value={locale}
      onChange={setLocale}
    />
  );
}
