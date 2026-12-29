import type {
  PermissionStaffConfig,
  PermissionStaffEntryInput,
  PermissionStaffModulesInput,
} from "../lib/permission-staff";
import type { AdminStaffPermissionRef } from "../lib/staff-permissions";
import type { ContentId } from "./ids";
import type { AnyContentTypeDefinition } from "./types";

import { declaredStaffPermission } from "../lib/staff-permissions";
import {
  CONTENT_ADMIN_CREATE_SEGMENT,
  CONTENT_ADMIN_EDIT_SEGMENT,
  CONTENT_EDITORIAL_FIELDS,
  CONTENT_PERMISSIONS,
  CONTENT_PUBLICATION_FIELDS,
  CONTENT_SYSTEM_FIELDS,
  coreAdminPathIssue,
  isFilterableFieldKind,
  RESERVED_FILTER_KEYS,
} from "./const";
import { contentContainerSourceOf } from "./containers/association";
import { ContentEngineError } from "./errors";
import { contentIdKey } from "./id-key";
import { partitionContentFields } from "./localization";

/** A definition plus the plugin that registered it. */
export interface RegisteredContentType {
  definition: AnyContentTypeDefinition;
  pluginId: string;
}

const describe = (entry: RegisteredContentType): string =>
  `${entry.pluginId} -> ${entry.definition.id}`;

const describeIndexOwner = (owner: IndexOwner): string =>
  `${describe(owner.entry)} (table "${owner.entry.definition.tableName}", columns [${owner.columns.join(", ")}])`;

interface IndexOwner {
  columns: string[];
  entry: RegisteredContentType;
}

/** A physical table name, and the field or content type that generated it. */
interface TableOwner {
  entry: RegisteredContentType;
  /** How the name came about, for an error message somebody has to act on. */
  origin: string;
}

const describeTableOwner = (owner: TableOwner): string =>
  `${describe(owner.entry)} (${owner.origin})`;

/**
 * Every physical table one content type puts into the schema. Junction and
 * child table names are generated from a field name and clamped to 63
 * characters, so two content types can reach the same one without either author
 * writing it down, and both would then read and write one table.
 */
const physicalTables = (
  entry: RegisteredContentType,
): { name: string; origin: string }[] => {
  const { definition } = entry;

  return [
    { name: definition.tableName, origin: "its base table" },
    ...(definition.localization.enabled
      ? [
          {
            name: definition.localization.translationTableName,
            origin: "its translation table",
          },
        ]
      : []),
    ...definition.advanced.junctions.map(junction => ({
      name: junction.tableName,
      origin: `the junction table of "${junction.field}"`,
    })),
    ...definition.advanced.repeatables.map(repeatable => ({
      name: repeatable.tableName,
      origin: `the child table of "${repeatable.field}"`,
    })),
    ...(definition.provenance.attributions
      ? [
          {
            name: definition.provenance.attributions.tableName,
            origin: "its attributions table",
          },
        ]
      : []),
    ...(definition.provenance.fileBindings
      ? [
          {
            name: definition.provenance.fileBindings.tableName,
            origin: "its file bindings table",
          },
        ]
      : []),
  ];
};

/**
 * Every index and constraint name one content type puts into the schema. They
 * are unique per schema in Postgres, and generated ones are clamped like the
 * tables, so a collision fails the migration or constrains the wrong table.
 */
