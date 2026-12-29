import type { Context } from "hono";

import { OpenAPIHono } from "@hono/zod-openapi";
import { eq } from "drizzle-orm";
import { expect, it, vi } from "vitest";

import type { EnvVariablesVitNode } from "@/middlewares/global.middleware";

import { buildModule } from "@/builders";
import { core_users } from "@/database/users";
import { corePersonalData } from "@/lib/account-deletion/core-personal-data";
import { signUp } from "@/models/user/sign-up";
import { zodCreateUserAdminSchema } from "@/modules/admin/users/routes/create.route";
import { showUserAdminRoute } from "@/modules/admin/users/routes/show.route";
import { zodUpdateUserAdminSchema } from "@/modules/admin/users/routes/update.route";
import { profileRoute } from "@/modules/users/routes/profile.route";
import { zodSignUpSchema } from "@/modules/users/routes/sign-up.route";
import { zodUpdateMeSchema } from "@/modules/users/routes/update-me.route";
import { createTestCache } from "@/tests/cache";
import { createImportMembersWorld, USER } from "@/tests/import-members";
import { SESSION_AUTHORIZATION } from "@/tests/sessions";
import {
  ROOT_STAFF_PERMISSIONS,
  grantStaffPermissions,
} from "@/tests/staff-permissions";

const FIELD = "mfaRotationState";
const ACCOUNT = { email: "a@example.com", name: "Anna", password: "Test123!" };

it.each([
  ["sign-up", zodSignUpSchema, ACCOUNT],
  ["a profile update", zodUpdateMeSchema, { headline: "Hi" }],
  ["an account made by staff", zodCreateUserAdminSchema, ACCOUNT],
  ["an update by staff", zodUpdateUserAdminSchema, { newsletter: true }],
])("%s can't set it", (_, schema, body) => {
  const parsed = schema.parse({ ...body, [FIELD]: "completed" });

  expect(parsed).toMatchObject(body);
  expect(parsed).not.toHaveProperty(FIELD);
});

const createSite = async () => {
  const world = createImportMembersWorld();
  await world.memory.db
    .update(core_users)
    .set({ [FIELD]: "required" })
    .where(eq(core_users.id, USER.MEMBER));
  const cache = createTestCache();
  await grantStaffPermissions(cache, {
    permissions: ROOT_STAFF_PERMISSIONS,
    userId: USER.ROOT,
  });
  const app = new OpenAPIHono();
  app.use("*", async (c, next) => {
    c.set("core", {
      authorization: SESSION_AUTHORIZATION,
      i18n: { locales: [{ code: "en" }] },
      ogImage: { enabled: false },
      personalInformationFields: { headline: true },
      metadata: { shortTitle: "Site", title: "Test site" },
    } as unknown as EnvVariablesVitNode["core"]);
    c.set("admin", {
      user: { id: USER.ROOT },
    } as unknown as Context["var"]["admin"]);
    c.set("cache", cache);
    c.set("db", world.memory.db as unknown as Context["var"]["db"]);
    c.set("events", {
      emit: vi.fn(async () => Promise.resolve()),
    } as unknown as Context["var"]["events"]);
    c.set("i18n", { defaultLocale: "en" } as unknown as Context["var"]["i18n"]);
    c.set("user", null as Context["var"]["user"]);
    await next();
  });
  app.route("/", buildModule({ name: "users", routes: [profileRoute] }).hono);
  app.route(
    "/api/@vitnode/core/admin/users",
    buildModule({ name: "users", routes: [showUserAdminRoute] }).hono,
  );
  app.get("/export", async c =>
    c.json(
      await corePersonalData.export?.({ c: c as never, userId: USER.MEMBER }),
    ),
  );

  return { app, site: world.site };
};

it.each([
  ["the public profile", "/profile/Member"],
  ["the AdminCP member page", `/api/@vitnode/core/admin/users/${USER.MEMBER}`],
  ["the personal data export", "/export"],
])("%s doesn't show it", async (_, path) => {
  const { app } = await createSite();

  const response = await app.request(path);

  expect(response.status).toBe(200);
  const body = await response.text();
  expect(body).toContain("Member");
  expect(body).not.toContain(FIELD);
});

it("a new account doesn't show it to whoever created it", async () => {
  const { site } = await createSite();

  const user = await signUp(
    { email: ACCOUNT.email, hashedPassword: undefined, name: ACCOUNT.name },
    site,
  );

  expect(user).toMatchObject({ name: ACCOUNT.name });
  expect(user).not.toHaveProperty(FIELD);
});
