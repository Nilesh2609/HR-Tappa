"use client";

import { useT } from "@/components/LanguageProvider";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { useRef } from "react";
import { cn } from "@/lib/utils";

// One look for every square control in a calendar toolbar: 44px, thin ink border, no radius.
export const navBox =
  "inline-flex h-11 shrink-0 items-center justify-center border border-foreground bg-transparent text-base hover:bg-muted focus-visible:z-10 focus-visible:ring-4 focus-visible:ring-ring/50 focus-visible:outline-none";

/**
 * Joined boxes (‹ range ›, Week | Month, Gasthaus | Hotel): ONE border on the group and a 1px
 * divider before every item but the first (2026-11-15). Before, each box drew its own border
 * and overlapped the next by -1px; with the compact density's fractional widths the two lines
 * could snap to different pixels and the shared edge read as a 2px line. Now every edge is 1px.
 * `segGroup` goes on the wrapper, `segItem` on each child (button or span).
 */
export const segGroup = "flex h-11 border border-foreground";
export const segItem =
  "relative inline-flex shrink-0 items-center justify-center border-foreground bg-transparent text-base not-first:border-l hover:bg-muted focus-visible:z-10 focus-visible:ring-4 focus-visible:ring-ring/50 focus-visible:outline-none";

/**
 * Calendar navigation: ‹ range › + Today (+ an optional calendar button to jump to any date).
 * Used on the Schedule (week / month) and the worker calendar (month). Icon-only buttons have
 * an aria-label and a native `title` tooltip. "Today" stays focusable when you are already
 * there (aria-disabled, greyed) so focus never drops to the page.
 *
 * Go to date: a visually hidden native `<input type="date">` opened with `showPicker()`
 * (Chrome, Edge, Firefox, Safari 16+), falling back to focus + click. No extra dependency.
 */
export function DateNav({
  unit,
  range,
  onStep,
  atToday,
  onToday,
  jump,
  className,
}: {
  unit: "week" | "month";
  range: string; // what is shown, e.g. "9 – 15 Nov 2026" or "November 2026"
  onStep: (dir: -1 | 1) => void;
  atToday: boolean;
  onToday: () => void;
  jump?: { value: string; onChange: (date: string) => void };
  className?: string;
}) {
  const t = useT();
  const inputRef = useRef<HTMLInputElement>(null);
  const openPicker = () => {
    const el = inputRef.current;
    if (!el) return;
    try {
      if (typeof el.showPicker === "function") return el.showPicker();
    } catch {
      // Some browsers refuse showPicker (old Safari, sandboxed frames): fall through.
    }
    el.focus();
    el.click();
  };
  const prev = unit === "week" ? t("Previous week") : t("Previous month");
  const next = unit === "week" ? t("Next week") : t("Next month");
  const todayTip = atToday
    ? unit === "week"
      ? t("Already showing this week")
      : t("Already showing this month")
    : unit === "week"
      ? t("Go to this week")
      : t("Go to this month");
  return (
    <div
      role="group"
      aria-label={unit === "week" ? t("Choose week") : t("Choose month")}
      className={cn("flex min-w-0 items-center gap-1.5", className)}
    >
      <div className={cn(segGroup, "min-w-0 flex-1 sm:flex-none")}>
        <button
          type="button"
          aria-label={prev}
          title={prev}
          onClick={() => onStep(-1)}
          className={cn(segItem, "w-11")}
        >
          <ChevronLeft aria-hidden className="size-5" />
        </button>
        <span
          aria-live="polite"
          className="flex min-w-0 flex-1 items-center justify-center border-l border-foreground px-1 text-center text-sm leading-tight font-medium tabular-nums sm:min-w-[9.5rem] sm:flex-none sm:px-2.5 sm:whitespace-nowrap"
        >
          {/* Plain words in the normal font, so it reads like a sentence (2026-11-15). Fits its
              text from 640px; the min width covers "30 Nov – 6 Dec 2026", so stepping between
              weeks doesn't make the buttons jump. */}
          {range}
        </span>
        <button
          type="button"
          aria-label={next}
          title={next}
          onClick={() => onStep(1)}
          className={cn(segItem, "w-11")}
        >
          <ChevronRight aria-hidden className="size-5" />
        </button>
      </div>
      <button
        type="button"
        aria-disabled={atToday}
        title={todayTip}
        onClick={() => !atToday && onToday()}
        className={cn(
          navBox,
          "px-2.5 text-sm",
          atToday &&
            "cursor-default border-border text-muted-foreground hover:bg-transparent",
        )}
      >
        {t("Today")}
      </button>
      {jump && (
        <span className="relative shrink-0">
          <button
            type="button"
            aria-label={t("Go to date")}
            title={t("Go to date")}
            onClick={openPicker}
            className={cn(navBox, "w-11")}
          >
            <CalendarDays aria-hidden className="size-5" />
          </button>
          {/* Under the button, so the browser's picker opens right there. */}
          <input
            ref={inputRef}
            type="date"
            tabIndex={-1}
            aria-hidden
            className="pointer-events-none absolute inset-0 size-full opacity-0"
            value={jump.value}
            onChange={(e) => jump.onChange(e.target.value)}
          />
        </span>
      )}
    </div>
  );
}
