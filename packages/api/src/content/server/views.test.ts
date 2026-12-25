import { drizzle } from "drizzle-orm/pg-proxy";
import { describe, expect, it } from "vitest";

import type { ContentDatabase } from "./service";

import { recordContentView } from "./views";

const EVENING = new Date("2026-10-17T23:59:59.900Z");
const MIDNIGHT = new Date("2026-10-18T00:00:00.100Z");
const TOPIC = { contentTypeId: "forum.topic", itemId: 7 };

/** Counts what each statement adds, the way the two upserts would. */
const setup = () => {
  const dated: Record<string, number> = {};
  const statements: { amount: number; day: string | undefined }[] = [];
  let lifetime = 0;
  const db = drizzle(async (query, params) => {
    const day = params.find(
      (param): param is string =>
        typeof param === "string" && /^\d{4}-\d{2}-\d{2}$/.test(param),
    );
    const amount = params.find(
      (param): param is number => typeof param === "number",
    );
    if (amount === undefined) throw new Error(`No amount in ${query}`);
    expect(query.includes("core_analytics_content_views")).toBe(
      day !== undefined,
    );
    statements.push({ amount, day });
    lifetime += amount;
    if (day) dated[day] = (dated[day] ?? 0) + amount;

    return Promise.resolve({ rows: [[lifetime]] });
  }) as unknown as ContentDatabase;

  return { dated, db, lifetime: () => lifetime, statements };
};

describe("recordContentView", () => {
  it("writes the lifetime and the dated count in one statement", async () => {
    const { dated, db, statements } = setup();

    expect(await recordContentView(db, TOPIC, { now: EVENING })).toBe(1);
    expect(statements).toHaveLength(1);
    expect(dated).toEqual({ "2026-10-17": 1 });
  });

  it("batches concurrent views without moving any over midnight", async () => {
    const { dated, db, lifetime, statements } = setup();

    const counts = await Promise.all(
      Array.from({ length: 40 }, async (_, i) =>
        recordContentView(db, TOPIC, { now: i < 25 ? EVENING : MIDNIGHT }),
      ),
    );

    expect(new Set(counts)).toEqual(
      new Set(Array.from({ length: 40 }, (_, i) => i + 1)),
    );
    expect(lifetime()).toBe(40);
    expect(dated).toEqual({ "2026-10-17": 25, "2026-10-18": 15 });
    expect(statements.length).toBeLessThanOrEqual(4);
  });

  it("writes only the lifetime count while collection is off", async () => {
    const { dated, db } = setup();

    expect(await recordContentView(db, TOPIC, { collect: false })).toBe(1);
    expect(dated).toEqual({});
  });
});
