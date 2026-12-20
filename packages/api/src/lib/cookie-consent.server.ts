import type { Context } from "hono";

import { desc, eq, inArray, lt } from "drizzle-orm";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";

import {
  core_cookie_consent_records,
  core_cookie_consent_settings,
} from "@/database/cookie-consent";
import { manifest } from "@/manifest";

import type { DomainCache } from "./cache";
import type {
  CookieConsentAction,
  CookieConsentDecision,
  CookieConsentEventDefinition,
  CookieConsentEventPayload,
  CookieConsentIntegrationDescriptor,
  CookieConsentNecessaryItem,
  CookieConsentReceipt,
  CookieConsentSettings,
  OptionalCookieConsentPurpose,
  PublicCookieConsentConfig,
  ResolvedCookieConsent,
} from "./cookie-consent";

import { signPayload, verifySignedPayload } from "./api/signed-token";
import { auditDiff } from "./audit/diff";
import { writeAuditLog } from "./audit/write";
import { defineCacheEntry } from "./cache-entry";
import {
  COOKIE_CONSENT_COOKIE_NAME,
  COOKIE_CONSENT_PAGE_CACHE_TAG,
  cookieConsentPolicyVersion,
  cookieConsentPurposeFingerprints,
  DEFAULT_COOKIE_CONSENT_SETTINGS,
  grantedPurposesOfChoice,
  isCookieConsentIntegrationAllowed,
  OPTIONAL_COOKIE_CONSENT_PURPOSES,
  resolveCookieConsent,
  zodCookieConsentCopy,
  zodCookieConsentReceipt,
} from "./cookie-consent";
import { invalidatePageCacheTags } from "./page-cache";
import { createRequestMemo, createRequestSnapshot } from "./request-scope";
import { ensureServerSecret } from "./server-secret";

type Database = Omit<Context["var"]["db"], "$client">;

/** A server-side event an integration receives, only under a trusted, current grant. */
export interface CookieConsentServerEvent {
  name: string;
  payload: Record<string, unknown>;
  /** The pseudonymous receipt that allowed it. */
  receipt: { id: string; revision: number };
}

/**
 * An integration as the API registers it: the shared descriptor plus its
 * optional server half. Server-only code; it never reaches the browser.
 */
export interface CookieConsentServerIntegration {
  descriptor: Readonly<CookieConsentIntegrationDescriptor>;
  /**
   * Receives events sent with {@link trackServerCookieConsentEvent}, only
   * after the request's decision cookie was verified against the current
   * policy and its stored record. Throwing is logged and never fails the
   * caller's request.
   */
  handle?: (
    c: Context,
    event: CookieConsentServerEvent,
  ) => Promise<void> | void;
  /**
   * Whether the integration has what it needs to run (keys, endpoints).
   * `false` keeps it out of the public config, so it never runs, and the
   * AdminCP lists it as needing configuration. Defaults to configured.
   */
  isConfigured?: (c: Context) => boolean;
}

/**
 * Declares the API half of an integration. Pass the result to the API
 * config's `privacy.integrations` or a plugin's `privacyIntegrations`.
 * Server-only.
 *
 * @example
 * ```ts
 * export const statsServer = defineCookieConsentServerIntegration({
 *   descriptor: statsIntegration,
 *   isConfigured: () => !!process.env.ACME_STATS_KEY,
 *   handle: async (_c, event) => {
 *     await sendToAcme(event.name, event.payload);
 *   },
 * });
 * ```
 */
export const defineCookieConsentServerIntegration = (
  integration: CookieConsentServerIntegration,
): CookieConsentServerIntegration => integration;

/** What `c.get("core").cookieConsent` holds. */
export interface ResolvedCookieConsentConfig {
  integrations: readonly CookieConsentServerIntegration[];
  /** Days a record is kept after the choice it proves expired. */
  recordRetentionDays: number;
}

/** The settings row as the server reads it. */
export interface StoredCookieConsentSettings {
  revision: number;
  settings: CookieConsentSettings;
  updatedAt: null | string;
  updatedById: null | number;
}

const NOTHING_SAVED: StoredCookieConsentSettings = {
  revision: 0,
  settings: DEFAULT_COOKIE_CONSENT_SETTINGS,
  updatedAt: null,
  updatedById: null,
};

