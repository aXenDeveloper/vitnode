import type { Context } from "hono";

import { DrizzleQueryError } from "drizzle-orm";
import crypto from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";

import { core_user_account_holds } from "@/database/account-holds";
import { core_audit_logs } from "@/database/audit";
import {
  core_users,
  core_users_secondary_roles,
  core_users_sso,
} from "@/database/users";
import { core_moderation_sanctions } from "@/database/warnings";
import { insertAccountHold } from "@/lib/account-holds/holds";
import { pgConstraintName, pgErrorCode } from "@/lib/api/pg-error";
import { applySystemAccountSanction } from "@/lib/moderation/sanctions/write";
import { getUserRoleIds } from "@/lib/user-roles";
import { insertImportedRole } from "@/models/role/import-role";
import { linkImportedIdentity } from "@/models/sso/import-identity";
import {
  archive_members,
  createImportMembersWorld,
  failingInsert,
  type ImportMembersWorld,
  ROLE,
  USER,
} from "@/tests/import-members";

import type { AccountImportError, ImportedAccount } from "./import-account";

import { PasswordModel } from "../password";
import {
  insertImportedAccount,
  insertImportedAccounts,
} from "./import-account";
import { signUp } from "./sign-up";

const JOINED = new Date("2011-03-05T18:20:31.457Z");
const account = (overrides: Record<string, unknown> = {}): ImportedAccount => ({
  createdAt: JOINED,
  email: "jan@example.com",
  emailVerified: true,
  hashedPassword: null,
  name: "Jan Kowalski",
  roleId: ROLE.READER,
  ...overrides,
});

const importOne = async (
  world: ImportMembersWorld,
  overrides: Record<string, unknown> = {},
) =>
  await world.transaction(
    async tx => await insertImportedAccount(world.c, tx, account(overrides)),
  );
const register = async (
  { site }: { site: Context },
  { email, name }: { email: string; name: string },
) => await signUp({ email, hashedPassword: undefined, name }, site);

const rowOf = ({ rows }: ImportMembersWorld, userId: number) =>
  rows(core_users).find(({ id }) => id === userId);

afterEach(() => {
  vi.useRealTimers();
});

