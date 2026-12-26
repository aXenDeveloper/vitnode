import type { Table } from "drizzle-orm";
import type { Context } from "hono";

import { OpenAPIHono } from "@hono/zod-openapi";
import { VitNodeAPI } from "@vitnode/api/config";
import { core_admin_permissions } from "@vitnode/api/database/admins";
import { core_languages } from "@vitnode/api/database/languages";
import { core_moderators_permissions } from "@vitnode/api/database/moderators";
import { core_roles } from "@vitnode/api/database/roles";
import {
  core_users,
  core_users_secondary_roles,
} from "@vitnode/api/database/users";
import { SessionModel } from "@vitnode/api/models/session";
import { SessionAdminModel } from "@vitnode/api/models/session-admin";
import { buildApiConfig } from "@vitnode/api/vitnode.config";
import { expect, it, vi } from "vitest";

import { invitationsApiPlugin } from "@/config.api";
import { invitation_claims, invitation_links } from "@/database/invitations";
import { manifest } from "@/manifest.gen";

import {
  issueToken,
  bindAddress,
  matchesRecipient,
  statusOf,
  invitationInput,
} from "./policy";

const source = new URL(
  "../../../../packages/api/src/tests/memory-db.ts",
  import.meta.url,
).href;
const { createMemoryDb } = (await import(source)) as {
  createMemoryDb: (seed: [Table, object[]][]) => {
    db: Context["var"]["db"];
    rows: (table: Table) => Record<string, unknown>[];
  };
};
const setup = (outbox?: string[]) => {
  const { db, rows } = createMemoryDb([
    [core_languages, [{ id: 1, code: "en", name: "English", default: true }]],
    [
      core_roles,
      [1, 2, 3, 7, 8].map(id => ({
        id,
        default: id === 1,
        guest: id === 2,
        root: id === 3,
        protected: id === 3,
      })),
    ],
    [
      core_users,
      [11, 12, 13, 14, 15].map(id => ({
        id,
        email: String(id) + "@example.com",
        name: "Member " + String(id),
        nameCode: "member-" + String(id),
        language: "en",
        avatarColor: "010101",
        emailVerified: true,
        roleId: id === 11 ? 3 : 1,
      })),
    ],
    [
      core_admin_permissions,
      [{ id: 10, userId: 14, permissions: [], unrestricted: false }],
    ],
    [
      core_moderators_permissions,
      [{ id: 20, roleId: 8, permissions: [], unrestricted: false }],
    ],
  ]);
  const events: string[] = [];
  const config = buildApiConfig({
    dbProvider: db,
    email: outbox
      ? {
          adapter: {
            sendEmail: async ({ html }) => {
              outbox.push(html);
              return await Promise.resolve({ id: "test" });
            },
          },
        }
      : undefined,
    metadata: { title: "Invitations" },
    plugins: [invitationsApiPlugin({ grantableRoleIds: [1, 2, 3, 7, 8] })],
    events: {
      adapter: {
        name: "spy",
        publish: async (_c, { eventId, name }) => {
          events.push(name);
          return await Promise.resolve({
            delivered: 0,
            eventId,
            failures: [],
            status: "delivered" as const,
          });
        },
      },
    },
  });
  const app = new OpenAPIHono().basePath("/api");
  VitNodeAPI({ app, vitNodeApiConfig: config });
  app.get("/test/sign-in/:id", async c => {
    const id = Number(c.req.param("id"));
    if (id === 11 || id === 14)
      await new SessionAdminModel(c as never).createSessionByUserId(id);
    else await new SessionModel(c as never).createSessionByUserId(id);
    return c.body(null, 204);
  });
  const sessions = new Map<number, string>();
  const request = async (
    id: number,
    path: string,
    method: string,
    body?: object,
  ) => {
    const origin = "http://localhost:3000";
    if (id && !sessions.has(id)) {
      const login = await app.request(
        origin + "/api/test/sign-in/" + String(id),
        { headers: { origin } },
      );
      expect(login.status).toBe(204);
      sessions.set(
        id,
        login.headers
          .getSetCookie()
          .map(item => item.split(";")[0])
          .join("; "),
      );
    }
    return await app.request(origin + "/api/" + manifest.id + path, {
      method,
      headers: {
        origin,
        cookie: sessions.get(id) ?? "",
        ...(body ? { "content-type": "application/json" } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  };
  const create = async (roleId: number | null = null, maxUses = 1) => {
    const response = await request(11, "/admin/links", "POST", {
      roleId,
      maxUses,
      days: 2,
    });
    expect(response.status).toBe(201);
    return (await response.json()) as { id: number; token: string };
  };
  const claim = async (id: number, token: string) =>
    (await request(id, "/invitations/accept", "POST", { token })).status;
  return { db, request, rows, events, claim, create };
};

it("accepts once per member and refuses further claims on a full or revoked link", async () => {
  const { request, rows, events, claim, create } = setup();
  const link = await create(null, 2);
  expect(JSON.stringify(rows(invitation_links))).not.toContain(link.token);
  expect(await claim(0, link.token)).toBe(401);
  expect(await claim(12, link.token)).toBe(200);
  expect(await claim(12, link.token)).toBe(200);
  expect(await claim(13, link.token)).toBe(200);
  expect(await claim(15, link.token)).toBe(404);
  expect(rows(invitation_claims)).toHaveLength(2);
  expect(events.filter(name => name === "invitation.accepted")).toHaveLength(2);
  const next = await create();
  expect(
    (await request(11, "/admin/links/" + String(next.id), "DELETE")).status,
  ).toBe(200);
  expect(await claim(12, next.token)).toBe(404);
  const listing = await request(11, "/admin/links", "GET");
  expect(listing.status).toBe(200);
  const text = await listing.text();
  expect(text).not.toContain("token");
  expect(text).toContain('"revoked"');
  expect(text).toContain('"full"');
});
it("requires the plugin permission for each admin operation", async () => {
  const { request, rows } = setup();
  for (const [method, path, body] of [
    ["GET", "/admin/links", undefined],
    ["POST", "/admin/links", { days: 1, maxUses: 1, roleId: null }],
    ["DELETE", "/admin/links/1", undefined],
  ] as const) {
    expect((await request(14, path, method, body)).status).toBe(403);
  }
  expect(rows(invitation_links)).toHaveLength(0);
});
it("never grants staff, guest, protected, default or unlisted roles", async () => {
  const { db, request, rows, claim, create } = setup();
  for (const roleId of [1, 2, 3, 8, 90]) {
    expect(
      (
        await request(11, "/admin/links", "POST", {
          days: 1,
          maxUses: 1,
          roleId,
        })
      ).status,
    ).toBe(403);
  }
  const link = await create(7, 2);
  expect(await claim(12, link.token)).toBe(200);
  expect(rows(core_users_secondary_roles)).toMatchObject([
    { userId: 12, roleId: 7 },
  ]);
  await db
    .insert(core_moderators_permissions)
    .values({ roleId: 7, id: 21, permissions: [] });
  expect(await claim(13, link.token)).toBe(403);
  expect(rows(invitation_links)[0]?.uses).toBe(1);
});
it("binds a single-use invitation to a verified address and a specific secret", () => {
  const token = issueToken();
  const member = { email: "Member@example.com", emailVerified: true };
  const hash = bindAddress(token, "member@example.com");
  expect(matchesRecipient(token, hash, member, true)).toBe(true);
  expect(matchesRecipient(token, hash, member, false)).toBe(false);
  expect(
    matchesRecipient(token, hash, { ...member, emailVerified: false }, true),
  ).toBe(false);
  expect(
    matchesRecipient(
      token,
      hash,
      { ...member, email: "other@example.com" },
      true,
    ),
  ).toBe(false);
  expect(matchesRecipient(issueToken(), hash, member, true)).toBe(false);
  expect(
    invitationInput.safeParse({
      email: member.email,
      days: 7,
      maxUses: 2,
      roleId: null,
    }).success,
  ).toBe(false);
});
it("expires at the boundary, even with seats left", () => {
  const now = new Date();
  expect(
    statusOf({ expiresAt: now, revokedAt: null, uses: 0, maxUses: 3 }, now),
  ).toBe("expired");
});

it("delivers an email secret only to the intended inbox and refuses a different account", async () => {
  vi.stubEnv("VITNODE_EMAIL_QUEUE_KEY", undefined);
  try {
    const outbox: string[] = [];
    const { request, claim } = setup(outbox);
    const response = await request(11, "/admin/links", "POST", {
      roleId: null,
      days: 2,
      maxUses: 1,
      email: "12@example.com",
    });
    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({ token: null });
    expect(outbox).toHaveLength(1);
    const token = (/invite#([\w-]{43})/.exec(outbox[0]))?.[1];
    if (!token) throw new Error("Missing invitation link");
    expect(await claim(13, token)).toBe(404);
    expect(await claim(12, token)).toBe(200);
  } finally {
    vi.unstubAllEnvs();
  }
});