const zodStoredRow = z.object({
  copy: zodCookieConsentCopy.catch({}),
  enabledIntegrations: z.array(z.string()).catch([]),
  lifetimeDays: z.number().int().min(1).max(3650).catch(180),
  policyUrl: z.string().nullable().catch(null),
});

/** Reads the settings straight from Postgres. Server-only. */
export const readCookieConsentSettingsRow = async (
  db: Database,
  { lock = false }: { lock?: boolean } = {},
): Promise<StoredCookieConsentSettings> => {
  const query = db
    .select()
    .from(core_cookie_consent_settings)
    .where(eq(core_cookie_consent_settings.id, 1))
    .limit(1);
  const [row] = lock ? await query.for("update") : await query;
  if (!row) return NOTHING_SAVED;
  const settings = zodStoredRow.parse(row);

  return {
    revision: row.revision,
    settings: {
      ...settings,
      enabledIntegrations: [...settings.enabledIntegrations].sort(),
    },
    updatedAt: row.updatedAt.toISOString(),
    updatedById: row.updatedById,
  };
};

const cookieConsentOf = (c: Context): ResolvedCookieConsentConfig =>
  c.get("core").cookieConsent;

/** Whether a registered integration has its configuration. Never throws. */
export const isCookieConsentIntegrationConfigured = (
  c: Context,
  integration: CookieConsentServerIntegration,
): boolean => {
  try {
    return integration.isConfigured?.(c) ?? true;
  } catch {
    return false;
  }
};

/** Integrations that may run: registered, enabled in the AdminCP and configured. */
export const activeCookieConsentIntegrations = (
  c: Context,
  settings: CookieConsentSettings,
): CookieConsentServerIntegration[] => {
  const enabled = new Set(settings.enabledIntegrations);

  return cookieConsentOf(c).integrations.filter(
    integration =>
      enabled.has(integration.descriptor.id) &&
      isCookieConsentIntegrationConfigured(c, integration),
  );
};

/**
 * Core's own storage, always allowed: sign-in and security cookies, the
 * decision cookie itself, and settings a visitor explicitly chooses (theme,
 * language, layout). Names follow the API config.
 */
export const necessaryCookieConsentItems = (
  c: Context,
  lifetimeDays: number,
): CookieConsentNecessaryItem[] => {
  const { authorization } = c.get("core");
  const days = (ms: number) => ({
    days: Math.max(1, Math.round(ms / 86_400_000)),
  });

  return [
    {
      key: "session",
      name: authorization.cookieName,
      kind: "cookie",
      party: "first",
      duration:
        authorization.cookie_expires > 0
          ? days(authorization.cookie_expires)
          : "session",
    },
    {
      key: "admin_session",
      name: authorization.adminCookieName,
      kind: "cookie",
      party: "first",
      duration: "session",
    },
    {
      key: "device",
      name: authorization.deviceCookieName,
      kind: "cookie",
      party: "first",
      duration: days(authorization.deviceCookieExpires),
    },
    {
      key: "sign_in_attempt",
      name: `${authorization.cookieName}--*`,
      kind: "cookie",
      party: "first",
      duration: { minutes: 30 },
    },
    {
      key: "passkey",
      name: `${authorization.cookieName}_passkey_*`,
      kind: "cookie",
      party: "first",
      duration: { minutes: 5 },
    },
    {
      key: "consent",
      name: COOKIE_CONSENT_COOKIE_NAME,
      kind: "cookie",
      party: "first",
      duration: { days: lifetimeDays },
    },
    // The web app's locale cookie (`LOCALE_COOKIE_NAME` in `@vitnode/core`).
    {
      key: "locale",
      name: "vitnode_locale",
      kind: "cookie",
      party: "first",
      duration: { days: 365 },
    },
    {
      key: "theme",
      name: "theme",
      kind: "localStorage",
      party: "first",
      duration: "persistent",
    },
    {
      key: "layout",
      name: "sidebar_state",
      kind: "cookie",
      party: "first",
      duration: { days: 365 },
    },
    {
      key: "comments_sort",
      name: "vitnode_comments_sort",
      kind: "cookie",
      party: "first",
      duration: { days: 365 },
    },
    {
      key: "auto_translate",
      name: "vitnode-auto-translate",
      kind: "cookie",
      party: "first",
      duration: { days: 365 },
    },
    {
      key: "notification_sound",
      name: "vitnode.notifications.sound",
      kind: "localStorage",
      party: "first",
      duration: "persistent",
    },
    {
      key: "tab_coordination",
      name: "vitnode:*heartbeat*",
      kind: "localStorage",
      party: "first",
      duration: "persistent",
    },
  ];
};

