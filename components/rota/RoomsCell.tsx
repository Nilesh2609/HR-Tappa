"use client";

import { useMutation } from "convex/react";
import { Check, Pencil } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { errorMessage } from "@/lib/errors";
import { cn } from "@/lib/utils";

/**
 * Booked rooms for one night (Hotel only) on the Schedule. Shows the number ("–" when not
 * set); a tap turns it into a small number field. Enter or ✓ saves, Escape cancels, leaving
 * the field saves a changed number; empty = not set.
 */
export function RoomsCell({
  locationId,
  date,
  dayLabel,
  rooms,
  withWord = false,
  className,
}: {
  locationId: Id<"locations">;
  date: string;
  dayLabel: string; // "Mon 16.11.", for screen readers
  rooms: number | undefined;
  withWord?: boolean; // phone day header: "ROOMS 23" (laptop has the word in the row label)
  className?: string;
}) {
  const setRooms = useMutation(api.rota.setRooms);
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const saveRef = useRef<HTMLButtonElement>(null);

  function start() {
    setValue(rooms === undefined ? "" : String(rooms));
    setEditing(true);
  }

  async function commit() {
    const text = value.trim();
    const next = text === "" ? null : Number(text);
    if (next !== null && (!Number.isInteger(next) || next < 0 || next > 999)) {
      toast.error("Enter a whole number of rooms from 0 to 999");
      return;
    }
    if ((next ?? undefined) === rooms) {
      setEditing(false);
      return;
    }
    setBusy(true);
    try {
      await setRooms({ locationId, date, rooms: next });
      setEditing(false);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (editing) {
    return (
      <form
        className={cn("flex items-center gap-2", className)}
        onSubmit={(e) => {
          e.preventDefault();
          void commit();
        }}
      >
        {withWord && (
          <span aria-hidden className="label-mono text-xs">
            Rooms
          </span>
        )}
        <input
          // A plain input (not shadcn's) so it fits a narrow day column.
          autoFocus
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={3}
          aria-label={`Booked rooms, ${dayLabel} (empty = not set)`}
          value={value}
          disabled={busy}
          onChange={(e) => setValue(e.target.value.replace(/[^0-9]/g, ""))}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.preventDefault();
              setEditing(false);
            }
          }}
          onBlur={(e) => {
            if (e.relatedTarget === saveRef.current) return;
            void commit();
          }}
          className="h-11 w-12 max-w-16 min-w-0 flex-1 border border-foreground bg-background px-2 text-base font-bold tabular-nums focus-visible:ring-4 focus-visible:ring-ring/50 focus-visible:outline-none"
        />
        <button
          ref={saveRef}
          // Right next to the field (-ml-2 undoes the gap) so both fit a narrow day column.
          type="submit"
          disabled={busy}
          aria-label="Save rooms"
          className="-ml-2 inline-flex size-11 shrink-0 items-center justify-center bg-foreground text-background hover:bg-foreground/80 focus-visible:ring-4 focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          <Check aria-hidden className="size-4" />
        </button>
      </form>
    );
  }

  return (
    <button
      type="button"
      onClick={start}
      aria-label={`Booked rooms, ${dayLabel}: ${rooms ?? "not set"}. Change`}
      className={cn(
        "group inline-flex min-h-11 items-center gap-1 text-left tabular-nums hover:bg-muted focus-visible:ring-4 focus-visible:ring-ring/50 focus-visible:outline-none",
        className,
      )}
    >
      {withWord && <span className="label-mono text-xs">Rooms</span>}
      <span
        className={cn(
          "text-base font-bold",
          rooms === undefined && "font-normal text-muted-foreground",
        )}
      >
        {rooms ?? "–"}
      </span>
      <Pencil
        aria-hidden
        className="size-3 text-muted-foreground group-hover:text-foreground"
      />
    </button>
  );
}
