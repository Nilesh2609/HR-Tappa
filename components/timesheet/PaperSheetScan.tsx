"use client";

import { useAction, useMutation } from "convex/react";
import { Camera, Plus, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { useT } from "@/components/LanguageProvider";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { StateTag } from "@/components/StateTag";
import { IconTip } from "@/components/IconTip";
import { DateField } from "@/components/fields/DateField";
import { TimeField } from "@/components/fields/TimeField";
import { errorMessage } from "@/lib/errors";

/** Longest side of the photo sent: sharp enough to read handwriting, small enough to upload fast. */
const MAX_SIDE = 2000;

/** Shrinks a camera photo in the browser (canvas, no library) to a JPEG of at most MAX_SIDE px. */
async function shrink(file: File): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.85),
    );
    return blob ?? file;
  } catch {
    return file;
  }
}

type Draft = {
  key: number;
  employeeId: string; // "" = not chosen yet
  writtenName: string;
  date: string;
  clockIn: string;
  clockOut: string;
  breakMin: string; // minutes as typed; "" = none
  locationId: string; // "" = none
  unsure: boolean;
  note: string;
  error?: string;
};

let nextKey = 1;

/**
 * Paper timesheet → worked shifts (Nilesh 2026-11-21). A camera icon (every screen size)
 * takes a photo of the paper sheet; Claude reads it (`paperRead.read`); a check step shows the
 * photo and every row it read, editable (person, date, in, out, break, place), with rows it
 * wasn't sure about marked CHECK. Only what the admin confirms is added, one worked shift per
 * row, with the reason "Added from paper timesheet" (so it shows as Added by hand + that note).
 * The photo is also filed with the period, as before.
 */
