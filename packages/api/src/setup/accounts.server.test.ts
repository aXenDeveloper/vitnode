import { describe, expect, it } from "vitest";

import type { SetupPlan } from "./file";

import { SetupAccounts } from "./accounts.server";
import { SetupLedger } from "./ledger.server";
import { SetupReport } from "./report";

const page = (edges: unknown[]) => ({
  edges,
  pageInfo: { endCursor: null, hasNextPage: false },
});

const role = (id: number, name: string, flags: object = {}) => ({
  default: false,
  guest: false,
  id,
  name: [{ name }],
  root: false,
  ...flags,
});

const ROLES = [
  role(1, "Guest", { guest: true }),
  role(2, "Member", { default: true }),
  role(3, "Moderator"),
  role(4, "Administrator", { root: true }),
  role(5, "Support"),
  role(6, "Helper"),
];

/** An API that knows the roles above and keeps every request it gets. */
const setup = (
  moderators: SetupPlan["moderators"],
  ledger = new SetupLedger([], async () => Promise.resolve()),
  wraithEmail = "wraith@example.com",
) => {
  const requests: { body: unknown; path: string }[] = [];
  const answers: Record<string, unknown> = {
    "GET /admin/roles/list": page(ROLES),
    "GET /admin/session": { user: { id: 1 } },
    "GET /admin/staff/admins": page([
      { id: 1, protected: true, role: { id: 4 }, unrestricted: true },
      { id: 2, protected: false, role: { id: 5 }, unrestricted: false },
    ]),
    "GET /admin/staff/entry/moderator/8": {
      permissions: [{ module: "topic", permission: "can_close", plugin: "f" }],
    },
    "GET /admin/staff/moderators": page([
      { id: 7, protected: true, role: { id: 3 }, unrestricted: true },
      { id: 8, protected: false, role: { id: 6 }, unrestricted: false },
    ]),
    "GET /admin/users/list": page([
      {
        email: wraithEmail,
        id: 9,
        name: "Wraith",
        roleId: 5,
        secondaryRoles: [{ id: 12 }],
      },
    ]),
  };
  const api = {
    fetch: async (request: Request) => {
      const path = new URL(request.url).pathname.replace(
        "/api/@vitnode/core",
        "",
      );
      const key = `${request.method} ${path}`;
      if (request.method !== "GET") {
        requests.push({ body: await request.json(), path: key });
      }

      return Response.json(answers[key] ?? { id: 20 });
    },
    settle: async () => Promise.resolve(),
  };
  const report = new SetupReport();
  const accounts = new SetupAccounts({
    api,
    label: "site.yaml",
    ledger,
    plan: {
      admin: { email: "a@site.test", name: "Ada", password: "k3x9-p2mv" },
      members: [
        { email: "wraith@example.com", emailGiven: false, name: "Wraith" },
      ],
      moderators,
      names: {},
      notes: [],
      reactions: [],
      sections: [],
    },
    report,
  });

  return { accounts, ledger, report, requests };
};

describe("SetupAccounts", () => {
  it.each([
    ["Administrator", "opens the AdminCP"],
    ["Support", "opens the AdminCP"],
    ["Member", "every member has this role"],
    ["Guest", "every visitor has this role"],
  ])("never hands out %s as a moderator role", async (name, message) => {
    const { accounts } = setup([{ members: [], name, permissions: "all" }]);

    await expect(accounts.checkModerators()).rejects.toThrow(message);
  });

  it("refuses to narrow the built-in moderator role", async () => {
    const { accounts } = setup([
      { members: [], name: "moderator", permissions: [] },
    ]);

    await expect(accounts.checkModerators()).rejects.toThrow("can:");
  });

  it("signs up only on a site without members", async () => {
    const { accounts, requests } = setup([]);
    await accounts.openAdmin({ newSite: false });

    expect(requests.map(({ path }) => path)).toEqual(["POST /users/sign_in"]);
  });

  it("adds what a role and a member lack, and keeps what they have", async () => {
    const pin = { module: "topic", permission: "can_pin", plugin: "f" };
    const { accounts, report, requests } = setup([
      { members: ["Wraith"], name: "Helper", permissions: [pin] },
    ]);
    await accounts.openMembers();
    await accounts.writeModerators("en");

    expect(requests).toEqual([
      {
        body: {
          permissions: [
            { module: "topic", permission: "can_close", plugin: "f" },
            pin,
          ],
          unrestricted: false,
        },
        path: "PATCH /admin/staff/entry/moderator/8",
      },
      {
        body: { secondaryRoleIds: [12, 6] },
        path: "PATCH /admin/users/9",
      },
    ]);
    expect(report.notes).toEqual([
      "Helper: can now also topic.pin",
      "Helper: added Wraith",
    ]);
  });

  it("does not give back what staff took away since the last run", async () => {
    const pin = { module: "topic", permission: "can_pin", plugin: "f" };
    const plan: SetupPlan["moderators"] = [
      { members: ["Wraith"], name: "Helper", permissions: [pin] },
    ];
    const first = setup(plan);
    await first.accounts.openMembers();
    await first.accounts.writeModerators("en");

    // The same answers again: the role lacks the permission and the member.
    const second = setup(plan, first.ledger);
    await second.accounts.openMembers();
    await second.accounts.writeModerators("en");

    expect(second.requests).toEqual([]);
  });

  it("does not widen a restricted role that the file leaves open", async () => {
    const { accounts, requests } = setup([
      { members: [], name: "Helper", permissions: "all" },
    ]);
    await accounts.writeModerators("en");

    expect(requests).toEqual([]);
  });

  it("gives no role to somebody who only registered the name", async () => {
    const { accounts, requests } = setup(
      [{ members: ["Wraith"], name: "Helper", permissions: [] }],
      undefined,
      "stranger@example.com",
    );

    await expect(accounts.openMembers()).rejects.toThrow("their address");
    expect(requests).toEqual([]);
  });
});
