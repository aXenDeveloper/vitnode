import { OpenAPIHono } from "@hono/zod-openapi";

import type { BlockPluginSource } from "@/blocks/types";
import type { AnyContentContainerDefinition } from "@/content/containers/types";
import type { AnyEditablePageDefinition } from "@/content/editor/types";
import type { RegisteredContentType } from "@/content/registry";
import type { ContentMaintenanceHandler } from "@/content/server/historical-maintenance";
import type { AnyContentModel } from "@/content/server/model";
import type { ContentNotificationsConfig } from "@/content/server/notifications/define";
import type { AnyContentTypeDefinition } from "@/content/types";
import type { IntegrationPermission } from "@/integrations/registry";
import type { AuditActionDefinition } from "@/lib/audit/actions";
import type { ApiPluginContract } from "@/lib/fetcher/contract";
import type { LocaleMessagesMap } from "@/lib/i18n/types";
import type { PluginManifest } from "@/lib/plugin-manifest";
import type {
  DefinedRoleSettings,
  RoleSettingsConfig,
} from "@/lib/role-settings";
import type { DefinedStaffPermissions } from "@/lib/staff-permissions";

import { BlockError } from "@/blocks/errors";
import {
  assertContentContainerNamespaces,
  contentContainerPermissionEntries,
  validateContentContainers,
} from "@/content/containers/registry";
import { contentContainerModerationScope } from "@/content/containers/server/scope";
import {
  contentEventActionsOf,
  contentEventDefinitionOf,
  registerContentEventOwner,
} from "@/content/event-definitions";
import { contentPublicUrls } from "@/content/public-urls";
import {
  validateContentTypes,
  withContentPermissions,
} from "@/content/registry";
import {
  contentMentionFields,
  contentMentionTarget,
} from "@/content/server/mention-target";
import { contentDefinitionOf } from "@/content/server/model";
import { contentReactionTarget } from "@/content/server/reaction-target";
import { contentReportTarget } from "@/content/server/report-target";
import {
  CONTENT_TAG_LIMITS,
  isContentTagLimit,
} from "@/content/tags/normalize";
import { CONFIG } from "@/lib/config";
import { assertPluginManifest } from "@/lib/plugin-manifest";

import type { SearchIndexer } from "../models/search";
import type { AnyAiActionDefinition } from "./ai/action";
import type {
  AnnouncementPlacementDefinition,
  AnnouncementsPluginConfig,
} from "./announcements/placements";
import type { CronJobConfig } from "./cron";
import type { RegisteredEditablePage } from "./editable-pages";
import type { EventDefinition } from "./event-definition";
import type { EventListenerConfig } from "./events";
import type {
  MentionsPluginConfig,
  MentionTargetDefinition,
} from "./mentions/targets";
import type { ModerationPluginConfig } from "./moderation/registry";
import type { ModerationReportTargetDefinition } from "./moderation/targets";
import type { BaseBuildModuleReturn, BuildModuleReturn } from "./module";
import type { AnyNotificationTypeDefinition } from "./notifications/registry";
import type { OgImageTemplate } from "./og-image/types";
import type { PermissionStaffConfig } from "./permission-staff";
import type { PersonalDataHandlers } from "./personal-data";
import type { QueueTaskConfig } from "./queue";
import type {
  ReactionsPluginConfig,
  ReactionTargetDefinition,
} from "./reactions/targets";
import type { WebSocketConfig } from "./websocket";

import { validateSearchIndexers } from "../models/search";
import { collectAiActions } from "./ai/registry";
import {
  announcementPermissionEntries,
  contentContainerAnnouncementPlacement,
} from "./announcements/placements";
import { checkPluginId } from "./check-plugin-id";
import { registerEditablePage, validateEditablePages } from "./editable-pages";
import { collectEventDefinitions } from "./event-definition";
import { withModerationPermissions } from "./moderation/registry";
import {
  describeNestedRegistration,
  findNestedRegistrations,
} from "./nested-registrations";
import { validateNotificationTypes } from "./notifications/registry";
import { applyModuleTags } from "./openapi-tags";
import { collectPluginQueueTasks } from "./queue";

export type { ApiPluginContract };

/**
 * A plugin's API half, as {@link buildApiPlugin} returns it. An app lists it in
 * `buildApiConfig({ plugins })` and `VitNodeAPI` mounts it at `/{pluginId}`
 * under the API's base path (`/api` in the starter apps).
 *
 * Everything the modules declared is already collected and validated here:
 * content types, models and containers from the whole module tree; cron jobs,
 * event listeners, queue tasks and WebSockets from top-level modules only, each
 * stamped with the module that declared it.
 */