describe("insertImportedAccount", () => {
  it("stores the account as it was, and tells nobody", async () => {
    const world = createImportMembersWorld();

    const { userId } = await importOne(world, {
      birthday: "1990-02-28",
      email: "Jan.Kowalski+old@GoogleMail.com",
      language: "pl",
      newsletter: true,
      secondaryRoleIds: [ROLE.WRITER, ROLE.MEMBER],
      timeZone: "Europe/Warsaw",
    });

    expect(rowOf(world, userId)).toMatchObject({
      birthday: new Date("1990-02-28T00:00:00.000Z"),
      createdAt: JOINED,
      email: "jankowalski@gmail.com",
      emailVerified: true,
      language: "pl",
      name: "Jan Kowalski",
      nameCode: "Jan-Kowalski",
      newsletter: true,
      password: null,
      roleId: ROLE.READER,
      timeZone: "Europe/Warsaw",
    });
    expect(rowOf(world, userId)?.ipAddress ?? null).toBeNull();
    expect(
      world
        .rows(core_users_secondary_roles)
        .map(row => [row.userId, row.roleId, row.grantId ?? null]),
    ).toEqual([
      [userId, ROLE.WRITER, null],
      [userId, ROLE.MEMBER, null],
    ]);
    expect(world.emitted).toEqual([]);
    expect(world.rows(core_audit_logs)).toEqual([]);
  });

  it("shows its roles to a context that looked before the commit", async () => {
    const world = createImportMembersWorld();
    const member = { id: USER.MEMBER + 1, roleId: ROLE.READER };
    expect(await getUserRoleIds(world.site, member)).toEqual([ROLE.READER]);

    const { afterCommit, userId } = await world.transaction(
      async tx =>
        await insertImportedAccount(
          world.site,
          tx,
          account({ secondaryRoleIds: [ROLE.WRITER] }),
        ),
    );
    afterCommit();

    expect(userId).toBe(member.id);
    expect(await getUserRoleIds(world.site, member)).toEqual([
      ROLE.READER,
      ROLE.WRITER,
    ]);
  });

  it.each<[string, Record<string, unknown>, Partial<AccountImportError>]>([
    [
      "an address somebody has",
      { email: "Member@example.com" },
      { code: "email_taken", field: "email", userIds: [USER.MEMBER] },
    ],
    [
      "a name somebody has",
      { name: "Member" },
      { code: "name_taken", field: "name", userIds: [USER.MEMBER] },
    ],
    [
      "a name with the same name code",
      { name: "Mémber" },
      { code: "name_taken", field: "name", userIds: [USER.MEMBER] },
    ],
    [
      "a name the sign-up form refuses",
      { name: "[Jan]" },
      { code: "invalid", field: "name" },
    ],
    ["no address", { email: "" }, { code: "invalid", field: "email" }],
    [
      "a join date nobody knows",
      { createdAt: undefined },
      { code: "invalid", field: "createdAt" },
    ],
    [
      "a broken join date",
      { createdAt: new Date("never") },
      { code: "invalid", field: "createdAt" },
    ],
    [
      "a join date still to come",
      { createdAt: new Date(Date.now() + 60_000) },
      { code: "invalid", field: "createdAt" },
    ],
    [
      "an unstated confirmation",
      { emailVerified: undefined },
      { code: "invalid", field: "emailVerified" },
    ],
    [
      "a birthday that isn't in the calendar",
      { birthday: "1990-02-30" },
      { code: "invalid", field: "birthday" },
    ],
    [
      "a birthday without a year",
      { birthday: "0000-01-01" },
      { code: "invalid", field: "birthday" },
    ],
    [
      "a time zone that doesn't exist",
      { timeZone: "Mars/Base" },
      { code: "invalid", field: "timeZone" },
    ],
    ["an id", { id: 5 }, { code: "not_allowed", field: "id" }],
    [
      "an address of a computer",
      { ipAddress: "203.0.113.7" },
      { code: "not_allowed", field: "ipAddress" },
    ],
    [
      "an unknown role",
      { secondaryRoleIds: [ROLE.WRITER, 99] },
      { code: "role_unknown", field: "secondaryRoleIds.1", roleIds: [99] },
    ],
    [
      "a role given twice",
      { secondaryRoleIds: [ROLE.WRITER, ROLE.READER] },
      {
        code: "role_repeated",
        field: "secondaryRoleIds.1",
        roleIds: [ROLE.READER],
      },
    ],
    [
      "a language the app doesn't have",
      { language: "xx" },
      { code: "language_unknown", field: "language" },
    ],
    [
      "one its config turns off",
      { language: "de" },
      { code: "language_disabled", field: "language" },
    ],
  ])("refuses %s, and lets the caller go on", async (_, input, refusal) => {
    const world = createImportMembersWorld();
    const users = world.rows(core_users).length;

    await world.transaction(async tx => {
      await expect(
        insertImportedAccount(world.c, tx, account(input)),
      ).rejects.toMatchObject({ name: "AccountImportError", ...refusal });
      await insertImportedAccount(
        world.c,
        tx,
        account({ email: "next@example.com", name: "Next" }),
      );
    });

    expect(world.rows(core_users)).toHaveLength(users + 1);
    expect(world.rows(core_users_secondary_roles)).toEqual([]);
  });

  it.each([
    ["root", ROLE.ROOT],
    ["guest", ROLE.GUEST],
    ["AdminCP", ROLE.ADMIN],
    ["moderator", ROLE.MODERATOR],
  ])("never gives a %s role", async (_, special) => {
    const world = createImportMembersWorld();
    const before = world.snapshot();
    const refusal = { code: "role_not_allowed", roleIds: [special] };

    await expect(importOne(world, { roleId: special })).rejects.toMatchObject({
      ...refusal,
      field: "roleId",
    });
    await expect(
      importOne(world, { secondaryRoleIds: [special] }),
    ).rejects.toMatchObject({ ...refusal, field: "secondaryRoleIds.0" });
    expect(world.snapshot()).toEqual(before);
  });

  it("refuses the database in place of a transaction", async () => {
    const world = createImportMembersWorld();

    await expect(
      insertImportedAccount(world.c, world.memory.db as never, account()),
    ).rejects.toMatchObject({ code: "transaction_required" });
  });

  it("leaves the first account of a site to its administrator", async () => {
    const world = createImportMembersWorld({ users: [] });

    await expect(importOne(world)).rejects.toMatchObject({
      code: "no_administrator",
    });

    const first = await register(world, {
      email: "owner@example.com",
      name: "Owner",
    });
    expect(first.roleId).toBe(ROLE.ROOT);
    await expect(importOne(world)).resolves.toMatchObject({
      userId: expect.any(Number),
    });
  });

  it("counts an administrator by a secondary role", async () => {
    const world = createImportMembersWorld({
      seed: [
        [
          core_users_secondary_roles,
          [{ roleId: ROLE.ROOT, userId: USER.MEMBER }],
        ],
      ],
      users: [
        {
          email: "member@example.com",
          id: USER.MEMBER,
          name: "Member",
          nameCode: "member",
          roleId: ROLE.MEMBER,
        },
      ],
    });

    await expect(importOne(world)).resolves.toMatchObject({
      userId: expect.any(Number),
    });
  });
});

