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
import { NoteField } from "@/components/admin/EmployeeDialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  STATUS_LABELS,
  STATUS_ORDER,
  type StaffStatus,
} from "@/components/admin/StaffStatus";
import { errorMessage } from "@/lib/errors";

export type NotePerson = {
  _id: Id<"employees">;
  name: string;
  details: string; // e.g. "Chef · Gasthaus"
  note?: string;
  status: StaffStatus;
  active?: boolean; // false = deactivated (still has plans left)
};

/** Status and private note of one person, from the Schedule (managers + admins). */
export function NoteDialog({
  person,
  onClose,
}: {
  person: NotePerson | null; // null = closed
  onClose: () => void;
}) {
  return (
    <Dialog open={person !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        {person && <NoteForm person={person} onDone={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function NoteForm({
  person,
  onDone,
}: {
  person: NotePerson;
  onDone: () => void;
}) {
  // Status and note are saved together in one step, so it's never half saved.
  const save = useMutation(api.rota.setStatusAndNote);
  const [status, setStatusValue] = useState<StaffStatus>(person.status);
  const [note, setNoteText] = useState(person.note ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      // Only what was changed here, so someone else's change to the other field (made
      // while this was open) isn't overwritten with the old value.
      await save({
        id: person._id,
        ...(status !== person.status ? { status } : {}),
        ...(note.trim() !== (person.note ?? "").trim() ? { note } : {}),
      });
      toast.success(`Saved ${person.name}'s status and note`);
      onDone();
    } catch (err) {
      setError(errorMessage(err));
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      <DialogHeader>
        <DialogTitle>{person.name}: status and note</DialogTitle>
        <DialogDescription>{person.details}</DialogDescription>
      </DialogHeader>
      {person.active === false && (
        <p role="note" className="border-l-4 border-brand pl-2 text-sm">
          <span className="label-mono text-xs font-bold text-brand">
            Deactivated
          </span>{" "}
          {person.name} can&apos;t sign in or be planned any more.
        </p>
      )}
      <div className="grid gap-2">
        <Label htmlFor="schedule-status">Status</Label>
        <Select
          items={STATUS_LABELS}
          value={status}
          onValueChange={(v) =>
            typeof v === "string" &&
            STATUS_ORDER.includes(v as StaffStatus) &&
            setStatusValue(v as StaffStatus)
          }
        >
          <SelectTrigger
            id="schedule-status"
            aria-describedby="schedule-status-help"
            className="h-11 w-full text-base"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {STATUS_ORDER.map((st) => (
              <SelectItem key={st} value={st}>
                {STATUS_LABELS[st]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p id="schedule-status-help" className="text-sm text-muted-foreground">
          Applies from now until you change it. There is no end date, so set it
          back to Working when they return.
        </p>
      </div>
      <NoteField id="schedule-note" value={note} onChange={setNoteText} />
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
          {saving ? "Saving…" : "Save"}
        </Button>
      </DialogFooter>
    </form>
  );
}
