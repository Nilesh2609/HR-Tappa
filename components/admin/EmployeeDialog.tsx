"use client";

import { useMutation } from "convex/react";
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

type Role = "manager" | "worker";

export type EditableEmployee = {
  _id: Id<"employees">;
  name: string;
  email: string;
  role: Role;
  isMe: boolean;
};

// Labels for the role picker (Base UI's Select shows these instead of the raw value).
const ROLE_LABELS: Record<Role, string> = {
  worker: "Worker",
  manager: "Manager",
};

/** Add a new employee (employee = null) or edit an existing one. */
export function EmployeeDialog({
  open,
  onOpenChange,
  employee,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  employee: EditableEmployee | null;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        {/* The popup unmounts when closed, so the form starts fresh on every open. */}
        <EmployeeForm employee={employee} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function EmployeeForm({
  employee,
  onDone,
}: {
  employee: EditableEmployee | null;
  onDone: () => void;
}) {
  const create = useMutation(api.employees.create);
  const update = useMutation(api.employees.update);
  const [name, setName] = useState(employee?.name ?? "");
  const [email, setEmail] = useState(employee?.email ?? "");
  const [role, setRole] = useState<Role>(employee?.role ?? "worker");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const editing = employee !== null;
  const emailChanged = editing && email.trim().toLowerCase() !== employee.email;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      if (editing) {
        await update({ id: employee._id, name, email, role });
        toast.success(`Saved ${name.trim()}`);
      } else {
        await create({ name, email, role });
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
            if (value === "manager" || value === "worker") setRole(value);
          }}
          disabled={editing && employee.isMe}
        >
          <SelectTrigger id="employee-role" className="h-11 w-full text-base">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="worker">Worker</SelectItem>
            <SelectItem value="manager">Manager</SelectItem>
          </SelectContent>
        </Select>
        {editing && employee.isMe && (
          <p className="text-sm text-muted-foreground">
            You can&apos;t change your own role.
          </p>
        )}
      </div>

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
