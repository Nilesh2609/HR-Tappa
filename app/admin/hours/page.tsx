"use client";

import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  DateRangeFilter,
  presetRanges,
  type DateRange,
} from "@/components/admin/DateRangeFilter";
import {
  berlinDateKey,
  daysBetween,
  formatDateKey,
  formatDuration,
  formatTime,
  formatWeekday,
} from "@/lib/time";
import { useNow } from "@/lib/useNow";
import {
  ShiftDialog,
  type EditableShift,
  type ShiftDialogMode,
} from "@/components/admin/ShiftDialog";
import { VoidDialog } from "@/components/admin/VoidDialog";
import { downloadHoursXlsx } from "@/lib/export";
import { toast } from "sonner";

type Row = FunctionReturnType<typeof api.shifts.list>[number];

const ALL = "all";
const STALE_OPEN_MS = 12 * 60 * 60 * 1000; // same "forgot to clock out" rule as elsewhere
const MAX_RANGE_DAYS = 93; // must match convex/shifts.ts

export default function HoursPage() {
  const now = useNow();
  const employees = useQuery(api.employees.list);
  const [range, setRange] = useState<DateRange | null>(null); // null = this week (default)
  const [employee, setEmployee] = useState<string>(ALL);
  const [showVoided, setShowVoided] = useState(false);
  const [dialog, setDialog] = useState<ShiftDialogMode | null>(null);
  const [toVoid, setToVoid] = useState<EditableShift | null>(null);
  const [exporting, setExporting] = useState(false);

  const today = now !== null ? berlinDateKey(now) : null;
  const effective =
    range ?? (today !== null ? presetRanges(today)[0].range : null);
  const rangeOk =
    effective !== null &&
    daysBetween(effective.from, effective.to) >= 0 &&
    daysBetween(effective.from, effective.to) < MAX_RANGE_DAYS;

  const rows = useQuery(
    api.shifts.list,
    effective !== null && rangeOk
      ? {
          from: effective.from,
          to: effective.to,
          ...(employee !== ALL
            ? { employeeId: employee as Id<"employees"> }
            : {}),
        }
      : "skip",
  );

  // Labels for the employee picker (Base UI's Select shows these for the chosen value).
  const employeeItems: Record<string, string> = { [ALL]: "All employees" };
  for (const e of employees ?? [])
    employeeItems[e._id] = e.active ? e.name : `${e.name} (deactivated)`;

  const visible = (rows ?? []).filter((r) => showVoided || !r.voided);
  const counted = (rows ?? []).filter(
    (r) => !r.voided && r.clockOut !== undefined,
  );
  const voidedCount = (rows ?? []).filter((r) => r.voided).length;
  const openCount = (rows ?? []).filter(
    (r) => !r.voided && r.clockOut === undefined,
  ).length;

  // Totals per employee: closed, non-voided shifts only (open ones have no end yet).
  const totals = new Map<
    string,
    { name: string; ms: number; shifts: number }
  >();
  for (const r of counted) {
    const t = totals.get(r.employeeId) ?? { name: r.name, ms: 0, shifts: 0 };
    t.ms += r.clockOut! - r.clockIn;
    t.shifts += 1;
    totals.set(r.employeeId, t);
  }
  const totalList = [...totals.entries()]
    .map(([id, t]) => ({ id, ...t }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const grandTotal = totalList.reduce((sum, t) => sum + t.ms, 0);

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-5 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Hours</h1>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            className="h-11 px-5 text-base"
            disabled={rows === undefined || visible.length === 0 || exporting}
            onClick={async () => {
              if (effective === null) return;
              setExporting(true);
              try {
                // Exports exactly what the table shows (same range, employee and voided setting).
                await downloadHoursXlsx({
                  from: effective.from,
                  to: effective.to,
                  employeeName:
                    employee === ALL ? null : (employeeItems[employee] ?? null),
                  rows: visible,
                });
              } catch {
                toast.error(
                  "Couldn't create the Excel file. Please try again.",
                );
              } finally {
                setExporting(false);
              }
            }}
          >
            {exporting ? "Preparing…" : "Export to Excel"}
          </Button>
          <Button
            className="h-11 px-5 text-base"
            disabled={employees === undefined || today === null}
            onClick={() =>
              employees &&
              today !== null &&
              setDialog({
                kind: "add",
                today,
                employees: employees.filter((e) => e.active),
              })
            }
          >
            Add shift
          </Button>
        </div>
      </div>

      <section
        aria-label="Filters"
        className="flex flex-col gap-4 rounded-xl p-4 ring-1 ring-foreground/10"
      >
        {today !== null && effective !== null && (
          <DateRangeFilter
            today={today}
            value={effective}
            onChange={setRange}
          />
        )}
        <div className="flex flex-wrap items-end gap-4">
          <div className="grid gap-1">
            <Label htmlFor="employee-filter">Employee</Label>
            <Select
              items={employeeItems}
              value={employee}
              onValueChange={(value) =>
                setEmployee(typeof value === "string" ? value : ALL)
              }
            >
              <SelectTrigger
                id="employee-filter"
                className="h-11 w-64 text-base"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All employees</SelectItem>
                {(employees ?? []).map((e) => (
                  <SelectItem key={e._id} value={e._id}>
                    {employeeItems[e._id]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <label className="flex h-11 items-center gap-2 text-base">
            <input
              type="checkbox"
              className="size-5 accent-foreground"
              checked={showVoided}
              onChange={(e) => setShowVoided(e.target.checked)}
            />
            Show voided entries{voidedCount > 0 ? ` (${voidedCount})` : ""}
          </label>
        </div>
        {!rangeOk && effective !== null && (
          <p role="alert" className="text-sm font-medium text-destructive">
            {daysBetween(effective.from, effective.to) < 0
              ? "The start date must be before the end date."
              : "Pick a range of 3 months or less."}
          </p>
        )}
      </section>

      {rows === undefined || now === null ? (
        rangeOk && (
          <p role="status" className="py-8 text-center text-lg">
            Loading…
          </p>
        )
      ) : (
        <>
          <section
            aria-labelledby="totals-heading"
            className="rounded-xl p-4 ring-1 ring-foreground/10"
          >
            <h2 id="totals-heading" className="mb-2 text-xl font-bold">
              Totals · {formatDateKey(effective!.from)} –{" "}
              {formatDateKey(effective!.to)}
            </h2>
            {totalList.length === 0 ? (
              <p className="text-base text-muted-foreground">
                No finished shifts in this range.
              </p>
            ) : (
              <ul className="flex flex-col divide-y">
                {totalList.map((t) => (
                  <li
                    key={t.id}
                    className="flex items-baseline justify-between gap-3 py-2"
                  >
                    <span className="text-base font-medium">{t.name}</span>
                    <span className="text-base tabular-nums">
                      <span className="font-semibold">
                        {formatDuration(t.ms)}
                      </span>
                      <span className="text-muted-foreground">
                        {" "}
                        · {t.shifts} {t.shifts === 1 ? "shift" : "shifts"}
                      </span>
                    </span>
                  </li>
                ))}
                {totalList.length > 1 && (
                  <li className="flex items-baseline justify-between gap-3 py-2">
                    <span className="text-base font-bold">Everyone</span>
                    <span className="text-base font-bold tabular-nums">
                      {formatDuration(grandTotal)}
                    </span>
                  </li>
                )}
              </ul>
            )}
            {openCount > 0 && (
              <p className="mt-2 text-sm text-muted-foreground">
                {openCount} open{" "}
                {openCount === 1 ? "shift isn't" : "shifts aren't"} counted
                until clocked out.
              </p>
            )}
          </section>

          {visible.length === 0 ? (
            <p className="py-6 text-center text-lg text-muted-foreground">
              No shifts in this range.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-xl ring-1 ring-foreground/10">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Employee</TableHead>
                    <TableHead>In</TableHead>
                    <TableHead>Out</TableHead>
                    <TableHead className="text-right">Duration</TableHead>
                    <TableHead>Notes</TableHead>
                    <TableHead>
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visible.map((r) => (
                    <ShiftRow
                      key={r._id}
                      row={r}
                      now={now}
                      onEdit={() => setDialog({ kind: "edit", shift: r })}
                      onVoid={() => setToVoid(r)}
                    />
                  ))}
                </TableBody>
                {employee !== ALL && totalList.length === 1 && (
                  <TableFooter>
                    <TableRow>
                      <TableCell colSpan={4} className="font-bold">
                        Total
                      </TableCell>
                      <TableCell className="text-right font-bold tabular-nums">
                        {formatDuration(grandTotal)}
                      </TableCell>
                      <TableCell colSpan={2} />
                    </TableRow>
                  </TableFooter>
                )}
              </Table>
            </div>
          )}
        </>
      )}
      <ShiftDialog mode={dialog} onClose={() => setDialog(null)} />
      <VoidDialog shift={toVoid} onClose={() => setToVoid(null)} />
    </main>
  );
}

function ShiftRow({
  row: r,
  now,
  onEdit,
  onVoid,
}: {
  row: Row;
  now: number;
  onEdit: () => void;
  onVoid: () => void;
}) {
  const open = r.clockOut === undefined;
  const stale = open && now - r.clockIn > STALE_OPEN_MS;
  // A night shift ends on the next Berlin day; it still belongs to its start date (rule 3).
  const outNextDay = !open && berlinDateKey(r.clockOut!) !== r.date;
  const wasChanged =
    r.originalClockIn !== undefined &&
    (r.originalClockIn !== r.clockIn || r.originalClockOut !== r.clockOut);

  return (
    <TableRow className={r.voided ? "text-muted-foreground line-through" : ""}>
      <TableCell className="whitespace-nowrap">
        {formatWeekday(r.clockIn)} {formatDateKey(r.date)}
      </TableCell>
      <TableCell className="whitespace-nowrap font-medium">{r.name}</TableCell>
      <TableCell className="tabular-nums">{formatTime(r.clockIn)}</TableCell>
      <TableCell className="whitespace-nowrap tabular-nums">
        {open ? "–" : formatTime(r.clockOut!)}
        {outNextDay && (
          <span className="text-muted-foreground">
            {" "}
            +1<span className="sr-only"> day (next day)</span>
          </span>
        )}
      </TableCell>
      <TableCell className="text-right font-semibold tabular-nums">
        {open ? "–" : formatDuration(r.clockOut! - r.clockIn)}
      </TableCell>
      <TableCell className="whitespace-normal">
        <div className="flex min-w-40 flex-wrap items-center gap-1.5 no-underline">
          {r.voided && <Badge variant="outline">Voided</Badge>}
          {open && !stale && !r.voided && <Badge>In now</Badge>}
          {stale && !r.voided && (
            <Badge variant="destructive">Forgot to clock out</Badge>
          )}
          {r.source === "manual" && (
            <Badge variant="outline">Added manually</Badge>
          )}
          {r.source === "nfc" && r.edited && !r.voided && (
            <Badge variant="outline">Edited</Badge>
          )}
          {(r.editReason || wasChanged) && (
            <span className="text-xs text-muted-foreground">
              {r.editReason && <>“{r.editReason}”</>}
              {r.editedByName && <> · {r.editedByName}</>}
              {wasChanged && (
                <>
                  {" "}
                  · was {formatTime(r.originalClockIn!)}–
                  {r.originalClockOut !== undefined
                    ? formatTime(r.originalClockOut)
                    : "open"}
                </>
              )}
            </span>
          )}
        </div>
      </TableCell>
      <TableCell className="no-underline">
        {!r.voided && (
          <div className="flex gap-1">
            <Button
              variant="outline"
              className="h-11 px-3"
              onClick={onEdit}
              aria-label={`Edit ${r.name}'s shift on ${formatDateKey(r.date)}`}
            >
              Edit
            </Button>
            <Button
              variant="ghost"
              className="h-11 px-3"
              onClick={onVoid}
              aria-label={`Void ${r.name}'s shift on ${formatDateKey(r.date)}`}
            >
              Void
            </Button>
          </div>
        )}
      </TableCell>
    </TableRow>
  );
}
