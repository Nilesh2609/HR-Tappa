import { describe, expect, it } from "vitest";
import nextConfig from "../next.config";
import { REDIRECTS } from "./redirects";

// Renamed pages must keep old links working (bookmarks, the long-day check's old deep links).
describe("redirects for renamed pages", () => {
  it("next.config uses the shared list", async () => {
    expect(await nextConfig.redirects?.()).toEqual(REDIRECTS);
  });

  it("Hours → Timesheet, permanent; the query (from, to, employee) is passed through by Next", () => {
    expect(REDIRECTS).toContainEqual({
      source: "/admin/hours",
      destination: "/admin/timesheet",
      permanent: true,
    });
  });

  it("Rota → Schedule stays", () => {
    expect(REDIRECTS).toContainEqual({
      source: "/rota",
      destination: "/schedule",
      permanent: true,
    });
  });
});
