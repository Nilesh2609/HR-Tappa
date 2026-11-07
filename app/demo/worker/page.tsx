"use client";

import { useQuery } from "convex/react";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { DemoBar } from "@/components/DemoBar";
import { LoadingBlocks } from "@/components/LoadingBlocks";
import { MyHoursView } from "@/components/MyHoursView";
import { RoleGate } from "@/components/RoleGate";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useNow } from "@/lib/useNow";

// TEMPORARY demo page (test site): the admin sees "My hours" exactly as one worker sees it.
// Read-only: the admin can't tap in as them. Admins may read everyone's data anyway (rule 5).
export default function DemoWorkerPage() {
  return (
    <RoleGate role="admin">
      <DemoWorker />
    </RoleGate>
  );
}

function DemoWorker() {
  const now = useNow();
  const staff = useQuery(api.employees.list);
  const workers = (staff ?? []).filter((e) => e.role === "worker" && e.active);
  const [chosen, setChosen] = useState<string | null>(null);
  const who = workers.find((w) => w._id === chosen) ?? workers[0];
  const shifts = useQuery(
    api.shifts.mineOf,
    who ? { employeeId: who._id as Id<"employees"> } : "skip",
  );

  if (staff === undefined || now === null) return <LoadingBlocks rows={4} />;
  if (who === undefined) {
    return (
      <>
        <DemoBar />
        <p className="p-6 text-lg">No active workers to show.</p>
      </>
    );
  }

  const items = Object.fromEntries(
    workers.map((w) => [
      w._id,
      w.homeLocationName ? `${w.name} · ${w.homeLocationName}` : w.name,
    ]),
  );
  const picker = (
    <div className="grid gap-1 border border-dashed border-foreground p-3">
      <Label htmlFor="demo-worker" className="label-mono text-xs">
        Demo · viewing as
      </Label>
      <Select
        items={items}
        value={who._id}
        onValueChange={(v) => typeof v === "string" && setChosen(v)}
      >
        <SelectTrigger id="demo-worker" className="h-11 w-full text-base">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {workers.map((w) => (
            <SelectItem key={w._id} value={w._id}>
              {items[w._id]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <p className="text-sm text-muted-foreground">
        This is exactly what {who.name.split(" ")[0]} sees on their phone.
      </p>
    </div>
  );

  return shifts === undefined ? (
    <>
      <DemoBar />
      <LoadingBlocks rows={4} />
    </>
  ) : (
    <MyHoursView
      name={who.name}
      shifts={shifts}
      now={now}
      before={<DemoBar />}
      intro={picker}
      showSignOut={false}
      employeeId={who._id as Id<"employees">}
    />
  );
}
