import type { Context } from "hono";

import { OpenAPIHono } from "@hono/zod-openapi";
import { describe, expect, it } from "vitest";

import { createTestCache } from "@/tests/cache";
import {
  grantStaffPermissions,
  ROOT_STAFF_PERMISSIONS,
} from "@/tests/staff-permissions";

import { sessionAdminRoute } from "./session.route";

const EXPIRES_AT = new Date("2026-09-29T12:00:00.000Z");
const ABSOLUTE_AT = new Date("2026-09-29T18:00:00.000Z");

const readSession = async ({
  cookieDomain,
  freshUntil = null,
  permissions = ROOT_STAFF_PERMISSIONS,
}: {
  cookieDomain: string | undefined;
  freshUntil?: Date | null;
  permissions?: Parameters<typeof grantStaffPermissions>[1]["permissions"];
}) => {
  const cache = createTestCache();
  await grantStaffPermissions(cache, {
    permissions,
    userId: 7,
  });
  const app = new OpenAPIHono();

  app.use("*", async (c, next) => {
    c.set("admin", {
      user: { id: 7, roleId: 1 },
    } as unknown as Context["var"]["admin"]);
    c.set("adminSession", {
      absoluteExpiresAt: ABSOLUTE_AT,
      deviceId: 3,
      expiresAt: EXPIRES_AT,
      freshUntil,
      id: 41,
    });
    c.set("adminSessionExpiresAt", EXPIRES_AT);
    c.set("cache", cache);
    c.set("core", {
      authorization: { cookieDomain },
    } as unknown as Context["var"]["core"]);
    await next();
  });
  app.openapi(sessionAdminRoute.route, sessionAdminRoute.handler);

  const response = await app.request("/session");

  return {
    body: (await response.json()) as Record<string, unknown> & {
      absoluteExpiresAt: string;
      expiresAt: string;
      recentAuthUntil: null | string;
      signOutWhenTabsClose: boolean;
    },
    status: response.status,
  };
};

describe("admin session", () => {
  it("reports when it expires", async () => {
    const { body, status } = await readSession({ cookieDomain: undefined });

    expect(status).toBe(200);
    expect(body.expiresAt).toBe(EXPIRES_AT.toISOString());
    expect(body.absoluteExpiresAt).toBe(ABSOLUTE_AT.toISOString());
  });

  it("says until when sensitive changes need no confirmation", async () => {
    const soon = new Date(Date.now() + 60_000);

    expect(
      (await readSession({ cookieDomain: undefined, freshUntil: soon })).body
        .recentAuthUntil,
    ).toBe(soon.toISOString());
    expect(
      (
        await readSession({
          cookieDomain: undefined,
          freshUntil: new Date(Date.now() - 1),
        })
      ).body.recentAuthUntil,
    ).toBeNull();
  });

  it("never sends the session row, token or device", async () => {
    const { body } = await readSession({ cookieDomain: undefined });

    expect(Object.keys(body).sort()).toEqual([
      "absoluteExpiresAt",
      "expiresAt",
      "permissions",
      "recentAuthUntil",
      "signOutWhenTabsClose",
      "user",
      "vitnode_version",
    ]);
  });

  it("answers an administrator with no permissions at all", async () => {
    const { body, status } = await readSession({
      cookieDomain: undefined,
      permissions: [],
    });

    expect(status).toBe(200);
    expect(body.permissions).toMatchObject({ permissions: [], root: false });
  });

  it("ends with the last AdminCP tab when its cookie is host-only", async () => {
    const { body } = await readSession({ cookieDomain: undefined });

    expect(body.signOutWhenTabsClose).toBe(true);
  });

  it("outlives closed tabs when its cookie is shared across subdomains", async () => {
    const { body } = await readSession({ cookieDomain: ".example.com" });

    expect(body.signOutWhenTabsClose).toBe(false);
  });
});
