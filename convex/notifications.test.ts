import { beforeEach, describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import { berlin, seed, seededAt } from "./test.helpers";

// The bell (2026-11-23): someone else plans, changes or removes my upcoming shift → I'm told.

const TODAY = "2026-11-10";
const LATER = "2026-11-12";

let s: Awaited<ReturnType<typeof seed>>;
const manager = () => s.as(s.manager);
const bell = (who: Parameters<typeof s.as>[0]) => s.as(who).query(api.notifications.mine, {});
const planFor = (employeeId: typeof s.worker, date = LATER) =>
  manager().mutation(api.rota.add, {
    employeeId,
    locationId: s.gasthaus,
    date,
    start: "10:00",
    end: "14:00",
  });

beforeEach(async () => {
  ({ s } = await seededAt(berlin(TODAY, "07:00")));
});

describe("notifications (the bell)", () => {
  it("a new shift: the worker is told, with the day, times and place", async () => {
    await planFor(s.worker);
    const mine = await bell(s.worker);
    expect(mine.unread).toBe(1);
    expect(mine.items[0]).toMatchObject({
      kind: "planned",
      start: berlin(LATER, "10:00"),
      end: berlin(LATER, "14:00"),
      placeName: "Gasthaus",
      byName: "Stefan Manager",
      read: false,
    });
    expect((await bell(s.manager)).items).toHaveLength(0);
  });

  it("stays quiet for your own shifts and for shifts that are already over", async () => {
    await planFor(s.manager);
    await s.as(s.admin).mutation(api.rota.add, {
      employeeId: s.worker,
      locationId: s.gasthaus,
      date: "2026-11-09", // yesterday
      start: "10:00",
      end: "14:00",
    });
    expect((await bell(s.manager)).unread).toBe(0);
    expect((await bell(s.worker)).unread).toBe(0);
  });

  it("new times or a new place = changed; a job-only change is not news", async () => {
    const id = await planFor(s.worker);
    await manager().mutation(api.rota.update, {
      id,
      employeeId: s.worker,
      date: LATER,
      start: "11:00",
      end: "15:00",
    });
    await manager().mutation(api.rota.changePlace, { id, locationId: s.hotel });
    await manager().mutation(api.rota.update, {
      id,
      employeeId: s.worker,
      date: LATER,
      start: "11:00",
      end: "15:00",
      breakMin: 30,
    });
    const kinds = (await bell(s.worker)).items.map((n) => [n.kind, n.placeName]);
    expect(kinds).toEqual([
      ["changed", "Hotel"],
      ["changed", "Gasthaus"],
      ["planned", "Gasthaus"],
    ]);
  });

  it("handing a shift over tells both people; removing it tells the person", async () => {
    const id = await planFor(s.worker);
    await manager().mutation(api.rota.update, {
      id,
      employeeId: s.other,
      date: LATER,
      start: "10:00",
      end: "14:00",
    });
    expect((await bell(s.worker)).items[0].kind).toBe("removed");
    expect((await bell(s.other)).items[0].kind).toBe("planned");
    await manager().mutation(api.rota.remove, { id });
    expect((await bell(s.other)).items.map((n) => n.kind)).toEqual(["removed", "planned"]);
  });

  it("opening the bell marks it read, only for me", async () => {
    await planFor(s.worker);
    await planFor(s.other);
    await s.as(s.worker).mutation(api.notifications.markAllRead, {});
    expect((await bell(s.worker)).unread).toBe(0);
    expect((await bell(s.worker)).items[0].read).toBe(true);
    expect((await bell(s.other)).unread).toBe(1);
  });
});
