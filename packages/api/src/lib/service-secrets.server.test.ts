import { afterEach, describe, expect, it, vi } from "vitest";

import {
  stubServiceSecretEnv,
  TEST_SERVICE_KEYS,
} from "@/tests/service-secrets";

import type { ServiceSecretPurpose } from "./service-secrets.server";

import { INSECURE_DEFAULT_CRON_SECRET } from "./config";
import {
  assertServiceSecretsForIntegrations,
  checkServiceSecretKey,
  generateServiceSecret,
  parseServiceSecrets,
  resolveServiceSecrets,
  SAMPLE_SERVICE_SECRETS,
  serviceSecretDiagnostics,
  serviceSecretSenderKey,
  serviceSecretVerifierKeys,
  verifyServiceSecret,
} from "./service-secrets.server";

const KEYS = TEST_SERVICE_KEYS;
const PROD = { development: false };
const ALL = {
  VITNODE_CRON_SECRET: KEYS.cron,
  VITNODE_INTERNAL_API_SECRET: KEYS.internal,
  VITNODE_REVALIDATION_SECRET: KEYS.revalidation,
};
const PURPOSE_KEYS: Record<ServiceSecretPurpose, string> = {
  cron: KEYS.cron,
  internal: KEYS.internal,
  revalidation: KEYS.revalidation,
};

const statusOf = (
  env: Record<string, string | undefined>,
  purpose: ServiceSecretPurpose,
  options = PROD,
) => {
  const resolution = parseServiceSecrets(env, options).purposes[purpose];

  return resolution.status === "configured"
    ? "configured"
    : `${resolution.status}:${resolution.reason}`;
};

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("checkServiceSecretKey", () => {
  it.each([
    ["base64url", Buffer.alloc(32, 7).toString("base64url")],
    ["lower-case hex", "ab".repeat(32)],
    ["upper-case hex", "AB".repeat(32)],
  ])("accepts a 32-byte %s key", (_, key) => {
    expect(checkServiceSecretKey(key).ok).toBe(true);
  });

  it.each([
    ["empty", "", "empty"],
    ["padded", ` ${KEYS.cron}`, "whitespace"],
    ["trailing newline", `${KEYS.cron}\n`, "whitespace"],
    ["base64 padding", `${KEYS.cron}=`, "malformed"],
    [
      "standard base64 alphabet",
      Buffer.alloc(32, 0xfb).toString("base64").slice(0, 43),
      "malformed",
    ],
    ["16 bytes", Buffer.alloc(16, 7).toString("base64url"), "malformed"],
    ["mixed-case hex", `${"ab".repeat(31)}Ab`, "malformed"],
    ["63 hex characters", "a".repeat(63), "malformed"],
    ["the legacy default", INSECURE_DEFAULT_CRON_SECRET, "placeholder"],
  ])("refuses %s", (_, key, reason) => {
    expect(checkServiceSecretKey(key)).toEqual({ ok: false, reason });
  });

  it("refuses a base64url string whose last character carries unused bits", () => {
    // Same bytes as KEYS.cron, different text: two spellings of one key.
    const canonical = KEYS.cron;
    const last = canonical.at(-1) ?? "";
    const alphabet =
      "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    const sibling =
      canonical.slice(0, -1) + alphabet[alphabet.indexOf(last) + 1];

    expect(checkServiceSecretKey(sibling)).toEqual({
      ok: false,
      reason: "malformed",
    });
  });

  it("refuses every documented sample, even the ones shaped like a key", () => {
    for (const sample of SAMPLE_SERVICE_SECRETS) {
      expect(checkServiceSecretKey(sample).ok).toBe(false);
    }
  });
});

describe("generateServiceSecret", () => {
  it("makes a valid, canonical, unique key every time", () => {
    const keys = new Set(Array.from({ length: 20 }, generateServiceSecret));

    expect(keys.size).toBe(20);
    for (const key of keys) {
      expect(key).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(checkServiceSecretKey(key).ok).toBe(true);
    }
  });
});

