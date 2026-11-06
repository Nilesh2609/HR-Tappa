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
import { AdminPage } from "@/components/admin/AdminShell";
import { PageHeader } from "@/components/admin/PageHeader";
import { LoadingBlocks } from "@/components/LoadingBlocks";
import { errorMessage } from "@/lib/errors";

type Job = {
  _id: Id<"jobs">;
  name: string;
  locationId?: Id<"locations">;
  locationName?: string;
};
const ANY_PLACE = "any";

// Setup → Jobs: the jobs people do (Head Chef, Service, Reception…). Each person has a usual
// job (Staff page) and each planned shift can be for another job, at either place.
export default function JobsPage() {
  const jobs = useQuery(api.jobs.list);
  const places = useQuery(api.locations.list);
  const addStandard = useMutation(api.jobs.addStandard);
  const [editing, setEditing] = useState<Job | null>(null);
  const [removing, setRemoving] = useState<Job | null>(null);
  const archive = useMutation(api.jobs.archive);

  if (jobs === undefined || places === undefined) return <LoadingBlocks />;

  const groups = [
    ...places.map((p) => ({
      key: p._id as string,
      title: p.name,
      jobs: jobs.filter((j) => j.locationId === p._id),
    })),
    {
      key: ANY_PLACE,
      title: "Both places",
      jobs: jobs.filter(
        (j) => !j.locationId || !places.some((p) => p._id === j.locationId),
      ),
    },
  ].filter((g) => g.key !== ANY_PLACE || g.jobs.length > 0);

  return (
    <AdminPage>
      <PageHeader
        title="Jobs"
        description="What people do. Each person has a usual job, and every planned shift can be for another job, at either place."
      />

      {jobs.length === 0 && (
        <section className="flex flex-col items-start gap-3 border-b border-foreground pb-6">
          <p className="text-lg">No jobs yet.</p>
          <Button
            className="h-11 px-5 text-base"
            onClick={async () => {
              try {
                const n = await addStandard({});
                toast.success(`Added ${n} jobs`);
              } catch (err) {
                toast.error(errorMessage(err));
              }
            }}
          >
            Add the Hotel Rennschuh jobs
          </Button>
          <p className="text-sm text-muted-foreground">
            Gasthaus: Head Chef, Chef, Support Chef, Dish Washing, Service.
            Hotel: Reception, Housekeeping, Hotel kitchen, Breakfast service,
            Office, Hausmeister. You can rename or remove them afterwards.
          </p>
        </section>
      )}

      {jobs.length > 0 && (
        <div className="grid gap-x-10 gap-y-8 lg:grid-cols-2">
          {groups.map((g) => (
            <section key={g.key} aria-labelledby={`jobs-${g.key}`}>
              <h2
                id={`jobs-${g.key}`}
                className="flex items-baseline justify-between gap-3 border-b border-foreground pb-2 text-xl font-bold"
              >
                {g.title}
                <span className="label-mono text-sm font-normal text-muted-foreground">
                  {g.jobs.length}
                </span>
              </h2>
              {g.jobs.length === 0 ? (
                <p className="py-3 text-base text-muted-foreground">
                  No jobs here yet.
                </p>
              ) : (
                <ul className="divide-y divide-border">
                  {g.jobs.map((j) => (
                    <li
                      key={j._id}
                      className="flex items-center justify-between gap-3 py-1"
                    >
                      <span className="text-base font-medium">{j.name}</span>
                      <span className="flex">
                        <Button
                          variant="ghost"
                          className="h-11 px-3 text-muted-foreground hover:text-foreground"
                          onClick={() => setEditing(j)}
                          aria-label={`Edit ${j.name}`}
                        >
                          Edit
                        </Button>
                        <Button
                          variant="ghost"
                          className="h-11 px-3 text-muted-foreground hover:text-brand"
                          onClick={() => setRemoving(j)}
                          aria-label={`Remove ${j.name}`}
                        >
                          Remove
                        </Button>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </div>
      )}

      <AddJobForm places={places} />

      <Dialog
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
      >
        <DialogContent>
          {editing && (
            <EditJobForm
              job={editing}
              places={places}
              onDone={() => setEditing(null)}
            />
          )}
        </DialogContent>
      </Dialog>

      <Dialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove {removing?.name}?</DialogTitle>
            <DialogDescription>
              It disappears from the job lists. People who had it as their usual
              job show &quot;No job yet&quot;; planned shifts keep the name.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              className="h-11 px-5 text-base"
              onClick={() => setRemoving(null)}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              className="h-11 px-5 text-base"
              onClick={async () => {
                if (!removing) return;
                const { _id, name } = removing;
                setRemoving(null);
                try {
                  await archive({ id: _id });
                  toast.success(`Removed ${name}`);
                } catch (err) {
                  toast.error(errorMessage(err));
                }
              }}
            >
              Remove
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AdminPage>
  );
}

function PlacePicker({
  id,
  places,
  value,
  onChange,
}: {
  id: string;
  places: { _id: Id<"locations">; name: string }[];
  value: string;
  onChange: (v: string) => void;
}) {
  const items: Record<string, string> = { [ANY_PLACE]: "Both places" };
  for (const p of places) items[p._id] = p.name;
  return (
    <Select
      items={items}
      value={value}
      onValueChange={(v) => onChange(typeof v === "string" ? v : ANY_PLACE)}
    >
      <SelectTrigger id={id} className="h-11 w-full text-base">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {places.map((p) => (
          <SelectItem key={p._id} value={p._id}>
            {p.name}
          </SelectItem>
        ))}
        <SelectItem value={ANY_PLACE}>Both places</SelectItem>
      </SelectContent>
    </Select>
  );
}

function AddJobForm({
  places,
}: {
  places: { _id: Id<"locations">; name: string }[];
}) {
  const create = useMutation(api.jobs.create);
  const [name, setName] = useState("");
  const [place, setPlace] = useState<string>(places[0]?._id ?? ANY_PLACE);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await create({
        name,
        ...(place !== ANY_PLACE
          ? { locationId: place as Id<"locations"> }
          : {}),
      });
      toast.success(`Added ${name.trim()}`);
      setName("");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={onSubmit}
      aria-labelledby="add-job-heading"
      className="flex max-w-xl flex-col gap-4 border-t border-foreground pt-4"
    >
      <h2 id="add-job-heading" className="text-xl font-bold">
        Add a job
      </h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor="job-name">Name</Label>
          <Input
            id="job-name"
            className="h-11 text-base"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Bar"
            required
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="job-place">Usually at</Label>
          <PlacePicker
            id="job-place"
            places={places}
            value={place}
            onChange={setPlace}
          />
        </div>
      </div>
      {error && (
        <p role="alert" className="text-sm font-medium text-destructive">
          {error}
        </p>
      )}
      <Button
        type="submit"
        className="h-11 w-fit px-5 text-base"
        disabled={saving}
      >
        {saving ? "Adding…" : "Add job"}
      </Button>
    </form>
  );
}

function EditJobForm({
  job,
  places,
  onDone,
}: {
  job: Job;
  places: { _id: Id<"locations">; name: string }[];
  onDone: () => void;
}) {
  const update = useMutation(api.jobs.update);
  const [name, setName] = useState(job.name);
  const [place, setPlace] = useState<string>(job.locationId ?? ANY_PLACE);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await update({
        id: job._id,
        name,
        ...(place !== ANY_PLACE
          ? { locationId: place as Id<"locations"> }
          : {}),
      });
      toast.success(`Saved ${name.trim()}`);
      onDone();
    } catch (err) {
      setError(errorMessage(err));
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      <DialogHeader>
        <DialogTitle>Edit job</DialogTitle>
        <DialogDescription>
          People and planned shifts with this job keep it.
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-2">
        <Label htmlFor="edit-job-name">Name</Label>
        <Input
          id="edit-job-name"
          className="h-11 text-base"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="edit-job-place">Usually at</Label>
        <PlacePicker
          id="edit-job-place"
          places={places}
          value={place}
          onChange={setPlace}
        />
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
          {saving ? "Saving…" : "Save"}
        </Button>
      </DialogFooter>
    </form>
  );
}
