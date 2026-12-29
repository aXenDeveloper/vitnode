import type { Context, MiddlewareHandler } from "hono";

import { OpenAPIHono } from "@hono/zod-openapi";
import { HTTPException } from "hono/http-exception";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { SanctionType } from "@/lib/moderation/warnings";
import type { PermissionsStaffArgs } from "@/lib/permission-staff";

import { core_users } from "@/database/users";
import { core_moderation_sanctions } from "@/database/warnings";
import { adminUser } from "@/tests/admin-user";
import { createTestCache } from "@/tests/cache";
import {
  testCategoryContentType,
  testForumContentType,
  testTopicContentType,
} from "@/tests/content-fixtures";
import { followTopics } from "@/tests/content-notification-fixtures";
import { createMemoryDb } from "@/tests/memory-db";
import {
  grantStaffPermissions,
  ROOT_STAFF_PERMISSIONS,
} from "@/tests/staff-permissions";

import { CONTENT_PERMISSIONS } from "../const";
import { defineContentType } from "../define";
import { field } from "../fields";
import { createContentModel } from "./model";
import { buildContentPublicRoutes } from "./public-routes";
import { buildContentRoutes } from "./routes";

/**
 * Everything a content type can switch on, at once.
 *
 * A maximal fixture on purpose: the matrix is only as complete as the set of
 * routes the builder was asked to produce, and a fixture missing `scheduling`
 * would quietly drop three endpoints out of the audit.
 */
const kitchenSink = defineContentType({
  id: "test.everything",
  tableName: "test_everything",
  localization: { defaultLocale: "en", fallback: "default" },
  publication: true,
  visibility: true,
  duplication: true,
  move: { field: "category" },
  editorial: {
    revisions: { retention: 10 },
    preview: { expiresInMinutes: 30 },
    scheduling: true,
  },
  liveEditing: true,
  // Each record is an access scope, so the access editor's routes are audited.
  access: { scope: true },
  fields: {
    title: field.text({ localized: true, required: true, maxLength: 200 }),
    slug: field.slug({ localized: true, source: "title" }),
    featured: field.boolean({ defaultValue: false }),
    // A reference field, so the picker route exists to be audited.
    author: field.user(),
    // What `move` files a record under.
    category: field.relation({
      nullable: true,
      onDelete: "set null",
      target: () => testCategoryContentType,
    }),
    // A collection, so the advanced write path is exercised too.
    faq: field.repeatable({
      fields: {
        question: field.text({ required: true, maxLength: 200 }),
        answer: field.textarea({ required: true }),
      },
    }),
  },
  publicApi: {
    path: "everything",
    // A localized delivery content type has to expose `id`.
    fields: ["id", "title", "slug", "featured", "publishedAt"],
    orderableFields: ["publishedAt"],
  },
  // `redirects` needs `editorial` and a localized slug; this fixture has both,
  // so the delivery route is audited too.
  delivery: {
    redirects: true,
    seo: { titleField: "title" },
    sitemap: true,
  },
  admin: {
    list: { columns: ["featured", "status"] },
    form: { fields: ["faq"] },
  },
});

const categories = createContentModel(testCategoryContentType);
const model = createContentModel(kitchenSink, {
  references: { category: () => categories.table.id },
});
const MODULE = kitchenSink.permissionModule;
const PLUGIN_ID = "@vitnode/example";
const OTHER_PLUGIN_ID = "@vitnode/other";
const ALL_PERMISSIONS = Object.values(CONTENT_PERMISSIONS);

/** Concrete values for the path parameters the generated routes declare. */
const PARAMS: Record<string, string> = {
  field: "author",
  id: "7",
  locale: "en",
  revisionId: "3",
  scheduleId: "5",
};

const concretePath = (template: string): string =>
  template.replace(/\{(\w+)\}/g, (_match, name: string) => {
    const value = PARAMS[name];
    if (value === undefined) {
      throw new Error(`No test value for path parameter "{${name}}".`);
    }

    return value;
  });

/**
 * A body wide enough for every write route the builder produces.
 *
 * Never actually validated in the denial sweep - the permission middleware runs
 * first - but a `PUT` with no body would fail for the wrong reason in the editor
 * sweep, where some of these routes are allowed through.
 */
