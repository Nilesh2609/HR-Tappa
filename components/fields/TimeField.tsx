"use client";

import { useT } from "@/components/LanguageProvider";
import { Clock } from "lucide-react";
import { useId, useRef, useState, type KeyboardEvent } from "react";
import { cn } from "@/lib/utils";
import {
  parseTimeInput,
  timeSteps,
  timeToMinutes,
} from "@/lib/timeInput";

const STEPS = timeSteps(15);

/**
 * 24-hour time field (no dependency, 2026-11-15). Type "17", "1730", "17:30" or "5:30"; it
 * becomes "17:30" when you leave the field, with a clear message if it isn't a time. The
 * clock button (or ↓ in the field) opens a list of times in 15-minute steps, scrolled near
 * the current value (or `near`, e.g. the start time for an end field); `hint` adds a note to
 * each option ("22:00 · 5h"). Keyboard: ↑ ↓ move, Enter picks, Escape closes the list.
 *
 * `value` is "HH:mm" or "" (empty / not a time yet). The label is rendered by the caller with
 * `htmlFor={id}`.
 */
export function TimeField({
  id,
  value,
  onChange,
  near,
  hint,
  required,
  disabled,
  invalid,
  describedBy,
  className,
}: {
  id: string;
  value: string;
  onChange: (time: string) => void;
  near?: string; // where the list opens when there's no value yet
  hint?: (time: string) => string | null;
  required?: boolean;
  disabled?: boolean;
  invalid?: boolean; // e.g. an error the form shows for this field
  describedBy?: string;
  className?: string;
}) {
  const t = useT();
  const listId = useId();
  const errorId = useId();
  const listRef = useRef<HTMLUListElement>(null);
  const [text, setText] = useState(value);
  const [typoError, setTypoError] = useState(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);

  // A new value from outside (a quick pick, a reset) replaces the text, unless the text
  // already means that time (so "17" isn't rewritten to "17:00" while typing).
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    setSeen(value);
    if ((parseTimeInput(text) ?? "") !== value) {
      setText(value);
      setTypoError(false);
    }
  }

  const indexNear = (time: string) => {
    if (!time) return -1;
    const m = timeToMinutes(time);
    // The step at or just after the time; wraps to 00:00 after 23:45.
    return Math.ceil(m / 15) % STEPS.length;
  };

  const scrollToIndex = (i: number, align: "center" | "nearest") => {
    const list = listRef.current;
    const el = list?.children[i] as HTMLElement | undefined;
    if (!list || !el) return;
    if (align === "center")
      list.scrollTop = el.offsetTop - list.clientHeight / 2 + el.clientHeight / 2;
    else if (el.offsetTop < list.scrollTop) list.scrollTop = el.offsetTop;
    else if (el.offsetTop + el.offsetHeight > list.scrollTop + list.clientHeight)
      list.scrollTop = el.offsetTop + el.offsetHeight - list.clientHeight;
  };

  function openList() {
    if (disabled) return;
    const start = indexNear(value || parseTimeInput(text) || near || "");
    // No value and nothing near: open at the current hour-ish part of the day (08:00).
    const i = start >= 0 ? start : indexNear("08:00");
    setActive(i);
    setOpen(true);
    // After the list renders: center the value, and make sure the list itself is visible
    // inside a scrolling dialog.
    requestAnimationFrame(() => {
      scrollToIndex(i, "center");
      listRef.current?.scrollIntoView({ block: "nearest" });
    });
  }

  function pick(time: string) {
    setText(time);
    setTypoError(false);
    onChange(time);
    setOpen(false);
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) return openList();
      const dir = e.key === "ArrowDown" ? 1 : -1;
      const next =
        active < 0
          ? Math.max(0, indexNear(value || near || "08:00"))
          : (active + dir + STEPS.length) % STEPS.length;
      setActive(next);
      scrollToIndex(next, "nearest");
    } else if (e.key === "Enter" && open && active >= 0) {
      e.preventDefault(); // pick the time, don't submit the form
      pick(STEPS[active]);
    } else if (e.key === "Escape" && open) {
      // Close only the list, not the dialog around it.
      e.preventDefault();
      e.stopPropagation();
      e.nativeEvent.stopImmediatePropagation();
      setOpen(false);
    }
  }

  const showError = typoError && text.trim() !== "";
  return (
    <div className={cn("relative", className)}>
      <input
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        spellCheck={false}
        placeholder="HH:MM"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={
          open && active >= 0 ? `${listId}-${active}` : undefined
        }
        aria-invalid={showError || invalid || undefined}
        aria-describedby={
          [showError ? errorId : null, describedBy].filter(Boolean).join(" ") ||
          undefined
        }
        required={required}
        disabled={disabled}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setTypoError(false);
          onChange(parseTimeInput(e.target.value) ?? "");
        }}
        onBlur={() => {
          setOpen(false);
          const parsed = parseTimeInput(text);
          if (parsed) setText(parsed);
          else if (text.trim() !== "") setTypoError(true);
        }}
        onKeyDown={onKeyDown}
        className="h-11 w-full min-w-0 border border-input bg-transparent pr-11 pl-2.5 text-base tabular-nums outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20"
      />
      <button
        type="button"
        tabIndex={-1}
        aria-label={t("Show times")}
        title={t("Show times")}
        disabled={disabled}
        // Keep the focus in the field, so typing and the keyboard keep working.
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          if (open) return setOpen(false);
          document.getElementById(id)?.focus();
          openList();
        }}
        className="absolute top-0 right-0 flex size-11 items-center justify-center text-muted-foreground hover:text-foreground disabled:opacity-50"
      >
        <Clock aria-hidden className="size-4" />
      </button>
      {open && (
        <ul
          ref={listRef}
          id={listId}
          role="listbox"
          aria-label={t("Times")}
          className="absolute top-full right-0 left-0 z-30 mt-px max-h-56 overflow-y-auto overscroll-contain border border-foreground bg-popover"
        >
          {STEPS.map((time, i) => {
            const note = hint?.(time);
            return (
              <li
                key={time}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={time === value}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(time)}
                onMouseMove={() => active !== i && setActive(i)}
                className={cn(
                  "flex min-h-11 cursor-pointer items-center justify-between gap-2 px-2.5 text-base tabular-nums",
                  i === active && "bg-foreground text-background",
                  time === value && i !== active && "font-bold",
                )}
              >
                <span>{time}</span>
                {note && (
                  <span
                    className={cn(
                      "label-mono text-xs whitespace-nowrap",
                      i === active ? "text-background" : "text-muted-foreground",
                    )}
                  >
                    {note}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {showError && (
        <p id={errorId} className="mt-1 text-sm font-medium text-destructive">
          {t("Not a time. Type it like 17:30 (or 1730, 17).")}
        </p>
      )}
    </div>
  );
}
