import type {
  CookieConsentIntegrationDescriptor,
  CookieConsentStorageItem,
  PublicCookieConsentConfig,
} from "./cookie-consent";

/**
 * The zod-free half of the cookie preferences contract: constants, the
 * decision cookie's shape and the pure functions that decide what a decision
 * allows. The browser's always-loaded consent store imports only this, so
 * the shared page bundle never pulls in schemas. Browser-safe; re-exported
 * by `@vitnode/api/lib/cookie-consent`.
 */

/** Every purpose, `necessary` first. */
export const COOKIE_CONSENT_PURPOSES = [
  "necessary",
  "preferences",
  "analytics",
  "marketing",
] as const;

export type CookieConsentPurpose = (typeof COOKIE_CONSENT_PURPOSES)[number];

/** The purposes a visitor chooses; `necessary` is always allowed. */
export const OPTIONAL_COOKIE_CONSENT_PURPOSES = [
  "preferences",
  "analytics",
  "marketing",
] as const;

export type OptionalCookieConsentPurpose =
  (typeof OPTIONAL_COOKIE_CONSENT_PURPOSES)[number];

/** The decision cookie. Readable by scripts on purpose: it holds no secret. */
export const COOKIE_CONSENT_COOKIE_NAME = "vitnode_consent";

/** The `BroadcastChannel` tabs use to share a new decision at once. */
export const COOKIE_CONSENT_CHANNEL = "vitnode:consent";

/** The page-cache tag of every response built from the public config. */
export const COOKIE_CONSENT_PAGE_CACHE_TAG = "core:cookie-consent";

/** How a visitor answered. `withdraw` turns every optional purpose off after an earlier grant. */
export const COOKIE_CONSENT_ACTIONS = [
  "accept_all",
  "reject_optional",
  "save",
  "withdraw",
] as const;

export type CookieConsentAction = (typeof COOKIE_CONSENT_ACTIONS)[number];

/** Where the choice was made. */
export const COOKIE_CONSENT_SOURCES = ["banner", "settings"] as const;

/**
 * The decision cookie's signed payload. Short keys keep the cookie small:
 * `v` format, `id` receipt, `r` revision, `iat`/`exp` seconds since the
 * epoch, `w` withdrawn, `p` purpose → `[granted 0|1, fingerprint]`.
 */
export interface CookieConsentReceipt {
  exp: number;
  iat: number;
  id: string;
  p: Partial<Record<OptionalCookieConsentPurpose, [0 | 1, string]>>;
  r: number;
  v: 1;
  w?: 1;
}

const UUID_PATTERN =
  /^[\da-f]{8}-[\da-f]{4}-[1-8][\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;

const isWholeNumber = (value: unknown, min: number): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= min;

/**
 * Checks a decoded payload's shape without a schema library. The server
 * validates the same shape with `zodCookieConsentReceipt` after checking the
 * signature. Pure.
 */
export const isCookieConsentReceipt = (
  value: unknown,
): value is CookieConsentReceipt => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const record = value as Record<string, unknown>;
  if (
    record.v !== 1 ||
    typeof record.id !== "string" ||
    !UUID_PATTERN.test(record.id) ||
    !isWholeNumber(record.r, 1) ||
    !isWholeNumber(record.iat, 0) ||
    !isWholeNumber(record.exp, 0) ||
    (record.w !== undefined && record.w !== 1) ||
    typeof record.p !== "object" ||
    record.p === null ||
    Array.isArray(record.p)
  ) {
    return false;
  }

  return Object.entries(record.p).every(
    ([purpose, answer]) =>
      (OPTIONAL_COOKIE_CONSENT_PURPOSES as readonly string[]).includes(
        purpose,
      ) &&
      Array.isArray(answer) &&
      answer.length === 2 &&
      (answer[0] === 0 || answer[0] === 1) &&
      typeof answer[1] === "string" &&
      answer[1].length <= 32,
  );
};

/**
 * A browser's consent state:
 *
 * - `unknown` - no valid decision (none yet, unreadable, or forged);
 * - `chosen` - a current decision;
 * - `expired` - a decision past its lifetime: nothing optional runs;
 * - `withdrawn` - the visitor withdrew: nothing optional runs.
 */
export type CookieConsentState = "chosen" | "expired" | "unknown" | "withdrawn";

/** A decision checked against the current config. */
export interface ResolvedCookieConsent {
  /** Allowed purposes. Always empty unless `state` is `chosen`. */
  granted: readonly OptionalCookieConsentPurpose[];
  /** Active purposes without a current answer: the visitor should be asked. */
  pending: readonly OptionalCookieConsentPurpose[];
  receipt: CookieConsentReceipt | null;
  /** A decision exists but a purpose changed materially since. */
  stale: boolean;
  state: CookieConsentState;
}

