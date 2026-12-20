import { describe, expect, it } from "vitest";

import { resolveTrash } from "./define-trash";
import { field } from "./fields";
import { isContentRowPublic } from "./server/search-document";
import { isContentBaseRowPublic } from "./server/visibility";

const fields = { title: field.text() };

describe("resolveTrash", () => {
  it.each([
    [undefined, { enabled: false, retentionDays: 0 }],
    [false, { enabled: false, retentionDays: 0 }],
    [true, { enabled: true, retentionDays: 30 }],
    [{}, { enabled: true, retentionDays: 30 }],
    [{ retentionDays: 1 }, { enabled: true, retentionDays: 1 }],
    [{ retentionDays: 365 }, { enabled: true, retentionDays: 365 }],
  ])("resolves %j", (input, expected) => {
    expect(
      resolveTrash("test.item", input, { fields, publication: true }),
    ).toEqual(expected);
  });

  it.each([
    ["a zero retention", { retentionDays: 0 }],
    ["more than a year", { retentionDays: 366 }],
    ["a fraction of a day", { retentionDays: 1.5 }],
    ["a string", { retentionDays: "30" }],
    ["an unknown option", { purgeAfter: 30 }],
    ["a number instead of options", 30],
  ])("refuses %s", (_label, input) => {
    expect(() =>
      resolveTrash("test.item", input, { fields, publication: true }),
    ).toThrow(/trash/);
  });

  it("needs publication, so the published predicate can leave trash out", () => {
    expect(() =>
      resolveTrash("test.item", true, { fields, publication: false }),
    ).toThrow(/publication/);
  });

  it("refuses a declared field named like a tombstone column", () => {
    expect(() =>
      resolveTrash("test.item", true, {
        fields: { ...fields, trashedAt: field.dateTime() },
        publication: true,
      }),
    ).toThrow(/trashedAt/);
  });
});

describe("a trashed row on the public site", () => {
  const published = {
    hiddenAt: null,
    publishedAt: new Date("2026-01-01"),
    status: "published",
  };

  it("is never public, whatever its status and visibility", () => {
    expect(isContentBaseRowPublic(published)).toBe(true);
    expect(
      isContentBaseRowPublic({ ...published, trashedAt: new Date() }),
    ).toBe(false);
  });

  it("is indexed as neither public nor hidden", () => {
    const trashed = { ...published, trashedAt: new Date() };

    expect(isContentRowPublic(trashed)).toBe(false);
    expect(isContentRowPublic({ ...trashed, hiddenAt: new Date() })).toBe(
      false,
    );
  });
});
