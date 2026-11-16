"use client";

import { useQuery } from "convex/react";
import { Settings as SettingsIcon } from "lucide-react";
import Link from "next/link";
import { api } from "@/convex/_generated/api";
import { BrandBar } from "@/components/BrandBar";
import { useInAdminShell } from "@/components/admin/AdminShell";
import { LoadingBlocks } from "@/components/LoadingBlocks";
import { RoleGate } from "@/components/RoleGate";
import { Segmented } from "@/components/Segmented";
import { SignOutLink } from "@/components/SignOutLink";
import { useLocale, useT } from "@/components/LanguageProvider";
import { LOCALES, LOCALE_NAMES } from "@/lib/i18n";

// Settings for everyone who signs in (workers, managers, admins). Today: the language and the
// account details; more settings can be added as sections below.
export default function SettingsPage() {
  return (
    <RoleGate role="employee">
      <Settings />
    </RoleGate>
  );
}

function Settings() {
  const t = useT();
  const { locale, setLocale } = useLocale();
  const me = useQuery(api.employees.me);
  const inShell = useInAdminShell();

  if (me == null) return <LoadingBlocks rows={3} />;

  // Way back to the person's own start page.
  const back =
    me.role === "admin"
      ? { href: "/admin", label: t("Dashboard") }
      : me.role === "manager"
        ? { href: "/schedule", label: t("Schedule") }
        : { href: "/me", label: t("My hours") };
  const roleName = {
    admin: t("Admin"),
    manager: t("Manager"),
    worker: t("Worker"),
  }[me.role];

  return (
    <>
      {!inShell && (
      <BrandBar href={back.href}>
        <Link
          href={back.href}
          className="label-mono inline-flex h-11 items-center px-2 text-sm whitespace-nowrap underline underline-offset-4 hover:text-brand"
        >
          {back.label}
        </Link>
      </BrandBar>
      )}
      <header className="border-b border-foreground bg-page-head">
        <div className="mx-auto flex w-full max-w-md items-center gap-3 px-4 pt-4 pb-3 md:max-w-2xl md:px-6 md:pt-6 md:pb-5">
          <SettingsIcon aria-hidden className="size-7 shrink-0" />
          <div className="flex min-w-0 flex-col gap-1">
            <h1 className="text-3xl font-bold tracking-tight">{t("Settings")}</h1>
            <p className="text-sm text-muted-foreground">
              {t("Your language and your account.")}
            </p>
          </div>
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-8 p-4 md:max-w-2xl md:p-6">
        <section
          aria-labelledby="language-heading"
          className="flex flex-col gap-3 border-t border-foreground pt-3"
        >
          <h2 id="language-heading" className="label-mono text-sm font-bold">
            {t("Language")}
          </h2>
          <Segmented
            label={t("Language")}
            options={LOCALES.map((l) => ({ value: l, label: LOCALE_NAMES[l] }))}
            value={locale}
            onChange={setLocale}
          />
          <p className="text-sm text-muted-foreground">
            {t(
              "Saved to your account, so it is the same on every phone and computer you sign in on.",
            )}
          </p>
        </section>

        <section
          aria-labelledby="account-heading"
          className="flex flex-col gap-3 border-t border-foreground pt-3"
        >
          <h2 id="account-heading" className="label-mono text-sm font-bold">
            {t("Your account")}
          </h2>
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-base">
            <dt className="label-mono self-center text-xs text-muted-foreground">
              {t("Name")}
            </dt>
            <dd className="font-semibold">{me.name}</dd>
            <dt className="label-mono self-center text-xs text-muted-foreground">
              {t("Email")}
            </dt>
            <dd className="font-semibold break-all">{me.email}</dd>
            <dt className="label-mono self-center text-xs text-muted-foreground">
              {t("Role")}
            </dt>
            <dd className="font-semibold">{roleName}</dd>
          </dl>
          <p className="text-sm text-muted-foreground">
            {t("To change your name or email, ask the owner.")}
          </p>
        </section>

        <section className="flex flex-col gap-3 border-t border-foreground pt-3">
          <div>
            <SignOutLink />
          </div>
        </section>
      </main>
    </>
  );
}