const BODY = {
  action: "publish" as const,
  expectedVersion: 1,
  scheduledFor: new Date(Date.now() + 86_400_000).toISOString(),
  values: { title: "Hello world" },
};

const grantOf = (
  permissions: string[],
  plugin = PLUGIN_ID,
): PermissionsStaffArgs[] =>
  permissions.map(permission => ({ module: MODULE, permission, plugin }));

let cache = createTestCache();

const grant = async (permissions: PermissionsStaffArgs[]) => {
  cache = createTestCache();
  await grantStaffPermissions(cache, { permissions, userId: adminUser.id });
};

const routes = buildContentRoutes(model, { pluginId: PLUGIN_ID });

const app = (() => {
  const instance = new OpenAPIHono();
  const context: MiddlewareHandler = async (c, next) => {
    c.set("admin", { user: adminUser });
    c.set("cache", cache);
    c.set("events", {
      emit: async () => await Promise.resolve({ failures: [] }),
    } as never);
    await next();
  };
  instance.use("*", context);
  for (const { handler, route } of routes) instance.openapi(route, handler);
  // A request the permission check lets through reaches a handler with no
  // database. Only "403 or not" matters here, so that failure stays quiet.
  instance.onError((error, c) =>
    error instanceof HTTPException
      ? error.getResponse()
      : c.json({ error: "handler" }, 500),
  );

  return instance;
})();

const request = async (method: string, path: string) =>
  await app.request(path, {
    method,
    ...(method === "GET" || method === "DELETE"
      ? method === "DELETE"
        ? {
            body: JSON.stringify(BODY),
            headers: { "Content-Type": "application/json" },
          }
        : {}
      : {
          body: JSON.stringify(BODY),
          headers: { "Content-Type": "application/json" },
        }),
  });

/** `"GET /{id}/revisions"` - stable across runs, so the matrix reads as a list. */
const label = (route: { method: string; path: string }): string =>
  `${route.method.toUpperCase()} ${route.path}`;

const statusOf = async (route: { method: string; path: string }) =>
  (await request(route.method.toUpperCase(), concretePath(route.path))).status;

beforeEach(async () => {
  await grant([]);
});

/**
 * Every generated route, against the permission it actually demands.
 *
 * The existing route suites check permissions one endpoint at a time, which is
 * fine until somebody adds an endpoint. This one **enumerates** the routes the
 * builder produced and drives each of them, so a new route cannot join the set
 * without appearing in the matrix below - and a route with no
 * `adminStaffPermission` at all cannot join it silently, because it would answer
 * something other than 403 with every permission denied.
 */
