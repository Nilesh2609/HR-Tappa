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

// Manager page for the NFC sticker: shows the link to write onto the sticker, and can make
// a new one if the old link leaked. Linked from the dashboard (keeps the nav short on phones).
export default function StickerPage() {
  const location = useQuery(api.locations.current);

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-5 p-4 sm:p-6">
      <h1 className="text-2xl font-bold">Sticker link</h1>
      {location === undefined ? (
        <p role="status" className="py-8 text-center text-lg">
          Loading…
        </p>
      ) : location === null ? (
        <SetupForm />
      ) : (
        <StickerLink location={location} />
      )}
    </main>
  );
}

function SetupForm() {
  const create = useMutation(api.locations.create);
  const [name, setName] = useState("Main entrance");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await create({ name });
      toast.success("Sticker link created");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={onSubmit}
      className="flex flex-col gap-4 rounded-xl p-4 ring-1 ring-foreground/10"
    >
      <p className="text-base">
        No sticker is set up yet. Name the place where the sticker will hang,
        and HR-Tappa makes a private link for it.
      </p>
      <div className="grid gap-2">
        <Label htmlFor="location-name">Where is the sticker?</Label>
        <Input
          id="location-name"
          className="h-11 max-w-sm text-base"
          value={name}
          onChange={(e) => setName(e.target.value)}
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
        {saving ? "Creating…" : "Create sticker link"}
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
      toast.success("New link created. Rewrite every sticker now.");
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
        aria-labelledby="link-heading"
        className="flex flex-col gap-3 rounded-xl p-4 ring-1 ring-foreground/10"
      >
        <h2 id="link-heading" className="text-xl font-bold">
          {location.name}
        </h2>
        <p className="text-base text-muted-foreground">
          Write this link onto the NFC sticker. Phones open it when they tap the
          sticker.
        </p>
        <p
          className="rounded-lg bg-muted p-3 font-mono text-base [overflow-wrap:anywhere]"
          aria-label="Sticker link"
        >
          {url}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button className="h-11 px-5 text-base" onClick={copy}>
            Copy link
          </Button>
          <Button
            variant="outline"
            className="h-11 px-5 text-base"
            onClick={() => setConfirming(true)}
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

      <section
        aria-labelledby="howto-heading"
        className="flex flex-col gap-2 rounded-xl p-4 ring-1 ring-foreground/10"
      >
        <h2 id="howto-heading" className="text-xl font-bold">
          How to write the sticker
        </h2>
        <ol className="list-decimal space-y-1 pl-6 text-base">
          <li>
            Install a free NFC writing app, e.g. “NFC Tools” (iPhone or
            Android).
          </li>
          <li>Copy the link above and send it to that phone.</li>
          <li>In the app: Write → Add a record → URL → paste the link.</li>
          <li>
            Tap Write and hold the phone on the sticker until it confirms.
          </li>
          <li>
            Test: tap the sticker with your phone. You should see “Clocked in”.
          </li>
        </ol>
      </section>

      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Make a new sticker link?</DialogTitle>
            <DialogDescription>
              The current link stops working straight away. Nobody can clock in
              with the sticker until you write the new link onto it. Hours
              already recorded are not affected.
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
