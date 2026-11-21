"use client";

import { X } from "lucide-react";
import { useT } from "@/components/LanguageProvider";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

/** The "Everyone" item; picking it clears the selection. */
const EVERYONE = "__everyone__";

/**
 * Person filter that takes several people (Nilesh 2026-11-21). Empty = everyone. Built on
 * the Select already used everywhere (Base UI `multiple`, no extra dependency): every name has
 * a tick, the list stays open while ticking, "Everyone" clears the ticks. The button says
 * "Everyone", the name, or "3 people".
 */
export function PeoplePicker({
  id,
  people,
  value,
  onChange,
  className = "h-11 w-36 text-sm",
}: {
  id: string;
  people: { id: string; label: string }[];
  value: string[]; // [] = everyone
  onChange: (next: string[]) => void;
  className?: string;
}) {
  const t = useT();
  const label = (ids: string[]) => {
    const picked = ids.filter((v) => v !== EVERYONE);
    if (picked.length === 0) return t("Everyone");
    if (picked.length === 1)
      return people.find((p) => p.id === picked[0])?.label ?? t("Everyone");
    return t("{n} people", { n: picked.length });
  };
  return (
    <Select
      multiple
      value={value.length === 0 ? [EVERYONE] : value}
      onValueChange={(next: unknown) => {
        const list = Array.isArray(next) ? (next as string[]) : [];
        // "Everyone" ticked while people were picked = clear; otherwise drop it.
        if (value.length > 0 && list.includes(EVERYONE)) onChange([]);
        else onChange(list.filter((v) => v !== EVERYONE));
      }}
    >
      <SelectTrigger id={id} className={className}>
        <SelectValue>{(v: string[]) => label(v ?? [])}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={EVERYONE}>{t("Everyone")}</SelectItem>
        {people.map((p) => (
          <SelectItem key={p.id} value={p.id}>
            {p.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/**
 * The same choice as `PeoplePicker`, as a list of checkboxes (Nilesh 2026-11-21: "a checkbox
 * before the name"), for the phone Filter dialog: "Everyone" on top (ticked when nobody is
 * picked; ticking it clears the others), then one row per person. Long lists scroll inside.
 */
export function PeopleCheckList({
  label,
  people,
  value,
  onChange,
}: {
  label: string;
  people: { id: string; label: string }[];
  value: string[]; // [] = everyone
  onChange: (next: string[]) => void;
}) {
  const t = useT();
  const row =
    "flex min-h-11 cursor-pointer items-center gap-3 border-b border-border px-3 text-base last:border-b-0 hover:bg-muted";
  const box = "size-5 shrink-0 accent-foreground";
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="label-mono mb-1.5 text-xs">{label}</legend>
      <div className="max-h-72 overflow-y-auto border border-foreground">
        <label className={`${row} font-medium`}>
          <input
            type="checkbox"
            className={box}
            checked={value.length === 0}
            onChange={() => onChange([])}
          />
          {t("Everyone")}
        </label>
        {people.map((p) => {
          const on = value.includes(p.id);
          return (
            <label key={p.id} className={row}>
              <input
                type="checkbox"
                className={box}
                checked={on}
                onChange={() =>
                  onChange(on ? value.filter((v) => v !== p.id) : [...value, p.id])
                }
              />
              {p.label}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

/**
 * Phones: the people picked in the Filter dialog, named under the page header so it's clear
 * whose shifts are shown (Nilesh 2026-11-21). Each name has a × to drop it; "Show everyone"
 * clears the pick.
 */
export function PickedPeople({
  people,
  onChange,
}: {
  people: { id: string; label: string }[]; // the picked ones, in order
  onChange: (next: string[]) => void;
}) {
  const t = useT();
  if (people.length === 0) return null;
  const ids = people.map((p) => p.id);
  return (
    <div className="flex flex-wrap items-center gap-2 sm:hidden">
      <span className="label-mono text-xs text-muted-foreground">{t("Showing")}</span>
      {people.map((p) => (
        <button
          key={p.id}
          type="button"
          onClick={() => onChange(ids.filter((id) => id !== p.id))}
          aria-label={t("Stop showing {name}", { name: p.label })}
          className="inline-flex h-9 items-center gap-1.5 border border-foreground bg-card pr-2 pl-3 text-sm font-medium hover:bg-muted focus-visible:ring-4 focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          {p.label}
          <X aria-hidden className="size-4" />
        </button>
      ))}
      <button
        type="button"
        onClick={() => onChange([])}
        className="label-mono inline-flex h-9 items-center px-1 text-xs underline underline-offset-4 hover:text-brand"
      >
        {t("Show everyone")}
      </button>
    </div>
  );
}
