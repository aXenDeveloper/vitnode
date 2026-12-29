import { describe, expect, it } from "vitest";

import type { CookieConsentIntegrationDescriptor } from "./cookie-consent";
import type { CookieConsentReceipt } from "./cookie-consent-state";

import {
  assertCookieConsentDescriptor,
  assertUniqueCookieConsentIntegrations,
  CookieConsentDefinitionError,
  cookieConsentPolicyVersion,
  cookieConsentPurposeFingerprints,
  decodeCookieConsentReceipt,
  defineCookieConsentIntegration,
  grantedPurposesOfChoice,
  isCookieConsentIntegrationAllowed,
  pageViewPathOf,
  resolveCookieConsent,
} from "./cookie-consent";

const stats: CookieConsentIntegrationDescriptor = {
  id: "acme-stats",
  service: "Acme Stats",
  provider: { name: "Acme Inc." },
  purposes: ["analytics"],
  revision: 1,
  description: "Counts visits.",
  storage: [
    { name: "acme_id", kind: "cookie", party: "first", duration: { days: 30 } },
  ],
  events: ["page.viewed"],
  cleanup: { storage: "complete" },
};

const ads: CookieConsentIntegrationDescriptor = {
  ...stats,
  id: "acme-ads",
  purposes: ["marketing"],
  service: "Acme Ads",
};

const config = (enabled: CookieConsentIntegrationDescriptor[]) => {
  const fingerprints = cookieConsentPurposeFingerprints(enabled);

  return {
    purposes: Object.entries(fingerprints).map(([id, fingerprint]) => ({
      fingerprint: fingerprint ?? "",
      id: id as "analytics" | "marketing" | "preferences",
    })),
  };
};

const NOW = 1_800_000_000;

const receiptFor = (
  enabled: CookieConsentIntegrationDescriptor[],
  answers: Partial<Record<"analytics" | "marketing" | "preferences", 0 | 1>>,
  extra: Partial<CookieConsentReceipt> = {},
): CookieConsentReceipt => {
  const fingerprints = cookieConsentPurposeFingerprints(enabled);

  return {
    v: 1,
    id: "0b6f2f5c-7a8e-4f43-9b1e-2b0d6b8c1a11",
    r: 1,
    iat: NOW - 10,
    exp: NOW + 1000,
    p: Object.fromEntries(
      Object.entries(answers).map(([purpose, granted]) => [
        purpose,
        [granted, fingerprints[purpose as "analytics"] ?? ""],
      ]),
    ),
    ...extra,
  };
};

describe("resolveCookieConsent", () => {
  const enabled = [stats, ads];

  it("asks about every active purpose when nothing was chosen", () => {
    expect(resolveCookieConsent(null, config(enabled), NOW)).toEqual({
      granted: [],
      pending: ["analytics", "marketing"],
      receipt: null,
      stale: false,
      state: "unknown",
    });
  });

  it("grants only the purposes answered yes under the current fingerprints", () => {
    const resolved = resolveCookieConsent(
      receiptFor(enabled, { analytics: 1, marketing: 0 }),
      config(enabled),
      NOW,
    );

    expect(resolved).toMatchObject({
      granted: ["analytics"],
      pending: [],
      state: "chosen",
    });
  });

  it("grants nothing once expired", () => {
    const resolved = resolveCookieConsent(
      receiptFor(enabled, { analytics: 1, marketing: 1 }, { exp: NOW }),
      config(enabled),
      NOW,
    );

    expect(resolved).toMatchObject({ granted: [], state: "expired" });
  });

  it("grants nothing after a withdrawal", () => {
    const resolved = resolveCookieConsent(
      receiptFor(enabled, { analytics: 1 }, { w: 1 }),
      config([stats]),
      NOW,
    );

    expect(resolved).toMatchObject({ granted: [], state: "withdrawn" });
  });

  it("re-asks only about the purpose whose provider changed materially", () => {
    const receipt = receiptFor(enabled, { analytics: 1, marketing: 1 });
    const changed = [stats, { ...ads, revision: 2 }];

    expect(resolveCookieConsent(receipt, config(changed), NOW)).toMatchObject({
      granted: ["analytics"],
      pending: ["marketing"],
      stale: true,
      state: "chosen",
    });
  });

  it("ignores answers about purposes no enabled integration uses", () => {
    const receipt = receiptFor(enabled, { analytics: 1, marketing: 1 });

    expect(resolveCookieConsent(receipt, config([stats]), NOW)).toMatchObject({
      granted: ["analytics"],
      pending: [],
    });
  });
});