/**
 * Checks a decision against the current config: expiry, then each active
 * purpose's fingerprint. A purpose whose provider or integrations changed is
 * `pending` and not granted. Inactive purposes are ignored. Pure; the caller
 * verifies the signature (server) or trusts its own cookie (browser).
 */
export const resolveCookieConsent = (
  receipt: CookieConsentReceipt | null,
  config: Pick<PublicCookieConsentConfig, "purposes">,
  nowSeconds: number,
): ResolvedCookieConsent => {
  const active = config.purposes.map(purpose => purpose.id);
  if (!receipt) {
    return {
      granted: [],
      pending: active,
      receipt: null,
      stale: false,
      state: "unknown",
    };
  }
  if (receipt.exp <= nowSeconds) {
    return {
      granted: [],
      pending: active,
      receipt,
      stale: false,
      state: "expired",
    };
  }

  const granted: OptionalCookieConsentPurpose[] = [];
  const pending: OptionalCookieConsentPurpose[] = [];
  for (const { fingerprint, id } of config.purposes) {
    const answer = receipt.p[id];
    if (answer?.[1] !== fingerprint) pending.push(id);
    else if (answer[0] === 1 && receipt.w !== 1) granted.push(id);
  }

  return {
    granted,
    pending,
    receipt,
    stale: pending.length > 0 && Object.keys(receipt.p).length > 0,
    state: receipt.w === 1 ? "withdrawn" : "chosen",
  };
};

/** The purposes a choice grants, limited to the active ones. Pure. */
export const grantedPurposesOfChoice = (
  choice: {
    action: CookieConsentAction;
    purposes?: Partial<
      Record<OptionalCookieConsentPurpose, boolean | undefined>
    >;
  },
  active: readonly OptionalCookieConsentPurpose[],
): OptionalCookieConsentPurpose[] => {
  if (choice.action === "accept_all") return [...active];
  if (choice.action !== "save") return [];

  return active.filter(purpose => choice.purposes?.[purpose] === true);
};

/** Whether an integration may run: enabled, and every purpose it declares allowed. Pure. */
export const isCookieConsentIntegrationAllowed = (
  integration: Pick<CookieConsentIntegrationDescriptor, "purposes">,
  granted: readonly OptionalCookieConsentPurpose[],
): boolean => integration.purposes.every(purpose => granted.includes(purpose));

/** Reads the unsigned body of a decision cookie, or `null`. Browser-safe; never trusted on the server. */
export const decodeCookieConsentReceipt = (
  value: null | string | undefined,
): CookieConsentReceipt | null => {
  if (!value) return null;
  const [body, signature] = value.split(".");
  if (!body || !signature || value.split(".").length !== 2) return null;
  try {
    const base64 = body.replaceAll("-", "+").replaceAll("_", "/");
    const json = new TextDecoder().decode(
      Uint8Array.from(atob(base64), char => char.charCodeAt(0)),
    );
    const parsed: unknown = JSON.parse(json);

    return isCookieConsentReceipt(parsed) ? parsed : null;
  } catch {
    return null;
  }
};

/** Core's built-in Preferences integration: remembered searches and sign-in method. */
export const REMEMBERED_INTEGRATION_ID = "vitnode-remembered";

/** The local storage keys {@link REMEMBERED_INTEGRATION_ID} writes. */
export const REMEMBERED_STORAGE_KEYS = [
  "vitnode-search-recent",
  "vitnode-admin-search-recent",
  "vitnode_last_sign_in_method",
] as const;

/**
 * Declares an integration the site can offer behind cookie preferences: its
 * provider, purposes, storage and the events it accepts, returned frozen.
 * Universal and schema-free, so registering one costs the shared bundle next
 * to nothing: import the same object from the browser and the server halves.
 * The API validates every registered descriptor when it starts, and refuses
 * to boot on an invalid id, purpose, event name or storage entry.
 *
 * @example
 * ```ts
 * export const statsIntegration = defineCookieConsentIntegration({
 *   id: "acme-stats",
 *   service: "Acme Stats",
 *   provider: { name: "Acme Inc.", privacyPolicyUrl: "https://acme.example/privacy" },
 *   purposes: ["analytics"],
 *   revision: 1,
 *   description: "Counts page views and button clicks to improve the site.",
 *   storage: [{ name: "acme_id", kind: "cookie", party: "first", duration: { days: 180 } }],
 *   events: ["page.viewed", "checkout.started"],
 *   cleanup: { storage: "complete", vendorData: "Ask Acme to delete collected data." },
 * });
 * ```
 */
export const defineCookieConsentIntegration = <
  const T extends CookieConsentIntegrationDescriptor,
>(
  descriptor: T,
): Readonly<T> => Object.freeze(descriptor);
