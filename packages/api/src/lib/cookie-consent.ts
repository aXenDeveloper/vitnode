import { z } from "zod";

import type { CookieConsentStorageKind } from "./cookie-consent-policy";
import type { MultiLangValue } from "./helpers/multi-lang";

import {
  COOKIE_CONSENT_EVENT_NAME_PATTERN,
  COOKIE_CONSENT_INTEGRATION_ID_PATTERN,
  COOKIE_CONSENT_STORAGE_KINDS,
  CookieConsentDefinitionError,
} from "./cookie-consent-policy";
import {
  COOKIE_CONSENT_ACTIONS,
  COOKIE_CONSENT_SOURCES,
  OPTIONAL_COOKIE_CONSENT_PURPOSES,
  type OptionalCookieConsentPurpose,
} from "./cookie-consent-state";

export * from "./cookie-consent-policy";
export * from "./cookie-consent-state";

/**
 * Cookie preferences: the browser-safe contract shared by the API that stores
 * a visitor's choice, the web app that asks for it and gates optional code,
 * and the AdminCP screen (AdminCP → System → Cookies & privacy).
 *
 * Everything here is data, Zod schemas and pure functions. No storage, no
 * request, no React: the server half lives in `cookie-consent.server.ts`,
 * the browser runtime in `@vitnode/core/tanstack/cookie-consent`.
 *
 * ## Model
 *
 * - **Purposes** group optional storage and integrations: Preferences,
 *   Analytics and Marketing. Necessary is always on and never asked about.
 *   A purpose is *active* only while at least one enabled integration
 *   declares it; inactive purposes are hidden, and with none active no
 *   banner is shown and no optional code runs.
 * - **Integrations** are registered in code (see
 *   {@link defineCookieConsentIntegration}). Administrators can only enable
 *   them and edit their wording, never add script or secrets.
 * - A **decision** is a signed first-party cookie the server issues
 *   ({@link COOKIE_CONSENT_COOKIE_NAME}). It names an opaque receipt and its
 *   revision, the issue and expiry times, and one `[granted, fingerprint]`
 *   pair per purpose. A purpose's choice only counts while its fingerprint
 *   matches the purpose's current fingerprint: enabling another provider or
 *   bumping an integration's `revision` re-asks about that purpose only.
 *   Wording changes never do.
 *
 * Not legal advice: the mechanism is configurable, and the operator decides
 * the classification, vendors, wording and retention.
 */

export const zodOptionalCookieConsentPurpose = z.enum(
  OPTIONAL_COOKIE_CONSENT_PURPOSES,
);

/** Bounds of what the AdminCP can save. */
export const COOKIE_CONSENT_LIMITS = {
  /** How long a choice lasts before the visitor is asked again, in days. */
  lifetimeDays: { default: 180, max: 395, min: 1 },
  title: 80,
  body: 600,
  purposeDescription: 300,
  integrationDescription: 400,
  policyUrl: 500,
  /** Registered integrations a site may enable. */
  integrations: 50,
} as const;

/** How long a storage item lives. */
export type CookieConsentDuration =
  | "persistent"
  | "session"
  | { days: number }
  | { minutes: number };

const zodDuration = z.union([
  z.literal("persistent"),
  z.literal("session"),
  z.object({ days: z.number().int().positive().max(3650) }),
  z.object({ minutes: z.number().int().positive().max(1440) }),
]);

/**
 * One cookie or key an integration (or core) writes, as visitors see it in
 * the preferences dialog. A trailing `*` in `name` matches a prefix, both in
 * the disclosure and when the browser runtime cleans storage up.
 */
export interface CookieConsentStorageItem {
  /** Cookie domain the item is set on; omit for host-only. */
  domain?: string;
  duration: CookieConsentDuration;
  kind: CookieConsentStorageKind;
  /** The exact name, or a prefix ending in `*`. */
  name: string;
  /** `third` when a vendor's own domain sets it. */
  party: "first" | "third";
  /** Cookie path; defaults to `/`. */
  path?: string;
  /** What it is for, in English. Core items use a message key instead. */
  purpose?: string;
}

export const zodCookieConsentStorageItem = z.object({
  domain: z.string().max(253).optional(),
  duration: zodDuration,
  kind: z.enum(COOKIE_CONSENT_STORAGE_KINDS),
  name: z.string().min(1).max(128),
  party: z.enum(["first", "third"]),
  path: z.string().max(200).optional(),
  purpose: z.string().max(300).optional(),
});

