import type { Context } from "hono";

import type { RegisteredContentType } from "@/content/registry";
import type { RegisteredContentModel } from "@/content/server/model";
import type { CacheClient } from "@/lib/cache";
import type { RegisteredEditablePage } from "@/lib/editable-pages";
import type { EventListenerConfig } from "@/lib/events";
import type { ModerationRegistry } from "@/lib/moderation/registry";
import type { PermissionStaffCatalogEntry } from "@/lib/permission-staff";
import type { WebSocketConfig } from "@/lib/websocket";
import type {
  EnvVariablesVitNode,
  EnvVitNode,
} from "@/middlewares/global.middleware";
import type { SearchIndexerConfig } from "@/models/search";
import type { VitNodeApiConfig } from "@/vitnode.config";

import { LocalEventsAdapter } from "@/adapters/events/local";
import { PostgresSearchAdapter } from "@/adapters/search/postgres";
import {
  assertContentContainerReferences,
  validateContentContainers,
} from "@/content/containers/registry";
import { validateContentTypes } from "@/content/registry";
import { ensureContentLocalizationLanguages } from "@/content/server/language-resolver";
import { createContentNotificationRegistry } from "@/content/server/notifications/registry";
import { warnAboutContentPreviewConfig } from "@/content/server/preview-config";
import { ensureContentPreviewSecret } from "@/content/server/preview-secret";
import { collectIntegrations } from "@/integrations/registry";
import { resolvePrivacySettings } from "@/lib/account-deletion/settings";
import { assertAiModelPricing } from "@/lib/ai/pricing";
import { assertContentAiActions, collectAiActions } from "@/lib/ai/registry";
import { registerAnalyticsReports } from "@/lib/analytics/plugin-report";
import { resolveAnalyticsSettings } from "@/lib/analytics/settings";
import { validateAnalyticsRegistry } from "@/lib/analytics/sources";
import { collectAuditActions } from "@/lib/audit/registry";
import { resolveAuditRetentionDays } from "@/lib/audit/settings";
import { DEFAULT_SESSION_COOKIE_NAME } from "@/lib/auth-cookie";
import { CacheModel, domainCacheOf } from "@/lib/cache";
import { MemoryCacheStore } from "@/lib/cache-memory";
import { CONFIG } from "@/lib/config";
import { collectCronJobs } from "@/lib/cron";
import {
  assertEditablePagePermissionsGrantable,
  registerEditablePage,
  validateEditablePages,
} from "@/lib/editable-pages";
import { collectEventDefinitions } from "@/lib/event-definition";
import { collectLocaleCodes } from "@/lib/i18n/load-messages";
import { localeRoutingFromConfig } from "@/lib/i18n/locale-routing";
import { buildApiMessagesSources } from "@/lib/i18n/sources";
import { buildInstalledPluginRegistry } from "@/lib/installed-plugins";
import { validateMentionsRegistry } from "@/lib/mentions/targets";
import { resolveTwoFactorConfig } from "@/lib/mfa/config";
import { validateModerationRegistry } from "@/lib/moderation/registry";
import { resolveNotificationWorkerSettings } from "@/lib/notifications/preferences";
import { createNotificationRegistry } from "@/lib/notifications/registry";
import { resolveOgImageConfig } from "@/lib/og-image";
import { resolvePasskeysConfig } from "@/lib/passkey-config";
import { validatePaymentProviders } from "@/lib/payments/provider";
import { normalizePermissionStaffModules } from "@/lib/permission-staff";
import { collectPersonalData } from "@/lib/personal-data";
import { resolveNotificationPushConfig } from "@/lib/push/config";
import { validateReactionsRegistry } from "@/lib/reactions/targets";
import { collectUpdateComponents } from "@/lib/updates/components";
import { resolveUpdatesConfig } from "@/lib/updates/config";
import { resolvePersonalInformationFields } from "@/lib/user-personal-information";
import { manifest as coreManifest } from "@/manifest";
import { AIModel } from "@/models/ai";
import { AuditModel } from "@/models/audit";
import { EmailModel } from "@/models/email";
import { EventsModel } from "@/models/events";
import { I18nModel } from "@/models/i18n";
import { NotificationsModel } from "@/models/notifications";
import {
  PAYMENT_CHECKOUT_MINUTES_RANGE,
  PAYMENT_DEFAULT_CHECKOUT_MINUTES,
  PaymentsModel,
} from "@/models/payments";
import { QueueModel } from "@/models/queue";
import {
  assertSearchProviderCapabilities,
  SearchModel,
  validateSearchIndexers,
} from "@/models/search";
import { StorageModel } from "@/models/storage";
import { resolveQueueRetentionDays } from "@/modules/queue/lib/retention";
import { realtime } from "@/ws/registry";