const physicalIndexes = (
  entry: RegisteredContentType,
): { columns: string[]; name: string }[] => {
  const { definition } = entry;
  const { attributions, fileBindings } = definition.provenance;

  return [
    ...definition.indexes.map(index => ({
      columns: index.on,
      name: index.name,
    })),
    ...definition.localization.translationIndexes.map(index => ({
      columns: index.on,
      name: index.name,
    })),
    ...definition.advanced.junctions.flatMap(junction => [
      {
        columns: [`${junction.field} primary key`],
        name: junction.primaryKeyName,
      },
      {
        columns: [`${junction.field} position`],
        name: junction.positionIndexName,
      },
      {
        columns: [`${junction.field} target`],
        name: junction.relatedIndexName,
      },
    ]),
    ...definition.advanced.repeatables.map(repeatable => ({
      columns: [`${repeatable.field} position`],
      name: repeatable.positionIndexName,
    })),
    ...(attributions
      ? [
          {
            columns: ["attributions primary key"],
            name: attributions.primaryKeyName,
          },
        ]
      : []),
    ...(fileBindings
      ? [
          fileBindings.fileIndexName,
          fileBindings.itemIndexName,
          fileBindings.localeKeyName,
          fileBindings.sharedKeyName,
        ].map(name => ({ columns: ["file bindings"], name }))
      : []),
  ];
};

/**
 * Validates a set of content types coming from one or more plugins. Runs at
 * boot (or at plugin build time), never per request. Returns the entries sorted
 * by id, so registries stay deterministic across processes.
 *
 * The only place that sees every installed content type at once, so it catches
 * schema-wide clashes of table and index names. Permission modules and public
 * paths are checked per plugin, because the plugin id is part of their key.
 * Delivery and admin paths carry no plugin id, so they are site-wide - see
 * `byDeliveryPath` and `byAdminPath`.
 */
