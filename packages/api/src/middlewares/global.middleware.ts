/// <reference types="hono/secure-headers" preserve="true" />
import type { Context, Env, Next } from "hono";

import { HTTPException } from "hono/http-exception";

import type { RegisteredContentContainer } from "@/content/containers/registry";
import type { RegisteredContentType } from "@/content/registry";
import type { RegisteredContentMaintenance } from "@/content/server/historical-maintenance";
import type { RegisteredContentModel } from "@/content/server/model";
import type { ContentNotificationRegistry } from "@/content/server/notifications/registry";
import type { RegisteredIntegration } from "@/integrations/registry";
import type { PrivacySettings } from "@/lib/account-deletion/settings";
import type { DomainCache } from "@/lib/cache";
import type { LocaleRouting } from "@/lib/i18n/locale-routing";
import type { LocaleConfig, MessagesSource } from "@/lib/i18n/types";
import type { RegisteredPersonalData } from "@/lib/personal-data";
import type { RoleSettingsConfig } from "@/lib/role-settings";
import type { UpdateChannel } from "@/lib/updates/manifest";
import type { PersonalInformationFields } from "@/lib/user-personal-information";
import type { AIModel } from "@/models/ai";
import type { AuditModel } from "@/models/audit";
import type { EmailModel } from "@/models/email";
import type { EventsModel } from "@/models/events";
import type { I18nModel } from "@/models/i18n";
import type { NotificationsModel } from "@/models/notifications";
import type { PaymentsModel } from "@/models/payments";
import type { QueueModel } from "@/models/queue";
import type { SearchModel } from "@/models/search";
import type { StorageModel } from "@/models/storage";
import type { VitNodeApiConfig } from "@/vitnode.config";
import type { VitNodeRealtime } from "@/ws/registry";

import { runAfterResponse } from "@/lib/after-response";
import { MFA_ERROR_CODES } from "@/lib/mfa/errors";
import { needsMfaEnrollment } from "@/lib/mfa/policy.server";
import { findActiveSuspension } from "@/lib/moderation/warnings/suspension";
import {
  createServerServices,
  type ServerServicesOptions,
} from "@/lib/server-services";
import { SessionModel } from "@/models/session";
import { SessionAdminModel } from "@/models/session-admin";
import { runWithRealtimeKeepAlive } from "@/ws/registry";

import type { AiActionRegistry } from "../lib/ai/registry";
import type { AnalyticsSettings } from "../lib/analytics/settings";
import type { AnalyticsRegistry } from "../lib/analytics/sources";
import type { RegisteredAuditAction } from "../lib/audit/registry";
import type { BuildCronReturn } from "../lib/cron";
import type { RegisteredEditablePage } from "../lib/editable-pages";
import type { EventDefinition } from "../lib/event-definition";
import type { EventListenerConfig } from "../lib/events";
import type { InProcessApiHandler } from "../lib/fetcher/in-process-api.server";
import type { InstalledPluginRegistry } from "../lib/installed-plugins";
import type { LoggerMiddlewareType } from "../lib/logger-middleware";
import type { MentionsRegistry } from "../lib/mentions/targets";
import type { VitNodeMetadata } from "../lib/metadata";
import type { ResolvedTwoFactorConfig } from "../lib/mfa/config";
import type { ModerationRegistry } from "../lib/moderation/registry";
import type { NotificationWorkerSettings } from "../lib/notifications/preferences";
import type { NotificationRegistry } from "../lib/notifications/registry";
import type { ResolvedOgImageConfig } from "../lib/og-image/types";
import type { ResolvedPasskeysConfig } from "../lib/passkey-config";
import type { PaymentProviderApiPlugin } from "../lib/payments/provider";
import type { PermissionStaffCatalogEntry } from "../lib/permission-staff";
import type { ResolvedNotificationPushConfig } from "../lib/push/config";
import type { QueueTaskConfig } from "../lib/queue";
import type { ReactionsRegistry } from "../lib/reactions/targets";
import type { UpdateComponent } from "../lib/updates/components";
import type { WebSocketConfig } from "../lib/websocket";
import type { EventsApiPlugin } from "../models/events";
import type {
  SearchIndexerConfig,
  SearchProviderApiPlugin,
} from "../models/search";
import type { SSOAdapter } from "../models/sso";

import { resolveClientIp } from "../lib/client-ip";
import { loggerMiddleware } from "../lib/logger-middleware";

