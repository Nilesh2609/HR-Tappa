"use client";

import { StateTag } from "@/components/StateTag";
import { useT } from "@/components/LanguageProvider";
import { WORKED_UNPLANNED } from "@/components/admin/StaffStatus";
import { workedFlags, type WorkedLite } from "@/lib/scheduleStatus";
import { formatTime } from "@/lib/time";
import { cn } from "@/lib/utils";

/**
 * Worked as planned is shown by the box colour alone (solid green). This only adds the flags
 * that need a person's eye: In now, No clock-out, Over 10h.
 */
export function WorkedLine({
  shifts,
  workedOfPerson,
  now,
}: {
  shifts: WorkedLite[];
  workedOfPerson: WorkedLite[];
  now: number;
}) {
  return (
    <>
      {shifts.map((s) => {
        const f = workedFlags(
          s,
          workedOfPerson.filter((w) => w.date === s.date),
          now,
        );
        return (f.inNow || f.noClockOut || f.over10) ? (
          <span key={s._id} className="mt-1 flex flex-col gap-0.5 whitespace-normal">
            <WorkedFlagTags f={f} />
          </span>
        ) : null;
      })}
    </>
  );
}

function WorkedFlagTags({ f }: { f: ReturnType<typeof workedFlags> }) {
  const t = useT();
  if (!f.inNow && !f.noClockOut && !f.over10) return null;
  return (
    <span className="flex min-w-0 flex-wrap gap-1">
      {f.inNow && <StateTag tone="live" wrap>{t("In now")}</StateTag>}
      {f.noClockOut && <StateTag tone="action" wrap>{t("No clock-out")}</StateTag>}
      {f.over10 && <StateTag tone="action" wrap>{t("Over 10h")}</StateTag>}
    </span>
  );
}

/** The word on a planned shift nobody clocked in for. */
export function MissedWord() {
  const t = useT();
  return (
    <span className="label-mono block text-xs font-bold whitespace-normal">
      {/* One word in the box (the dashed red edge already says it); the rest for screen
          readers (Hallmark audit 2026-11-21: the long phrase made boxes 4–5 lines tall). */}
      {t("Missed")}
      <span className="sr-only"> · {t("nobody clocked in")}</span>
    </span>
  );
}

/** A worked shift nobody planned: an ink box with the words WORKED · NOT PLANNED. */
export function UnplannedBox({
  shift,
  workedOfPerson,
  now,
  className,
}: {
  shift: WorkedLite;
  workedOfPerson: WorkedLite[];
  now: number;
  className?: string;
}) {
  const t = useT();
  const f = workedFlags(
    shift,
    workedOfPerson.filter((w) => w.date === shift.date),
    now,
  );
  return (
    <span
      className={cn(
        "flex flex-col gap-0.5 px-1 py-1 text-[0.8125rem] whitespace-normal tabular-nums",
        WORKED_UNPLANNED,
        className,
      )}
    >
      <span className="label-mono text-xs font-bold tracking-normal normal-case">
        {formatTime(shift.clockIn)}–{shift.clockOut === undefined ? t("now") : formatTime(shift.clockOut)}
      </span>
      {/* One phrase in the box: "NOT PLANNED" / "UNGEPLANT" (the ink box + key say worked;
          Hallmark 2026-11-21: "WORKED · NOT PLANNED" stacked to four lines in German). */}
      <span className="label-mono min-w-0 text-xs font-bold tracking-normal break-words">
        <span className="sr-only">{t("Worked")} · </span>
        {t("not planned")}
      </span>
      <WorkedFlagTags f={f} />
    </span>
  );
}
