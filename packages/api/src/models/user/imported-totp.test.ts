import type { Context } from "hono";

import { DrizzleQueryError, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  core_mfa_challenges,
  core_users_mfa,
  core_users_mfa_recovery_codes,
} from "@/database/mfa";
import { core_secrets } from "@/database/secrets";
import { core_users, type MfaRotationState } from "@/database/users";
import {
  loadSecretBoxKey,
  openSecret,
  sealSecret,
} from "@/lib/crypto/secret-box";
import { importedTotpPurpose } from "@/lib/mfa/imported-factor";
import { TOTP_PERIOD_SECONDS } from "@/lib/mfa/totp";
import { deleteMfa, mfaSecretPurpose } from "@/models/mfa";
import {
  createImportMembersWorld,
  failingInsert,
  type ImportMembersWorld,
  type ImportTransaction,
  ROLE,
} from "@/tests/import-members";

import {
  type AccountImportError,
  assertImportedTotpReady,
  IMPORTED_TOTP_MAX_FORWARD_STEPS,
  IMPORTED_TOTP_STATES_MAX,
  type ImportedTotpState,
  insertImportedAccount,
  readImportedTotpStates,
} from "./import-account";

const NOW = new Date("2026-12-25T12:00:00.000Z");
const STEP = NOW.getTime() / 1000 / TOTP_PERIOD_SECONDS;
/** Synthetic, like every secret here. */
const SEED = "JBSWY3DPEHPK3PXP";

const createWorld = async ({ key = true }: { key?: boolean } = {}) => {
  const world = createImportMembersWorld({
    seed: [
      [core_mfa_challenges, []],
      [core_secrets, []],
      [core_users_mfa, []],
      [core_users_mfa_recovery_codes, []],
    ],
  });
  if (key) await loadSecretBoxKey(world.site);

  return world;
};

const insert = async (
  { c }: ImportMembersWorld,
  tx: ImportTransaction,
  overrides: Record<string, unknown> = {},
) =>
  await insertImportedAccount(c, tx, {
    createdAt: new Date("2011-03-05T18:20:31.000Z"),
    email: "jan@example.com",
    emailVerified: true,
    hashedPassword: null,
    name: "Jan",
    roleId: ROLE.READER,
    totp: { lastUsedStep: STEP, secretBase32: SEED },
    ...overrides,
  });

const importOne = async (
  world: ImportMembersWorld,
  overrides?: Record<string, unknown>,
) => await world.transaction(async tx => await insert(world, tx, overrides));

const rotationStateOf = ({ rows }: ImportMembersWorld, userId: number) =>
  rows(core_users).find(({ id }) => id === userId)?.mfaRotationState;

const failureOf = async (work: Promise<unknown>) =>
  (await work.then(
    () => {
      throw new Error("It was not refused.");
    },
    (reason: unknown) => reason,
  )) as AccountImportError;

