"use client";

import { useQuery } from "convex/react";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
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
  isDateKey,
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
import {
  HoursCards,
  withDayTotals,
  historyLines,
  type HoursRow,
  OutTime,
  ShiftNotes,
  STALE_OPEN_MS,
} from "@/components/admin/HoursCards";
import {
  ALL_PLACES,
  PlaceFilter,
  type PlaceChoice,
} from "@/components/admin/PlaceFilter";
import { downloadHoursXlsx, exportIssues } from "@/lib/export";
import { LoadingBlocks } from "@/components/LoadingBlocks";
import { LongDayCheck } from "@/components/admin/LongDayDialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { AdminPage } from "@/components/admin/AdminShell";
import { PageHeader } from "@/components/admin/PageHeader";
import { toast } from "sonner";

type Row = HoursRow;

const ALL = "all";
const MAX_RANGE_DAYS = 93; // must match convex/shifts.ts

export default function HoursPage() {
  // useSearchParams needs a Suspense boundary in the App Router.
  return (
    <Suspense fallback={<LoadingBlocks />}>
      <HoursFromLink />
    </Suspense>
  );
}

/**
 * Links can open Hours on one person and day, e.g. "fix the times on Hours" in the long-day
 * check: /admin/hours?from=2026-11-06&to=2026-11-06&employee=<id>. The `key` starts the
 * filters fresh whenever the link changes (also when already on this page).
 */
function HoursFromLink() {
  const params = useSearchParams();
  const from = params.get("from");
  const to = params.get("to");
  const range =
    from !== null && to !== null && isDateKey(from) && isDateKey(to)
      ? { from, to }
      : null;
  return (
    <HoursView
      key={params.toString()}
      initialRange={range}
      initialEmployee={params.get("employee") ?? ALL}
    />
  );
}

