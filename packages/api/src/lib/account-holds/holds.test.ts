import type { Context } from "hono";

import { afterEach, describe, expect, it, vi } from "vitest";

import { core_users_deletions } from "@/database/account-deletions";
import { core_user_account_holds } from "@/database/account-holds";
import { core_audit_logs } from "@/database/audit";
import { core_mfa_challenges, core_users_mfa } from "@/database/mfa";
import {
  core_users_passkey_challenges,
  core_users_passkeys,
} from "@/database/passkeys";
import { core_roles } from "@/database/roles";
import {
  core_users,
  core_users_confirm_emails,
  core_users_forgot_password,
  core_users_secondary_roles,
  core_users_sso,
  core_users_sso_operations,
} from "@/database/users";
import { core_moderation_sanctions } from "@/database/warnings";
import { SessionModel } from "@/models/session";
import { SessionAdminModel } from "@/models/session-admin";
import {
  createSessionWorld,
  fakeSession,
  SESSION_AUTHORIZATION,
} from "@/tests/sessions";

import type { PlaceAccountHoldInput } from "./holds";

import { bindAuthProof, isAccountHeld } from "./auth-state";
import {
  AccountHoldError,
  findHeldUserIds,
  listAccountHolds,
  placeAccountHold,
  releaseAccountHold,
} from "./holds";

const TARGET = 7;
const BYSTANDER = 8;
const STAFF = 9;
const ROOT_ROLE = 1;
const HOUR = 60 * 60_000;
const NOTE = "Asked by phone, passport pending";

const onLaptop = fakeSession(TARGET, { id: 1, publicId: "laptop" });
const onPhone = fakeSession(TARGET, { id: 2, publicId: "phone" });
const bystander = fakeSession(BYSTANDER, { id: 3, publicId: "tablet" });
const staff = fakeSession(STAFF, { id: 4, publicId: "office" });
const everyone = [onLaptop, onPhone, bystander, staff];

const by = { type: "staff", userId: STAFF } as const;

/** One row in every table for the target and for a bystander. */
const ofBoth = (row: object) =>
  [TARGET, BYSTANDER].map((userId, id) => ({ ...row, id, userId }));

const setup = async ({
  tables = [],
  users,
}: Pick<Parameters<typeof createSessionWorld>[0], "users"> & {
  tables?: NonNullable<Parameters<typeof createSessionWorld>[0]["extraTables"]>;
} = {}) => {
  const world = await createSessionWorld({
    extraTables: [
      [
        core_roles,
        [
          { id: ROOT_ROLE, root: true },
          { id: 2, root: false },
        ],
      ],
      ...tables,
    ],
    sessions: everyone,
    users: Object.fromEntries(
      [TARGET, BYSTANDER, STAFF].map(id => [
        id,
        { authRevision: 0, ...users?.[id] },
      ]),
    ),
  });

  let task: ((c: Context) => Promise<void>) | undefined;
  world.app.post("/run", async c => {
    await task?.(c);

    return c.body(null, 204);
  });
  /** Runs `work` in a request of its own, as a route would. */
  const run = async <T>(work: (c: Context) => Promise<T>) => {
    const outcome = Promise.withResolvers<T>();
    task = async c => {
      await work(c).then(outcome.resolve, outcome.reject);
    };
    const response = await world.app.request("/run", { method: "POST" });

    return { cookies: response.headers.getSetCookie(), outcome };
  };
  const inRequest = async <T>(work: (c: Context) => Promise<T>) =>
    await (
      await run(work)
    ).outcome.promise;

  return {
    ...world,
    inRequest,
    run,
    place: async (input: Partial<PlaceAccountHoldInput> = {}) =>
      await inRequest(async c =>
        placeAccountHold(c, {
          actor: by,
          reason: "security",
          userId: TARGET,
          ...input,
        }),
      ),
    release: async (holdId: number, userId = TARGET) => {
      await inRequest(async c =>
        releaseAccountHold(c, { actor: by, holdId, userId }),
      );
    },
    signIn: async (kind: "admin" | "user" = "user") => {
      const { cookies, outcome } = await run(async c => {
        const session =
          kind === "admin" ? new SessionAdminModel(c) : new SessionModel(c);
        await session.createSessionByUserId(TARGET);
      });
      const status = await outcome.promise.then(
        () => 201,
        (error: unknown) => (error as { status: number }).status,
      );

      return {
        sessionCookies: cookies.filter(
          cookie =>
            !cookie.startsWith(`${SESSION_AUTHORIZATION.deviceCookieName}=`),
        ).length,
        status,
      };
    },
  };
};

type World = Awaited<ReturnType<typeof setup>>;

const refusal = async (attempt: Promise<unknown>) =>
  await attempt.then(
    () => "allowed",
    (error: unknown) => {
      if (!(error instanceof AccountHoldError)) throw error;

      return error.code;
    },
  );

