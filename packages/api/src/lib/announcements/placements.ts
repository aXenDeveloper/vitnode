import type { Context } from "hono";

import { eq } from "drizzle-orm";

import type { AnyContentContainerDefinition } from "../../content/containers/types";
import type { PermissionStaffEntryInput } from "../permission-staff";

import { contentAccessFlagsForScopes } from "../../content/access/server/decide";
import { findContentAccessFamily } from "../../content/access/server/families";
import { contentContainerI18nKeys } from "../../content/admin/containers";
import {
  contentContainerAncestors,
  orderContentContainers,
} from "../../content/containers/tree";
import { core_content_containers } from "../../database/content-containers";
import { MODERATION_IDENTIFIER_PATTERN } from "../moderation/const";
import { ModerationRegistryError } from "../moderation/scopes";
import { ANNOUNCEMENT_TREE_SUFFIX } from "./const";

/** The moderator permissions a placement family adds to its plugin's catalog. */
export const ANNOUNCEMENT_SCOPED_PERMISSIONS = {
  view: "can_view_announcements",
  manage: "can_manage_announcements",
  publish: "can_publish_announcements",
  archive: "can_archive_announcements",
} as const;

export type AnnouncementScopedAction =
  keyof typeof ANNOUNCEMENT_SCOPED_PERMISSIONS;

/** One resource a scoped announcement can target, e.g. a forum. */
export interface AnnouncementPlacementResource {
  /**
   * The resource and its ancestors, self first: `["12", "5"]` for forum 12
   * inside forum 5. Grants on an ancestor's subtree (`"5:tree"`) cover it.
   */
  chain: string[];
  /** Names of the ancestors, outermost first, shown beside the label. */
  context: string[];
  /** Whether anything sits below it, so "include descendants" means something. */
  hasChildren: boolean;
  id: string;
  /** The resource's display name, shown as is. */
  label: string;
}

/**
 * A family of resources scoped announcements can target, registered with
 * `buildApiPlugin({ announcements })`. Its `id` must also be a registered
 * moderation scope family, so a moderator's grants can be limited to some of
 * its resources. Server-only: every callback reads the database.
 */
export interface AnnouncementPlacementDefinition {
  /** Ids of the resources among `ids` that exist, each with its chain. Omit missing ids. */
  find: (
    c: Context,
    ids: readonly string[],
  ) => Promise<AnnouncementPlacementResource[]>;
  /** Whether resources nest, so a target can include its descendants. */
  hierarchical: boolean;
  /** The moderation scope family id, e.g. `"forum.forums"`. */
  id: string;
  /** The family's name in the ModeratorCP picker, as an i18n key. */
  label: string;
  /** Every resource, in display order. Picker lists filter and page it. */
  list: (c: Context) => Promise<AnnouncementPlacementResource[]>;
  /** The moderator permission module of the owning plugin the scoped grants live in. */
  permissionModule: string;
  /**
   * The resource's chain when the current viewer may see its page, `null` when
   * it is gone or hidden from them. Decides which scoped notices a page shows.
   */
  resolveViewer: (c: Context, id: string) => Promise<null | string[]>;
}

export interface RegisteredAnnouncementPlacement {
  definition: AnnouncementPlacementDefinition;
  pluginId: string;
}

/** The `announcements` option of `buildApiPlugin`. */
export interface AnnouncementsPluginConfig {
  /**
   * Container collections whose containers - forums, sections - can carry
   * scoped notices. Each needs `policies`, which registers its moderation
   * scope family.
   */
  containers?: readonly AnyContentContainerDefinition[];
  /** Custom placement families, for resources that are not containers. */
  placements?: readonly AnnouncementPlacementDefinition[];
}

/**
 * Declares a custom placement family. Returns the definition unchanged after
 * checking its id and permission module.
 *
 * @throws {ModerationRegistryError} When `id` is not a lowercase dotted id or
 * `permissionModule` is not snake_case.
 *
 * @example
 * ```ts
 * import { defineAnnouncementPlacement } from "@vitnode/api/lib/announcements/placements";
 *
 * export const categoryPlacement = defineAnnouncementPlacement({
 *   id: "example.category",
 *   label: "@vitnode/example.announcements.category",
 *   permissionModule: "categories",
 *   hierarchical: false,
 *   list: async c => [],
 *   find: async (c, ids) => [],
 *   resolveViewer: async (c, id) => [id],
 * });
 * ```
 */