/**
 * What an integration can undo by itself when consent is withdrawn:
 * `complete` (all of its browser storage), `partial` (some of it) or `none`.
 * `vendorData` explains, in English, how a visitor reaches data already sent.
 */
export interface CookieConsentCleanup {
  storage: "complete" | "none" | "partial";
  vendorData?: string;
}

/**
 * A code-registered integration: everything the banner discloses and the
 * AdminCP shows about it. Browser-safe data; the browser and server code that
 * runs it are registered separately (`privacy.integrations` in the web and
 * API configs, or a plugin's `privacyIntegrations`).
 */
export interface CookieConsentIntegrationDescriptor<
  Id extends string = string,
> {
  cleanup: CookieConsentCleanup;
  /** Default disclosure, in English. The AdminCP can override it per language. */
  description: string;
  /** Event names it accepts, e.g. `page.viewed`. Anything else never reaches it. */
  events: readonly string[];
  /** Stable id, e.g. `demo-analytics`. Never reuse one for another service. */
  id: Id;
  provider: {
    /** Country or region the data is processed in, as shown to visitors. */
    location?: string;
    /** The company that receives the data. */
    name: string;
    privacyPolicyUrl?: string;
  };
  /** One or more optional purposes. It runs only when all of them are allowed. */
  purposes: readonly [
    OptionalCookieConsentPurpose,
    ...OptionalCookieConsentPurpose[],
  ];
  /**
   * Bump it on a material change - new data, new purpose, new vendor - and
   * every visitor is asked again about the purposes it declares. Wording
   * fixes do not need a bump.
   */
  revision: number;
  /** The product name visitors recognise, e.g. "Demo analytics". */
  service: string;
  /** Everything it stores on the device. */
  storage: readonly CookieConsentStorageItem[];
}

export const zodCookieConsentIntegrationDescriptor = z.object({
  cleanup: z.object({
    storage: z.enum(["complete", "none", "partial"]),
    vendorData: z.string().max(400).optional(),
  }),
  description: z
    .string()
    .min(1)
    .max(COOKIE_CONSENT_LIMITS.integrationDescription),
  events: z.array(z.string().regex(COOKIE_CONSENT_EVENT_NAME_PATTERN)).max(50),
  id: z.string().regex(COOKIE_CONSENT_INTEGRATION_ID_PATTERN),
  provider: z.object({
    location: z.string().max(80).optional(),
    name: z.string().min(1).max(120),
    privacyPolicyUrl: z
      .url({ protocol: /^https?$/ })
      .max(500)
      .optional(),
  }),
  purposes: z
    .array(zodOptionalCookieConsentPurpose)
    .min(1)
    .max(OPTIONAL_COOKIE_CONSENT_PURPOSES.length),
  revision: z.number().int().min(1),
  service: z.string().min(1).max(120),
  storage: z.array(zodCookieConsentStorageItem).max(50),
});

/**
 * An event optional integrations may receive. Its payload schema is the
 * allowlist: unknown keys are dropped, invalid payloads are never sent.
 */
export interface CookieConsentEventDefinition<
  Name extends string = string,
  Payload extends z.ZodType<Record<string, unknown>> = z.ZodType<
    Record<string, unknown>
  >,
> {
  name: Name;
  payload: Payload;
  /** The purpose that must be allowed before anything receives it. */
  purpose: OptionalCookieConsentPurpose;
}

/** The payload type of an event definition. */
export type CookieConsentEventPayload<T extends CookieConsentEventDefinition> =
  z.input<T["payload"]>;

/**
 * Declares an event for consent-aware integrations: its name, the purpose it
 * needs and the exact payload it may carry. Keep payloads to identifiers and
 * coarse values; never personal data, tokens or full URLs. Universal.
 *
 * @throws {CookieConsentDefinitionError} when the name is not dotted
 * lowercase (`checkout.started`).
 *
 * @example
 * ```ts
 * export const checkoutStarted = defineCookieConsentEvent("checkout.started", {
 *   purpose: "analytics",
 *   payload: z.object({ productId: z.string().max(64) }),
 * });
 * ```
 */
export const defineCookieConsentEvent = <
  const Name extends string,
  Payload extends z.ZodType<Record<string, unknown>>,
>(
  name: Name,
  {
    payload,
    purpose,
  }: { payload: Payload; purpose: OptionalCookieConsentPurpose },
): CookieConsentEventDefinition<Name, Payload> => {
  if (!COOKIE_CONSENT_EVENT_NAME_PATTERN.test(name)) {
    throw new CookieConsentDefinitionError(
      `Cookie consent event "${name}" must be dotted lowercase, like "checkout.started".`,
    );
  }

  return Object.freeze({ name, payload, purpose });
};

