import { describe, expect, it } from "vitest";

import { iCalendar, weekly } from "./time";

describe("calendar schedule", () => {
  it("keeps local time across the Warsaw spring change", () => {
    expect(
      weekly("2026-03-22T11:00", "Europe/Warsaw", 2).map(d => d.toISOString()),
    ).toEqual(["2026-03-22T10:00:00.000Z", "2026-03-29T09:00:00.000Z"]);
  });

  it("rejects a nonexistent local minute anywhere in the series", () => {
    expect(() => weekly("2026-03-22T02:30", "Europe/Warsaw", 2)).toThrow();
    expect(() => weekly("2026-02-31T12:00", "UTC", 1)).toThrow();
    expect(() => weekly("2026-03-01T10:00", "UTC", 13)).toThrow();
  });

  it("folds UTF-8 by octets and prevents extra iCalendar properties", () => {
    const data = iCalendar(
      {
        id: 1,
        revision: 1,
        title: "Ł".repeat(90),
        detail: "Details\r\nATTENDEE:example",
        place: "Gdańsk",
        starts: "2026-07-01T10:00:00Z",
        minutes: 45,
      },
      "example.org",
    );

    expect(data).toContain("DTEND:20260701T104500Z");
    expect(data).not.toContain("\r\nATTENDEE:");
    for (const line of data.split("\r\n")) {
      expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    }
  });
});