describe("the generated permission matrix", () => {
  const DOCUMENTED_MATRIX: Record<string, string> = {
    "DELETE /{id}": "can_delete",
    "DELETE /{id}/translations/{locale}": "can_delete",
    "GET /": "can_view",
    "GET /live-preview/people": "can_view",
    "GET /options/{field}": "can_view",
    "GET /{id}": "can_view",
    "GET /{id}/delivery": "can_view",
    "GET /{id}/public-locales": "can_view",
    "GET /{id}/revisions": "can_view",
    "GET /{id}/revisions/{revisionId}": "can_view",
    "GET /{id}/schedules": "can_view",
    "GET /{id}/translations": "can_view",
    "GET /{id}/translations/{locale}": "can_view",
    "GET /{id}/translations/{locale}/revisions": "can_view",
    "GET /{id}/translations/{locale}/revisions/{revisionId}": "can_view",
    "POST /": "can_create",
    "POST /localized": "can_create",
    // A copy is a new record.
    "POST /{id}/duplicate": "can_create",
    "POST /{id}/hide": "can_hide",
    "POST /{id}/move": "can_move",
    "POST /{id}/preview": "can_view",
    "POST /{id}/publish": "can_publish",
    "POST /{id}/revisions/{revisionId}/restore": "can_restore",
    "POST /{id}/schedule": "can_publish",
    "POST /{id}/schedule/{scheduleId}/cancel": "can_publish",
    "POST /{id}/translations/{locale}": "can_edit",
    "POST /{id}/translations/{locale}/preview": "can_view",
    "POST /{id}/translations/{locale}/publish": "can_publish",
    "POST /{id}/translations/{locale}/revisions/{revisionId}/restore":
      "can_restore",
    "POST /{id}/translations/{locale}/unpublish": "can_publish",
    "POST /{id}/unhide": "can_hide",
    "POST /{id}/unpublish": "can_publish",
    "PUT /{id}": "can_edit",
    "PUT /{id}/localized": "can_edit",
    "PUT /{id}/translations/{locale}": "can_edit",
    "GET /{id}/draft": "can_edit",
    "GET /{id}/locks": "can_edit",
    "POST /{id}/draft/discard": "can_edit",
    "POST /{id}/locks": "can_edit",
    "PUT /{id}/draft": "can_edit",
    // The access editor: reading a scope's rules, previewing a change and
    // counting its files only look; saving rules and moving files write.
    "GET /{id}/access": "can_view",
    "POST /{id}/access/preview": "can_view",
    "PUT /{id}/access": "can_edit",
    "GET /access/files": "can_view",
    "POST /access/files/protect": "can_edit",
  };

  it("gates every route on a staff permission", async () => {
    // Over the whole array, so a new route cannot be forgotten.
    for (const { route } of routes) {
      const res = await request(
        route.method.toUpperCase(),
        concretePath(route.path),
      );

      expect([label(route), res.status]).toEqual([label(route), 403]);
    }
  });

  it("documents a permission for exactly the routes the builder produced", () => {
    expect(routes.map(({ route }) => label(route)).sort()).toEqual(
      Object.keys(DOCUMENTED_MATRIX).sort(),
    );
  });

  it("lets each route through on exactly the documented permission", async () => {
    for (const { route } of routes) {
      await grant(grantOf([DOCUMENTED_MATRIX[label(route)]]));

      expect([label(route), await statusOf(route)]).not.toEqual([
        label(route),
        403,
      ]);
    }
  });

  it("refuses each route with every other permission granted", async () => {
    for (const { route } of routes) {
      const documented = DOCUMENTED_MATRIX[label(route)];
      await grant(
        grantOf(
          ALL_PERMISSIONS.filter(permission => permission !== documented),
        ),
      );

      expect([label(route), await statusOf(route)]).toEqual([
        label(route),
        403,
      ]);
    }
  });

  /**
   * `can_edit` writes the record in every language it has, and stops there.
   *
   * There is no translation permission: a language is not a second kind of
   * field, it is the same record written in another locale, so the pair worth
   * pinning is edit against everything edit is *not*. Somebody who could reach
   * the publish routes on an edit permission could put an unfinished record on
   * the internet, and one who could reach `restore` could rewrite a record from
   * a version they never typed.
   */
  describe("editor isolation", () => {
    const statusFor = async (method: string, path: string) => {
      await grant(grantOf(["can_view", "can_edit"]));

      return (await request(method, path)).status;
    };

    it.each([
      ["POST", "/"],
      ["DELETE", "/7"],
      ["POST", "/7/publish"],
      ["POST", "/7/unpublish"],
      ["POST", "/7/revisions/3/restore"],
      ["POST", "/7/translations/pl/revisions/3/restore"],
      ["POST", "/7/schedule"],
      ["POST", "/7/schedule/5/cancel"],
      ["DELETE", "/7/translations/en"],
      ["POST", "/7/translations/en/publish"],
      ["POST", "/7/translations/en/unpublish"],
    ])("refuses %s %s", async (method, path) => {
      await expect(statusFor(method, path)).resolves.toBe(403);
    });

    it.each([
      ["PUT", "/7"],
      ["PUT", "/7/localized"],
      ["POST", "/7/translations/pl"],
      ["PUT", "/7/translations/pl"],
    ])("reaches %s %s", async (method, path) => {
      // Only the guard is asserted here.
      await expect(statusFor(method, path)).resolves.not.toBe(403);
    });

    it.each([
      ["GET", "/"],
      ["GET", "/7/translations"],
      ["GET", "/7/translations/en/revisions"],
    ])("still reads %s %s", async (method, path) => {
      await expect(statusFor(method, path)).resolves.not.toBe(403);
    });
  });

  /**
   * A collection is written through the ordinary `PUT`, and that is the whole
   * answer to "can a relation picker be a write primitive".
   *
   * There is no per-collection mutation endpoint to gate separately, so an
   * editor with `can_view` alone cannot add a category by any route - and the
   * picker itself is a read of labels, gated on `can_view` like every other
   * read.
   */
  describe("advanced collections have no second door", () => {
    it("exposes no route outside the audited set", () => {
      const paths = routes.map(entry => label(entry.route));

      expect(
        paths.filter(
          path => path.includes("relations") || path.includes("repeatable"),
        ),
      ).toEqual([]);
    });

    it("refuses a collection write to a viewer", async () => {
      await grant(grantOf(["can_view"]));

      const res = await app.request("/7", {
        body: JSON.stringify({
          expectedVersion: 1,
          values: { faq: [{ answer: "Yes", question: "Really?" }] },
        }),
        headers: { "Content-Type": "application/json" },
        method: "PUT",
      });

      expect(res.status).toBe(403);
    });

    it("lets a viewer open the picker, which reads labels and writes nothing", async () => {
      await grant(grantOf(["can_view"]));
      vi.spyOn(model, "service").mockReturnValue({
        options: async () => await Promise.resolve([]),
      } as never);

      const res = await app.request("/options/author");

      expect(res.status).toBe(200);
      vi.restoreAllMocks();
    });
  });

  /**
   * Two plugins can name a permission module the same thing - `articles` is not
   * an unusual choice - and the registry allows it precisely because the plugin
   * id is part of the key. That only holds if the *route* carries its own
   * plugin id into the check rather than reading whichever plugin happens to be
   * handling the request.
   */
  describe("cross-plugin isolation", () => {
    it("checks the permission under the route's own plugin", async () => {
      for (const { route } of routes) {
        await grant(grantOf(ALL_PERMISSIONS));

        expect([label(route), await statusOf(route)]).not.toEqual([
          label(route),
          403,
        ]);
      }
    });

    it("refuses every route when the module is granted under another plugin", async () => {
      for (const { route } of routes) {
        await grant(grantOf(ALL_PERMISSIONS, OTHER_PLUGIN_ID));

        expect([label(route), await statusOf(route)]).toEqual([
          label(route),
          403,
        ]);
      }
    });

    it("does not follow the plugin the request is being served by", async () => {
      // The same model, mounted by a second plugin, asks under
      // `@vitnode/other`: a grant for `@vitnode/example`'s module must not
      // reach it.
      const other = new OpenAPIHono();
      other.use("*", async (c, next) => {
        c.set("admin", { user: adminUser });
        c.set("cache", cache);
        await next();
      });
      for (const { handler, route } of buildContentRoutes(model, {
        pluginId: OTHER_PLUGIN_ID,
      })) {
        other.openapi(route, handler);
      }

      vi.spyOn(model, "service").mockReturnValue({
        findMany: async () =>
          await Promise.resolve({ edges: [], pageInfo: {} }),
      } as never);

      await grant(grantOf(["can_view"]));
      const underExample = await other.request("/");
      await grant(grantOf(["can_view"], OTHER_PLUGIN_ID));
      const underOther = await other.request("/");
      vi.restoreAllMocks();

      expect(underExample.status).toBe(403);
      expect(underOther.status).not.toBe(403);
    });
  });
});

