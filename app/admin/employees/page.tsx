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
  StatusTag,
  type StaffStatus,
} from "@/components/admin/StaffStatus";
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
  { role: "admin", title: "Admins" },
  { role: "manager", title: "Managers" },
  { role: "worker", title: "Workers" },
] as const;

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

  const activeCount = employees?.filter((e) => e.active).length ?? 0;
  const term = forSearch(search.trim());
  const atPlace = (e: Row) =>
    place === ALL_PLACES ||
    (e.locationIds ?? []).includes(place as Id<"locations">);
  const shown = (employees ?? []).filter(
    (e) =>
      atPlace(e) &&
      (term === "" || forSearch(`${e.name} ${e.email}`).includes(term)),
  );
  const filtering = term !== "" || place !== ALL_PLACES;
  const placeName = places?.find((p) => p._id === place)?.name;

  return (
    <AdminPage>
      <PageHeader
        title="Staff"
        description={
          employees
            ? `${activeCount} active · ${employees.length - activeCount} deactivated. People sign in with the email you add here.`
            : "People sign in with the email you add here."
        }
        actions={
          <Button className="h-11 px-5 text-base" onClick={openAdd}>
            Add person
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
        <div className="flex flex-col gap-6">
          <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
            <div className="grid w-full max-w-sm gap-1">
              <Label htmlFor="employee-search">
                Search
              </Label>
              <Input
                id="employee-search"
                type="search"
                className="h-11 text-base"
                placeholder="Name or email"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                autoComplete="off"
              />
            </div>
            {filtering && (
              <p role="status" className="pb-3 text-sm text-muted-foreground">
                {shown.length} of {employees.length}
              </p>
            )}
            {/* Search at the left edge, Works at at the right edge (Nilesh, 2026-11-15). */}
            {places !== undefined && places.length > 1 && (
              <div className="sm:ml-auto">
                <PlaceFilter
                  label="Works at"
                  places={places}
                  value={place}
                  onChange={setPlace}
                />
              </div>
            )}
          </div>
          {shown.length === 0 ? (
            <div className="flex flex-col items-start gap-2 py-6">
              <p className="text-lg">
                {term !== ""
                  ? `No one matches “${search.trim()}”${placeName ? ` (${placeName})` : ""}.`
                  : `No one at ${placeName ?? "this place"} yet.`}
              </p>
              <Button
                variant="outline"
                className="h-11 px-4"
                onClick={() => {
                  setSearch("");
                  setPlace(ALL_PLACES);
                }}
              >
                Show everyone
              </Button>
            </div>
          ) : (
            GROUPS.map((g) => {
              const rows = shown.filter((e) => e.role === g.role);
              if (rows.length === 0) return null;
              return (
                <section key={g.role} aria-labelledby={`${g.role}-heading`}>
                  <h2
                    id={`${g.role}-heading`}
                    className="flex items-baseline gap-2 border-b border-foreground pb-2 text-xl font-bold"
                  >
                    {g.title}
                    <span className="label-mono text-sm font-normal text-muted-foreground">
                      {rows.length}
                    </span>
                  </h2>
                  {/* Fixed column widths, so the Admins, Managers and Workers tables line up. */}
                  <Table className="table-fixed">
                    <TableHeader>
                      <TableRow>
                        <TableHead>Name</TableHead>
                        {/* Email is in the Edit dialog, not the table (Nilesh, 2026-11-06). */}
                        <TableHead className="hidden w-40 sm:table-cell lg:w-56">
                          Works at
                        </TableHead>
                        <TableHead className="hidden w-44 sm:table-cell lg:w-56">
                          Status
                        </TableHead>
                        <TableHead className="w-32 text-right sm:w-60">
                          <span className="sr-only">Actions</span>
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {rows.map((e) => (
                        <TableRow key={e._id}>
                          <TableCell
                            className={`whitespace-normal ${e.active ? "" : "text-muted-foreground"}`}
                          >
                            <div className="font-medium">
                              {e.name}
                              {e.isMe && (
                                <span className="text-muted-foreground">
                                  {" "}
                                  (you)
                                </span>
                              )}
                            </div>
                            {e.note && (
                              <p className="mt-1 line-clamp-2 border-l-2 border-foreground pl-2 text-sm text-muted-foreground">
                                <span className="label-mono text-xs text-foreground">
                                  Note:
                                </span>{" "}
                                {e.note}
                              </p>
                            )}
                            {/* Place and status move under the name on small screens. */}
                            <div className="label-mono mt-1 text-xs sm:hidden">
                              <PlaceTags names={e.locationNames} />
                            </div>
                            <div className="mt-1 sm:hidden">
                              <StatusBadge
                                active={e.active}
                                signedIn={e.signedIn}
                                status={e.status}
                              />
                            </div>
                          </TableCell>
                          <TableCell className="label-mono hidden text-sm sm:table-cell">
                            <PlaceTags names={e.locationNames} />
                          </TableCell>
                          <TableCell className="hidden whitespace-normal sm:table-cell">
                            <StatusBadge
                              active={e.active}
                              signedIn={e.signedIn}
                              status={e.status}
                            />
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex flex-col items-end sm:flex-row sm:justify-end">
                              <RowAction
                                onClick={() => openEdit(e)}
                                aria-label={`Edit ${e.name}`}
                              >
                                Edit
                              </RowAction>
                              {e.active ? (
                                <RowAction
                                  tone="danger"
                                  onClick={() => {
                                    setDeactivateFrom(Date.now());
                                    setToDeactivate(e);
                                  }}
                                  disabled={e.isMe}
                                  aria-label={`Deactivate ${e.name}`}
                                >
                                  Deactivate
                                </RowAction>
                              ) : (
                                <RowAction
                                  onClick={() =>
                                    changeActive(e._id, e.name, true)
                                  }
                                  aria-label={`Reactivate ${e.name}`}
                                >
                                  Reactivate
                                </RowAction>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </section>
              );
            })
          )}
        </div>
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
}: {
  active: boolean;
  signedIn: boolean;
  status: StaffStatus;
}) {
  // Deactivated = can't sign in at all; otherwise show what they're doing these days.
  return (
    <div className="flex flex-col items-start gap-1">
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