export function PaperSheetScan({
  from,
  to,
  placeId,
  staff,
  places,
  size = "header",
}: {
  from: string;
  to: string;
  placeId?: Id<"locations">;
  staff: { id: string; label: string }[];
  places: { _id: Id<"locations">; name: string }[] | undefined;
  size?: "header" | "phone";
}) {
  const t = useT();
  const uploadUrl = useMutation(api.paperSheets.uploadUrl);
  const file = useMutation(api.paperSheets.add);
  const read = useAction(api.paperRead.read);
  const addShift = useMutation(api.shifts.addManual);
  const input = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<"idle" | "reading" | "check">("idle");
  const [photo, setPhoto] = useState<string | null>(null);
  const [rows, setRows] = useState<Draft[]>([]);
  const [saving, setSaving] = useState(false);

  // The photo shown in the check step lives as an object URL; free it when done.
  useEffect(() => () => void (photo && URL.revokeObjectURL(photo)), [photo]);

  async function scan(picked: File) {
    setStep("reading");
    try {
      const blob = await shrink(picked);
      setPhoto(URL.createObjectURL(blob));
      const url = await uploadUrl();
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": blob.type || "image/jpeg" },
        body: blob,
      });
      if (!res.ok) throw new Error(t("The photo didn't arrive. Try again."));
      const { storageId } = (await res.json()) as { storageId: Id<"_storage"> };
      // Keep the photo with the period (as before), then read it.
      await file({ storageId, from, to, ...(placeId ? { locationId: placeId } : {}) });
      const out = await read({ storageId, from, to, ...(placeId ? { placeId } : {}) });
      const drafts = out.rows.map((r) => ({
        key: nextKey++,
        employeeId: r.employeeId ?? "",
        writtenName: r.writtenName,
        date: r.date,
        clockIn: r.clockIn,
        clockOut: r.clockOut,
        breakMin: r.breakMin === null ? "" : String(r.breakMin),
        locationId: r.locationId ?? "",
        unsure: r.unsure,
        note: r.note,
      }));
      if (!out.readable || drafts.length === 0)
        toast.info(t("No shifts could be read from this photo. You can type them in below."));
      setRows(drafts.length > 0 ? drafts : [blankRow()]);
      setStep("check");
    } catch (err) {
      toast.error(t.message(errorMessage(err)));
      setStep("idle");
    } finally {
      if (input.current) input.current.value = "";
    }
  }

  function blankRow(): Draft {
    return {
      key: nextKey++,
      employeeId: "",
      writtenName: "",
      date: from,
      clockIn: "",
      clockOut: "",
      breakMin: "",
      locationId: placeId ?? places?.[0]?._id ?? "",
      unsure: false,
      note: "",
    };
  }

  const patch = (key: number, change: Partial<Draft>) =>
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...change, error: undefined } : r)));

  async function confirm() {
    setSaving(true);
    const reason = t("Added from paper timesheet");
    let added = 0;
    const left: Draft[] = [];
    for (const r of rows) {
      const missing = !r.employeeId
        ? t("Pick who worked.")
        : !r.date
          ? t("Add the date.")
          : !r.clockIn || !r.clockOut
            ? t("Add the clock-in and clock-out time.")
            : null;
      if (missing) {
        left.push({ ...r, error: missing });
        continue;
      }
      try {
        const breakMin = r.breakMin.trim() === "" ? undefined : Number(r.breakMin);
        await addShift({
          employeeId: r.employeeId as Id<"employees">,
          ...(r.locationId ? { locationId: r.locationId as Id<"locations"> } : {}),
          clockIn: { date: r.date, time: r.clockIn },
          clockOut: { date: r.date, time: r.clockOut },
          reason,
          ...(breakMin !== undefined && Number.isFinite(breakMin)
            ? { declaredBreakMin: breakMin }
            : {}),
        });
        added += 1;
      } catch (err) {
        left.push({ ...r, error: t.message(errorMessage(err)) });
      }
    }
    setSaving(false);
    if (added > 0)
      toast.success(
        t.plural(added, "{n} shift added from the paper sheet.", "{n} shifts added from the paper sheet."),
      );
    if (left.length === 0) close();
    else setRows(left);
  }

  function close() {
    setStep("idle");
    setRows([]);
    setPhoto(null);
  }

  const field =
    "h-11 w-full border border-input bg-background px-2 text-base focus-visible:ring-4 focus-visible:ring-ring/50 focus-visible:outline-none";

  return (
    <>
      <IconTip tip={t("Photo of the paper sheet: it's read, you check it, then it's added")}>
        <Button
          type="button"
          variant="outline"
          aria-label={t("Photo of paper sheet")}
          disabled={step !== "idle"}
          onClick={() => input.current?.click()}
          className={size === "phone" ? "size-11 shrink-0 p-0" : "h-11 w-11 shrink-0 p-0"}
        >
          <Camera aria-hidden className="size-5" />
        </Button>
      </IconTip>
      {/* capture="environment": phones open the back camera; laptops pick a file. */}
      <input
        ref={input}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          const picked = e.target.files?.[0];
          if (picked) void scan(picked);
        }}
      />

      <Dialog open={step === "reading"}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>{t("Reading the paper sheet…")}</DialogTitle>
            <DialogDescription>
              {t("This takes a few seconds. You'll check every line before anything is added.")}
            </DialogDescription>
          </DialogHeader>
          <div aria-hidden className="h-2 w-full animate-pulse bg-muted motion-reduce:animate-none" />
        </DialogContent>
      </Dialog>

      <Dialog open={step === "check"} onOpenChange={(o) => !o && !saving && close()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("Check the paper sheet")}</DialogTitle>
            <DialogDescription>
              {t(
                "Compare each line with the photo, fix anything that's wrong and remove lines you don't want. Rows marked CHECK were hard to read.",
              )}
            </DialogDescription>
          </DialogHeader>

          {photo && (
            <a href={photo} target="_blank" rel="noreferrer" className="block border border-border">
              {/* eslint-disable-next-line @next/next/no-img-element -- a local object URL, not an optimisable asset */}
              <img
                src={photo}
                alt={t("Photo of the paper timesheet")}
                className="max-h-64 w-full object-contain"
              />
            </a>
          )}

          <ol className="flex flex-col gap-3">
            {rows.map((r, i) => (
              <li
                key={r.key}
                className={`flex flex-col gap-2 border p-3 ${r.unsure || r.error ? "border-brand" : "border-foreground"}`}
              >
                <div className="flex items-center gap-2">
                  <span className="label-mono text-xs font-bold">
                    {t("Line {n}", { n: i + 1 })}
                  </span>
                  {r.unsure && <StateTag tone="action">{t("Check")}</StateTag>}
                  <button
                    type="button"
                    onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}
                    aria-label={t("Remove line {n}", { n: i + 1 })}
                    className="ml-auto inline-flex size-11 items-center justify-center hover:bg-muted hover:text-brand"
                  >
                    <X aria-hidden className="size-5" />
                  </button>
                </div>
                {(r.writtenName || r.note) && (
                  <p className="text-sm text-muted-foreground">
                    {r.writtenName && t("Written: “{name}”", { name: r.writtenName })}
                    {r.writtenName && r.note && " · "}
                    {r.note}
                  </p>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <label className="col-span-2 flex flex-col gap-1">
                    <span className="label-mono text-xs">{t("Person")}</span>
                    <select
                      className={field}
                      value={r.employeeId}
                      onChange={(e) => patch(r.key, { employeeId: e.target.value })}
                    >
                      <option value="">{t("Pick a person")}</option>
                      {staff.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="col-span-2 flex flex-col gap-1">
                    <label htmlFor={`ps-${r.key}-date`} className="label-mono text-xs">
                      {t("Date")}
                    </label>
                    <DateField
                      id={`ps-${r.key}-date`}
                      label={t("Date")}
                      value={r.date}
                      onChange={(date) => patch(r.key, { date })}
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label htmlFor={`ps-${r.key}-in`} className="label-mono text-xs">
                      {t("Clock-in")}
                    </label>
                    <TimeField
                      id={`ps-${r.key}-in`}
                      value={r.clockIn}
                      onChange={(clockIn) => patch(r.key, { clockIn })}
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label htmlFor={`ps-${r.key}-out`} className="label-mono text-xs">
                      {t("Clock-out")}
                    </label>
                    <TimeField
                      id={`ps-${r.key}-out`}
                      value={r.clockOut}
                      near={r.clockIn || undefined}
                      onChange={(clockOut) => patch(r.key, { clockOut })}
                    />
                  </div>
                  <label className="flex flex-col gap-1">
                    <span className="label-mono text-xs">{t("Break (minutes)")}</span>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={240}
                      className={field}
                      value={r.breakMin}
                      onChange={(e) => patch(r.key, { breakMin: e.target.value })}
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="label-mono text-xs">{t("Place")}</span>
                    <select
                      className={field}
                      value={r.locationId}
                      onChange={(e) => patch(r.key, { locationId: e.target.value })}
                    >
                      <option value="">–</option>
                      {(places ?? []).map((p) => (
                        <option key={p._id} value={p._id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                {r.error && (
                  <p role="alert" className="text-sm font-medium text-brand">
                    {r.error}
                  </p>
                )}
              </li>
            ))}
          </ol>
          <Button
            type="button"
            variant="outline"
            className="h-11 w-full gap-2"
            onClick={() => setRows((rs) => [...rs, blankRow()])}
          >
            <Plus aria-hidden className="size-4" /> {t("Add a line")}
          </Button>

          <DialogFooter className="flex-row gap-2">
            <Button
              type="button"
              variant="outline"
              className="h-11 shrink-0 px-4"
              disabled={saving}
              onClick={close}
            >
              {t("Cancel")}
            </Button>
            <Button
              type="button"
              variant="brand"
              className="h-auto min-h-11 min-w-0 flex-1 whitespace-normal"
              disabled={saving || rows.length === 0}
              onClick={() => void confirm()}
            >
              {saving
                ? t("Adding…")
                : t.plural(rows.length, "Add {n} shift", "Add {n} shifts")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
