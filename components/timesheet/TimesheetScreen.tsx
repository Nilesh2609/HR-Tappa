"use client";

import { useT } from "@/components/LanguageProvider";
import { useQuery } from "convex/react";
import { ClipboardCheck, Download, Pencil, Plus, Trash2 } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { StateTag } from "@/components/StateTag";
import { RowAction } from "@/components/admin/RowAction";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { FilterField, FilterSheet } from "@/components/FilterSheet";
import { DateNav } from "@/components/DateNav";
import { Segmented } from "@/components/Segmented";
import { DateField } from "@/components/fields/DateField";
import {
  addDays,
  berlinDateKey,
  daysBetween,
  isDateKey,
  formatDateKey,
  formatDateRange,
  formatDuration,
  formatTime,
  formatWeekday,
  monthRange,
  payPeriodEndingIn,
  payPeriodMonthOf,
  relativePayPeriodLabel,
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
  PlanStateTag,
  matchPlans,
  planTimes,
  type PlanRow,
  withDayTotals,
  historyLines,
  breakSummary,
  type HoursRow,
  DetailsToggle,
  rowToggleClick,
  ShiftDetails,
  ShiftTags,
  shortDate,
  shiftFacts,
  STALE_OPEN_MS,
} from "@/components/admin/HoursCards";
import {
  ALL_PLACES,
  PlaceFilter,
  type PlaceChoice,
} from "@/components/admin/PlaceFilter";
import { PlaceTags } from "@/components/admin/StaffStatus";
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
import { AdminPage, useInAdminShell } from "@/components/admin/AdminShell";
import { BrandBar } from "@/components/BrandBar";
import { NotificationBell } from "@/components/NotificationBell";
import Link from "next/link";
import { HeaderIconButton, PageHeader } from "@/components/admin/PageHeader";
import { PeopleCheckList, PeoplePicker } from "@/components/PeoplePicker";
import { PaperSheetScan } from "@/components/timesheet/PaperSheetScan";
import { toast } from "sonner";

type Row = HoursRow;
type DateRange = { from: string; to: string }; // Berlin date keys "YYYY-MM-DD"
/**
 * Month = the pay period (21st to the 20th, `payPeriodEndingIn`), stepped like the Schedule;
 * Custom = any From–To (max 3 months). There is no Week any more (Nilesh, 2026-11-16).
 */
type Period = "month" | "custom";

const ALL = "all";
const MAX_RANGE_DAYS = 93; // must match convex/shifts.ts
// Totals strip hidden for now (Nilesh, 2026-11-15). The sums are still worked out here and
// the Excel export keeps its "Totals" sheet; set to true to show the strip again.
const SHOW_TOTALS = false;

/**
 * The Timesheet. `own`: the signed-in person's own timesheet (workers, managers, and admins
 * on /timesheet): read-only, no person / place / removed filters, no add / edit / remove. The
 * server makes sure a non-admin only ever gets their own shifts (shifts.list).
 */
export function TimesheetScreen({ own = false }: { own?: boolean }) {
  // useSearchParams needs a Suspense boundary in the App Router.
  return (
    <Suspense fallback={<LoadingBlocks />}>
      <TimesheetFromLink own={own} />
    </Suspense>
  );
}

/**
 * Links can open the Timesheet on one person and day, e.g. "fix the times" in the long-day
 * check: /timesheet?from=2026-11-06&to=2026-11-06&employee=<id> (old /admin/hours links
 * are redirected here with their query). The `key` starts the filters fresh whenever the link
 * changes (also when already on this page).
 */
function TimesheetFromLink({ own }: { own: boolean }) {
  const params = useSearchParams();
  const from = params.get("from");
  const to = params.get("to");
  const range =
    from !== null && to !== null && isDateKey(from) && isDateKey(to)
      ? { from, to }
      : null;
  return (
    <TimesheetView
      own={own}
      key={params.toString()}
      initialRange={range}
      initialEmployee={params.get("employee") ?? ALL}
    />
  );
}

/** A link's range opens as the month (pay period) when it is exactly one, otherwise as Custom. */
function periodFromLink(range: DateRange | null): {
  period: Period;
  monthStart: string | null;
  custom: DateRange | null;
} {
  if (range === null) return { period: "month", monthStart: null, custom: null };
  const monthStart = payPeriodMonthOf(range.to);
  const p = payPeriodEndingIn(monthStart);
  if (p.from === range.from && p.to === range.to)
    return { period: "month", monthStart, custom: null };
  return { period: "custom", monthStart: null, custom: range };
}