export interface BuildPluginApiReturn<
  P extends string = string,
  Modules extends readonly BaseBuildModuleReturn<P>[] =
    readonly BaseBuildModuleReturn<P>[],
> {
  aiActions?: AnyAiActionDefinition[];
  /** Placement families scoped announcements can target, containers included. */
  announcements?: { placements: AnnouncementPlacementDefinition[] };
  /** What the plugin needs from members' accounts. Installing it approves the request, and each member still consents. */
  integrations?: readonly IntegrationPermission[];
  /** The audit actions the plugin records, for the Activity Logs filters. */
  auditActions?: readonly AuditActionDefinition[];
  blocks?: BlockPluginSource;
  contentContainers?: AnyContentContainerDefinition[];
  contentMaintenance?: ContentMaintenanceHandler[];
  contentModels?: AnyContentModel[];
  /** Content notification rules; their types are already in `notificationTypes`. */
  contentNotifications?: ContentNotificationsConfig[];
  /** Tag limits per content type id; see `buildApiPlugin`. */
  contentTagLimits?: Readonly<Record<string, number>>;
  contentTypes?: AnyContentTypeDefinition[];
  cronJobs?: Omit<CronJobConfig, "pluginId">[];
  editablePages?: AnyEditablePageDefinition[];
  /** Event definitions the plugin owns, from `defineEvent`. */
  eventDefinitions?: readonly EventDefinition[];
  events?: Omit<EventListenerConfig, "pluginId">[];
  /** Every module's routes, each module mounted at `/{module.name}`. */
  hono: OpenAPIHono;
  manifest?: PluginManifest<P>;
  /** Declared mention targets plus one per content model with mention fields. */
  mentions?: Required<MentionsPluginConfig>;
  messages?: LocaleMessagesMap;
  /**
   * Declared targets and scopes, plus one report target per content model with
   * reports enabled and one scope per content container with policies enabled.
   */
  moderation?: Required<ModerationPluginConfig>;
  /** The module tuple as passed in; the fetcher's types resolve calls through it. */
  modules: Modules;
  notificationTypes?: AnyNotificationTypeDefinition[];
  /** Social card templates per content type id; see `buildApiPlugin`. */
  ogImageTemplates?: Readonly<Record<string, OgImageTemplate>>;
  openApiTags?: string[];
  /** The declared permissions, plus the ones content types, containers and report targets add. */
  permissionStaff?: PermissionStaffConfig;
  /** How the plugin exports and erases a member's data. */
  personalData?: PersonalDataHandlers;
  /** The plugin's npm package name, taken from `manifest.id`. */
  pluginId: P;
  /** Content types the plugin serves public URLs for. */
  publicContentTypes?: AnyContentTypeDefinition[];
  /** Each task keeps its own `pluginId`, which always equals the plugin's. */
  queueTasks?: QueueTaskConfig[];
  /** Declared reaction targets plus one per content model with reactions enabled. */
  reactions?: Required<ReactionsPluginConfig>;
  /** The per-role settings the plugin adds to the role editor. */
  roleSettings?: RoleSettingsConfig;
  searchIndexers?: SearchIndexer[];
  webSockets?: Omit<WebSocketConfig, "pluginId">[];
}

export type AnyBuildPluginApiReturn = BuildPluginApiReturn<
  string,
  readonly BaseBuildModuleReturn[]
>;