/**
 * The public config built from stored settings: active integrations only,
 * the purposes they use with their fingerprints, and the policy version.
 * The same for every visitor. Server-only.
 */
export const projectPublicCookieConsentConfig = (
  c: Context,
  stored: StoredCookieConsentSettings,
): PublicCookieConsentConfig => {
  const { copy, lifetimeDays, policyUrl } = stored.settings;
  const active = activeCookieConsentIntegrations(c, stored.settings).map(
    integration => integration.descriptor,
  );
  const fingerprints = cookieConsentPurposeFingerprints(active);

  return {
    version: cookieConsentPolicyVersion(fingerprints),
    revision: stored.revision,
    lifetimeDays,
    policyUrl,
    purposes: OPTIONAL_COOKIE_CONSENT_PURPOSES.flatMap(id => {
      const fingerprint = fingerprints[id];
      if (!fingerprint) return [];
      const description = copy.purposes?.[id];

      return [
        {
          id,
          fingerprint,
          ...(description?.length ? { description } : {}),
        },
      ];
    }),
    integrations: active.map(descriptor => {
      const description = copy.integrations?.[descriptor.id];

      return {
        id: descriptor.id,
        service: descriptor.service,
        provider: { ...descriptor.provider },
        purposes: [...descriptor.purposes],
        description: description?.length ? description : descriptor.description,
        storage: descriptor.storage.map(item => ({ ...item })),
        events: [...descriptor.events],
        cleanup: { ...descriptor.cleanup },
      };
    }),
    necessary: necessaryCookieConsentItems(c, lifetimeDays),
    ...(copy.title?.length ? { title: copy.title } : {}),
    ...(copy.body?.length ? { body: copy.body } : {}),
  };
};

/** The stored settings, shared across instances for a minute. */
export const cookieConsentSettingsCache = defineCacheEntry({
  pluginId: manifest.id,
  name: "cookie-consent.settings",
  version: 1,
  schema: z.object({
    revision: z.number().int(),
    settings: z.string(),
    updatedAt: z.string().nullable(),
    updatedById: z.number().int().nullable(),
  }),
  ttlSeconds: 60,
});

const cacheOf = (c: Context): DomainCache | undefined => c.get("cache");

const loadSettingsThroughCache = async (
  c: Context,
): Promise<StoredCookieConsentSettings> => {
  const cache = cacheOf(c);
  const fromDatabase = async () =>
    await readCookieConsentSettingsRow(c.get("db"));
  if (!cache) return await fromDatabase();

  const entry = cache.entry(cookieConsentSettingsCache);
  const hit = await entry.get().catch(() => undefined);
  if (hit) {
    return {
      revision: hit.revision,
      settings: JSON.parse(hit.settings) as CookieConsentSettings,
      updatedAt: hit.updatedAt,
      updatedById: hit.updatedById,
    };
  }
  const stored = await fromDatabase();
  await entry
    .set({ ...stored, settings: JSON.stringify(stored.settings) })
    .catch(() => undefined);

  return stored;
};

const settingsSnapshot = createRequestSnapshot(
  async c =>
    await loadSettingsThroughCache(c).catch(
      async () => await readCookieConsentSettingsRow(c.get("db")),
    ),
);

/** The stored settings, read at most once per request. Server-only. */
export const loadCookieConsentSettings = settingsSnapshot.get;

/** The public config, read at most once per request. Server-only. */
export const loadPublicCookieConsentConfig = async (
  c: Context,
): Promise<PublicCookieConsentConfig> =>
  projectPublicCookieConsentConfig(c, await loadCookieConsentSettings(c));

