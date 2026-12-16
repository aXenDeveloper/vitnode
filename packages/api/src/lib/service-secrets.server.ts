/**
 * Purpose-scoped service credentials: one key for the scheduler, one for
 * front-end revalidation, one for signing forwarded visitor IPs.
 *
 * Server-only. Parsing ({@link parseServiceSecrets}) is pure and takes the
 * environment as an argument; {@link resolveServiceSecrets} reads the active
 * runtime environment on every call, so late-bound Worker bindings and a
 * rotated key apply without a restart. Nothing here runs at module load.
 *
 * Raw values never leave this module except as a sender key or through
 * constant-time verification. Diagnostics carry only purpose, status and a
 * stable reason code.
 */

import {
  INSECURE_CRON_SECRETS,
  INSECURE_DEFAULT_CRON_SECRET,
} from "@/lib/config";

/** The three service credentials. Closed: nothing else gets a key here. */
export const SERVICE_SECRET_PURPOSES = [
  "cron",
  "revalidation",
  "internal",
] as const;

export type ServiceSecretPurpose = (typeof SERVICE_SECRET_PURPOSES)[number];

/** The environment variable that holds each purpose's active key. */
export const SERVICE_SECRET_ENV = {
  cron: "VITNODE_CRON_SECRET",
  internal: "VITNODE_INTERNAL_API_SECRET",
  revalidation: "VITNODE_REVALIDATION_SECRET",
} as const satisfies Record<ServiceSecretPurpose, string>;

/** The shared pre-migration variable, read only in legacy mode. */
export const LEGACY_SERVICE_SECRET_ENV = "CRON_SECRET";

const PREVIOUS_SUFFIX = "_PREVIOUS";
const PREVIOUS_UNTIL_SUFFIX = "_PREVIOUS_UNTIL";

/** Every variable whose presence switches a process to the new contract. */
export const SERVICE_SECRET_ENV_NAMES: readonly string[] =
  SERVICE_SECRET_PURPOSES.flatMap(purpose => {
    const name = SERVICE_SECRET_ENV[purpose];

    return [
      name,
      `${name}${PREVIOUS_SUFFIX}`,
      `${name}${PREVIOUS_UNTIL_SUFFIX}`,
    ];
  });

/**
 * Sample values printed in VitNode's own docs and templates. They decode as
 * valid keys, which is exactly why they are refused everywhere.
 */
export const SAMPLE_SERVICE_SECRETS: readonly string[] = [
  "REPLACE_ME_with_32_random_bytes_base64url00",
  "0000000000000000000000000000000000000000000000000000000000000000",
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
  "change_me_to_a_long_random_secret_string",
  "a-long-random-string",
  "b7c1f0e2d9a84c53b6e1f7a02d48c9e5",
];

const PLACEHOLDERS = new Set([
  ...INSECURE_CRON_SECRETS,
  ...SAMPLE_SERVICE_SECRETS,
]);

/**
 * How a process resolves its keys:
 * - `dedicated`: at least one `VITNODE_*_SECRET` variable is present, so only
 *   the new contract applies, per purpose, with no fallback.
 * - `legacy`: none is present and `CRON_SECRET` is a real value, shared by
 *   all three purposes for one transition release.
 * - `development`: none is present, `NODE_ENV=development`, and `CRON_SECRET`
 *   is unset or a placeholder. Cron and revalidation run on it; forwarding
 *   stays off.
 * - `unconfigured`: nothing usable.
 */
export type ServiceSecretMode =
  | "dedicated"
  | "development"
  | "legacy"
  | "unconfigured";

/** Stable, non-sensitive reason codes. Safe for logs and diagnostics. */
export type ServiceSecretReason =
  | "duplicate"
  | "empty"
  | "malformed"
  | "not_set"
  | "placeholder"
  | "previous_incomplete"
  | "previous_invalid"
  | "previous_until_invalid"
  | "whitespace";

export interface ServiceSecretPrevious {
  /** Epoch milliseconds; the key is refused from this instant on. */
  until: number;
  value: string;
}