/**
 * What a sanction on the admin adds to the permissions above. Enumerated like
 * them, so a new route that writes a record cannot be left out unnoticed. That
 * the write decides again in its transaction is in `author-standing.test.ts`.
 */
describe("the generated routes for an admin with a sanction", () => {
  /** On a published record of their own. Every other route goes on as usual. */
  const REFUSED: Record<string, SanctionType[]> = {
    "POST /": ["posting_restriction"],
    "POST /localized": ["posting_restriction"],
    "POST /{id}/duplicate": ["posting_restriction"],
    "POST /{id}/move": ["posting_restriction", "content_approval"],
    "POST /{id}/publish": ["posting_restriction", "content_approval"],
    "POST /{id}/revisions/{revisionId}/restore": [
      "posting_restriction",
      "content_approval",
    ],
    "POST /{id}/schedule": ["posting_restriction", "content_approval"],
    "POST /{id}/translations/{locale}": [
      "posting_restriction",
      "content_approval",
    ],
    "POST /{id}/translations/{locale}/publish": [
      "posting_restriction",
      "content_approval",
    ],
    "POST /{id}/translations/{locale}/revisions/{revisionId}/restore": [
      "posting_restriction",
      "content_approval",
    ],
    "POST /{id}/unhide": ["posting_restriction", "content_approval"],
    "PUT /{id}": ["posting_restriction", "content_approval"],
    "PUT /{id}/localized": ["posting_restriction", "content_approval"],
    "PUT /{id}/translations/{locale}": [
      "posting_restriction",
      "content_approval",
    ],
  };

  const refusedBy = async (type: SanctionType, permissions: string[]) => {
    await grant(grantOf(permissions));
    // A world for each route: some of those let through change the record.
    const world = () =>
      createMemoryDb([
        [core_users, [{ id: adminUser.id, roleId: adminUser.roleId }]],
        [
          core_moderation_sanctions,
          [
            {
              endsAt: null,
              id: 1,
              revokedAt: null,
              startsAt: new Date(0),
              type,
              userId: adminUser.id,
            },
          ],
        ],
        // Without a field that names its author it counts as everybody's own.
        [model.table, [{ hiddenAt: null, id: 7, status: "published" }]],
      ]);
    const sanctioned = new OpenAPIHono();
    sanctioned.use("*", async (c, next) => {
      c.set("db", world().db as unknown as Context["var"]["db"]);
      await next();
    });
    sanctioned.route("/", app);

    const answers = new Map<string, string>();
    for (const { route } of routes) {
      const method = route.method.toUpperCase();
      const response = await sanctioned.request(concretePath(route.path), {
        method,
        ...(method === "GET"
          ? {}
          : {
              body: JSON.stringify(BODY),
              headers: { "Content-Type": "application/json" },
            }),
      });
      if (response.status === 403) {
        const text = await response.text();
        answers.set(
          label(route),
          /posting_restricted|approval_required/.exec(text)?.[0] ??
            "no permission",
        );
      }
    }

    return answers;
  };

  it.each([
    ["posting_restriction", "posting_restricted"],
    ["content_approval", "approval_required"],
  ] as const)(
    "a %s refuses exactly the documented ones",
    async (type, code) => {
      const refused = await refusedBy(type, ALL_PERMISSIONS);

      expect(Object.fromEntries(refused)).toEqual(
        Object.fromEntries(
          Object.entries(REFUSED)
            .filter(([, types]) => types.includes(type))
            .map(([route]) => [route, code]),
        ),
      );
    },
  );

  it("answers about the permission first", async () => {
    const refused = await refusedBy("posting_restriction", []);

    expect(refused.size).toBe(routes.length);
    expect([...new Set(refused.values())]).toEqual(["no permission"]);
  });
});

