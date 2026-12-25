import type { Context } from "hono";

import { DrizzleQueryError } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { core_users_sso } from "@/database/users";
import { pgErrorCode } from "@/lib/api/pg-error";
import {
  createImportMembersWorld,
  failingInsert,
  type ImportMembersWorld,
  type ImportTransaction,
  racedInsert,
  USER,
} from "@/tests/import-members";

import type { IdentityImportError, ImportedIdentity } from "./import-identity";

import { drizzleSsoConnectionStore } from "../sso-connection-store";
import { linkImportedIdentity } from "./import-identity";

const STEAM = "76561198012345678";
const identity = (
  overrides: Record<string, unknown> = {},
): ImportedIdentity => ({
  providerAccountId: STEAM,
  providerId: "steam",
  userId: USER.MEMBER,
  ...overrides,
});
const connection = (overrides: Record<string, unknown> = {}) => ({
  createdAt: new Date("2020-01-01T00:00:00.000Z"),
  ...identity(overrides),
});

const worldWith = (...connections: object[]) =>
  createImportMembersWorld({ seed: [[core_users_sso, connections]] });
const link = async (
  world: ImportMembersWorld,
  overrides?: Record<string, unknown>,
) =>
  await world.transaction(
    async tx => await linkImportedIdentity(world.c, tx, identity(overrides)),
  );
const connections = ({ rows }: ImportMembersWorld) =>
  rows(core_users_sso).map(({ providerAccountId, providerId, userId }) => [
    userId,
    providerId,
    providerAccountId,
  ]);

describe("linkImportedIdentity", () => {
  it("keeps every digit, and one id under two providers apart", async () => {
    const world = worldWith();

    await expect(link(world)).resolves.toEqual({ status: "linked" });
    await expect(
      link(world, { providerId: "google", userId: USER.ROOT }),
    ).resolves.toEqual({ status: "linked" });

    expect(connections(world)).toEqual([
      [USER.MEMBER, "steam", STEAM],
      [USER.ROOT, "google", STEAM],
    ]);
    expect(world.emitted).toEqual([]);
  });

  it("changes nothing when it is repeated", async () => {
    const world = worldWith(connection({ providerUsername: "Jan" }));
    const before = world.snapshot();

    await expect(link(world)).resolves.toEqual({ status: "already_linked" });
    expect(world.snapshot()).toEqual(before);
  });

  it.each<[string, Record<string, unknown>, Partial<IdentityImportError>]>([
    [
      "a provider account of another member",
      { userId: USER.ROOT },
      {
        code: "identity_taken",
        field: "providerAccountId",
        userIds: [USER.MEMBER],
      },
    ],
    [
      "a second account of the provider",
      { providerAccountId: "76561198000000009" },
      { code: "provider_in_use", field: "providerId" },
    ],
    [
      "an id that lost its digits as a number",
      { providerAccountId: 76_561_198_012_345_680 },
      { code: "invalid", field: "providerAccountId" },
    ],
    [
      "a padded id",
      { providerAccountId: ` ${STEAM}` },
      { code: "invalid", field: "providerAccountId" },
    ],
    [
      "an id with a control character",
      { providerAccountId: `${STEAM}\0` },
      { code: "invalid", field: "providerAccountId" },
    ],
    [
      "an id too long to store",
      { providerAccountId: "1".repeat(256) },
      { code: "invalid", field: "providerAccountId" },
    ],
    [
      "a provider that isn't configured",
      { providerId: "Steam" },
      { code: "provider_unknown", field: "providerId" },
    ],
    [
      "the two ids swapped",
      { providerAccountId: "steam", providerId: STEAM },
      { code: "provider_unknown", field: "providerId" },
    ],
    [
      "a member who doesn't exist",
      { userId: 99 },
      { code: "member_unknown", field: "userId" },
    ],
    [
      "a token",
      { accessToken: "secret" },
      { code: "not_allowed", field: "accessToken" },
    ],
  ])("refuses %s, and lets the caller go on", async (_, input, refusal) => {
    const world = worldWith(connection());

    await world.transaction(async tx => {
      const error = await linkImportedIdentity(
        world.c,
        tx,
        identity(input),
      ).catch((reason: unknown) => reason as IdentityImportError);

      expect(error).toMatchObject({ name: "IdentityImportError", ...refusal });
      expect((error as Error).message).not.toContain(STEAM);
      await linkImportedIdentity(
        world.c,
        tx,
        identity({ providerId: "google" }),
      );
    });

    expect(connections(world)).toEqual([
      [USER.MEMBER, "steam", STEAM],
      [USER.MEMBER, "google", STEAM],
    ]);
  });

  it("names the owner when both rules are broken", async () => {
    const world = worldWith(
      connection({ userId: USER.ROOT }),
      connection({ providerAccountId: "76561198000000009" }),
    );

    await expect(link(world)).rejects.toMatchObject({
      code: "identity_taken",
      userIds: [USER.ROOT],
    });
  });

  it("refuses the database in place of a transaction", async () => {
    const world = worldWith();

    await expect(
      linkImportedIdentity(world.c, world.memory.db as never, identity()),
    ).rejects.toMatchObject({ code: "transaction_required" });
    expect(connections(world)).toEqual([]);
  });
});