/**
 * Router navigations, sent by the browser runtime after each committed
 * navigation outside the AdminCP. `path` is the pathname only: query strings
 * and fragments are never included, and token-like segments are masked.
 */
export const pageViewedCookieConsentEvent = defineCookieConsentEvent(
  "page.viewed",
  {
    purpose: "analytics",
    payload: z.object({
      locale: z.string().max(20).optional(),
      path: z.string().min(1).max(512),
    }),
  },
);

/** Translatable text: one value per language. */
export type CookieConsentText = MultiLangValue;

const zodText = (max: number) =>
  z
    .array(
      z.object({
        languageCode: z.string().min(1).max(20),
        value: z.string().trim().max(max),
      }),
    )
    .max(20)
    .transform(items => items.filter(item => item.value !== ""));

/** The wording administrators may override; absent keys use the defaults. */
export const zodCookieConsentCopy = z.strictObject({
  title: zodText(COOKIE_CONSENT_LIMITS.title).optional(),
  body: zodText(COOKIE_CONSENT_LIMITS.body).optional(),
  purposes: z
    .strictObject({
      preferences: zodText(COOKIE_CONSENT_LIMITS.purposeDescription).optional(),
      analytics: zodText(COOKIE_CONSENT_LIMITS.purposeDescription).optional(),
      marketing: zodText(COOKIE_CONSENT_LIMITS.purposeDescription).optional(),
    })
    .optional(),
  integrations: z
    .record(
      z.string().regex(COOKIE_CONSENT_INTEGRATION_ID_PATTERN),
      zodText(COOKIE_CONSENT_LIMITS.integrationDescription),
    )
    .optional(),
});

export type CookieConsentCopy = z.output<typeof zodCookieConsentCopy>;

/**
 * A policy link: a site path (`/legal/privacy`) or an `https:` URL. Nothing
 * that runs script (`javascript:`, `data:`).
 */
export const zodCookieConsentPolicyUrl = z
  .string()
  .trim()
  .max(COOKIE_CONSENT_LIMITS.policyUrl)
  .refine(
    value =>
      (value.startsWith("/") && !value.startsWith("//")) ||
      /^https:\/\/[^\s/]+/i.test(value),
    { message: "Use a site path like /legal/privacy or an https:// URL." },
  );

/** The settings AdminCP → System → Cookies & privacy saves. */
export const zodCookieConsentSettings = z.strictObject({
  /** Registered integration ids that may run once a visitor allows them. */
  enabledIntegrations: z
    .array(z.string().regex(COOKIE_CONSENT_INTEGRATION_ID_PATTERN))
    .max(COOKIE_CONSENT_LIMITS.integrations)
    .transform(ids => [...new Set(ids)].sort()),
  /** Days until a visitor is asked again. */
  lifetimeDays: z
    .number()
    .int()
    .min(COOKIE_CONSENT_LIMITS.lifetimeDays.min)
    .max(COOKIE_CONSENT_LIMITS.lifetimeDays.max),
  /** `null` links the published Privacy Policy, if any. */
  policyUrl: zodCookieConsentPolicyUrl.nullable(),
  copy: zodCookieConsentCopy,
});

export type CookieConsentSettings = z.output<typeof zodCookieConsentSettings>;

/** Settings when nothing was saved: no integration enabled, so no banner. */
export const DEFAULT_COOKIE_CONSENT_SETTINGS: CookieConsentSettings = {
  enabledIntegrations: [],
  lifetimeDays: COOKIE_CONSENT_LIMITS.lifetimeDays.default,
  policyUrl: null,
  copy: {},
};

/** What `PUT /api/@vitnode/core/admin/site/cookies` accepts. */
export const zodCookieConsentSettingsUpdate = z.object({
  /** The revision the form loaded; a stale one is refused with `409`. */
  revision: z.number().int().min(0),
  settings: zodCookieConsentSettings,
});

export type CookieConsentSettingsUpdate = z.input<
  typeof zodCookieConsentSettingsUpdate
>;

/** Core's necessary storage, each described by `core.cookies.storage.necessary.<key>`. */
export const COOKIE_CONSENT_NECESSARY_KEYS = [
  "session",
  "admin_session",
  "device",
  "sign_in_attempt",
  "passkey",
  "consent",
  "locale",
  "theme",
  "layout",
  "comments_sort",
  "auto_translate",
  "notification_sound",
  "tab_coordination",
] as const;