export const validateContentTypes = (
  entries: RegisteredContentType[],
): RegisteredContentType[] => {
  const byId = new Map<string, RegisteredContentType>();
  const byTable = new Map<string, TableOwner>();
  const byPermission = new Map<string, RegisteredContentType>();
  const byPublicPath = new Map<string, RegisteredContentType>();
  /**
   * Delivery paths, keyed by the path alone. Two plugins may both publish
   * `articles`, as a generated API route is `/api/{pluginId}/content/{path}`,
   * but a canonical delivery URL is `/articles/{slug}` and can have only one
   * owner.
   */
  const byDeliveryPath = new Map<string, RegisteredContentType>();
  /**
   * AdminCP paths, keyed by the path alone: `/admin/{admin.path}` has no plugin
   * id and one catch-all route serves every content type, so of two sharing a
   * path the second would have no AdminCP at all.
   */
  const byAdminPath = new Map<string, RegisteredContentType>();
  const byIndexName = new Map<string, IndexOwner>();

  for (const entry of entries) {
    const { definition, pluginId } = entry;

    const duplicateId = byId.get(definition.id);
    if (duplicateId) {
      throw new ContentEngineError(
        `Duplicate content type id, registered by both ${describe(duplicateId)} and ${describe(entry)}.`,
        { contentTypeId: definition.id },
      );
    }
    byId.set(definition.id, entry);

    // Base, translation, junction and child tables share one Postgres
    // namespace, so they share one map. The shortening clamp makes a collision
    // reachable with two long names that differ only past character 63, which
    // Postgres truncates silently.
    for (const { name, origin } of physicalTables(entry)) {
      const owner = byTable.get(name);
      if (owner) {
        throw new ContentEngineError(
          `Table "${name}" is claimed by both ${describeTableOwner(owner)} and ${describeTableOwner({ entry, origin })}. Two content types cannot share a physical table - rename one of them, or the field that generates it.`,
          { contentTypeId: definition.id },
        );
      }
      byTable.set(name, { entry, origin });
    }

    // Permission modules are scoped per plugin, so only a collision inside one
    // is ambiguous.
    const permissionKey = `${pluginId}:${definition.permissionModule}`;
    const duplicatePermission = byPermission.get(permissionKey);
    if (duplicatePermission) {
      throw new ContentEngineError(
        `Permission module "${definition.permissionModule}" is derived by both ${describe(duplicatePermission)} and ${describe(entry)}. Set \`admin.permissionModule\` on one of them.`,
        { contentTypeId: definition.id },
      );
    }
    byPermission.set(permissionKey, entry);

    const adminPath = definition.admin.path;
    const corePathIssue = coreAdminPathIssue(adminPath, describe(entry));
    if (corePathIssue) {
      throw new ContentEngineError(corePathIssue, {
        contentTypeId: definition.id,
      });
    }

    const duplicateAdminPath = byAdminPath.get(adminPath);
    if (duplicateAdminPath) {
      throw new ContentEngineError(
        `AdminCP path "${adminPath}" is claimed by both ${describe(duplicateAdminPath)} and ${describe(entry)}. One catch-all route serves /admin/${adminPath}, so only one of them would have a screen - give one a different \`admin.path\`.`,
        { contentTypeId: definition.id },
      );
    }
    byAdminPath.set(adminPath, entry);

    assertFilterKeys(definition);

    // Scoped per plugin, because the route `/api/{pluginId}/content/{path}` is:
    // two plugins may both publish "articles", but inside one plugin they
    // collide.
    if (definition.publicApi.enabled) {
      const path = definition.publicApi.path;
      const pathKey = `${pluginId}:${path}`;
      const duplicatePath = byPublicPath.get(pathKey);
      if (duplicatePath) {
        throw new ContentEngineError(
          `Public path "${path}" is claimed by both ${describe(duplicatePath)} and ${describe(entry)}. Give one of them a different \`publicApi.path\`.`,
          { contentTypeId: definition.id },
        );
      }
      byPublicPath.set(pathKey, entry);

      // Delivery is the exception: its canonical URLs are site paths built from
      // `publicApi.path` with no plugin id, so two delivery-enabled content
      // types sharing a path would give one URL two owners - two resolvers, two
      // sitemaps and one ambiguous slug reservation.
      if (definition.delivery.enabled) {
        const duplicateDeliveryPath = byDeliveryPath.get(path);
        if (duplicateDeliveryPath) {
          throw new ContentEngineError(
            `Delivery path "${path}" is claimed by both ${describe(duplicateDeliveryPath)} and ${describe(entry)}. Delivery paths are site-wide public namespaces and must be globally unique - give one of them a different \`publicApi.path\`, or turn \`delivery\` off on one of them.`,
            { contentTypeId: definition.id },
          );
        }
        byDeliveryPath.set(path, entry);
      }
    }

    // `resolveContentIndexes` rejects a collision inside one content type, but
    // Postgres index names are unique per schema, so two content types cannot
    // share one either. Generated junction and repeatable names are checked
    // too.
    for (const index of physicalIndexes(entry)) {
      const owner = byIndexName.get(index.name);
      if (owner) {
        throw new ContentEngineError(
          `Index name "${index.name}" is used by both ${describeIndexOwner(owner)} and ${describeIndexOwner({ columns: index.columns, entry })}. Postgres index names are unique per schema, so rename one of them.`,
          { contentTypeId: definition.id },
        );
      }
      byIndexName.set(index.name, { columns: index.columns, entry });
    }
  }

  for (const entry of entries) {
    const { definition } = entry;
    const from = definition.access?.from;
    if (!from) continue;

    const descriptor = definition.fields[from];
    const targetId =
      descriptor?.kind === "relation" ? descriptor.target().id : undefined;
    const target = targetId === undefined ? undefined : byId.get(targetId);
    if (!target?.definition.access?.scope.enabled) {
      throw new ContentEngineError(
        `${describe(entry)} takes its access from "${from}", but ${targetId === undefined ? "that field is not a relation" : `"${targetId}" is not a registered content type with \`access: { scope }\``}. Its records would be readable by everyone - point \`access.from\` at a scope content type.`,
        { contentTypeId: definition.id },
      );
    }
  }

  return [...entries].sort((a, b) =>
    a.definition.id.localeCompare(b.definition.id),
  );
};

const reservedFilterKeys: readonly string[] = RESERVED_FILTER_KEYS;

