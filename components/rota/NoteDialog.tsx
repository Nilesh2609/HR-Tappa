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
import { errorMessage } from "@/lib/errors";

export type NotePerson = {
  _id: Id<"employees">;
  name: string;
  details: string; // e.g. "Chef · Gasthaus"
  note?: string;
};

/** Read or change the private note about one person, from the Schedule (managers + admins). */
export function NoteDialog({
  person,
  onClose,
}: {
  person: NotePerson | null; // null = closed
  onClose: () => void;
}) {
  return (
    <Dialog open={person !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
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
  const setNote = useMutation(api.employees.setNote);
  const [note, setNoteText] = useState(person.note ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await setNote({ id: person._id, note });
      toast.success(`Saved the note about ${person.name}`);
      onDone();
    } catch (err) {
      setError(errorMessage(err));
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      <DialogHeader>
        <DialogTitle>{person.name}</DialogTitle>
        <DialogDescription>{person.details}</DialogDescription>
      </DialogHeader>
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
          {saving ? "Saving…" : "Save note"}
        </Button>
      </DialogFooter>
    </form>
  );
}
