"use client";

import { Popover } from "@base-ui/react/popover";
import { useMutation, useQuery } from "convex/react";
import { Bell } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { useT, type T } from "@/components/LanguageProvider";
import { dayText } from "@/components/fields/DateField";
import { planRange } from "@/lib/plan";
import { berlinDateKey, formatDateKey } from "@/lib/time";
import { useNow } from "@/lib/useNow";

type Item = {
  _id: Id<"notifications">;
  kind: "planned" | "changed" | "removed";
  start: number;
  end: number;
  openEnd?: boolean;
  placeName: string;
  byName: string;
  at: number;
  read: boolean;
};

/**
 * The bell (Nilesh 2026-11-23): a count when someone plans, changes or removes one of your
 * upcoming shifts, a toast if the app is open when it happens, and the list on a tap. Opening it
 * marks everything seen. Sits in every signed-in top bar and in the sidebar's name row.
 */
export function NotificationBell({
  side = "bottom",
}: {
  side?: "bottom" | "right"; // "right": in the laptop sidebar, the list opens beside it
}) {
  const t = useT();
  const now = useNow();
  const data = useQuery(api.notifications.mine);
  const markAllRead = useMutation(api.notifications.markAllRead);
  const [open, setOpen] = useState(false);
  // Shown as new for as long as the list stays open, though they're marked read on opening.
  const [newWhenOpened, setNewWhenOpened] = useState<Set<string>>(new Set());
  const unread = data?.unread ?? 0;

  // A toast for what arrives while the app is open; nothing for what was already there.
  const newest = useRef<number | null>(null);
  useEffect(() => {
    if (data === undefined) return;
    const latest = data.items[0]?.at ?? 0;
    if (newest.current !== null && latest > newest.current) {
      const fresh = data.items.filter((n) => n.at > (newest.current ?? 0) && !n.read);
      if (fresh.length === 1) toast(headline(fresh[0], t));
      else if (fresh.length > 1)
        toast(t.plural(fresh.length, "{n} change to your shifts", "{n} changes to your shifts"));
    }
    newest.current = Math.max(newest.current ?? 0, latest);
  }, [data, t]);

  function onOpenChange(next: boolean) {
    setOpen(next);
    if (next && data) {
      setNewWhenOpened(new Set(data.items.filter((n) => !n.read).map((n) => n._id)));
      if (unread > 0) void markAllRead({});
    }
  }

  const label =
    unread > 0
      ? t.plural(unread, "Notifications, {n} new", "Notifications, {n} new")
      : t("Notifications");

  return (
    <Popover.Root open={open} onOpenChange={onOpenChange}>
      <Popover.Trigger
        aria-label={label}
        title={label}
        className="relative inline-flex size-11 shrink-0 items-center justify-center hover:bg-muted hover:text-brand focus-visible:ring-4 focus-visible:ring-ring/50 focus-visible:outline-none data-[popup-open]:bg-foreground data-[popup-open]:text-background"
      >
        <Bell aria-hidden className="size-5" />
        {unread > 0 && (
          <span
            aria-hidden
            className="absolute top-1 right-1 flex h-4.5 min-w-4.5 items-center justify-center bg-brand px-1 text-[11px] leading-none font-bold text-white tabular-nums"
          >
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner
          side={side}
          align="end"
          sideOffset={8}
          collisionPadding={8}
          className="z-50"
        >
          <Popover.Popup className="flex max-h-[min(32rem,calc(100dvh-5rem))] w-[min(22rem,calc(100vw-1rem))] flex-col border border-foreground bg-card text-foreground outline-none">
            <div className="flex items-baseline justify-between gap-3 border-b border-foreground px-4 py-3">
              <Popover.Title className="m-0 text-base font-bold">
                {t("Notifications")}
              </Popover.Title>
              {newWhenOpened.size > 0 && (
                <span className="label-mono text-xs text-brand">
                  {t.plural(newWhenOpened.size, "{n} new", "{n} new")}
                </span>
              )}
            </div>
            {data === undefined ? null : data.items.length === 0 ? (
              <p className="m-0 px-4 py-6 text-sm text-muted-foreground">
                {t("Nothing yet. When someone plans, changes or removes one of your shifts, it shows up here.")}
              </p>
            ) : (
              <ul className="m-0 flex-1 list-none overflow-y-auto overscroll-contain p-0">
                {data.items.map((n) => {
                  const isNew = newWhenOpened.has(n._id);
                  return (
                    <li
                      key={n._id}
                      className={`grid gap-1 border-b border-border py-3 pr-4 ${isNew ? "border-l-4 border-l-brand pl-3" : "pl-4"}`}
                    >
                      <span className="label-mono flex flex-wrap gap-x-2 text-xs text-muted-foreground">
                        <span className={isNew ? "font-bold text-brand" : "text-foreground"}>
                          {kindWord(n.kind, t)}
                        </span>
                        {isNew && (
                          <span className="bg-brand px-1 font-bold text-white">{t("New")}</span>
                        )}
                        {now !== null && <span>{ago(n.at, now, t)}</span>}
                      </span>
                      <span className={`text-sm tabular-nums ${n.kind === "removed" ? "line-through" : "font-bold"}`}>
                        {dayText(berlinDateKey(n.start), t.locale)}, {planRange(n, t)}
                      </span>
                      <span className="text-sm text-muted-foreground">{detail(n, t)}</span>
                    </li>
                  );
                })}
              </ul>
            )}
            <Link
              href="/me"
              onClick={() => setOpen(false)}
              className="label-mono border-t border-foreground px-4 py-3 text-xs underline underline-offset-4 hover:text-brand"
            >
              {t("See my shifts")}
            </Link>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

function kindWord(kind: Item["kind"], t: T): string {
  return kind === "planned"
    ? t("Shift planned")
    : kind === "changed"
      ? t("Shift changed")
      : t("Shift removed");
}

function detail(n: Item, t: T): string {
  return n.kind === "planned"
    ? t("{name} planned you at {place}.", { name: n.byName, place: n.placeName })
    : n.kind === "changed"
      ? t("{name} changed it. Now at {place}.", { name: n.byName, place: n.placeName })
      : t("{name} took it off the schedule.", { name: n.byName });
}

/** The toast line: what happened and when, in one go. */
function headline(n: Item, t: T): string {
  const when = `${dayText(berlinDateKey(n.start), t.locale)}, ${planRange(n, t)}`;
  return n.kind === "planned"
    ? t("New shift: {when} at {place}", { when, place: n.placeName })
    : n.kind === "changed"
      ? t("Shift changed: {when} at {place}", { when, place: n.placeName })
      : t("Shift removed: {when}", { when });
}

function ago(at: number, now: number, t: T): string {
  const minutes = Math.max(0, Math.round((now - at) / 60_000));
  if (minutes < 1) return t("Just now");
  if (minutes < 60) return t.plural(minutes, "{n} min ago", "{n} min ago");
  const hours = Math.round(minutes / 60);
  if (hours < 24) return t.plural(hours, "{n} hour ago", "{n} hours ago");
  return formatDateKey(berlinDateKey(at));
}