/**
 * A field named `search`, `cursor`, `first`, ... would shadow a pagination
 * query parameter on the generated list route.
 */
const assertFilterKeys = (definition: AnyContentTypeDefinition): void => {
  const fields = definition.fields;
  const clash = Object.keys(fields).find(name =>
    reservedFilterKeys.includes(name),
  );

  if (clash !== undefined) {
    throw new ContentEngineError(
      `Field "${clash}" collides with the "${clash}" pagination query parameter. Rename the field.`,
      { contentTypeId: definition.id },
    );
  }
};

export const findContentTypeById = (
  entries: readonly RegisteredContentType[],
  id: string,
): RegisteredContentType | undefined =>
  entries.find(entry => entry.definition.id === id);

export const contentTypeToPath = (id: string): string =>
  id.split(".").join("/");

export type ContentAdminAddressable = Pick<AnyContentTypeDefinition, "admin">;

/** `/admin/blog/articles` */
export const contentAdminHref = (definition: ContentAdminAddressable): string =>
  `/admin/${definition.admin.path}`;

/**
 * `/admin/blog/articles/create` - the generated create page. Only meaningful
 * for a content type whose `admin.create.mode` is `page`; the resolver refuses
 * it otherwise.
 */
export const contentCreateHref = (
  definition: ContentAdminAddressable,
): string => `${contentAdminHref(definition)}/${CONTENT_ADMIN_CREATE_SEGMENT}`;

/** `/admin/blog/articles/42/edit` - the generated edit **page**. */
export const contentEditHref = (
  definition: ContentAdminAddressable,
  itemId: ContentId,
): string =>
  `${contentAdminHref(definition)}/${contentIdKey(itemId)}/${CONTENT_ADMIN_EDIT_SEGMENT}`;

/**
 * The edit URL with `{id}` still in it, for a screen whose identifier only
 * exists once the mutation has answered.
 */
export const contentEditHrefTemplate = (
  definition: ContentAdminAddressable,
): string => contentEditHref(definition, CONTENT_EDIT_HREF_PLACEHOLDER);

/** The token {@link contentEditHrefTemplate} leaves behind for the client. */
export const CONTENT_EDIT_HREF_PLACEHOLDER = "{id}";

/**
 * The permissions every content type gets. `can_view` gates the list and the
 * nav item, and the writes depend on it, so a role cannot create rows it cannot
 * see. `can_publish` is added only with publication and depends on `can_view`
 * alone, so "may publish but not edit" is expressible.
 */
export const contentPermissionEntries = (
  definition?: AnyContentTypeDefinition,
): PermissionStaffEntryInput[] => [
  CONTENT_PERMISSIONS.view,
  {
    dependsOn: [CONTENT_PERMISSIONS.view],
    permission: CONTENT_PERMISSIONS.create,
  },
  {
    dependsOn: [CONTENT_PERMISSIONS.view],
    permission: CONTENT_PERMISSIONS.edit,
  },
  {
    dependsOn: [CONTENT_PERMISSIONS.view],
    permission: CONTENT_PERMISSIONS.delete,
  },
  ...(definition?.publication.enabled
    ? [
        {
          dependsOn: [CONTENT_PERMISSIONS.view],
          permission: CONTENT_PERMISSIONS.publish,
        },
      ]
    : []),
  ...(definition?.visibility.enabled
    ? [
        {
          dependsOn: [CONTENT_PERMISSIONS.view],
          permission: CONTENT_PERMISSIONS.hide,
        },
      ]
    : []),
  // Moving can change who may read a record, so it has its own gate.
  ...(definition?.move.enabled
    ? [
        {
          dependsOn: [CONTENT_PERMISSIONS.view],
          permission: CONTENT_PERMISSIONS.move,
        },
      ]
    : []),
  // Restoring rewrites many fields from a source the editor did not type, so it
  // has its own gate. It depends on `can_edit`: the history must not be a way
  // around it.
  ...(definition?.editorial.enabled
    ? [
        {
          dependsOn: [CONTENT_PERMISSIONS.edit],
          permission: CONTENT_PERMISSIONS.restore,
        },
      ]
    : []),
  // Moving to the Recycle Bin is its own gate: a role may clean up without
  // being able to destroy anything. Restoring and purging happen in the ModCP,
  // on the moderator grants `can_restore_trashed` and `can_purge_trashed`.
  ...(definition?.trash.enabled
    ? [
        {
          dependsOn: [CONTENT_PERMISSIONS.view],
          permission: CONTENT_PERMISSIONS.trash,
        },
      ]
    : []),
  // Localization adds no permission: writing a translation is `can_edit`.
];

