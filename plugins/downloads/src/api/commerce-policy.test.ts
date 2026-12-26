import { expect, it } from "vitest";

import {
  editionId,
  eligibleForRefund,
  purchasedGrant,
  terms,
} from "./commerce-policy";

it("keeps a unique operation per renewal while stacking only the same variant", () => {
  const item = {
    productId: 23,
    days: 90,
    variant: "Personal",
    source: "downloads:edition:42",
  };
  const op = { userId: 8, item, key: "first:0" };
  const grant = purchasedGrant(op, 2);
  expect(grant).toMatchObject({
    userId: 8,
    editionId: 42,
    source: "commerce:first:0",
    useDays: 90,
    updateDays: 90,
    downloadDays: 90,
    activationLimit: 2,
  });
  const renewal = purchasedGrant({ ...op, key: "second:0" }, 2);
  expect(renewal.renewalKey).toBe(grant.renewalKey);
  expect(renewal.source).not.toBe(grant.source);
  expect(
    purchasedGrant({ ...op, item: { ...item, variant: "Business" } }, 5)
      .renewalKey,
  ).not.toBe(grant.renewalKey);
});

it.each([
  "core:role:42",
  "downloads:edition:0",
  "downloads:edition:001",
  "downloads:edition:42:1",
  "downloads:edition:2147483648",
])("rejects foreign and noncanonical sources (%s)", source => {
  expect(editionId(source)).toBe(0);
});

it("applies the time and usage limits together and excludes superseded or activated licenses", () => {
  const createdAt = new Date("2026-01-01T00:00:00Z");
  const now = new Date("2026-01-14T23:59:59Z");
  const policy = { refundDays: 14, maxDownloads: 1 };
  const evidence = {
    createdAt,
    downloadCount: 1,
    activated: false,
    renewed: false,
  };
  expect(eligibleForRefund(policy, evidence, now)).toBe(true);
  expect(
    eligibleForRefund(policy, evidence, new Date("2026-01-15T00:00:00Z")),
  ).toBe(false);
  expect(
    eligibleForRefund(policy, { ...evidence, downloadCount: 2 }, now),
  ).toBe(false);
  expect(eligibleForRefund(policy, { ...evidence, activated: true }, now)).toBe(
    false,
  );
  expect(eligibleForRefund(policy, { ...evidence, renewed: true }, now)).toBe(
    false,
  );
  expect(
    eligibleForRefund(
      terms.parse({}),
      { ...evidence, downloadCount: 0 },
      createdAt,
    ),
  ).toBe(false);
});
