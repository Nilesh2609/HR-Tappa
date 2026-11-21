"use client";

import { useState, type ReactNode } from "react";
import { Download, SlidersHorizontal } from "lucide-react";
import { useT } from "@/components/LanguageProvider";
import { Button } from "@/components/ui/button";
import { IconTip } from "@/components/IconTip";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

/**
 * Phones only (below 640px): one "Filter" button with a filter icon and the number of filters
 * in use; it opens a dialog with every filter of the page, labelled and stacked. Filters apply
 * as soon as they change (the list behind updates live); "Show results" just closes, "Reset"
 * clears them. Pages also put their period / dates here, and an Export button (filter, then
 * export). `iconOnly` = a square button next to the page's main action in the header.
 * Laptops keep the filters inline in the toolbar (Nilesh 2026-11-17).
 */
export function FilterSheet({
  active,
  onReset,
  children,
  className = "",
  iconOnly = false,
  exportAction,
}: {
  active: number; // filters not at their default
  onReset?: () => void; // no Reset button without it
  children: ReactNode;
  className?: string;
  iconOnly?: boolean; // a square icon button, to sit next to a page's main action
  // "Export to Excel" inside the dialog: filter first, then export what the list shows.
  exportAction?: { label: string; disabled?: boolean; onClick: () => void };
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const trigger = (
      <Button
        type="button"
        variant="outline"
        onClick={() => setOpen(true)}
        className={`h-11 shrink-0 gap-2 text-sm sm:hidden ${iconOnly ? "relative w-11 px-0" : ""} ${className}`}
        aria-label={
          active > 0
            ? t.plural(active, "Filter, {n} in use", "Filter, {n} in use")
            : t("Filter")
        }
      >
        <SlidersHorizontal aria-hidden className="size-4" />
        {!iconOnly && <span aria-hidden>{t("Filter")}</span>}
        {active > 0 && (
          <span
            aria-hidden
            className={`inline-flex min-w-5 items-center justify-center px-1 text-xs font-bold tabular-nums ${iconOnly ? "absolute -top-1.5 -right-1.5 bg-brand text-brand-foreground" : "bg-foreground text-background"}`}
          >
            {active}
          </span>
        )}
      </Button>
  );
  return (
    <>
      {iconOnly ? (
        <IconTip tip={t("Filter: period, place and people")}>{trigger}</IconTip>
      ) : (
        trigger
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("Filter")}</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-5">{children}</div>
          {exportAction && (
            <Button
              type="button"
              variant="outline"
              className="h-11 w-full gap-2"
              disabled={exportAction.disabled}
              onClick={() => {
                setOpen(false);
                exportAction.onClick();
              }}
            >
              <Download aria-hidden className="size-4" />
              {exportAction.label}
            </Button>
          )}
          <DialogFooter className="flex-row gap-2">
            {onReset && (
              <Button
                type="button"
                variant="outline"
                className="h-11 flex-1"
                disabled={active === 0}
                onClick={onReset}
              >
                {t("Reset")}
              </Button>
            )}
            <Button type="button" variant="brand" className="h-11 flex-1" onClick={() => setOpen(false)}>
              {t("Show results")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** One labelled filter inside the sheet (visible mono label above the control). */
export function FilterField({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      {htmlFor ? (
        <label htmlFor={htmlFor} className="label-mono text-xs">
          {label}
        </label>
      ) : (
        <span className="label-mono text-xs">{label}</span>
      )}
      {children}
    </div>
  );
}
