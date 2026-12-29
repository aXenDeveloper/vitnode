import type { Context } from "hono";

import { eq } from "drizzle-orm";
import crypto from "node:crypto";

import { core_secrets } from "@/database/secrets";
import { createSettledMemo, type SettledMemo } from "@/lib/settled-memo";

type SecretsDatabase = Omit<Context["var"]["db"], "$client">;

const KEY_BYTES = 32;

const generate = (): string => crypto.randomBytes(KEY_BYTES).toString("base64");

/** The stored value called `name`, straight from the database. Creates nothing. */
export const readServerSecret = async (
  db: Pick<SecretsDatabase, "select">,
  name: string,
): Promise<string | undefined> => {
  const [row] = await db
    .select({ value: core_secrets.value })
    .from(core_secrets)
    .where(eq(core_secrets.name, name))
    .limit(1);

  return row?.value;
};

const readOrCreate = async (
  db: SecretsDatabase,
  name: string,
  create: () => Promise<string> | string,
): Promise<string> => {
  const existing = await readServerSecret(db, name);
  if (existing !== undefined) return existing;

  const [inserted] = await db
    .insert(core_secrets)
    .values({ name, value: await create() })
    .onConflictDoNothing()
    .returning({ value: core_secrets.value });
  if (inserted) return inserted.value;

  const winner = await readServerSecret(db, name);
  if (winner !== undefined) return winner;

  throw new Error(`Could not read or create the "${name}" server secret.`);
};

// Per database: a process may open two installations, each with its own secrets.
let cached = new WeakMap<object, Map<string, SettledMemo<string>>>();

/**
 * The `core_secrets` value called `name`, created on first use - by `create`,
 * or as 32 random bytes in base64 - and memoised for the process. Concurrent
 * first uses across instances agree on one value: the first insert wins.
 */
export const ensureServerSecret = async (
  db: SecretsDatabase,
  name: string,
  create: () => Promise<string> | string = generate,
): Promise<string> => {
  let memos = cached.get(db);
  if (!memos) {
    memos = new Map();
    cached.set(db, memos);
  }
  let memo = memos.get(name);
  if (!memo) {
    memo = createSettledMemo<string>();
    memos.set(name, memo);
  }

  return await memo.get(async () => await readOrCreate(db, name, create));
};

export const resetServerSecrets = (): void => {
  cached = new WeakMap();
};