describe("the public write permission matrix", () => {
  const forums = createContentModel(testForumContentType);
  const topics = createContentModel(testTopicContentType, {
    references: { forum: () => forums.table.id },
  });
  const lockedTopicContentType = defineContentType({
    id: "test.locked-topic",
    tableName: "test_locked_topics",
    publication: true,
    visibility: true,
    fields: {
      title: field.text({ required: true, maxLength: 200 }),
      slug: field.slug({ source: "title" }),
      author: field.user(),
    },
    publicApi: { path: "locked-topics", fields: ["title", "slug"] },
    publicWrite: {
      ownership: { field: "author" },
      update: { fields: ["title"], own: false },
    },
  });
  const notOwnable = createContentModel(lockedTopicContentType);
  const archivedTopicContentType = defineContentType({
    id: "test.archived-topic",
    tableName: "test_archived_topics",
    publication: true,
    visibility: true,
    fields: {
      title: field.text({ required: true, maxLength: 200 }),
      slug: field.slug({ source: "title" }),
      author: field.user({ historicalAttribution: true }),
    },
    publicApi: { path: "archived-topics", fields: ["title", "slug"] },
    publicWrite: {
      ownership: { field: "author" },
      update: { fields: ["title"] },
    },
  });
  const archived = createContentModel(archivedTopicContentType);
  type Target = typeof archived | typeof notOwnable | typeof topics;

  const OWNER = 1;
  const STRANGER = 2;
  const MODERATOR = 3;
  const ROOT_MODERATOR = 4;
  const ADMIN = 5;
  const OTHER_PLUGIN_MODERATOR = 6;
  const LIVE = 10;
  const HIDDEN = 11;

  const row = (id: number, hiddenAt: Date | null) => ({
    author: OWNER,
    body: { content: [], type: "doc" },
    forum: 1,
    hiddenAt,
    id,
    pinned: false,
    publishedAt: new Date("2026-09-01T10:00:00.000Z"),
    slug: `topic-${id}`,
    status: "published",
    title: `Topic ${id}`,
  });

  /** The stranger's own nickname, signed under the archived record. */
  const GUEST_NAME = "Stranger";

  const appFor = async (target: Target) => {
    const { attributions } = target.provenanceTables;
    const rows = [row(LIVE, null), row(HIDDEN, new Date())];
    const memory = createMemoryDb([
      [
        target.table,
        attributions ? rows.map(item => ({ ...item, author: null })) : rows,
      ],
      [core_users, [{ id: STRANGER, name: GUEST_NAME }]],
      ...(attributions
        ? [
            [
              attributions,
              [
                {
                  field: "author",
                  itemId: LIVE,
                  name: GUEST_NAME,
                  state: "guest",
                },
              ],
            ] as [typeof attributions, object[]],
          ]
        : []),
    ]);
    const store = createTestCache();
    const permission = (plugin: string) => [
      {
        module: target.definition.permissionModule,
        permission: CONTENT_PERMISSIONS.edit,
        plugin,
      },
    ];
    await grantStaffPermissions(store, {
      permissions: permission(PLUGIN_ID),
      type: "moderator",
      userId: MODERATOR,
    });
    await grantStaffPermissions(store, {
      permissions: ROOT_STAFF_PERMISSIONS,
      type: "moderator",
      userId: ROOT_MODERATOR,
    });
    await grantStaffPermissions(store, {
      permissions: permission(PLUGIN_ID),
      type: "admin",
      userId: ADMIN,
    });
    await grantStaffPermissions(store, {
      permissions: permission(OTHER_PLUGIN_ID),
      type: "moderator",
      userId: OTHER_PLUGIN_MODERATOR,
    });

    const instance = new OpenAPIHono();
    instance.use("*", async (c, next) => {
      const user = c.req.header("x-user");
      c.set("user", (user ? { id: Number(user), roleId: 2 } : null) as never);
      c.set("admin", { user: adminUser });
      c.set("cache", store);
      c.set("db", memory.db as unknown as Context["var"]["db"]);
      c.set("events", {
        emit: async () => await Promise.resolve({ failures: [] }),
      } as never);
      await next();
    });
    for (const { handler, route } of buildContentPublicRoutes(
      target as unknown as typeof topics,
      { pluginId: PLUGIN_ID },
    )) {
      instance.openapi(route, handler);
    }
    instance.onError((error, c) =>
      error instanceof HTTPException
        ? error.getResponse()
        : c.json({ error: String(error) }, 500),
    );

    return instance;
  };

  const statuses = async (target: Target, user: null | number, id: number) => {
    const instance = await appFor(target);
    const headers = {
      "Content-Type": "application/json",
      ...(user === null ? {} : { "x-user": String(user) }),
    };

    return [
      (await instance.request(`/${id}/edit`, { headers })).status,
      (
        await instance.request(`/${id}`, {
          body: JSON.stringify({ values: { title: "Edited title" } }),
          headers,
          method: "PATCH",
        })
      ).status,
    ];
  };

  it.each([
    ["the owner", OWNER, LIVE, [200, 200]],
    ["a moderator with can_edit", MODERATOR, LIVE, [200, 200]],
    ["a root moderator", ROOT_MODERATOR, LIVE, [200, 200]],
    ["a moderator of another plugin", OTHER_PLUGIN_MODERATOR, LIVE, [403, 403]],
    ["staff with only the AdminCP can_edit", ADMIN, LIVE, [403, 403]],
    ["another user", STRANGER, LIVE, [403, 403]],
    ["nobody", null, LIVE, [401, 401]],
    ["the owner of a hidden record", OWNER, HIDDEN, [404, 404]],
    ["a moderator on a hidden record", MODERATOR, HIDDEN, [200, 200]],
  ])(
    "GET /{id}/edit and PATCH /{id} for %s",
    async (_label, user, id, expected) => {
      await expect(statuses(topics, user, id)).resolves.toEqual(expected);
    },
  );

  it.each([
    ["the member who has that name", STRANGER, [403, 403]],
    ["a moderator with can_edit", MODERATOR, [200, 200]],
  ])(
    "a guest's name makes nobody the owner: %s",
    async (_label, user, expected) => {
      await expect(statuses(archived, user, LIVE)).resolves.toEqual(expected);
    },
  );

  it.each([
    ["the owner", OWNER, [403, 403]],
    ["a moderator with can_edit", MODERATOR, [200, 200]],
  ])(
    "with update.own off, refuses %s unless they moderate",
    async (_label, user, expected) => {
      await expect(statuses(notOwnable, user, LIVE)).resolves.toEqual(expected);
    },
  );
});