export type ServiceSecretResolution =
  | {
      active: string;
      mode: Exclude<ServiceSecretMode, "unconfigured">;
      /** Accepted by verifiers until `until`, never sent. */
      previous: null | ServiceSecretPrevious;
      purpose: ServiceSecretPurpose;
      status: "configured";
    }
  | {
      mode: ServiceSecretMode;
      purpose: ServiceSecretPurpose;
      reason: ServiceSecretReason;
      status: "invalid" | "missing";
    };

export interface ServiceSecrets {
  mode: ServiceSecretMode;
  purposes: Record<ServiceSecretPurpose, ServiceSecretResolution>;
}

/** What an operator may see about one purpose. Never contains a value. */
export interface ServiceSecretDiagnostic {
  mode: ServiceSecretMode;
  purpose: ServiceSecretPurpose;
  reason: null | ServiceSecretReason;
  /** `active` while a previous key is still accepted, `expired` after. */
  rotation: "active" | "expired" | "none";
  /** One credential serves every purpose (legacy or development mode). */
  shared: boolean;
  status: "configured" | "invalid" | "missing";
}

type Env = Readonly<Record<string, string | undefined>>;

const HEX_KEY = /^(?:[0-9a-f]{64}|[0-9A-F]{64})$/;
const BASE64URL_KEY = /^[A-Za-z0-9_-]{43}$/;
const UTC_TIMESTAMP =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?Z$/;

const decodeBase64Url = (value: string): null | Uint8Array => {
  const base64 = value.replaceAll("-", "+").replaceAll("_", "/") + "=";
  let binary: string;
  try {
    binary = atob(base64);
  } catch {
    return null;
  }
  const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
  // Canonical only: the last character must not carry unused bits, or two
  // different strings would decode to the same key.
  const reencoded = btoa(binary)
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");

  return reencoded === value ? bytes : null;
};

const decodeHex = (value: string): Uint8Array =>
  Uint8Array.from({ length: value.length / 2 }, (_, index) =>
    Number.parseInt(value.slice(index * 2, index * 2 + 2), 16),
  );

type KeyCheck =
  | { bytes: Uint8Array; ok: true }
  | { ok: false; reason: ServiceSecretReason };

/**
 * Validates one new-contract key: 32 bytes as canonical unpadded base64url
 * (43 characters) or 64 hexadecimal characters, no surrounding whitespace,
 * not a published placeholder.
 */
export const checkServiceSecretKey = (value: string): KeyCheck => {
  if (value.length === 0) return { ok: false, reason: "empty" };
  if (value.trim() !== value) return { ok: false, reason: "whitespace" };
  if (PLACEHOLDERS.has(value)) return { ok: false, reason: "placeholder" };
  if (HEX_KEY.test(value)) return { bytes: decodeHex(value), ok: true };
  if (BASE64URL_KEY.test(value)) {
    const bytes = decodeBase64Url(value);
    if (bytes?.length === 32) return { bytes, ok: true };
  }
  return { ok: false, reason: "malformed" };
};

const bytesKey = (bytes: Uint8Array): string =>
  Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");

const parseUntil = (value: string): null | number => {
  if (!UTC_TIMESTAMP.test(value)) return null;
  const time = Date.parse(value);

  return Number.isFinite(time) ? time : null;
};

interface Slot {
  bytes: Uint8Array;
  purpose: ServiceSecretPurpose;
}

type Draft =
  | {
      active: string;
      activeBytes: Uint8Array;
      previous: null | (ServiceSecretPrevious & { bytes: Uint8Array });
    }
  | { reason: ServiceSecretReason; status: "invalid" | "missing" };

