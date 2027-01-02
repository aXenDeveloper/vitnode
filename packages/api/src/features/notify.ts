import type { Context } from "hono";

import { eq } from "drizzle-orm";
import { z } from "zod";

import type { EnvVitNode } from "@/middlewares/global.middleware";

import {
  findStaffPermissionCandidates,
  loadStaffPermissionsOfUsers,
} from "@/lib/check-staff-permission";
import { buildNotificationType } from "@/lib/notifications/registry";
import { hasStaffPermission } from "@/lib/staff-permission";

import type { FeatureRuntime, FeatureScope } from "./context";
import type {
  AnyFeatureRow,
  ResolvedFeature,
  ResolvedFeatureTable,
} from "./define";

import { humanize } from "./columns";
import { tableOf, toFeatureRow, withReferences } from "./context";
import { cartOf, isCreateField, referencesOf } from "./define";
import { isStaffOnly } from "./people";
import { FEATURE_PERMISSION, FEATURES_PLUGIN_ID } from "./plugin-id";
import { NAMES, rowUrl } from "./search";
import { inSentence } from "./steps";

/** Staff beyond these see what is new on the page itself. */
const MAX_STAFF = 100;
const SUBJECT = "features.row";
export const ADDED_NOTIFICATION = "features.added";
export const STATUS_NOTIFICATION = "features.status";

/** What the subject ids of a table's notifications start with. */
export const notificationSubject = (feature: string, table: string): string =>
  `${feature}/${table}/`;

/** Who hears of what members add: an order, an application, a comment. */
export type Answerer = "parentOwner" | "staff";

/** `null` for what nobody has to answer, such as a recipe. */
export const answererOf = ({
  columns,
  create,
  notify,
  read,
}: ResolvedFeatureTable): Answerer | null => {
  if (notify) return notify;
  if (create.by !== "member") return null;
  const status = Object.values(columns).find(({ steps }) => steps);
  if (status) {
    return status.decision?.by === "parentOwner" ? "parentOwner" : "staff";
  }

  if (read.by === "parentOwner") return read.by;

  // What a team reads is no message to staff.
  return [read, ...read.others].every(isStaffOnly) ? "staff" : null;
};

/** The choices of a member's row that others make: its status. */
export const statusColumnsOf = (table: ResolvedFeatureTable): string[] =>
  table.create.by === "staff"
    ? []
    : Object.entries(table.columns)
        .filter(
          ([key, column]) =>
            column.kind === "choice" && !isCreateField(table, key, column),
        )
        .map(([key]) => key);

/** What a row is called: its name, or that of what it refers to. */
export const rowTitle = (
  feature: ResolvedFeature,
  table: ResolvedFeatureTable,
  row: AnyFeatureRow,
): string => {
  const named = Object.entries(table.columns).filter(
    ([, { by, kind, multiline, optional }]) =>
      !optional &&
      by === undefined &&
      (kind === "ref" || (kind === "text" && !multiline)),
  );
  const [key, column] =
    named.find(([name, { kind }]) => kind === "text" && NAMES.has(name)) ??
    // An order is not called what its phone number is.
    (cartOf(table) ? undefined : named.at(0)) ??
    [];
  const value = key === undefined ? undefined : row[key];
  const parent = feature.tables.get(column?.table ?? "");
  if (parent && typeof value === "object" && value !== null) {
    return rowTitle(feature, parent, value as AnyFeatureRow);
  }

  return typeof value === "string" && value !== ""
    ? value
    : `#${String(row.id)}`;
};

const zodRow = z.object({
  feature: z.string(),
  id: z.number().int(),
  place: z.string(),
  table: z.string(),
  title: z.string(),
  url: z.string(),
});

const loadRow = async (
  c: Context<EnvVitNode>,
  runtime: FeatureRuntime,
  name: string,
  id: number,
): Promise<AnyFeatureRow | undefined> => {
  const db = c.get("db");
  const { pg } = tableOf(runtime, name);
  const [found] = await db.select().from(pg).where(eq(pg.id, id));
  if (!found) return undefined;

  return (
    await withReferences({ ...runtime, db }, name, [toFeatureRow(found)])
  ).at(0);
};

