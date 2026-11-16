import { TimesheetScreen } from "@/components/timesheet/TimesheetScreen";
import { RoleGate } from "@/components/RoleGate";

// Everyone's OWN timesheet (workers, managers; admins see theirs here too). The server only
// ever returns the signed-in person's shifts to a non-admin (shifts.list).
export default function MyTimesheetPage() {
  return (
    <RoleGate role="employee">
      <TimesheetScreen own />
    </RoleGate>
  );
}
