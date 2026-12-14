import type { Context } from "hono";

import { describe, expect, it, vi } from "vitest";

import { core_users_deletions } from "@/database/account-deletions";
import {
  core_legal_email_campaigns,
  core_legal_email_deliveries,
  core_legal_versions,
} from "@/database/legal";
import { core_users } from "@/database/users";
import { createMemoryDb } from "@/tests/memory-db";

import {
  fanOutLegalCampaign,
  LEGAL_DELIVERY_LEASE_MS,
  LEGAL_DELIVERY_MAX_ATTEMPTS,
  legalRecipientSkipReason,
  sendLegalCampaignBatch,
  settleLegalCampaign,
} from "./legal-campaign.server";

const VERSION_ID = 1;
const NOW = new Date("2027-06-01T12:00:00.000Z");
const PAST = new Date("2027-01-01T00:00:00.000Z");

const user = (id: number, overrides: Record<string, unknown> = {}) => ({
  email: `member${String(id)}@example.com`,
  emailVerified: true,
  id,
  language: "en",
  name: `member${String(id)}`,
  nameCode: `member${String(id)}`,
  timeZone: "Europe/Warsaw",
  ...overrides,
});

const delivery = (
  id: number,
  userId: number,
  overrides: Record<string, unknown> = {},
) => ({
  attempts: 0,
  id,
  nextAttemptAt: PAST,
  status: "queued",
  updatedAt: PAST,
  userId,
  versionId: VERSION_ID,
  ...overrides,
});

const harness = ({
  campaign = {},
  deliveries = [],
  pendingDeletion = [],
  users = [1, 2, 3, 4, 5].map(id => user(id)),
}: {
  campaign?: Record<string, unknown>;
  deliveries?: Record<string, unknown>[];
  pendingDeletion?: number[];
  users?: Record<string, unknown>[];
} = {}) => {
  const memory = createMemoryDb([
    [core_users, users],
    [
      core_users_deletions,
      pendingDeletion.map((userId, index) => ({
        erasedUserId: userId,
        id: index + 1,
        scheduledAt: PAST,
        source: "self",
        status: "pending",
        userId,
      })),
    ],
    [
      core_legal_versions,
      [
        {
          action: "require",
          announcedAt: PAST,
          defaultLanguageCode: "en",
          draftRevision: 1,
          effectiveAt: PAST,
          id: VERSION_ID,
          kind: "terms",
          requestKey: "00000000-0000-4000-8000-000000000001",
          translations: [
            {
              acceptanceLabel: "I accept",
              body: { type: "doc", content: [] },
              languageCode: "en",
              summary: "What changed",
              title: "Terms",
            },
          ],
          version: 2,
        },
      ],
    ],
    [
      core_legal_email_campaigns,
      [
        {
          boundaryUserId: 4,
          createdAt: PAST,
          cursorUserId: 0,
          status: "fanning_out",
          versionId: VERSION_ID,
          ...campaign,
        },
      ],
    ],
    [core_legal_email_deliveries, deliveries],
  ]);
  const build = vi.fn(async ({ user: to }: { user: { email: string } }) =>
    Promise.resolve({ html: "<p>notice</p>", subject: "Terms", to: to.email }),
  );
  const deliver = vi.fn(async (_built: { to: string }) =>
    Promise.resolve({ id: "provider-1" }),
  );
  const c = {
    get: (key: string) =>
      ({
        db: memory.db,
        email: { build, deliver },
        i18n: { resolveSupportedLocale: (language: string) => language },
      })[key],
  } as unknown as Context;
  const db = memory.db as unknown as Context["var"]["db"];
  const deliveryRows = () =>
    memory
      .rows(core_legal_email_deliveries)
      .sort((a, b) => Number(a.userId) - Number(b.userId));
  const campaignRow = () => memory.rows(core_legal_email_campaigns)[0];

  return { build, c, campaignRow, db, deliver, deliveryRows };
};

describe("legalRecipientSkipReason", () => {
  const recipient = {
    email: "a@example.com",
    emailVerified: true,
    hasPendingDeletion: false,
  };

  it.each([
    ["a deleted account", null, "deleted"],
    [
      "an account pending deletion",
      { ...recipient, hasPendingDeletion: true },
      "deletion_pending",
    ],
    ["an account without an address", { ...recipient, email: " " }, "no_email"],
    [
      "an unverified address",
      { ...recipient, emailVerified: false },
      "unverified_email",
    ],
    ["an eligible member", recipient, null],
  ])("answers %s with %s", (_label, input, expected) => {
    expect(legalRecipientSkipReason(input)).toBe(expected);
  });
});

describe("fanning out a campaign", () => {
  it("adds every member up to the boundary in keyset pages, then starts sending", async () => {
    const h = harness();

    const steps: Awaited<ReturnType<typeof fanOutLegalCampaign>>[] = [];
    for (let step = 0; step < 3; step++) {
      steps.push(await fanOutLegalCampaign(h.db, VERSION_ID, { batchSize: 2 }));
    }

    expect(steps).toEqual([
      { added: 2, done: false },
      { added: 2, done: false },
      { added: 0, done: true },
    ]);
    // Member 5 joined after the announcement.
    expect(h.deliveryRows().map(row => row.userId)).toEqual([1, 2, 3, 4]);
    expect(h.campaignRow()).toMatchObject({
      cursorUserId: 4,
      status: "sending",
    });
  });

  it("is harmless to rerun once fan-out finished", async () => {
    const h = harness({
      campaign: { cursorUserId: 4, status: "sending" },
      deliveries: [delivery(1, 1)],
    });

    expect(await fanOutLegalCampaign(h.db, VERSION_ID)).toEqual({
      added: 0,
      done: true,
    });
    expect(h.deliveryRows()).toHaveLength(1);
  });

  it("does not duplicate a member already added by an overlapping run", async () => {
    const h = harness({ deliveries: [delivery(1, 1)] });

    await fanOutLegalCampaign(h.db, VERSION_ID);

    expect(h.deliveryRows().map(row => row.userId)).toEqual([1, 2, 3, 4]);
  });
});