export const defineAnnouncementPlacement = (
  definition: AnnouncementPlacementDefinition,
): AnnouncementPlacementDefinition => {
  if (!MODERATION_IDENTIFIER_PATTERN.test(definition.id)) {
    throw new ModerationRegistryError(
      `Announcement placement id "${definition.id}" must be lowercase and dot separated, like "forum.forums".`,
    );
  }
  if (!/^[a-z][a-z0-9_]*$/.test(definition.permissionModule)) {
    throw new ModerationRegistryError(
      `Announcement placement "${definition.id}" needs a snake_case permissionModule.`,
    );
  }

  return definition;
};

/** The scoped moderator permissions of one placement family, all limited to it. */
export const announcementPermissionEntries = (
  family: string,
): PermissionStaffEntryInput[] => {
  const { archive, manage, publish, view } = ANNOUNCEMENT_SCOPED_PERMISSIONS;

  return [
    { permission: view, scope: family },
    { dependsOn: [view], permission: manage, scope: family },
    { dependsOn: [manage], permission: publish, scope: family },
    { dependsOn: [manage], permission: archive, scope: family },
  ];
};

interface ContainerRow {
  id: number;
  name: string;
  parentId: null | number;
  position: number;
}

const containerResources = async (
  c: Context,
  definition: AnyContentContainerDefinition,
): Promise<AnnouncementPlacementResource[]> => {
  const rows: ContainerRow[] = await c
    .get("db")
    .select({
      id: core_content_containers.id,
      name: core_content_containers.name,
      parentId: core_content_containers.parentId,
      position: core_content_containers.position,
    })
    .from(core_content_containers)
    .where(eq(core_content_containers.definitionId, definition.id));
  const parents = new Set(rows.map(row => row.parentId));

  return orderContentContainers(rows, definition.ordering.mode).map(row => {
    const ancestors = contentContainerAncestors(rows, row.id).filter(
      ancestor => ancestor.id !== row.id,
    );

    return {
      chain: [
        String(row.id),
        ...ancestors.toReversed().map(ancestor => String(ancestor.id)),
      ],
      context: ancestors.map(ancestor => ancestor.name),
      hasChildren: parents.has(row.id),
      id: String(row.id),
      label: row.name,
    };
  });
};

/**
 * The placement family of a container collection: one resource per container,
 * nested like the tree. A viewer sees a container's notices only while the
 * container and every ancestor are visible and readable to them.
 */
export const contentContainerAnnouncementPlacement = (
  definition: AnyContentContainerDefinition,
  pluginId: string,
): AnnouncementPlacementDefinition => {
  if (!definition.policies.enabled) {
    throw new ModerationRegistryError(
      `Container collection "${definition.id}" needs \`policies\` to carry scoped announcements: its moderation scope family is what moderator grants are limited by.`,
    );
  }

  return defineAnnouncementPlacement({
    id: definition.id,
    label: contentContainerI18nKeys(definition, pluginId).title,
    permissionModule: definition.admin.permissionModule,
    hierarchical: true,
    list: async c => await containerResources(c, definition),
    find: async (c, ids) => {
      const wanted = new Set(ids);

      return (await containerResources(c, definition)).filter(item =>
        wanted.has(item.id),
      );
    },
    resolveViewer: async (c, id) => {
      const [resource] = (await containerResources(c, definition)).filter(
        item => item.id === id,
      );
      if (!resource) return null;

      const family = definition.access.enabled
        ? findContentAccessFamily(c, definition.id)
        : undefined;
      if (family) {
        // A container inside a hidden one is hidden too.
        const flags = await contentAccessFlagsForScopes(c, {
          scopes: resource.chain.map(scopeId => ({
            family: family.id,
            scopeId,
          })),
        });
        if (!flags.canView || !flags.canRead) return null;
      }

      return resource.chain;
    },
  });
};

/** `"12"` → `"12:tree"`. */
export const announcementTreeResource = (id: string): string =>
  `${id}${ANNOUNCEMENT_TREE_SUFFIX}`;

/**
 * Finds the registered placement family `family`, or `undefined` when no
 * installed plugin registers it - a removed plugin's targets then match no
 * page at all rather than every page.
 */
export const findAnnouncementPlacement = (
  c: Context,
  family: string,
): RegisteredAnnouncementPlacement | undefined =>
  c
    .get("core")
    .announcements?.placements.find(entry => entry.definition.id === family);