describe("cookieConsentPurposeFingerprints", () => {
  it.each([
    ["a new revision", { revision: 2 }],
    ["another provider", { provider: { name: "Other Ltd." } }],
    [
      "another purpose",
      { purposes: ["analytics", "marketing"] as ["analytics", "marketing"] },
    ],
  ])("changes with %s", (_, patch) => {
    const before = cookieConsentPurposeFingerprints([stats]).analytics;
    const after = cookieConsentPurposeFingerprints([
      { ...stats, ...patch },
    ]).analytics;

    expect(after).not.toBe(before);
  });

  it("does not change with wording or storage descriptions", () => {
    expect(
      cookieConsentPurposeFingerprints([
        {
          ...stats,
          description: "Reworded.",
          service: "Acme Statistics",
        } as CookieConsentIntegrationDescriptor,
      ]),
    ).toEqual(cookieConsentPurposeFingerprints([stats]));
  });

  it("leaves purposes without integrations out, and versions nothing as none", () => {
    expect(cookieConsentPurposeFingerprints([])).toEqual({});
    expect(cookieConsentPolicyVersion({})).toBe("none");
  });
});

describe("grantedPurposesOfChoice", () => {
  const active = ["preferences", "analytics"] as const;

  it.each([
    ["accept_all", undefined, ["preferences", "analytics"]],
    ["reject_optional", { analytics: true }, []],
    ["withdraw", { analytics: true }, []],
    ["save", { analytics: true, marketing: true }, ["analytics"]],
  ] as const)("%s grants %j", (action, purposes, expected) => {
    expect(grantedPurposesOfChoice({ action, purposes }, active)).toEqual(
      expected,
    );
  });
});

describe("isCookieConsentIntegrationAllowed", () => {
  it("needs every purpose an integration declares", () => {
    const both = { purposes: ["analytics", "marketing"] as const };

    expect(isCookieConsentIntegrationAllowed(both, ["analytics"])).toBe(false);
    expect(
      isCookieConsentIntegrationAllowed(both, ["analytics", "marketing"]),
    ).toBe(true);
  });
});

describe("pageViewPathOf", () => {
  it.each([
    ["/forum/espresso?sort=new#reply-4", "/forum/espresso"],
    ["/pl/forum", "/pl/forum"],
    ["/login/verify-email/9f8e7d6c5b4a39281706f5e4d3c2b1a0", null],
    ["/admin/core/system/cookies", null],
    ["/pl/admin", null],
    ["/settings/security", null],
    [
      "/files/a1b2c3d4e5f6a7b8c9d0e1f2a3b4/report.pdf",
      "/files/:token/report.pdf",
    ],
  ])("%s → %s", (href, expected) => {
    expect(pageViewPathOf(href)).toBe(expected);
  });
});

describe("decodeCookieConsentReceipt", () => {
  const encode = (payload: unknown) =>
    `${Buffer.from(JSON.stringify(payload)).toString("base64url")}.signature`;

  it("reads a well-formed body without trusting it", () => {
    const receipt = receiptFor([stats], { analytics: 1 });

    expect(decodeCookieConsentReceipt(encode(receipt))).toEqual(receipt);
  });

  it.each([
    ["nothing", undefined],
    ["no signature", "abc"],
    ["not JSON", "%%%.sig"],
    [
      "an unknown purpose",
      encode({ ...receiptFor([stats], {}), p: { cookies: [1, "x"] } }),
    ],
    ["a bad id", encode({ ...receiptFor([stats], {}), id: "1" })],
    ["a third part", "a.b.c"],
  ])("rejects %s", (_, value) => {
    expect(decodeCookieConsentReceipt(value)).toBeNull();
  });
});

describe("cookie consent descriptors", () => {
  it("returns a frozen descriptor", () => {
    expect(Object.isFrozen(defineCookieConsentIntegration({ ...stats }))).toBe(
      true,
    );
  });

  it.each([
    ["an invalid id", { id: "Acme Stats" }],
    ["no purpose", { purposes: [] as unknown as ["analytics"] }],
    [
      "a duplicated purpose",
      { purposes: ["analytics", "analytics"] as ["analytics", "analytics"] },
    ],
    [
      "an unknown purpose",
      { purposes: ["necessary"] as unknown as ["analytics"] },
    ],
    ["an event name with spaces", { events: ["checkout started"] }],
    ["a revision of 0", { revision: 0 }],
  ])("refuses %s", (_, patch) => {
    expect(() => {
      assertCookieConsentDescriptor({ ...stats, ...patch });
    }).toThrow(CookieConsentDefinitionError);
  });

  it("refuses two integrations with one id", () => {
    expect(() => {
      assertUniqueCookieConsentIntegrations([stats, { ...ads, id: stats.id }]);
    }).toThrow(CookieConsentDefinitionError);
  });
});