describe("the stored password of an imported account", () => {
  const BCRYPT = `10$${"a".repeat(21)}O${"b".repeat(30)}C`;
  const key = "0".repeat(128);

  it.each([
    ["bcrypt 2a", `$2a$${BCRYPT}`],
    ["bcrypt 2b, cost 11", `$2b$${BCRYPT.replace("10", "11")}`],
    ["bcrypt 2y", `$2y$${BCRYPT}`],
    ["the first scrypt", `${"0".repeat(16)}:${key}`],
  ])("is kept as it is: %s", async (_, hashedPassword) => {
    const world = createImportMembersWorld();

    const { userId } = await importOne(world, { hashedPassword });

    expect(rowOf(world, userId)?.password).toBe(hashedPassword);
  });

  it("may be VitNode's own", async () => {
    const world = createImportMembersWorld();
    const hashedPassword = await new PasswordModel().encryptPassword("Test1!");

    const { userId } = await importOne(world, { hashedPassword });

    expect(rowOf(world, userId)?.password).toBe(hashedPassword);
  });

  it.each([
    ["a cost sign-in refuses", `$2b$${BCRYPT.replace("10", "12")}`],
    ["bcrypt 2x", `$2x$${BCRYPT}`],
    ["argon2", "$argon2id$v=19$m=65536,t=3,p=4$c29tZXNhbHQ$aGFzaA"],
    ["MD5", crypto.createHash("md5").update("secret").digest("hex")],
    ["plain text", "a-plain-secret"],
    ["nothing", ""],
  ])("is refused, and never quoted: %s", async (_, hashedPassword) => {
    const world = createImportMembersWorld();
    const before = world.snapshot();

    const error = (await importOne(world, { hashedPassword }).catch(
      (reason: unknown) => reason,
    )) as AccountImportError;

    expect(error).toMatchObject({
      code: "password_unsupported",
      field: "hashedPassword",
    });
    if (hashedPassword) {
      expect(error.message + JSON.stringify(error)).not.toContain(
        hashedPassword,
      );
    }
    expect(world.snapshot()).toEqual(before);
  });
});