type CoreVariables = EnvVariablesVitNode["core"];

/** What {@link createServerServices} reads: parts of the API config, core among `plugins`. */
export type ServerServicesOptions = Pick<VitNodeApiConfig, "metadata"> &
  Pick<
    VitNodeApiConfig,
    | "activityLogs"
    | "ai"
    | "analytics"
    | "authorization"
    | "captcha"
    | "content"
    | "cron"
    | "dbProvider"
    | "email"
    | "events"
    | "frontendPlugins"
    | "i18n"
    | "notifications"
    | "ogImage"
    | "payments"
    | "plugins"
    | "queue"
    | "search"
    | "storage"
    | "updates"
    | "users"
  > & {
    cacheClient: CacheClient | null;
  };

/** The registries and per-context models of one installation. */
export interface ServerServices {
  /**
   * Sets the database, the models and `core` on `c` - everything in
   * `EnvVariablesVitNode` that does not depend on who is asking. Reads the
   * preview secret and checks the languages table the first time.
   */
  attach: (c: Context) => Promise<void>;
}

/**
 * Validates what every plugin registers and builds the services behind
 * `c.get(...)`. Shared by the HTTP middleware and `withServerContext`, so a
 * script sees the same registries as a route. Opens no connection and starts
 * no background work. Internal to core.
 *
 * @throws When the plugins' registrations are invalid or collide (content
 * types, containers, editable pages, AI actions, search indexers, moderation
 * targets and scopes).
 */