/** One of the Content Engine's permission names, e.g. `can_edit`. */
export type ContentPermission =
  (typeof CONTENT_PERMISSIONS)[keyof typeof CONTENT_PERMISSIONS];

/**
 * A typed reference to one of the admin permissions a content type generates
 * (see {@link contentPermissionEntries}), owned by the plugin that registers
 * it. For the Content Engine's own routes, and for a plugin route that guards
 * with a content type's generated permission.
 *
 * @throws {Error} When the content type does not generate `permission` -
 * `can_publish` without publication, `can_hide` without visibility,
 * `can_move` without move, `can_restore` without editorial, `can_trash`
 * without trash.
 *
 * @example
 * ```ts
 * buildRoute({
 *   adminStaffPermission: contentAdminStaffPermission(manifest.id, postContent, "can_edit"),
 *   ...
 * });
 * ```
 */
export const contentAdminStaffPermission = <const P extends string>(
  pluginId: P,
  definition: AnyContentTypeDefinition,
  permission: ContentPermission,
): AdminStaffPermissionRef<P> =>
  declaredStaffPermission({
    entries: contentPermissionEntries(definition),
    module: definition.permissionModule,
    permission,
    plugin: pluginId,
    staffType: "admin",
  });

/**
 * Moderators act from the public site. `can_edit` edits any record a member
 * could edit; `can_delete` deletes and `can_hide` hides and unhides any record
 * members write (for a type with `reports`, the moderation entries add
 * `can_hide` instead, behind `can_view_hidden`); `can_approve` reviews
 * submissions, opened by a container's policies or by the content filters.
 * With `close`, `can_close` closes and reopens any record and
 * `can_comment_closed` still comments under a closed one; `can_move` (with
 * `move`) files a record elsewhere. In a container collection with policies they are scoped by
 * that collection, so a grant names the containers it covers.
 */
export const contentModeratorPermissionEntries = (
  definition: AnyContentTypeDefinition,
): PermissionStaffEntryInput[] => {
  const container = contentContainerSourceOf(definition)?.container;
  const scope = container?.policies.enabled ? container.id : undefined;
  const scoped = (permission: string) =>
    scope ? { permission, scope } : permission;

  return [
    ...(definition.publicWrite.update.enabled
      ? [scoped(CONTENT_PERMISSIONS.edit)]
      : []),
    ...(definition.publicWrite.enabled
      ? [scoped(CONTENT_PERMISSIONS.delete)]
      : []),
    ...(definition.publicWrite.enabled &&
    definition.visibility.enabled &&
    !definition.reports.enabled
      ? [scoped(CONTENT_PERMISSIONS.hide)]
      : []),
    // The Recycle Bin lives in the ModCP. With `trash`, `can_delete` moves a
    // record there instead of deleting it; restoring and deleting for good
    // are their own explicit grants, for every trash type - members write
    // some of them, staff others, and both end up in the same bin.
    ...(definition.trash.enabled
      ? [
          scoped(CONTENT_PERMISSIONS.restoreTrashed),
          scoped(CONTENT_PERMISSIONS.purgeTrashed),
        ]
      : []),
    // Every public-write type has an approval queue: a container's policies
    // send writes there, and so do the content filters.
    ...(definition.publicWrite.enabled
      ? [scoped(CONTENT_PERMISSIONS.approve)]
      : []),
    ...(definition.close.enabled
      ? [
          scoped(CONTENT_PERMISSIONS.close),
          scoped(CONTENT_PERMISSIONS.commentClosed),
        ]
      : []),
    // Scoped by the container the record is in: a moderator moves a record out
    // of a forum they moderate, into any forum they may also move records in.
    ...(definition.publicWrite.enabled && definition.move.enabled
      ? [scoped(CONTENT_PERMISSIONS.move)]
      : []),
  ];
};

