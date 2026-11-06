"use client";

import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Badge } from "@/components/ui/badge";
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
  homeLocationName?: string;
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
      await setActive({ id, active });
      toast.success(
        active ? `${name} is active again` : `${name} is deactivated`,
      );
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  const activeCount = employees?.filter((e) => e.active).length ?? 0;
  const term = forSearch(search.trim());
  const atPlace = (e: Row) =>
    place === ALL_PLACES || e.homeLocationId === place;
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
            Add employee
          </Button>
        }
      />

      {employees === undefined ? (
        <p role="status" className="py-8 text-center text-lg">
          Loading…
        </p>
      ) : employees.length === 0 ? (
        <p className="py-8 text-center text-lg">
          No employees yet. Add your first one.
        </p>
      ) : (
        <div className="flex flex-col gap-6">
          <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
            <div className="grid w-full max-w-sm gap-1">
              <Label htmlFor="employee-search" className="label-mono text-xs">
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
            {places !== undefined && places.length > 1 && (
              <PlaceFilter
                label="Works at"
                places={places}
                value={place}
                onChange={setPlace}
              />
            )}
            {filtering && (
              <p role="status" className="pb-3 text-sm text-muted-foreground">
                {shown.length} of {employees.length}
              </p>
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
                        <TableHead className="hidden w-[30%] lg:table-cell">
                          Email
                        </TableHead>
                        <TableHead className="hidden w-36 sm:table-cell">
                          Works at
                        </TableHead>
                        <TableHead className="hidden w-44 sm:table-cell">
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
                            {e.jobName && (
                              <div className="label-mono text-xs">
                                {e.jobName}
                              </div>
                            )}
                            {e.note && (
                              <p className="mt-1 line-clamp-2 border-l-2 border-foreground pl-2 text-sm text-muted-foreground">
                                <span className="label-mono text-xs text-foreground">
                                  Note:
                                </span>{" "}
                                {e.note}
                              </p>
                            )}
                            <div className="text-sm [overflow-wrap:anywhere] text-muted-foreground lg:hidden">
                              {e.email}
                            </div>
                            {/* Place and status move under the name on small screens. */}
                            <div className="label-mono mt-1 text-xs sm:hidden">
                              <PlaceLabel name={e.homeLocationName} />
                            </div>
                            <div className="mt-1 sm:hidden">
                              <StatusBadge
                                active={e.active}
                                signedIn={e.signedIn}
                              />
                            </div>
                          </TableCell>
                          <TableCell className="hidden text-base [overflow-wrap:anywhere] lg:table-cell">
                            {e.email}
                          </TableCell>
                          <TableCell className="label-mono hidden text-sm sm:table-cell">
                            <PlaceLabel name={e.homeLocationName} />
                          </TableCell>
                          <TableCell className="hidden whitespace-normal sm:table-cell">
                            <StatusBadge
                              active={e.active}
                              signedIn={e.signedIn}
                            />
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex flex-col items-end gap-2 sm:flex-row sm:justify-end">
                              <Button
                                variant="outline"
                                className="h-11 min-w-20 px-4"
                                onClick={() => openEdit(e)}
                                aria-label={`Edit ${e.name}`}
                              >
                                Edit
                              </Button>
                              {e.active ? (
                                <Button
                                  variant="ghost"
                                  className="h-11 min-w-20 px-4"
                                  onClick={() => setToDeactivate(e)}
                                  disabled={e.isMe}
                                  aria-label={`Deactivate ${e.name}`}
                                >
                                  Deactivate
                                </Button>
                              ) : (
                                <Button
                                  variant="ghost"
                                  className="h-11 min-w-20 px-4"
                                  onClick={() =>
                                    changeActive(e._id, e.name, true)
                                  }
                                  aria-label={`Reactivate ${e.name}`}
                                >
                                  Reactivate
                                </Button>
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

function PlaceLabel({ name }: { name?: string }) {
  return name ? (
    <>{name}</>
  ) : (
    <span className="text-muted-foreground">Place not set</span>
  );
}

// Text, not just colour, says the status (accessibility).
function StatusBadge({
  active,
  signedIn,
}: {
  active: boolean;
  signedIn: boolean;
}) {
  return (
    <div className="flex flex-col items-start gap-1">
      <Badge variant={active ? "secondary" : "outline"}>
        {active ? "Active" : "Deactivated"}
      </Badge>
      {active && !signedIn && (
        <span className="text-xs text-muted-foreground">Not signed in yet</span>
      )}
    </div>
  );
}