/**
 * The only `declare module "hono"` in this package: add new variables to
 * {@link EnvVariablesVitNode}. From Hono 5.0.4 its middleware extend the same
 * interface at its source, and TypeScript drops this block, leaving every
 * `c.get(...)` as `any`, unless one of theirs loads first. The reference at the
 * top of the file does that, here and in the published declarations.
 */
declare module "hono" {
  // oxlint-disable-next-line typescript/no-empty-object-type
  interface ContextVariableMap extends EnvVariablesVitNode {}
}

/** The Hono environment of every VitNode API route: see {@link EnvVariablesVitNode}. */
export interface EnvVitNode extends Env {
  Variables: EnvVariablesVitNode;
}

export interface SessionUser {
  avatarColor: string;
  avatarUrl: null | string;
  birthday: Date | null;
  coverUrl: null | string;
  createdAt: Date;
  email: string;
  emailVerified: boolean;
  firstName: null | string;
  headline: null | string;
  hideOnlineStatus: boolean;
  id: number;
  language: string;
  lastName: null | string;
  name: string;
  nameCode: string;
  newsletter: boolean;
  phone: null | string;
  roleId: number;
  showRealName: boolean;
  timeZone: null | string;
}

/**
 * What a route handler reads with `c.get(...)`. All are set before the route
 * runs: the global middleware sets most of them, `buildRoute` sets `plugin`,
 * and the admin middleware fills `admin` on `/admin/` paths. They are also
 * typed on Hono's own `Context` through `ContextVariableMap`.
 *
 * The models (`ai`, `cache`, `email`, ...) are per-request objects bound to the
 * context, so they act for the current user and plugin.
 *
 * @example
 * ```ts
 * handler: async c => {
 *   const user = c.get("user");
 *   if (!user) throw new HTTPException(401);
 *   // `latestPostsCache` comes from `defineCacheEntry` in `@/api/builders`.
 *   const posts = await c
 *     .get("cache")
 *     .entry(latestPostsCache)
 *     .remember(async () =>
 *       await c.get("db").select().from(blog_posts).limit(10),
 *     );
 *
 *   return c.json({ posts }, 200);
 * },
 * ```
 */