export const createServerServices = ({
  activityLogs,
  ai,
  analytics,
  authorization,
  content,
  metadata,
  email,
  dbProvider,
  captcha,
  cron,
  events,
  frontendPlugins,
  plugins,
  i18n,
  notifications,
  ogImage,
  payments,
  queue,
  search,
  storage,
  updates,
  users,
  cacheClient,
}: ServerServicesOptions): ServerServices => {
  const notificationWorkers = resolveNotificationWorkerSettings(notifications);
  const notificationPush = resolveNotificationPushConfig(notifications?.push);
  const auditRetentionDays = resolveAuditRetentionDays(activityLogs);
  const queueRetentionDays = resolveQueueRetentionDays(queue);
  const definitionsOf = <T>(
    read: (plugin: (typeof plugins)[number]) => readonly T[] | undefined,
  ) =>
    plugins.flatMap(plugin =>
      (read(plugin) ?? []).map(definition => ({
        definition,
        pluginId: plugin.pluginId,
      })),
    );
  const pluginsMetadata = plugins.map(plugin => ({
    id: plugin.pluginId,
  }));
  const installedPlugins = buildInstalledPluginRegistry({
    api: plugins,
    frontend: frontendPlugins,
  });
  const updatesConfig = resolveUpdatesConfig(updates);
  const updatesMetadata = {
    ...updatesConfig,
    components: collectUpdateComponents({
      api: plugins,
      core: coreManifest,
      frontend: frontendPlugins,
      registry: installedPlugins,
    }),
    coreVersion: coreManifest.version,
  };

  // Resolved once at boot: the packages installed here can't change per
  // request. With no `i18n` block the locale list is whatever the installed
  // packages happen to ship. The server only ever needs the API tree - emails,
  // not admin UI copy.
  const messagesSources = buildApiMessagesSources({
    appMessages: i18n?.messages,
    plugins,
  });
  const defaultLocale = i18n?.defaultLocale ?? "en";
  const locales =
    i18n?.locales ??
    collectLocaleCodes(messagesSources).map(code => ({ code, name: code }));
  const i18nMetadata = {
    defaultLocale,
    localeRouting: localeRoutingFromConfig({
      defaultLocale,
      domains: i18n?.domains,
      localePrefix: i18n?.localePrefix,
      locales,
      routePaths: i18n?.routePaths,
    }),
    locales,
    sources: messagesSources,
  };

  const cronMetadata = collectCronJobs(plugins);

  const aiActionsMetadata = collectAiActions(plugins);

  const auditActionsMetadata = collectAuditActions(plugins);

  const eventsMetadata: EventListenerConfig[] = plugins.flatMap(plugin =>
    (plugin.events ?? []).map(listener => ({
      ...listener,
      pluginId: plugin.pluginId,
    })),
  );

  const eventDefinitionsMetadata = collectEventDefinitions(plugins);

  const queueMetadata = plugins.flatMap(plugin =>
    (plugin.queueTasks ?? []).map(task => ({
      pluginId: plugin.pluginId,
      module: task.module,
      name: task.name,
      handler: task.handler,
      description: task.description,
      maxAttempts: task.maxAttempts,
      leaseSeconds: task.leaseSeconds,
      payload: task.payload,
    })),
  );

  const webSocketsMetadata: WebSocketConfig[] = plugins.flatMap(plugin =>
    (plugin.webSockets ?? []).map(webSocket => ({
      ...webSocket,
      pluginId: plugin.pluginId,
    })),
  );

  // Validated across *all* plugins, for the same reason content types are:
  // `buildApiPlugin` can only catch collisions inside a single plugin.
  const searchIndexersMetadata: SearchIndexerConfig[] = validateSearchIndexers(
    plugins.flatMap(plugin =>
      (plugin.searchIndexers ?? []).map(indexer => ({
        ...indexer,
        pluginId: plugin.pluginId,
      })),
    ),
  );

  // Validated once more across *all* plugins: `buildApiPlugin` can only catch
  // collisions inside a single plugin.
  const contentTypesMetadata: RegisteredContentType[] = validateContentTypes(
    definitionsOf(plugin => plugin.contentTypes),
  );

  const contentContainersMetadata = validateContentContainers(
    definitionsOf(plugin => plugin.contentContainers),
  );
  assertContentContainerReferences(
    [
      ...contentTypesMetadata.map(entry => entry.definition),
      ...plugins.flatMap(plugin => plugin.publicContentTypes ?? []),
    ],
    contentContainersMetadata,
  );

  // Once, here, because "does anything have preview enabled" is only answerable
  // after every plugin's content types are in. A warning, never a boot failure:
  // preview is one content type's opt-in feature, not a prerequisite for the
  // API.
  warnAboutContentPreviewConfig({ contentTypes: contentTypesMetadata });

  // Whether anything can mint a preview link at all - and so whether this
  // install has any reason to hold a signing key. An install with no previewable
  // content type never touches `core_secrets` because of this.
  const hasPreviewableContentTypes = contentTypesMetadata.some(
    entry => entry.definition.editorial.preview.enabled,
  );

  // Not validated: a model carries the definition that `contentTypesMetadata`
  // already checked, so a second pass would only repeat the same errors.
  const contentModelsMetadata: RegisteredContentModel[] = plugins.flatMap(
    plugin =>
      (plugin.contentModels ?? []).map(model => ({
        model,
        pluginId: plugin.pluginId,
      })),
  );

  // Computed at boot, outside the request: "does anything need the languages
  // table" is a property of the installed plugins, not of a request.
  const hasLocalizedContentTypes = contentTypesMetadata.some(
    entry => entry.definition.localization.enabled,
  );

  // Resolved once rather than per request - the adapter cannot change between
  // them - which is also what makes the capability check below a boot-time fact.
  const searchAdapter = search?.adapter ?? PostgresSearchAdapter();

  // A localized searchable content type is indexed once per translation, so
  // taking one translation down has to remove one document. A provider that
  // ignores the language would remove them all and say nothing, so the pairing
  // is refused here rather than discovered by whoever deletes a translation.
  assertSearchProviderCapabilities(searchAdapter, {
    localizedSearchContentTypes: contentTypesMetadata
      .filter(
        entry =>
          entry.definition.localization.enabled &&
          entry.definition.search.enabled,
      )
      .map(entry => entry.definition.id),
  });

  // Validated across *all* plugins, like content types: `buildApiPlugin` can
  // only see the pages of the plugin it is building.
  const editablePagesMetadata: RegisteredEditablePage[] = validateEditablePages(
    plugins.flatMap(plugin =>
      (plugin.editablePages ?? []).map(page =>
        registerEditablePage(page, plugin.pluginId),
      ),
    ),
  );

  assertContentAiActions(contentTypesMetadata, aiActionsMetadata);
  assertAiModelPricing(ai?.models ?? []);

  const contentNotificationsMetadata = createContentNotificationRegistry(
    plugins.flatMap(plugin =>
      (plugin.contentNotifications ?? []).map(config => ({
        config,
        pluginId: plugin.pluginId,
      })),
    ),
    contentModelsMetadata,
  );

  const notificationsMetadata = createNotificationRegistry(
    definitionsOf(plugin => plugin.notificationTypes),
  );

  const paymentsMetadata = {
    providers: validatePaymentProviders(payments?.providers ?? []),
    checkoutTtlMs:
      Math.min(
        Math.max(
          Math.trunc(
            payments?.checkoutExpiresInMinutes ??
              PAYMENT_DEFAULT_CHECKOUT_MINUTES,
          ),
          PAYMENT_CHECKOUT_MINUTES_RANGE.min,
        ),
        PAYMENT_CHECKOUT_MINUTES_RANGE.max,
      ) *
      60 *
      1000,
  };

  const passkeysMetadata = resolvePasskeysConfig({
    config: authorization?.passkeys,
    rpNameFallback: metadata.shortTitle ?? metadata.title,
    webOrigin: CONFIG.web.origin,
  });

  const permissionStaffMetadata: PermissionStaffCatalogEntry[] = plugins.map(
    plugin => ({
      pluginId: plugin.pluginId,
      admin: normalizePermissionStaffModules(plugin.permissionStaff?.admin),
      moderator: normalizePermissionStaffModules(
        plugin.permissionStaff?.moderator,
      ),
    }),
  );

  assertEditablePagePermissionsGrantable({
    pages: editablePagesMetadata,
    permissionStaff: permissionStaffMetadata,
  });

  const moderationMetadata: ModerationRegistry = validateModerationRegistry({
    catalog: permissionStaffMetadata,
    scopes: definitionsOf(plugin => plugin.moderation?.scopes),
    targets: definitionsOf(plugin => plugin.moderation?.reportTargets),
  });

  const mentionsMetadata = validateMentionsRegistry(
    definitionsOf(plugin => plugin.mentions?.targets),
  );

  const reactionsMetadata = validateReactionsRegistry(
    definitionsOf(plugin => plugin.reactions?.targets),
  );

  const { sources } = validateAnalyticsRegistry(
    definitionsOf(plugin => plugin.analytics?.sources),
    new Set(contentTypesMetadata.map(entry => entry.definition.id)),
  );
  const analyticsMetadata = {
    ...resolveAnalyticsSettings(analytics),
    sources,
    reports: registerAnalyticsReports(
      definitionsOf(plugin => plugin.analytics?.reports),
      sources,
    ),
  };

  // Everything in `core` but the two values below is fixed once the plugins are
  // in, so it is built once here - adapters, nested config objects and all.
  const staticCore: Omit<CoreVariables, "contentPreviewSecret" | "cronSecret"> =
    {
      ai,
      aiActions: aiActionsMetadata,
      analytics: analyticsMetadata,
      integrations: collectIntegrations(plugins, [
        ...(authorization?.ssoAdapters ?? []),
        ...(authorization?.integrationAdapters ?? []),
      ]),
      auditActions: auditActionsMetadata,
      auditRetentionDays,
      roleSettings: plugins.flatMap(plugin =>
        plugin.roleSettings ? [plugin.roleSettings] : [],
      ),
      queueRetentionDays,
      i18n: i18nMetadata,
      metadata,
      email,
      events: {
        adapter: events?.adapter ?? LocalEventsAdapter(),
        definitions: eventDefinitionsMetadata,
        listeners: eventsMetadata,
      },
      search: { adapter: searchAdapter },
      searchIndexers: searchIndexersMetadata,
      storage,
      authorization: {
        cookieName: authorization?.cookieName ?? DEFAULT_SESSION_COOKIE_NAME,
        cookie_expires:
          authorization?.cookieExpires ?? 1000 * 60 * 60 * 24 * 90, // 90 days
        ssoAdapters: authorization?.ssoAdapters ?? [],
        deviceCookieName: authorization?.deviceCookieName ?? "vitnode_device",
        deviceCookieExpires:
          authorization?.deviceCookieExpires ?? 1000 * 60 * 60 * 24 * 365, // 1 year,
        adminCookieName: authorization?.adminCookieName ?? "vitnode_auth_admin",
        adminCookieExpires: authorization?.adminCookieExpires ?? 1000 * 60 * 60,
        cookieSecure: authorization?.cookieSecure ?? true,
        // No default on purpose: absent means host-only, which is correct on
        // localhost, on a generated preview hostname and in production alike.
        cookieDomain: authorization?.cookieDomain,
        passkeys: passkeysMetadata,
        password: { enabled: authorization?.password ?? true },
        twoFactor: resolveTwoFactorConfig(authorization?.twoFactor),
      },
      captcha,
      personalData: collectPersonalData(plugins, coreManifest.id),
      personalInformationFields: resolvePersonalInformationFields(
        users?.personalInformation,
      ),
      privacy: resolvePrivacySettings(users),
      hasCronAdapter: !!cron,
      plugins: pluginsMetadata,
      installedPlugins,
      updates: updatesMetadata,
      cron: cronMetadata,
      editablePages: editablePagesMetadata,
      queue: queueMetadata,
      webSockets: webSocketsMetadata,
      permissionStaff: permissionStaffMetadata,
      moderation: moderationMetadata,
      notifications: notificationsMetadata,
      mentions: mentionsMetadata,
      reactions: reactionsMetadata,
      notificationWorkers,
      notificationPush,
      ogImage: resolveOgImageConfig({
        config: ogImage,
        contentTypeIds: new Set(
          contentTypesMetadata.map(entry => entry.definition.id),
        ),
        pluginTemplates: plugins.map(plugin => ({
          pluginId: plugin.pluginId,
          templates: plugin.ogImageTemplates,
        })),
      }),
      payments: paymentsMetadata,
      contentContainers: contentContainersMetadata,
      contentMaintenance: plugins.flatMap(plugin =>
        (plugin.contentMaintenance ?? []).map(handler => ({
          ...handler,
          pluginId: plugin.pluginId,
        })),
      ),
      contentModels: contentModelsMetadata,
      contentNotifications: contentNotificationsMetadata,
      contentRevalidateOrigins: content?.revalidateOrigins,
      contentTagLimits: new Map(
        plugins.flatMap(plugin =>
          Object.entries(plugin.contentTagLimits ?? {}),
        ),
      ),
      contentTypes: contentTypesMetadata,
    };
  let core: CoreVariables | undefined;

  // Without Redis, sessions, devices and staff permissions would otherwise hit
  // the database on every request. One store per app, shared by its requests.
  const memoryCache = cacheClient ? null : new MemoryCacheStore();

  // The preview secret is memoised after the first request and the cron secret
  // is read from the environment, so in practice this hands every request the
  // same object. It is shared, so nothing may mutate it.
  const coreFor = (
    contentPreviewSecret: string | undefined,
    cronSecret: string,
  ): CoreVariables => {
    if (
      !core ||
      core.contentPreviewSecret !== contentPreviewSecret ||
      core.cronSecret !== cronSecret
    ) {
      core = { ...staticCore, contentPreviewSecret, cronSecret };
    }

    return core;
  };

  return {
    attach: async c => {
      c.set("db", dbProvider);
      c.set("ai", new AIModel(c));
      c.set("audit", new AuditModel(c));
      c.set(
        "cache",
        domainCacheOf(new CacheModel(cacheClient, c, memoryCache)),
      );
      c.set("email", new EmailModel(c));
      c.set("events", new EventsModel(c));
      c.set("i18n", new I18nModel(c));
      c.set("notifications", new NotificationsModel(c as Context<EnvVitNode>));
      c.set("payments", new PaymentsModel(c));
      c.set("queue", new QueueModel(c));
      c.set("search", new SearchModel(c));
      c.set("storage", new StorageModel(c));
      c.set("realtime", realtime);

      // Resolved before `core` is set rather than per mint, so the integrations
      // panel and the routes read the same value. Memoised, so this is one query
      // on the first request of the process and nothing afterwards.
      const contentPreviewSecret = hasPreviewableContentTypes
        ? await ensureContentPreviewSecret(dbProvider)
        : undefined;

      c.set("core", coreFor(contentPreviewSecret, CONFIG.cronJobSecret));

      // Whether a localized content type's `defaultLocale` names a row in
      // `core_languages` is a fact about the *installation*, so it cannot be
      // checked when the definition is built - there is no connection yet. This is
      // that check, run at most once per process and skipped entirely when nothing
      // is localized, so an install with no localized content types never touches
      // the languages table because of this.
      if (hasLocalizedContentTypes) {
        await ensureContentLocalizationLanguages(c, contentTypesMetadata);
      }
    },
  };
};