describe("parseServiceSecrets", () => {
  describe("with all three purposes configured", () => {
    const secrets = parseServiceSecrets(ALL, PROD);
    const purposes = Object.keys(PURPOSE_KEYS) as ServiceSecretPurpose[];

    it.each(purposes)("accepts the %s key for its own purpose", purpose => {
      expect(
        verifyServiceSecret(purpose, PURPOSE_KEYS[purpose], { secrets }),
      ).toBe(true);
    });

    it.each(
      purposes.flatMap(purpose =>
        purposes
          .filter(other => other !== purpose)
          .map(other => [purpose, other] as const),
      ),
    )("refuses the %s purpose with the %s key", (purpose, other) => {
      expect(
        verifyServiceSecret(purpose, PURPOSE_KEYS[other], { secrets }),
      ).toBe(false);
    });

    it("sends each purpose its own key", () => {
      for (const purpose of purposes) {
        expect(serviceSecretSenderKey(purpose, secrets)).toBe(
          PURPOSE_KEYS[purpose],
        );
      }
    });
  });

  it("disables both purposes that reuse a key", () => {
    const env = { ...ALL, VITNODE_REVALIDATION_SECRET: KEYS.cron };

    expect(statusOf(env, "cron")).toBe("invalid:duplicate");
    expect(statusOf(env, "revalidation")).toBe("invalid:duplicate");
    expect(statusOf(env, "internal")).toBe("configured");
  });

  it("catches the same bytes written once in hex and once in base64url", () => {
    const hex = Buffer.from(KEYS.cron, "base64url").toString("hex");
    const env = {
      VITNODE_CRON_SECRET: KEYS.cron,
      VITNODE_INTERNAL_API_SECRET: hex,
    };

    expect(statusOf(env, "cron")).toBe("invalid:duplicate");
    expect(statusOf(env, "internal")).toBe("invalid:duplicate");
  });

  it("refuses a previous key equal to the active one", () => {
    expect(
      statusOf(
        {
          VITNODE_CRON_SECRET: KEYS.cron,
          VITNODE_CRON_SECRET_PREVIOUS: KEYS.cron,
          VITNODE_CRON_SECRET_PREVIOUS_UNTIL: "2030-01-01T00:00:00Z",
        },
        "cron",
      ),
    ).toBe("invalid:duplicate");
  });

  it("disables a purpose with an invalid key without touching the others", () => {
    const env = { ...ALL, VITNODE_CRON_SECRET: "changeme" };

    expect(statusOf(env, "cron")).toBe("invalid:placeholder");
    expect(statusOf(env, "revalidation")).toBe("configured");
    expect(statusOf(env, "internal")).toBe("configured");
  });

  it("treats an explicitly empty variable as a migration, not as absent", () => {
    const env = { CRON_SECRET: "legacy-value", VITNODE_CRON_SECRET: "" };
    const secrets = parseServiceSecrets(env, PROD);

    expect(secrets.mode).toBe("dedicated");
    expect(statusOf(env, "cron")).toBe("invalid:empty");
  });

  describe("legacy mode", () => {
    it("shares a real CRON_SECRET across every purpose, whatever its shape", () => {
      const secrets = parseServiceSecrets(
        { CRON_SECRET: "short legacy" },
        PROD,
      );

      expect(secrets.mode).toBe("legacy");
      for (const purpose of ["cron", "revalidation", "internal"] as const) {
        expect(serviceSecretSenderKey(purpose, secrets)).toBe("short legacy");
      }
    });

    it("never falls back per purpose once a new variable is present", () => {
      const env = {
        CRON_SECRET: "legacy-value",
        VITNODE_CRON_SECRET: KEYS.cron,
      };

      expect(statusOf(env, "cron")).toBe("configured");
      expect(statusOf(env, "revalidation")).toBe("missing:not_set");
      expect(statusOf(env, "internal")).toBe("missing:not_set");
    });

    it("counts a lone previous variable as a migration attempt", () => {
      const env = {
        CRON_SECRET: "legacy-value",
        VITNODE_CRON_SECRET_PREVIOUS: KEYS.cron,
      };

      expect(parseServiceSecrets(env, PROD).mode).toBe("dedicated");
      expect(statusOf(env, "cron")).toBe("invalid:previous_incomplete");
    });

    it.each([INSECURE_DEFAULT_CRON_SECRET, "your-secure-cron-secret-key", ""])(
      "refuses %j outside development",
      legacy => {
        const secrets = parseServiceSecrets({ CRON_SECRET: legacy }, PROD);

        expect(secrets.mode).toBe("unconfigured");
        expect(serviceSecretSenderKey("cron", secrets)).toBeUndefined();
      },
    );

    it("runs cron and revalidation on the default in development, never forwarding", () => {
      const secrets = parseServiceSecrets({}, { development: true });

      expect(secrets.mode).toBe("development");
      expect(serviceSecretSenderKey("cron", secrets)).toBe(
        INSECURE_DEFAULT_CRON_SECRET,
      );
      expect(serviceSecretSenderKey("revalidation", secrets)).toBe(
        INSECURE_DEFAULT_CRON_SECRET,
      );
      expect(serviceSecretSenderKey("internal", secrets)).toBeUndefined();
    });

    it("refuses placeholders in development too once the new contract applies", () => {
      expect(
        statusOf(
          { VITNODE_CRON_SECRET: INSECURE_DEFAULT_CRON_SECRET },
          "cron",
          {
            development: true,
          },
        ),
      ).toBe("invalid:placeholder");
    });
  });
});

