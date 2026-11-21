"use client";

import { useMutation, useQuery } from "convex/react";
import { Camera } from "lucide-react";
import { useRef, useState } from "react";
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
import { PlaceTags } from "@/components/admin/StaffStatus";
import { errorMessage } from "@/lib/errors";
import { formatDate, formatDateKey, formatTime } from "@/lib/time";

/** Longest side of a stored photo: sharp enough to read handwriting, small enough to upload fast. */
const MAX_SIDE = 2000;

/**
 * Shrinks a camera photo in the browser (canvas, no library) to a JPEG of at most MAX_SIDE px.
 * Falls back to the original file if the browser can't read it (then the server's size check
 * still applies).
 */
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

type Sheet = NonNullable<ReturnType<typeof useQuery<typeof api.paperSheets.list>>>[number];

/**
 * "Paper sheets" on the Timesheet (admins; Nilesh 2026-11-20): photos of the paper timesheet for
 * the period shown, taken with the phone camera, to compare with the app's hours during the
 * pilot. The app doesn't read them. Filed under the period (and the place picked, if any).
 */
export function PaperSheets({
  from,
  to,
  locationId,
  places,
}: {
  from: string;
  to: string;
  locationId?: Id<"locations">;
  places: { _id: Id<"locations">; name: string }[] | undefined;
}) {
  const t = useT();
  const sheets = useQuery(api.paperSheets.list, { from, to });
  const uploadUrl = useMutation(api.paperSheets.uploadUrl);
  const add = useMutation(api.paperSheets.add);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState<Sheet | null>(null);
  const placeName = (id?: Id<"locations">) => places?.find((p) => p._id === id)?.name;

  async function upload(file: File) {
    setBusy(true);
    try {
      const blob = await shrink(file);
      const url = await uploadUrl();
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": blob.type || "image/jpeg" },
        body: blob,
      });
      if (!res.ok) throw new Error(t("The photo didn't arrive. Try again."));
      const { storageId } = (await res.json()) as { storageId: Id<"_storage"> };
      await add({ storageId, from, to, ...(locationId ? { locationId } : {}) });
      toast.success(t("Photo saved with this period."));
    } catch (err) {
      toast.error(t.message(errorMessage(err)));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <section aria-labelledby="paper-heading" className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-foreground pb-1">
        <h2 id="paper-heading" className="label-mono text-sm font-bold whitespace-nowrap">
          {t("Paper sheets")}
          {sheets !== undefined && (
            <span className="font-normal whitespace-nowrap text-muted-foreground">
              {"\u00a0"}· {sheets.length}
            </span>
          )}
        </h2>
        {/* capture="environment": phones open the back camera straight away; laptops pick a file. */}
        <input
          ref={input}
          type="file"
          accept="image/*"
          capture="environment"
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void upload(file);
          }}
        />
        <Button
          variant="outline"
          className="h-11 px-4 text-sm"
          disabled={busy}
          onClick={() => input.current?.click()}
        >
          <Camera aria-hidden className="size-4" />
          {busy ? t("Saving…") : t("Photo of paper sheet")}
        </Button>
      </div>
      {sheets !== undefined && sheets.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {t("No photo of the paper sheet for this period yet.")}
        </p>
      ) : (
        <ul className="flex gap-2 overflow-x-auto pb-1">
          {(sheets ?? []).map((s) => (
            <li key={s._id} className="shrink-0">
              <button
                type="button"
                onClick={() => setShown(s)}
                className="flex flex-col items-start gap-1 border border-border p-1 text-left hover:border-foreground focus-visible:outline-2 focus-visible:outline-ring"
                aria-label={t("Open the photo from {date}", { date: formatDate(s.uploadedAt) })}
              >
                {s.url ? (
                  // eslint-disable-next-line @next/next/no-img-element -- Convex storage URL, no image optimiser needed
                  <img src={s.url} alt="" className="h-20 w-16 object-cover" />
                ) : (
                  <span className="h-20 w-16 bg-muted" />
                )}
                <span className="label-mono text-xs">{formatDate(s.uploadedAt).slice(0, 6)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <SheetDialog
        sheet={shown}
        placeName={placeName(shown?.locationId)}
        onClose={() => setShown(null)}
      />
    </section>
  );
}

function SheetDialog({
  sheet,
  placeName,
  onClose,
}: {
  sheet: Sheet | null;
  placeName?: string;
  onClose: () => void;
}) {
  const t = useT();
  const remove = useMutation(api.paperSheets.remove);
  const [sure, setSure] = useState(false);
  const close = () => {
    setSure(false);
    onClose();
  };
  return (
    <Dialog open={sheet !== null} onOpenChange={(o) => !o && close()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            {t("Paper sheet")}
            {placeName && <PlaceTags names={[placeName]} />}
          </DialogTitle>
          <DialogDescription>
            {sheet &&
              (sheet.uploadedByName
                ? t("{from} – {to} · photo from {date} {time} by {name}", {
                    from: formatDateKey(sheet.from),
                    to: formatDateKey(sheet.to),
                    date: formatDate(sheet.uploadedAt),
                    time: formatTime(sheet.uploadedAt),
                    name: sheet.uploadedByName,
                  })
                : t("{from} – {to} · photo from {date} {time}", {
                    from: formatDateKey(sheet.from),
                    to: formatDateKey(sheet.to),
                    date: formatDate(sheet.uploadedAt),
                    time: formatTime(sheet.uploadedAt),
                  }))}
          </DialogDescription>
        </DialogHeader>
        {sheet?.url && (
          <a href={sheet.url} target="_blank" rel="noreferrer" title={t("Open full size")}>
            {/* eslint-disable-next-line @next/next/no-img-element -- Convex storage URL */}
            <img src={sheet.url} alt={t("Photo of the paper timesheet")} className="w-full border border-border" />
          </a>
        )}
        <DialogFooter>
          <Button
            variant={sure ? "destructive" : "outline"}
            className="h-11 px-5 text-base"
            onClick={async () => {
              if (!sure) return setSure(true);
              try {
                if (sheet) await remove({ id: sheet._id });
                toast.success(t("Photo removed."));
                close();
              } catch (err) {
                toast.error(t.message(errorMessage(err)));
              }
            }}
          >
            {sure ? t("Yes, remove photo") : t("Remove photo")}
          </Button>
          <Button className="h-11 px-5 text-base" onClick={close}>
            {t("Close")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