describe("one mailbox under several spellings", () => {
  const stored = (email: string) => ({
    users: [
      {
        email: "root@example.com",
        id: USER.ROOT,
        name: "Root",
        nameCode: "root",
        roleId: ROLE.ROOT,
      },
      {
        email,
        id: USER.MEMBER,
        name: "Member",
        nameCode: "member",
        roleId: ROLE.MEMBER,
      },
    ],
  });

  it.each([
    ["jankowalski@gmail.com", "jan.kowalski+x@googlemail.com"],
    ["jan.kowalski@gmail.com", "jankowalski@gmail.com"],
    ["j.ankowalski+old@googlemail.com", "Jan.Kowalski@gmail.com"],
    ["jan+news@proton.me", "jan@proton.me"],
  ])("%s keeps %s out, on import and on sign-up", async (known, email) => {
    const world = createImportMembersWorld(stored(known));
    const before = world.snapshot();

    await expect(importOne(world, { email })).rejects.toMatchObject({
      code: "email_taken",
      userIds: [USER.MEMBER],
    });
    await expect(
      register(world, { email, name: "Somebody" }),
    ).rejects.toMatchObject({
      message: "Email already exists",
      status: 409,
    });
    expect(world.snapshot()).toEqual(before);
  });

  it.each([
    ["j.an@outlook.com", "jan@outlook.com"],
    ["jan+office@company.example", "jan@company.example"],
    ["jankowalski@gmail.com", "jankowalski@company.example"],
  ])("%s and %s are two people", async (known, email) => {
    const world = createImportMembersWorld(stored(known));

    await expect(importOne(world, { email })).resolves.toBeDefined();
  });

  it.each([
    ["a sign-up", "an import"],
    ["an import", "a sign-up"],
  ])("goes to %s when %s comes at the same moment", async first => {
    const world = createImportMembersWorld();
    const calls = {
      "a sign-up": async () =>
        await register(world, { email: "new@gmail.com", name: "Signed" }),
      "an import": async () =>
        await importOne(world, { email: "n.e.w@gmail.com", name: "Imported" }),
    };
    const [winner, loser] =
      first === "a sign-up"
        ? [calls["a sign-up"], calls["an import"]]
        : [calls["an import"], calls["a sign-up"]];

    const [won, lost] = await Promise.allSettled([winner(), loser()]);

    expect(won.status).toBe("fulfilled");
    expect(lost).toMatchObject({
      reason: first === "a sign-up" ? { code: "email_taken" } : { status: 409 },
    });
    expect(
      world.rows(core_users).filter(({ email }) => email === "new@gmail.com"),
    ).toHaveLength(1);
  });
});

describe("a whole member in one transaction", () => {
  const STEAM = "76561198000000001";
  const importMember = async (
    world: ImportMembersWorld,
    { fail, steam = STEAM }: { fail?: Error; steam?: string } = {},
  ) =>
    await world.transaction(async tx => {
      const role = await insertImportedRole(world.c, tx, {
        name: [
          { languageCode: "en", value: "Veterans" },
          { languageCode: "pl", value: "Weterani" },
        ],
        settings: {
          allowEditOwnContent: false,
          allowReact: false,
          allowUploadFiles: false,
        },
      });
      const { userId } = await insertImportedAccount(
        world.c,
        tx,
        account({ secondaryRoleIds: [role.roleId] }),
      );
      await linkImportedIdentity(world.c, tx, {
        providerAccountId: steam,
        providerId: "steam",
        userId,
      });
      await insertAccountHold(tx, {
        actor: { type: "system" },
        reason: "identity_review",
        userId,
      });
      await applySystemAccountSanction(tx, {
        reason: "Imported",
        endsAt: null,
        requestKey: "member:42",
        type: "posting_restriction",
        userId,
      });
      await tx
        .insert(archive_members)
        .values({ sourceId: "member:42", targetId: userId });
      if (fail) throw fail;

      return { roleId: role.roleId, userId };
    });

  it("is stored with its role, connection, hold, restriction and mapping", async () => {
    const world = createImportMembersWorld();

    const { roleId, userId } = await importMember(world);

    expect(rowOf(world, userId)).toMatchObject({
      createdAt: JOINED,
      roleId: ROLE.READER,
    });
    const belongs = { userId };
    expect(world.rows(core_users_secondary_roles)).toMatchObject([
      { ...belongs, roleId },
    ]);
    expect(world.rows(core_users_sso)).toMatchObject([
      { ...belongs, providerAccountId: STEAM, providerId: "steam" },
    ]);
    expect(world.rows(core_user_account_holds)).toMatchObject([belongs]);
    expect(world.rows(core_moderation_sanctions)).toMatchObject([
      { ...belongs, type: "posting_restriction" },
    ]);
    expect(world.rows(archive_members)).toEqual([
      { sourceId: "member:42", targetId: userId },
    ]);
    expect(world.emitted).toEqual([]);
  });

  it.each([
    ["the last step fails", {}, { fail: new Error("the host failed") }],
    [
      "somebody has the connection",
      { providerAccountId: STEAM, providerId: "steam", userId: USER.MEMBER },
      {},
    ],
  ])("leaves nothing when %s", async (_, connection, options) => {
    const world = createImportMembersWorld({
      seed: [
        [
          core_users_sso,
          "userId" in connection ? [{ createdAt: JOINED, ...connection }] : [],
        ],
      ],
    });
    const before = world.snapshot();

    await expect(importMember(world, options)).rejects.toThrow();

    expect(world.snapshot()).toEqual(before);
    expect(world.rows(core_user_account_holds)).toEqual([]);
    expect(world.rows(core_moderation_sanctions)).toEqual([]);
  });
});

