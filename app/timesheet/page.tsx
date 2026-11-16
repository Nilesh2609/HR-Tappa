"use client";

import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { TimesheetScreen } from "@/components/timesheet/TimesheetScreen";
import { LoadingBlocks } from "@/components/LoadingBlocks";
import { RoleGate } from "@/components/RoleGate";

// One Timesheet for everyone (2026-11-17): admins see every person's shifts and can add, edit
// and remove; managers and workers see only their own, read-only. The server enforces this
// (shifts.list returns only the caller's own shifts to anyone who isn't an admin).
export default function TimesheetPage() {
  return (
    <RoleGate role="employee">
      <Timesheet />
    </RoleGate>
  );
}

function Timesheet() {
  const me = useQuery(api.employees.me);
  if (me == null) return <LoadingBlocks />;
  return <TimesheetScreen own={me.role !== "admin"} />;
}
