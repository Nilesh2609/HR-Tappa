"use client";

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

type Role = "admin" | "manager" | "worker";

export type EditableEmployee = {
  _id: Id<"employees">;
  name: string;
  email: string;
  role: Role;
  isMe: boolean;
  homeLocationId?: Id<"locations">;
  jobId?: Id<"jobs">;
  note?: string;
};

const NO_JOB = "none";

export type Place = { _id: Id<"locations">; name: string };

// Labels for the role picker (Base UI's Select shows these instead of the raw value).
const ROLE_LABELS: Record<Role, string> = {
  worker: "Worker",
  manager: "Manager",
  admin: "Admin",
};

// What each role can do, shown under the picker.
const ROLE_HELP: Record<Role, string> = {
  worker: "Clocks in and out, sees their own hours.",
  manager: "Plans the schedule for both places.",
  admin: "Sees and changes everything: staff, hours, stickers, schedule.",
};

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
  const create = useMutation(api.employees.create);
  const update = useMutation(api.employees.update);
  const [name, setName] = useState(employee?.name ?? "");
  const [email, setEmail] = useState(employee?.email ?? "");
  const [role, setRole] = useState<Role>(employee?.role ?? "worker");
  // Everyone works at a place (Gasthaus or Hotel); older entries without one must pick one.
  const [place, setPlace] = useState<string>(
    (employee ? employee.homeLocationId : defaultPlace) ??
      (places.length === 1 ? places[0]._id : ""),
  );
  const placeItems: Record<string, string> = {};
  for (const p of places) placeItems[p._id] = p.name;
  // Their usual job (Chef, Reception…). Separate from the role above, which is about access.
  const jobs = useQuery(api.jobs.list) ?? [];
  const [job, setJob] = useState<string>(employee?.jobId ?? NO_JOB);
  const [note, setNote] = useState(employee?.note ?? "");
  const jobItems: Record<string, string> = { [NO_JOB]: "No job yet" };
  for (const j of jobs)
    jobItems[j._id] = j.locationName ? `${j.name} · ${j.locationName}` : j.name;
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const editing = employee !== null;
  const emailChanged = editing && email.trim().toLowerCase() !== employee.email;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (places.length > 0 && !place) {
      setError("Choose where they work");
      return;
    }
    setSaving(true);
    const homeLocationId = place ? (place as Id<"locations">) : undefined;
    const jobId = job === NO_JOB ? undefined : (job as Id<"jobs">);
    try {
      if (editing) {
        await update({
          id: employee._id,
          name,
          email,
          role,
          homeLocationId,
          jobId,
          note,
        });
        toast.success(`Saved ${name.trim()}`);
      } else {
        await create({ name, email, role, homeLocationId, jobId, note });
        toast.success(`Added ${name.trim()}`);
      }
      onDone();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      <DialogHeader>
        <DialogTitle>{editing ? "Edit employee" : "Add employee"}</DialogTitle>
        <DialogDescription>
          They sign in with this email address to clock in.
        </DialogDescription>
      </DialogHeader>

      <div className="grid gap-2">
        <Label htmlFor="employee-name">Name</Label>
        <Input
          id="employee-name"
          className="h-11 text-base"
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoComplete="off"
          required
        />
      </div>

      <div className="grid gap-2">
        <Label htmlFor="employee-email">Email</Label>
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
        />
        {emailChanged && (
          <p className="text-sm text-muted-foreground">
            They&apos;ll need to sign in again with the new email.
          </p>
        )}
      </div>

      <div className="grid gap-2">
        <Label htmlFor="employee-role">Role</Label>
        <Select
          items={ROLE_LABELS}
          value={role}
          onValueChange={(value) => {
            if (value === "admin" || value === "manager" || value === "worker")
              setRole(value);
          }}
          disabled={editing && employee.isMe}
        >
          <SelectTrigger id="employee-role" className="h-11 w-full text-base">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="worker">Worker</SelectItem>
            <SelectItem value="manager">Manager</SelectItem>
            <SelectItem value="admin">Admin</SelectItem>
          </SelectContent>
        </Select>
        <p className="text-sm text-muted-foreground">
          {editing && employee.isMe
            ? "You can't change your own role."
            : ROLE_HELP[role]}
        </p>
      </div>

      {places.length > 0 && (
        <div className="grid gap-2">
          <Label htmlFor="employee-place">Works at</Label>
          <Select
            items={placeItems}
            value={place || null}
            onValueChange={(value) =>
              setPlace(typeof value === "string" ? value : "")
            }
          >
            <SelectTrigger
              id="employee-place"
              className="h-11 w-full text-base"
            >
              <SelectValue placeholder="Choose a place" />
            </SelectTrigger>
            <SelectContent>
              {places.map((p) => (
                <SelectItem key={p._id} value={p._id}>
                  {p.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-sm text-muted-foreground">
            Where they usually work. They can still tap in at any place.
          </p>
        </div>
      )}

      {jobs.length > 0 && (
        <div className="grid gap-2">
          <Label htmlFor="employee-job">Usual job</Label>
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
              <SelectItem value={NO_JOB}>No job yet</SelectItem>
            </SelectContent>
          </Select>
          <p className="text-sm text-muted-foreground">
            What they normally do. Each planned shift can still be for another
            job, at either place.
          </p>
        </div>
      )}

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
          Cancel
        </Button>
        <Button type="submit" className="h-11 px-5 text-base" disabled={saving}>
          {saving ? "Saving…" : editing ? "Save" : "Add employee"}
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
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>Note (optional)</Label>
      <textarea
        id={id}
        rows={3}
        maxLength={500}
        className="min-h-24 w-full border border-input bg-transparent px-3 py-2 text-base outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        placeholder="e.g. No late shifts on Fridays. Can also work in the Hotel kitchen."
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <p className="text-sm text-muted-foreground">
        Only admins and managers see this, never the person themselves. Keep it
        to work facts.
      </p>
    </div>
  );
}
