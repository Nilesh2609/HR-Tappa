"use client";

import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import Link from "next/link";
import { api } from "@/convex/_generated/api";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { LoadingBlocks } from "@/components/LoadingBlocks";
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
    return <LoadingBlocks />;
  }

  const needsAttention = (s: OpenShift) =>
    !s.active || now - s.clockIn > STALE_OPEN_MS;
  const attention = open.filter(needsAttention);
  const inNow = open
    .filter((s) => !needsAttention(s))
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-8 p-4 sm:p-6">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <h1 className="text-3xl font-bold tracking-tight">Dashboard</h1>
        {/* The word LIVE sits next to the light, so it never relies on colour or blinking. */}
        <span className="inline-flex items-center gap-2 label-mono text-sm">
          <span aria-hidden className="live-blink size-2.5 bg-brand" />
          Live
        </span>
      </div>

      <dl className="grid grid-cols-2 border-y border-foreground">
        <Stat label="In now" value={inNow.length} />
        <Stat
          label="Needs attention"
          value={attention.length}
          urgent={attention.length > 0}
        />
      </dl>

      {attention.length > 0 && (
        <section aria-labelledby="attention-heading">
          <h2
            id="attention-heading"
            className="flex items-center gap-3 border-b border-foreground pb-2 text-xl font-bold"
          >
            Needs attention
            <Badge variant="brand">Urgent</Badge>
          </h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Open for more than 12 hours (they probably forgot to clock out), or
            still clocked in after being deactivated. These are never closed
            automatically: tap Fix to enter the real clock-out time.
          </p>
          <ul className="mt-2 flex flex-col divide-y divide-border">
            {attention.map((s) => (
              <li
                key={s.shiftId}
                className="flex flex-col gap-2 py-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex flex-col gap-1 border-l-4 border-brand pl-3">
                  <span className="label-mono text-xs text-muted-foreground">
                    Open since {formatDate(s.clockIn)} {formatTime(s.clockIn)}
                    {!s.active && " / Deactivated"}
                  </span>
                  <span className="text-lg font-bold">{s.name}</span>
                  <span className="text-base">
                    Open for{" "}
                    <span className="font-bold whitespace-nowrap tabular-nums">
                      {formatDuration(now - s.clockIn)}
                    </span>
                  </span>
                </div>
                <Button
                  className="self-start sm:self-center"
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
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="in-now-heading">
        <h2
          id="in-now-heading"
          className="border-b border-foreground pb-2 text-xl font-bold"
        >
          In now
        </h2>
        {inNow.length === 0 ? (
          <p className="py-4 text-base text-muted-foreground">
            Nobody is clocked in right now.
          </p>
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {inNow.map((s) => (
              <li
                key={s.shiftId}
                className="flex items-baseline justify-between gap-3 py-3"
              >
                <span className="text-lg font-medium">{s.name}</span>
                <span className="text-base tabular-nums">
                  <span className="label-mono text-xs text-muted-foreground">
                    Since {formatTime(s.clockIn)}
                  </span>{" "}
                  <span className="font-bold whitespace-nowrap">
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
        className="flex flex-wrap items-center justify-between gap-3 border-y border-foreground py-4"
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
          className="inline-flex h-11 items-center border border-foreground px-4 text-base font-medium hover:bg-muted"
        >
          Sticker link
        </Link>
      </section>

      <p className="label-mono text-xs text-muted-foreground">
        Updates by itself when someone taps in or out.
      </p>
      <ShiftDialog mode={dialog} onClose={() => setDialog(null)} />
    </main>
  );
}

// One number in the ruled strip at the top. "Urgent" adds maroon and the word URGENT.
function Stat({
  label,
  value,
  urgent = false,
}: {
  label: string;
  value: number;
  urgent?: boolean;
}) {
  return (
    <div className="flex flex-col gap-1 border-foreground py-3 pr-3 not-first:border-l not-first:pl-4">
      <dt className="label-mono text-xs text-muted-foreground">{label}</dt>
      <dd className="flex items-baseline gap-2">
        <span
          className={`text-4xl font-bold tabular-nums ${urgent ? "text-brand" : ""}`}
        >
          {value}
        </span>
        {urgent && <Badge variant="brand">Urgent</Badge>}
      </dd>
    </div>
  );
}