function HoursView({
  initialRange,
  initialEmployee,
}: {
  initialRange: DateRange | null;
  initialEmployee: string;
}) {
  const now = useNow();
  const employees = useQuery(api.employees.list);
  const places = useQuery(api.locations.list);
  const [place, setPlace] = useState<PlaceChoice>(ALL_PLACES);
  // null = this week (default)
  const [range, setRange] = useState<DateRange | null>(initialRange);
  const [chosenEmployee, setEmployee] = useState<string>(initialEmployee);
  const [showVoided, setShowVoided] = useState(false);
  const [dialog, setDialog] = useState<ShiftDialogMode | null>(null);
  const [toVoid, setToVoid] = useState<EditableShift | null>(null);
  const [reviewDay, setReviewDay] = useState<{
    employeeId: Id<"employees">;
    date: string;
  } | null>(null);
  const [exporting, setExporting] = useState(false);
  const [askExport, setAskExport] = useState(false);

  // A person from a link who isn't in the list (wrong or old link) falls back to everyone.
  const employee =
    chosenEmployee === ALL ||
    employees === undefined ||
    employees.some((e) => e._id === chosenEmployee)
      ? chosenEmployee
      : ALL;

  const today = now !== null ? berlinDateKey(now) : null;
  const effective =
    range ?? (today !== null ? presetRanges(today)[0].range : null);
  const rangeOk =
    effective !== null &&
    daysBetween(effective.from, effective.to) >= 0 &&
    daysBetween(effective.from, effective.to) < MAX_RANGE_DAYS;

  const listed = useQuery(
    api.shifts.list,
    // Wait for the staff list when a person is chosen, so a bad link id never reaches the server.
    effective !== null && rangeOk && (employee === ALL || employees !== undefined)
      ? {
          from: effective.from,
          to: effective.to,
          ...(employee !== ALL
            ? { employeeId: employee as Id<"employees"> }
            : {}),
          ...(place !== ALL_PLACES
            ? { locationId: place as Id<"locations"> }
            : {}),
        }
      : "skip",
  );
  const tooMany = listed?.tooMany === true;
  // Day totals (10-hour flag) use the page's clock, so they move on while the page is open.
  const rows =
    listed !== undefined && now !== null
      ? withDayTotals(listed.rows, now)
      : undefined;

  // Labels for the employee picker (Base UI's Select shows these for the chosen value).
  const employeeItems: Record<string, string> = { [ALL]: "Everyone" };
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
  // Things that make the Excel file wrong for the accountant; asked about before exporting.
  const issues = exportIssues(visible);
  const issueCount = issues.noClockOut.length + issues.uncheckedDays.length;

  async function runExport() {
    if (effective === null) return;
    setAskExport(false);
    setExporting(true);
    try {
      // Exports exactly what the table shows (same range, employee and voided setting).
      await downloadHoursXlsx({
        from: effective.from,
        to: effective.to,
        employeeName:
          employee === ALL
            ? null
            : (employees?.find((e) => e._id === employee)?.name ?? null),
        placeName:
          place === ALL_PLACES
            ? null
            : (places?.find((p) => p._id === place)?.name ?? null),
        rows: visible.map((r) => ({ ...r, historyLines: historyLines(r) })),
      });
    } catch {
      toast.error("Couldn't create the Excel file. Please try again.");
    } finally {
      setExporting(false);
    }
  }
  const editRow = (r: Row) => setDialog({ kind: "edit", shift: r });
  const reviewRow = (r: Row) =>
    setReviewDay({ employeeId: r.employeeId, date: r.date });

  return (
    <AdminPage>
      <PageHeader
        title="Hours"
        description="Worked hours, one row per worked shift. Pick dates, a person or a place; Excel gets exactly what the table shows."
        actions={
          <>
            <Button
              variant="outline"
              className="h-11 px-5 text-base"
              disabled={rows === undefined || visible.length === 0 || exporting}
              onClick={() =>
                issueCount > 0 ? setAskExport(true) : void runExport()
              }
            >
              {exporting ? "Preparing…" : "Export to Excel"}
            </Button>
            <Button
              className="h-11 px-5 text-base"
              disabled={
                employees === undefined ||
                places === undefined ||
                today === null
              }
              onClick={() =>
                employees &&
                places &&
                today !== null &&
                setDialog({
                  kind: "add",
                  today,
                  // Deactivated people too (e.g. a missing shift from their last week).
                  employees: employees.map((e) => ({
                    ...e,
                    name: employeeItems[e._id] ?? e.name,
                  })),
                  places,
                  defaultPlace:
                    place !== ALL_PLACES
                      ? (place as Id<"locations">)
                      : undefined,
                })
              }
            >
              Add worked shift
            </Button>
          </>
        }
      />

      <section
        aria-label="Filters"
        className="flex flex-col gap-3 border-b border-border pb-6"
      >
        {/* All filters on one line (they wrap on small screens). */}
        <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
          {places !== undefined && places.length > 1 && (
            <PlaceFilter
              label="Worked at"
              places={places}
              value={place}
              onChange={setPlace}
            />
          )}
          {today !== null && effective !== null && (
            <DateRangeFilter
              today={today}
              value={effective}
              onChange={setRange}
            />
          )}
          <div className="grid gap-1">
            <Label htmlFor="employee-filter" className="label-mono text-xs">
              Person
            </Label>
            <Select
              items={employeeItems}
              value={employee}
              onValueChange={(value) =>
                setEmployee(typeof value === "string" ? value : ALL)
              }
            >
              <SelectTrigger
                id="employee-filter"
                className="h-11 w-56 text-base"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Everyone</SelectItem>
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
            Show removed shifts{voidedCount > 0 ? ` (${voidedCount})` : ""}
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

      {tooMany ? (
        <p role="alert" className="py-6 text-center text-lg">
          Too many shifts to show at once. Pick a shorter period, one person or
          one place.
        </p>
      ) : rows === undefined || now === null ? (
        rangeOk && <LoadingBlocks />
      ) : (
        // Very wide screens (≥1536px): table on the left, totals in a panel on the right that
        // stays in view. Otherwise totals sit above the table (names in columns), so the table
        // keeps its full width.
        <div className="grid items-start gap-x-10 gap-y-6 2xl:grid-cols-[minmax(0,1fr)_22rem]">
          <section
            aria-labelledby="totals-heading"
            className="border border-foreground bg-card p-4 2xl:sticky 2xl:top-6 2xl:order-2"
          >
            <h2 id="totals-heading" className="text-xl font-bold">
              Totals
            </h2>
            <p className="label-mono mb-2 text-xs text-muted-foreground">
              {formatDateKey(effective!.from)} – {formatDateKey(effective!.to)}
              {place !== ALL_PLACES && (
                <> · {places?.find((p) => p._id === place)?.name}</>
              )}
            </p>
            {totalList.length === 0 ? (
              <p className="text-base text-muted-foreground">
                No finished shifts in this range.
              </p>
            ) : (
              <>
                {/* Names flow into columns when the panel is wide (above the table). */}
                <ul className="gap-x-10 sm:columns-2 lg:columns-3 2xl:columns-1">
                  {totalList.map((t) => (
                    <li
                      key={t.id}
                      className="flex break-inside-avoid items-baseline justify-between gap-3 border-b border-border py-2"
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
                </ul>
                {totalList.length > 1 && (
                  <p className="flex items-baseline justify-between gap-3 border-t border-foreground py-2 sm:max-w-sm 2xl:max-w-none">
                    <span className="text-base font-bold">Everyone</span>
                    <span className="text-base font-bold tabular-nums">
                      {formatDuration(grandTotal)}
                    </span>
                  </p>
                )}
              </>
            )}
            {openCount > 0 && (
              <p className="mt-2 text-sm text-muted-foreground">
                {openCount} {openCount === 1 ? "shift has" : "shifts have"} no
                clock-out time yet, so{" "}
                {openCount === 1 ? "it isn't" : "they aren't"} counted.
              </p>
            )}
          </section>

          <div className="min-w-0 2xl:order-1">
            {visible.length === 0 ? (
              <p className="py-6 text-center text-lg text-muted-foreground">
                No worked shifts in this range.
              </p>
            ) : (
              <>
                {/* Phones: cards grouped by day. Wider screens: the table below. */}
                <div className="sm:hidden">
                  <HoursCards
                    rows={visible}
                    now={now}
                    onEdit={editRow}
                    onVoid={(r) => setToVoid(r)}
                    onReviewDay={reviewRow}
                  />
                </div>
                <div className="hidden overflow-x-auto border-t border-foreground sm:block">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Date</TableHead>
                        <TableHead>Person</TableHead>
                        <TableHead>Place</TableHead>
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
                      {visible.map((r, i) => (
                        <ShiftRow
                          key={r._id}
                          row={r}
                          now={now}
                          firstOfDay={i === 0 || visible[i - 1].date !== r.date}
                          onEdit={() => editRow(r)}
                          onVoid={() => setToVoid(r)}
                          onReviewDay={reviewRow}
                        />
                      ))}
                    </TableBody>
                    {employee !== ALL && totalList.length === 1 && (
                      <TableFooter>
                        <TableRow>
                          <TableCell colSpan={5} className="font-bold">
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
              </>
            )}
          </div>
        </div>
      )}
      <ShiftDialog mode={dialog} onClose={() => setDialog(null)} />
      <VoidDialog shift={toVoid} onClose={() => setToVoid(null)} />
      <LongDayCheck target={reviewDay} onClose={() => setReviewDay(null)} />
      <ExportCheckDialog
        open={askExport}
        issues={issues}
        now={now ?? 0}
        onFix={() => setAskExport(false)}
        onAddClockOut={(r) => {
          setAskExport(false);
          editRow(r);
        }}
        onReviewDay={(r) => {
          setAskExport(false);
          reviewRow(r);
        }}
        onExportAnyway={() => void runExport()}
      />
    </AdminPage>
  );
}

function ShiftRow({
  row: r,
  now,
  firstOfDay,
  onEdit,
  onVoid,
  onReviewDay,
}: {
  row: Row;
  now: number;
  firstOfDay: boolean; // first shift of a new day: show the date and a firmer line above
  onEdit: () => void;
  onVoid: () => void;
  onReviewDay: (row: Row) => void;
}) {
  const date = `${formatWeekday(r.clockIn)} ${formatDateKey(r.date)}`;
  return (
    <TableRow
      className={`${firstOfDay ? "[&>td]:border-t-2 [&>td]:border-t-foreground" : ""} ${
        r.voided ? "text-muted-foreground line-through" : ""
      }`}
    >
      <TableCell className="label-mono whitespace-nowrap text-sm">
        {/* The date is printed once per day; screen readers still hear it on every row. */}
        {firstOfDay ? date : <span className="sr-only">{date}</span>}
      </TableCell>
      <TableCell className="whitespace-nowrap font-medium">{r.name}</TableCell>
      <TableCell className="label-mono whitespace-nowrap text-xs">
        {r.locationName ?? <span className="text-muted-foreground">–</span>}
      </TableCell>
      <TableCell className="tabular-nums">{formatTime(r.clockIn)}</TableCell>
      <TableCell className="whitespace-nowrap tabular-nums">
        <OutTime row={r} />
      </TableCell>
      <TableCell className="text-right font-semibold tabular-nums">
        {r.clockOut === undefined
          ? "–"
          : formatDuration(r.clockOut - r.clockIn)}
      </TableCell>
      <TableCell className="min-w-40 whitespace-normal">
        <ShiftNotes row={r} now={now} onReviewDay={onReviewDay} />
      </TableCell>
      <TableCell className="no-underline">
        {!r.voided && (
          // Quiet text buttons (still 44px tall), so a long table isn't a wall of buttons.
          <div className="flex justify-end">
            <Button
              variant="ghost"
              className="h-11 px-3 text-muted-foreground hover:text-foreground"
              onClick={onEdit}
              aria-label={`Edit ${r.name}'s shift on ${formatDateKey(r.date)}`}
            >
              Edit
            </Button>
            <Button
              variant="ghost"
              className="h-11 px-3 text-muted-foreground hover:text-brand"
              onClick={onVoid}
              aria-label={`Remove ${r.name}'s shift on ${formatDateKey(r.date)}`}
            >
              Remove
            </Button>
          </div>
        )}
      </TableCell>
    </TableRow>
  );
}

/** At most this many problems are listed by name; the rest are counted. */
const MAX_LISTED = 6;

/**
 * Asked before exporting when the file would be wrong for the accountant: shifts without a
 * clock-out time (no hours in the file) or days over 10 hours nobody has checked. Each item
 * can be fixed straight from here; "Export anyway" downloads as it is.
 */
function ExportCheckDialog({
  open,
  issues,
  now,
  onFix,
  onAddClockOut,
  onReviewDay,
  onExportAnyway,
}: {
  open: boolean;
  issues: ReturnType<typeof exportIssues<Row>>;
  now: number;
  onFix: () => void;
  onAddClockOut: (row: Row) => void;
  onReviewDay: (row: Row) => void;
  onExportAnyway: () => void;
}) {
  const { noClockOut, uncheckedDays } = issues;
  const item = "flex items-center justify-between gap-3 py-1";
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onFix()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Check before you export</DialogTitle>
          <DialogDescription>
            The file would be missing hours or have days nobody has checked.
            Fix them first, or export anyway.
          </DialogDescription>
        </DialogHeader>

        {noClockOut.length > 0 && (
          <section aria-labelledby="export-open" className="grid gap-1">
            <h3 id="export-open" className="font-bold">
              {noClockOut.length}{" "}
              {noClockOut.length === 1
                ? "shift has no clock-out time, so its hours are"
                : "shifts have no clock-out time, so their hours are"}{" "}
              missing from the file (still clocked in, or forgot to clock
              out).
            </h3>
            <ul className="divide-y divide-border border-y border-border">
              {noClockOut.slice(0, MAX_LISTED).map((r) => (
                <li key={r._id} className={item}>
                  <span>
                    {r.name} ·{" "}
                    <span className="tabular-nums">
                      {formatDateKey(r.date)} from {formatTime(r.clockIn)}
                    </span>
                  </span>
                  {/* Still at work: nothing to fix yet. Forgot (over 12h): add the time. */}
                  {now - r.clockIn > STALE_OPEN_MS ? (
                    <Button
                      variant="outline"
                      className="h-11 px-3 text-sm"
                      onClick={() => onAddClockOut(r)}
                      aria-label={`Add the clock-out time for ${r.name} on ${formatDateKey(r.date)}`}
                    >
                      Add clock-out time
                    </Button>
                  ) : (
                    <span className="label-mono text-xs text-muted-foreground">
                      Still clocked in
                    </span>
                  )}
                </li>
              ))}
            </ul>
            {noClockOut.length > MAX_LISTED && (
              <p className="text-sm text-muted-foreground">
                and {noClockOut.length - MAX_LISTED} more in the table.
              </p>
            )}
          </section>
        )}

        {uncheckedDays.length > 0 && (
          <section aria-labelledby="export-days" className="grid gap-1">
            <h3 id="export-days" className="font-bold">
              {uncheckedDays.length}{" "}
              {uncheckedDays.length === 1 ? "day" : "days"} over 10 hours{" "}
              {uncheckedDays.length === 1 ? "hasn't" : "haven't"} been checked
              yet.
            </h3>
            <ul className="divide-y divide-border border-y border-border">
              {uncheckedDays.slice(0, MAX_LISTED).map((d) => (
                <li key={`${d.row.employeeId}-${d.row.date}`} className={item}>
                  <span>
                    {d.row.name} ·{" "}
                    <span className="tabular-nums">
                      {formatDateKey(d.row.date)} · {formatDuration(d.totalMs)}
                    </span>
                  </span>
                  <Button
                    variant="outline"
                    className="h-11 px-3 text-sm"
                    onClick={() => onReviewDay(d.row)}
                    aria-label={`Review ${d.row.name}'s day on ${formatDateKey(d.row.date)}`}
                  >
                    Review day
                  </Button>
                </li>
              ))}
            </ul>
            {uncheckedDays.length > MAX_LISTED && (
              <p className="text-sm text-muted-foreground">
                and {uncheckedDays.length - MAX_LISTED} more in the table.
              </p>
            )}
          </section>
        )}

        <DialogFooter>
          <Button
            variant="outline"
            className="h-11 px-5 text-base"
            onClick={onExportAnyway}
          >
            Export anyway
          </Button>
          <Button className="h-11 px-5 text-base" onClick={onFix}>
            Fix first
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
