import type { Context } from "hono";

import { z } from "@hono/zod-openapi";
import { eq, or } from "drizzle-orm";

import type { EnvVitNode } from "@/middlewares/global.middleware";

import { buildModule } from "@/lib/module";
import { definePersonalData } from "@/lib/personal-data";
import { buildApiPlugin } from "@/lib/plugin";
import { loadPublicPeople } from "@/lib/public-people";
import { buildRoute } from "@/lib/route";
import {
  type AdminStaffPermissionRef,
  defineStaffPermissions,
} from "@/lib/staff-permissions";
import { captchaMiddleware } from "@/middlewares/captcha.middleware";
import {
  MENTION_SUGGESTIONS_MAX,
  searchMentionCandidates,
} from "@/models/mentions/users";

import type { FeatureRuntime, FeatureScope } from "./context";
import type {
  AnyFeatureRow,
  ResolvedFeature,
  ResolvedFeatureTable,
} from "./define";
import type { FeatureNotifications } from "./notify";

import { previewFeatureRow } from "./claims";
import { createScope, FeatureError, tableOf } from "./context";
import { childrenOf, hasPreview } from "./define";
import { freeTimes } from "./free-times";
import { buildFeatureNotifications } from "./notify";
import { isStaffOnly, personColumnOf } from "./people";
import { FEATURE_PERMISSION, FEATURES_PLUGIN_ID } from "./plugin-id";
import {
  assertChooses,
  listFeatureRows,
  mayCreate,
  memberIds,
  withPeople,
} from "./read";
import {
  eraseDeletedFromSearch,
  featureSearchIndexers,
  syncFeatureSearch,
} from "./search";
import { slotOf } from "./slots";
import { buildFeatureTables } from "./tables";
import {
  createFeatureRow,
  removeFeatureRow,
  runFeatureAction,
  updateFeatureRow,
} from "./write";

/** The plugin that serves every feature in an app's `src/features`. */
export const featuresManifest = {
  author: null,
  description: "The features in this app’s src/features folder.",
  icon: "puzzle-piece",
  id: FEATURES_PLUGIN_ID,
  license: null,
  title: "Site features",
  version: null,
} as const;

const zodLine = z.object({
  id: z.number(),
  name: z.string(),
  price: z.number().nullable(),
  quantity: z.number(),
});
const zodRow = z.record(z.string(), z.unknown());
const zodProblem = z.object({
  field: z.string().optional(),
  message: z.string(),
});
const zodId = z.object({ id: z.coerce.number().int().positive() });
const problem = (description: string) => ({
  content: { "application/json": { schema: zodProblem } },
  description,
});
const problems = {
  400: problem("A value is wrong; `field` names it"),
  401: problem("Sign in required"),
  403: problem("Not allowed"),
  404: problem("The row does not exist, or is not visible to you"),
  409: problem("The row’s current state does not allow it"),
};

const jsonBody = {
  body: {
    content: { "application/json": { schema: zodRow } },
    required: true,
  },
};

/** Answers a {@link FeatureError} with its message, and nothing else with one. */
const answer = async <Result>(
  c: Context<EnvVitNode>,
  run: () => Promise<Result>,
) => {
  c.header("Cache-Control", "private, no-store");
  try {
    return { result: await run() };
  } catch (error) {
    if (!(error instanceof FeatureError)) throw error;

    return {
      refused: c.json(
        {
          ...(error.field === undefined ? {} : { field: error.field }),
          message: error.message,
        },
        error.status,
      ),
    };
  }
};

/** What staff change on someone else's row shows in the log of the staff they are. */
const recordStaffChange = async (
  c: Context<EnvVitNode>,
  { feature, viewer }: FeatureScope,
  { action, row, table }: { action: string; row: AnyFeatureRow; table: string },
) => {
  if (!viewer?.staff || row.userId === viewer.id) return;
  await c.get("audit").record(
    {
      action:
        `${feature.name.replaceAll("-", "_")}.${table}.${action}`.toLowerCase(),
      area: c.get("admin") ? "admin" : "moderator",
      target: { id: row.id, type: `${feature.name}.${table}`.toLowerCase() },
    },
    { bestEffort: true },
  );
};

/**
 * Guests pass the site's captcha, where there is one, in the header routes with
 * `withCaptcha` read it from. Members have passed it to sign up.
 */
const checkGuest = async (c: Context<EnvVitNode>, guests: boolean) => {
  if (!guests || c.get("user") || c.get("admin")) return;
  await captchaMiddleware()(c, async () => Promise.resolve());
};

