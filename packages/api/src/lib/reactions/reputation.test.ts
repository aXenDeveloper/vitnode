import type { SQL } from "drizzle-orm";
import type { Context } from "hono";

import { eq } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core/dialect";
import { expect, it, vi } from "vitest";

import { core_reactions, core_reactions_entries } from "@/database/reactions";
import { core_users } from "@/database/users";
import { createMemoryDb } from "@/tests/memory-db";

import { recountReputation } from "./reputation";

const LIKE = 1;
const HELPFUL = 2;

const setup = (users: { id: number; reputation: number }[]) => {
  const memory = createMemoryDb([
    [core_users, users],
    [
      core_reactions,
      [
        { code: "like", id: LIKE, points: 1 },
        { code: "helpful", id: HELPFUL, points: 5 },
      ],
    ],
    [
      core_reactions_entries,
      [
        { id: 1, reactionId: LIKE, targetAuthorId: 1 },
        { id: 2, reactionId: HELPFUL, targetAuthorId: 1 },
        { id: 3, reactionId: LIKE, targetAuthorId: 501 },
      ],
    ],
  ]);
  const dialect = new PgDialect();
  const db = {
    ...memory.db,
    // `UPDATE ... FROM (VALUES ...)` is the one statement the in-memory
    // database can't read, so this applies its pairs of id and total.
    transaction: async (run: (tx: unknown) => Promise<unknown>) =>
      await memory.db.transaction(
        async tx =>
          await run({
            ...(tx as object),
            execute: async (query: SQL) => {
              const { params, sql } = dialect.sqlToQuery(query);
              expect(sql).toMatch(/SET reputation = v\.total/);
              for (let index = 0; index < params.length; index += 2) {
                await (tx as Context["var"]["db"])
                  .update(core_users)
                  .set({ reputation: params[index + 1] as number })
                  .where(eq(core_users.id, params[index] as number));
              }
            },
          }),
      ),
  };
  const emit = vi.fn(async () => await Promise.resolve());

  return {
    c: {
      get: (key: string) => ({ db, events: { emit } })[key],
    } as unknown as Context,
    emit,
    reputationOf: () =>
      Object.fromEntries(
        memory
          .rows(core_users)
          .filter(({ reputation }) => reputation !== 0)
          .map(({ id, reputation }) => [id, reputation]),
      ),
  };
};

it("sets the sum of the points, however often an import recounts", async () => {
  const { c, emit, reputationOf } = setup([
    { id: 1, reputation: 2 },
    { id: 2, reputation: 40 },
    { id: 3, reputation: 0 },
  ]);

  await expect(recountReputation(c, [1, 2, 3, 1])).resolves.toBe(2);
  expect(reputationOf()).toEqual({ 1: 6 });
  expect(emit).toHaveBeenCalledTimes(2);

  await expect(recountReputation(c, [1, 2, 3])).resolves.toBe(0);
  await expect(recountReputation(c)).resolves.toBe(0);
  expect(reputationOf()).toEqual({ 1: 6 });
  expect(emit).toHaveBeenCalledTimes(2);
});

it("reaches the authors after the first batch", async () => {
  const users = Array.from({ length: 501 }, (_, index) => ({
    id: index + 1,
    reputation: 0,
  }));
  const { c, reputationOf } = setup(users);

  await recountReputation(
    c,
    users.map(({ id }) => id),
  );

  expect(reputationOf()).toEqual({ 1: 6, 501: 1 });
});
