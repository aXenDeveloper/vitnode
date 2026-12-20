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
import { resolveStaffPermissions } from "../../../lib/check-staff-permission";
import { staffPermissionResources } from "../../../lib/staff-permission";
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

/**
 * Which records of one content type a grant reaches: every record (`"all"`),
 * the records filed in these containers, or none (`null`).
 */
export type ContentTrashCoverage = "all" | null | number[];

/** One trash-enabled content type a moderator may act on in the bin. */
export interface ContentTrashTypeScope {
  /** The container collection the grants are scoped by, or `null` when unscoped. */
  containerDefinitionId: null | string;
  model: AnyContentModel;
  pluginId: string;
  /** Where `can_purge_trashed` reaches. */
  purge: ContentTrashCoverage;
  /** Where `can_restore_trashed` reaches. */
  restore: ContentTrashCoverage;
}

/**
 * What one moderator may see and do in the Recycle Bin: per content type, the
 * containers their restore and purge grants cover. An entry is listed when
 * either grant covers it. Resolved once per request, server-side, and applied
 * to every list and every row an action names. Never cached across requests.
 */
export interface ContentTrashScope {
  types: ContentTrashTypeScope[];
  /**
   * Entries of content types no installed plugin registers any more. Only the
   * root moderator sees them, to decide what to do; nobody can act on them.
   */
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
  ).filter(entry => contentDefinitionOf(entry.model).trash.enabled);

/**
 * The ModCP bin's scope for the signed-in member: the trash-enabled types they
 * hold `can_restore_trashed` or `can_purge_trashed` for, each limited to the
 * containers the grant names. Empty for a member who is not a moderator.
 */
export const resolveModeratorTrashScope = async (
  c: Context,
): Promise<ContentTrashScope> => {
  const user = c.get("user");
  const empty: ContentTrashScope = { types: [], uninstalled: false };
  if (!user) return empty;
  const set = await resolveStaffPermissions(c, { type: "moderator", user });
  if (!set.staff) return empty;

  const types: ContentTrashTypeScope[] = [];
  for (const { model, pluginId } of trashModels(c)) {
    const definition = contentDefinitionOf(model);
    const container = contentContainerSourceOf(definition)?.container;
    const family = container?.policies.enabled ? container.id : null;
    const coverage = async (
      permission: string,
    ): Promise<ContentTrashCoverage> => {
      // Unscoped grants (`family === null`) cover every record of the type.
      const resources = staffPermissionResources(
        set,
        { module: definition.permissionModule, permission, plugin: pluginId },
        family ?? "",
      );
      if (resources === null) return null;
      if (family === null || resources === "all") return "all";

      return await expandContentContainerScope(c.get("db"), family, resources);
    };
    const restore = await coverage(CONTENT_PERMISSIONS.restoreTrashed);
    const purge = await coverage(CONTENT_PERMISSIONS.purgeTrashed);
    if (restore === null && purge === null) continue;
    types.push({
      containerDefinitionId: family,
      model,
      pluginId,
      purge,
      restore,
    });
  }

  return { types, uninstalled: set.root };
};

const NONE = sql`false`;

const coverageCondition = (
  type: ContentTrashTypeScope,
  coverage: ContentTrashCoverage,
): SQL | undefined => {
  const table = core_content_trash;
  const ofType = eq(table.contentTypeId, contentDefinitionOf(type.model).id);
  if (coverage === null) return undefined;
  if (coverage === "all") return ofType;
  if (coverage.length === 0) return undefined;

  return and(
    ofType,
    eq(table.containerDefinitionId, type.containerDefinitionId ?? ""),
    inArray(table.containerId, coverage),
  );
};

/** Whether a grant's coverage reaches one bin entry. */
export const contentTrashCovers = (
  type: ContentTrashTypeScope,
  coverage: ContentTrashCoverage,
  entry: Pick<ContentTrashEntryRow, "containerDefinitionId" | "containerId">,
): boolean =>
  coverage === "all" ||
  (coverage !== null &&
    entry.containerDefinitionId === type.containerDefinitionId &&
    entry.containerId !== null &&
    coverage.includes(entry.containerId));

/** The rows of `core_content_trash` a scope lists, as one SQL condition. */
export const contentTrashScopeCondition = (
  c: Context,
  scope: ContentTrashScope,
): SQL => {
  const table = core_content_trash;
  const conditions: SQL[] = [];
  for (const type of scope.types) {
    for (const coverage of [type.restore, type.purge]) {
      const condition = coverageCondition(type, coverage);
      if (condition) conditions.push(condition);
    }
  }
  if (scope.uninstalled) {
    const registered = (
      (c.get("core")?.contentModels ?? []) as { model: AnyContentModel }[]
    ).map(entry => contentDefinitionOf(entry.model).id);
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
      entry => contentDefinitionOf(entry.model).id,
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
          ...actionsOf(scope, entry),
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

/** What the viewer may do with one entry, so the ModCP shows only those buttons. */
const actionsOf = (
  scope: ContentTrashScope,
  entry: ContentTrashEntryRow,
): { canPurge: boolean; canRestore: boolean } => {
  const type = typeOf(scope, entry);

  return {
    canPurge: type ? contentTrashCovers(type, type.purge, entry) : false,
    canRestore: type ? contentTrashCovers(type, type.restore, entry) : false,
  };
};

/** A bin entry row as the API returns it. */
export const toContentTrashEntry = (
  entry: ContentTrashEntryRow,
  extra: {
    canPurge: boolean;
    canRestore: boolean;
    containerName: null | string;
    installed: boolean;
    parentTrashed: boolean;
    purging: boolean;
    trashedByName: null | string;
  },
): ContentTrashEntry => ({
  canPurge: extra.canPurge,
  canRestore: extra.canRestore,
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
  scope.types.find(
    type => contentDefinitionOf(type.model).id === entry.contentTypeId,
  );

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
    if (!entry) {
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
    // Listed through the purge grant, but restoring needs its own.
    if (!contentTrashCovers(type, type.restore, entry)) {
      results.push({ code: CONTENT_TRASH_CODES.forbidden, id, ok: false });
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
 * person confirmed (`expectedDescendants`). Each entry needs the moderator's
 * `can_purge_trashed` for its container. One outcome per item, in the order
 * given.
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
    if (!entry) {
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
    if (!contentTrashCovers(type, type.purge, entry)) {
      results.push({ code: CONTENT_TRASH_CODES.forbidden, id, ok: false });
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
