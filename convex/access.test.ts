import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import * as employeesModule from "./employees";
import * as healthModule from "./health";
import * as jobsModule from "./jobs";
import * as locationsModule from "./locations";
import * as notificationsModule from "./notifications";
import * as paperSheetsModule from "./paperSheets";
import * as reportModule from "./report";
import * as rotaModule from "./rota";
import * as setupModule from "./setup";
import * as shiftsModule from "./shifts";
import * as localSeedModule from "./localSeed";
import * as seedModule from "./seed";
import {
  allShifts,
  berlin,
  HOUR,
  insertPlan,
  insertShift,
  seed,
  seededAt,
  TOKENS,
  type Backend,
} from "./test.helpers";

// Rules 4 and 5: every function that touches data checks who is calling, on the server.
// Workers only see their own data; managers plan the schedule but can't open hours or staff.

let t: Backend;
let s: Awaited<ReturnType<typeof seed>>;
let planId: Id<"plannedShifts">;
let shiftId: Id<"shifts">;
let storageId: Id<"_storage">;
let sheetId: Id<"paperSheets">;
const NOW = berlin("2026-11-10", "12:00");

beforeEach(async () => {
  ({ t, s } = await seededAt(NOW));
  // Real rows, so calls get past argument validation and reach the auth check.
  planId = await insertPlan(t, s.other, s.gasthaus, berlin("2026-11-13", "08:00"), berlin("2026-11-13", "16:00"), s.manager);
  shiftId = await insertShift(t, s.other, s.gasthaus, NOW - 8 * HOUR, NOW - 2 * HOUR);
  storageId = await t.run((ctx) => ctx.storage.store(new Blob(["x"], { type: "image/jpeg" })));
  sheetId = await t.run((ctx) =>
    ctx.db.insert("paperSheets", { storageId, from: "2026-11-09", to: "2026-11-15", uploadedBy: s.admin, uploadedAt: NOW }),
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

type Caller = ReturnType<Backend["withIdentity"]> | Backend;
type Level = "employee" | "planner" | "admin";
type Case = { name: string; level: Level; call: (c: Caller) => Promise<unknown> };

/** One call per public function, with valid arguments. Filled after seeding (needs ids). */
function cases(): Case[] {
  const plan = { from: "2026-11-09", to: "2026-11-15" };
  const wall = { date: "2026-11-10", time: "08:00" };
  return [
    // Everyone signed in (own data only).
    { name: "shifts.tap", level: "employee", call: (c) => c.mutation(api.shifts.tap, { token: TOKENS.gasthaus }) },
    { name: "shifts.mine", level: "employee", call: (c) => c.query(api.shifts.mine, {}) },
    { name: "shifts.claimStart", level: "employee", call: (c) => c.mutation(api.shifts.claimStart, { shiftId, time: "08:00" }) },
    { name: "shifts.declareBreak", level: "employee", call: (c) => c.mutation(api.shifts.declareBreak, { shiftId, minutes: 30 }) },
    { name: "rota.myCalendar", level: "employee", call: (c) => c.query(api.rota.myCalendar, plan) },
    { name: "employees.setMyLanguage", level: "employee", call: (c) => c.mutation(api.employees.setMyLanguage, { language: "de" }) },
    { name: "notifications.mine", level: "employee", call: (c) => c.query(api.notifications.mine, {}) },
    { name: "notifications.markAllRead", level: "employee", call: (c) => c.mutation(api.notifications.markAllRead, {}) },
    // Managers and admins (the schedule).
    { name: "rota.week", level: "planner", call: (c) => c.query(api.rota.week, { weekStart: "2026-11-09", locationId: s.gasthaus }) },
    { name: "rota.month", level: "planner", call: (c) => c.query(api.rota.month, { ...plan, locationId: s.gasthaus }) },
    { name: "rota.add", level: "planner", call: (c) => c.mutation(api.rota.add, { employeeId: s.worker, locationId: s.gasthaus, date: "2026-11-12", start: "08:00", end: "16:00" }) },
    { name: "rota.update", level: "planner", call: (c) => c.mutation(api.rota.update, { id: planId, employeeId: s.worker, date: "2026-11-12", start: "08:00", end: "16:00" }) },
    { name: "rota.changePlace", level: "planner", call: (c) => c.mutation(api.rota.changePlace, { id: planId, locationId: s.hotel }) },
    { name: "rota.remove", level: "planner", call: (c) => c.mutation(api.rota.remove, { id: planId }) },
    { name: "rota.setStatusAndNote", level: "planner", call: (c) => c.mutation(api.rota.setStatusAndNote, { id: s.other, status: "sick" }) },
    { name: "rota.setRooms", level: "planner", call: (c) => c.mutation(api.rota.setRooms, { locationId: s.hotel, date: "2026-11-10", rooms: 20 }) },
    { name: "employees.setNote", level: "planner", call: (c) => c.mutation(api.employees.setNote, { id: s.other, note: "x" }) },
    { name: "employees.setStatus", level: "planner", call: (c) => c.mutation(api.employees.setStatus, { id: s.other, status: "sick" }) },
    { name: "locations.names", level: "planner", call: (c) => c.query(api.locations.names, {}) },
    { name: "jobs.list", level: "planner", call: (c) => c.query(api.jobs.list, {}) },
    // Admins only (hours, staff, stickers, dashboard).
    { name: "shifts.openNow", level: "admin", call: (c) => c.query(api.shifts.openNow, {}) },
    { name: "shifts.list", level: "employee", call: (c) => c.query(api.shifts.list, plan) },
    { name: "shifts.startRequests", level: "admin", call: (c) => c.query(api.shifts.startRequests, { from: 0 }) },
    { name: "shifts.decideStart", level: "admin", call: (c) => c.mutation(api.shifts.decideStart, { shiftId, approve: false, seenClockIn: 0, reason: "x" }) },
    { name: "paperSheets.uploadUrl", level: "admin", call: (c) => c.mutation(api.paperSheets.uploadUrl, {}) },
    { name: "paperSheets.list", level: "admin", call: (c) => c.query(api.paperSheets.list, plan) },
    { name: "paperSheets.add", level: "admin", call: (c) => c.mutation(api.paperSheets.add, { storageId, ...plan }) },
    { name: "paperSheets.remove", level: "admin", call: (c) => c.mutation(api.paperSheets.remove, { id: sheetId }) },
    { name: "shifts.longDays", level: "admin", call: (c) => c.query(api.shifts.longDays, {}) },
    { name: "shifts.dayDetail", level: "admin", call: (c) => c.query(api.shifts.dayDetail, { employeeId: s.other, date: "2026-11-10" }) },
    { name: "shifts.confirmLongDay", level: "admin", call: (c) => c.mutation(api.shifts.confirmLongDay, { employeeId: s.other, date: "2026-11-09", reason: "Busy evening", seenTotalMs: 0 }) },
    { name: "shifts.edit", level: "admin", call: (c) => c.mutation(api.shifts.edit, { shiftId: shiftId, clockIn: wall, reason: "Fix it", seen: { clockIn: 0 } }) },
    { name: "shifts.addManual", level: "admin", call: (c) => c.mutation(api.shifts.addManual, { employeeId: s.other, clockIn: wall, clockOut: { date: "2026-11-10", time: "10:00" }, reason: "Phone dead" }) },
    { name: "shifts.voidShift", level: "admin", call: (c) => c.mutation(api.shifts.voidShift, { shiftId: shiftId, reason: "Duplicate" }) },
    { name: "employees.list", level: "admin", call: (c) => c.query(api.employees.list, {}) },
    { name: "employees.create", level: "admin", call: (c) => c.mutation(api.employees.create, { name: "New", email: "new@example.com", role: "worker" }) },
    { name: "employees.update", level: "admin", call: (c) => c.mutation(api.employees.update, { id: s.other, name: "Noha", email: "other@example.com", role: "admin" }) },
    { name: "employees.plannedFrom", level: "admin", call: (c) => c.query(api.employees.plannedFrom, { id: s.other, from: 0 }) },
    { name: "employees.setActive", level: "admin", call: (c) => c.mutation(api.employees.setActive, { id: s.other, active: false }) },
    { name: "locations.list", level: "admin", call: (c) => c.query(api.locations.list, {}) },
    { name: "locations.create", level: "admin", call: (c) => c.mutation(api.locations.create, { name: "Office" }) },
    { name: "locations.rotateToken", level: "admin", call: (c) => c.mutation(api.locations.rotateToken, { id: s.hotel, password: "HRSM2026" }) },
    { name: "rota.plannedRange", level: "employee", call: (c) => c.query(api.rota.plannedRange, { from: "2026-11-09", to: "2026-11-15" }) },
    { name: "report.activity", level: "admin", call: (c) => c.query(api.report.activity, { from: "2026-11-09", to: "2026-11-15", now: 1_800_000_000_000 }) },
    { name: "rota.today", level: "planner", call: (c) => c.query(api.rota.today, { date: "2026-11-10" }) },
    { name: "rota.setAbsence", level: "admin", call: (c) => c.mutation(api.rota.setAbsence, { id: planId }) },
  ];
}

/** Public functions that need no role on purpose (they read nothing private). */
const OPEN_ON_PURPOSE = [
  "health.ping", // returns "ok"
  "employees.linkMe", // links the caller's own verified email; tested below
  "employees.me", // the caller's own profile or null; tested below
];

describe("every public function is in the access table", () => {
  it("a new public function must be added to cases() or OPEN_ON_PURPOSE", () => {
    const modules: Record<string, Record<string, unknown>> = {
      employees: employeesModule,
      health: healthModule,
      jobs: jobsModule,
      locations: locationsModule,
      notifications: notificationsModule,
      paperSheets: paperSheetsModule,
      report: reportModule,
      rota: rotaModule,
      setup: setupModule,
      shifts: shiftsModule,
      localSeed: localSeedModule,
      seed: seedModule,
    };
    const publicNames: string[] = [];
    for (const [file, mod] of Object.entries(modules))
      for (const [name, fn] of Object.entries(mod))
        if ((fn as { isPublic?: boolean } | null)?.isPublic) publicNames.push(`${file}.${name}`);
    const known = [...cases().map((c) => c.name), ...OPEN_ON_PURPOSE];
    expect(publicNames.sort()).toEqual(known.sort());
  });

  it("setup, seed and localSeed functions are internal (browsers can't call them)", () => {
    for (const mod of [setupModule, seedModule, localSeedModule] as Record<string, unknown>[])
      for (const fn of Object.values(mod))
        expect((fn as { isInternal?: boolean }).isInternal).toBe(true);
  });

  it("setup:resetForPilot is gone (no command can wipe pilot hours)", () => {
    expect(setupModule).not.toHaveProperty("resetForPilot");
  });
});

describe("rule 4: signed out, unknown, deactivated", () => {
  it("signed out: every guarded function refuses", async () => {
    for (const c of cases())
      await expect(c.call(t), c.name).rejects.toThrow(/not registered/);
  });

  it("signed in but not on the staff list: every guarded function refuses", async () => {
    const stranger = t.withIdentity({ subject: "clerk_nobody", email: "nobody@example.com" });
    for (const c of cases())
      await expect(c.call(stranger), c.name).rejects.toThrow(/not registered/);
  });

  it("deactivated admin: every guarded function refuses", async () => {
    await t.run((ctx) => ctx.db.patch(s.admin, { active: false }));
    for (const c of cases())
      await expect(c.call(s.as(s.admin)), c.name).rejects.toThrow(/deactivated/);
  });
});

describe("rule 5: roles", () => {
  it("a worker can't call planner or admin functions", async () => {
    for (const c of cases().filter((c) => c.level !== "employee"))
      await expect(c.call(s.as(s.worker)), c.name).rejects.toThrow(/Only (admins|managers)/);
  });

  it("a manager can't call admin-only functions (hours, staff, stickers, dashboard)", async () => {
    for (const c of cases().filter((c) => c.level === "admin"))
      await expect(c.call(s.as(s.manager)), c.name).rejects.toThrow(/Only admins/);
  });

  it("a manager can use every planner function", async () => {
    for (const c of cases().filter((c) => c.level === "planner"))
    {
      const error = await c.call(s.as(s.manager)).then(() => null, (e: unknown) => e);
      expect(String(error ?? ""), c.name).not.toMatch(/Only|not registered|deactivated/);
    }
  });

  it("refused calls change nothing in the shifts table", async () => {
    const before = await allShifts(t);
    for (const c of cases().filter((c) => c.level !== "employee")) {
      await c.call(s.as(s.worker)).catch(() => undefined);
      if (c.level === "admin") await c.call(s.as(s.manager)).catch(() => undefined);
    }
    expect(await allShifts(t)).toEqual(before);
  });
});

describe("rule 5: workers only see their own data", () => {
  it("shifts.mine returns only the caller's shifts", async () => {
    await insertShift(t, s.worker, s.gasthaus, NOW - 4 * HOUR, NOW - HOUR);
    await insertShift(t, s.other, s.gasthaus, NOW - 5 * HOUR, NOW - 2 * HOUR);
    await insertShift(t, s.worker, s.gasthaus, NOW - 30 * HOUR, NOW - 25 * HOUR, { voided: true });
    const mine = await s.as(s.worker).query(api.shifts.mine, {});
    expect(mine).toHaveLength(1);
    expect(mine[0].clockIn).toBe(NOW - 4 * HOUR);
    // The manager's identity isn't exposed to workers.
    expect(Object.keys(mine[0])).not.toContain("editedBy");
  });

  it("rota.myCalendar returns only the caller's plans and shifts, never notes", async () => {
    const D = "2026-11-12";
    await insertPlan(t, s.worker, s.gasthaus, berlin(D, "08:00"), berlin(D, "16:00"), s.manager);
    await insertPlan(t, s.other, s.gasthaus, berlin(D, "08:00"), berlin(D, "16:00"), s.manager);
    await insertShift(t, s.other, s.gasthaus, NOW - 4 * HOUR, NOW - HOUR);
    await t.run((ctx) => ctx.db.patch(s.worker, { note: "No late shifts on Fridays" }));
    const cal = await s.as(s.worker).query(api.rota.myCalendar, { from: "2026-11-09", to: "2026-11-15" });
    expect(cal.planned).toHaveLength(1);
    expect(cal.worked).toHaveLength(0);
    expect(JSON.stringify(cal)).not.toContain("Fridays");
  });

  it("shifts.list and rota.plannedRange give a worker only their own timesheet, without names of editors", async () => {
    const D = "2026-11-12";
    await insertPlan(t, s.worker, s.gasthaus, berlin(D, "08:00"), berlin(D, "16:00"), s.manager);
    await insertPlan(t, s.other, s.gasthaus, berlin(D, "08:00"), berlin(D, "16:00"), s.manager);
    const mine = await insertShift(t, s.worker, s.gasthaus, NOW - 5 * HOUR, NOW - 2 * HOUR);
    await insertShift(t, s.other, s.gasthaus, NOW - 4 * HOUR, NOW - HOUR);
    await t.run((ctx) =>
      ctx.db.patch(mine, { editedBy: s.admin, editedAt: NOW, editReason: "Wrong time" }),
    );
    const range = { from: "2026-11-01", to: "2026-11-20" };
    // Asking for someone else is ignored: still only their own.
    const list = await s.as(s.worker).query(api.shifts.list, { ...range, employeeId: s.other });
    expect(list.rows.map((r) => r.employeeId)).toEqual([s.worker]);
    expect(list.rows[0].editedByName).toBeUndefined();
    expect(list.rows[0].editReason).toBe("Wrong time");
    const plans = await s.as(s.worker).query(api.rota.plannedRange, { ...range, employeeId: s.other });
    expect(plans.every((p) => p.employeeId === s.worker)).toBe(true);
    // The admin still sees everyone.
    const all = await s.as(s.admin).query(api.shifts.list, range);
    expect(new Set(all.rows.map((r) => r.employeeId)).size).toBe(2);
  });

  it("employees.me never returns the private note", async () => {
    await t.run((ctx) => ctx.db.patch(s.worker, { note: "Private: talk about lateness" }));
    const me = await s.as(s.worker).query(api.employees.me, {});
    expect(me).toMatchObject({ name: "Leon Worker", role: "worker" });
    expect(JSON.stringify(me)).not.toContain("Private");
  });
});

describe("sign-in linking (employees.linkMe)", () => {
  const add = (email: string, active = true) =>
    t.run((ctx) =>
      ctx.db.insert("employees", { name: "New Person", email, role: "worker", active }),
    );

  it("links a first sign-in by verified email, ignoring capitals", async () => {
    const id = await add("new.person@example.com");
    const me = t.withIdentity({ subject: "clerk_new", email: "New.Person@Example.com", emailVerified: true });
    expect(await me.mutation(api.employees.linkMe, {})).toEqual({ status: "ok", role: "worker" });
    expect((await t.run((ctx) => ctx.db.get(id)))?.clerkId).toBe("clerk_new");
    expect((await me.mutation(api.shifts.tap, { token: TOKENS.gasthaus })).status).toBe("clocked_in");
  });

  it("unknown email → not_registered; unverified email → not_registered", async () => {
    await add("new.person@example.com");
    expect(
      await t.withIdentity({ subject: "c1", email: "someone@else.com", emailVerified: true }).mutation(api.employees.linkMe, {}),
    ).toEqual({ status: "not_registered" });
    expect(
      await t.withIdentity({ subject: "c2", email: "new.person@example.com", emailVerified: false }).mutation(api.employees.linkMe, {}),
    ).toEqual({ status: "not_registered" });
  });

  it("deactivated → deactivated (linked or not)", async () => {
    await add("gone@example.com", false);
    expect(
      await t.withIdentity({ subject: "c3", email: "gone@example.com", emailVerified: true }).mutation(api.employees.linkMe, {}),
    ).toEqual({ status: "deactivated" });
    await t.run((ctx) => ctx.db.patch(s.worker, { active: false }));
    expect(await s.as(s.worker).mutation(api.employees.linkMe, {})).toEqual({ status: "deactivated" });
  });

  it("signed out → refused", async () => {
    await expect(t.mutation(api.employees.linkMe, {})).rejects.toThrow(/Not signed in/);
  });
});

describe("staff changes (employees.update / setActive)", () => {
  const base = { name: "Katharina Admin", email: "admin@example.com", role: "admin" as const };

  it("an admin can't change their own email; their sign-in stays linked", async () => {
    await expect(
      s.as(s.admin).mutation(api.employees.update, { id: s.admin, ...base, email: "typo@example.com" }),
    ).rejects.toThrow(/To change your own email, ask another admin/);
    const me = await t.run((ctx) => ctx.db.get(s.admin));
    expect(me).toMatchObject({ email: "admin@example.com", clerkId: "clerk_admin" });
  });

  it("changing someone else's email unlinks their old sign-in", async () => {
    await s.as(s.admin).mutation(api.employees.update, {
      id: s.other,
      name: "Noha Other",
      email: "Noha.New@Example.com",
      role: "worker",
    });
    const other = await t.run((ctx) => ctx.db.get(s.other));
    expect(other?.email).toBe("noha.new@example.com"); // always lowercase
    expect(other?.clerkId).toBeUndefined();
    await expect(s.as(s.other).query(api.shifts.mine, {})).rejects.toThrow(/not registered/);
  });

  it("emails stay unique", async () => {
    await expect(
      s.as(s.admin).mutation(api.employees.create, { name: "Copy", email: "WORKER@example.com", role: "worker" }),
    ).rejects.toThrow(/already uses this email/);
  });

  it("can't take away your own admin role or deactivate yourself", async () => {
    await expect(
      s.as(s.admin).mutation(api.employees.update, { id: s.admin, ...base, role: "manager" }),
    ).rejects.toThrow(/own admin access/);
    await expect(
      s.as(s.admin).mutation(api.employees.setActive, { id: s.admin, active: false }),
    ).rejects.toThrow(/deactivate yourself/);
  });

  it("fields left out are kept (a stale Staff dialog doesn't undo the manager's Sick + note)", async () => {
    const job = await t.run((ctx) =>
      ctx.db.insert("jobs", { name: "Chef", order: 0, active: true }),
    );
    await t.run((ctx) => ctx.db.patch(s.other, { jobId: job }));
    // Manager on the Schedule, while the admin has the Staff dialog open:
    await s.as(s.manager).mutation(api.rota.setStatusAndNote, { id: s.other, status: "sick", note: "Back Monday" });
    // Admin saves a name change only:
    await s.as(s.admin).mutation(api.employees.update, {
      id: s.other,
      name: "Noha O.",
      email: "other@example.com",
      role: "worker",
    });
    const other = await t.run((ctx) => ctx.db.get(s.other));
    expect(other).toMatchObject({
      name: "Noha O.",
      status: "sick",
      note: "Back Monday",
      jobId: job,
      locationIds: [s.gasthaus, s.hotel],
      clerkId: "clerk_other",
    });
  });

  it("jobId: null clears the usual job; note '' clears the note", async () => {
    const job = await t.run((ctx) =>
      ctx.db.insert("jobs", { name: "Chef", order: 0, active: true }),
    );
    await t.run((ctx) => ctx.db.patch(s.other, { jobId: job, note: "x" }));
    await s.as(s.admin).mutation(api.employees.update, {
      id: s.other,
      name: "Noha Other",
      email: "other@example.com",
      role: "worker",
      jobId: null,
      note: "",
    });
    const other = await t.run((ctx) => ctx.db.get(s.other));
    expect(other?.jobId).toBeUndefined();
    expect(other?.note).toBeUndefined();
  });
});

describe("internal set-up functions", () => {
  it("localSeed refuses on a cloud deployment and leaves the data alone", async () => {
    vi.stubEnv("CONVEX_CLOUD_URL", "https://savory-gull-454.convex.cloud");
    vi.stubEnv("CLERK_JWT_ISSUER_DOMAIN", "https://clerk.example.com");
    await expect(t.mutation(internal.localSeed.seed, {})).rejects.toThrow(/only runs on a local/);
    vi.stubEnv("CONVEX_CLOUD_URL", "http://127.0.0.1:3210");
    await expect(t.mutation(internal.localSeed.seed, {})).rejects.toThrow(/only runs on a local/);
    const people = await t.run((ctx) => ctx.db.query("employees").collect());
    expect(people).toHaveLength(4);
  });

  it("setup:firstManager and makeAdmin refuse once an admin exists", async () => {
    await expect(
      t.mutation(internal.setup.firstManager, { name: "Evil", email: "evil@example.com" }),
    ).rejects.toThrow(/already exists/);
    await expect(
      t.mutation(internal.setup.makeAdmin, { email: "worker@example.com" }),
    ).rejects.toThrow(/already exists/);
  });
});

describe("Settings: language", () => {
  it("saves the caller's own language and nobody else's", async () => {
    await s.as(s.worker).mutation(api.employees.setMyLanguage, { language: "de" });
    const mine = await s.as(s.worker).query(api.employees.me, {});
    expect(mine?.language).toBe("de");
    const other = await s.as(s.other).query(api.employees.me, {});
    expect(other?.language).toBeUndefined();
  });

  it("refuses a language the app doesn't have", async () => {
    await expect(
      s.as(s.worker).mutation(api.employees.setMyLanguage, { language: "fr" as never }),
    ).rejects.toThrow();
  });
});

describe("Places & stickers: Replace link needs the password (2026-11-20)", () => {
  it("refuses a wrong password and keeps the old link working", async () => {
    const before = await t.run((ctx) => ctx.db.get(s.hotel));
    await expect(
      s.as(s.admin).mutation(api.locations.rotateToken, { id: s.hotel, password: "guess" }),
    ).rejects.toThrow(/Wrong password/);
    const after = await t.run((ctx) => ctx.db.get(s.hotel));
    expect(after?.tagToken).toBe(before?.tagToken);
  });

  it("replaces the link with the right password", async () => {
    const token = await s
      .as(s.admin)
      .mutation(api.locations.rotateToken, { id: s.hotel, password: "HRSM2026" });
    expect(token).not.toBe(TOKENS.hotel);
  });
});

describe("Timesheet: photos of the paper sheet (2026-11-20)", () => {
  it("files a photo under its period, lists it for overlapping periods, and removes it", async () => {
    const storageId = await t.run((ctx) =>
      ctx.storage.store(new Blob(["x"], { type: "image/jpeg" })),
    );
    const admin = s.as(s.admin);
    await admin.mutation(api.paperSheets.remove, { id: sheetId }); // the shared sample photo
    await admin.mutation(api.paperSheets.add, { storageId, from: "2026-10-21", to: "2026-11-20" });
    expect(await admin.query(api.paperSheets.list, { from: "2026-11-09", to: "2026-11-15" })).toHaveLength(1);
    const other = await admin.query(api.paperSheets.list, { from: "2026-11-21", to: "2026-12-20" });
    expect(other).toHaveLength(0);
    const [sheet] = await admin.query(api.paperSheets.list, { from: "2026-10-21", to: "2026-11-20" });
    await admin.mutation(api.paperSheets.remove, { id: sheet._id });
    expect(await admin.query(api.paperSheets.list, { from: "2026-10-21", to: "2026-11-20" })).toHaveLength(0);
  });

  it("refuses a file that isn't a photo", async () => {
    const storageId = await t.run((ctx) => ctx.storage.store(new Blob(["x"], { type: "text/plain" })));
    await expect(
      s.as(s.admin).mutation(api.paperSheets.add, { storageId, from: "2026-10-21", to: "2026-11-20" }),
    ).rejects.toThrow(/isn't a photo/);
  });
});
