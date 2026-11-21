"use client";

import { useT } from "@/components/LanguageProvider";
import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { StateTag } from "@/components/StateTag";
import { RowAction } from "@/components/admin/RowAction";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  EmployeeDialog,
  type EditableEmployee,
} from "@/components/admin/EmployeeDialog";
import { FilterField, FilterSheet } from "@/components/FilterSheet";
import { Input } from "@/components/ui/input";
import {
  PlaceTags,
  STATUS_ORDER,
  StatusTag,
  statusLabel,
  type StaffStatus,
} from "@/components/admin/StaffStatus";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { rowToggleClick } from "@/components/admin/HoursCards";
import { Pencil, Plus, UserCheck, UserX } from "lucide-react";
import { cn } from "@/lib/utils";
import { Label } from "@/components/ui/label";
import {
  ALL_PLACES,
  PlaceFilter,
  type PlaceChoice,
} from "@/components/admin/PlaceFilter";
import { errorMessage } from "@/lib/errors";
import { AdminPage } from "@/components/admin/AdminShell";
import { HeaderIconButton, PageHeader } from "@/components/admin/PageHeader";
import type { T } from "@/components/LanguageProvider";

/** Lowercase, accents removed, ß → ss: so "jurgen" finds "Jürgen" and "weiss" finds "Weiß". */
function forSearch(text: string): string {
  return text
    .toLowerCase()
    .replace(/ß/g, "ss")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "");
}

type Row = EditableEmployee & {
  active: boolean;
  signedIn: boolean;
  locationNames: string[];
  status: StaffStatus;
  jobName?: string;
  note?: string;
};

const GROUPS = [{ role: "admin" }, { role: "manager" }, { role: "worker" }] as const;

// Group heading, and the header count ("1 admin", "8 workers").
const groupName = (role: "admin" | "manager" | "worker", t: T) =>
  role === "admin" ? t("Admins") : role === "manager" ? t("Managers") : t("Workers");
const groupCount = (role: "admin" | "manager" | "worker", n: number, t: T) =>
  role === "admin"
    ? t.plural(n, "{n} admin", "{n} admins")
    : role === "manager"
      ? t.plural(n, "{n} manager", "{n} managers")
      : t.plural(n, "{n} worker", "{n} workers");

// Status filter: any status, one of the staff statuses (active people), or deactivated.
const ANY_STATUS = "any";

