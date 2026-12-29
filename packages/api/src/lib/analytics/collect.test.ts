import type { Context } from "hono";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { core_analytics_member_days } from "@/database/analytics";
import { createMemoryDb } from "@/tests/memory-db";

import { recordMemberDay } from "./collect";

const setup = ({ collect = true }: { collect?: boolean } = {}) => {
  const memory = createMemoryDb();
  const insert = vi.fn(memory.db.insert);
  const warn = vi.fn(async (_: string) => Promise.resolve());
  const contextOf = (db: object) => {
    const values: Record<string, unknown> = {
      core: { analytics: { collect } },
      db,
      log: { warn },
    };

    return { get: (key: string) => values[key] } as unknown as Context;
  };

  return {
    c: contextOf({ ...memory.db, insert }),
    contextOf,
    days: () => memory.rows(core_analytics_member_days),
    insert,
    memory,
    warn,
  };
};

const EVENING = new Date("2026-10-17T23:59:30.000Z");
const MIDNIGHT = new Date("2026-10-18T00:00:10.000Z");

describe("recordMemberDay", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: EVENING });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("stores a day once and asks the database only the first time", async () => {
    const { c, days, insert } = setup();

    await recordMemberDay(c, 7);
    await recordMemberDay(c, 7);
    await recordMemberDay(c, 8);

    expect(days()).toEqual([
      { day: "2026-10-17", userId: 7 },
      { day: "2026-10-17", userId: 8 },
    ]);
    expect(insert).toHaveBeenCalledTimes(2);
  });

  it("starts over at UTC midnight, also when a late request comes in after it", async () => {
    const { c, days, insert } = setup();

    await recordMemberDay(c, 7, EVENING);
    await recordMemberDay(c, 7, MIDNIGHT);
    await recordMemberDay(c, 9, EVENING);
    await recordMemberDay(c, 7, MIDNIGHT);

    expect(days()).toEqual([
      { day: "2026-10-17", userId: 7 },
      { day: "2026-10-18", userId: 7 },
      { day: "2026-10-17", userId: 9 },
    ]);
    expect(insert).toHaveBeenCalledTimes(3);
  });

  it("keeps one row across processes and request-owned clients", async () => {
    const { contextOf, days, memory } = setup();

    await Promise.all(
      [1, 2, 3].map(async () => {
        await recordMemberDay(contextOf({ ...memory.db }), 7);
      }),
    );

    expect(days()).toHaveLength(1);
  });

  it("neither throws nor remembers a failed insert", async () => {
    const { c, days, insert, warn } = setup();
    insert.mockImplementationOnce(() => {
      throw new Error("offline");
    });

    await expect(recordMemberDay(c, 7)).resolves.toBeUndefined();
    expect(days()).toEqual([]);
    expect(warn).toHaveBeenCalledOnce();

    await recordMemberDay(c, 7);
    expect(days()).toHaveLength(1);
  });

  it("stores nothing while collection is off", async () => {
    const { c, insert } = setup({ collect: false });

    await recordMemberDay(c, 7);

    expect(insert).not.toHaveBeenCalled();
  });
});