/**
 * Merges the derived content permissions into a plugin's `permissionStaff`.
 * An explicitly declared module always wins, so a plugin can still hand-tune
 * the permissions of a generated content type.
 */
export const withContentPermissions = (
  permissionStaff: PermissionStaffConfig | undefined,
  entries: readonly RegisteredContentType[],
  publicContentTypes: readonly AnyContentTypeDefinition[] = [],
): PermissionStaffConfig | undefined => {
  const moderated = [
    ...entries.map(entry => entry.definition),
    ...publicContentTypes,
  ].filter(
    definition => contentModeratorPermissionEntries(definition).length > 0,
  );
  if (entries.length === 0 && moderated.length === 0) return permissionStaff;

  const admin: PermissionStaffModulesInput = { ...permissionStaff?.admin };

  for (const { definition } of entries) {
    if (admin[definition.permissionModule]) continue;
    admin[definition.permissionModule] = contentPermissionEntries(definition);
  }

  if (moderated.length === 0) return { ...permissionStaff, admin };

  const moderator: PermissionStaffModulesInput = {
    ...permissionStaff?.moderator,
  };

  for (const definition of moderated) {
    if (moderator[definition.permissionModule]) continue;
    moderator[definition.permissionModule] =
      contentModeratorPermissionEntries(definition);
  }

  return { ...permissionStaff, admin, moderator };
};

/**
 * Column names a generated route may order by. System columns - and the
 * publication columns when enabled - are always allowed, so they need no entry
 * in `admin.list.orderableFields`.
 */
export const orderableColumns = (
  definition: AnyContentTypeDefinition,
): string[] => [
  ...definition.admin.list.orderableFields,
  ...CONTENT_SYSTEM_FIELDS,
  ...(definition.publication.enabled ? CONTENT_PUBLICATION_FIELDS : []),
  ...(definition.editorial.enabled ? CONTENT_EDITORIAL_FIELDS : []),
];

/**
 * Query-string keys the generated admin list route accepts as filters: the
 * client-side reading of `filterShape(writableFields)` in `content/schemas.ts`.
 * An extra key would split a cache entry in two; a missing one would silently
 * stop filtering.
 *
 * - A filterable kind, from `CONTENT_FILTERABLE_FIELD_KINDS`.
 * - Not localized: such a field has no column on the row being filtered.
 * - Plus `status`, with publication: it is not a declared field.
 *
 * Sorted, so the set is deterministic wherever it is compared or serialised.
 */
export const contentFilterableFields = (
  definition: AnyContentTypeDefinition,
): string[] => {
  const { collectionFields, sharedFields } = partitionContentFields(
    definition.fields,
  );

  return [
    ...Object.entries({ ...sharedFields, ...collectionFields })
      .filter(([, field]) => isFilterableFieldKind(field.kind))
      .map(([name]) => name),
    ...(definition.publication.enabled ? ["status"] : []),
    ...(definition.visibility.enabled ? ["visibility"] : []),
  ].sort((a, b) => a.localeCompare(b));
};

/**
 * Column names the public list route may order by. Not `orderableColumns`: the
 * admin allowlist would let an anonymous request order by a column the
 * projection does not expose.
 */
export const publicOrderableColumns = (
  definition: AnyContentTypeDefinition,
): string[] => definition.publicApi.orderableFields;