export interface EnvVariablesVitNode {
  /**
   * The signed-in admin, on paths containing `/admin/` only - such a request
   * without a valid admin session is answered `403` before the route runs.
   * `null` everywhere else.
   */
  admin: null | {
    user: SessionUser;
  };
  /** When the admin session expires; `null` outside `/admin/` paths. */
  adminSessionExpiresAt: Date | null;
  /** The AI model registry and action runner: see {@link AIModel}. */
  ai: AIModel;
  /**
   * Records who did what to which resource in the central audit log (the
   * AdminCP staff logs): see {@link AuditModel}.
   */
  audit: AuditModel;
  /**
   * Typed domain cache: `entry(definition, ...keyArgs)` and a plugin-scoped
   * `flush()`. Redis-backed when the API config has `redis`, a short-lived
   * in-process store otherwise. See {@link DomainCache}.
   */
  cache: DomainCache;
  /**
   * The resolved installation: the API config with its defaults applied, plus
   * everything every plugin registered. Read-only, and mostly for core's own
   * routes - prefer the models above.
   */
  core: {
    ai?: VitNodeApiConfig["ai"];
    aiActions: AiActionRegistry;
    integrations?: readonly RegisteredIntegration[];
    /** Every declared audit action - core's, the Content Engine's and each plugin's. */
    auditActions: RegisteredAuditAction[];
    /** Advanced Analytics: collection settings and every plugin's sources. */
    analytics: AnalyticsRegistry & AnalyticsSettings;
    /** Days an Activity Logs entry is kept (`activityLogs.retentionDays`); `0` keeps everything. */
    auditRetentionDays: number;
    authorization: {
      adminCookieExpires: number;
      adminCookieName: string;
      cookie_expires: number;
      /** Unset means host-only cookies; see `VitNodeApiConfig`. */
      cookieDomain: string | undefined;
      cookieName: string;
      cookieSecure: boolean;
      deviceCookieExpires: number;
      deviceCookieName: string;
      passkeys: ResolvedPasskeysConfig;
      password: { enabled: boolean };
      ssoAdapters: SSOAdapter[];
      twoFactor: ResolvedTwoFactorConfig;
    };
    captcha?: Pick<VitNodeApiConfig, "captcha">["captcha"];
    contentContainers: RegisteredContentContainer[];

    /** How plugins refresh what they derive from imported records. */
    contentMaintenance?: RegisteredContentMaintenance[];
    contentModels: RegisteredContentModel[];
    /** Content notification rules of every plugin. */
    contentNotifications?: ContentNotificationRegistry;
    contentPreviewSecret?: string;

    /** Web origins the background cache bridge posts to. */
    contentRevalidateOrigins?: string[];
    /** Tag limits the plugins set, by content type id. Read with `contentTagLimitOf`. */
    contentTagLimits?: ReadonlyMap<string, number>;
    contentTypes: RegisteredContentType[];
    cron: (BuildCronReturn & { module: string; pluginId: string })[];
    cronSecret?: string;
    /** Pages an editor may lay out, with the plugin that registered each. */
    editablePages: RegisteredEditablePage[];
    email?: VitNodeApiConfig["email"];
    events: {
      adapter: EventsApiPlugin;
      /** Every known event definition by name: registered, or used by a listener. */
      definitions: ReadonlyMap<string, EventDefinition>;
      listeners: EventListenerConfig[];
    };
    // Whether a cron adapter is configured (`buildApiConfig({ cron })`), i.e. an
    // in-process scheduler is running the registered jobs automatically. Without
    // it, jobs only run when the cron endpoint is triggered externally.
    hasCronAdapter: boolean;
    i18n: {
      defaultLocale: string;
      localeRouting: LocaleRouting;
      locales: LocaleConfig[];
      sources: MessagesSource[];
    };
    installedPlugins: InstalledPluginRegistry;
    /** Every mention target: custom ones and one per content type with mention fields. */
    mentions: MentionsRegistry;
    metadata: VitNodeMetadata;
    moderation: ModerationRegistry;
    /** Web push for notifications; `null` while `notifications.push` is off. */
    notificationPush?: null | ResolvedNotificationPushConfig;
    notifications?: NotificationRegistry;
    notificationWorkers?: NotificationWorkerSettings;
    /** Generated social cards: fonts, theme and templates, with defaults applied. */
    ogImage: ResolvedOgImageConfig;
    /** Payment provider instances and the checkout lifetime, in milliseconds. */
    payments: {
      checkoutTtlMs: number;
      providers: PaymentProviderApiPlugin[];
    };
    permissionStaff: PermissionStaffCatalogEntry[];
    /** Each plugin's export and erasure handlers, core last. */
    personalData: RegisteredPersonalData[];
    /** Which personal-information fields this install offers. */
    personalInformationFields: PersonalInformationFields;
    plugins: { id: string }[];
    /** Account deletion grace period and IP retention (`users` in the API config). */
    privacy: PrivacySettings;
    queue: QueueTaskConfig[];
    /** Days a finished queue task is kept (`queue.retentionDays`); `0` keeps everything. */
    queueRetentionDays: number;
    /** Every reaction target: custom ones and one per content type with `reactions`. */
    reactions: ReactionsRegistry;
    /** Each plugin's per-role settings, for the role editor. */
    roleSettings: RoleSettingsConfig[];
    search: { adapter: SearchProviderApiPlugin };
    searchIndexers: SearchIndexerConfig[];
    storage?: VitNodeApiConfig["storage"];
    /** Core and every catalog plugin, with the update source and versions to check. */
    updates: {
      channelOverride: null | UpdateChannel;
      components: UpdateComponent[];
      coreVersion: null | string;
      enabled: boolean;
    };
    webSockets: WebSocketConfig[];
  };
  /** The Drizzle database from the API config's `dbProvider`. */
  db: Pick<VitNodeApiConfig, "dbProvider">["dbProvider"];
  /** Renders and sends emails through the configured email adapter: see {@link EmailModel}. */
  email: EmailModel;
  /** Emits events to registered listeners. */
  events: EventsModel;
  /** Server-side translations, for output with no UI such as emails: see {@link I18nModel}. */
  i18n: I18nModel;
  /**
   * The client's IP: from a signed forwarded header (server-side fetcher
   * calls), else the socket address (or the `x-forwarded-for` hop behind
   * `VITNODE_TRUSTED_PROXY_HOPS` proxies), else `127.0.0.1`.
   */
  ipAddress: string;
  /**
   * Writes a `debug`, `warn` or `error` entry to the `core_logs` table, with
   * the request's plugin, path, IP and user, and echoes it to the console.
   */
  log: LoggerMiddlewareType;
  /** Creates and delivers user notifications. */
  notifications: NotificationsModel;
  /** Answers the reads of one page in-process. Set on `GET` requests, for core's page-data route only. */
  pageDataHandler?: InProcessApiHandler;
  /** Hosted-checkout payments through the configured providers: see {@link PaymentsModel}. */
  payments: PaymentsModel;
  /**
   * The plugin whose route is handling the request, set by every route built
   * with `buildRoute`. Scopes `cache` keys and stored files to that plugin.
   */
  plugin: {
    id: string;
  };
  /** Dispatches background queue tasks. */
  queue: QueueModel;
  /** @internal Spends one content write; answers `429` when none is left. Unset without a rate limiter. */
  rateLimitContentWrite?: () => Promise<Response | undefined>;
  /** Pushes payloads to open WebSocket connections, across instances when Redis is configured. */
  realtime: VitNodeRealtime;
  /** Indexes and queries the search adapter: see {@link SearchModel}. */
  search: SearchModel;
  /** Uploads, reads and deletes files through the storage adapter: see {@link StorageModel}. */
  storage: StorageModel;
  /**
   * Set when the session belongs to a suspended account. `user` is then
   * `null`, so every route - core's and every plugin's - treats the request as
   * a guest's. Only routes built for the suspended experience (the account
   * status page, sign-out) read this.
   */
  suspension: null | {
    /** The latest end among active suspensions; `null` while any is indefinite. */
    endsAt: Date | null;
    userId: number;
  };
  /** The signed-in user from the session cookie, or `null` for a guest. */
  user: null | SessionUser;
}

