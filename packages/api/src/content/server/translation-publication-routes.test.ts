import type { Context } from "hono";
import type { MiddlewareHandler } from "hono";

import { OpenAPIHono } from "@hono/zod-openapi";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PermissionsStaffArgs } from "@/lib/permission-staff";

import { createTestCache } from "@/tests/cache";
import { testStrictLocalizedPageContentType } from "@/tests/content-fixtures";
import { createMemoryDb } from "@/tests/memory-db";
import {
  grantStaffPermissions,
  ROOT_STAFF_PERMISSIONS,
} from "@/tests/staff-permissions";

import { createContentModel } from "./model";
import { buildContentTranslationRoutes } from "./translation-routes";

const page = createContentModel(testStrictLocalizedPageContentType);
const PLUGIN_ID = "@vitnode/example";

const emitted = vi.fn<
  (
    event: { name: string },
    payload: unknown,
  ) => { failures: never[]; listeners: number }
>(() => ({ failures: [], listeners: 0 }));
const adminUser = {
  avatarColor: "000000",
  headline: null,
  phone: null,
  hideOnlineStatus: false,
  showRealName: false,
  timeZone: null,
  firstName: null,
  lastName: null,
  avatarUrl: null,
  birthday: null,
  coverUrl: null,
  createdAt: new Date(),
  email: "test@test.com",
  emailVerified: true,
  id: 1,
  language: "en",
  name: "Test",
  nameCode: "test",
  newsletter: false,
  roleId: 1,
};

const row = (overrides: Record<string, unknown> = {}) => ({
  createdAt: new Date("2026-01-01T00:00:00Z"),
  itemId: 7,
  languageId: 2,
  locale: "pl",
  publishedAt: null,
  status: "draft",
  updatedAt: new Date("2026-01-01T00:00:00Z"),
  values: { featured: false, slug: "witaj", title: "Witaj" },
  version: 1,
  ...overrides,
});

const harness = async (
  permissions:
    | PermissionsStaffArgs[]
    | typeof ROOT_STAFF_PERMISSIONS = ROOT_STAFF_PERMISSIONS,
) => {
  const translations = {
    create: vi.fn(),
    delete: vi.fn(),
    exists: vi.fn(),
    // Stage 8 reads the base row's publication state to decide whether a
    // translation's address is publicly reachable. Resolved as "published" so
    // these suites keep exercising what they were written for.
    findBasePublication: vi
      .fn()
      .mockResolvedValue({ publishedAt: new Date(0), status: "published" }),
    findByLanguageId: vi.fn(),
    findByLocale: vi.fn(),
    findManyByLanguageId: vi.fn().mockResolvedValue([]),
    findManyForItem: vi.fn(),
    findManyRowsForItem: vi.fn().mockResolvedValue([]),
    findManyRowsForItems: vi.fn().mockResolvedValue([]),
    publish: vi.fn(),
    resolveDefaultLanguage: vi.fn(),
    resolveLanguage: vi.fn(),
    unpublish: vi.fn(),
    update: vi.fn(),
  };

  const cache = createTestCache();
  await grantStaffPermissions(cache, { permissions, userId: adminUser.id });
  vi.spyOn(page, "translationService", "get").mockReturnValue(
    () => translations,
  );

  const app = new OpenAPIHono();
  const context: MiddlewareHandler = async (c, next) => {
    c.set("db", createMemoryDb([]).db as unknown as Context["var"]["db"]);
    c.set("admin", { user: adminUser });
    c.set("cache", cache);
    c.set("events", { emit: emitted } as never);
    await next();
  };
  app.use("*", context);

  for (const { handler, route } of buildContentTranslationRoutes(page, {
    pluginId: PLUGIN_ID,
  })) {
    app.openapi(route, handler);
  }

  return { app, translations };
};

const post = async (app: OpenAPIHono, path: string) =>
  await app.request(path, {
    body: JSON.stringify({ expectedVersion: 1 }),
    headers: { "content-type": "application/json" },
    method: "post",
  });

beforeEach(() => {
  vi.restoreAllMocks();
  emitted.mockClear();
});