const draftPurpose = (env: Env, purpose: ServiceSecretPurpose): Draft => {
  const name = SERVICE_SECRET_ENV[purpose];
  const active = env[name];
  const previous = env[`${name}${PREVIOUS_SUFFIX}`];
  const until = env[`${name}${PREVIOUS_UNTIL_SUFFIX}`];

  if (active === undefined) {
    // A previous key with no active one is a half-finished rotation, not an
    // unused feature: refuse it loudly rather than leave it lying around.
    return previous === undefined && until === undefined
      ? { reason: "not_set", status: "missing" }
      : { reason: "previous_incomplete", status: "invalid" };
  }

  const activeCheck = checkServiceSecretKey(active);
  if (!activeCheck.ok) return { reason: activeCheck.reason, status: "invalid" };

  if (previous === undefined && until === undefined) {
    return { active, activeBytes: activeCheck.bytes, previous: null };
  }
  if (previous === undefined || until === undefined) {
    return { reason: "previous_incomplete", status: "invalid" };
  }

  const previousCheck = checkServiceSecretKey(previous);
  if (!previousCheck.ok)
    return { reason: "previous_invalid", status: "invalid" };
  const untilTime = parseUntil(until);
  if (untilTime === null) {
    return { reason: "previous_until_invalid", status: "invalid" };
  }

  return {
    active,
    activeBytes: activeCheck.bytes,
    previous: { bytes: previousCheck.bytes, until: untilTime, value: previous },
  };
};

const parseDedicated = (env: Env): ServiceSecrets["purposes"] => {
  const drafts = Object.fromEntries(
    SERVICE_SECRET_PURPOSES.map(purpose => [
      purpose,
      draftPurpose(env, purpose),
    ]),
  ) as Record<ServiceSecretPurpose, Draft>;

  // Uniqueness is decided on decoded bytes, so the same key written once in
  // hex and once in base64url is still caught.
  const slots: Slot[] = [];
  for (const purpose of SERVICE_SECRET_PURPOSES) {
    const draft = drafts[purpose];
    if (!("active" in draft)) continue;
    slots.push({ bytes: draft.activeBytes, purpose });
    if (draft.previous) slots.push({ bytes: draft.previous.bytes, purpose });
  }
  const owners = new Map<string, ServiceSecretPurpose[]>();
  for (const slot of slots) {
    const key = bytesKey(slot.bytes);
    owners.set(key, [...(owners.get(key) ?? []), slot.purpose]);
  }
  const duplicated = new Set(
    [...owners.values()].filter(list => list.length > 1).flat(),
  );

  return Object.fromEntries(
    SERVICE_SECRET_PURPOSES.map(
      (purpose): [ServiceSecretPurpose, ServiceSecretResolution] => {
        const draft = drafts[purpose];
        if (!("active" in draft)) {
          return [
            purpose,
            {
              mode: "dedicated",
              purpose,
              reason: draft.reason,
              status: draft.status,
            },
          ];
        }
        if (duplicated.has(purpose)) {
          return [
            purpose,
            {
              mode: "dedicated",
              purpose,
              reason: "duplicate",
              status: "invalid",
            },
          ];
        }

        return [
          purpose,
          {
            active: draft.active,
            mode: "dedicated",
            previous: draft.previous
              ? { until: draft.previous.until, value: draft.previous.value }
              : null,
            purpose,
            status: "configured",
          },
        ];
      },
    ),
  ) as ServiceSecrets["purposes"];
};

const allPurposes = (
  build: (purpose: ServiceSecretPurpose) => ServiceSecretResolution,
): ServiceSecrets["purposes"] =>
  Object.fromEntries(
    SERVICE_SECRET_PURPOSES.map(purpose => [purpose, build(purpose)]),
  ) as ServiceSecrets["purposes"];

/**
 * Resolves every purpose from an environment snapshot. Pure: no clock, no
 * `process.env`, no logging.
 */