/**
 * Validates every registration once, then sets the {@link EnvVariablesVitNode}
 * variables on each request. Mounted by `VitNodeAPI`; plugins never call it.
 *
 * @throws At startup, when the plugins' registrations are invalid or collide
 * (see `createServerServices`).
 */
export const globalMiddleware = (options: ServerServicesOptions) => {
  const services = createServerServices(options);

  return async (c: Context, next: Next) => {
    if (!c.get("ipAddress")) {
      c.set("ipAddress", resolveClientIp(c));
    }
    await services.attach(c);

    const sessionUser = await new SessionModel(c).getUser();
    const suspension = sessionUser
      ? await findActiveSuspension(c, sessionUser.id)
      : null;
    c.set("user", suspension ? null : sessionUser);
    c.set(
      "suspension",
      sessionUser && suspension
        ? { endsAt: suspension.endsAt, userId: sessionUser.id }
        : null,
    );
    c.set("admin", null);
    c.set("adminSessionExpiresAt", null);
    c.set("log", loggerMiddleware(c));

    // Realtime publishes started anywhere in this request - `c.get("realtime")`
    // or a module that has no context of its own - are kept alive past the
    // response, so a serverless instance does not freeze them half-sent.
    await runWithRealtimeKeepAlive(
      task => {
        runAfterResponse(c, task);
      },
      async () => {
        await next();

        c.get("notifications").flushAfterResponse();
        c.get("email").flushAfterResponse();
      },
    );
  };
};

/** What an admin who must still set up two-factor sign-in can reach. */
const isOpenWithoutMfa = (path: string): boolean =>
  /\/@vitnode\/core\/admin\/(?:session|mfa(?:\/.*)?)$/.test(path);

/**
 * Requires a valid admin session and sets `admin`. `VitNodeAPI` runs it for
 * every path containing `/admin/`; a passive request (`?passive=true`) reads
 * the session without extending it. An admin who must use two-factor sign-in
 * and has not set it up reaches only their session and the setup routes;
 * everything else answers `403 { code: "MFA_ENROLLMENT_REQUIRED" }`.
 *
 * @throws `HTTPException(403)` without a valid admin session.
 */
export const globalAdminMiddleware = () => {
  return async (c: Context, next: Next) => {
    const session = await new SessionAdminModel(c).getSession({
      extend: c.req.query("passive") !== "true",
    });
    if (!session) throw new HTTPException(403);
    if (await findActiveSuspension(c, session.user.id)) {
      throw new HTTPException(403);
    }
    c.set("admin", {
      user: session.user,
    });
    c.set("adminSessionExpiresAt", session.expiresAt);

    if (
      !isOpenWithoutMfa(c.req.path) &&
      (await needsMfaEnrollment(c, { admin: true, user: session.user }))
    ) {
      c.header("Cache-Control", "no-store");

      return c.json({ code: MFA_ERROR_CODES.enrollmentRequired }, 403);
    }

    await next();
  };
};