it("passes another database failure on, without the row but with its code", async () => {
  const world = createImportMembersWorld();
  const before = world.snapshot();
  const hashedPassword = await new PasswordModel().encryptPassword("Test1!");
  const cause = Object.assign(new Error("deadlock detected"), {
    code: "40P01",
    constraint: "some_constraint",
    detail: `Failing row contains (jan@example.com, ${hashedPassword}).`,
  });
  const failure = new DrizzleQueryError(
    'insert into "core_users"',
    ["jan@example.com", hashedPassword],
    cause,
  );

  const error = await world
    .transaction(
      async tx =>
        await insertImportedAccount(
          world.c,
          failingInsert(tx, core_users, failure),
          account({ hashedPassword }),
        ),
    )
    .catch((reason: unknown) => reason as Error);

  expect(error).toBeInstanceOf(Error);
  expect([pgErrorCode(error), pgConstraintName(error)]).toEqual([
    "40P01",
    "some_constraint",
  ]);
  const { cause: kept, message, stack } = error as Error;
  expect(kept).toBeUndefined();
  for (const secret of [hashedPassword, "jan@example.com"]) {
    expect(`${message}${stack}${JSON.stringify(error)}`).not.toContain(secret);
  }
  expect(world.snapshot()).toEqual(before);
});

describe("insertImportedAccounts", () => {
  const other = (overrides: Partial<ImportedAccount> = {}) =>
    account({ email: "other@example.com", name: "Other", ...overrides });

  it("maps IDs to the original order and keeps secondary roles", async () => {
    const world = createImportMembersWorld();
    const [first, second] = await world.transaction(
      async tx =>
        await insertImportedAccounts(world.c, tx, [
          other({ secondaryRoleIds: [ROLE.WRITER] }),
          account({ email: "Jan.Kowalski+old@GoogleMail.com" }),
        ]),
    );
    first.afterCommit();
    second.afterCommit();
    expect(rowOf(world, first.userId)?.name).toBe("Other");
    expect(rowOf(world, second.userId)?.email).toBe("jankowalski@gmail.com");
    expect(world.rows(core_users_secondary_roles)).toContainEqual(
      expect.objectContaining({ roleId: ROLE.WRITER, userId: first.userId }),
    );
  });

  it("refuses a staff role or a taken address before inserting", async () => {
    const world = createImportMembersWorld();
    const before = world.rows(core_users);
    await world.transaction(async tx => {
      const run = async (last: ImportedAccount) =>
        await insertImportedAccounts(world.c, tx, [account(), last]);

      await expect(run(other({ roleId: ROLE.ADMIN }))).rejects.toMatchObject({
        code: "role_not_allowed",
      });
      await expect(
        run(other({ email: "member@example.com" })),
      ).rejects.toMatchObject({ code: "email_taken" });
      await expect(
        insertImportedAccounts(world.c, tx, [
          account({ email: "jan.k@gmail.com" }),
          other({ email: "jank+two@googlemail.com" }),
        ]),
      ).rejects.toMatchObject({ code: "invalid" });
    });
    expect(world.rows(core_users)).toEqual(before);
  });
});