export const parseServiceSecrets = (
  env: Env,
  { development }: { development: boolean },
): ServiceSecrets => {
  if (SERVICE_SECRET_ENV_NAMES.some(name => env[name] !== undefined)) {
    return { mode: "dedicated", purposes: parseDedicated(env) };
  }

  const legacy = env[LEGACY_SERVICE_SECRET_ENV];
  if (legacy && !PLACEHOLDERS.has(legacy)) {
    return {
      mode: "legacy",
      purposes: allPurposes(purpose => ({
        active: legacy,
        mode: "legacy",
        previous: null,
        purpose,
        status: "configured",
      })),
    };
  }

  if (development) {
    // A fresh checkout keeps running its cron jobs and revalidation with the
    // built-in default; the IP forwarder never trusts a published value.
    const devSecret =
      legacy === undefined || legacy === ""
        ? INSECURE_DEFAULT_CRON_SECRET
        : legacy;

    return {
      mode: "development",
      purposes: allPurposes(purpose =>
        purpose === "internal"
          ? {
              mode: "development",
              purpose,
              reason: "placeholder",
              status: "missing",
            }
          : {
              active: devSecret,
              mode: "development",
              previous: null,
              purpose,
              status: "configured",
            },
      ),
    };
  }

  return {
    mode: "unconfigured",
    purposes: allPurposes(purpose => ({
      mode: "unconfigured",
      purpose,
      reason:
        legacy === undefined
          ? "not_set"
          : legacy === ""
            ? "empty"
            : "placeholder",
      status: legacy === undefined ? "missing" : "invalid",
    })),
  };
};

const fingerprintOf = (env: Env): string =>
  JSON.stringify([
    env.NODE_ENV,
    env[LEGACY_SERVICE_SECRET_ENV],
    ...SERVICE_SECRET_ENV_NAMES.map(name => env[name]),
  ]);

let memo: undefined | { fingerprint: string; secrets: ServiceSecrets };
let legacyWarned = false;

const warnLegacyOnce = (): void => {
  if (legacyWarned) return;
  legacyWarned = true;
  // oxlint-disable-next-line no-console
  console.warn(
    "\x1b[34m[VitNode]\x1b[0m \x1b[33mCRON_SECRET is deprecated\x1b[0m: one value currently authenticates cron, front-end revalidation and forwarded IPs. Set VITNODE_CRON_SECRET, VITNODE_REVALIDATION_SECRET and VITNODE_INTERNAL_API_SECRET instead. https://vitnode.com/docs/dev/deployments/service-secrets",
  );
};

/**
 * The keys of the running process, from `process.env` as it is now.
 * Memoised on the relevant variables only, so a change is picked up on the
 * next call. Logs one redacted deprecation warning per process in legacy mode.
 */
export const resolveServiceSecrets = (
  env: Env = process.env,
): ServiceSecrets => {
  const fingerprint = fingerprintOf(env);
  if (memo?.fingerprint !== fingerprint) {
    memo = {
      fingerprint,
      secrets: parseServiceSecrets(env, {
        development: env.NODE_ENV === "development",
      }),
    };
  }
  if (memo.secrets.mode === "legacy") warnLegacyOnce();

  return memo.secrets;
};

/** The key a sender uses for `purpose`, or `undefined` when it must not send. */
export const serviceSecretSenderKey = (
  purpose: ServiceSecretPurpose,
  secrets: ServiceSecrets = resolveServiceSecrets(),
): string | undefined => {
  const resolution = secrets.purposes[purpose];

  return resolution.status === "configured" ? resolution.active : undefined;
};

/**
 * The keys a verifier accepts for `purpose` at `now`: the active key, plus the
 * previous one strictly before its deadline. Empty when the purpose is off.
 */
export const serviceSecretVerifierKeys = (
  purpose: ServiceSecretPurpose,
  {
    now = Date.now(),
    secrets = resolveServiceSecrets(),
  }: { now?: number; secrets?: ServiceSecrets } = {},
): string[] => {
  const resolution = secrets.purposes[purpose];
  if (resolution.status !== "configured") return [];

  return resolution.previous && now < resolution.previous.until
    ? [resolution.active, resolution.previous.value]
    : [resolution.active];
};

const encoder = new TextEncoder();

/**
 * Constant time for equal lengths. A length mismatch still runs a full
 * comparison, so it costs the same as a wrong key of the right length.
 */
const constantTimeEqual = (given: string, expected: string): boolean => {
  const a = encoder.encode(given);
  const b = encoder.encode(expected);
  const other = a.length === b.length ? a : b;
  let difference = a.length ^ b.length;
  for (let index = 0; index < b.length; index += 1) {
    difference |= other[index] ^ b[index];
  }

  return difference === 0;
};

