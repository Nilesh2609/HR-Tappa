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
import { LoadingBlocks } from "@/components/LoadingBlocks";

/** The last characters of a link, to compare with what NFC Tools reads off the sticker. */
const tail = (token: string) => token.slice(-6);

// Manager page for the NFC stickers: one sticker per place (e.g. Gasthaus and Hotel), so each
// tap records where it happened. Shows each link to write onto its sticker, can make a new one
// if a link leaked, and adds places. In the sidebar under Setup, and linked from the dashboard.
export default function StickerPage() {
  const places = useQuery(api.locations.list);

  return (
    <AdminPage>
      <PageHeader
        title="Places & stickers"
        description="Each place has its own sticker and link, so the hours show where people worked."
      />
      {places === undefined ? (
        <LoadingBlocks />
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
          {places.length > 0 && (
            <div className="grid gap-x-10 gap-y-8 lg:grid-cols-2">
              <NotWorking places={places} />
              <HowTo />
            </div>
          )}
          <div className="grid gap-x-10 gap-y-8 lg:grid-cols-2">
            <AddPlaceForm first={places.length === 0} />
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

  // NFC Tools adds "https://" itself, so the link is pasted there without it.
  async function copy(withoutHttps = false) {
    try {
      await navigator.clipboard.writeText(
        withoutHttps ? url.replace(/^https?:\/\//, "") : url,
      );
      toast.success(
        withoutHttps ? "Link copied without https://" : "Link copied",
      );
    } catch {
      toast.error("Couldn't copy. Select the link and copy it by hand.");
    }
  }

  async function makeNew() {
    setRotating(true);
    try {
      await rotate({ id: location._id });
      toast.success(
        `New link for ${location.name}. The old sticker no longer works: write the new link onto it now.`,
      );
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
        {/* Always at least two lines tall, so places side by side stay level even when
            only one link wraps (audit #4). */}
        <p
          className="min-h-[calc(2lh+1.5rem+2px)] border border-border bg-muted p-3 font-mono text-base [overflow-wrap:anywhere]"
          aria-label={`Sticker link for ${location.name}`}
        >
          {url}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            className="h-11 px-5 text-base"
            onClick={() => copy(true)}
            aria-label={`Copy the ${location.name} link without https:// (for NFC Tools)`}
          >
            Copy for NFC Tools
          </Button>
          <Button
            variant="outline"
            className="h-11 px-5 text-base"
            onClick={() => copy()}
            aria-label={`Copy the full ${location.name} link`}
          >
            Copy full link
          </Button>
        </div>
        <p className="text-sm text-muted-foreground">
          &ldquo;Copy for NFC Tools&rdquo; leaves out https://, because the app
          adds it by itself. The link ends in{" "}
          <span className="font-mono text-foreground">
            …{tail(location.tagToken)}
          </span>
          .
        </p>
        <p className="text-sm text-muted-foreground">
          Keep this link private: with it, staff could clock in without being
          at the door. Only if it was shared or photographed:
        </p>
        <div>
          <Button
            variant="outline"
            className="h-11 px-5 text-base"
            onClick={() => setConfirming(true)}
            aria-label={`Replace the ${location.name} link. The old sticker stops working.`}
          >
            Replace link (old sticker stops working)
          </Button>
        </div>
      </section>

      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Replace the {location.name} link?</DialogTitle>
            <DialogDescription>
              The {location.name} sticker stops working straight away. Nobody
              can clock in there until you write the new link onto it. If the
              sticker just isn&apos;t working, this won&apos;t fix it: try the
              &ldquo;Sticker not working?&rdquo; steps first. Other places and
              hours already recorded are not affected.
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
              {rotating ? "Replacing…" : "Replace link"}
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
        <li>
          In the app: Write. <strong>Remove any old records</strong> from the
          list first, so it holds only one link (a phone opens only the first
          one).
        </li>
        <li>
          Add a record → URL → paste the link <strong>without https://</strong>{" "}
          (use &ldquo;Copy for NFC Tools&rdquo;; the app adds https:// by
          itself).
        </li>
        <li>Tap Write and hold the phone on the sticker until it confirms.</li>
        <li>
          Check with Read: <strong>one</strong> record, and its last characters
          match the link above.
        </li>
        <li>
          Test while clocked <strong>out</strong>: tap the sticker. You should
          see &ldquo;Clocked in&rdquo; with the right place. Tap again to clock
          out.
        </li>
      </ol>
    </section>
  );
}

/**
 * Troubleshooting, in the order that wastes the least: most "broken" stickers are a test
 * done while clocked in, or a chip written with an extra record. Replacing the link is last,
 * because it makes the sticker stop working until it's rewritten.
 */
function NotWorking({
  places,
}: {
  places: { _id: Id<"locations">; name: string; tagToken: string }[];
}) {
  return (
    <section
      aria-labelledby="not-working-heading"
      className="flex flex-col gap-2 border-t border-foreground pt-4"
    >
      <h2 id="not-working-heading" className="text-xl font-bold">
        Sticker not working?
      </h2>
      <p className="text-base">Check in this order:</p>
      <ol className="list-decimal space-y-1 pl-6 text-base">
        <li>
          Test while clocked <strong>out</strong>. A tap while clocked in
          clocks you out, whichever sticker it is. Phone unlocked, NFC on, hold
          the top of the phone on the sticker for 2 seconds.
        </li>
        <li>
          Read the sticker with NFC Tools (Read). It must hold{" "}
          <strong>one</strong> record, and the link must end in:{" "}
          {places.map((p, i) => (
            <span key={p._id}>
              {i > 0 && ", "}
              {p.name}{" "}
              <span className="font-mono">…{tail(p.tagToken)}</span>
            </span>
          ))}
          . &ldquo;Empty tag&rdquo; means nothing is written yet.
        </li>
        <li>
          Wrong, empty or more than one record? Write it again (see &ldquo;How
          to write the sticker&rdquo;).
        </li>
        <li>
          Only if the link was shared or photographed: replace the link, then
          write the new one onto the sticker straight away.
        </li>
      </ol>
    </section>
  );
}
