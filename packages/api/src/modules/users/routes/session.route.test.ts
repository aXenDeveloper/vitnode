import type { Context } from "hono";

import { OpenAPIHono } from "@hono/zod-openapi";
import { describe, expect, it } from "vitest";

import type { Route } from "@/lib/route";

import { core_admin_permissions } from "@/database/admins";
import { core_moderators_permissions } from "@/database/moderators";
import { core_roles } from "@/database/roles";
import { core_users, core_users_secondary_roles } from "@/database/users";
import { createTestCache } from "@/tests/cache";
import { createMemoryDb } from "@/tests/memory-db";

import { sessionRoute } from "./session.route";

const ROOT_ROLE = 1;
const MEMBER_ROLE = 3;

const USER = {
  email: "user@example.com",
  id: 7,
  name: "User",
  roleId: MEMBER_ROLE,
};

type Shape = "moderator";

const sessionApp = (shape: null | Shape) => {
  const { db } = createMemoryDb([
    [core_users, [USER]],
    [core_users_secondary_roles, []],
    [
      core_roles,
      [
        { editorUploadKinds: ["image"], id: ROOT_ROLE, root: true },
        { editorUploadKinds: ["image"], id: MEMBER_ROLE, root: false },
      ],
    ],
    [core_admin_permissions, []],
    [
      core_moderators_permissions,
      shape === "moderator"
        ? [
            {
              permissions: [],
              roleId: null,
              unrestricted: false,
              userId: USER.id,
            },
          ]
        : [],
    ],
  ]);
  const cache = createTestCache();
  const app = new OpenAPIHono();
  app.use("*", async (c, next) => {
    c.set("cache", cache);
    c.set("db", db as unknown as Context["var"]["db"]);
    c.set("user", (shape ? USER : null) as unknown as Context["var"]["user"]);
    await next();
  });
  const { handler, route }: Route = sessionRoute;
  app.openapi(route, handler);

  const read = async () => {
    const response = await app.request("/session");

    return (await response.json()) as {
      user: null | { isAdmin: boolean; isModerator: boolean };
    };
  };

  return { read };
};

const readSession = async (shape: null | Shape) =>
  await sessionApp(shape).read();

describe("GET /users/session", () => {
  it("reports a moderator as a moderator, not an admin", async () => {
    expect((await readSession("moderator")).user).toMatchObject({
      isAdmin: false,
      isModerator: true,
    });
  });

  it("answers with no user when signed out", async () => {
    expect(await readSession(null)).toEqual({
      suspension: null,
      translationModelConfigured: false,
      user: null,
    });
  });
});