const everythingIn = (error: Error) =>
  [
    error.message,
    error.stack,
    JSON.stringify(error),
    JSON.stringify(Object.values(error)),
    String(error.cause),
  ].join("\n");

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("importing an authenticator", () => {
  it("stores it sealed, on and waiting to be replaced, and tells nobody", async () => {
    const world = await createWorld();

    const { userId } = await importOne(world);

    const [factor] = world.rows(core_users_mfa);
    expect(factor).toMatchObject({
      enabledAt: NOW,
      lastUsedStep: STEP,
      userId,
    });
    const sealed = String(factor.totpSecret);
    expect(sealed).not.toContain(SEED);
    expect(
      await openSecret(world.site, importedTotpPurpose(userId), sealed),
    ).toBe(SEED);
    // What a server from before the rotation asks for, so it can't use it.
    await expect(
      openSecret(world.site, mfaSecretPurpose(userId), sealed),
    ).rejects.toThrow();
    expect(rotationStateOf(world, userId)).toBe("required");
    expect(world.rows(core_users_mfa_recovery_codes)).toEqual([]);
    expect(world.emitted).toEqual([]);
  });

  it("changes nothing for an account without one, with or without a key", async () => {
    const world = await createWorld({ key: false });

    const { userId } = await importOne(world, { totp: undefined });

    expect(world.rows(core_users).map(({ id }) => id)).toContain(userId);
    expect(world.rows(core_users_mfa)).toEqual([]);
    expect(rotationStateOf(world, userId)).toBeNull();
    expect(world.rows(core_secrets)).toEqual([]);
  });

  it.each<[string, unknown, string]>([
    ["nothing", null, "totp"],
    ["the seed alone", SEED, "totp"],
    ["no counter", { secretBase32: SEED }, "totp.lastUsedStep"],
    ...[
      ["lowercase", SEED.toLowerCase()],
      ["a short seed", SEED.slice(1)],
      ["a long seed", SEED.repeat(2)],
      ["padding", `${SEED.slice(1)}=`],
      ["spaces", "JBSW Y3DP EHPK 3PXP"],
      ["a digit Base32 lacks", `${SEED.slice(1)}1`],
      ["a line break after it", `${SEED}\n`],
      ["raw bytes", Buffer.from(SEED)],
    ].map(([label, secretBase32]): [string, unknown, string] => [
      String(label),
      { lastUsedStep: STEP, secretBase32 },
      "totp.secretBase32",
    ]),
  ])("refuses %s without repeating it", async (_, totp, field) => {
    const world = await createWorld();
    const before = world.snapshot();

    const error = await failureOf(importOne(world, { totp }));

    expect(error).toMatchObject({
      code: "invalid",
      field,
      name: "AccountImportError",
    });
    const report = everythingIn(error).toUpperCase();
    for (const part of [SEED.slice(1), "JBSW Y3DP"]) {
      expect(report).not.toContain(part);
    }
    expect(world.snapshot()).toEqual(before);
  });

  it("refuses another key without naming it, in case it is the seed", async () => {
    const world = await createWorld();

    const error = await failureOf(
      importOne(world, {
        totp: { lastUsedStep: STEP, secretBase32: SEED, [`${SEED}2`]: 1 },
      }),
    );

    expect(error).toMatchObject({ code: "not_allowed", field: "totp" });
    expect(everythingIn(error)).not.toContain(SEED);
  });

  it.each([
    ["2010", Date.UTC(2010, 0, 1) / 30_000, true],
    ["the step before 2010", Date.UTC(2010, 0, 1) / 30_000 - 1, false],
    ["the last step allowed", STEP + IMPORTED_TOTP_MAX_FORWARD_STEPS, true],
    ["one more", STEP + IMPORTED_TOTP_MAX_FORWARD_STEPS + 1, false],
    ["zero", 0, false],
    ["Unix seconds", STEP * TOTP_PERIOD_SECONDS, false],
    ["half a step", STEP - 0.5, false],
    ["NaN", Number.NaN, false],
    ["text", String(STEP), false],
  ])(
    "takes %s as the last used step: %s",
    async (_, lastUsedStep, accepted) => {
      const world = await createWorld();
      const imported = importOne(world, {
        totp: { lastUsedStep, secretBase32: SEED },
      });

      if (accepted) {
        await imported;
        expect(world.rows(core_users_mfa)).toMatchObject([{ lastUsedStep }]);
      } else {
        expect(await failureOf(imported)).toMatchObject({
          code: "invalid",
          field: "totp.lastUsedStep",
        });
        expect(world.rows(core_users_mfa)).toEqual([]);
      }
    },
  );

  it("leaves no account and no secret behind when the factor can't be stored", async () => {
    const world = await createWorld();
    const before = world.snapshot();
    const cause = Object.assign(new Error("deadlock detected"), {
      code: "40P01",
      detail: `Failing row contains (${SEED}, sealed-value).`,
    });

    const error = await failureOf(
      world.transaction(
        async tx =>
          await insert(
            world,
            failingInsert(
              tx,
              core_users_mfa,
              new DrizzleQueryError("insert", [SEED, "sealed-value"], cause),
            ),
          ),
      ),
    );

    expect(error).toMatchObject({ code: "40P01" });
    expect(everythingIn(error)).not.toMatch(new RegExp(`${SEED}|sealed-value`));
    expect(world.snapshot()).toEqual(before);
  });
});

describe("the preflight", () => {
  it("passes with the schema and the key, and writes nothing", async () => {
    const world = await createWorld();
    const before = world.snapshot();

    await expect(assertImportedTotpReady(world.site)).resolves.toBeUndefined();

    expect(world.snapshot()).toEqual(before);
  });

  it.each([
    ["missing", []],
    ["cut short", [{ name: "secret_box_v1", value: "c2hvcnQ=" }]],
  ])("stops with a key that is %s, like the import", async (_, secrets) => {
    const world = await createWorld({ key: false });
    if (secrets.length > 0) {
      await world.memory.db.insert(core_secrets).values(secrets);
    }
    const before = world.snapshot();
    const refusal = { code: "totp_unavailable", field: "totp" };

    await expect(assertImportedTotpReady(world.site)).rejects.toMatchObject(
      refusal,
    );
    await expect(importOne(world)).rejects.toMatchObject(refusal);

    expect(world.snapshot()).toEqual(before);
  });

  it.each([
    ["the account column", core_users],
    ["the challenge column", core_mfa_challenges],
  ])("stops when a migration for %s is missing", async (_, missing) => {
    const world = await createWorld();
    const { db } = world.memory;
    const site = {
      get: () => ({
        select: (fields: never) => ({
          from: (table: never) => {
            if (table === missing) {
              throw Object.assign(new Error("undefined"), { code: "42703" });
            }

            return db.select(fields).from(table);
          },
        }),
      }),
    } as unknown as Context;

    await expect(assertImportedTotpReady(site)).rejects.toMatchObject({
      code: "totp_unavailable",
    });
  });
});