// --- AdminCP saves ----------------------------------------------------------

export type CookieConsentSaveResult =
  | { before: StoredCookieConsentSettings; revision: number; status: "saved" }
  | {
      error: { ids: string[]; reason: "unknown_integration" };
      status: "refused";
    }
  | { error: { reason: "conflict"; revision: number }; status: "refused" }
  | { revision: number; status: "unchanged" };

const canonical = (settings: CookieConsentSettings): string =>
  JSON.stringify(settings, Object.keys(settings).sort());

const auditView = (settings: CookieConsentSettings) => ({
  enabledIntegrations: settings.enabledIntegrations.join(",") || null,
  lifetimeDays: settings.lifetimeDays,
  policyUrl: settings.policyUrl,
  copy: JSON.stringify(settings.copy),
});

/**
 * Replaces the settings in one transaction, against the revision the form
 * loaded: a stale revision is refused, an unregistered integration id is
 * refused, an identical submission writes nothing. The audit entry is
 * written in the same transaction. Call
 * {@link afterCookieConsentSettingsSaved} once it has committed. Server-only.
 */
export const saveCookieConsentSettings = async (
  c: Context,
  tx: Database,
  {
    revision,
    settings,
    userId,
  }: { revision: number; settings: CookieConsentSettings; userId: number },
): Promise<CookieConsentSaveResult> => {
  const registered = new Set(
    cookieConsentOf(c).integrations.map(
      integration => integration.descriptor.id,
    ),
  );
  const unknown = [
    ...settings.enabledIntegrations,
    ...Object.keys(settings.copy.integrations ?? {}),
  ].filter(id => !registered.has(id));
  if (unknown.length > 0) {
    return {
      error: { ids: [...new Set(unknown)], reason: "unknown_integration" },
      status: "refused",
    };
  }

  const before = await readCookieConsentSettingsRow(tx, { lock: true });
  if (before.revision !== revision) {
    return {
      error: { reason: "conflict", revision: before.revision },
      status: "refused",
    };
  }
  if (canonical(before.settings) === canonical(settings)) {
    return { revision, status: "unchanged" };
  }

  const next = revision + 1;
  const values = {
    copy: settings.copy,
    enabledIntegrations: settings.enabledIntegrations,
    lifetimeDays: settings.lifetimeDays,
    policyUrl: settings.policyUrl,
    revision: next,
    updatedById: userId,
  };
  if (revision === 0) {
    const [inserted] = await tx
      .insert(core_cookie_consent_settings)
      .values({ id: 1, ...values })
      .onConflictDoNothing({ target: core_cookie_consent_settings.id })
      .returning({ revision: core_cookie_consent_settings.revision });
    if (!inserted) {
      const current = await readCookieConsentSettingsRow(tx, { lock: true });

      return {
        error: { reason: "conflict", revision: current.revision },
        status: "refused",
      };
    }
  } else {
    await tx
      .update(core_cookie_consent_settings)
      .set(values)
      .where(eq(core_cookie_consent_settings.id, 1));
  }

  await writeAuditLog(
    c,
    {
      action: "settings.updated",
      changes: auditDiff({
        after: auditView(settings),
        before: auditView(before.settings),
      }),
      target: {
        id: "cookie_consent",
        label: "Cookies & privacy",
        type: "settings",
      },
    },
    tx,
  );

  return { before, revision: next, status: "saved" };
};

/** Expires the cached settings and every cached page built from them. Server-only. */
export const afterCookieConsentSettingsSaved = async (
  c: Context,
): Promise<void> => {
  settingsSnapshot.forget(c);
  await cacheOf(c)
    ?.entry(cookieConsentSettingsCache)
    .delete()
    .catch(() => undefined);
  await invalidatePageCacheTags([COOKIE_CONSENT_PAGE_CACHE_TAG], {
    mode: "hard",
  });
};

/** Throws the HTTP answer of a refused settings save. */
export const throwCookieConsentSaveError = (
  error: Extract<CookieConsentSaveResult, { status: "refused" }>["error"],
): never => {
  if (error.reason === "conflict") {
    throw new HTTPException(409, {
      res: Response.json(
        { code: "STALE_REVISION", revision: error.revision },
        { status: 409 },
      ),
    });
  }

  throw new HTTPException(400, {
    res: Response.json(
      { code: "UNKNOWN_INTEGRATION", ids: error.ids },
      { status: 400 },
    ),
  });
};

