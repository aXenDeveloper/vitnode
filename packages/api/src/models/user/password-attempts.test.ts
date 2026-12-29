import type { Context } from "hono";

import { afterEach, describe, expect, it, vi } from "vitest";

import { createMemoryDb } from "@/tests/memory-db";

import {
  clearPasswordAttempts,
  reservePasswordAttempt,
} from "./password-attempts";

describe("password attempt budget", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("serializes concurrent aliases, doubles the pause and clears it after success", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const { db } = createMemoryDb();
    const database = db as unknown as Context["var"]["db"];
    const email = "sample@gmail.com";
    const attempt = async () => await reservePasswordAttempt(database, email);
    const results = await Promise.allSettled(
      Array.from({ length: 6 }, attempt),
    );
    expect(
      results.filter(result => result.status === "fulfilled"),
    ).toHaveLength(5);
    await expect(
      reservePasswordAttempt(database, "s.ample+tag@gmail.com"),
    ).rejects.toMatchObject({ status: 403 });
    await reservePasswordAttempt(database, "other@gmail.com");
    vi.setSystemTime(Date.now() + 1000);
    await attempt();
    vi.setSystemTime(Date.now() + 1000);
    await expect(attempt()).rejects.toMatchObject({ status: 403 });
    await clearPasswordAttempts(database, email);
    await attempt();
  });
});