/**
 * Whether `provided` is an accepted key for `purpose`. Compares against every
 * accepted key without stopping early.
 */
export const verifyServiceSecret = (
  purpose: ServiceSecretPurpose,
  provided: string | undefined,
  options: { now?: number; secrets?: ServiceSecrets } = {},
): boolean => {
  const keys = serviceSecretVerifierKeys(purpose, options);
  if (provided === undefined || keys.length === 0) return false;

  let matched = false;
  for (const key of keys) {
    matched = constantTimeEqual(provided, key) || matched;
  }

  return matched;
};

/** Redacted state of every purpose, for authorized operator views. */
export const serviceSecretDiagnostics = ({
  now = Date.now(),
  secrets = resolveServiceSecrets(),
}: {
  now?: number;
  secrets?: ServiceSecrets;
} = {}): ServiceSecretDiagnostic[] =>
  SERVICE_SECRET_PURPOSES.map(purpose => {
    const resolution = secrets.purposes[purpose];
    const shared = secrets.mode === "legacy" || secrets.mode === "development";
    if (resolution.status !== "configured") {
      return {
        mode: resolution.mode,
        purpose,
        reason: resolution.reason,
        rotation: "none",
        shared,
        status: resolution.status,
      };
    }

    let rotation: ServiceSecretDiagnostic["rotation"] = "none";
    if (resolution.previous) {
      rotation = now < resolution.previous.until ? "active" : "expired";
    }

    return {
      mode: resolution.mode,
      purpose,
      reason: null,
      rotation,
      shared,
      status: "configured",
    };
  });

/** A new key: 32 random bytes as unpadded base64url. */
export const generateServiceSecret = (): string => {
  const bytes = crypto.getRandomValues(new Uint8Array(32));

  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
};

/** Which integrations the running API has switched on. */
export interface EnabledServiceIntegrations {
  /** A cron adapter is configured, so this process sends ticks. */
  cron: boolean;
  /** `content.revalidateOrigins` lists at least one origin. */
  revalidation: boolean;
}

/** Thrown when an enabled integration has no usable key in production. */
export class ServiceSecretConfigError extends Error {
  constructor(
    problems: readonly {
      purpose: ServiceSecretPurpose;
      reason: ServiceSecretReason;
    }[],
  ) {
    super(
      `VitNode refused to start: ${problems
        .map(
          ({ purpose, reason }) =>
            `${SERVICE_SECRET_ENV[purpose]} is ${reason.replaceAll("_", " ")}`,
        )
        .join(
          "; ",
        )}. Each enabled integration needs its own 32-byte key: https://vitnode.com/docs/dev/deployments/service-secrets`,
    );
    this.name = "ServiceSecretConfigError";
    this.problems = problems;
  }

  readonly problems: readonly {
    purpose: ServiceSecretPurpose;
    reason: ServiceSecretReason;
  }[];
}

/**
 * The startup check. Outside development, once a process uses the new
 * contract, an enabled integration without a usable key is a deployment
 * error. Legacy and unconfigured processes keep their old behaviour (the
 * integration stays off and diagnostics say why); a feature that is not
 * enabled may stay unconfigured. Forwarding is never required.
 *
 * @throws {ServiceSecretConfigError}
 */
export const assertServiceSecretsForIntegrations = (
  enabled: EnabledServiceIntegrations,
  {
    development = process.env.NODE_ENV === "development",
    secrets = resolveServiceSecrets(),
  }: { development?: boolean; secrets?: ServiceSecrets } = {},
): void => {
  if (development || secrets.mode !== "dedicated") return;

  const problems = (["cron", "revalidation"] as const)
    .filter(purpose => enabled[purpose])
    .flatMap(purpose => {
      const resolution = secrets.purposes[purpose];

      return resolution.status === "configured"
        ? []
        : [{ purpose, reason: resolution.reason }];
    });
  if (problems.length > 0) throw new ServiceSecretConfigError(problems);
};