// --- The decision cookie ----------------------------------------------------

const SECRET_NAME = "cookie_consent_v1";

const secretOf = async (c: Context): Promise<string> =>
  await ensureServerSecret(c.get("db"), SECRET_NAME);

const cookieOptions = (c: Context) => {
  const { cookieDomain, cookieSecure } = c.get("core").authorization;

  return {
    domain: cookieDomain,
    // Readable by the page: the browser gates optional code on it before any
    // request. It holds no secret, and the server trusts only its signature.
    httpOnly: false,
    path: "/",
    sameSite: "Lax" as const,
    secure: cookieSecure,
  };
};

/** The request's decision cookie when its signature holds, else `null`. Server-only. */
export const readSignedCookieConsent = async (
  c: Context,
): Promise<CookieConsentReceipt | null> => {
  const value = getCookie(c, COOKIE_CONSENT_COOKIE_NAME);
  if (!value || value.length > 1024) return null;

  return verifySignedPayload(await secretOf(c), value, zodCookieConsentReceipt);
};

const latestRecordOf = async (db: Database, receiptId: string) => {
  const [row] = await db
    .select({
      action: core_cookie_consent_records.action,
      expiresAt: core_cookie_consent_records.expiresAt,
      revision: core_cookie_consent_records.revision,
    })
    .from(core_cookie_consent_records)
    .where(eq(core_cookie_consent_records.receiptId, receiptId))
    .orderBy(desc(core_cookie_consent_records.revision))
    .limit(1);

  return row;
};

/** A decision the server may rely on. */
export interface TrustedCookieConsent extends ResolvedCookieConsent {
  config: PublicCookieConsentConfig;
}

const trustedMemo = createRequestMemo<TrustedCookieConsent>();

const nowSeconds = () => Math.floor(Date.now() / 1000);

/**
 * The request's decision as the server may rely on it: signed by this
 * server, not expired, matching the current policy per purpose, and still
 * the newest stored revision of its receipt - so a decision the visitor has
 * since changed or withdrawn, or asked to forget, no longer counts even if
 * an old cookie is replayed. Anything else reads as `unknown`. Memoised per
 * request. Server-only.
 */
export const readTrustedCookieConsent = async (
  c: Context,
): Promise<TrustedCookieConsent> =>
  await trustedMemo.get(c, "", async () => {
    const config = await loadPublicCookieConsentConfig(c);
    let receipt = await readSignedCookieConsent(c).catch(() => null);
    if (receipt) {
      const latest = await latestRecordOf(c.get("db"), receipt.id);
      if (!latest || latest.revision !== receipt.r) receipt = null;
    }

    return { ...resolveCookieConsent(receipt, config, nowSeconds()), config };
  });

/** The private view of a decision: no receipt id. */
export const cookieConsentDecisionView = (
  resolved: ResolvedCookieConsent,
  policyVersion: string,
): CookieConsentDecision => ({
  state: resolved.state,
  granted: [...resolved.granted],
  pending: [...resolved.pending],
  policyVersion,
  issuedAt: resolved.receipt
    ? new Date(resolved.receipt.iat * 1000).toISOString()
    : null,
  expiresAt: resolved.receipt
    ? new Date(resolved.receipt.exp * 1000).toISOString()
    : null,
});

/** Why a choice was refused. */
export interface CookieConsentChoiceError {
  reason: "stale_policy";
  version: string;
}

/**
 * Records a visitor's choice and sets the new decision cookie: a new receipt
 * when the browser has no valid one, else the next revision of the same
 * receipt. Stores only the receipt, revision, action, source, the answer per
 * active purpose, the policy version and the times. Server-only.
 */
export const recordCookieConsentChoice = async (
  c: Context,
  choice: {
    action: CookieConsentAction;
    policyVersion: string;
    purposes?: Partial<Record<OptionalCookieConsentPurpose, boolean>>;
    source: "banner" | "settings";
  },
): Promise<
  | { error: CookieConsentChoiceError; status: "refused" }
  | {
      receipt: CookieConsentReceipt;
      resolved: ResolvedCookieConsent;
      status: "saved";
      version: string;
    }
