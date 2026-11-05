"use client";

import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { RoleGate } from "@/components/RoleGate";
import { LoadingBlocks } from "@/components/LoadingBlocks";
import { MyHoursView } from "@/components/MyHoursView";
import { useNow } from "@/lib/useNow";

export default function MePage() {
  return (
    <RoleGate role="employee">
      <MyHours />
    </RoleGate>
  );
}

function MyHours() {
  const me = useQuery(api.employees.me);
  const shifts = useQuery(api.shifts.mine);
  const now = useNow();

  if (shifts === undefined || now === null) {
    return <LoadingBlocks rows={4} />;
  }
  return <MyHoursView name={me?.name} shifts={shifts} now={now} />;
}