describe("sending a campaign batch", () => {
  it("mails eligible members with a stable idempotency key and skips the rest with a reason", async () => {
    const h = harness({
      campaign: { status: "sending" },
      deliveries: [
        delivery(1, 1),
        delivery(2, 2),
        delivery(3, 3),
        delivery(4, 4),
        delivery(5, 99),
      ],
      pendingDeletion: [3],
      users: [
        user(1),
        user(2, { emailVerified: false }),
        user(3),
        user(4, { email: "" }),
      ],
    });

    const stats = await sendLegalCampaignBatch(h.c, VERSION_ID, { now: NOW });

    expect(stats).toEqual({
      accepted: 1,
      claimed: 5,
      failed: 0,
      retried: 0,
      skipped: 4,
    });
    expect(h.deliver).toHaveBeenCalledOnce();
    expect(h.deliver).toHaveBeenCalledWith(expect.anything(), {
      idempotencyKey: "vitnode-legal-1-1",
    });
    expect(
      h
        .deliveryRows()
        .map(row => [row.userId, row.status, row.skipReason ?? null]),
    ).toEqual([
      [1, "accepted", null],
      [2, "skipped", "unverified_email"],
      [3, "skipped", "deletion_pending"],
      [4, "skipped", "no_email"],
      [99, "skipped", "deleted"],
    ]);
    expect(h.deliveryRows()[0]).toMatchObject({
      attempts: 1,
      providerMessageId: "provider-1",
    });
  });

  it("backs a provider error off without storing the recipient's address", async () => {
    const h = harness({
      campaign: { status: "sending" },
      deliveries: [delivery(1, 1)],
    });
    h.deliver.mockRejectedValueOnce(
      new Error("Mailbox member1@example.com rejected the message"),
    );

    const stats = await sendLegalCampaignBatch(h.c, VERSION_ID, { now: NOW });

    expect(stats).toMatchObject({ retried: 1 });
    const [row] = h.deliveryRows();
    expect(row).toMatchObject({ attempts: 1, status: "queued" });
    expect(String(row?.lastError)).not.toContain("member1@example.com");
    expect(Number(row?.nextAttemptAt)).toBeGreaterThan(NOW.getTime());
  });

  it("leaves a claimed delivery alone until its lease ends", async () => {
    const h = harness({
      campaign: { status: "sending" },
      deliveries: [
        delivery(1, 1, {
          attempts: 1,
          nextAttemptAt: new Date(NOW.getTime() + LEGAL_DELIVERY_LEASE_MS),
          status: "attempted",
        }),
      ],
    });

    expect(
      await sendLegalCampaignBatch(h.c, VERSION_ID, { now: NOW }),
    ).toMatchObject({ claimed: 0 });
    expect(
      await sendLegalCampaignBatch(h.c, VERSION_ID, {
        now: new Date(NOW.getTime() + LEGAL_DELIVERY_LEASE_MS),
      }),
    ).toMatchObject({ accepted: 1, claimed: 1 });
  });

  it("fails a delivery after the last attempt, after which the campaign settles as done", async () => {
    const h = harness({
      campaign: { status: "sending" },
      deliveries: [delivery(1, 1)],
    });
    h.deliver.mockRejectedValue(new Error("provider down"));

    let now = NOW;
    const outcomes: string[] = [];
    for (let attempt = 1; attempt <= LEGAL_DELIVERY_MAX_ATTEMPTS; attempt++) {
      const stats = await sendLegalCampaignBatch(h.c, VERSION_ID, { now });
      outcomes.push(stats.failed > 0 ? "failed" : "retried");
      const left = await settleLegalCampaign(h.db, VERSION_ID);
      now = left.nextDueAt ?? now;
    }

    expect(outcomes).toEqual([
      "retried",
      "retried",
      "retried",
      "retried",
      "failed",
    ]);
    expect(h.deliveryRows()[0]).toMatchObject({
      attempts: LEGAL_DELIVERY_MAX_ATTEMPTS,
      lastError: "provider down",
      status: "failed",
    });
    expect(h.campaignRow()).toMatchObject({ status: "done" });
    expect(h.campaignRow()?.completedAt).toBeInstanceOf(Date);
  });

  it("reports open deliveries and when the next is due without settling early", async () => {
    const due = new Date(NOW.getTime() + 60_000);
    const h = harness({
      campaign: { status: "sending" },
      deliveries: [
        delivery(1, 1, { nextAttemptAt: due }),
        delivery(2, 2, { status: "accepted" }),
      ],
    });

    expect(await settleLegalCampaign(h.db, VERSION_ID)).toEqual({
      nextDueAt: due,
      open: 1,
      status: "sending",
    });
  });
});
