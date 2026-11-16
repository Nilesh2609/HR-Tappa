"use client";

import { StateTag } from "@/components/StateTag";
import { useT } from "@/components/LanguageProvider";
import { WORKED_UNPLANNED } from "@/components/admin/StaffStatus";
import { workedFlags, type WorkedLite } from "@/lib/scheduleStatus";
import { formatTime } from "@/lib/time";
import { cn } from "@/lib/utils";

/**
 * What was really worked, in words, inside a planned shift's box: "✓ 09:03–17:10" plus the
 * flags (In now, No clock-out, Over 10h). `dayShifts` = that person's worked shifts that day,
 * all places, for the 10-hour total.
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
  const t = useT();
  return (
    <>
      {shifts.map((s) => {
        const f = workedFlags(
          s,
          workedOfPerson.filter((w) => w.date === s.date),
          now,
        );
        return (
          <span key={s._id} className="mt-1 flex flex-col gap-0.5 whitespace-normal">
            <span className="label-mono block text-xs font-bold normal-case">
              <span aria-hidden>✓ </span>
              <span className="sr-only">{t("Worked")} </span>
              {formatTime(s.clockIn)}–{s.clockOut === undefined ? t("now") : formatTime(s.clockOut)}
            </span>
            <WorkedFlagTags f={f} />
          </span>
        );
      })}
    </>
  );
}

function WorkedFlagTags({ f }: { f: ReturnType<typeof workedFlags> }) {
  const t = useT();
  if (!f.inNow && !f.noClockOut && !f.over10) return null;
  return (
    <span className="flex flex-wrap gap-1">
      {f.inNow && <StateTag tone="live">{t("In now")}</StateTag>}
      {f.noClockOut && <StateTag tone="action">{t("No clock-out")}</StateTag>}
      {f.over10 && <StateTag tone="action">{t("Over 10h")}</StateTag>}
    </span>
  );
}

/** The word on a planned shift nobody clocked in for. */
export function MissedWord() {
  const t = useT();
  return (
    <span className="label-mono block text-xs font-bold whitespace-normal">
      {t("Missed")} · {t("nobody clocked in")}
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
      <span className="label-mono text-xs font-bold normal-case whitespace-nowrap">
        {formatTime(shift.clockIn)}–{shift.clockOut === undefined ? t("now") : formatTime(shift.clockOut)}
      </span>
      <span className="label-mono text-xs font-bold">
        {t("Worked")} · {t("not planned")}
      </span>
      <WorkedFlagTags f={f} />
    </span>
  );
}
