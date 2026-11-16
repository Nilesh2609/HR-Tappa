"use client";

import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { useRef } from "react";
import { segGroup, segItem } from "@/components/DateNav";
import { useT } from "@/components/LanguageProvider";
import { cn } from "@/lib/utils";
import { addDays, berlinToUtc, formatDateKey, formatWeekday } from "@/lib/time";

/** "Mon 09.11.2026" for a Berlin date key. */
export function dayText(key: string, locale: "en" | "de" = "en"): string {
  return `${formatWeekday(berlinToUtc(key, "12:00") ?? 0, locale)} ${formatDateKey(key)}`;
}

/**
 * A day field (no dependency, 2026-11-15): shows "Mon 09.11.2026" as text, ‹ › step a day,
 * and the middle button opens the browser's own calendar (a hidden native date input under
 * it, opened with showPicker(), as in DateNav). A cleared picker is ignored, so the field
 * always holds a day. ← / → on the middle button also step a day.
 *
 * The caller renders the visible label with `htmlFor={id}` and passes its words as `label`.
 */
export function DateField({
  id,
  label,
  value,
  onChange,
  min,
  max,
  disabled,
  describedBy,
  className,
}: {
  id: string;
  label: string; // the visible label's words, for the button's name ("Day: Mon 09.11.2026")
  value: string; // "YYYY-MM-DD"
  onChange: (date: string) => void;
  min?: string;
  max?: string;
  disabled?: boolean;
  describedBy?: string;
  className?: string;
}) {
  const t = useT();
  const inputRef = useRef<HTMLInputElement>(null);
  const canPrev = !disabled && !!value && (!min || addDays(value, -1) >= min);
  const canNext = !disabled && !!value && (!max || addDays(value, 1) <= max);
  const step = (dir: -1 | 1) => {
    if (dir === -1 ? canPrev : canNext) onChange(addDays(value, dir));
  };
  const openPicker = () => {
    const el = inputRef.current;
    if (!el || disabled) return;
    try {
      if (typeof el.showPicker === "function") return el.showPicker();
    } catch {
      // Some browsers refuse showPicker (old Safari, sandboxed frames): fall through.
    }
    el.focus();
    el.click();
  };
  const text = value ? dayText(value, t.locale) : t("Choose a day");
  return (
    <div className={cn(segGroup, "min-w-0 border-input", className)}>
      <button
        type="button"
        aria-label={t("Previous day")}
        title={t("Previous day")}
        disabled={!canPrev}
        onClick={() => step(-1)}
        className={cn(segItem, "w-11 border-input disabled:opacity-40 disabled:hover:bg-transparent")}
      >
        <ChevronLeft aria-hidden className="size-5" />
      </button>
      <span className="relative flex min-w-0 flex-1 border-l border-input">
        <button
          id={id}
          type="button"
          disabled={disabled}
          aria-describedby={describedBy}
          // The label + the day + what it does, so a screen reader hears all three.
          aria-label={t("{label}: {day}. Open calendar", { label, day: text })}
          onClick={openPicker}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
              e.preventDefault();
              step(e.key === "ArrowLeft" ? -1 : 1);
            }
          }}
          className={cn(
            segItem,
            "h-full w-full min-w-0 justify-start gap-2 px-2.5 text-left disabled:opacity-50",
          )}
        >
          <CalendarDays aria-hidden className="size-4 shrink-0 text-muted-foreground" />
          <span className="truncate font-semibold tabular-nums">
            {text}
          </span>
        </button>
        <input
          ref={inputRef}
          type="date"
          tabIndex={-1}
          aria-hidden
          className="pointer-events-none absolute inset-0 size-full opacity-0"
          value={value}
          min={min}
          max={max}
          onChange={(e) => e.target.value && onChange(e.target.value)}
        />
      </span>
      <button
        type="button"
        aria-label={t("Next day")}
        title={t("Next day")}
        disabled={!canNext}
        onClick={() => step(1)}
        className={cn(segItem, "w-11 border-input disabled:opacity-40 disabled:hover:bg-transparent")}
      >
        <ChevronRight aria-hidden className="size-5" />
      </button>
    </div>
  );
}