const parentOwnersOf = (
  table: ResolvedFeatureTable,
  row: AnyFeatureRow,
): number[] =>
  referencesOf(table).flatMap(
    ({ key }) => (row[key] as AnyFeatureRow | null)?.userId ?? [],
  );

/** Which of these members may manage the feature right now. */
const staffAmong = async (
  c: Context<EnvVitNode>,
  feature: string,
  userIds: readonly number[],
): Promise<number[]> => {
  const permissions = await loadStaffPermissionsOfUsers(c, {
    type: "moderator",
    userIds,
  });

  return userIds.filter(id => {
    const set = permissions.get(id);

    return (
      set !== undefined &&
      hasStaffPermission(set, {
        module: feature,
        permission: FEATURE_PERMISSION,
        plugin: FEATURES_PLUGIN_ID,
      })
    );
  });
};

const answerersOf = async (
  c: Context<EnvVitNode>,
  feature: ResolvedFeature,
  table: ResolvedFeatureTable,
  row: AnyFeatureRow,
): Promise<number[]> => {
  const answerer = answererOf(table);
  if (answerer === null) return [];
  if (answerer === "parentOwner") return parentOwnersOf(table, row);

  return await staffAmong(
    c,
    feature.name,
    await findStaffPermissionCandidates(c, {
      limit: MAX_STAFF,
      module: feature.name,
      permission: FEATURE_PERMISSION,
      plugin: FEATURES_PLUGIN_ID,
      type: "moderator",
    }),
  );
};

/**
 * Tells the author of a row when somebody changes its status, and whoever
 * answers such rows when there is a new one or its author calls it off.
 */