describe("a claim that somebody else makes at the same moment", () => {
  it.each([
    [
      "another member",
      { userId: USER.ROOT },
      { code: "identity_taken", userIds: [USER.ROOT] },
      "taken",
    ],
    [
      "the member with another account",
      { providerAccountId: "76561198000000009" },
      { code: "provider_in_use" },
      "provider_in_use",
    ],
    ["the same pair", {}, null, "already_linked"],
  ])("goes to %s, here and in Connected accounts", async (...given) => {
    const [, rival, refusal, outcome] = given;
    const imported = worldWith();
    const importing = imported.transaction(
      async tx =>
        await linkImportedIdentity(
          imported.c,
          racedInsert(tx, core_users_sso, connection(rival)),
          identity(),
        ),
    );
    await (refusal
      ? expect(importing).rejects.toMatchObject(refusal)
      : expect(importing).resolves.toEqual({ status: "already_linked" }));

    const connected = worldWith();
    const store = drizzleSsoConnectionStore({
      transaction: async <T>(run: (tx: ImportTransaction) => Promise<T>) =>
        await connected.transaction(
          async tx =>
            await run(racedInsert(tx, core_users_sso, connection(rival))),
        ),
    } as unknown as Context["var"]["db"]);
    await expect(
      store.link({
        ...identity(),
        providerEmail: null,
        providerUsername: null,
      }),
    ).resolves.toBe(outcome);
    expect(connections(connected)).toHaveLength(1);
  });

  it("isn't blamed for another database failure", async () => {
    const failure = new DrizzleQueryError(
      'insert into "core_users_sso"',
      ["steam", STEAM],
      Object.assign(new Error("deadlock"), { code: "40P01" }),
    );
    const world = worldWith();

    const error = await world
      .transaction(
        async tx =>
          await linkImportedIdentity(
            world.c,
            failingInsert(tx, core_users_sso, failure),
            identity(),
          ),
      )
      .catch((reason: unknown) => reason as Error);
    expect(pgErrorCode(error)).toBe("40P01");
    expect(
      `${(error as Error).message}${(error as Error).stack}`,
    ).not.toContain(STEAM);

    const store = drizzleSsoConnectionStore({
      transaction: async <T>(run: (tx: ImportTransaction) => Promise<T>) =>
        await world.transaction(
          async tx => await run(failingInsert(tx, core_users_sso, failure)),
        ),
    } as unknown as Context["var"]["db"]);
    await expect(
      store.link({
        ...identity(),
        providerEmail: null,
        providerUsername: null,
      }),
    ).rejects.toBe(failure);
  });
});
