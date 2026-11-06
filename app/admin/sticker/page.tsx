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
import { errorMessage } from "@/lib/errors";
import { AdminPage } from "@/components/admin/AdminShell";
import { PageHeader } from "@/components/admin/PageHeader";

// Manager page for the NFC stickers: one sticker per place (e.g. Gasthaus and Hotel), so each
// tap records where it happened. Shows each link to write onto its sticker, can make a new one
// if a link leaked, and adds places. In the sidebar under Setup, and linked from the dashboard.
export default function StickerPage() {
  const places = useQuery(api.locations.list);

  return (
    <AdminPage>
      <PageHeader
        title="Sticker links"
        description="Each place has its own sticker and link, so the hours show where people worked."
      />
      {places === undefined ? (
        <p role="status" className="py-8 text-center text-lg">
          Loading…
        </p>
      ) : (
        <>
          {/* Desktop: places side by side; setting up a new one next to the how-to. */}
          {places.length > 0 && (
            <div className="grid gap-x-10 gap-y-8 lg:grid-cols-2">
              {places.map((p) => (
                <StickerLink key={p._id} location={p} />
              ))}
            </div>
          )}
          <div className="grid gap-x-10 gap-y-8 lg:grid-cols-2">
            <AddPlaceForm first={places.length === 0} />
            {places.length > 0 && <HowTo />}
          </div>
        </>
      )}
    </AdminPage>
  );
}

function AddPlaceForm({ first }: { first: boolean }) {
  const create = useMutation(api.locations.create);
  const [name, setName] = useState(first ? "Gasthaus" : "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await create({ name });
      toast.success(`Sticker link for ${name.trim()} created`);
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
      aria-labelledby="add-place-heading"
      className="flex flex-col gap-4 border-t border-foreground pt-4"
    >
      <h2 id="add-place-heading" className="text-xl font-bold">
        {first ? "Set up the first place" : "Add a place"}
      </h2>
      <p className="text-base">
        {first
          ? "No sticker is set up yet. Name the place where the sticker will hang, and HR-Tappa makes a private link for it."
          : "For another building or entrance with its own sticker."}
      </p>
      <div className="grid gap-2">
        <Label htmlFor="location-name">Name of the place</Label>
        <Input
          id="location-name"
          className="h-11 max-w-sm text-base"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Hotel"
          required
        />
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
        {saving ? "Creating…" : first ? "Create sticker link" : "Add place"}
      </Button>
    </form>
  );
}

function StickerLink({
  location,
}: {
  location: { _id: Id<"locations">; name: string; tagToken: string };
}) {
  const rotate = useMutation(api.locations.rotateToken);
  const [confirming, setConfirming] = useState(false);
  const [rotating, setRotating] = useState(false);
  // The link uses this site's own address, so it's right for whichever deployment you're on.
  const url = `${window.location.origin}/tap?t=${location.tagToken}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link copied");
    } catch {
      toast.error("Couldn't copy. Select the link and copy it by hand.");
    }
  }

  async function makeNew() {
    setRotating(true);
    try {
      await rotate({ id: location._id });
      toast.success(`New link for ${location.name}. Rewrite that sticker now.`);
      setConfirming(false);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setRotating(false);
    }
  }

  return (
    <>
      <section
        aria-labelledby={`link-${location._id}`}
        className="flex flex-col gap-3 border-t border-foreground pt-4"
      >
        <h2 id={`link-${location._id}`} className="text-xl font-bold">
          {location.name}
        </h2>
        <p className="text-base text-muted-foreground">
          Write this link onto the NFC sticker. Phones open it when they tap the
          sticker.
        </p>
        <p
          className="border border-border bg-muted p-3 font-mono text-base [overflow-wrap:anywhere]"
          aria-label={`Sticker link for ${location.name}`}
        >
          {url}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            className="h-11 px-5 text-base"
            onClick={copy}
            aria-label={`Copy the ${location.name} link`}
          >
            Copy link
          </Button>
          <Button
            variant="outline"
            className="h-11 px-5 text-base"
            onClick={() => setConfirming(true)}
            aria-label={`Make a new link for ${location.name}`}
          >
            Make a new link
          </Button>
        </div>
        <p className="text-sm text-muted-foreground">
          Keep this link private: anyone who has it can clock in from anywhere.
          If it was shared or photographed, make a new link and rewrite the
          sticker.
        </p>
      </section>

      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Make a new link for {location.name}?</DialogTitle>
            <DialogDescription>
              The current {location.name} link stops working straight away.
              Nobody can clock in with that sticker until you write the new link
              onto it. Other places and hours already recorded are not affected.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              className="h-11 px-5 text-base"
              onClick={() => setConfirming(false)}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              className="h-11 px-5 text-base"
              onClick={makeNew}
              disabled={rotating}
            >
              {rotating ? "Creating…" : "Make a new link"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function HowTo() {
  return (
    <section
      aria-labelledby="howto-heading"
      className="flex flex-col gap-2 border-t border-foreground pt-4"
    >
      <h2 id="howto-heading" className="text-xl font-bold">
        How to write the sticker
      </h2>
      <ol className="list-decimal space-y-1 pl-6 text-base">
        <li>
          Install a free NFC writing app, e.g. “NFC Tools” (iPhone or Android).
        </li>
        <li>
          Copy the link of that place above and send it to that phone. Each
          sticker gets its own place’s link.
        </li>
        <li>In the app: Write → Add a record → URL → paste the link.</li>
        <li>Tap Write and hold the phone on the sticker until it confirms.</li>
        <li>
          Test: tap the sticker with your phone. You should see “Clocked in”.
        </li>
      </ol>
    </section>
  );
}