> => {
  trustedMemo.forget(c);
  const config = await loadPublicCookieConsentConfig(c);
  if (choice.policyVersion !== config.version) {
    return {
      error: { reason: "stale_policy", version: config.version },
      status: "refused",
    };
  }

  const active = config.purposes.map(purpose => purpose.id);
  const granted = grantedPurposesOfChoice(choice, active);
  const previous = await readSignedCookieConsent(c).catch(() => null);
  const issuedAt = nowSeconds();
  const expiresAt = issuedAt + config.lifetimeDays * 86_400;
  const answers = Object.fromEntries(
    active.map(purpose => [purpose, granted.includes(purpose)]),
  );

  const db = c.get("db");
  const receipt = await db.transaction(async tx => {
    let receiptId = previous?.id ?? crypto.randomUUID();
    let revision = 1;
    if (previous) {
      const latest = await latestRecordOf(tx, previous.id);
      if (latest) revision = latest.revision + 1;
      // A receipt that was forgotten starts again under a new id.
      else receiptId = crypto.randomUUID();
    }
    await tx.insert(core_cookie_consent_records).values({
      action: choice.action,
      expiresAt: new Date(expiresAt * 1000),
      policyVersion: config.version,
      purposes: answers,
      receiptId,
      revision,
      source: choice.source,
    });

    return {
      v: 1 as const,
      id: receiptId,
      r: revision,
      iat: issuedAt,
      exp: expiresAt,
      ...(choice.action === "withdraw" ? { w: 1 as const } : {}),
      p: Object.fromEntries(
        config.purposes.map(({ fingerprint, id }) => [
          id,
          [granted.includes(id) ? 1 : 0, fingerprint] as [0 | 1, string],
        ]),
      ),
    } satisfies CookieConsentReceipt;
  });

  setCookie(
    c,
    COOKIE_CONSENT_COOKIE_NAME,
    signPayload(await secretOf(c), receipt),
    {
      ...cookieOptions(c),
      expires: new Date(receipt.exp * 1000),
    },
  );

  return {
    receipt,
    resolved: resolveCookieConsent(receipt, config, issuedAt),
    status: "saved",
    version: config.version,
  };
};

/**
 * Forgets this browser's choice: deletes every record of its receipt and
 * clears the cookie, so the visitor is asked again. Returns how many records
 * were deleted. Server-only.
 */
export const forgetCookieConsent = async (c: Context): Promise<number> => {
  trustedMemo.forget(c);
  const receipt = await readSignedCookieConsent(c).catch(() => null);
  deleteCookie(c, COOKIE_CONSENT_COOKIE_NAME, cookieOptions(c));
  if (!receipt) return 0;

  const deleted = await c
    .get("db")
    .delete(core_cookie_consent_records)
    .where(eq(core_cookie_consent_records.receiptId, receipt.id))
    .returning({ id: core_cookie_consent_records.id });

  return deleted.length;
};

// --- Server-side events -----------------------------------------------------

/** A receipt captured for work that runs later (a queue task, a webhook). */
export interface CookieConsentReceiptRef {
  id: string;
  revision: number;
}

/**
 * The receipt behind the request's trusted decision, to store with deferred
 * work and check again with {@link recheckCookieConsentReceipt} when it runs.
 * `null` when nothing optional is allowed. Server-only.
 */
export const captureCookieConsentReceipt = async (
  c: Context,
): Promise<CookieConsentReceiptRef | null> => {
  const trusted = await readTrustedCookieConsent(c);
  if (
    trusted.state !== "chosen" ||
    trusted.granted.length === 0 ||
    !trusted.receipt
  ) {
    return null;
  }

  return { id: trusted.receipt.id, revision: trusted.receipt.r };
};

/**
 * Whether `purpose` is still allowed for a captured receipt when deferred
 * work runs: the receipt's newest stored record must be the captured
 * revision or a later one that still grants it, under the current policy
 * version, and not expired. A withdrawal, a forgotten receipt or a material
 * policy change since capture all answer `false`. Server-only.
 */
