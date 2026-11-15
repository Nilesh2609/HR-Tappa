"use client";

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
import { Input } from "@/components/ui/input";
import {
  PlaceTags,
  STATUS_LABELS,
  STATUS_ORDER,
  StatusTag,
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
import { Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { Label } from "@/components/ui/label";
import {
  ALL_PLACES,
  PlaceFilter,
  type PlaceChoice,
} from "@/components/admin/PlaceFilter";
import { errorMessage } from "@/lib/errors";
import { AdminPage } from "@/components/admin/AdminShell";
import { PageHeader } from "@/components/admin/PageHeader";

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

const GROUPS = [
  { role: "admin", one: "Admin", many: "Admins" },
  { role: "manager", one: "Manager", many: "Managers" },
  { role: "worker", one: "Worker", many: "Workers" },
] as const;

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

// Status filter: any status, one of the staff statuses (active people), or deactivated.
const ANY_STATUS = "any";
const STATUS_ITEMS: Record<string, string> = {
  [ANY_STATUS]: "Any status",
  ...Object.fromEntries(STATUS_ORDER.map((s) => [s, STATUS_LABELS[s]])),
  deactivated: "Deactivated",
};

export default function EmployeesPage() {
  const employees = useQuery(api.employees.list);
  const places = useQuery(api.locations.list);
  const setActive = useMutation(api.employees.setActive);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<EditableEmployee | null>(null);
  const [toDeactivate, setToDeactivate] = useState<Row | null>(null);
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
          ? `${name} is active again`
          : removed > 0
            ? `${name} is deactivated. ${removed} planned ${removed === 1 ? "shift" : "shifts"} removed from the schedule.`
            : `${name} is deactivated`,
      );
    } catch (err) {
      toast.error(errorMessage(err));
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
    plural(active.length, "person", "people"),
    ...GROUPS.map((g) =>
      plural(
        active.filter((e) => e.role === g.role).length,
        g.one,
        g.many,
      ),
    ),
    ...(deactivatedCount > 0 ? [`${deactivatedCount} deactivated`] : []),
  ];

  const onDeactivate = (e: Row) => {
    setDeactivateFrom(Date.now());
    setToDeactivate(e);
  };

  return (
    <AdminPage>
      <PageHeader
        title="Staff"
        description={
          employees && (
            <span className="label-mono text-sm">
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
          <Button
            variant="brand"
            className="h-11 w-full px-5 text-base sm:w-auto"
            onClick={openAdd}
          >
            <Plus aria-hidden className="size-4" /> Add person
          </Button>
        }
      />

      {employees === undefined ? (
        <p role="status" className="py-8 text-center text-lg">
          Loading…
        </p>
      ) : employees.length === 0 ? (
        <p className="py-8 text-center text-lg">
          No staff yet. Add the first person.
        </p>
      ) : (
        <>
          {/* One compact toolbar like Schedule and Timesheet (2026-11-15): search left, place
              and status pushed right. No visible labels: screen readers still get them. */}
          <section
            aria-label="Search and filters"
            className="flex flex-col gap-2"
          >
            <div className="flex flex-wrap items-center gap-2">
              <div className="w-full sm:w-72">
                <Label htmlFor="employee-search" className="sr-only">
                  Search
                </Label>
                <Input
                  id="employee-search"
                  type="search"
                  className="h-11 text-base"
                  placeholder="Search name or email"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  autoComplete="off"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
                {places !== undefined && places.length > 1 && (
                  <PlaceFilter
                    label="Works at"
                    hideLabel
                    places={places}
                    value={place}
                    onChange={setPlace}
                  />
                )}
                <div>
                  <Label htmlFor="status-filter" className="sr-only">
                    Status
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
                {shown.length} of {employees.length} shown
              </p>
            )}
          </section>

          {shown.length === 0 ? (
            <div className="flex flex-col items-start gap-2 py-6">
              <p className="text-lg">
                {term !== ""
                  ? `No one matches “${search.trim()}”${placeName ? ` (${placeName})` : ""}.`
                  : `No one ${placeName ? `at ${placeName} ` : ""}with this status.`}
              </p>
              <Button variant="outline" className="h-11 px-4" onClick={clearFilters}>
                Show everyone
              </Button>
            </div>
          ) : (
            <div className="flex flex-col gap-8">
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
                        {g.many}
                      </span>{" "}
                      <span className="label-mono text-xs text-muted-foreground">
                        · {rows.length}
                      </span>
                    </h2>

                    {/* Phones: one ruled list per group. */}
                    <ul className="sm:hidden">
                      {rows.map((e) => (
                        <li
                          key={e._id}
                          className="flex flex-col gap-1 border-b border-border pt-2"
                        >
                          <PersonName row={e} />
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="label-mono text-xs">
                              <PlaceTags names={e.locationNames} />
                            </span>
                            <StatusBadge
                              active={e.active}
                              signedIn={e.signedIn}
                              status={e.status}
                              inline
                            />
                          </div>
                          <PersonActions
                            row={e}
                            onEdit={() => openEdit(e)}
                            onDeactivate={() => onDeactivate(e)}
                            onReactivate={() =>
                              changeActive(e._id, e.name, true)
                            }
                            className="-ml-3"
                          />
                        </li>
                      ))}
                    </ul>

                    {/* Laptop: fixed column widths, so the three tables line up. Click a row
                        to edit (a mouse shortcut; the Edit button stays for keyboards). */}
                    <Table className="hidden table-fixed sm:table">
                      <colgroup>
                        <col />
                        <col className="w-48 lg:w-56" />
                        <col className="w-40 lg:w-52" />
                        <col className="w-56" />
                      </colgroup>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Name</TableHead>
                          {/* Email is in the Edit dialog, not the table (Nilesh, 2026-11-06). */}
                          <TableHead>Works at</TableHead>
                          <TableHead>Status</TableHead>
                          <TableHead>
                            <span className="sr-only">Actions</span>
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
                                  changeActive(e._id, e.name, true)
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
            <DialogTitle>Deactivate {toDeactivate?.name}?</DialogTitle>
            <DialogDescription>
              They won&apos;t be able to sign in or clock in. Their past hours
              stay, and you can reactivate them any time.
            </DialogDescription>
            {plansToRemove !== undefined && plansToRemove > 0 && (
              <p
                role="note"
                className="border-l-4 border-brand pl-2 text-sm"
              >
                Their {plansToRemove} planned{" "}
                {plansToRemove === 1 ? "shift" : "shifts"} from now on will be
                removed from the schedule. Reactivating doesn&apos;t bring them
                back.
              </p>
            )}
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              className="h-11 px-5 text-base"
              onClick={() => setToDeactivate(null)}
            >
              Cancel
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
              Deactivate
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
  // Deactivated = can't sign in at all; otherwise show what they're doing these days.
  return (
    <div
      className={cn(
        "flex items-start gap-1",
        inline ? "flex-row flex-wrap items-center gap-2" : "flex-col",
      )}
    >
      {active ? (
        <StatusTag status={status} />
      ) : (
        <StateTag tone="info">Deactivated</StateTag>
      )}
      {active && !signedIn && (
        <span className="text-xs text-muted-foreground">Not signed in yet</span>
      )}
    </div>
  );
}

/** Name (+ "(you)") and the quiet staff note under it; greyed when deactivated. */
function PersonName({ row: e }: { row: Row }) {
  return (
    <div className={e.active ? "" : "text-muted-foreground"}>
      <div className="flex items-center font-medium sm:min-h-11">
        <span>
          {e.name}
          {e.isMe && <span className="text-muted-foreground"> (you)</span>}
        </span>
      </div>
      {e.note && (
        <p className="line-clamp-2 border-l-2 border-foreground pl-2 text-sm text-muted-foreground">
          <span className="label-mono text-xs text-foreground">Note:</span>{" "}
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
  return (
    <div className={cn("flex", className)}>
      <RowAction onClick={onEdit} aria-label={`Edit ${e.name}`}>
        Edit
      </RowAction>
      {e.active ? (
        <RowAction
          tone="danger"
          onClick={onDeactivate}
          disabled={e.isMe}
          aria-label={`Deactivate ${e.name}`}
        >
          Deactivate
        </RowAction>
      ) : (
        <RowAction onClick={onReactivate} aria-label={`Reactivate ${e.name}`}>
          Reactivate
        </RowAction>
      )}
    </div>
  );
}
