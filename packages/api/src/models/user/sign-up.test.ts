import type { Context } from "hono";

import { describe, expect, it, vi } from "vitest";

import { core_roles } from "@/database/roles";
import { core_users } from "@/database/users";
import {
  createImportMembersWorld,
  failingInsert,
  type ImportTransaction,
  racedInsert,
  ROLE,
} from "@/tests/import-members";
import { createMemoryDb } from "@/tests/memory-db";

import { signUp } from "./sign-up";

const ROOT_ROLE = 1;
const MEMBER_ROLE = 2;

const harness = () => {
  const memory = createMemoryDb([
    [
      core_roles,
      [
        { default: false, id: ROOT_ROLE, root: true },
        { default: true, id: MEMBER_ROLE, root: false },
      ],
    ],
    [core_users, []],
  ]);
  const vars: Record<string, unknown> = {
    core: {},
    db: memory.db,
    events: { emit: vi.fn(async () => Promise.resolve()) },
    ipAddress: "127.0.0.1",
  };
  const c = { get: (key: string) => vars[key] } as unknown as Context;

  const register = async (name: string) =>
    await signUp(
      {
        email: `${name}@example.com`,
        hashedPassword: "hashed",
        name,
      },
      c,
    );

  const roleIdsOfUsers = () =>
    memory
      .rows(core_users)
      .map(row => row.roleId)
      .sort((a, b) => Number(a) - Number(b));

  return { register, roleIdsOfUsers };
};

describe("signUp - first user", () => {
  it("gives the root role to the very first user and the default role after", async () => {
    const h = harness();

    const first = await h.register("first");
    const second = await h.register("second");

    expect(first.roleId).toBe(ROOT_ROLE);
    expect(first.emailVerified).toBe(true);
    expect(second.roleId).toBe(MEMBER_ROLE);
  });

  it("gives root to only one of three concurrent first sign-ups", async () => {
    const h = harness();

    const users = await Promise.all([
      h.register("alice"),
      h.register("bob"),
      h.register("carol"),
    ]);

    expect(users.filter(user => user.roleId === ROOT_ROLE)).toHaveLength(1);
    expect(h.roleIdsOfUsers()).toEqual([ROOT_ROLE, MEMBER_ROLE, MEMBER_ROLE]);
  });
});

describe("signUp - something is taken", () => {
  const PERSON = { email: "jan@example.com", name: "Jan Kowalski" };
  const rival = (overrides: object) => ({
    avatarColor: "000000",
    email: "rival@example.com",
    name: "Rival",
    nameCode: "Rival",
    roleId: ROLE.MEMBER,
    ...overrides,
  });

  /** Signs `PERSON` up on a site whose transactions `wrap` watches. */
  const register = (
    wrap: (tx: ImportTransaction) => ImportTransaction,
    options?: Parameters<typeof createImportMembersWorld>[0],
  ) => {
    const world = createImportMembersWorld(options);
    const db = {
      transaction: async <T>(run: (tx: ImportTransaction) => Promise<T>) =>
        await world.transaction(async tx => await run(wrap(tx))),
    };
    const c = {
      get: (key: string) => (key === "db" ? db : world.site.get(key as never)),
    } as unknown as Context;
    const before = world.snapshot();

    return {
      result: signUp({ ...PERSON, hashedPassword: undefined }, c),
      unchanged: () => {
        expect(world.snapshot()).toEqual(before);
        expect(world.emitted).toEqual([]);
      },
    };
  };

  it("answers for a name whose name code was changed since", async () => {
    const { result, unchanged } = register(tx => tx, {
      users: [rival({ id: 1, name: PERSON.name, nameCode: "other" })],
    });

    await expect(result).rejects.toMatchObject({
      message: "Name already exists",
      status: 409,
    });
    unchanged();
  });

  // Staff rename a member without waiting for sign-ups.
  it.each([
    ["Email already exists", { email: PERSON.email }],
    ["Name already exists", { name: PERSON.name }],
    ["Name already exists", { nameCode: "Jan-Kowalski" }],
  ])("answers %s when it is lost at the insert", async (message, taken) => {
    const { result, unchanged } = register(tx =>
      racedInsert(tx, core_users, rival(taken)),
    );

    await expect(result).rejects.toMatchObject({ message, status: 409 });
    unchanged();
  });

  it("passes another database failure on as it is", async () => {
    const failure = new Error("deadlock detected");
    const { result, unchanged } = register(tx =>
      failingInsert(tx, core_users, failure),
    );

    await expect(result).rejects.toBe(failure);
    unchanged();
  });
});
