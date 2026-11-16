"use client";

import { useState, type ReactNode } from "react";
import { SlidersHorizontal } from "lucide-react";
import { useT } from "@/components/LanguageProvider";
import { Button } from "@/components/ui/button";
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
 * clears them. Laptops keep the filters inline in the toolbar (Nilesh 2026-11-17).
 */
export function FilterSheet({
  active,
  onReset,
  children,
  className = "",
}: {
  active: number; // filters not at their default
  onReset: () => void;
  children: ReactNode;
  className?: string;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        type="button"
        variant="outline"
        onClick={() => setOpen(true)}
        className={`h-11 gap-2 text-sm sm:hidden ${className}`}
        aria-label={
          active > 0
            ? t.plural(active, "Filter, {n} in use", "Filter, {n} in use")
            : t("Filter")
        }
      >
        <SlidersHorizontal aria-hidden className="size-4" />
        <span aria-hidden>{t("Filter")}</span>
        {active > 0 && (
          <span
            aria-hidden
            className="inline-flex min-w-5 items-center justify-center bg-foreground px-1 text-xs font-bold text-background tabular-nums"
          >
            {active}
          </span>
        )}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("Filter")}</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-5">{children}</div>
          <DialogFooter className="flex-row gap-2">
            <Button
              type="button"
              variant="outline"
              className="h-11 flex-1"
              disabled={active === 0}
              onClick={onReset}
            >
              {t("Reset")}
            </Button>
            <Button type="button" className="h-11 flex-1" onClick={() => setOpen(false)}>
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