/**
 * Declares a plugin's API half: its Hono modules plus everything they bring -
 * content types, cron jobs, events, queues, notifications (including content
 * notifications), WebSockets, staff permissions. Its frontend half is `buildPlugin` from
 * `@vitnode/core/lib/plugin`; both take the plugin's generated manifest, whose
 * `id` (the package name) keys every registration.
 *
 * Server-only. Call it from the plugin's `src/config.api.ts`, which an app
 * imports in its `vitnode.api.config.ts` and nowhere a browser bundle reaches.
 *
 * Staff permissions: every content type adds `can_view`, `can_create`,
 * `can_edit` and `can_delete` (plus `can_publish`, `can_hide` and
 * `can_restore` when publication, visibility or editorial is on) under its
 * permission module, and every content container and report target adds its
 * own entries, unless `permissionStaff` already declares that module.
 *
 * @throws When `manifest` is malformed; when `blocks` or `permissionStaff`
 * belongs to another plugin; when `contentTagLimits` names a type without
 * `tags` or a number out of range; when content types, containers, editable pages,
 * AI actions, search indexers or notification types are invalid or collide.
 * In development, also
 * when no installed package's `package.json` has the plugin id as its name, and
 * when a nested module declares cron jobs, events, queue tasks or WebSockets,
 * which production ignores.
 *
 * @example
 * ```ts
 * // src/config.api.ts
 * import type { ApiPluginContract } from "@vitnode/api/lib/plugin";
 *
 * import { buildApiPlugin } from "@vitnode/api/lib/plugin";
 *
 * import { postsModule } from "@/api/modules/posts/posts.module";
 * import { manifest } from "@/manifest.gen";
 *
 * export const blogApiPlugin = () =>
 *   buildApiPlugin({ manifest, modules: [postsModule] });
 *
 * // What the fetcher's registry reads to type calls to this plugin.
 * export type VitNodeApiPlugin = ApiPluginContract<ReturnType<typeof blogApiPlugin>>;
 * ```
 */
export function buildApiPlugin<
  const P extends string,
  const Modules extends readonly BuildModuleReturn<P, string>[] = readonly [],
