"use client";

import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { CircleAlert, Users } from "lucide-react";
import Link from "next/link";
import { api } from "@/convex/_generated/api";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  ShiftDialog,
  type ShiftDialogMode,
} from "@/components/admin/ShiftDialog";
import { formatDate, formatDuration, formatTime } from "@/lib/time";
import { useNow } from "@/lib/useNow";

type OpenShift = FunctionReturnType<typeof api.shifts.openNow>[number];

/** Same rule as the tap and My hours: open longer than this = forgot to clock out (rule 9). */
const STALE_OPEN_MS = 12 * 60 * 60 * 1000;

// Manager dashboard: who's in now + open shifts that need attention. Updates live.
export default function AdminDashboard() {
  const open = useQuery(api.shifts.openNow);
  const now = useNow();
  const [dialog, setDialog] = useState<ShiftDialogMode | null>(null);

  if (open === undefined || now === null) {
    return (
      <p role="status" className="p-6 text-center text-xl">
        Loading…
      </p>
    );
  }

  const needsAttention = (s: OpenShift) =>
    !s.active || now - s.clockIn > STALE_OPEN_MS;
  const attention = open.filter(needsAttention);
  const inNow = open
    .filter((s) => !needsAttention(s))
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 p-4 sm:p-6">
      <h1 className="text-2xl font-bold">Dashboard</h1>

      {attention.length > 0 && (
        <section
          aria-labelledby="attention-heading"
          className="rounded-xl border-2 border-amber-600 p-4"
        >
          <h2
            id="attention-heading"
            className="mb-1 flex items-center gap-2 text-xl font-bold"
          >
            <CircleAlert aria-hidden className="size-6 text-amber-700" />
            Needs attention ({attention.length})
          </h2>
          <p className="mb-3 text-sm text-muted-foreground">
            Open for more than 12 hours (they probably forgot to clock out), or
            still clocked in after being deactivated. These are never closed
            automatically: tap Fix to enter the real clock-out time.
          </p>
          <ul className="flex flex-col divide-y">
            {attention.map((s) => (
              <li
                key={s.shiftId}
                className="flex flex-col gap-1 py-3 sm:flex-row sm:items-baseline sm:justify-between"
              >
                <span className="text-lg font-medium">
                  {s.name}
                  {!s.active && (
                    <Badge variant="outline" className="ml-2 align-middle">
                      Deactivated
                    </Badge>
                  )}
                </span>
                <span className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <span className="text-base text-muted-foreground">
                    In since {formatTime(s.clockIn)} on {formatDate(s.clockIn)}{" "}
                    ·{" "}
                    <span className="font-semibold whitespace-nowrap text-foreground">
                      open for {formatDuration(now - s.clockIn)}
                    </span>
                  </span>
                  <Button
                    variant="outline"
                    className="h-11 px-4"
                    aria-label={`Fix ${s.name}'s shift`}
                    onClick={() =>
                      setDialog({
                        kind: "edit",
                        shift: {
                          _id: s.shiftId,
                          name: s.name,
                          clockIn: s.clockIn,
                        },
                      })
                    }
                  >
                    Fix
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section
        aria-labelledby="in-now-heading"
        className="rounded-xl p-4 ring-1 ring-foreground/10"
      >
        <h2
          id="in-now-heading"
          className="mb-3 flex items-center gap-2 text-xl font-bold"
        >
          <Users aria-hidden className="size-6" />
          In now ({inNow.length})
        </h2>
        {inNow.length === 0 ? (
          <p className="text-base text-muted-foreground">
            Nobody is clocked in right now.
          </p>
        ) : (
          <ul className="flex flex-col divide-y">
            {inNow.map((s) => (
              <li
                key={s.shiftId}
                className="flex items-baseline justify-between gap-3 py-3"
              >
                <span className="text-lg font-medium">{s.name}</span>
                <span className="text-base tabular-nums text-muted-foreground">
                  since {formatTime(s.clockIn)} ·{" "}
                  <span className="font-semibold whitespace-nowrap text-foreground">
                    {formatDuration(now - s.clockIn)}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section
        aria-labelledby="sticker-heading"
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl p-4 ring-1 ring-foreground/10"
      >
        <div>
          <h2 id="sticker-heading" className="text-lg font-bold">
            NFC sticker
          </h2>
          <p className="text-sm text-muted-foreground">
            See the link to write onto the sticker, or make a new one.
          </p>
        </div>
        <Link
          href="/admin/sticker"
          className="inline-flex h-11 items-center rounded-lg px-4 text-base font-medium ring-1 ring-foreground/20 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          Sticker link
        </Link>
      </section>

      <p className="text-sm text-muted-foreground">
        This page updates by itself when someone taps in or out.
      </p>
      <ShiftDialog mode={dialog} onClose={() => setDialog(null)} />
    </main>
  );
}
