"use client";

import { useQuery } from "convex/react";
import { Settings as SettingsIcon } from "lucide-react";
import Link from "next/link";
import { api } from "@/convex/_generated/api";
import { BrandBar } from "@/components/BrandBar";
import { NotificationBell } from "@/components/NotificationBell";
import { useInAdminShell } from "@/components/admin/AdminShell";
import { LoadingBlocks } from "@/components/LoadingBlocks";
import { RoleGate } from "@/components/RoleGate";
import { Segmented } from "@/components/Segmented";
import { PlaceTags } from "@/components/admin/StaffStatus";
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
        : { href: "/me", label: t("My shifts") };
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
        <NotificationBell />
      </BrandBar>
      )}
      <header className="border-b border-foreground bg-page-head">
        <div className="mx-auto flex w-full max-w-md items-center gap-3 px-4 pt-4 pb-3 md:max-w-2xl md:px-6 md:pt-6 md:pb-5">
          <SettingsIcon aria-hidden className="size-7 shrink-0" />
          <div className="flex min-w-0 flex-col gap-1">
            <h1 className="page-title">{t("Settings")}</h1>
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
          {/* Its own box, so the switch keeps its natural width like the other segmented tabs. */}
          <div className="w-fit">
            <Segmented
              label={t("Language")}
              options={LOCALES.map((l) => ({ value: l, label: LOCALE_NAMES[l] }))}
              value={locale}
              onChange={setLocale}
            />
          </div>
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
            {/* Workers don't see their role; it matters only to admins and managers. */}
            {me.role !== "worker" && (
              <>
                <dt className="label-mono self-center text-xs text-muted-foreground">
                  {t("Role")}
                </dt>
                <dd className="font-semibold">{roleName}</dd>
              </>
            )}
            {me.places.length > 0 && (
              <>
                <dt className="label-mono self-center text-xs text-muted-foreground">
                  {t("Works at")}
                </dt>
                <dd className="flex flex-wrap gap-1.5">
                  <PlaceTags names={me.places} />
                </dd>
              </>
            )}
          </dl>
          <p className="text-sm text-muted-foreground">
            {/* A manager has no manager to ask: only an admin changes names and emails. */}
            {me.role === "worker"
              ? t("To change your name or email, ask your manager.")
              : t("To change your name or email, ask an admin.")}
          </p>
        </section>

        <section
          aria-labelledby="good-heading"
          className="flex flex-col gap-3 border-t border-foreground pt-3"
        >
          <h2 id="good-heading" className="label-mono text-sm font-bold">
            {t("Good to know")}
          </h2>
          <ul className="flex max-w-prose flex-col gap-2 text-base">
            <li>{t("To clock in or out, hold your phone on the sticker at the entrance.")}</li>
            <li>{t("Forgot to tap? Tell your manager. They can add the time.")}</li>
            <li>
              {t(
                "Breaks are not paid, so they are taken off. Over 6 hours the law needs a 30-minute break: what you didn't take is taken off too.",
              )}
            </li>
          </ul>
        </section>

        <section
          aria-labelledby="about-heading"
          className="flex flex-col gap-1 border-t border-foreground pt-3"
        >
          <h2 id="about-heading" className="label-mono text-sm font-bold">
            {t("About")}
          </h2>
          <p className="text-base font-semibold">Hotel Rennschuh</p>
          <p className="text-sm text-muted-foreground">{t("Shift management")}</p>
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
