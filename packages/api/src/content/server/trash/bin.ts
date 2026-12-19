import type { SQL } from "drizzle-orm";
import type { Context } from "hono";

import {
  and,
  eq,
  getTableColumns,
  gte,
  inArray,
  lte,
  notInArray,
  or,
  sql,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import type { ContentTrashEntry, ContentTrashResult } from "../../trash";
import type { AnyContentModel } from "../model";
import type { ContentTrashEntryRow } from "./service";

import { core_content_containers } from "../../../database/content-containers";
import { core_content_trash } from "../../../database/content-trash";
import { core_users } from "../../../database/users";
import {
  checkStaffPermission,
  resolveStaffPermissions,
} from "../../../lib/check-staff-permission";
import { coreStaffPermissions } from "../../../lib/core-staff-permissions";
import { staffPermissionResources } from "../../../lib/staff-permission";
import { staffPermissionArgs } from "../../../lib/staff-permissions";
import { withPagination } from "../../../lib/with-pagination";
import { CONTENT_PERMISSIONS } from "../../const";
import { contentContainerSourceOf } from "../../containers/association";
import { expandContentContainerScope } from "../../containers/server/policy";
import { CONTENT_TRASH_CODES } from "../../trash-codes";
import { resolveContentActor } from "../actor";
import { contentDefinitionOf } from "../model";
import { contentTrashEffects } from "./effects";
import {
  CONTENT_TRASH_PURGE_LEASE_MS,
  ContentTrashRefusal,
  purgeTrashedContentRecord,
  restoreTrashedContentRecord,
  trashEntryContentId,
} from "./service";

/** One trash-enabled content type a viewer may see in the bin. */
export interface ContentTrashTypeScope {
  containerDefinitionId: null | string;
  /** `"all"`, or the container ids (of `containerDefinitionId`) they moderate. */
  containers: "all" | number[];
  model: AnyContentModel;
  pluginId: string;
}

/**
 * What one viewer may see and do in the Recycle Bin: the content types (and,
 * for a moderator, the containers) and the actions. Resolved once per
 * request, server-side, and applied to every list and every row an action
 * names. Never cached across requests.
 */
export interface ContentTrashScope {
  canPurge: boolean;
  canRestore: boolean;
  kind: "admin" | "moderator";
  types: ContentTrashTypeScope[];
  /** Entries of content types no installed plugin registers any more. */
  uninstalled: boolean;
}

const trashModels = (
  c: Context,
): { model: AnyContentModel; pluginId: string }[] =>
  (
    (c.get("core")?.contentModels ?? []) as {
      model: AnyContentModel;
      pluginId: string;
    }[]
  ).filter(entry => entry.model.definition.trash.enabled);

const adminCan = async (
  c: Context,
  ref: Parameters<typeof staffPermissionArgs>[0],
): Promise<boolean> =>
  await checkStaffPermission(c, { ...staffPermissionArgs(ref), type: "admin" });

/**
 * The AdminCP bin's scope: every trash-enabled content type the admin may
 * view (its own `can_view`), and the uninstalled entries for an admin who
 * may purge. Restore and purge follow `content_recycle_bin`.
 */
export const resolveAdminTrashScope = async (
  c: Context,
): Promise<ContentTrashScope> => {
  const bin = coreStaffPermissions.admin.content_recycle_bin;
  const [canRestore, canPurge] = await Promise.all([
    adminCan(c, bin.canRestore),
    adminCan(c, bin.canPurge),
  ]);
  const types: ContentTrashTypeScope[] = [];
  for (const { model, pluginId } of trashModels(c)) {
    const allowed = await checkStaffPermission(c, {
      module: model.definition.permissionModule,
      permission: CONTENT_PERMISSIONS.view,
      plugin: pluginId,
      type: "admin",
    });
    if (allowed) {
      types.push({
        containerDefinitionId: null,
        containers: "all",
        model,
        pluginId,
      });
    }
  }

  return {
    canPurge,
    canRestore,
    kind: "admin",
    types,
    uninstalled: canPurge,
  };
};

/**
 * A moderator's bin: the trash-enabled types they hold `can_restore_trashed`
 * for, limited to the containers their grant names. They restore; they never
 * purge.
 */
export const resolveModeratorTrashScope = async (
  c: Context,
): Promise<ContentTrashScope> => {
  const user = c.get("user");
  const empty: ContentTrashScope = {
    canPurge: false,
    canRestore: false,
    kind: "moderator",
    types: [],
    uninstalled: false,
  };
  if (!user) return empty;
  const set = await resolveStaffPermissions(c, { type: "moderator", user });
  if (!set.staff) return empty;

  const types: ContentTrashTypeScope[] = [];
  for (const { model, pluginId } of trashModels(c)) {
    const definition = contentDefinitionOf(model);
    const container = contentContainerSourceOf(definition)?.container;
    const family = container?.policies.enabled ? container.id : null;
    const check = {
      module: definition.permissionModule,
      permission: CONTENT_PERMISSIONS.restoreTrashed,
      plugin: pluginId,
    };
    // Unscoped grants (`family === null`) cover every record of the type.
    const resources = staffPermissionResources(set, check, family ?? "");
    if (resources === null) continue;
    types.push({
      containerDefinitionId: family,
      containers:
        family === null || resources === "all"
          ? "all"
          : await expandContentContainerScope(c.get("db"), family, resources),
      model,
      pluginId,
    });
  }

  return {
    canPurge: false,
    canRestore: types.length > 0,
    kind: "moderator",
    types,
    uninstalled: false,
  };
};

const NONE = sql`false`;

/** The rows of `core_content_trash` a scope covers, as one SQL condition. */
export const contentTrashScopeCondition = (
  c: Context,
  scope: ContentTrashScope,
): SQL => {
  const table = core_content_trash;
  const conditions: SQL[] = [];
  for (const type of scope.types) {
    const ofType = eq(table.contentTypeId, contentDefinitionOf(type.model).id);
    if (type.containers === "all") {
      conditions.push(ofType);
    } else if (type.containers.length > 0) {
      const scoped = and(
        ofType,
        eq(table.containerDefinitionId, type.containerDefinitionId ?? ""),
        inArray(table.containerId, type.containers),
      );
      if (scoped) conditions.push(scoped);
    }
  }
  if (scope.uninstalled) {
    const registered = (
      (c.get("core")?.contentModels ?? []) as { model: AnyContentModel }[]
    ).map(entry => entry.model.definition.id);
    conditions.push(
      registered.length > 0
        ? notInArray(table.contentTypeId, registered)
        : sql`true`,
    );
  }

  return conditions.length > 0 ? (or(...conditions) ?? NONE) : NONE;
};

/** The bin list's filters. Every one narrows; none widens the scope. */
export interface ContentTrashListFilters {
  containerId?: number;
  contentTypeIds?: string[];
  expiresBefore?: Date;
  trashedBy?: number;
  trashedFrom?: Date;
  trashedTo?: Date;
}

const filterCondition = (filters: ContentTrashListFilters): SQL | undefined => {
  const table = core_content_trash;

  return and(
    filters.contentTypeIds?.length
      ? inArray(table.contentTypeId, filters.contentTypeIds)
      : undefined,
    filters.containerId === undefined
      ? undefined
      : eq(table.containerId, filters.containerId),
    filters.trashedBy === undefined
      ? undefined
      : eq(table.trashedBy, filters.trashedBy),
    filters.trashedFrom ? gte(table.trashedAt, filters.trashedFrom) : undefined,
    filters.trashedTo ? lte(table.trashedAt, filters.trashedTo) : undefined,
    filters.expiresBefore
      ? lte(table.expiresAt, filters.expiresBefore)
      : undefined,
  );
};

const parentEntry = alias(core_content_trash, "parent_trash");

/**
 * One page of the bin for a scope: filters, title search and cursor
 * pagination over `core_content_trash`, with who trashed each entry, its
 * container and whether its parent is in the bin too.
 */
export const listContentTrash = async (
  c: Context,
  scope: ContentTrashScope,
  {
    filters,
    query,
  }: {
    filters: ContentTrashListFilters;
    query: {
      cursor?: string;
      first?: string;
      last?: string;
      order?: "asc" | "desc";
      orderBy?: "expiresAt" | "trashedAt";
      page?: string;
      search?: string;
    };
  },
) => {
  const table = core_content_trash;
  const data = await withPagination({
    c,
    orderBy: {
      column: query.orderBy === "expiresAt" ? table.expiresAt : table.trashedAt,
      order: query.order ?? (query.orderBy === "expiresAt" ? "asc" : "desc"),
    },
    params: {
      query: {
        cursor: query.cursor,
        first: query.first,
        last: query.last,
        page: query.page,
        search: query.search,
      },
    },
    primaryCursor: table.id,
    query: async ({ cursorSelection, limit, offset, orderBy, where }) =>
      await c
        .get("db")
        .select({
          ...cursorSelection,
          ...getTableColumns(table),
          containerName: core_content_containers.name,
          parentTrashedId: parentEntry.id,
          trashedByName: core_users.name,
        })
        .from(table)
        .leftJoin(core_users, eq(core_users.id, table.trashedBy))
        .leftJoin(
          core_content_containers,
          eq(core_content_containers.id, table.containerId),
        )
        .leftJoin(
          parentEntry,
          and(
            eq(parentEntry.contentTypeId, table.parentContentTypeId),
            eq(parentEntry.itemId, table.parentItemId),
          ),
        )
        .where(where)
        .orderBy(orderBy)
        .limit(limit)
        .offset(offset),
    search: [table.title],
    table,
    where: and(contentTrashScopeCondition(c, scope), filterCondition(filters)),
  });

  const installed = new Set(
    ((c.get("core")?.contentModels ?? []) as { model: AnyContentModel }[]).map(
      entry => entry.model.definition.id,
    ),
  );

  return {
    edges: data.edges.map(
      ({
        containerName,
        parentTrashedId,
        trashedByName,
        ...entry
      }): ContentTrashEntry =>
        toContentTrashEntry(entry, {
          containerName: containerName ?? null,
          installed: installed.has(entry.contentTypeId),
          parentTrashed: parentTrashedId != null,
          // A purge holds the entry while its lease lasts; a crashed one stops
          // blocking after it.
          purging:
            entry.purgeStartedAt instanceof Date &&
            Date.now() - entry.purgeStartedAt.getTime() <
              CONTENT_TRASH_PURGE_LEASE_MS,
          trashedByName: trashedByName ?? null,
        }),
    ),
    pageInfo: data.pageInfo,
  };
};

/** A bin entry row as the API returns it. */
export const toContentTrashEntry = (
  entry: ContentTrashEntryRow,
  extra: {
    containerName: null | string;
    installed: boolean;
    parentTrashed: boolean;
    purging: boolean;
    trashedByName: null | string;
  },
): ContentTrashEntry => ({
  container:
    entry.containerId !== null && entry.containerDefinitionId !== null
      ? {
          definitionId: entry.containerDefinitionId,
          id: entry.containerId,
          name: extra.containerName,
        }
      : null,
  contentTypeId: entry.contentTypeId,
  expiresAt: entry.expiresAt.toISOString(),
  id: entry.id,
  installed: extra.installed,
  itemId: entry.itemId,
  parent:
    entry.parentContentTypeId !== null && entry.parentItemId !== null
      ? {
          contentTypeId: entry.parentContentTypeId,
          itemId: entry.parentItemId,
          trashed: extra.parentTrashed,
        }
      : null,
  pluginId: entry.pluginId,
  priorState: entry.priorState,
  purgeAttempts: entry.purgeAttempts,
  purgeError: entry.purgeError,
  purging: extra.purging,
  reason: entry.reason,
  title: entry.title,
  trashedAt: entry.trashedAt.toISOString(),
  trashedBy:
    entry.trashedBy !== null && extra.trashedByName !== null
      ? { id: entry.trashedBy, name: extra.trashedByName }
      : null,
});

/**
 * The entries a request names, kept only when the scope covers them. An id
 * outside the scope is indistinguishable from one that does not exist.
 */
export const findScopedTrashEntries = async (
  c: Context,
  scope: ContentTrashScope,
  ids: readonly number[],
): Promise<Map<number, ContentTrashEntryRow>> => {
  if (ids.length === 0) return new Map();
  const rows = await c
    .get("db")
    .select()
    .from(core_content_trash)
    .where(
      and(
        inArray(core_content_trash.id, [...new Set(ids)]),
        contentTrashScopeCondition(c, scope),
      ),
    );

  return new Map(rows.map(row => [row.id, row]));
};

const typeOf = (
  scope: ContentTrashScope,
  entry: ContentTrashEntryRow,
): ContentTrashTypeScope | undefined =>
  scope.types.find(type => type.model.definition.id === entry.contentTypeId);

const refusalOf = (id: number, error: unknown): ContentTrashResult => {
  if (error instanceof ContentTrashRefusal) {
    return {
      code: error.code,
      ...(Object.keys(error.details).length > 0
        ? { details: error.details }
        : {}),
      id,
      ok: false,
    };
  }
  throw error;
};

/**
 * Restores each named entry in turn - every one its own transaction, so one
 * refusal never rolls back another - and runs its effects after its commit.
 * Returns one outcome per id, in the order given.
 */
export const restoreContentTrashEntries = async (
  c: Context,
  scope: ContentTrashScope,
  ids: readonly number[],
): Promise<ContentTrashResult[]> => {
  const entries = await findScopedTrashEntries(c, scope, ids);
  const actor = resolveContentActor(c);
  const results: ContentTrashResult[] = [];

  for (const id of ids) {
    const entry = entries.get(id);
    const type = entry ? typeOf(scope, entry) : undefined;
    if (!entry || !scope.canRestore) {
      results.push({ code: CONTENT_TRASH_CODES.notFound, id, ok: false });
      continue;
    }
    if (!type) {
      results.push({
        code: CONTENT_TRASH_CODES.typeNotInstalled,
        id,
        ok: false,
      });
      continue;
    }
    const itemId = trashEntryContentId(type.model, entry.itemId);
    if (itemId === null) {
      results.push({ code: CONTENT_TRASH_CODES.notFound, id, ok: false });
      continue;
    }

    try {
      const outcome = await restoreTrashedContentRecord(
        c,
        { model: type.model, pluginId: type.pluginId },
        itemId,
        { actor, operationId: entry.operationId },
      );
      await contentTrashEffects(
        c,
        { model: type.model, pluginId: type.pluginId },
        {
          action: "untrashed",
          actorUserId: actor.userId,
          isPublic: outcome.isPublic,
          operationId: entry.operationId,
          row: outcome.row,
        },
      );
      results.push({ code: null, id, ok: true });
    } catch (error) {
      results.push(refusalOf(id, error));
    }
  }

  return results;
};

/**
 * Purges each named entry for good, after checking it against the impact the
 * person confirmed (`expectedDescendants`). Admin-only: a moderator scope has
 * no `canPurge`. One outcome per item, in the order given.
 */
export const purgeContentTrashEntries = async (
  c: Context,
  scope: ContentTrashScope,
  items: readonly { expectedDescendants: number; id: number }[],
): Promise<ContentTrashResult[]> => {
  const entries = await findScopedTrashEntries(
    c,
    scope,
    items.map(item => item.id),
  );
  const results: ContentTrashResult[] = [];

  for (const { expectedDescendants, id } of items) {
    const entry = entries.get(id);
    const type = entry ? typeOf(scope, entry) : undefined;
    if (!entry || !scope.canPurge) {
      results.push({ code: CONTENT_TRASH_CODES.notFound, id, ok: false });
      continue;
    }
    if (!type) {
      results.push({
        code: CONTENT_TRASH_CODES.typeNotInstalled,
        id,
        ok: false,
      });
      continue;
    }
    const itemId = trashEntryContentId(type.model, entry.itemId);
    if (itemId === null) {
      results.push({ code: CONTENT_TRASH_CODES.notFound, id, ok: false });
      continue;
    }

    try {
      await purgeTrashedContentRecord(
        c,
        { model: type.model, pluginId: type.pluginId },
        itemId,
        { expectedDescendants, operationId: entry.operationId },
      );
      results.push({ code: null, id, ok: true });
    } catch (error) {
      results.push(refusalOf(id, error));
    }
  }

  return results;
};