describe("the state of an imported authenticator", () => {
  type Change = (world: ImportMembersWorld, userId: number) => Promise<unknown>;

  const setState =
    (mfaRotationState: MfaRotationState | null): Change =>
    async ({ memory }, userId) =>
      await memory.db
        .update(core_users)
        .set({ mfaRotationState })
        .where(eq(core_users.id, userId));
  const setFactor =
    (values: Record<string, unknown>): Change =>
    async ({ memory }) =>
      await memory.db.update(core_users_mfa).set(values);
  const useNewSecret: Change = async (world, userId) =>
    await setFactor({
      totpSecret: await sealSecret(
        world.site,
        mfaSecretPurpose(userId),
        "A".repeat(32),
      ),
    })(world, userId);

  it.each<[ImportedTotpState, string, Change[]]>([
    ["rotation_required", "right after the import", []],
    ["rotated", "after a rotation", [setState("completed"), useNewSecret]],
    [
      "inconsistent",
      "completed, but with the old secret",
      [setState("completed")],
    ],
    ["inconsistent", "required, but with a new secret", [useNewSecret]],
    ["inconsistent", "switched off", [setFactor({ enabledAt: null })]],
    [
      "inconsistent",
      "with a secret nothing opens",
      [setFactor({ totpSecret: "v1.broken" })],
    ],
    [
      "inconsistent",
      "without its factor",
      [async ({ memory }) => await memory.db.delete(core_users_mfa)],
    ],
    [
      "inconsistent",
      "with the old secret on an account that knows of none",
      [setState(null)],
    ],
    [
      "inconsistent",
      "reset by staff",
      [async ({ site }, userId) => await deleteMfa(site.get("db"), userId)],
    ],
    [
      "inconsistent",
      "turned off after a rotation",
      [
        setState("completed"),
        useNewSecret,
        async ({ site }, userId) => await deleteMfa(site.get("db"), userId),
      ],
    ],
    [
      "inconsistent",
      "reset by staff, then set up anew by the member",
      [
        async ({ site }, userId) => await deleteMfa(site.get("db"), userId),
        async (world, userId) => {
          await world.memory.db.insert(core_users_mfa).values({
            enabledAt: NOW,
            totpSecret: await sealSecret(
              world.site,
              mfaSecretPurpose(userId),
              "A".repeat(32),
            ),
            userId,
          });
        },
      ],
    ],
  ])("is %s %s", async (state, _, changes) => {
    const world = await createWorld();
    const { userId } = await importOne(world);
    for (const change of changes) await change(world, userId);

    const states = await world.transaction(
      async tx => await readImportedTotpStates(world.c, tx, [userId]),
    );

    expect([...states]).toEqual([[userId, state]]);
  });

  it("answers for every id, from inside the transaction", async () => {
    const world = await createWorld();
    const { userId: plain } = await importOne(world, {
      email: "own@example.com",
      name: "Own",
      totp: undefined,
    });
    await world.memory.db.insert(core_users_mfa).values({
      enabledAt: NOW,
      totpSecret: await sealSecret(
        world.site,
        mfaSecretPurpose(plain),
        "A".repeat(32),
      ),
      userId: plain,
    });

    await world.transaction(async tx => {
      const { userId } = await insert(world, tx);
      const states = await readImportedTotpStates(world.c, tx, [
        userId,
        plain,
        999,
        userId,
      ]);

      expect([...states]).toEqual([
        [userId, "rotation_required"],
        [plain, "absent"],
        [999, "absent"],
      ]);
    });
  });

  it("refuses to guess without the key", async () => {
    const world = await createWorld();
    const { userId } = await importOne(world);
    await world.memory.db.delete(core_secrets);

    await expect(
      world.transaction(
        async tx => await readImportedTotpStates(world.c, tx, [userId]),
      ),
    ).rejects.toMatchObject({ code: "totp_unavailable" });
  });

  it.each([
    [
      "too many ids",
      Array.from({ length: IMPORTED_TOTP_STATES_MAX + 1 }, () => 1),
    ],
    ["zero", [0]],
    ["a fraction", [1.5]],
    ["more than an integer column holds", [2 ** 31]],
  ])("refuses %s", async (_, ids) => {
    const world = await createWorld();

    await expect(
      world.transaction(
        async tx => await readImportedTotpStates(world.c, tx, ids),
      ),
    ).rejects.toMatchObject({ code: "invalid", field: "userIds" });
  });
});