>({
  aiActions,
  announcements,
  integrations,
  auditActions,
  blocks,
  contentMaintenance,
  contentNotifications,
  contentTagLimits,
  editablePages,
  eventDefinitions,
  manifest,
  mentions,
  messages,
  moderation,
  modules = [] as unknown as Modules,
  notificationTypes,
  ogImageTemplates,
  permissionStaff,
  personalData,
  reactions,
  roleSettings,
  searchIndexers,
}: {
  /**
   * Managed AI actions the plugin runs with `c.get("ai").run()` or
   * `runAsSystem()`; admins configure them and grant their permission per role.
   */
  aiActions?: AnyAiActionDefinition[];
  /**
   * Where moderators may place scoped announcements: container collections
   * (each needs `policies`) and custom placement families. Every family adds
   * `can_view_announcements`, `can_manage_announcements`,
   * `can_publish_announcements` and `can_archive_announcements` to the
   * family's moderator permission module, limited by its scope.
   */
  announcements?: AnnouncementsPluginConfig;
  /** What the plugin needs from members' accounts. Installing it approves the request, and each member still consents. */
  integrations?: readonly IntegrationPermission[];
  /**
   * The audit actions the plugin records with `c.get("audit").record()`, from
   * `defineAuditActions`. Optional: an undeclared action is still recorded and
   * shown - declaring it only lists it in the Activity Logs action filter.
   */
  auditActions?: readonly AuditActionDefinition[];
  /**
   * The plugin's widget schemas (`defineWidgetSchema`), as the object its own
   * widgets module exports; its `pluginId` must match. Full `defineWidget`
   * definitions are accepted too - only the schema half is read.
   */
  blocks?: BlockPluginSource;
  /**
   * How the plugin refreshes data it derives from content records, such as
   * cached counts, after an import. Imported records emit no events, so a
   * plugin that only listens to `created` or `published` misses them.
   */
  contentMaintenance?: ContentMaintenanceHandler[];
  /**
   * Notifications for Content Engine operations, each built with
   * `buildContentNotifications()`. Their notification types are registered
   * with the plugin, so preferences and the AdminCP list them.
   */
  contentNotifications?: ContentNotificationsConfig[];
  /**
   * How many tags one record may carry, by the id of a content type of this
   * plugin that has `tags`: a whole number from 1 to 20, instead of the
   * definition's `tags.max`. For a plugin that lets the app choose, by an option
   * of its factory. Every write checks it, and forms read it from
   * `GET /tags/limit`.
   *
   * Lowering it removes nothing: a record over the limit keeps its tags and
   * takes no new ones.
   */
  contentTagLimits?: Readonly<Record<string, number>>;
  /** Pages built from widgets that admins edit in place. Page ids must be unique within the plugin. */
  editablePages?: AnyEditablePageDefinition[];
  /**
   * The event definitions the plugin owns (`defineEvent`). Two definitions of
   * one name are refused at boot. The Content Engine events of the plugin's
   * content types are registered automatically.
   */
  eventDefinitions?: readonly EventDefinition[];
  /** The plugin's generated manifest (`src/manifest.gen.ts`). */
  manifest: PluginManifest<P>;
  /**
   * `@mention` targets beyond those content models add (every rich-text
   * field keeps mentions on unless it sets `mentions: false`).
   */
  mentions?: MentionsPluginConfig;
  /**
   * Lazy loaders for the plugin's server-side messages (emails, notifications),
   * keyed by locale code. Separate from the frontend tree `buildPlugin` takes.
   */
  messages?: LocaleMessagesMap;
  /** Report targets and moderation scopes beyond those content models add. */
  moderation?: ModerationPluginConfig;
  /** Top-level modules, each mounted at `/{pluginId}/{name}` under the API's base path. */
  modules?: Modules;
  /** Notification types in addition to those modules declare. */
  notificationTypes?: AnyNotificationTypeDefinition[];
  /**
   * Social card (`og:image`) templates for the plugin's content types, keyed
   * by content type id (`"blog.post"`). A type without one uses the app's
   * `ogImage.template`, then the built-in card; the app's
   * `ogImage.templates` override these. Server-only components, called as
   * plain functions - see `OgImageTemplate` in `@vitnode/api/lib/og-image`.
   */
  ogImageTemplates?: Readonly<Record<string, OgImageTemplate>>;
  /**
   * The plugin's staff permissions, from `defineStaffPermissions(manifest, ...)`
   * - the references routes and the AdminCP navigation use come from the same
   * object. Must be declared for this plugin's manifest.
   */
  permissionStaff?: Pick<DefinedStaffPermissions<P>, "config" | "pluginId">;
  /**
   * How the plugin exports a member's data and erases it when the account is
   * deleted, from `definePersonalData`. Declare it whenever the plugin stores
   * anything about members - core's own tables are handled by core.
   */
  personalData?: PersonalDataHandlers;
  /** Reaction targets beyond those content models add (`reactions: true`). */
  reactions?: ReactionsPluginConfig;
  /**
   * The plugin's per-role settings, from `defineRoleSettings(manifest, ...)`.
   * They appear in AdminCP → Users → Roles → edit role under the plugin's
   * name, and `getRoleSetting` reads them. Must be declared for this
   * plugin's manifest.
   */
  roleSettings?: Pick<DefinedRoleSettings<P>, "config" | "pluginId">;
  /** Search indexers in addition to those modules declare. */
  searchIndexers?: SearchIndexer[];
}): BuildPluginApiReturn<P, Modules> {
  const pluginId = manifest.id;
  checkPluginId(pluginId);
  assertPluginManifest(pluginId, manifest, "buildApiPlugin()");

  if (permissionStaff && permissionStaff.pluginId !== pluginId) {
    throw new Error(
      `Plugin "${pluginId}" registers the staff permissions of "${permissionStaff.pluginId}". Pass the object its own defineStaffPermissions(manifest, ...) returns.`,
    );
  }

  if (roleSettings && roleSettings.pluginId !== pluginId) {
    throw new Error(
      `Plugin "${pluginId}" registers the role settings of "${roleSettings.pluginId}". Pass the object its own defineRoleSettings(manifest, ...) returns.`,
    );
  }

  if (blocks && blocks.pluginId !== pluginId) {
    throw new BlockError(
      `Plugin "${pluginId}" registers the blocks module of "${blocks.pluginId}". Pass the object the plugin's own \`blocks\` module exports, so the API and the browser namespace them identically.`,
    );
  }

  // Refused here as well as across every plugin: one plugin declaring a page id
  // twice is its own mistake, and it reads better named by the plugin that made
  // it than as an installation-wide collision.
  const registeredPages: RegisteredEditablePage[] = validateEditablePages(
    (editablePages ?? []).map(page => registerEditablePage(page, pluginId)),
  );

  collectAiActions([{ aiActions, pluginId }]);

  const hono = new OpenAPIHono();
  const contentContainers: AnyContentContainerDefinition[] = [];
  const contentModels: AnyContentModel[] = [];
  const contentTypes: AnyContentTypeDefinition[] = [];
  const publicContentTypes: AnyContentTypeDefinition[] = [];
  const cronJobs: BuildPluginApiReturn["cronJobs"] = [];
  const events: BuildPluginApiReturn["events"] = [];
  const indexers: SearchIndexer[] = [...(searchIndexers ?? [])];
  const pluginNotificationTypes: AnyNotificationTypeDefinition[] = [
    ...(notificationTypes ?? []),
  ];
  const openApiTags: string[] = [];
  const queueTasks: BuildPluginApiReturn["queueTasks"] = [];
  const webSockets: BuildPluginApiReturn["webSockets"] = [];
  modules.forEach(handler => {
    openApiTags.push(...applyModuleTags(handler, pluginId));

    hono.route(`/${handler.name}`, handler.hono);

    contentContainers.push(
      ...collectModuleTree(handler, m => m.contentContainers),
    );
    contentModels.push(...collectModuleTree(handler, m => m.contentModels));
    contentTypes.push(...collectModuleTree(handler, m => m.contentTypes));
    publicContentTypes.push(
      ...collectModuleTree(handler, m => m.publicContentTypes),
    );
    indexers.push(...collectModuleTree(handler, m => m.searchIndexers));
    pluginNotificationTypes.push(
      ...collectModuleTree(handler, m => m.notificationTypes),
    );

    handler.cronJobs?.forEach(cron => {
      cronJobs.push({ ...cron, module: handler.name });
    });

    handler.events?.forEach(listener => {
      events.push({ ...listener, module: handler.name });
    });

    handler.queueTasks?.forEach(task => {
      queueTasks.push({ ...task, module: handler.name });
    });

    handler.webSockets?.forEach(webSocket => {
      webSockets.push({ ...webSocket, module: handler.name });
    });
  });

  if (CONFIG.node_development) {
    const nested = findNestedRegistrations(modules);
    if (nested.length > 0) {
      throw new Error(
        [
          `Plugin "${pluginId}" declares background work on nested modules. buildApiPlugin only collects it from top-level modules:`,
          ...nested.map(entry => `  - ${describeNestedRegistration(entry)}`),
        ].join("\n"),
      );
    }
  }

  const registered: RegisteredContentType[] = validateContentTypes(
    contentTypes.map(definition => ({ definition, pluginId })),
  );

  assertContentTagLimits(
    pluginId,
    contentTagLimits,
    registered.map(entry => entry.definition),
  );

  for (const { definition } of registered) {
    registerContentEventOwner(definition, pluginId);
  }
  const ownEventDefinitions: EventDefinition[] = [
    ...(eventDefinitions ?? []),
    ...registered.flatMap(({ definition }) =>
      contentEventActionsOf(definition).map(action =>
        contentEventDefinitionOf(definition, action),
      ),
    ),
  ];
  collectEventDefinitions([
    { eventDefinitions: ownEventDefinitions, pluginId },
  ]);

  const registeredContainers = validateContentContainers(
    contentContainers.map(definition => ({ definition, pluginId })),
  ).map(entry => entry.definition);
  assertContentContainerNamespaces({
    containers: registeredContainers,
    contentTypes: [
      ...registered.map(entry => entry.definition),
      ...publicContentTypes,
    ],
    pluginId,
  });

  validateSearchIndexers(indexers.map(indexer => ({ ...indexer, pluginId })));

  // A custom rule may reuse a type the plugin also lists itself.
  const listedNotificationTypes = new Set(pluginNotificationTypes);
  for (const config of contentNotifications ?? []) {
    for (const type of config.notificationTypes) {
      if (!listedNotificationTypes.has(type)) {
        listedNotificationTypes.add(type);
        pluginNotificationTypes.push(type);
      }
    }
  }

  validateNotificationTypes(
    pluginNotificationTypes.map(definition => ({ definition, pluginId })),
  );

  const publishing = new Map<string, AnyContentTypeDefinition>();
  for (const definition of [
    ...registered.map(entry => entry.definition),
    ...publicContentTypes,
  ]) {
    if (contentPublicUrls(definition).length > 0) {
      publishing.set(definition.id, definition);
    }
  }

  const reportTargets: ModerationReportTargetDefinition[] = [
    ...(moderation?.reportTargets ?? []),
    ...contentModels
      .filter(model => contentDefinitionOf(model).reports.enabled)
      .map(model => contentReportTarget(model, pluginId)),
  ];

  const reactionTargets: ReactionTargetDefinition[] = [
    ...(reactions?.targets ?? []),
    ...contentModels
      .filter(model => contentDefinitionOf(model).reactions.enabled)
      .map(model => contentReactionTarget(model, pluginId)),
  ];

  const mentionTargets: MentionTargetDefinition[] = [
    ...(mentions?.targets ?? []),
    ...contentModels
      .filter(
        model => contentMentionFields(contentDefinitionOf(model)).length > 0,
      )
      .map(model => contentMentionTarget(model)),
  ];

  const announcementPlacements: AnnouncementPlacementDefinition[] = [
    ...(announcements?.placements ?? []),
    ...(announcements?.containers ?? []).map(definition =>
      contentContainerAnnouncementPlacement(definition, pluginId),
    ),
  ];

  return {
    pluginId,
    aiActions,
    announcements: { placements: announcementPlacements },
    integrations,
    auditActions,
    blocks,
    editablePages: registeredPages.map(entry => entry.page),
    eventDefinitions: ownEventDefinitions,
    manifest,
    messages,
    modules,
    hono,
    openApiTags: [...new Set(openApiTags)],
    contentContainers: registeredContainers,
    contentMaintenance,
    contentModels,
    contentNotifications,
    contentTagLimits,
    contentTypes: registered.map(entry => entry.definition),
    publicContentTypes: [...publishing.values()],
    cronJobs,
    events,
    queueTasks: collectPluginQueueTasks(pluginId, queueTasks),
    notificationTypes: pluginNotificationTypes,
    personalData,
    roleSettings: roleSettings?.config,
    ogImageTemplates,
    searchIndexers: indexers,
    webSockets,
    // Every content type contributes can_view/can_create/can_edit/can_delete
    // unless the plugin declared that module itself.
    permissionStaff: withAnnouncementPermissions(
      withModerationPermissions(
        withContainerPermissions(
          withContentPermissions(
            permissionStaff?.config,
            registered,
            publicContentTypes,
          ),
          registeredContainers,
        ),
        reportTargets,
        new Set(Object.keys(permissionStaff?.config.moderator ?? {})),
      ),
      announcementPlacements,
    ),
    mentions: { targets: mentionTargets },
    reactions: { targets: reactionTargets },
    moderation: {
      reportTargets,
      scopes: [
        ...(moderation?.scopes ?? []),
        ...registeredContainers
          .filter(definition => definition.policies.enabled)
          .map(definition =>
            contentContainerModerationScope(definition, pluginId),
          ),
      ],
    },
  };
}