const routesOf = (
  runtime: FeatureRuntime,
  table: string,
  notify: FeatureNotifications,
  /** What the same routes need below `/admin/`, for the AdminCP. */
  adminStaffPermission?: AdminStaffPermissionRef,
) => {
  const shared = {
    pluginId: FEATURES_PLUGIN_ID as typeof FEATURES_PLUGIN_ID,
    ...(adminStaffPermission === undefined ? {} : { adminStaffPermission }),
  };
  const tags = [runtime.feature.title];
  const { actions: named, guests } = tableOf(runtime, table).table;
  const actions = Object.keys(named);

  const list = buildRoute({
    ...shared,
    route: {
      method: "get",
      path: `/${table}`,
      responses: {
        200: {
          content: {
            "application/json": {
              schema: z.object({
                creates: z.boolean(),
                hasMore: z.boolean(),
                rows: z.array(zodRow),
                staff: z.boolean(),
              }),
            },
          },
          description:
            "The rows you may see, newest first unless `order` says otherwise",
        },
        ...problems,
      },
      tags,
    },
    handler: async c => {
      const { refused, result } = await answer(c, async () => {
        const scope = await createScope(c, runtime);
        const { hasMore, rows } = await listFeatureRows(
          scope,
          table,
          Object.fromEntries(new URL(c.req.url).searchParams),
        );

        return {
          creates: mayCreate(scope, table),
          hasMore,
          rows: withPeople(
            runtime.feature,
            table,
            rows,
            await loadPublicPeople(c, memberIds(runtime.feature, table, rows)),
          ),
          staff: scope.viewer?.staff === true,
        };
      });

      return refused ?? c.json(result, 200);
    },
  });

  const create = buildRoute({
    ...shared,
    rateLimit: "contentWrite",
    route: {
      method: "post",
      path: `/${table}`,
      request: jsonBody,
      responses: {
        201: {
          content: {
            "application/json": { schema: z.object({ id: z.number() }) },
          },
          description: "Added",
        },
        ...problems,
      },
      tags,
    },
    handler: async c => {
      await checkGuest(c, guests);
      const { refused, result } = await answer(c, async () => {
        const row = await createFeatureRow(
          await createScope(c, runtime),
          table,
          c.req.valid("json"),
        );
        await syncFeatureSearch(c, runtime, { action: "added", row, table });
        await notify.added(c, runtime, table, row.id);

        return row;
      });

      return refused ?? c.json(result, 201);
    },
  });

  const preview = buildRoute({
    ...shared,
    route: {
      method: "post",
      path: `/${table}/preview`,
      request: jsonBody,
      responses: {
        200: {
          content: {
            "application/json": {
              schema: z.object({
                lines: z.array(zodLine),
                problems: z.record(z.string(), z.string()),
                values: zodRow,
              }),
            },
          },
          description: "What the server would work out, nothing is saved",
        },
        ...problems,
      },
      tags,
    },
    handler: async c => {
      const { refused, result } = await answer(c, async () =>
        previewFeatureRow(
          await createScope(c, runtime),
          table,
          c.req.valid("json"),
        ),
      );

      return refused ?? c.json(result, 200);
    },
  });

  const people = buildRoute({
    ...shared,
    route: {
      method: "get",
      path: `/${table}/people`,
      request: {
        query: z.object({ search: z.string().trim().min(1).max(64) }),
      },
      responses: {
        200: {
          content: {
            "application/json": {
              schema: z.object({ people: z.array(zodRow) }),
            },
          },
          description: "Members to choose from, by name",
        },
        ...problems,
      },
      tags,
    },
    handler: async c => {
      const { refused, result } = await answer(c, async () => {
        assertChooses(await createScope(c, runtime), table);
        const found = await searchMentionCandidates(c, {
          limit: MENTION_SUGGESTIONS_MAX,
          term: c.req.valid("query").search,
        });
        const known = await loadPublicPeople(
          c,
          found.map(({ id }) => id),
        );

        return { people: found.flatMap(({ id }) => known.get(id) ?? []) };
      });

      return refused ?? c.json(result, 200);
    },
  });

  const times = buildRoute({
    ...shared,
    route: {
      method: "get",
      path: `/${table}/times`,
      request: {
        query: z.object({}).catchall(z.coerce.number().int().positive()),
      },
      responses: {
        200: {
          content: {
            "application/json": {
              schema: z.object({
                days: z.record(z.string(), z.array(z.string())),
              }),
            },
          },
          description: "The free times of each day that has any",
        },
        ...problems,
      },
      tags,
    },
    handler: async c => {
      const { refused, result } = await answer(c, async () => {
        const scope = await createScope(c, runtime);
        if (!mayCreate(scope, table)) {
          throw scope.viewer
            ? new FeatureError(403, "You can’t do this.")
            : new FeatureError(401, "Sign in first.");
        }
        const { except, ...values } = c.req.valid("query");

        return { days: await freeTimes(scope, table, values, except) };
      });

      return refused ?? c.json(result, 200);
    },
  });

  /** A route that changes one row and answers 204. */
  const change = (
    method: "delete" | "patch" | "post",
    suffix: string,
    action: string,
    run: (
      scope: FeatureScope,
      id: number,
      input: Record<string, unknown>,
    ) => Promise<AnyFeatureRow>,
  ) =>
    buildRoute({
      ...shared,
      rateLimit: "contentWrite",
      route: {
        method,
        path: `/${table}/{id}${suffix}`,
        request: {
          params: zodId,
          ...(method === "patch" ? jsonBody : {}),
        },
        responses: { 204: { description: "Done" }, ...problems },
        tags,
      },
      handler: async c => {
        const { refused } = await answer(c, async () => {
          const scope: FeatureScope = {
            ...(await createScope(c, runtime)),
            touched: [],
          };
          const input: unknown =
            method === "patch" ? await c.req.json() : undefined;
          const row = await run(
            scope,
            Number(c.req.param("id")),
            (input ?? {}) as Record<string, unknown>,
          );
          await recordStaffChange(c, scope, { action, row, table });
          await syncFeatureSearch(c, runtime, {
            action,
            isDeleted: method === "delete",
            row,
            table,
          });
          await (method === "delete"
            ? notify.removed(c, runtime, table, row.id)
            : notify.changed(c, scope, table, row));
        });

        return refused ?? c.body(null, 204);
      },
    });

  return [
    list,
    create,
    ...(hasPreview(tableOf(runtime, table).table) ? [preview] : []),
    ...(personColumnOf(tableOf(runtime, table).table) === undefined
      ? []
      : [people]),
    ...(slotOf(tableOf(runtime, table).table) ? [times] : []),
    change("patch", "", "updated", async (scope, id, input) =>
      updateFeatureRow(scope, table, id, input),
    ),
    change("delete", "", "removed", async (scope, id) =>
      removeFeatureRow(scope, table, id),
    ),
    ...actions.map(action =>
      change("post", `/${action}`, action, async (scope, id) =>
        runFeatureAction(scope, table, id, action),
      ),
    ),
  ];
};