export const buildFeatureNotifications = (
  runtimes: readonly FeatureRuntime[],
) => {
  /** Still there, and for somebody who may still see it. */
  const access = async ({
    c,
    data,
    userIds,
  }: {
    c: Context<EnvVitNode>;
    data: z.infer<typeof zodRow>;
    userIds: number[];
  }): Promise<number[]> => {
    const runtime = runtimes.find(
      ({ feature }) => feature.name === data.feature,
    );
    const table = runtime?.feature.tables.get(data.table);
    if (!runtime || !table || userIds.length === 0) return [];
    const row = await loadRow(c, runtime, data.table, data.id);
    if (!row) return [];
    const involved = new Set([
      row.userId,
      ...(answererOf(table) === "parentOwner"
        ? parentOwnersOf(table, row)
        : []),
    ]);
    const others = userIds.filter(id => !involved.has(id));
    const staff =
      answererOf(table) === "staff" && others.length > 0
        ? await staffAmong(c, data.feature, others)
        : [];

    return userIds.filter(id => involved.has(id) || staff.includes(id));
  };

  const statusType = buildNotificationType({
    access,
    category: "content",
    defaults: { email: "immediate", inApp: true },
    description: "core.notifications.types.feature_status.description",
    email: true,
    icon: "check-circle",
    id: STATUS_NOTIFICATION,
    label: "core.notifications.types.feature_status.label",
    present: ({ data, t }) => ({
      body: data.place,
      target: data.url,
      title: t("core.notifications.types.feature_status.title", {
        title: data.title,
        value: data.value,
      }),
    }),
    schema: zodRow.extend({ value: z.string() }),
    subjectType: SUBJECT,
    version: 1,
  });
  const addedType = buildNotificationType({
    access,
    category: "content",
    defaults: { email: "daily", inApp: true },
    description: "core.notifications.types.feature_added.description",
    email: true,
    icon: "tray-arrow-down",
    id: ADDED_NOTIFICATION,
    label: "core.notifications.types.feature_added.label",
    present: ({ actors, data, t }) => ({
      target: data.url,
      title: t("core.notifications.types.feature_added.title", {
        name: actors[0]?.name ?? t("core.notifications.someone"),
        place: data.place,
        title: data.title,
      }),
    }),
    schema: zodRow,
    subjectType: SUBJECT,
    version: 1,
  });

  const subjectOf = (feature: string, table: string, id: number) => ({
    id: `${notificationSubject(feature, table)}${String(id)}`,
    type: SUBJECT,
  });

  const publish = async (
    c: Context<EnvVitNode>,
    { feature }: FeatureRuntime,
    table: ResolvedFeatureTable,
    row: AnyFeatureRow,
    { recipients, value }: { recipients: readonly number[]; value?: string },
  ) => {
    if (recipients.length === 0) return;
    const event = {
      idempotencyKey: crypto.randomUUID(),
      recipients,
      subject: subjectOf(feature.name, table.name, row.id),
    };
    const data = {
      feature: feature.name,
      id: row.id,
      place: humanize(table.name),
      table: table.name,
      title: rowTitle(feature, table, row),
      url: rowUrl(feature, table, row),
    };
    const notifications = c.get("notifications");
    await (value === undefined
      ? notifications.publish({ ...event, data, type: addedType })
      : notifications.publish({
          ...event,
          data: { ...data, value },
          type: statusType,
        }));
  };

  /** What was saved stays saved when nobody could be told. */
  const bestEffort = async (
    c: Context<EnvVitNode>,
    run: () => Promise<void>,
  ) => {
    try {
      await run();
    } catch (error) {
      await c
        .get("log")
        .error(
          `Feature notification failed: ${error instanceof Error ? error.message : String(error)}`,
        );
    }
  };

  return {
    /** After a member or a guest added a row. */
    added: async (
      c: Context<EnvVitNode>,
      runtime: FeatureRuntime,
      name: string,
      id: number,
    ) => {
      const { table } = tableOf(runtime, name);
      if (answererOf(table) === null) return;
      await bestEffort(c, async () => {
        const row = await loadRow(c, runtime, name, id);
        if (!row) return;
        await publish(c, runtime, table, row, {
          recipients: await answerersOf(c, runtime.feature, table, row),
        });
      });
    },
    /** After a row was changed, with the row as it was. */
    changed: async (
      c: Context<EnvVitNode>,
      { touched = [], viewer, ...runtime }: FeatureScope,
      name: string,
      before: AnyFeatureRow,
    ) => {
      const changes = [
        { before, id: before.id, table: name },
        ...touched.map(row => ({ ...row, before: undefined })),
      ].filter(
        change =>
          statusColumnsOf(tableOf(runtime, change.table).table).length > 0,
      );
      if (changes.length === 0) return;
      await bestEffort(c, async () => {
        for (const change of changes) {
          const { table } = tableOf(runtime, change.table);
          // react-doctor-disable-next-line react-doctor/async-await-in-loop
          const row = await loadRow(c, runtime, change.table, change.id);
          const key = statusColumnsOf(table).find(
            column => row?.[column] !== change.before?.[column],
          );
          if (!row || key === undefined) continue;
          await publish(c, runtime, table, row, {
            recipients:
              row.userId === viewer?.id
                ? await answerersOf(c, runtime.feature, table, row)
                : row.userId === null
                  ? []
                  : [row.userId],
            value: inSentence(String(row[key])),
          });
        }
      });
    },
    /** After a row was deleted: nothing to open any more. */
    removed: async (
      c: Context<EnvVitNode>,
      { feature }: FeatureRuntime,
      name: string,
      id: number,
    ) => {
      const table = feature.tables.get(name);
      if (
        !table ||
        (answererOf(table) === null && !statusColumnsOf(table).length)
      ) {
        return;
      }
      await bestEffort(c, async () => {
        await c.get("notifications").remove({
          subject: subjectOf(feature.name, name, id),
        });
      });
    },
    types: [statusType, addedType],
  };
};

export type FeatureNotifications = ReturnType<typeof buildFeatureNotifications>;