function TimesheetView({
  own,
  initialRange,
  initialEmployee,
}: {
  initialRange: DateRange | null;
  initialEmployee: string;
  own: boolean;
}) {
  const t = useT();
  const now = useNow();
  // Own timesheet: no staff list or places (admin-only queries); the name comes from `me`.
  const employees = useQuery(api.employees.list, own ? "skip" : {});
  const places = useQuery(api.locations.list, own ? "skip" : {});
  const me = useQuery(api.employees.me);
  const inShell = useInAdminShell();
  const [place, setPlace] = useState<PlaceChoice>(ALL_PLACES);
  const [fromLink] = useState(() => periodFromLink(initialRange));
  const [period, setPeriod] = useState<Period>(fromLink.period);
  const [monthStart, setMonthStart] = useState<string | null>(fromLink.monthStart); // null = this month (pay period)
  const [custom, setCustom] = useState<DateRange | null>(fromLink.custom);
  // Person filter: several people can be ticked (2026-11-21); [] = everyone.
  const [chosenPeople, setPeople] = useState<string[]>(
    initialEmployee === ALL ? [] : [initialEmployee],
  );
  const [showVoided, setShowVoided] = useState(false);
  const [dialog, setDialog] = useState<ShiftDialogMode | null>(null);
  const [toVoid, setToVoid] = useState<EditableShift | null>(null);
  const [reviewDay, setReviewDay] = useState<{
    employeeId: Id<"employees">;
    date: string;
  } | null>(null);
  const [exporting, setExporting] = useState(false);
  const [askExport, setAskExport] = useState(false);

  // A person from a link who isn't in the list (wrong or old link) is dropped (= everyone).
  const people =
    employees === undefined
      ? chosenPeople
      : chosenPeople.filter((id) => employees.some((e) => e._id === id));
  const peopleArg =
    people.length > 0 ? { employeeIds: people as Id<"employees">[] } : {};

  const today = now !== null ? berlinDateKey(now) : null;
  // The month shown is the one the pay period (21st–20th) ENDS in: today the 16th Nov → November.
  const thisMonth = today !== null ? payPeriodMonthOf(today) : null;
  const shownMonth = monthStart ?? thisMonth;
  const effective: DateRange | null =
    period === "custom"
      ? custom
      : shownMonth !== null
        ? payPeriodEndingIn(shownMonth)
        : null;
  const rangeOk =
    effective !== null &&
    daysBetween(effective.from, effective.to) >= 0 &&
    daysBetween(effective.from, effective.to) < MAX_RANGE_DAYS;

  // Where you are, as on the Schedule: "THIS MONTH · 21 Oct – 20 Nov 2026"; a custom range
  // shows only its dates.
  const relative =
    period === "month" && thisMonth !== null && shownMonth !== null
      ? relativePayPeriodLabel(thisMonth, shownMonth, t)
      : null;
  const rangeText =
    effective === null
      ? null
      : formatDateRange(effective.from, effective.to, t.locale);

  const choosePeriod = (next: Period) => {
    if (next === period) return;
    if (next === "custom") {
      // Start from what is shown, so nothing jumps.
      if (effective !== null) setCustom(effective);
    } else if (period === "custom" && custom !== null) {
      // Back to steps: the pay period that contains the custom start.
      setMonthStart(payPeriodMonthOf(custom.from));
    }
    setPeriod(next);
  };
  const step = (dir: -1 | 1) => {
    if (shownMonth !== null) {
      const m = monthRange(shownMonth);
      setMonthStart(
        monthRange(dir === -1 ? addDays(m.from, -1) : addDays(m.to, 1)).from,
      );
    }
  };
  // Jump to any date: shows the pay period that contains it.
  const jumpTo = (date: string) => {
    // While a year is being typed the field briefly holds years like 0002 or 0020: ignore.
    if (!date || date < "2000") return;
    setMonthStart(payPeriodMonthOf(date));
  };

  const listed = useQuery(
    api.shifts.list,
    // Wait for the staff list when a person is chosen, so a bad link id never reaches the server.
    effective !== null && rangeOk && (people.length === 0 || employees !== undefined)
      ? {
          from: effective.from,
          to: effective.to,
          ...peopleArg,
          ...(place !== ALL_PLACES
            ? { locationId: place as Id<"locations"> }
            : {}),
        }
      : "skip",
  );
  // Planned shifts of the same range (for the Planned column and the lines of shifts not worked).
  const plans = useQuery(
    api.rota.plannedRange,
    effective !== null && rangeOk && (people.length === 0 || employees !== undefined)
      ? {
          from: effective.from,
          to: effective.to,
          ...peopleArg,
          ...(place !== ALL_PLACES ? { locationId: place as Id<"locations"> } : {}),
        }
      : "skip",
  );
  const tooMany = listed?.tooMany === true;
  // Day totals (10-hour flag) use the page's clock, so they move on while the page is open.
  const rows =
    listed !== undefined && now !== null
      ? withDayTotals(listed.rows, now)
      : undefined;

  // Labels for the person picker (Base UI's Select shows these for the chosen value).
  const employeeItems: Record<string, string> = { [ALL]: t("Everyone") };
  for (const e of employees ?? [])
    employeeItems[e._id] = e.active
      ? e.name
      : t("{name} (deactivated)", { name: e.name });

  const peopleOptions = (employees ?? []).map((e) => ({
    id: e._id as string,
    label: employeeItems[e._id],
  }));

  const visible = (rows ?? []).filter((r) => showVoided || !r.voided);
  // Planned shifts: those that were worked sit in that shift's Planned cell; the others (still
  // ahead, missed, not coming) get their own lines. Never counted as hours, never exported.
  const matched = matchPlans(plans ?? [], rows ?? []);
  type Entry =
    | { kind: "shift"; row: Row; at: number; date: string }
    | { kind: "plan"; plan: PlanRow; at: number; date: string };
  const entries: Entry[] = [
    ...visible.map((row) => ({ kind: "shift" as const, row, at: row.clockIn, date: row.date })),
    ...matched.plannedOnly.map((plan) => ({ kind: "plan" as const, plan, at: plan.start, date: plan.date })),
  ].sort((a, b) => a.at - b.at);
  const counted = (rows ?? []).filter(
    (r) => !r.voided && r.clockOut !== undefined,
  );
  const voidedCount = (rows ?? []).filter((r) => r.voided).length;
  const openCount = (rows ?? []).filter(
    (r) => !r.voided && r.clockOut === undefined,
  ).length;

  // Totals per person: closed, non-removed shifts only (open ones have no end yet).
  const totals = new Map<
    string,
    { name: string; ms: number; shifts: number }
  >();
  for (const r of counted) {
    const tot = totals.get(r.employeeId) ?? { name: r.name, ms: 0, shifts: 0 };
    tot.ms += r.pay.netMs; // paid time: breaks and the legal minimum taken off
    tot.shifts += 1;
    totals.set(r.employeeId, tot);
  }
  const totalList = [...totals.entries()]
    .map(([id, tot]) => ({ id, ...tot }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const grandTotal = totalList.reduce((sum, tot) => sum + tot.ms, 0);
  // Totals for the people picked in the Person filter (each, even with 0h), or your own.
  // A shift running now (not a forgotten one, > 12h): its paid time so far, per person, shown
  // next to the total so "0h 0m" while someone is clocked in doesn't puzzle them
  // (Hallmark manager audit 2026-11-21). Never added to the total itself.
  const runningMs = new Map<string, number>();
  for (const r of rows ?? []) {
    if (r.voided || r.clockOut !== undefined || now === null) continue;
    if (now - r.clockIn > 12 * 60 * 60 * 1000) continue;
    runningMs.set(r.employeeId, (runningMs.get(r.employeeId) ?? 0) + r.pay.netMs);
  }
  const picked = own
    ? // Own timesheet: every row is theirs (the server makes sure of it).
      [totalList[0] ?? { id: "me", name: me?.name ?? "", ms: 0, shifts: 0 }]
    : people.map((id) => {
        const tot = totals.get(id);
        const name = employees?.find((e) => e._id === id)?.name ?? "";
        return { id, name, ms: tot?.ms ?? 0, shifts: tot?.shifts ?? 0 };
      });
  // Things that make the Excel file wrong for the accountant; asked about before exporting.
  const issues = exportIssues(visible);
  const issueCount = issues.noClockOut.length + issues.uncheckedDays.length;

  async function runExport() {
    if (effective === null) return;
    setAskExport(false);
    setExporting(true);
    try {
      // Exports exactly what the table shows (same range, person, place and removed setting).
      await downloadHoursXlsx({
        from: effective.from,
        to: effective.to,
        employeeName: own
          ? (me?.name ?? null)
          : people.length === 1
            ? (employees?.find((e) => e._id === people[0])?.name ?? null)
            : null,
        placeName:
          place === ALL_PLACES
            ? null
            : (places?.find((p) => p._id === place)?.name ?? null),
        rows: visible.map((r) => ({
          ...r,
          historyLines: historyLines(r, t),
          breakMs: r.pay.breakMs,
          paidMs: r.pay.netMs,
          breakNote: breakSummary(r, now ?? Date.now(), t),
        })),
        t,
      });
    } catch {
      toast.error(t("Couldn't create the Excel file. Please try again."));
    } finally {
      setExporting(false);
    }
  }
  const editRow = (r: Row) => setDialog({ kind: "edit", shift: { ...r, breaksKnown: true } });
  const reviewRow = (r: Row) =>
    setReviewDay({ employeeId: r.employeeId, date: r.date });

  // Period (Month | Custom) and its dates: inline in the toolbar from 640px, inside the
  // Filter dialog on phones. `sfx` keeps the field ids unique when both are on the page.
  const periodControls = (sfx: string) => (
    <>
            <Segmented
              label={t("Period")}
              options={[
                { value: "month", label: t("Month") },
                { value: "custom", label: t("Custom") },
              ]}
              value={period}
              onChange={choosePeriod}
            />
            {period === "custom" && custom !== null ? (
              // Any range up to 3 months: From and To as day fields (‹ › a day, calendar).
              <div className="flex w-full flex-wrap items-center gap-x-3 gap-y-2 sm:w-auto">
                <div className="flex w-full items-center gap-2 sm:w-auto">
                  <Label htmlFor={`range-from${sfx}`} className="w-10 shrink-0 sm:w-auto">
                    {t("From")}
                  </Label>
                  <DateField
                    id={`range-from${sfx}`}
                    label={t("From")}
                    value={custom.from}
                    max={custom.to}
                    onChange={(from) => setCustom({ ...custom, from })}
                    className="flex-1 sm:w-72 sm:flex-none sm:shrink-0"
                  />
                </div>
                <div className="flex w-full items-center gap-2 sm:w-auto">
                  <Label htmlFor={`range-to${sfx}`} className="w-10 shrink-0 sm:w-auto">
                    {t("To")}
                  </Label>
                  <DateField
                    id={`range-to${sfx}`}
                    label={t("To")}
                    value={custom.to}
                    min={custom.from}
                    onChange={(to) => setCustom({ ...custom, to })}
                    className="flex-1 sm:w-72 sm:flex-none sm:shrink-0"
                  />
                </div>
              </div>
            ) : (
              rangeText !== null &&
              shownMonth !== null && (
                <DateNav
                  className="w-full sm:w-auto"
                  unit="month"
                  range={rangeText}
                  onStep={step}
                  atToday={shownMonth === thisMonth}
                  onToday={() => setMonthStart(null)}
                  jump={{ value: shownMonth, onChange: jumpTo }}
                />
              )
            )}
    </>
  );

  // Paper sheet camera (admins, every screen size; Nilesh 2026-11-21): photo → read → check →
  // added as worked shifts. Filed under the period (and place) shown.
  const paperScan = (size: "header" | "phone") =>
    !own && rangeOk && effective !== null ? (
      <PaperSheetScan
        size={size}
        from={effective.from}
        to={effective.to}
        placeId={place !== ALL_PLACES ? (place as Id<"locations">) : undefined}
        staff={peopleOptions}
        places={places}
      />
    ) : null;

  // "Add worked shift": deactivated people too (e.g. a missing shift from their last week).
  const openAddShift = () =>
    employees &&
    places &&
    today !== null &&
    setDialog({
      kind: "add",
      today,
      employees: employees.map((e) => ({
        ...e,
        name: employeeItems[e._id] ?? e.name,
      })),
      places,
      defaultPlace: place !== ALL_PLACES ? (place as Id<"locations">) : undefined,
    });

  return (
    <>
    {/* Workers see this page without the admin frame: their own top bar, back to My shifts. */}
    {own && !inShell && (
      <BrandBar href="/me">
        <Link
          href="/me"
          className="label-mono inline-flex h-11 items-center px-2 text-sm whitespace-nowrap underline underline-offset-4 hover:text-brand"
        >
          {t("My shifts")}
        </Link>
        <NotificationBell />
      </BrandBar>
    )}
    <AdminPage>
      <PageHeader
        title={t("Timesheet")}
        description={
          rangeText !== null && (
            <>
              {relative !== null && (
                <>
                  {/* Phones: the dates only (Nilesh 2026-11-21). */}
                  <span className="label-mono text-sm max-sm:hidden">{relative}</span>
                  <span aria-hidden className="max-sm:hidden"> · </span>
                  <span className="sr-only">, </span>
                </>
              )}
              {/* The dates never break mid-range ("Diese Abrechnungsperiode" is long). */}
              <span className="text-sm font-medium whitespace-nowrap text-foreground">
                {rangeText}
              </span>
            </>
          )
        }
        // Phones (Nilesh 2026-11-21): "+" and the filter icon side by side on the title line;
        // period, dates, filters and Export sit in the Filter dialog.
        phoneActions={
          <>
            {!own && (
              <HeaderIconButton
                label={t("Add worked shift")}
                tip={t("Add a worked shift by hand")}
                disabled={employees === undefined || places === undefined || today === null}
                onClick={openAddShift}
              >
                <Plus aria-hidden className="size-5" />
              </HeaderIconButton>
            )}
            {paperScan("phone")}
            {/* Phones: period, dates, filters and Export sit in the Filter dialog, whose icon
                button sits next to the main action (filter first, then export). */}
            <FilterSheet
              iconOnly
              active={
                own
                  ? 0
                  : (place !== ALL_PLACES ? 1 : 0) +
                    (people.length > 0 ? 1 : 0) +
                    (showVoided ? 1 : 0)
              }
              onReset={
                own
                  ? undefined
                  : () => {
                      setPlace(ALL_PLACES);
                      setPeople([]);
                      setShowVoided(false);
                    }
              }
              exportAction={{
                label: exporting ? t("Preparing…") : t("Export to Excel"),
                disabled: rows === undefined || visible.length === 0 || exporting,
                onClick: () => (issueCount > 0 ? setAskExport(true) : void runExport()),
              }}
            >
              <FilterField label={t("Period")}>
                <div className="flex flex-col gap-2">{periodControls("-sheet")}</div>
              </FilterField>
              {!rangeOk && effective !== null && (
                <p role="alert" className="text-sm font-medium text-destructive">
                  {daysBetween(effective.from, effective.to) < 0
                    ? t("The start date must be before the end date.")
                    : t("Pick a range of 3 months or less.")}
                </p>
              )}
              {!own && (
                <>
              {places !== undefined && places.length > 1 && (
                <PlaceFilter
                  label={t("Place")}
                  places={places}
                  value={place}
                  onChange={setPlace}
                />
              )}
              <PeopleCheckList
                label={t("Person")}
                people={peopleOptions}
                value={people}
                onChange={setPeople}
              />
              <label className="flex min-h-11 items-center gap-3 text-base">
                <input
                  type="checkbox"
                  className="size-5 accent-foreground"
                  checked={showVoided}
                  onChange={(e) => setShowVoided(e.target.checked)}
                />
                {t("Show removed shifts")}
                {voidedCount > 0 && (
                  <span className="text-muted-foreground">({voidedCount})</span>
                )}
              </label>
                </>
              )}
            </FilterSheet>
          </>
        }
        actions={
          <>
            {/* Main action (maroon, as Schedule's "Plan schedule"), rightmost from 640px.
                Export is the quiet second action. */}
            {!own && (
            <Button
              variant="brand"
              className="h-11 px-5 text-base sm:order-last"
              disabled={
                employees === undefined ||
                places === undefined ||
                today === null
              }
              onClick={openAddShift}
            >
              <Plus aria-hidden className="size-4" /> {t("Add worked shift")}
            </Button>
            )}
            {paperScan("header")}
            <Button
              variant="outline"
              className="h-11 px-5 text-base"
              disabled={rows === undefined || visible.length === 0 || exporting}
              onClick={() =>
                issueCount > 0 ? setAskExport(true) : void runExport()
              }
            >
              <Download aria-hidden className="size-4" />
              {exporting ? t("Preparing…") : t("Export to Excel")}
            </Button>
          </>
        }
      />

      {/* One compact toolbar like the Schedule (2026-11-15): period + dates, then place, person
          and "Removed", one row from 1280px (filters pushed right), up to two rows below,
          stacked on phones. No visible PLACE / PERSON labels: screen readers still get them. */}
      <section
        aria-label={t("Period and filters")}
        className="hidden flex-col gap-3 sm:flex"
      >
        <div className="hidden flex-wrap items-center gap-x-2 gap-y-2 sm:flex">
          <div className="flex w-full min-w-0 flex-wrap items-center gap-x-2 gap-y-2 sm:w-auto">
            {periodControls("")}
          </div>
          <div className="hidden flex-wrap items-center gap-2 sm:flex xl:ml-auto">
            {places !== undefined && places.length > 1 && (
              <PlaceFilter
                label={t("Place")}
                hideLabel
                places={places}
                value={place}
                onChange={setPlace}
              />
            )}
            {!own && (
            <div>
              <Label htmlFor="employee-filter" className="sr-only">
                {t("Person")}
              </Label>
              <PeoplePicker
                id="employee-filter"
                people={peopleOptions}
                value={people}
                onChange={setPeople}
              />
            </div>
            )}
            {!own && (
            <div className="contents">
            <label
              title={t("Show removed shifts")}
              className="flex h-11 items-center gap-2 text-sm text-muted-foreground"
            >
              <input
                type="checkbox"
                className="size-5 accent-foreground"
                checked={showVoided}
                onChange={(e) => setShowVoided(e.target.checked)}
              />
              <span aria-hidden>{t("Removed")}</span>
              <span className="sr-only">{t("Show removed shifts")}</span>
              {voidedCount > 0 && <span>({voidedCount})</span>}
            </label>
            </div>
            )}
          </div>
        </div>
        {!rangeOk && effective !== null && (
          <p role="alert" className="hidden text-sm font-medium text-destructive sm:block">
            {daysBetween(effective.from, effective.to) < 0
              ? t("The start date must be before the end date.")
              : t("Pick a range of 3 months or less.")}
          </p>
        )}
      </section>


      {tooMany ? (
        <p role="alert" className="py-6 text-center text-lg">
          {t(
            "Too many shifts to show at once. Pick a shorter period, one person or one place.",
          )}
        </p>
      ) : rows === undefined || now === null ? (
        rangeOk && <LoadingBlocks />
      ) : (
        // Very wide screens (≥1536px): table on the left, totals beside it, staying in view.
        // Otherwise totals sit above the table (names in columns), so the table keeps its
        // full width.
        <div
          className={
            SHOW_TOTALS
              ? "grid items-start gap-x-10 gap-y-6 2xl:grid-cols-[minmax(0,1fr)_22rem]"
              : "grid items-start gap-y-3"
          }
        >
          {/* Total for the people picked, or for yourself on your own timesheet (2026-11-21):
              phones and laptops alike, the "Everyone" strip above stays hidden. */}
          {picked.length > 0 && (
            <section
              aria-labelledby="picked-total-heading"
              className="border-t border-foreground"
            >
              <h2 id="picked-total-heading" className="sr-only">
                {t("Total")}
              </h2>
              <ul>
                {picked.map((tot) => (
                  <li
                    key={tot.id}
                    className="flex flex-wrap items-baseline justify-between gap-x-3 border-b border-border px-1 py-2"
                  >
                    <span className="text-base font-medium">
                      {picked.length === 1 ? t("Total time worked") : tot.name}
                    </span>
                    <span className="text-base tabular-nums">
                      <span className="font-bold">{formatDuration(tot.ms)}</span>
                      <span className="text-muted-foreground">
                        {" "}
                        · {t.plural(tot.shifts, "{n} shift", "{n} shifts")}
                      </span>
                      {(own ? [...runningMs.values()].reduce((a, b) => a + b, 0) : runningMs.get(tot.id) ?? 0) > 0 && (
                        <span className="text-muted-foreground">
                          {" "}
                          ·{" "}
                          {t("+{duration} so far (still clocked in)", {
                            duration: formatDuration(
                              own
                                ? [...runningMs.values()].reduce((a, b) => a + b, 0)
                                : runningMs.get(tot.id) ?? 0,
                            ),
                          })}
                        </span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
              {picked.length > 1 && (
                <p className="flex items-baseline justify-between gap-3 border-b border-foreground px-1 py-2">
                  <span className="text-base font-bold">{t("Together")}</span>
                  <span className="text-base font-bold tabular-nums">
                    {formatDuration(picked.reduce((sum, tot) => sum + tot.ms, 0))}
                  </span>
                </p>
              )}
            </section>
          )}
          {/* Strip hidden: the "not counted" hint stays as a quiet line, only when it matters. */}
          {!SHOW_TOTALS && openCount > 0 && (
            <p className="text-sm text-muted-foreground">
              {t.rich(
                "<b>{n}</b> without clock-out, not counted in the hours.",
                { b: (c) => <span className="font-bold text-foreground">{c}</span> },
                { n: openCount },
              )}
            </p>
          )}
          {SHOW_TOTALS && (
          <section
            aria-labelledby="totals-heading"
            className="border-t border-foreground 2xl:sticky 2xl:top-6 2xl:order-2"
          >
            {/* Print-like ruled strip (no card): heading and the "not counted" count on one line. */}
            <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 px-1">
              <h2 id="totals-heading" className="label-mono text-sm">
                {t("Totals")}
              </h2>
              {openCount > 0 && (
                <span className="label-mono text-xs text-muted-foreground">
                  {t.rich(
                    "<b>{n}</b> without clock-out · not counted",
                    { b: (c) => <span className="font-bold text-foreground">{c}</span> },
                    { n: openCount },
                  )}
                </span>
              )}
            </div>
            {totalList.length === 0 ? (
              <p className="border-t border-border px-1 py-2 text-base text-muted-foreground">
                {t("No finished shifts in this range.")}
              </p>
            ) : (
              <>
                {/* Names flow into columns when the strip is wide (above the table). */}
                <ul className="gap-x-10 border-t border-border sm:columns-2 lg:columns-3 2xl:columns-1">
                  {totalList.map((tot) => (
                    <li
                      key={tot.id}
                      className="flex break-inside-avoid items-baseline justify-between gap-3 border-b border-border px-1 py-2"
                    >
                      <span className="text-base font-medium">{tot.name}</span>
                      <span className="text-base tabular-nums">
                        <span className="font-semibold">
                          {formatDuration(tot.ms)}
                        </span>
                        <span className="text-muted-foreground">
                          {" "}
                          · {t.plural(tot.shifts, "{n} shift", "{n} shifts")}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
                {totalList.length > 1 && (
                  // Full width: the rule runs under every column and the total lines up
                  // with the right edge of the last column (audit #6).
                  <p className="flex items-baseline justify-between gap-3 border-t border-foreground px-1 py-2">
                    <span className="text-base font-bold">{t("Everyone")}</span>
                    <span className="text-base font-bold tabular-nums">
                      {formatDuration(grandTotal)}
                    </span>
                  </p>
                )}
              </>
            )}
          </section>
          )}

          <div className="min-w-0 2xl:order-1">
            {/* Phones: one list per day (like the Schedule). Wider screens: the table. */}
            <div className="sm:hidden">
              {entries.length === 0 ? (
                <p className="border-t border-foreground py-6 text-center text-lg text-muted-foreground">
                  {t("No worked shifts in this range.")}
                </p>
              ) : (
                <HoursCards
                  rows={visible}
                  now={now}
                  today={today}
                  plannedFor={matched.byShift}
                  plannedOnly={matched.plannedOnly}
                  readOnly={own}
                  onEdit={editRow}
                  onVoid={(r) => setToVoid(r)}
                  onReviewDay={own ? undefined : reviewRow}
                />
              )}
            </div>
            <div className="hidden overflow-x-auto border-t border-foreground sm:block">
              {/* Fixed column widths: every row lines up and Notes takes what's left, so
                  there's no gap before the actions. Below ~1100px it scrolls sideways. The table
                  always stays; with nothing to show it holds an empty-state row. */}
              {/* Own timesheet: every row would repeat their own name, so the Name column is
                  hidden (first cell of every row; Hallmark audit 2026-11-21). */}
              <Table
                className={`table-fixed ${own ? "min-w-[40rem] xl:min-w-[54rem] [&_tr>*:first-child:not([colspan])]:hidden" : "min-w-[52rem] xl:min-w-[64rem]"}`}
              >
                <colgroup>
                  {!own && <col className="w-[10.5rem]" />}
                  <col className="w-[10rem]" />
                  <col className="w-[7rem]" />
                  <col className="w-[8rem]" />
                  <col className="w-[6.5rem]" />
                  <col />
                  {/* Below 1280px the actions column folds away and Edit / Remove / Review
                      sit in the row's details, so the table fits a 1024px screen without
                      hiding them off to the right (Hallmark audit 2026-11-21). */}
                  <col className="w-0 xl:w-[9.5rem]" />
                  <col className="w-12" />
                </colgroup>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("Name")}</TableHead>
                    <TableHead>{t("Date")}</TableHead>
                    <TableHead>{t("Place")}</TableHead>
                    <TableHead>{t("Planned")}</TableHead>
                    <TableHead className="text-right">{t("Duration")}</TableHead>
                    <TableHead className="pl-4">{t("Notes")}</TableHead>
                    <TableHead className="max-xl:p-0">
                      <span className="sr-only">{t("Actions")}</span>
                    </TableHead>
                    <TableHead>
                      <span className="sr-only">{t("Details")}</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {entries.length === 0 && (
                    <TableRow className="hover:bg-transparent">
                      <TableCell
                        colSpan={8}
                        className="py-10 text-center text-base text-muted-foreground"
                      >
                        {t("No worked shifts in this range.")}
                      </TableCell>
                    </TableRow>
                  )}
                  {entries.map((en, i) => {
                    const firstOfDay = i === 0 || entries[i - 1].date !== en.date;
                    const withYear =
                      entries[0].date.slice(0, 4) !==
                      entries[entries.length - 1].date.slice(0, 4);
                    return en.kind === "shift" ? (
                      <ShiftRow
                        key={en.row._id}
                        row={en.row}
                        now={now}
                        planned={matched.byShift.get(en.row._id)}
                        isToday={en.row.date === today}
                        firstOfDay={firstOfDay}
                        withYear={withYear}
                        readOnly={own}
                        onEdit={() => editRow(en.row)}
                        onVoid={() => setToVoid(en.row)}
                        onReviewDay={reviewRow}
                      />
                    ) : (
                      <PlannedOnlyRow
                        key={en.plan._id}
                        plan={en.plan}
                        now={now}
                        isToday={en.plan.date === today}
                        firstOfDay={firstOfDay}
                        withYear={withYear}
                      />
                    );
                  })}
                </TableBody>
              </Table>
            </div>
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
    </>
  );
}

/** Every cell's first line is one control tall, so text, tags and buttons sit on one line. */
const LINE = "flex min-h-11 items-center";

function ShiftRow({
  row: r,
  now,
  planned,
  readOnly = false,
  isToday,
  firstOfDay,
  withYear,
  onEdit,
  onVoid,
  onReviewDay,
}: {
  row: Row;
  now: number;
  planned?: PlanRow[]; // the planned shifts this worked shift covers
  readOnly?: boolean; // own timesheet: no Review / Edit / Remove
  isToday: boolean;
  firstOfDay: boolean; // first shift of a new day: a firmer line above
  withYear: boolean; // the list crosses a year: dates get their year
  onEdit: () => void;
  onVoid: () => void;
  onReviewDay: (row: Row) => void;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const f = shiftFacts(r, now);
  const detailsId = `shift-details-${r._id}`;
  const toggle = () => setOpen((o) => !o);
  return (
    <>
      <TableRow
        onClick={rowToggleClick(toggle)}
        className={`cursor-pointer [&>td]:align-top ${isToday ? "bg-today-row hover:bg-today-row has-aria-expanded:bg-today-row" : ""} ${firstOfDay ? "[&>td]:border-t-2 [&>td]:border-t-foreground" : ""} ${
          open ? "border-b-0" : ""
        } ${r.voided ? "text-muted-foreground line-through" : ""}`}
      >
        <TableCell className="font-medium">
          <div className={LINE}>
            <span className="truncate" title={r.name}>
              {r.name}
            </span>
          </div>
        </TableCell>
        <TableCell className="label-mono text-sm">
          {/* On every row now that Name comes first; "· Today" stays on the same line. */}
          <div className={`${LINE} gap-x-1 whitespace-nowrap`}>
            <span>{shortDate(r, withYear, t)}</span>
            {/* Today = the tinted row (Nilesh 2026-11-20); the word stays for screen readers. */}
            {isToday && <span className="sr-only">· {t("Today")}</span>}
          </div>
        </TableCell>
        <TableCell>
          {/* The place's colour tag, as on Staff and the Schedule (word always shown). */}
          <div className={LINE}>
            {r.locationName ? (
              <PlaceTags names={[r.locationName]} />
            ) : (
              <span className="text-muted-foreground">–</span>
            )}
          </div>
        </TableCell>
        <TableCell className="text-sm tabular-nums">
          <div className={LINE}>
            {planned && planned.length > 0 ? (
              planned.map((p) => planTimes(p, t)).join(", ")
            ) : (
              <span className="text-muted-foreground">–</span>
            )}
          </div>
        </TableCell>
        <TableCell className="text-right font-semibold tabular-nums">
          <div className={`${LINE} justify-end`}>
            {/* Paid time: breaks and the legal minimum taken off (details say how). */}
            {r.clockOut === undefined ? "–" : formatDuration(r.pay.netMs)}
          </div>
        </TableCell>
        <TableCell className="pl-4">
          {/* Tags only; In / Out, the reason, old times and changes are in the details. */}
          <div className={`${LINE} flex-wrap gap-1.5`}>
            <ShiftTags row={r} now={now} />
          </div>
        </TableCell>
        <TableCell className="no-underline max-xl:p-0">
          {!r.voided && !readOnly && (
            // Quiet text buttons, so a long table isn't a wall of buttons. Review only when
            // that day is over 10 hours and nobody has checked it yet (rule 11).
            <div className={`${LINE} justify-end max-xl:hidden`}>
              {f.needsCheck && (
                <RowAction
                  className="text-brand"
                  onClick={() => onReviewDay(r)}
                  aria-label={t("Review {name}'s day on {date}", {
                    name: r.name,
                    date: formatDateKey(r.date),
                  })}
                  label={t("Review")}
                  tip={t("Review: check this day over 10 hours")}
                  icon={<ClipboardCheck aria-hidden className="size-5" />}
                />
              )}
              <RowAction
                onClick={onEdit}
                aria-label={t("Edit {name}'s shift on {date}", {
                  name: r.name,
                  date: formatDateKey(r.date),
                })}
                label={t("Edit")}
                tip={t("Edit: times, breaks or place")}
                icon={<Pencil aria-hidden className="size-5" />}
              />
              <RowAction
                tone="danger"
                onClick={onVoid}
                aria-label={t("Remove {name}'s shift on {date}", {
                  name: r.name,
                  date: formatDateKey(r.date),
                })}
                label={t("Remove")}
                tip={t("Remove: takes the shift out of the hours (kept in the history)")}
                icon={<Trash2 aria-hidden className="size-5" />}
              />
            </div>
          )}
        </TableCell>
        <TableCell className="px-0">
          <div className={`${LINE} justify-end`}>
            <DetailsToggle open={open} controls={detailsId} onToggle={toggle} name={r.name} />
          </div>
        </TableCell>
      </TableRow>
      {open && (
        <TableRow
          className={isToday ? "bg-today-row hover:bg-today-row" : "bg-muted/50 hover:bg-muted/50"}
        >
          <TableCell aria-hidden />
          <TableCell colSpan={6} className="whitespace-normal pt-0 pb-3">
            <ShiftDetails
              row={r}
              now={now}
              id={detailsId}
              onReviewDay={readOnly ? undefined : onReviewDay}
            />
            {!r.voided && !readOnly && (
              <div className="mt-2 flex flex-wrap gap-2 xl:hidden">
                <Button variant="outline" className="h-11 px-4" onClick={onEdit}>
                  {t("Edit")}
                </Button>
                <Button
                  variant="outline"
                  className="h-11 px-4 text-muted-foreground hover:text-brand"
                  onClick={onVoid}
                >
                  {t("Remove")}
                </Button>
              </div>
            )}
          </TableCell>
        </TableRow>
      )}
    </>
  );
}

/**
 * A planned shift nobody worked: still ahead, missed, or marked not coming. A quiet row with
 * the planned times; no hours, no actions (plans are changed on the Schedule).
 */
function PlannedOnlyRow({
  plan: p,
  now,
  isToday,
  firstOfDay,
  withYear,
}: {
  plan: PlanRow;
  now: number;
  isToday: boolean;
  firstOfDay: boolean;
  withYear: boolean;
}) {
  const t = useT();
  const [y, m, d] = p.date.split("-");
  return (
    <TableRow
      className={`text-muted-foreground [&>td]:align-top ${isToday ? "bg-today-row hover:bg-today-row" : ""} ${firstOfDay ? "[&>td]:border-t-2 [&>td]:border-t-foreground" : ""}`}
    >
      <TableCell className="font-medium text-foreground">
        <div className={LINE}>
          <span className="truncate" title={p.name}>
            {p.name}
          </span>
        </div>
      </TableCell>
      <TableCell className="label-mono text-sm">
        <div className={`${LINE} gap-x-1 whitespace-nowrap`}>
          <span>{`${formatWeekday(p.start, t.locale)} ${d}.${m}.${withYear ? y : ""}`}</span>
          {/* Today = the tinted row (Nilesh 2026-11-20); the word stays for screen readers. */}
            {isToday && <span className="sr-only">· {t("Today")}</span>}
        </div>
      </TableCell>
      <TableCell>
        <div className={LINE}>
          {p.locationName ? <PlaceTags names={[p.locationName]} /> : <span>–</span>}
        </div>
      </TableCell>
      <TableCell className="text-sm tabular-nums">
        <div className={LINE}>{planTimes(p, t)}</div>
      </TableCell>
      <TableCell className="text-right">
        <div className={`${LINE} justify-end`}>–</div>
      </TableCell>
      <TableCell className="pl-4" colSpan={3}>
        <div className={`${LINE} flex-wrap gap-1.5`}>
          <PlanStateTag plan={p} now={now} />
          {p.absenceReason && <span className="text-sm">{p.absenceReason}</span>}
        </div>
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
  const t = useT();
  const { noClockOut, uncheckedDays } = issues;
  const item = "flex items-center justify-between gap-3 py-1";
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onFix()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("Check before you export")}</DialogTitle>
          <DialogDescription>
            {t(
              "The file would be missing hours or have days nobody has checked. Fix them first, or export anyway.",
            )}
          </DialogDescription>
        </DialogHeader>

        {noClockOut.length > 0 && (
          <section aria-labelledby="export-open" className="grid gap-1">
            <h3 id="export-open" className="font-bold">
              {t.plural(
                noClockOut.length,
                "{n} shift has no clock-out time, so its hours are missing from the file (still clocked in, or forgot to clock out).",
                "{n} shifts have no clock-out time, so their hours are missing from the file (still clocked in, or forgot to clock out).",
              )}
            </h3>
            <ul className="divide-y divide-border border-y border-border">
              {noClockOut.slice(0, MAX_LISTED).map((r) => (
                <li key={r._id} className={item}>
                  <span>
                    {r.name} ·{" "}
                    <span className="tabular-nums">
                      {t("{date} from {time}", {
                        date: formatDateKey(r.date),
                        time: formatTime(r.clockIn),
                      })}
                    </span>
                  </span>
                  {/* Still at work: nothing to fix yet. Forgot (over 12h): add the time. */}
                  {now - r.clockIn > STALE_OPEN_MS ? (
                    <Button
                      variant="outline"
                      className="h-11 px-3 text-sm"
                      onClick={() => onAddClockOut(r)}
                      aria-label={t("Add the clock-out time for {name} on {date}", {
                        name: r.name,
                        date: formatDateKey(r.date),
                      })}
                    >
                      {t("Add clock-out time")}
                    </Button>
                  ) : (
                    <StateTag tone="live">{t("Still clocked in")}</StateTag>
                  )}
                </li>
              ))}
            </ul>
            {noClockOut.length > MAX_LISTED && (
              <p className="text-sm text-muted-foreground">
                {t("and {n} more in the table.", { n: noClockOut.length - MAX_LISTED })}
              </p>
            )}
          </section>
        )}

        {uncheckedDays.length > 0 && (
          <section aria-labelledby="export-days" className="grid gap-1">
            <h3 id="export-days" className="font-bold">
              {t.plural(
                uncheckedDays.length,
                "{n} day over 10 hours hasn't been checked yet.",
                "{n} days over 10 hours haven't been checked yet.",
              )}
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
                    aria-label={t("Review {name}'s day on {date}", {
                      name: d.row.name,
                      date: formatDateKey(d.row.date),
                    })}
                  >
                    {t("Review day")}
                  </Button>
                </li>
              ))}
            </ul>
            {uncheckedDays.length > MAX_LISTED && (
              <p className="text-sm text-muted-foreground">
                {t("and {n} more in the table.", { n: uncheckedDays.length - MAX_LISTED })}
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
            {t("Export anyway")}
          </Button>
          <Button variant="brand" className="h-11 px-5 text-base" onClick={onFix}>
            {t("Fix first")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
