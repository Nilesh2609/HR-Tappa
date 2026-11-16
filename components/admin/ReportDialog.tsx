"use client";

import { useConvex } from "convex/react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { DateField } from "@/components/fields/DateField";
import { useT } from "@/components/LanguageProvider";
import { errorMessage } from "@/lib/errors";
import { downloadReportXlsx } from "@/lib/report";
import { daysBetween } from "@/lib/time";

const MAX_DAYS = 93; // must match convex/report.ts

/**
 * "Download report" (dashboard): from which day to which day, then one Excel file with
 * everything that happened in between (planned, worked, missed, changed, flagged).
 */
export function ReportDialog({
  open,
  today,
  onClose,
}: {
  open: boolean;
  today: string;
  onClose: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        {/* The popup unmounts when closed, so the form starts fresh on every open. */}
        {open && <ReportForm today={today} onDone={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function ReportForm({ today, onDone }: { today: string; onDone: () => void }) {
  const t = useT();
  const convex = useConvex();
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!from || !to) return setError(t("Pick both days"));
    if (daysBetween(from, to) < 0)
      return setError(t("The start date must be before the end date."));
    if (daysBetween(from, to) >= MAX_DAYS)
      return setError(t("Pick a range of 3 months or less."));
    setBusy(true);
    try {
      const data = await convex.query(api.report.activity, { from, to, now: Date.now() });
      await downloadReportXlsx({ from, to, data, t });
      toast.success(t("Report downloaded"));
      onDone();
    } catch (err) {
      setError(t.message(errorMessage(err)));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      <DialogHeader>
        <DialogTitle>{t("Download report")}</DialogTitle>
        <DialogDescription>
          {t("From which day to which day do you need the report?")}
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-4 sm:grid-cols-2 sm:gap-3">
        <div className="grid min-w-0 content-start gap-2">
          <Label htmlFor="report-from">{t("From")}</Label>
          <DateField id="report-from" label={t("From")} value={from} max={to} onChange={setFrom} />
        </div>
        <div className="grid min-w-0 content-start gap-2">
          <Label htmlFor="report-to">{t("To")}</Label>
          <DateField id="report-to" label={t("To")} value={to} min={from} onChange={setTo} />
        </div>
      </div>
      <p className="text-sm text-muted-foreground">
        {t(
          "One Excel file: planned shifts, clock-ins and clock-outs, breaks, missed shifts, changes by admins and days over 10 hours, in time order.",
        )}
      </p>
      {error && (
        <p role="alert" className="text-sm font-medium text-destructive">
          {error}
        </p>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" className="h-11 px-5 text-base" onClick={onDone}>
          {t("Cancel")}
        </Button>
        <Button type="submit" variant="brand" className="h-11 px-5 text-base" disabled={busy}>
          {busy ? t("Preparing…") : t("Download")}
        </Button>
      </DialogFooter>
    </form>
  );
}