describe("rotation", () => {
  const UNTIL = "2030-06-01T12:00:00Z";
  const rotating = {
    VITNODE_CRON_SECRET: KEYS.cronNext,
    VITNODE_CRON_SECRET_PREVIOUS: KEYS.cron,
    VITNODE_CRON_SECRET_PREVIOUS_UNTIL: UNTIL,
  };
  const secrets = parseServiceSecrets(rotating, PROD);
  const deadline = Date.parse(UNTIL);

  it("verifies both keys until one millisecond before the deadline", () => {
    expect(
      serviceSecretVerifierKeys("cron", { now: deadline - 1, secrets }),
    ).toEqual([KEYS.cronNext, KEYS.cron]);
  });

  it("refuses the previous key from the deadline on", () => {
    expect(
      verifyServiceSecret("cron", KEYS.cron, { now: deadline, secrets }),
    ).toBe(false);
    expect(
      verifyServiceSecret("cron", KEYS.cronNext, { now: deadline, secrets }),
    ).toBe(true);
  });

  it("always sends the active key", () => {
    expect(serviceSecretSenderKey("cron", secrets)).toBe(KEYS.cronNext);
  });

  it("stages a future key on verifiers while the original stays active", () => {
    // Phase 1 of a rolling rotation where one process both sends and verifies:
    // the *future* key sits in the previous slot, so it is accepted before any
    // sender uses it. Phase 2 flips the pair.
    const staged = parseServiceSecrets(
      {
        VITNODE_CRON_SECRET: KEYS.cron,
        VITNODE_CRON_SECRET_PREVIOUS: KEYS.cronNext,
        VITNODE_CRON_SECRET_PREVIOUS_UNTIL: UNTIL,
      },
      PROD,
    );
    const now = deadline - 60_000;

    expect(serviceSecretSenderKey("cron", staged)).toBe(KEYS.cron);
    expect(
      verifyServiceSecret("cron", KEYS.cronNext, { now, secrets: staged }),
    ).toBe(true);
    expect(serviceSecretSenderKey("cron", secrets)).toBe(KEYS.cronNext);
    expect(verifyServiceSecret("cron", KEYS.cron, { now, secrets })).toBe(true);
  });

  it.each([
    [
      "no deadline",
      { VITNODE_CRON_SECRET_PREVIOUS_UNTIL: undefined },
      "invalid:previous_incomplete",
    ],
    [
      "a deadline but no key",
      { VITNODE_CRON_SECRET_PREVIOUS: undefined },
      "invalid:previous_incomplete",
    ],
    [
      "a local-time deadline",
      { VITNODE_CRON_SECRET_PREVIOUS_UNTIL: "2030-06-01T12:00:00" },
      "invalid:previous_until_invalid",
    ],
    [
      "an offset deadline",
      { VITNODE_CRON_SECRET_PREVIOUS_UNTIL: "2030-06-01T12:00:00+02:00" },
      "invalid:previous_until_invalid",
    ],
    [
      "an impossible date",
      { VITNODE_CRON_SECRET_PREVIOUS_UNTIL: "2030-13-45T12:00:00Z" },
      "invalid:previous_until_invalid",
    ],
    [
      "an invalid previous key",
      { VITNODE_CRON_SECRET_PREVIOUS: "nope" },
      "invalid:previous_invalid",
    ],
    [
      "no active key",
      { VITNODE_CRON_SECRET: undefined },
      "invalid:previous_incomplete",
    ],
  ])("disables the whole purpose with %s", (_, patch, expected) => {
    expect(statusOf({ ...rotating, ...patch }, "cron")).toBe(expected);
  });

  it("reports an expired previous key so it can be removed", () => {
    const [cron] = serviceSecretDiagnostics({ now: deadline, secrets });

    expect(cron).toMatchObject({
      purpose: "cron",
      rotation: "expired",
      status: "configured",
    });
  });
});

