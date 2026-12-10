import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";

import { core_roles } from "@/database/roles";

import { postgresDatabase, resolvePostgresDriver } from "./postgres-database";

/**
 * Stands in for `Bun.SQL`: records its options and answers every query with
 * `rows`, as `unsafe(...)` does - a promise of objects with `.values()` for
 * arrays.
 */
const stubBunSql = (rows: unknown[][]) => {
  const created: { options: unknown; unsafe: ReturnType<typeof vi.fn> }[] = [];

  class FakeSQL {
    constructor(options: unknown) {
      created.push({ options, unsafe: this.unsafe });
    }

    json = (value: unknown) => value;
    // Not a promise itself: `unsafe` hands back a thenable query.
    unsafe = vi.fn(() => ({
      // oxlint-disable-next-line unicorn/no-thenable
      then: (resolve: (value: unknown[][]) => void) => resolve(rows),
      values: async () => await Promise.resolve(rows),
    }));
  }

  vi.stubGlobal("Bun", { SQL: FakeSQL });

  return created;
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("resolvePostgresDriver", () => {
  it("uses postgres.js outside Bun", () => {
    expect(resolvePostgresDriver()).toBe("postgres-js");
  });

  it("uses Bun.SQL on Bun", () => {
    stubBunSql([]);

    expect(resolvePostgresDriver("auto")).toBe("bun-sql");
  });

  it("keeps a driver the app names", () => {
    stubBunSql([]);

    expect(resolvePostgresDriver("postgres-js")).toBe("postgres-js");
  });
});

describe("postgresDatabase", () => {
  it("refuses Bun.SQL outside Bun", () => {
    expect(() =>
      postgresDatabase({ driver: "bun-sql", url: "postgres://localhost/x" }),
    ).toThrow(/needs the Bun runtime/);
  });

  it("opens Bun.SQL with the pool options and queries through it", async () => {
    const created = stubBunSql([[7]]);

    const db = postgresDatabase({
      url: "postgres://localhost/x",
      max: 20,
      idleTimeout: 30,
      prepare: false,
    });
    const rows = await db
      .select({ id: core_roles.id })
      .from(core_roles)
      .where(eq(core_roles.id, 7));

    expect(created).toHaveLength(1);
    expect(created[0]?.options).toEqual({
      url: "postgres://localhost/x",
      max: 20,
      idleTimeout: 30,
      prepare: false,
    });
    expect(created[0]?.unsafe).toHaveBeenCalledWith(
      expect.stringContaining('from "core_roles"'),
      [7],
    );
    expect(rows).toEqual([{ id: 7 }]);
  });

  it("opens postgres.js with the same options outside Bun", () => {
    const db = postgresDatabase({
      url: "postgres://localhost/x",
      max: 20,
      idleTimeout: 30,
      prepare: false,
    });

    expect(db.$client.options).toMatchObject({
      max: 20,
      idle_timeout: 30,
      prepare: false,
    });
  });
});