describe("route registration without editorial", () => {
  const paths = () =>
    buildContentTranslationRoutes(page, { pluginId: PLUGIN_ID }).map(
      entry => `${entry.route.method.toUpperCase()} ${entry.route.path}`,
    );

  it("generates publish and unpublish from `publication` alone", () => {
    expect(paths()).toEqual(
      expect.arrayContaining([
        "POST /{id}/translations/{locale}/publish",
        "POST /{id}/translations/{locale}/unpublish",
      ]),
    );
  });

  it("generates no history routes", () => {
    // Publication moves a status; editorial records what the values were. A
    // content type that asked for the first must not be given the second.
    expect(paths().some(path => path.includes("revisions"))).toBe(false);
  });

  const canPublish = {
    module: "strict_localized_page",
    permission: "can_publish",
    plugin: PLUGIN_ID,
  };

  it("publishes with `can_publish` alone", async () => {
    const { app, translations } = await harness([canPublish]);
    translations.publish.mockResolvedValue({
      changed: true,
      row: row({ status: "published", version: 2 }),
      version: 2,
    });

    expect((await post(app, "/7/translations/pl/publish")).status).toBe(200);
  });

  it("refuses the transition without `can_publish`", async () => {
    const { app, translations } = await harness([
      { ...canPublish, permission: "can_edit" },
    ]);

    expect((await post(app, "/7/translations/pl/publish")).status).toBe(403);
    expect(translations.publish).not.toHaveBeenCalled();
  });
});

describe("publishing a translation without editorial", () => {
  it("moves the status through the repository and announces it once", async () => {
    const { app, translations } = await harness();
    translations.publish.mockResolvedValue({
      changed: true,
      row: row({ status: "published", version: 2 }),
      version: 2,
    });

    const response = await post(app, "/7/translations/pl/publish");

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      changed: true,
      row: { status: "published", version: 2 },
    });
    expect(translations.publish).toHaveBeenCalledWith(7, "pl", {
      expectedVersion: 1,
      tx: expect.anything(),
    });
    expect(emitted).toHaveBeenCalledTimes(1);
    expect(emitted.mock.calls[0][0].name).toBe(
      "content.test.strict-localized-page.translation_published",
    );
  });

  it("carries no revision id in the event, because there is no history", async () => {
    const { app, translations } = await harness();
    translations.publish.mockResolvedValue({
      changed: true,
      row: row({ status: "published", version: 2 }),
      version: 2,
    });

    await post(app, "/7/translations/pl/publish");

    // Absent rather than null: a listener checks `"revisionId" in payload`
    // before acting on one, and this content type never writes any.
    expect(emitted.mock.calls[0][1]).not.toHaveProperty("revisionId");
    expect(emitted.mock.calls[0][1]).toMatchObject({
      contentId: 7,
      locale: "pl",
      version: 2,
    });
  });

  it("is a true no-op when the translation is already published", async () => {
    const { app, translations } = await harness();
    translations.publish.mockResolvedValue({
      changed: false,
      row: row({ status: "published", version: 2 }),
      version: 2,
    });

    const response = await post(app, "/7/translations/pl/publish");

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ changed: false });
    // No version bump, and therefore no event: a double-clicked button must not
    // look like two publications.
    expect(emitted).not.toHaveBeenCalled();
  });

  it("unpublishes and announces that too", async () => {
    const { app, translations } = await harness();
    translations.unpublish.mockResolvedValue({
      changed: true,
      row: row({ publishedAt: new Date("2026-01-01T00:00:00Z"), version: 3 }),
      version: 3,
    });

    const response = await post(app, "/7/translations/pl/unpublish");

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      changed: true,
      row: { status: "draft" },
    });
    expect(emitted).toHaveBeenCalledTimes(1);
    expect(emitted.mock.calls[0][0].name).toBe(
      "content.test.strict-localized-page.translation_unpublished",
    );
  });

  it("is 404 when the locale has no translation", async () => {
    const { app, translations } = await harness();
    translations.publish.mockResolvedValue(null);

    expect((await post(app, "/7/translations/de/publish")).status).toBe(404);
    expect(emitted).not.toHaveBeenCalled();
  });
});