const SIGNED_IN = { sessionCookies: 1, status: 201 };
const REFUSED = { sessionCookies: 0, status: 403 };

afterEach(() => {
  vi.useRealTimers();
});

/**
 * PostgreSQL serialises these with locks the memory database does not have:
 * placing and releasing take the holds advisory lock, then the account row, and
 * only then delete challenges and sessions. A sign-in locks the same account
 * row before it writes a session. If the sign-in commits first, the hold
 * deletes its session; if the hold commits first, the sign-in finds it, or the
 * raised revision once it is over.
 */
describe("the life of a hold", () => {
  it("keeps the account closed until its last reason is released", async () => {
    const world = await setup();
    const security = await world.place();
    const review = await world.place({ reason: "identity_review" });

    await world.release(security.id);
    expect(await world.signIn()).toEqual(REFUSED);
    expect(await world.signIn("admin")).toEqual(REFUSED);

    await world.release(review.id);
    expect(await world.signIn()).toEqual(SIGNED_IN);
    expect(await world.signIn("admin")).toEqual(SIGNED_IN);
    expect(await world.probe(onLaptop)).toEqual({ admin: 401, user: 401 });
  });

  it("refuses a second hold for the same reason, and a second release", async () => {
    const world = await setup();
    const { id } = await world.place();

    expect(await refusal(world.place())).toBe("already_held");
    expect(await refusal(world.release(id, BYSTANDER))).toBe("not_found");
    await world.release(id);
    expect(await refusal(world.release(id))).toBe("not_active");

    // One entry for each change that happened, none for the refusals.
    expect(world.rows(core_audit_logs).map(({ action }) => action)).toEqual([
      "user.hold_placed",
      "user.hold_released",
    ]);
    expect(await refusal(world.place())).toBe("allowed");
  });

  it("ends by its date and makes room for a new one", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const world = await setup();
    const { id } = await world.place({
      expiresAt: new Date(Date.now() + HOUR),
    });

    vi.setSystemTime(Date.now() + HOUR - 1);
    expect(await world.signIn()).toEqual(REFUSED);

    vi.setSystemTime(Date.now() + 1);
    expect(await world.signIn()).toEqual(SIGNED_IN);
    expect(await refusal(world.release(id))).toBe("not_active");
    expect(await refusal(world.place())).toBe("allowed");
    const { active, history } = await world.inRequest(async c =>
      listAccountHolds(c, TARGET),
    );
    expect(active).toHaveLength(1);
    expect(history.map(hold => hold.id)).toEqual([id]);
  });

  it.each<[string, () => Partial<PlaceAccountHoldInput>]>([
    [
      "identity_review",
      () => ({
        expiresAt: new Date(Date.now() + HOUR),
        reason: "identity_review",
      }),
    ],
    ["a date that passed", () => ({ expiresAt: new Date(Date.now() - 1) })],
  ])("takes no end date for %s", async (_, input) => {
    const world = await setup();

    expect(await refusal(world.place(input()))).toBe("invalid_expiry");
    expect(world.rows(core_user_account_holds)).toEqual([]);
    expect(await world.probe(onLaptop)).toEqual({ admin: 200, user: 200 });
  });

  it("keeps the note out of the audit log and the events", async () => {
    const world = await setup();

    await world.place({ note: NOTE });

    expect(JSON.stringify(world.rows(core_audit_logs))).not.toContain(NOTE);
    expect(world.emit).toHaveBeenCalled();
    expect(JSON.stringify(world.emit.mock.calls)).not.toContain(NOTE);
  });
});

