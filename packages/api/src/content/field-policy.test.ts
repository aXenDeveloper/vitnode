import { describe, expect, it } from "vitest";

import { defineContentType } from "./define";
import { createFieldPolicy } from "./field-policy";
import { field } from "./fields";

const { schemas } = defineContentType({
  id: "events.workshop",
  tableName: "events_workshops",
  fields: {
    title: field.text({ required: true }),
    ticket: field.money(),
    window: field.dateRange(),
    website: field.url(),
    release: field.version(),
    settings: field.keyValue(),
  },
  admin: { titleField: "title" },
});

const valid = {
  title: "Workshops",
  ticket: { amount: 4900, currency: "PLN" },
  window: { start: "2026-01-01T10:00:00Z", end: "2026-01-01T11:00:00Z" },
  website: "https://vitnode.com",
  release: "1.0.0-beta.3+build",
};

describe("domain field validation", () => {
  it("uses complete date pairs and rejects invalid stored values on writes", () => {
    expect(schemas.create.safeParse(valid).success).toBe(true);
    for (const patch of [
      { release: "1.0.0-01" },
      { ticket: { amount: 2.5 } },
      { ticket: { currency: "pln" } },
      { website: "javascript:alert(1)" },
      { window: { start: valid.window.end } },
      { window: { start: valid.window.end, end: valid.window.start } },
      {
        settings: [
          { key: "size", value: "M" },
          { key: "size ", value: "L" },
        ],
      },
    ]) {
      expect(schemas.update.safeParse(patch).success).toBe(false);
    }
  });

  it("checks a partial patch against current state and blocks computed leaks", () => {
    const policy = createFieldPolicy(
      {
        fee: { read: false, write: false },
        online: { read: true, write: true },
        url: {
          read: true,
          write: true,
          requiredWhen: { field: "online", equals: true },
        },
      },
      {
        total: field.computed({ dependsOn: ["fee"], resolve: () => 10 }),
      },
    );
    expect(policy.validate({ url: "" }, { online: true })).toEqual({
      ok: false,
      code: "required",
      field: "url",
    });
    for (const key of ["total", "fee", "unknown", "toString"]) {
      expect(policy.validate({ [key]: 12 }).ok).toBe(false);
    }
    expect(policy.project({ online: true, fee: 10, extra: 99 })).toEqual({
      online: true,
    });
  });
});