describe("resolveServiceSecrets", () => {
  it("reads late-bound variables and a changed key without a stale memo", () => {
    stubServiceSecretEnv({});
    vi.stubEnv("NODE_ENV", "production");
    expect(serviceSecretSenderKey("cron")).toBeUndefined();

    vi.stubEnv("VITNODE_CRON_SECRET", KEYS.cron);
    expect(serviceSecretSenderKey("cron")).toBe(KEYS.cron);

    vi.stubEnv("VITNODE_CRON_SECRET", KEYS.cronNext);
    expect(verifyServiceSecret("cron", KEYS.cron)).toBe(false);
    expect(verifyServiceSecret("cron", KEYS.cronNext)).toBe(true);
  });

  it("parses an injected environment without reading process.env", () => {
    stubServiceSecretEnv({});

    expect(resolveServiceSecrets({ VITNODE_CRON_SECRET: KEYS.cron }).mode).toBe(
      "dedicated",
    );
  });

  it("warns about the shared legacy secret once per process, without its value", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      stubServiceSecretEnv({ CRON_SECRET: "legacy-value-to-hide" });
      resolveServiceSecrets();
      resolveServiceSecrets();

      const messages = warn.mock.calls.flat().join("\n");
      expect(messages).not.toContain("legacy-value-to-hide");
      expect(warn.mock.calls.length).toBeLessThanOrEqual(1);
    } finally {
      warn.mockRestore();
    }
  });
});

describe("serviceSecretDiagnostics", () => {
  it("never carries a key, only purpose, status and reason", () => {
    const env = {
      ...ALL,
      VITNODE_INTERNAL_API_SECRET: "x".repeat(43),
      VITNODE_REVALIDATION_SECRET_PREVIOUS: KEYS.revalidationNext,
      VITNODE_REVALIDATION_SECRET_PREVIOUS_UNTIL: "2030-01-01T00:00:00Z",
    };
    const text = JSON.stringify(
      serviceSecretDiagnostics({
        now: 0,
        secrets: parseServiceSecrets(env, PROD),
      }),
    );

    for (const value of Object.values(KEYS)) expect(text).not.toContain(value);
    expect(text).not.toContain("x".repeat(43));
    expect(JSON.parse(text)).toEqual([
      {
        mode: "dedicated",
        purpose: "cron",
        reason: null,
        rotation: "none",
        shared: false,
        status: "configured",
      },
      {
        mode: "dedicated",
        purpose: "revalidation",
        reason: null,
        rotation: "active",
        shared: false,
        status: "configured",
      },
      {
        mode: "dedicated",
        purpose: "internal",
        reason: "malformed",
        rotation: "none",
        shared: false,
        status: "invalid",
      },
    ]);
  });

  it("marks legacy mode as one shared credential", () => {
    const diagnostics = serviceSecretDiagnostics({
      secrets: parseServiceSecrets({ CRON_SECRET: "legacy-value" }, PROD),
    });

    expect(
      diagnostics.every(entry => entry.shared && entry.mode === "legacy"),
    ).toBe(true);
  });
});

describe("assertServiceSecretsForIntegrations", () => {
  const assert =
    (
      env: Record<string, string | undefined>,
      enabled: { cron: boolean; revalidation: boolean },
      development = false,
    ) =>
    () =>
      assertServiceSecretsForIntegrations(enabled, {
        development,
        secrets: parseServiceSecrets(env, { development }),
      });

  it("refuses to serve when an enabled scheduler has no usable key", () => {
    expect(
      assert(
        { VITNODE_INTERNAL_API_SECRET: KEYS.internal },
        { cron: true, revalidation: false },
      ),
    ).toThrow(/VITNODE_CRON_SECRET is not set/);
  });

  it("refuses to serve when revalidation origins have no usable key", () => {
    expect(
      assert(
        { ...ALL, VITNODE_REVALIDATION_SECRET: "changeme" },
        { cron: false, revalidation: true },
      ),
    ).toThrow(/VITNODE_REVALIDATION_SECRET is placeholder/);
  });

  it("never puts a key in the error", () => {
    const error = (() => {
      try {
        assert(
          { ...ALL, VITNODE_REVALIDATION_SECRET: KEYS.cron },
          { cron: true, revalidation: true },
        )();
      } catch (caught) {
        return String(caught);
      }

      return "";
    })();

    expect(error).toContain("duplicate");
    expect(error).not.toContain(KEYS.cron);
  });

  it.each([
    [
      "an unused integration stays unconfigured",
      { VITNODE_CRON_SECRET: KEYS.cron },
      { cron: true, revalidation: false },
      false,
    ],
    [
      "forwarding is never required",
      { VITNODE_CRON_SECRET: KEYS.cron },
      { cron: false, revalidation: false },
      false,
    ],
    [
      "legacy mode keeps its old behaviour",
      { CRON_SECRET: "legacy-value" },
      { cron: true, revalidation: true },
      false,
    ],
    [
      "an unconfigured process keeps its old behaviour",
      {},
      { cron: true, revalidation: true },
      false,
    ],
    [
      "development never refuses",
      { VITNODE_INTERNAL_API_SECRET: KEYS.internal },
      { cron: true, revalidation: true },
      true,
    ],
  ])("passes when %s", (_, env, enabled, development) => {
    expect(assert(env, enabled, development)).not.toThrow();
  });
});