describe("what a hold does to the account", () => {
  it.each([
    ["a cold", false],
    ["a warm", true],
  ])("ends both kinds of session with %s cache", async (_, warm) => {
    const world = await setup();
    if (warm) {
      for (const session of everyone) await world.probe(session);
      expect(await world.isCached(onPhone)).toEqual({
        admin: true,
        user: true,
      });
    }

    await world.place();

    for (const session of [onLaptop, onPhone]) {
      expect(await world.probe(session)).toEqual({ admin: 401, user: 401 });
      expect(world.rowsFor(session)).toEqual({ admin: 0, user: 0 });
      expect(await world.isCached(session)).toEqual({
        admin: false,
        user: false,
      });
    }
    expect(await world.probe(bystander)).toEqual({ admin: 200, user: 200 });
  });

  it("wins over a cached session that nobody cleaned up", async () => {
    const world = await setup();
    await world.probe(onLaptop);

    await world.db.insert(core_user_account_holds).values({
      reason: "security",
      source: "system",
      userId: TARGET,
    });

    expect(await world.isCached(onLaptop)).toEqual({ admin: true, user: true });
    expect(await world.probe(onLaptop)).toEqual({ admin: 401, user: 401 });
  });

  it("cancels what the member had started and keeps what they own", async () => {
    const owned = [core_users_mfa, core_users_passkeys, core_users_sso];
    const started = [
      core_mfa_challenges,
      core_users_confirm_emails,
      core_users_forgot_password,
      core_users_passkey_challenges,
      core_users_sso_operations,
    ];
    const world = await setup({
      tables: [...owned, ...started].map(table => [table, ofBoth({})]),
      users: { [TARGET]: { password: "stored" } },
    });
    const before = owned.map(table => world.rows(table));

    await world.place();

    expect(owned.map(table => world.rows(table))).toEqual(before);
    expect(
      world.rows(core_users).find(({ id }) => id === TARGET)?.password,
    ).toBe("stored");
    for (const table of started) {
      expect(world.rows(table).map(({ userId }) => userId)).toEqual([
        BYSTANDER,
      ]);
    }
  });

  it.each<[string, (startedAt: Date) => Parameters<typeof bindAuthProof>[2]]>([
    ["with a known member", () => ({ revision: 0 })],
    ["before the member was known", startedAt => ({ issuedAt: startedAt })],
  ])(
    "refuses a sign-in that began %s before a hold that is over",
    async (_, proof) => {
      vi.useFakeTimers({ toFake: ["Date"] });
      const world = await setup();
      const startedAt = new Date();
      vi.setSystemTime(Date.now() + 1000);
      const { id } = await world.place();
      vi.setSystemTime(Date.now() + 1000);
      await world.release(id);
      vi.setSystemTime(Date.now() + 1000);

      const stale = world.inRequest(async c => {
        bindAuthProof(c, TARGET, proof(startedAt));
        await new SessionModel(c).createSessionByUserId(TARGET);
      });

      await expect(stale).rejects.toMatchObject({ status: 403 });
      expect(await world.signIn()).toEqual(SIGNED_IN);
    },
  );

  it("is found for many members in one read", async () => {
    const world = await setup();
    await world.place();
    await world.place({ reason: "administrative" });
    const read = vi.spyOn(world.db, "selectDistinct");

    const held = await world.inRequest(async c =>
      findHeldUserIds(c, [TARGET, BYSTANDER, STAFF]),
    );

    expect(held).toEqual(new Set([TARGET]));
    expect(read).toHaveBeenCalledOnce();
  });
});

describe("who may not be held, and by whom", () => {
  it("refuses the staff member's own account and one on hold themselves", async () => {
    const world = await setup();
    const { id } = await world.place();

    expect(await refusal(world.place({ userId: STAFF }))).toBe("self");
    await world.place({ actor: { type: "system" }, userId: STAFF });
    expect(await refusal(world.place({ reason: "administrative" }))).toBe(
      "actor_held",
    );
    expect(await refusal(world.release(id))).toBe("actor_held");
    expect(await refusal(world.place({ userId: 404 }))).toBe("user_not_found");
  });

  const OTHER_ROOT = {
    [BYSTANDER]: { roleId: ROOT_ROLE },
    [TARGET]: { roleId: ROOT_ROLE },
  };

  it.each<[string, Parameters<typeof setup>[0], ((w: World) => unknown)?]>([
    [
      "is the only one",
      { users: { [TARGET]: { roleId: ROOT_ROLE } } },
      undefined,
    ],
    [
      "is root through a secondary role",
      {
        tables: [
          [core_users_secondary_roles, [{ roleId: ROOT_ROLE, userId: TARGET }]],
        ],
      },
      undefined,
    ],
    [
      "has a colleague on hold",
      { users: OTHER_ROOT },
      async world => world.place({ userId: BYSTANDER }),
    ],
    [
      "has a suspended colleague",
      {
        tables: [
          [
            core_moderation_sanctions,
            [
              {
                endsAt: null,
                revokedAt: null,
                startsAt: new Date(0),
                type: "suspension",
                userId: BYSTANDER,
              },
            ],
          ],
        ],
        users: OTHER_ROOT,
      },
    ],
    [
      "has a colleague who is leaving",
      {
        tables: [
          [core_users_deletions, [{ status: "pending", userId: BYSTANDER }]],
        ],
        users: OTHER_ROOT,
      },
    ],
  ])("protects the last usable root, who %s", async (_, options, prepare) => {
    const world = await setup(options);
    await prepare?.(world);

    expect(await refusal(world.place())).toBe("last_root");
    expect(
      await world.inRequest(async c => isAccountHeld(c.get("db"), TARGET)),
    ).toBe(false);
    expect(await world.probe(onLaptop)).toEqual({ admin: 200, user: 200 });
  });

  it("lets a root be held while another can sign in", async () => {
    const world = await setup({ users: OTHER_ROOT });

    expect(await refusal(world.place())).toBe("allowed");
  });
});