/**
 * Whether a member's rows go with their account: places and votes, and rows
 * that were never public. What they published stays, without its author, and
 * so does what other rows depend on.
 */
const isErased = (feature: ResolvedFeature, table: ResolvedFeatureTable) =>
  !isStaffOnly(table.create) &&
  (!["everyone", "member"].includes(table.read.by) ||
    Object.values(table.columns).every(
      column => column.kind === "ref" || column.default !== undefined,
    )) &&
  childrenOf(feature, table.name).every(
    ({ column }) => column.onDelete !== "restrict",
  );

/** How the features take part in a member's data export and account deletion. */
const personalDataOf = (runtimes: readonly FeatureRuntime[]) =>
  definePersonalData({
    erase: async ({ tx, userId }) => {
      for (const runtime of runtimes) {
        const { feature, pg } = runtime;
        for (const table of feature.tables.values()) {
          const columns = pg.get(table.name);
          if (!columns || !isErased(feature, table)) continue;
          // One connection: a transaction runs its queries one by one anyway.
          // react-doctor-disable-next-line react-doctor/async-await-in-loop
          await tx.delete(columns).where(eq(columns.userId, userId));
        }
        // react-doctor-disable-next-line react-doctor/async-await-in-loop
        await eraseDeletedFromSearch(tx, runtime);
      }
    },
    export: async ({ c, userId }) =>
      Object.fromEntries(
        await Promise.all(
          runtimes.flatMap(({ feature, pg }) =>
            [...pg].map(
              async ([table, columns]) =>
                [
                  `${feature.name}.${table}`,
                  await c
                    .get("db")
                    .select()
                    .from(columns)
                    .where(
                      or(
                        eq(columns.userId, userId),
                        ...Object.entries(
                          feature.tables.get(table)?.columns ?? {},
                        ).flatMap(([key, { kind }]) =>
                          kind === "member" ? [eq(columns[key], userId)] : [],
                        ),
                      ),
                    ),
                ] as const,
            ),
          ),
        ),
      ),
  });

/** The API plugin that serves `features`, one module each. */
export const buildFeaturesPlugin = (
  features: readonly ResolvedFeature[],
  { timeZone }: { timeZone: string },
) => {
  const runtimes = features.map(feature => ({
    feature,
    pg: buildFeatureTables(feature),
    timeZone,
  }));

  const notify = buildFeatureNotifications(runtimes);
  const permissions = defineStaffPermissions(featuresManifest, {
    admin: Object.fromEntries(
      features.map(({ name }) => [name, [FEATURE_PERMISSION]]),
    ),
    moderator: Object.fromEntries(
      features.map(({ name }) => [name, [FEATURE_PERMISSION]]),
    ),
  });

  return buildApiPlugin({
    manifest: featuresManifest,
    modules: [
      ...runtimes.map(runtime =>
        buildModule({
          name: runtime.feature.name,
          pluginId: FEATURES_PLUGIN_ID,
          routes: [...runtime.feature.tables.keys()].flatMap(table =>
            routesOf(runtime, table, notify),
          ),
          searchIndexers: featureSearchIndexers(runtime),
        }),
      ),
      // The same for the AdminCP, whose session is not the site's.
      buildModule({
        modules: runtimes.map(runtime =>
          buildModule({
            name: runtime.feature.name,
            pluginId: FEATURES_PLUGIN_ID,
            routes: [...runtime.feature.tables.keys()].flatMap(table =>
              routesOf(
                runtime,
                table,
                notify,
                permissions.admin[runtime.feature.name].canManage,
              ),
            ),
          }),
        ),
        name: "admin",
        pluginId: FEATURES_PLUGIN_ID,
        routes: [],
      }),
    ],
    notificationTypes: notify.types,
    permissionStaff: permissions,
    personalData: personalDataOf(runtimes),
  });
};
