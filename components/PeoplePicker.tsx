"use client";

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