/** A core storage item, described by a message key instead of text. */
export const zodCookieConsentNecessaryItem = zodCookieConsentStorageItem.extend(
  {
    key: z.enum(COOKIE_CONSENT_NECESSARY_KEYS),
  },
);

export type CookieConsentNecessaryItem = z.output<
  typeof zodCookieConsentNecessaryItem
>;

/** An enabled integration as the public dialog shows it. */
export const zodPublicCookieConsentIntegration = z.object({
  id: z.string(),
  service: z.string(),
  provider: zodCookieConsentIntegrationDescriptor.shape.provider,
  purposes: z.array(zodOptionalCookieConsentPurpose),
  /** The default English text, or the AdminCP's translations. */
  description: z.union([
    z.string(),
    zodText(COOKIE_CONSENT_LIMITS.integrationDescription),
  ]),
  storage: z.array(zodCookieConsentStorageItem),
  events: z.array(z.string()),
  cleanup: zodCookieConsentIntegrationDescriptor.shape.cleanup,
});

export type PublicCookieConsentIntegration = z.output<
  typeof zodPublicCookieConsentIntegration
>;

/**
 * What `GET /api/@vitnode/core/privacy/config` answers to anyone: the same
 * for every visitor, cacheable, no receipt. Only enabled and configured
 * integrations are listed, and only the purposes they use.
 */
export const zodPublicCookieConsentConfig = z.object({
  /** The policy version: changes only on material changes. `"none"` without optional purposes. */
  version: z.string(),
  /** The settings revision; changes with every save, wording included. */
  revision: z.number().int(),
  lifetimeDays: z.number().int(),
  policyUrl: z.string().nullable(),
  /** Active purposes with their fingerprints, in display order. */
  purposes: z.array(
    z.object({
      id: zodOptionalCookieConsentPurpose,
      fingerprint: z.string(),
      description: zodText(COOKIE_CONSENT_LIMITS.purposeDescription).optional(),
    }),
  ),
  integrations: z.array(zodPublicCookieConsentIntegration),
  necessary: z.array(zodCookieConsentNecessaryItem),
  title: zodText(COOKIE_CONSENT_LIMITS.title).optional(),
  body: zodText(COOKIE_CONSENT_LIMITS.body).optional(),
});

export type PublicCookieConsentConfig = z.output<
  typeof zodPublicCookieConsentConfig
>;

/** A config with nothing optional: what a failed read falls back to. */
export const EMPTY_PUBLIC_COOKIE_CONSENT_CONFIG: PublicCookieConsentConfig = {
  version: "none",
  revision: 0,
  lifetimeDays: COOKIE_CONSENT_LIMITS.lifetimeDays.default,
  policyUrl: null,
  purposes: [],
  integrations: [],
  necessary: [],
};

/** What `PUT /api/@vitnode/core/privacy/consent` accepts. */
export const zodCookieConsentChoice = z.strictObject({
  action: z.enum(COOKIE_CONSENT_ACTIONS),
  /**
   * With `save`, the choice per active purpose; a missing purpose is off.
   * Ignored by the other actions.
   */
  purposes: z
    .strictObject({
      preferences: z.boolean().optional(),
      analytics: z.boolean().optional(),
      marketing: z.boolean().optional(),
    })
    .optional(),
  /** The policy version the visitor saw. A stale one is refused with `409`. */
  policyVersion: z.string().max(32),
  source: z.enum(COOKIE_CONSENT_SOURCES),
});

export type CookieConsentChoice = z.input<typeof zodCookieConsentChoice>;

export const zodCookieConsentReceipt = z.object({
  v: z.literal(1),
  id: z.uuid(),
  r: z.number().int().min(1),
  iat: z.number().int().min(0),
  exp: z.number().int().min(0),
  w: z.literal(1).optional(),
  p: z.partialRecord(
    zodOptionalCookieConsentPurpose,
    z.tuple([z.union([z.literal(0), z.literal(1)]), z.string().max(32)]),
  ),
});

/** What the private consent endpoints answer about this browser. */
export const zodCookieConsentDecision = z.object({
  state: z.enum(["chosen", "expired", "unknown", "withdrawn"]),
  granted: z.array(zodOptionalCookieConsentPurpose),
  pending: z.array(zodOptionalCookieConsentPurpose),
  /** The policy version the answer was checked against. */
  policyVersion: z.string(),
  /** When the current decision was made and until when it lasts. */
  issuedAt: z.string().nullable(),
  expiresAt: z.string().nullable(),
});

export type CookieConsentDecision = z.output<typeof zodCookieConsentDecision>;