export default function EmployeesPage() {
  const t = useT();
  const STATUS_ITEMS: Record<string, string> = {
    [ANY_STATUS]: t("Any status"),
    ...Object.fromEntries(STATUS_ORDER.map((s) => [s, statusLabel(s, t)])),
    deactivated: t("Deactivated"),
  };
  const employees = useQuery(api.employees.list);
  const places = useQuery(api.locations.list);
  const setActive = useMutation(api.employees.setActive);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<EditableEmployee | null>(null);
  const [toDeactivate, setToDeactivate] = useState<Row | null>(null);
  // Reactivating asks first too (Nilesh 2026-11-21: confirm before every row action).
  const [toReactivate, setToReactivate] = useState<Row | null>(null);
  // When the deactivate dialog opened: their planned shifts from then on get removed.
  const [deactivateFrom, setDeactivateFrom] = useState(0);
  const plansToRemove = useQuery(
    api.employees.plannedFrom,
    toDeactivate !== null
      ? { id: toDeactivate._id, from: deactivateFrom }
      : "skip",
  );
  const [search, setSearch] = useState("");
  const [place, setPlace] = useState<PlaceChoice>(ALL_PLACES);
  const [statusFilter, setStatusFilter] = useState<string>(ANY_STATUS);

  function openAdd() {
    setEditing(null);
    setDialogOpen(true);
  }
  function openEdit(row: Row) {
    setEditing(row);
    setDialogOpen(true);
  }

  async function changeActive(
    id: Id<"employees">,
    name: string,
    active: boolean,
  ) {
    try {
      const removed = await setActive({ id, active });
      toast.success(
        active
          ? t("{name} is active again", { name })
          : removed > 0
            ? t.plural(
                removed,
                "{name} is deactivated. {n} planned shift removed from the schedule.",
                "{name} is deactivated. {n} planned shifts removed from the schedule.",
                { name },
              )
            : t("{name} is deactivated", { name }),
      );
    } catch (err) {
      toast.error(t.message(errorMessage(err)));
    }
  }

  const term = forSearch(search.trim());
  const atPlace = (e: Row) =>
    place === ALL_PLACES ||
    (e.locationIds ?? []).includes(place as Id<"locations">);
  const hasStatus = (e: Row) =>
    statusFilter === ANY_STATUS ||
    (statusFilter === "deactivated"
      ? !e.active
      : e.active && e.status === statusFilter);
  const shown = (employees ?? []).filter(
    (e) =>
      atPlace(e) &&
      hasStatus(e) &&
      (term === "" || forSearch(`${e.name} ${e.email}`).includes(term)),
  );
  const filtering =
    term !== "" || place !== ALL_PLACES || statusFilter !== ANY_STATUS;
  const placeName = places?.find((p) => p._id === place)?.name;
  const clearFilters = () => {
    setSearch("");
    setPlace(ALL_PLACES);
    setStatusFilter(ANY_STATUS);
  };

  // Header counts in words: "10 PEOPLE · 1 ADMIN · 1 MANAGER · 8 WORKERS (· 2 DEACTIVATED)".
  const active = (employees ?? []).filter((e) => e.active);
  const deactivatedCount = (employees?.length ?? 0) - active.length;
  const counts = [
    t.plural(active.length, "{n} person", "{n} people"),
    ...GROUPS.map((g) =>
      groupCount(g.role, active.filter((e) => e.role === g.role).length, t),
    ),
    ...(deactivatedCount > 0
      ? [t("{n} deactivated", { n: deactivatedCount })]
      : []),
  ];

  const onDeactivate = (e: Row) => {
    setDeactivateFrom(Date.now());
    setToDeactivate(e);
  };

  return (
    <AdminPage>
      <PageHeader
        title={t("Staff")}
        description={
          employees && (
            // Phones: no count line (Nilesh 2026-11-21).
            <span className="label-mono text-sm max-sm:hidden">
              {counts.map((c, i) => (
                <span key={c}>
                  {i > 0 && " · "}
                  <span className="whitespace-nowrap">{c}</span>
                </span>
              ))}
            </span>
          )
        }
        actions={
          // Main action (maroon, same exception as "Plan schedule" / "Add worked shift").
          <Button variant="brand" className="h-11 px-5 text-base" onClick={openAdd}>
            <Plus aria-hidden className="size-4" /> {t("Add person")}
          </Button>
        }
        // Phones (Nilesh 2026-11-21): "+" and the filter icon side by side on the title line;
        // place and status sit in the Filter dialog, the search stays on the page.
        phoneActions={
          <>
            <HeaderIconButton
              label={t("Add person")}
              tip={t("Add a person to the staff")}
              onClick={openAdd}
            >
              <Plus aria-hidden className="size-5" />
            </HeaderIconButton>
            <FilterSheet
              iconOnly
              active={(place !== ALL_PLACES ? 1 : 0) + (statusFilter !== ANY_STATUS ? 1 : 0)}
              onReset={() => {
                setPlace(ALL_PLACES);
                setStatusFilter(ANY_STATUS);
              }}
            >
              {places !== undefined && places.length > 1 && (
                <PlaceFilter
                  label={t("Works at")}
                  places={places}
                  value={place}
                  onChange={setPlace}
                />
              )}
              <FilterField label={t("Status")} htmlFor="status-filter-sheet">
                <Select
                  items={STATUS_ITEMS}
                  value={statusFilter}
                  onValueChange={(value) =>
                    setStatusFilter(typeof value === "string" ? value : ANY_STATUS)
                  }
                >
                  <SelectTrigger id="status-filter-sheet" className="h-11 w-full text-base">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(STATUS_ITEMS).map(([value, label]) => (
                      <SelectItem key={value} value={value}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FilterField>
            </FilterSheet>
          </>
        }
      />

      {employees === undefined ? (
        <p role="status" className="py-8 text-center text-lg">
          {t("Loading…")}
        </p>
      ) : employees.length === 0 ? (
        <p className="py-8 text-center text-lg">
          {t("No staff yet. Add the first person.")}
        </p>
      ) : (
        <>
          {/* One compact toolbar like Schedule and Timesheet (2026-11-15): search left, place
              and status pushed right. No visible labels: screen readers still get them. */}
          <section
            aria-label={t("Search and filters")}
            className="flex flex-col gap-2"
          >
            <div className="flex flex-wrap items-center gap-2">
              <div className="w-full sm:w-72">
                <Label htmlFor="employee-search" className="sr-only">
                  {t("Search")}
                </Label>
                <Input
                  id="employee-search"
                  type="search"
                  className="h-11 text-base"
                  placeholder={t("Search name or email")}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  autoComplete="off"
                />
              </div>
              <div className="hidden flex-wrap items-center gap-2 sm:ml-auto sm:flex">
                {places !== undefined && places.length > 1 && (
                  <PlaceFilter
                    label={t("Works at")}
                    hideLabel
                    places={places}
                    value={place}
                    onChange={setPlace}
                  />
                )}
                <div>
                  <Label htmlFor="status-filter" className="sr-only">
                    {t("Status")}
                  </Label>
                  <Select
                    items={STATUS_ITEMS}
                    value={statusFilter}
                    onValueChange={(value) =>
                      setStatusFilter(
                        typeof value === "string" ? value : ANY_STATUS,
                      )
                    }
                  >
                    <SelectTrigger id="status-filter" className="h-11 w-36 text-sm">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(STATUS_ITEMS).map(([value, label]) => (
                        <SelectItem key={value} value={value}>
                          {label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

            </div>
            {filtering && (
              <p
                role="status"
                className="label-mono text-xs text-muted-foreground"
              >
                {t("{shown} of {total} shown", { shown: shown.length, total: employees.length })}
              </p>
            )}
          </section>

          {shown.length === 0 ? (
            <div className="flex flex-col items-start gap-2 py-6">
              <p className="text-lg">
                {term !== ""
                  ? placeName
                    ? t("No one matches “{search}” ({place}).", {
                        search: search.trim(),
                        place: placeName,
                      })
                    : t("No one matches “{search}”.", { search: search.trim() })
                  : placeName
                    ? t("No one at {place} with this status.", { place: placeName })
                    : t("No one with this status.")}
              </p>
              <Button variant="outline" className="h-11 px-4" onClick={clearFilters}>
                {t("Show everyone")}
              </Button>
            </div>
          ) : (
            <div className="flex flex-col gap-8">
              {/* Phones: the tables scroll sideways; say so, or Status and Edit go unseen
                  (Hallmark audit, Nilesh 2026-11-21). */}
              <p className="-mb-5 text-sm text-muted-foreground sm:hidden">
                {t("Swipe a table sideways to see status and Edit.")}
              </p>
              {GROUPS.map((g) => {
                const rows = shown.filter((e) => e.role === g.role);
                if (rows.length === 0) return null;
                return (
                  <section key={g.role} aria-labelledby={`${g.role}-heading`}>
                    {/* Group heading like the Schedule's job groups: mono caps bold + count. */}
                    <h2
                      id={`${g.role}-heading`}
                      className="border-b border-foreground pb-1 sm:px-2"
                    >
                      <span className="label-mono text-sm font-bold">
                        {groupName(g.role, t)}
                      </span>{" "}
                      <span className="label-mono text-xs text-muted-foreground">
                        · {rows.length}
                      </span>
                    </h2>

                    {/* Fixed column widths, so the three tables line up. Click a row to edit (a
                        mouse shortcut; the Edit button stays for keyboards). Phones get the same
                        table (Nilesh 2026-11-17): it scrolls sideways, name and all. */}
                    <Table className="min-w-[36rem] table-fixed sm:min-w-0">
                      <colgroup>
                        <col />
                        <col className="w-44 sm:w-48 lg:w-56" />
                        <col className="w-28 sm:w-40 lg:w-52" />
                        <col className="w-28" />
                      </colgroup>
                      <TableHeader>
                        <TableRow>
                          <TableHead>{t("Name")}</TableHead>
                          {/* Email is in the Edit dialog, not the table (Nilesh, 2026-11-06). */}
                          <TableHead>{t("Works at")}</TableHead>
                          <TableHead>{t("Status")}</TableHead>
                          <TableHead>
                            <span className="sr-only">{t("Actions")}</span>
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {rows.map((e) => (
                          <TableRow
                            key={e._id}
                            onClick={rowToggleClick(() => openEdit(e))}
                            className="cursor-pointer"
                          >
                            <TableCell className="align-top whitespace-normal">
                              <PersonName row={e} />
                            </TableCell>
                            <TableCell className="label-mono align-top text-sm">
                              <div className="flex min-h-11 items-center">
                                <PlaceTags names={e.locationNames} />
                              </div>
                            </TableCell>
                            <TableCell className="align-top whitespace-normal">
                              <div className="flex min-h-11 items-center">
                                <StatusBadge
                                  active={e.active}
                                  signedIn={e.signedIn}
                                  status={e.status}
                                />
                              </div>
                            </TableCell>
                            <TableCell className="align-top">
                              <PersonActions
                                row={e}
                                onEdit={() => openEdit(e)}
                                onDeactivate={() => onDeactivate(e)}
                                onReactivate={() =>
                                  setToReactivate(e)
                                }
                                className="justify-end"
                              />
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </section>
                );
              })}
            </div>
          )}
        </>
      )}

      <EmployeeDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        employee={editing}
        places={places ?? []}
        defaultPlace={
          place !== ALL_PLACES
            ? (place as Id<"locations">)
            : places?.length === 1
              ? places[0]._id
              : undefined
        }
      />

      {/* Confirm before deactivating: it stops that person signing in and clocking in. */}
      <Dialog
        open={toDeactivate !== null}
        onOpenChange={(open) => {
          if (!open) setToDeactivate(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("Deactivate {name}?", { name: toDeactivate?.name ?? "" })}</DialogTitle>
            <DialogDescription>
              {t(
                "They won't be able to sign in or clock in. Their past hours stay, and you can reactivate them any time.",
              )}
            </DialogDescription>
            {plansToRemove !== undefined && plansToRemove > 0 && (
              <p
                role="note"
                className="border-l-4 border-brand pl-2 text-sm"
              >
                {t.plural(
                  plansToRemove,
                  "Their {n} planned shift from now on will be removed from the schedule. Reactivating doesn't bring them back.",
                  "Their {n} planned shifts from now on will be removed from the schedule. Reactivating doesn't bring them back.",
                )}
              </p>
            )}
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              className="h-11 px-5 text-base"
              onClick={() => setToDeactivate(null)}
            >
              {t("Cancel")}
            </Button>
            <Button
              variant="destructive"
              className="h-11 px-5 text-base"
              onClick={async () => {
                if (toDeactivate === null) return;
                const { _id, name } = toDeactivate;
                setToDeactivate(null);
                await changeActive(_id, name, false);
              }}
            >
              {t("Deactivate")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={toReactivate !== null}
        onOpenChange={(open) => {
          if (!open) setToReactivate(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("Reactivate {name}?", { name: toReactivate?.name ?? "" })}</DialogTitle>
            <DialogDescription>
              {t(
                "They can sign in and clock in again. Planned shifts that were removed when they were deactivated don't come back.",
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              className="h-11 px-5 text-base"
              onClick={() => setToReactivate(null)}
            >
              {t("Cancel")}
            </Button>
            <Button
              variant="brand"
              className="h-11 px-5 text-base"
              onClick={async () => {
                if (toReactivate === null) return;
                const { _id, name } = toReactivate;
                setToReactivate(null);
                await changeActive(_id, name, true);
              }}
            >
              {t("Reactivate")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AdminPage>
  );
}

// Text, not just colour, says the status (accessibility).
function StatusBadge({
  active,
  signedIn,
  status,
  inline = false,
}: {
  active: boolean;
  signedIn: boolean;
  status: StaffStatus;
  inline?: boolean; // phones: on one line with the place tags
}) {
  const t = useT();
  // Deactivated = can't sign in at all; otherwise show what they're doing these days.
  return (
    <div
      className={cn(
        "flex items-start gap-1",
        inline ? "flex-row flex-wrap items-center gap-2" : "flex-col",
      )}
    >
      {active ? (
        <StatusTag status={status} colourWorking />
      ) : (
        <StateTag tone="info">{t("Deactivated")}</StateTag>
      )}
      {active && !signedIn && (
        <span className="text-xs text-muted-foreground">{t("Not signed in yet")}</span>
      )}
    </div>
  );
}

/** Name (+ "(you)") and the quiet staff note under it; greyed when deactivated. */
function PersonName({ row: e }: { row: Row }) {
  const t = useT();
  return (
    <div className={e.active ? "" : "text-muted-foreground"}>
      <div className="flex items-center font-medium sm:min-h-11">
        <span>
          {e.name}
          {e.isMe && <span className="text-muted-foreground"> {t("(you)")}</span>}
        </span>
      </div>
      {e.note && (
        <p className="line-clamp-2 border-l-2 border-foreground pl-2 text-sm text-muted-foreground">
          <span className="label-mono text-xs text-foreground">{t("Note:")}</span>{" "}
          {e.note}
        </p>
      )}
    </div>
  );
}

function PersonActions({
  row: e,
  onEdit,
  onDeactivate,
  onReactivate,
  className,
}: {
  row: Row;
  onEdit: () => void;
  onDeactivate: () => void;
  onReactivate: () => void;
  className?: string;
}) {
  const t = useT();
  return (
    <div className={cn("flex", className)}>
      <RowAction
        onClick={onEdit}
        aria-label={t("Edit {name}", { name: e.name })}
        label={t("Edit")}
        tip={t("Edit: name, places, role, status")}
        icon={<Pencil aria-hidden className="size-5" />}
      />
      {e.active ? (
        <RowAction
          tone="danger"
          onClick={onDeactivate}
          disabled={e.isMe}
          aria-label={t("Deactivate {name}", { name: e.name })}
          label={t("Deactivate")}
          tip={t("Deactivate: can't sign in or clock in any more")}
          icon={<UserX aria-hidden className="size-5" />}
        />
      ) : (
        <RowAction
          onClick={onReactivate}
          aria-label={t("Reactivate {name}", { name: e.name })}
          label={t("Reactivate")}
          tip={t("Reactivate: can sign in and clock in again")}
          icon={<UserCheck aria-hidden className="size-5" />}
        />
      )}
    </div>
  );
}
