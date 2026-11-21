"use client";

import { useT } from "@/components/LanguageProvider";
import { useMutation, useQuery } from "convex/react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { errorMessage } from "@/lib/errors";
import type { T } from "@/components/LanguageProvider";
import {
  STATUS_ORDER,
  statusLabel,
  type StaffStatus,
} from "@/components/admin/StaffStatus";
import { Segmented } from "@/components/Segmented";
import { PlaceTags, StatusTag, placeColor } from "@/components/admin/StaffStatus";
import { cn } from "@/lib/utils";

type Role = "admin" | "manager" | "worker";

export type EditableEmployee = {
  _id: Id<"employees">;
  name: string;
  email: string;
  role: Role;
  isMe: boolean;
  locationIds?: Id<"locations">[];
  status?: StaffStatus;
  jobId?: Id<"jobs">;
  note?: string;
};

const NO_JOB = "none";

export type Place = { _id: Id<"locations">; name: string };

// Labels for the role picker (Base UI's Select shows these instead of the raw value).
const roleLabels = (t: T): Record<Role, string> => ({
  worker: t("Worker: own hours only"),
  manager: t("Manager: plans the schedule"),
  admin: t("Admin: everything"),
});

// What each role can do, shown under the picker.
const roleHelp = (t: T): Record<Role, string> => ({
  worker: t("Clocks in and out, sees their own hours and planned shifts."),
  manager: t("Also plans the schedule for every place."),
  admin: t("Sees and changes everything: staff, hours, stickers, schedule."),
});