export const recheckCookieConsentReceipt = async (
  c: Context,
  receipt: CookieConsentReceiptRef | null,
  purpose: OptionalCookieConsentPurpose,
): Promise<boolean> => {
  if (!receipt) return false;
  const config = await loadPublicCookieConsentConfig(c);
  const [row] = await c
    .get("db")
    .select({
      expiresAt: core_cookie_consent_records.expiresAt,
      policyVersion: core_cookie_consent_records.policyVersion,
      purposes: core_cookie_consent_records.purposes,
      revision: core_cookie_consent_records.revision,
    })
    .from(core_cookie_consent_records)
    .where(eq(core_cookie_consent_records.receiptId, receipt.id))
    .orderBy(desc(core_cookie_consent_records.revision))
    .limit(1);

  return (
    !!row &&
    row.revision >= receipt.revision &&
    row.policyVersion === config.version &&
    row.expiresAt.getTime() > Date.now() &&
    row.purposes[purpose] === true
  );
};

/**
 * Sends a server-side event to every active integration that accepts it,
 * only when the request carries a trusted decision allowing the event's
 * purpose and each integration's purposes. The payload is parsed with the
 * event's schema first (unknown keys dropped). A client-sent flag is never
 * proof: only the signed, stored decision counts. Returns the ids of the
 * integrations that received it. Never throws for an integration failure.
 * Server-only.
 *
 * @example
 * ```ts
 * await trackServerCookieConsentEvent(c, purchaseCompleted, { productId });
 * ```
 */
export const trackServerCookieConsentEvent = async <
  T extends CookieConsentEventDefinition,
>(
  c: Context,
  event: T,
  payload: CookieConsentEventPayload<T>,
): Promise<string[]> => {
  const trusted = await readTrustedCookieConsent(c);
  if (
    trusted.state !== "chosen" ||
    !trusted.receipt ||
    !trusted.granted.includes(event.purpose)
  ) {
    return [];
  }
  const parsed = event.payload.safeParse(payload);
  if (!parsed.success) return [];

  const { settings } = await loadCookieConsentSettings(c);
  const receiptRef = { id: trusted.receipt.id, revision: trusted.receipt.r };
  const delivered: string[] = [];
  for (const integration of activeCookieConsentIntegrations(c, settings)) {
    const { descriptor, handle } = integration;
    if (
      !handle ||
      !descriptor.events.includes(event.name) ||
      !descriptor.purposes.includes(event.purpose) ||
      !isCookieConsentIntegrationAllowed(descriptor, trusted.granted)
    ) {
      continue;
    }
    try {
      await handle(c, {
        name: event.name,
        payload: parsed.data,
        receipt: receiptRef,
      });
      delivered.push(descriptor.id);
    } catch (error) {
      // An integration failure never fails the caller's request.
      // oxlint-disable-next-line no-console
      console.error(
        `Cookie consent integration "${descriptor.id}" failed to handle "${event.name}": ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  return delivered;
};

// --- Retention ----------------------------------------------------------------

const DELETE_BATCH = 1000;
const MAX_BATCHES = 20;

/**
 * Deletes records whose choice expired more than `recordRetentionDays` ago,
 * in bounded batches. Returns how many rows were deleted. Server-only.
 */
export const deleteExpiredCookieConsentRecords = async (
  c: Context,
): Promise<number> => {
  const cutoff = new Date(
    Date.now() - cookieConsentOf(c).recordRetentionDays * 86_400_000,
  );
  const db = c.get("db");
  let total = 0;
  for (let batch = 0; batch < MAX_BATCHES; batch += 1) {
    const ids = await db
      .select({ id: core_cookie_consent_records.id })
      .from(core_cookie_consent_records)
      .where(lt(core_cookie_consent_records.expiresAt, cutoff))
      .limit(DELETE_BATCH);
    if (ids.length === 0) break;
    const deleted = await db
      .delete(core_cookie_consent_records)
      .where(
        inArray(
          core_cookie_consent_records.id,
          ids.map(row => row.id),
        ),
      )
      .returning({ id: core_cookie_consent_records.id });
    total += deleted.length;
    if (deleted.length < DELETE_BATCH) break;
  }

  return total;
};
