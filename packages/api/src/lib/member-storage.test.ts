import type { Context } from "hono";

import { describe, expect, it, vi } from "vitest";

import type { EnvVitNode } from "@/middlewares/global.middleware";

import { storeWithinLimit } from "./member-storage";

const FILE = { id: 7 };

/** `before` is what the member holds first, `after` once the file is stored. */
const setup = ({ after = 0, before = 0 } = {}) => {
  const totals = [before, after];
  const select = () => ({
    from: () => ({
      where: async () => Promise.resolve([{ total: totals.shift() }]),
    }),
  });
  const set = vi.fn(() => ({ where: async () => Promise.resolve() }));
  const tx = {
    execute: async () => Promise.resolve(),
    select,
    update: () => ({ set }),
  };
  const deleteFile = vi.fn(async () => Promise.resolve());
  const variables: Record<string, unknown> = {
    db: {
      select,
      transaction: async (run: (value: typeof tx) => Promise<boolean>) =>
        await run(tx),
    },
    storage: { deleteFile },
  };
  const c = {
    get: (key: string) => variables[key],
  } as unknown as Context<EnvVitNode>;
  const store = vi.fn(async () => Promise.resolve(FILE));
  const run = async (limit: null | number) =>
    await storeWithinLimit(c, { limit, size: 10, store, userId: 1 });

  return { deleteFile, run, set, store };
};

describe("storeWithinLimit", () => {
  it("stores without counting when there is no limit", async () => {
    const { run } = setup({ before: 1_000_000 });

    expect(await run(null)).toBe(FILE);
  });

  it("stores a file that fits exactly", async () => {
    const { deleteFile, run } = setup({ after: 100, before: 90 });

    expect(await run(100)).toBe(FILE);
    expect(deleteFile).not.toHaveBeenCalled();
  });

  it("does not store a file there is no room for", async () => {
    const { run, store } = setup({ before: 91 });

    expect(await run(100)).toBeNull();
    expect(store).not.toHaveBeenCalled();
  });

  it("takes the file back when another upload filled the room meanwhile", async () => {
    const { deleteFile, run, set } = setup({ after: 110, before: 90 });

    expect(await run(100)).toBeNull();
    expect(set).toHaveBeenCalledWith({ size: 0 });
    expect(deleteFile).toHaveBeenCalledWith(FILE.id, { ownerId: 1 });
  });
});