/** Add a new employee (employee = null) or edit an existing one. */
export function EmployeeDialog({
  open,
  onOpenChange,
  employee,
  places,
  defaultPlace,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  employee: EditableEmployee | null;
  places: Place[];
  defaultPlace?: Id<"locations">; // for a new employee, e.g. the place filter that's on
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        {/* The popup unmounts when closed, so the form starts fresh on every open. */}
        <EmployeeForm
          employee={employee}
          places={places}
          defaultPlace={defaultPlace}
          onDone={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}

function EmployeeForm({
  employee,
  places,
  defaultPlace,
  onDone,
}: {
  employee: EditableEmployee | null;
  places: Place[];
  defaultPlace?: Id<"locations">;
  onDone: () => void;
}) {
  const t = useT();
  const ROLE_LABELS = roleLabels(t);
  const ROLE_HELP = roleHelp(t);
  const statusItems = Object.fromEntries(
    STATUS_ORDER.map((st) => [st, statusLabel(st, t)]),
  );
  const create = useMutation(api.employees.create);
  const update = useMutation(api.employees.update);
  const [name, setName] = useState(employee?.name ?? "");
  const [email, setEmail] = useState(employee?.email ?? "");
  const [role, setRole] = useState<Role>(employee?.role ?? "worker");
  // Everyone works at one or more places (e.g. Gasthaus, Hotel, Office). The first is the main one.
  const [chosen, setChosen] = useState<Id<"locations">[]>(
    employee?.locationIds?.length
      ? employee.locationIds
      : defaultPlace
        ? [defaultPlace]
        : places.length === 1
          ? [places[0]._id]
          : [],
  );
  const togglePlace = (id: Id<"locations">) =>
    setChosen((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));
  const [status, setStatus] = useState<StaffStatus>(
    employee?.status ?? "working",
  );
  // Their usual job (Chef, Reception…). Separate from the role above, which is about access.
  const jobs = useQuery(api.jobs.list) ?? [];
  const [job, setJob] = useState<string>(employee?.jobId ?? NO_JOB);
  const [note, setNote] = useState(employee?.note ?? "");
  const jobItems: Record<string, string> = { [NO_JOB]: t("No job yet") };
  for (const j of jobs)
    jobItems[j._id] = j.locationName ? `${j.name} · ${j.locationName}` : j.name;
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const editing = employee !== null;
  const emailChanged = editing && email.trim().toLowerCase() !== employee.email;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (places.length > 0 && chosen.length === 0) {
      setError(t("Choose where they work"));
      return;
    }
    setSaving(true);
    // Keep the places in the order of the list, so the main place is predictable.
    const locationIds = places
      .map((p) => p._id)
      .filter((id) => chosen.includes(id));
    const jobId = job === NO_JOB ? undefined : (job as Id<"jobs">);
    try {
      if (editing) {
        // Send only what changed here, so a status or note a manager set on the Schedule
        // while this dialog was open isn't overwritten with the old value (omitted = keep).
        const samePlaces =
          locationIds.length === (employee.locationIds ?? []).length &&
          locationIds.every((id, i) => employee.locationIds?.[i] === id);
        await update({
          id: employee._id,
          name,
          email,
          role,
          ...(samePlaces ? {} : { locationIds }),
          ...(status === (employee.status ?? "working") ? {} : { status }),
          ...(jobId === employee.jobId ? {} : { jobId: jobId ?? null }),
          ...(note.trim() === (employee.note ?? "").trim() ? {} : { note }),
        });
        toast.success(t("Saved {name}", { name: name.trim() }));
      } else {
        await create({
          name,
          email,
          role,
          locationIds,
          status,
          jobId,
          note,
        });
        toast.success(t("Added {name}", { name: name.trim() }));
      }
      onDone();
    } catch (err) {
      setError(t.message(errorMessage(err)));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      <DialogHeader>
        <DialogTitle>
          {editing ? t("Edit {name}", { name: employee.name }) : t("Add person")}
        </DialogTitle>
        {/* Like the Plan dialog: where they work and their status at a glance, as tags. */}
        <DialogDescription className="flex flex-wrap items-center gap-x-3 gap-y-1 text-foreground">
          {chosen.length > 0 && (
            <PlaceTags
              names={places.filter((p) => chosen.includes(p._id)).map((p) => p.name)}
            />
          )}
          {/* Only when editing: on a new person the tag was a stray "WORKING" (Hallmark 2026-11-21). */}
          {editing && <StatusTag status={status} />}
          <span className="text-sm text-muted-foreground">
            {t("They sign in with this email address to clock in.")}
          </span>
        </DialogDescription>
      </DialogHeader>

      <div className="grid gap-4 sm:grid-cols-2 sm:gap-3">
      <div className="grid min-w-0 content-start gap-2">
        <Label htmlFor="employee-name">{t("Name")}</Label>
        <Input
          id="employee-name"
          className="h-11 text-base"
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoComplete="off"
          required
        />
      </div>

      <div className="grid min-w-0 content-start gap-2">
        <Label htmlFor="employee-email">{t("Email")}</Label>
        <Input
          id="employee-email"
          className="h-11 text-base"
          type="email"
          inputMode="email"
          autoCapitalize="none"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="off"
          required
          disabled={editing && employee.isMe}
          aria-describedby={
            editing && employee.isMe ? "employee-email-hint" : undefined
          }
        />
        {editing && employee.isMe && (
          <p id="employee-email-hint" className="text-sm text-muted-foreground">
            {t(
              "To change your own email, ask another admin. A new email signs you out of the app.",
            )}
          </p>
        )}
        {emailChanged && (
          <p className="text-sm text-muted-foreground">
            {t("They'll need to sign in again with the new email.")}
          </p>
        )}
      </div>
      </div>

      <div className="grid gap-2">
        <span id="employee-role-label" className="label-mono text-xs">
          {t("What they can open in the app")}
        </span>
        {editing && employee.isMe ? (
          <p className="text-base font-semibold">{ROLE_LABELS[role]}</p>
        ) : (
          <div>
            <Segmented
              label={t("What they can open in the app")}
              options={[
                { value: "worker" as Role, label: t("Worker") },
                { value: "manager" as Role, label: t("Manager") },
                { value: "admin" as Role, label: t("Admin") },
              ]}
              value={role}
              onChange={setRole}
              even
            />
          </div>
        )}
        <p className="text-sm text-muted-foreground">
          {editing && employee.isMe
            ? t("You can't change this for yourself.")
            : ROLE_HELP[role]}
        </p>
      </div>

      {places.length > 0 && (
        <fieldset className="grid gap-2">
          <legend className="label-mono mb-2 text-xs">{t("Works at")}</legend>
          {/* Even toggle buttons in the place's colour, like the Plan dialog's place picker. */}
          <div
            className="grid gap-3"
            style={{
              gridTemplateColumns: `repeat(${Math.min(places.length, 3)}, minmax(0, 1fr))`,
            }}
          >
            {places.map((p) => {
              const on = chosen.includes(p._id);
              return (
                <button
                  key={p._id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => togglePlace(p._id)}
                  className={cn(
                    "inline-flex h-11 min-w-0 items-center gap-2 border px-3 text-base font-medium focus-visible:ring-4 focus-visible:ring-ring/50 focus-visible:outline-none",
                    placeColor(p.name),
                    on && "outline-2 outline-offset-[-2px] outline-foreground",
                  )}
                >
                  <span aria-hidden className="w-4 shrink-0 text-center">
                    {on ? "✓" : ""}
                  </span>
                  <span className="truncate">{p.name}</span>
                </button>
              );
            })}
          </div>
          <p className="text-sm text-muted-foreground">
            {t("Tap every place they work at. They can still tap in anywhere.")}
          </p>
        </fieldset>
      )}

      <div className="grid gap-4 sm:grid-cols-2 sm:gap-3">
      <div className="grid min-w-0 content-start gap-2">
        <Label htmlFor="employee-status">{t("Status")}</Label>
        <Select
          items={statusItems}
          value={status}
          onValueChange={(v) =>
            typeof v === "string" &&
            STATUS_ORDER.includes(v as StaffStatus) &&
            setStatus(v as StaffStatus)
          }
        >
          <SelectTrigger id="employee-status" className="h-11 w-full text-base">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {STATUS_ORDER.map((st) => (
              <SelectItem key={st} value={st}>
                {statusItems[st]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {jobs.length > 0 && (
        <div className="grid min-w-0 content-start gap-2">
          <Label htmlFor="employee-job">{t("Usual job")}</Label>
          <Select
            items={jobItems}
            value={job}
            onValueChange={(value) =>
              setJob(typeof value === "string" ? value : NO_JOB)
            }
          >
            <SelectTrigger id="employee-job" className="h-11 w-full text-base">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {jobs.map((j) => (
                <SelectItem key={j._id} value={j._id}>
                  {jobItems[j._id]}
                </SelectItem>
              ))}
              <SelectItem value={NO_JOB}>{t("No job yet")}</SelectItem>
            </SelectContent>
          </Select>
          <p className="text-sm text-muted-foreground">
            {t(
              "What they do at work (not what they can open in the app). Each planned shift can still be for another job, at any place.",
            )}
          </p>
        </div>
      )}
      </div>

      <NoteField value={note} onChange={setNote} />

      {error && (
        <p role="alert" className="text-sm font-medium text-destructive">
          {error}
        </p>
      )}

      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          className="h-11 px-5 text-base"
          onClick={onDone}
        >
          {t("Cancel")}
        </Button>
        <Button type="submit" variant="brand" className="h-11 px-5 text-base" disabled={saving}>
          {saving ? t("Saving…") : editing ? t("Save") : t("Add person")}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Private note about a person (admins and managers only). Shared with the Schedule. */
export function NoteField({
  value,
  onChange,
  id = "employee-note",
}: {
  value: string;
  onChange: (value: string) => void;
  id?: string;
}) {
  const t = useT();
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{t("Note (optional)")}</Label>
      <textarea
        id={id}
        rows={3}
        maxLength={500}
        className="min-h-24 w-full border border-input bg-transparent px-3 py-2 text-base outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        placeholder={t(
          "e.g. No late shifts on Fridays. Can also work in the Hotel kitchen.",
        )}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <p className="text-sm text-muted-foreground">
        {t(
          "Only admins and managers see this, never the person themselves. Keep it to work facts.",
        )}
      </p>
    </div>
  );
}
