"use client";

import { useT, type T } from "@/components/LanguageProvider";
import { useMutation, useQuery } from "convex/react";
import { useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { Copy, Plus } from "lucide-react";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { errorMessage } from "@/lib/errors";
import { AdminPage } from "@/components/admin/AdminShell";
import { PageHeader } from "@/components/admin/PageHeader";
import { placeColor } from "@/components/admin/StaffStatus";
import { LoadingBlocks } from "@/components/LoadingBlocks";

type Place = {
  _id: Id<"locations">;
  name: string;
  tagToken: string;
  hasRooms: boolean;
};

/** The last characters of a link, to compare with what NFC Tools reads off the sticker. */
const tail = (token: string) => token.slice(-6);

// The link uses this site's own address, so it's right for whichever deployment you're on.
const linkFor = (token: string) => `${window.location.origin}/tap?t=${token}`;

/** "hr-tappa.vercel.app/tap?t=Ab3d…x9Kq2Z": cut in the middle, so the end (checked with
 *  NFC Tools' Read) always shows. The full link is in the title and the copy buttons. */
function shortLink(token: string): string {
  return `${window.location.host}/tap?t=${token.slice(0, 4)}…${tail(token)}`;
}

// Admin page for the NFC stickers: one sticker per place (e.g. Gasthaus and Hotel), so each
// tap records where it happened. Same pattern as Staff / Timesheet (2026-11-15): header band
// with counts and the main action, one banded table of places, help below.
export default function StickerPage() {
  const t = useT();
  const places = useQuery(api.locations.list);
  const [adding, setAdding] = useState(false);
  const [toReplace, setToReplace] = useState<Place | null>(null);
  const first = places !== undefined && places.length === 0;

  return (
    <AdminPage>
      <PageHeader
        title={t("Places & stickers")}
        actions={
          // Main action (maroon, same exception as "Add person" / "Plan schedule").
          <Button
            variant="brand"
            className="h-11 w-full px-5 text-base sm:w-auto"
            onClick={() => setAdding(true)}
          >
            <Plus aria-hidden className="size-4" /> {t("Add a place")}
          </Button>
        }
      />

      {places === undefined ? (
        <LoadingBlocks />
      ) : first ? (
        <div className="flex max-w-prose flex-col items-start gap-3 py-4">
          <p className="text-lg">
            {t(
              "No sticker is set up yet. Name the place where the sticker will hang, and HR-Tappa makes a private link for it.",
            )}
          </p>
          <Button
            className="h-11 px-5 text-base"
            onClick={() => setAdding(true)}
          >
            {t("Set up the first place")}
          </Button>
        </div>
      ) : (
        <>
          <section aria-label={t("Places")} className="flex flex-col border-t border-foreground">

            {/* Phones, tablets and small laptops: one ruled list per place, same actions. */}
            <ul className="xl:hidden">
              {places.map((p) => (
                <li
                  key={p._id}
                  className="flex flex-col gap-2 border-b border-border pt-3 pb-1"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <PlaceTag name={p.name} />
                  </div>
                  <LinkText place={p} />
                  <PlaceActions
                    place={p}
                    onReplace={() => setToReplace(p)}
                    className="-ml-3"
                  />
                </li>
              ))}
            </ul>

            {/* From 1280px: one banded table, fixed columns (narrower, the link column got squeezed). */}
            <Table className="hidden table-fixed xl:table">
              <colgroup>
                <col className="w-48" />
                <col />
                <col className="w-[26rem]" />
              </colgroup>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("Place")}</TableHead>
                  <TableHead>{t("Sticker link")}</TableHead>
                  <TableHead>
                    <span className="sr-only">{t("Actions")}</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {places.map((p) => (
                  <TableRow key={p._id}>
                    <TableCell className="align-top">
                      <div className="flex min-h-11 items-center">
                        <PlaceTag name={p.name} />
                      </div>
                    </TableCell>
                    <TableCell className="align-top">
                      <div className="flex min-h-11 items-center">
                        <LinkText place={p} />
                      </div>
                    </TableCell>
                    <TableCell className="align-top">
                      <PlaceActions
                        place={p}
                        onReplace={() => setToReplace(p)}
                        className="justify-end"
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <p className="mt-3 max-w-prose text-sm text-muted-foreground">
              {t(
                "Keep these links private: with one, staff could clock in without being at the door. Replace a link only if it was shared or photographed.",
              )}
            </p>
          </section>

          {/* Help: always shown, quiet, numbered (Nilesh 2026-11-15). Not collapsed, because
              the people who need it are the ones least likely to open a "Show help". */}
          <div className="grid gap-x-10 gap-y-8 xl:grid-cols-2">
            <NotWorking places={places} />
            <HowTo />
          </div>
        </>
      )}

      <AddPlaceDialog open={adding} onOpenChange={setAdding} first={first} />
      <ReplaceDialog place={toReplace} onClose={() => setToReplace(null)} />
    </AdminPage>
  );
}

/** Section heading like the Staff groups: mono caps bold + quiet count, ink rule under it. */
function SectionHeading({
  id,
  count,
  children,
}: {
  id: string;
  count?: number;
  children: ReactNode;
}) {
  return (
    <h2 id={id} className="border-b border-foreground pb-1 sm:px-2">
      <span className="label-mono text-sm font-bold">{children}</span>
      {count !== undefined && (
        <span className="label-mono text-xs text-muted-foreground">
          {" "}
          · {count}
        </span>
      )}
    </h2>
  );
}

function PlaceTag({ name }: { name: string }) {
  return (
    <Badge variant="outline" className={placeColor(name)}>
      {name}
    </Badge>
  );
}

/** Copies a place's sticker link (NFC Tools adds "https://" itself, so it has a variant without). */
async function copyLink(place: Place, withoutHttps: boolean, t: T) {
  const url = linkFor(place.tagToken);
  try {
    await navigator.clipboard.writeText(
      withoutHttps ? url.replace(/^https?:\/\//, "") : url,
    );
    toast.success(
      withoutHttps
        ? t("{name} link copied without https://", { name: place.name })
        : t("{name} link copied", { name: place.name }),
    );
  } catch {
    // The table shows a shortened link, so the full one goes in the message to copy by hand.
    toast.error(t("Couldn't copy. Select the link here and copy it by hand."), {
      description: url,
      duration: 30_000,
    });
  }
}

/** The shortened link with a copy button right next to it. */
function LinkText({ place }: { place: Place }) {
  const t = useT();
  const url = linkFor(place.tagToken);
  return (
    <span className="flex min-w-0 items-center gap-1">
      <span
        className="min-w-0 truncate font-mono text-sm"
        title={url}
        aria-label={t("Sticker link for {name}, ending in {end}", {
          name: place.name,
          end: tail(place.tagToken),
        })}
      >
        {shortLink(place.tagToken)}
      </span>
      <Button
        type="button"
        variant="ghost"
        className="size-11 shrink-0 p-0"
        aria-label={t("Copy the full {name} link", { name: place.name })}
        title={t("Copy link")}
        onClick={() => void copyLink(place, false, t)}
      >
        <Copy aria-hidden className="size-4" />
      </Button>
    </span>
  );
}

function PlaceActions({
  place,
  onReplace,
  className,
}: {
  place: Place;
  onReplace: () => void;
  className?: string;
}) {
  const t = useT();
  // Quiet outline buttons: clearly buttons, but nothing shouts.
  const quiet = "h-11 px-3 text-sm font-normal";
  return (
    <div className={`flex flex-wrap items-center gap-2 xl:flex-nowrap ${className ?? ""}`}>
      <Button
        variant="outline"
        className={quiet}
        onClick={() => void copyLink(place, false, t)}
        aria-label={t("Copy the full {name} link", { name: place.name })}
      >
        {t("Copy link")}
      </Button>
      <Button
        variant="outline"
        className={quiet}
        onClick={() => void copyLink(place, true, t)}
        aria-label={t("Copy the {name} link without https:// (for NFC Tools)", {
          name: place.name,
        })}
      >
        {t("Copy for NFC Tools")}
      </Button>
      <Button
        variant="outline"
        className={`${quiet} text-muted-foreground hover:text-brand`}
        onClick={onReplace}
        aria-label={t("Replace the {name} link. The old sticker stops working.", {
          name: place.name,
        })}
      >
        {t("Replace link")}
      </Button>
    </div>
  );
}

function AddPlaceDialog({
  open,
  onOpenChange,
  first,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  first: boolean;
}) {
  const t = useT();
  const create = useMutation(api.locations.create);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Fresh form each time it opens (React's "adjust state on prop change" pattern).
  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setName(first ? "Gasthaus" : "");
      setError(null);
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await create({ name });
      toast.success(t("Sticker link for {name} created", { name: name.trim() }));
      onOpenChange(false);
    } catch (err) {
      setError(t.message(errorMessage(err)));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={onSubmit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>
              {first ? t("Set up the first place") : t("Add a place")}
            </DialogTitle>
            <DialogDescription>
              {first
                ? t(
                    "Name the place where the sticker will hang. HR-Tappa makes a private link for it.",
                  )
                : t(
                    "For another building or entrance with its own sticker. HR-Tappa makes a private link for it.",
                  )}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            <Label htmlFor="location-name">{t("Name of the place")}</Label>
            <Input
              id="location-name"
              className="h-11 text-base"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t("e.g. Hotel")}
              required
              autoComplete="off"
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
              onClick={() => onOpenChange(false)}
            >
              {t("Cancel")}
            </Button>
            <Button
              type="submit"
              className="h-11 px-5 text-base"
              disabled={saving}
            >
              {saving
                ? t("Creating…")
                : first
                  ? t("Create sticker link")
                  : t("Add place")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ReplaceDialog({
  place,
  onClose,
}: {
  place: Place | null;
  onClose: () => void;
}) {
  const t = useT();
  const rotate = useMutation(api.locations.rotateToken);
  const [rotating, setRotating] = useState(false);
  const [password, setPassword] = useState("");
  const [wrong, setWrong] = useState<string | null>(null);
  const close = () => {
    setPassword("");
    setWrong(null);
    onClose();
  };

  async function makeNew(e: FormEvent) {
    e.preventDefault();
    if (place === null) return;
    setRotating(true);
    setWrong(null);
    try {
      await rotate({ id: place._id, password });
      toast.success(
        t(
          "New link for {name}. The old sticker no longer works: write the new link onto it now.",
          { name: place.name },
        ),
      );
      close();
    } catch (err) {
      // Wrong password: say so under the field, keep the dialog open.
      setWrong(t.message(errorMessage(err)));
    } finally {
      setRotating(false);
    }
  }

  return (
    <Dialog
      open={place !== null}
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent>
        <form onSubmit={makeNew} className="contents">
          <DialogHeader>
            <DialogTitle>
              {t("Replace the {name} link?", { name: place?.name ?? "" })}
            </DialogTitle>
            <DialogDescription>
              {t(
                "The {name} sticker stops working straight away. Nobody can clock in there until you write the new link onto it. If the sticker just isn't working, this won't fix it: try the “Sticker not working?” steps first. Other places and hours already recorded are not affected.",
                { name: place?.name ?? "" },
              )}
            </DialogDescription>
          </DialogHeader>
          {/* Guardrail (Nilesh 2026-11-20): the password is checked on the server. */}
          <div className="flex flex-col gap-2">
            <Label htmlFor="replace-password">{t("Password")}</Label>
            <Input
              id="replace-password"
              type="password"
              autoComplete="off"
              autoFocus
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                setWrong(null);
              }}
              aria-invalid={wrong !== null}
              aria-describedby="replace-password-help"
              className="h-11 text-base"
            />
            <p
              id="replace-password-help"
              role={wrong ? "alert" : undefined}
              className={wrong ? "text-sm text-destructive" : "text-sm text-muted-foreground"}
            >
              {wrong ?? t("Type the password to replace the link.")}
            </p>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              className="h-11 px-5 text-base"
              onClick={close}
            >
              {t("Cancel")}
            </Button>
            <Button
              type="submit"
              variant="destructive"
              className="h-11 px-5 text-base"
              disabled={rotating || password.trim() === ""}
            >
              {rotating ? t("Replacing…") : t("Replace link")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** One numbered step: mono step number, ruled line (the <ol> still numbers it for screen readers). */
function Step({ n, children }: { n: number; children: ReactNode }) {
  return (
    <li className="grid grid-cols-[2.5rem_1fr] gap-x-2 border-b border-border py-2 text-base">
      <span
        aria-hidden
        className="label-mono pt-0.5 text-sm text-muted-foreground"
      >
        {String(n).padStart(2, "0")}
      </span>
      <span>{children}</span>
    </li>
  );
}

function HowTo() {
  const t = useT();
  const b = { b: (c: ReactNode) => <strong>{c}</strong> };
  return (
    <section aria-labelledby="howto-heading" className="flex flex-col">
      <SectionHeading id="howto-heading">
        {t("How to write the sticker")}
      </SectionHeading>
      <ol className="max-w-prose list-none">
        <Step n={1}>
          {t("Install a free NFC writing app, e.g. “NFC Tools” (iPhone or Android).")}
        </Step>
        <Step n={2}>
          {t(
            "Copy the link of that place above and send it to that phone. Each sticker gets its own place’s link.",
          )}
        </Step>
        <Step n={3}>
          {t.rich(
            "In the app: Write. <b>Remove any old records</b> from the list first, so it holds only one link (a phone opens only the first one).",
            b,
          )}
        </Step>
        <Step n={4}>
          {t.rich(
            "Add a record → URL → paste the link <b>without https://</b> (use “Copy for NFC Tools”; the app adds https:// by itself).",
            b,
          )}
        </Step>
        <Step n={5}>
          {t("Tap Write and hold the phone on the sticker until it confirms.")}
        </Step>
        <Step n={6}>
          {t.rich(
            "Check with Read: <b>one</b> record, and its last characters match the link above.",
            b,
          )}
        </Step>
        <Step n={7}>
          {t.rich(
            "Test while clocked <b>out</b>: tap the sticker. You should see “Clocked in” with the right place. Tap again to clock out.",
            b,
          )}
        </Step>
      </ol>
    </section>
  );
}

/**
 * Troubleshooting, in the order that wastes the least: most "broken" stickers are a test
 * done while clocked in, or a chip written with an extra record. Replacing the link is last,
 * because it makes the sticker stop working until it's rewritten.
 */
function NotWorking({ places }: { places: Place[] }) {
  const t = useT();
  const b = { b: (c: ReactNode) => <strong>{c}</strong> };
  return (
    <section aria-labelledby="not-working-heading" className="flex flex-col">
      <SectionHeading id="not-working-heading">
        {t("Sticker not working? Check in this order")}
      </SectionHeading>
      <ol className="max-w-prose list-none">
        <Step n={1}>
          {t.rich(
            "Test while clocked <b>out</b>. A tap while clocked in clocks you out, whichever sticker it is. Phone unlocked, NFC on, hold the top of the phone on the sticker for 2 seconds.",
            b,
          )}
        </Step>
        <Step n={2}>
          {t.rich(
            "Read the sticker with NFC Tools (Read). It must hold <b>one</b> record, and the link must end in:",
            b,
          )}{" "}
          {places.map((p, i) => (
            <span key={p._id}>
              {i > 0 && ", "}
              {p.name} <span className="font-mono">…{tail(p.tagToken)}</span>
            </span>
          ))}
          . {t("“Empty tag” means nothing is written yet.")}
        </Step>
        <Step n={3}>
          {t(
            "Wrong, empty or more than one record? Write it again (see “How to write the sticker”).",
          )}
        </Step>
        <Step n={4}>
          {t(
            "Only if the link was shared or photographed: replace the link, then write the new one onto the sticker straight away.",
          )}
        </Step>
      </ol>
    </section>
  );
}