/** At startup, so a wrong number stops the app instead of every write. */
function assertContentTagLimits(
  pluginId: string,
  limits: Readonly<Record<string, number>> | undefined,
  contentTypes: readonly AnyContentTypeDefinition[],
): void {
  const byId = new Map(contentTypes.map(entry => [entry.id, entry]));
  for (const [id, max] of Object.entries(limits ?? {})) {
    const definition = byId.get(id);
    if (!definition?.tags.enabled) {
      throw new Error(
        `Plugin "${pluginId}" sets a tag limit for "${id}", which is not one of its content types with \`tags\`.`,
      );
    }
    if (!isContentTagLimit(max)) {
      throw new Error(
        `Plugin "${pluginId}" sets the tag limit of "${id}" to ${String(max)}. It is a whole number from 1 to ${CONTENT_TAG_LIMITS.maxPerItemCap}.`,
      );
    }
  }
}

/**
 * Adds the scoped announcement permissions of every placement family to its
 * moderator permission module, next to whatever the module already holds.
 */
function withAnnouncementPermissions(
  permissionStaff: PermissionStaffConfig | undefined,
  placements: readonly AnnouncementPlacementDefinition[],
): PermissionStaffConfig | undefined {
  if (placements.length === 0) return permissionStaff;

  const moderator = { ...permissionStaff?.moderator };
  for (const placement of placements) {
    const existing = moderator[placement.permissionModule] ?? [];
    const taken = new Set(
      existing.map(entry =>
        typeof entry === "string" ? entry : entry.permission,
      ),
    );
    moderator[placement.permissionModule] = [
      ...existing,
      ...announcementPermissionEntries(placement.id).filter(
        entry => typeof entry !== "string" && !taken.has(entry.permission),
      ),
    ];
  }

  return { ...permissionStaff, moderator };
}

function withContainerPermissions(
  permissionStaff: PermissionStaffConfig | undefined,
  containers: readonly AnyContentContainerDefinition[],
): PermissionStaffConfig | undefined {
  if (containers.length === 0) return permissionStaff;

  const admin = { ...permissionStaff?.admin };
  for (const definition of containers) {
    admin[definition.admin.permissionModule] ??=
      contentContainerPermissionEntries();
  }

  return { ...permissionStaff, admin };
}

/**
 * Walks the whole module tree - unlike `events`, `cronJobs` and friends, which
 * only come from top-level modules - so a generated content module can be nested
 * inside the plugin's `admin` module and still register its permissions.
 */
function collectModuleTree<T>(
  module: BaseBuildModuleReturn,
  pick: (module: BaseBuildModuleReturn) => T[] | undefined,
): T[] {
  return [
    ...(pick(module) ?? []),
    ...(module.modules ?? []).flatMap(child => collectModuleTree(child, pick)),
  ];
}