describe("the follow permission matrix", () => {
  const app = (() => {
    const instance = new OpenAPIHono();
    instance.use("*", async (c, next) => {
      c.set("user", null as never);
      await next();
    });
    for (const { handler, route } of buildContentPublicRoutes(followTopics, {
      pluginId: PLUGIN_ID,
    })) {
      instance.openapi(route, handler);
    }
    instance.onError((error, c) =>
      error instanceof HTTPException
        ? error.getResponse()
        : c.json({ error: String(error) }, 500),
    );

    return instance;
  })();

  it.each(["GET", "PUT", "DELETE"])(
    "%s /{id}/follow answers 401 to a guest",
    async method => {
      const response = await app.request("/7/follow", {
        method,
        ...(method === "PUT"
          ? {
              body: JSON.stringify({}),
              headers: { "Content-Type": "application/json" },
            }
          : {}),
      });

      expect(response.status).toBe(401);
    },
  );
});

/**
 * A content type with a Recycle Bin: moving to the bin is its own gate, and
 * the legacy `DELETE` cannot be used to get around the bin's purge permission.
 */
describe("the Recycle Bin's generated routes", () => {
  const trashable = defineContentType({
    id: "test.trashable",
    tableName: "test_trashable",
    publication: true,
    trash: true,
    editorial: true,
    fields: { title: field.text({ required: true }) },
  });
  const trashModel = createContentModel(trashable);
  const trashRoutes = buildContentRoutes(trashModel, { pluginId: PLUGIN_ID });
  const trashApp = (() => {
    const instance = new OpenAPIHono();
    instance.use("*", async (c, next) => {
      c.set("admin", { user: adminUser });
      c.set("cache", cache);
      await next();
    });
    for (const { handler, route } of trashRoutes) {
      instance.openapi(route, handler);
    }
    instance.onError((error, c) =>
      error instanceof HTTPException
        ? error.getResponse()
        : c.json({ error: "handler" }, 500),
    );

    return instance;
  })();
  const send = async (method: string, path: string) =>
    await trashApp.request(path, {
      body: JSON.stringify({ expectedVersion: 1 }),
      headers: { "Content-Type": "application/json" },
      method,
    });
  const own = (permission: string): PermissionsStaffArgs => ({
    module: trashable.permissionModule,
    permission,
    plugin: PLUGIN_ID,
  });
  const purge: PermissionsStaffArgs = own("can_purge_trashed");

  it.each([
    [
      "POST /7/trash without can_trash",
      "POST",
      "/7/trash",
      [own("can_view"), own("can_delete")],
      [],
      403,
    ],
    [
      "POST /7/trash with can_trash",
      "POST",
      "/7/trash",
      [own("can_view"), own("can_trash")],
      [],
      "allowed",
    ],
    [
      "DELETE /7 with can_delete alone",
      "DELETE",
      "/7",
      [own("can_view"), own("can_delete")],
      [],
      403,
    ],
    [
      "DELETE /7 with can_delete and the moderator can_purge_trashed",
      "DELETE",
      "/7",
      [own("can_view"), own("can_delete")],
      [purge],
      "allowed",
    ],
  ] as const)(
    "%s",
    async (_label, method, path, admin, moderator, expected) => {
      await grant([...admin]);
      await grantStaffPermissions(cache, {
        permissions: [...moderator],
        type: "moderator",
        userId: adminUser.id,
      });
      const { status } = await send(method, path);

      if (expected === "allowed") expect(status).not.toBe(403);
      else expect(status).toBe(expected);
    },
  );
});
