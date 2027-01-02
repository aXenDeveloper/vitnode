import { describe, expect, it } from "vitest";

import type { RunStatement } from "./rollback-client.server";

import { createRollbackClient } from "./rollback-client.server";

const setup = (fail: (text: string) => boolean = () => false) => {
  const log: string[] = [];
  const run: RunStatement = async ({ text }) => {
    log.push(text);
    await new Promise(resolve => setTimeout(resolve, 1));
    if (fail(text)) throw new Error(`failed: ${text}`);

    return [text];
  };

  return { client: createRollbackClient(run), log };
};

describe("createRollbackClient", () => {
  it("turns transactions into savepoints, and never commits", async () => {
    const { client, log } = setup();

    await client.begin(async tx => {
      await tx.unsafe("insert a");
      await tx.savepoint(async nested => nested.unsafe("insert b"));
    });

    expect(log).toEqual([
      "savepoint trial_1",
      "insert a",
      "savepoint trial_2",
      "insert b",
      "release savepoint trial_2",
      "release savepoint trial_1",
    ]);
  });

  it("undoes only the transaction that failed", async () => {
    const { client, log } = setup(text => text === "bad");

    await expect(client.begin(async tx => tx.unsafe("bad"))).rejects.toThrow(
      "failed: bad",
    );
    await client.unsafe("select 1");

    expect(log).toContain("rollback to savepoint trial_1");
    expect(log.at(-1)).toBe("release savepoint trial_2");
  });

  it("keeps a failed query outside a transaction to itself", async () => {
    const { client, log } = setup(text => text === "bad");

    await expect(client.unsafe("bad")).rejects.toThrow("failed: bad");

    expect(log).toEqual([
      "savepoint trial_1",
      "bad",
      "rollback to savepoint trial_1",
    ]);
  });

  it("runs transactions one after another on the one connection", async () => {
    const { client, log } = setup();

    await Promise.all(
      ["a", "b"].map(async name =>
        client.begin(async tx => {
          await tx.unsafe(`${name}1`);
          await tx.unsafe(`${name}2`);
        }),
      ),
    );

    expect(log.filter(text => /^[ab]\d/.test(text))).toEqual([
      "a1",
      "a2",
      "b1",
      "b2",
    ]);
  });

  it("does not wait for itself when a transaction uses the outer client", async () => {
    const { client, log } = setup();

    await client.begin(async () => client.unsafe("select 1"));

    expect(log).toContain("select 1");
  });

  it("reads the clock of the statement, not of the transaction", async () => {
    const { client, log } = setup();

    await client.unsafe('select "now()s" where a <= NOW()').values();

    expect(log[1]).toContain("a <= statement_timestamp()");
  });

  it.each(["COMMIT", "select 1; commit", " rollback", "begin"])(
    "refuses %s, which would end the transaction",
    async text => {
      const { client, log } = setup();

      await expect(client.unsafe(text)).rejects.toThrow("db.transaction()");
      expect(log).toEqual([]);
    },
  );

  it("lets an update through that only mentions the words", async () => {
    const { client } = setup();

    await expect(
      client.unsafe('update "a" set "commit" = case when 1 = 1 then 2 end'),
    ).resolves.toBeDefined();
  });
});
