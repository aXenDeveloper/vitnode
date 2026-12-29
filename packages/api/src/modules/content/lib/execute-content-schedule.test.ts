import type { SQL } from "drizzle-orm";
import type { Context } from "hono";

import { getTableName } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it, vi } from "vitest";

import type { ContentActor } from "@/content/revisions";
import type { ContentDatabase } from "@/content/server/service";

import { recordContentAudit } from "@/content/server/audit";
import { createContentModel } from "@/content/server/model";
import { core_audit_logs } from "@/database/audit";
import {
  core_content_revisions,
  core_content_schedules,
} from "@/database/content";
import { core_content_submissions } from "@/database/content-submissions";
import { core_queue } from "@/database/queue";
import { core_users } from "@/database/users";
import { core_moderation_sanctions } from "@/database/warnings";
import { QueueModel } from "@/models/queue";
import { createAuditRecorder } from "@/tests/audit-recorder";
import { testEditorialPostContentType } from "@/tests/content-fixtures";
import {
  POLICY_PLUGIN_ID,
  policyTopicRow,
  policyTopics,
} from "@/tests/content-policies";
import { probeDb } from "@/tests/db-probe";
import { createMemoryDb } from "@/tests/memory-db";

import { contentScheduleEffectsQueueTask } from "../tasks/content-schedule-effects.task";
import { executeContentSchedule } from "./execute-content-schedule";

const PLUGIN_ID = "@vitnode/example";

const dialect = new PgDialect();

const compile = (condition: SQL | undefined) => {
  if (!condition) throw new Error("Expected a condition.");

  return dialect.sqlToQuery(condition);
};

interface ScheduleRow {
  action: "publish" | "unpublish";
  contentTypeId: string;
  createdBy: null | number;
  generation: number;
  id: number;
  itemId: number;
  pluginId: string;
  scheduledFor: Date;
  status: "cancelled" | "completed" | "pending";
}

const pending: ScheduleRow = {
  action: "publish",
  contentTypeId: testEditorialPostContentType.id,
  createdBy: 3,
  generation: 1,
  id: 55,
  itemId: 7,
  pluginId: PLUGIN_ID,
  scheduledFor: new Date("2026-01-01T09:00:00.000Z"),
  status: "pending",
};

const row = {
  createdAt: new Date("2026-08-01T09:00:00.000Z"),
  id: 7,
  publishedAt: new Date("2026-08-05T12:00:00.000Z"),
  slug: "hello-world",
  status: "published",
  title: "Hello world",
  updatedAt: new Date("2026-08-05T12:00:00.000Z"),
  version: 4,
};

const outcome = {
  changed: true,
  changedFields: [],
  operation: "publish" as const,
  previousSlug: "hello-world",
  restoredFromRevisionId: null,
  revisionId: 90,
  row,
  version: 4,
};

type Handle = "db" | "tx";

interface Claim {
  condition: SQL | undefined;
  handle: Handle;
  lock: string;
  table: string;
}

interface Settlement {
  condition: SQL | undefined;
  handle: Handle;
  patch: Record<string, unknown>;
  table: string;
}

const harness = ({
  editorial,
  registered = true,
  schedule = pending,
  stillPending = true,
}: {
  editorial?: Partial<Record<"publish" | "unpublish", unknown>>;
  registered?: boolean;
  schedule?: null | ScheduleRow;
  stillPending?: boolean;
} = {}) => {
  const publish = vi.fn().mockResolvedValue(outcome);
  const unpublish = vi.fn().mockResolvedValue(outcome);

  const model = {
    definition: testEditorialPostContentType,
    editorialService: () => ({ publish, unpublish, ...editorial }),
  };

  const dispatch = vi.fn().mockResolvedValue({ id: 1 });
  const claims: Claim[] = [];
  const settlements: Settlement[] = [];
  let committed = false;

  const audit = createAuditRecorder();

  const handleFor = (handle: Handle) => ({
    insert: (table: unknown) => audit.insert(table),
    select: () => ({
      from: (table: typeof core_content_schedules) => ({
        where: (condition: SQL | undefined) => ({
          limit: () => ({
            for: async (lock: string) => {
              claims.push({
                condition,
                handle,
                lock,
                table: getTableName(table),
              });

              return await Promise.resolve(schedule ? [schedule] : []);
            },
          }),
        }),
      }),
    }),
    update: (table: typeof core_content_schedules) => ({
      set: (patch: Record<string, unknown>) => ({
        where: (condition: SQL | undefined) => ({
          returning: async () => {
            settlements.push({
              condition,
              handle,
              patch,
              table: getTableName(table),
            });

            return await Promise.resolve(stillPending ? [{ id: 55 }] : []);
          },
        }),
      }),
    }),
  });

  const tx = handleFor("tx");

  const db = {
    ...handleFor("db"),
    transaction: async (fn: (handle: typeof tx) => Promise<unknown>) => {
      const result = await fn(tx);
      committed = true;

      return result;
    },
  };

  const c = {
    get: (key: string) =>
      key === "db"
        ? db
        : key === "queue"
          ? { dispatch }
          : key === "core"
            ? {
                contentModels: registered
                  ? [{ model, pluginId: PLUGIN_ID }]
                  : [],
              }
            : undefined,
  } as unknown as Context;

  return {
    audits: audit.entries,
    c,
    claims,
    committed: () => committed,
    dispatch,
    publish,
    settlements,
    tx,
    unpublish,
  };
};

/** The task, payload and options of the effects dispatch, read as one. */
const dispatchedPayload = (dispatch: ReturnType<typeof vi.fn>) => {
  const [task, payload, options] = dispatch.mock.calls[0] as [
    { name: string; pluginId: string },
    Record<string, unknown>,
    undefined | { tx?: unknown },
  ];

  return {
    name: task.name,
    payload,
    pluginId: task.pluginId,
    tx: options?.tx,
  };
};

const completed = {
  completedAt: expect.any(Date),
  lastError: null,
  status: "completed",
};

describe("executeContentSchedule", () => {
  it("publishes, settles the schedule, and queues the announcements", async () => {
    const { c, dispatch, publish, settlements } = harness();

    const result = await executeContentSchedule(c, {
      generation: 1,
      scheduleId: 55,
    });

    expect(result.status).toBe("executed");
    expect(publish).toHaveBeenCalledTimes(1);
    expect(settlements).toHaveLength(1);
    expect(settlements[0].patch).toEqual(completed);
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(dispatchedPayload(dispatch).name).toBe("content-schedule-effects");
  });

  describe("one transaction, from the claim to the commit", () => {
    it("claims, transitions, settles and dispatches on the same handle", async () => {
      // The whole point of the fix. Every one of these ran against the same
      // `tx`, so the row lock `claimContentSchedule` takes is still held when
      // the transition commits - which is what makes a concurrent cancel wait
      // rather than succeed and then be ignored.
      const { c, claims, dispatch, publish, settlements, tx } = harness();

      await executeContentSchedule(c, { generation: 1, scheduleId: 55 });

      expect(claims).toMatchObject([
        {
          handle: "tx",
          lock: "update",
          table: getTableName(core_content_schedules),
        },
      ]);
      expect(publish.mock.calls[0][1]).toMatchObject({ tx });
      expect(settlements).toMatchObject([
        { handle: "tx", table: getTableName(core_content_schedules) },
      ]);
      expect(dispatchedPayload(dispatch).tx).toBe(tx);
    });

    it("dispatches the effects before the transaction commits", async () => {
      // If the queue row could land after the commit, a crash in between would
      // leave a published record nobody was ever told about.
      const { c, committed, dispatch } = harness();

      dispatch.mockImplementation(async () => {
        expect(committed()).toBe(false);

        return Promise.resolve({ id: 1 });
      });

      await executeContentSchedule(c, { generation: 1, scheduleId: 55 });

      expect(dispatch).toHaveBeenCalledTimes(1);
    });

    it("settles only while the schedule is still pending", async () => {
      // The guard that stops a stale worker overwriting `cancelled` with
      // `completed`.
      const { c, settlements } = harness();

      await executeContentSchedule(c, { generation: 1, scheduleId: 55 });

      expect(settlements[0].patch).toEqual(completed);
      expect(compile(settlements[0].condition).params).toEqual([55, "pending"]);
    });

    it("rolls the transition back when the schedule is no longer pending", async () => {
      // Structurally impossible while the lock is held - so if it happens the
      // lock was not held, and publishing a cancelled plan is the worse of the
      // two outcomes.
      const { c, dispatch } = harness({ stillPending: false });

      await expect(
        executeContentSchedule(c, { generation: 1, scheduleId: 55 }),
      ).rejects.toThrow(/no longer pending/);

      expect(dispatch).not.toHaveBeenCalled();
    });
  });

  it("runs as the system, never as a made-up user", async () => {
    const { c, publish } = harness();

    await executeContentSchedule(c, { generation: 1, scheduleId: 55 });

    expect(publish.mock.calls[0][1]).toMatchObject({
      actor: { type: "system", userId: null },
    });
  });

  it("audits the publish as the system, naming who booked it", async () => {
    const { audits, c, publish } = harness();
    // What the editorial capture does: record the transition in its own
    // transaction, as the actor it was given.
    publish.mockImplementation(
      async (
        itemId: number,
        options: { actor: ContentActor; tx: ContentDatabase },
      ) => {
        await recordContentAudit(c, options.tx, {
          action: "published",
          actor: options.actor,
          definition: testEditorialPostContentType,
          itemId,
          pluginId: PLUGIN_ID,
        });

        return outcome;
      },
    );

    await executeContentSchedule(c, { generation: 1, scheduleId: 55 });

    expect(audits).toEqual([
      expect.objectContaining({
        action: "content.published",
        actorId: null,
        actorType: "system",
        area: "system",
        correlationId: "schedule:55",
        ipAddress: null,
        metadata: {
          scheduleId: 55,
          scheduledByUserId: 3,
          trigger: "scheduled_task",
        },
      }),
    ]);
  });

  describe("the effects payload", () => {
    it("names the person who booked it", async () => {
      // The actor is genuinely the system, so "on whose instruction" has to
      // come from somewhere else - and it is the whole point of the audit
      // trail.
      const { c, dispatch } = harness();

      await executeContentSchedule(c, { generation: 1, scheduleId: 55 });

      expect(dispatchedPayload(dispatch).payload).toMatchObject({
        contentTypeId: testEditorialPostContentType.id,
        itemId: 7,
        operation: "publish",
        pluginId: PLUGIN_ID,
        revisionId: 90,
        scheduleId: 55,
        scheduledBy: 3,
        version: 4,
      });
    });

    it("says the record was private before a publish", async () => {
      // Derived from the transition's own guard rather than read back outside
      // the lock: `publish` only changes a row that was not published.
      const { c, dispatch } = harness();

      await executeContentSchedule(c, { generation: 1, scheduleId: 55 });

      expect(dispatchedPayload(dispatch).payload.wasPublic).toBe(false);
    });

    it("says the record was public before an unpublish", async () => {
      const { c, dispatch, unpublish } = harness({
        schedule: { ...pending, action: "unpublish" },
      });

      await executeContentSchedule(c, { generation: 1, scheduleId: 55 });

      expect(unpublish).toHaveBeenCalledTimes(1);
      expect(dispatchedPayload(dispatch).payload.wasPublic).toBe(true);
    });

    it("says a hidden record was never public before an unpublish", async () => {
      const { c, dispatch } = harness({
        editorial: {
          unpublish: vi.fn().mockResolvedValue({
            ...outcome,
            operation: "unpublish",
            row: {
              ...row,
              hiddenAt: new Date("2026-08-06T00:00:00.000Z"),
              status: "draft",
            },
          }),
        },
        schedule: { ...pending, action: "unpublish" },
      });

      await executeContentSchedule(c, { generation: 1, scheduleId: 55 });

      expect(dispatchedPayload(dispatch).payload.wasPublic).toBe(false);
    });

    it("is JSON, so the queue can store and replay it", async () => {
      const { c, dispatch } = harness();

      await executeContentSchedule(c, { generation: 1, scheduleId: 55 });

      const { row: stored } = dispatchedPayload(dispatch).payload as {
        row: Record<string, unknown>;
      };
      expect(stored.publishedAt).toBe("2026-08-05T12:00:00.000Z");
      expect(stored.title).toBe("Hello world");
    });

    it("is stamped with core, so the worker can find the handler", async () => {
      const { c, dispatch } = harness();

      await executeContentSchedule(c, { generation: 1, scheduleId: 55 });

      expect(dispatchedPayload(dispatch).pluginId).toBe("@vitnode/core");
    });
  });

  describe("no-ops", () => {
    it.each([
      { schedule: null, state: "gone" },
      {
        schedule: { ...pending, status: "cancelled" as const },
        state: "cancelled",
      },
      { schedule: { ...pending, generation: 2 }, state: "superseded" },
      {
        schedule: {
          ...pending,
          scheduledFor: new Date(Date.now() + 60 * 60 * 1000),
        },
        state: "not yet due",
      },
    ])("does nothing when the row is $state", async ({ schedule }) => {
      const { c, dispatch, publish, settlements } = harness({ schedule });

      const result = await executeContentSchedule(c, {
        generation: 1,
        scheduleId: 55,
      });

      expect(result.status).toBe("skipped");
      expect(publish).not.toHaveBeenCalled();
      // The load-bearing part: a superseded task must not touch search or the
      // cache, or a cancelled plan would still expire a live page.
      expect(dispatch).not.toHaveBeenCalled();
      expect(settlements).toEqual([]);
    });

    it("does nothing more when the record is already published", async () => {
      const { c, dispatch, settlements } = harness({
        editorial: {
          publish: vi.fn().mockResolvedValue({ ...outcome, changed: false }),
        },
      });

      const result = await executeContentSchedule(c, {
        generation: 1,
        scheduleId: 55,
      });

      expect(result.status).toBe("skipped");
      expect(dispatch).not.toHaveBeenCalled();
      // Still settled, or it would be retried forever for a record that is
      // already in the state the schedule wanted.
      expect(settlements).toHaveLength(1);
      expect(settlements[0].patch).toEqual(completed);
      expect(compile(settlements[0].condition).params).toEqual([55, "pending"]);
    });

    it("does nothing when the record was deleted first", async () => {
      const { c, dispatch } = harness({
        editorial: { publish: vi.fn().mockResolvedValue(null) },
      });

      const result = await executeContentSchedule(c, {
        generation: 1,
        scheduleId: 55,
      });

      expect(result.status).toBe("skipped");
      expect(dispatch).not.toHaveBeenCalled();
    });
  });

  it("cancels rather than retrying when the content type is gone", async () => {
    // A plugin removed, or `editorial` turned off. An error every ten minutes
    // forever is not a useful way to report a config change.
    const { c, dispatch, settlements } = harness({ registered: false });

    const result = await executeContentSchedule(c, {
      generation: 1,
      scheduleId: 55,
    });

    expect(result.status).toBe("unregistered");
    expect(settlements).toHaveLength(1);
    expect(settlements[0].patch).toMatchObject({
      lastError: expect.stringContaining(testEditorialPostContentType.id),
      status: "cancelled",
    });
    expect(compile(settlements[0].condition).params).toEqual([55, "pending"]);
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("records the error and rethrows a real failure", async () => {
    // This one *is* worth retrying, and the queue's backoff is the policy.
    const { c, settlements } = harness({
      editorial: {
        publish: vi.fn().mockRejectedValue(new Error("deadlock detected")),
      },
    });

    await expect(
      executeContentSchedule(c, { generation: 1, scheduleId: 55 }),
    ).rejects.toThrow("deadlock detected");

    expect(settlements).toHaveLength(1);
    expect(settlements[0]).toMatchObject({
      handle: "db",
      patch: { lastError: "deadlock detected" },
    });
    // Left pending, so the AdminCP shows it as overdue rather than done.
    expect(settlements[0].patch).not.toHaveProperty("status");
    expect(compile(settlements[0].condition).params).toEqual([55, "pending"]);
  });

  it("claims the booked row for the generation the task carries", async () => {
    const { c, claims } = harness({ schedule: { ...pending, generation: 4 } });

    const result = await executeContentSchedule(c, {
      generation: 4,
      scheduleId: 55,
    });

    expect(result.status).toBe("executed");
    expect(compile(claims[0].condition).params).toEqual([55]);
  });
});

describe("executeContentSchedule for a member's own schedule", () => {
  const model = createContentModel(testEditorialPostContentType);
  const memberRow = {
    ...pending,
    containerId: null,
    itemVersion: 2,
    origin: "member" as const,
    ownerId: 9,
    submissionId: null,
  };

  /**
   * A transaction that answers every read by table: the claimed schedule, the
   * author's draft, and whatever `rows` says for the rest.
   */
  const memberHarness = (rows: Record<string, unknown[]>) => {
    const publish = vi.fn().mockResolvedValue(outcome);
    const notify = vi.fn().mockResolvedValue({ id: 1 });
    const emit = vi.fn().mockResolvedValue({ failures: [] });
    const dispatch = vi.fn().mockResolvedValue({ id: 1 });
    const updates: { patch: Record<string, unknown>; table: string }[] = [];
    const answer = (table: unknown) => {
      const name = getTableName(table as never);

      return name === "core_content_schedules"
        ? [memberRow]
        : (rows[name] ?? []);
    };
    /** Awaitable like a Drizzle query, without being a Promise itself. */
    const awaitable = <T, E extends object>(value: T, extra: E) => ({
      ...extra,
      then: (resolve: (result: T) => unknown) => resolve(value),
    });
    const chain = (table: unknown) => {
      const result = answer(table);
      const limited = awaitable(result, {
        for: async () => await Promise.resolve(result),
      });

      return {
        where: () => awaitable(result, { limit: () => limited }),
      };
    };
    const tx = {
      insert: () => ({
        values: () => ({ returning: async () => await Promise.resolve([]) }),
      }),
      select: () => ({ from: chain }),
      update: (table: unknown) => ({
        set: (patch: Record<string, unknown>) => {
          updates.push({ patch, table: getTableName(table as never) });

          return {
            where: () =>
              awaitable([{ id: 55 }], {
                returning: async () => await Promise.resolve([{ id: 55 }]),
              }),
          };
        },
      }),
    };
    const db = {
      ...tx,
      transaction: async (fn: (handle: typeof tx) => Promise<unknown>) =>
        await fn(tx),
    };
    const c = {
      get: (key: string) =>
        ({
          core: {
            contentModels: [
              {
                model: {
                  ...model,
                  editorialService: () => ({ publish }),
                },
                pluginId: PLUGIN_ID,
              },
            ],
          },
          db,
          events: { emit },
          notifications: { publish: notify },
          queue: { dispatch },
        })[key],
    } as unknown as Context;

    return { c, dispatch, emit, notify, publish, updates };
  };

  it("holds instead of publishing when the author's account is gone, and tells nobody else", async () => {
    const { c, dispatch, emit, notify, publish, updates } = memberHarness({
      [getTableName(model.table)]: [
        {
          author: 9,
          createdAt: new Date(),
          id: 7,
          status: "draft",
          version: 2,
        },
      ],
      core_users: [],
    });

    const result = await executeContentSchedule(c, {
      generation: 1,
      scheduleId: 55,
    });

    expect(result).toEqual({ reason: "account_unavailable", status: "held" });
    expect(publish).not.toHaveBeenCalled();
    // No effects task: nothing was announced, indexed or expired.
    expect(dispatch).not.toHaveBeenCalled();
    expect(updates).toContainEqual({
      patch: expect.objectContaining({
        holdReason: "account_unavailable",
        status: "held",
      }),
      table: "core_content_schedules",
    });
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ reason: "account_unavailable" }),
        idempotencyKey: "content-schedule-held:55:1",
        recipients: [9],
      }),
    );
    expect(emit).toHaveBeenCalledWith(
      expect.objectContaining({ name: "content.member_schedule.held" }),
      expect.objectContaining({ ownerId: 9, reason: "account_unavailable" }),
    );
  });

  it("leaves a staff schedule on its existing path, with no member checks", async () => {
    const { c, notify, publish } = harnessWithNotify();

    const result = await executeContentSchedule(c, {
      generation: 1,
      scheduleId: 55,
    });

    expect(result).toEqual({ status: "executed" });
    expect(publish).toHaveBeenCalledOnce();
    expect(notify).not.toHaveBeenCalled();
  });
});

const harnessWithNotify = () => {
  const notify = vi.fn();
  const base = harness();
  const get = base.c.get.bind(base.c) as (key: string) => unknown;

  return {
    c: {
      get: (key: string) =>
        key === "notifications" ? { publish: notify } : get(key),
    } as unknown as Context,
    notify,
    publish: base.publish,
  };
};

/**
 * A publication a sanctioned member of staff booked, through the real service.
 * Sanctions are looked at when it is booked - see `author-standing.test.ts` -
 * and only a submission that needs another person is looked at when it runs.
 */
describe("a schedule and what sanctions leave of it", () => {
  const BOOKED_BY = 1;
  const RECORD = 7;

  type Submission = Partial<typeof core_content_submissions.$inferInsert>;

  const world = ({
    action = "publish",
    createdBy = BOOKED_BY,
    submission,
  }: {
    action?: "publish" | "unpublish";
    createdBy?: null | number;
    submission?: Submission;
  } = {}) => {
    const memory = createMemoryDb([
      [core_users, [{ id: BOOKED_BY, roleId: 2 }]],
      [
        core_moderation_sanctions,
        [
          {
            endsAt: null,
            id: 1,
            revokedAt: null,
            startsAt: new Date(0),
            type: "posting_restriction",
            userId: BOOKED_BY,
          },
        ],
      ],
      [
        policyTopics.table,
        [
          policyTopicRow(RECORD, 1, {
            author: BOOKED_BY,
            ...(action === "publish"
              ? { publishedAt: null, status: "draft" }
              : {}),
          }),
        ],
      ],
      [
        core_content_schedules,
        [
          {
            ...pending,
            action,
            contentTypeId: policyTopics.definition.id,
            createdBy,
            itemId: String(RECORD),
            pluginId: POLICY_PLUGIN_ID,
          },
        ],
      ],
      [
        core_content_submissions,
        submission
          ? [
              {
                authorId: BOOKED_BY,
                contentTypeId: policyTopics.definition.id,
                id: 1,
                itemId: String(RECORD),
                kind: "create",
                pluginId: POLICY_PLUGIN_ID,
                requirement: "author_sanction",
                status: "pending",
                ...submission,
              },
            ]
          : [],
      ],
      [core_content_revisions, []],
      [core_queue, []],
      [core_audit_logs, []],
    ]);
    const probe = probeDb(memory.db);
    const values: Record<string, unknown> = {
      core: {
        contentModels: [{ model: policyTopics, pluginId: POLICY_PLUGIN_ID }],
        queue: [{ ...contentScheduleEffectsQueueTask, module: "content" }],
      },
      db: probe.db,
    };
    const c = {
      get: (key: string) => values[key],
      set: (key: string, value: unknown) => {
        values[key] = value;
      },
    } as unknown as Context;
    values.queue = new QueueModel(c);

    return {
      memory,
      probe,
      run: async () =>
        await executeContentSchedule(c, { generation: 1, scheduleId: 55 }),
      status: () => memory.rows(policyTopics.table)[0]?.status,
      written: () =>
        [core_content_revisions, core_queue, core_audit_logs].map(
          table => memory.rows(table).length,
        ),
    };
  };

  it("cancels one for a record that waits for another person", async () => {
    const h = world({ submission: {} });

    expect(await h.run()).toEqual({
      reason: "waits for approval",
      status: "skipped",
    });

    expect(h.status()).toBe("draft");
    expect(h.memory.rows(core_content_schedules)).toEqual([
      expect.objectContaining({
        lastError: expect.stringContaining("another person"),
        status: "cancelled",
      }),
    ]);
    expect(h.memory.rows(core_content_submissions)).toEqual([
      expect.objectContaining({ status: "pending" }),
    ]);
    // No revision, nothing to announce, nothing audited as published.
    expect(h.written()).toEqual([0, 0, 0]);
    // A second delivery of the task finds it settled.
    expect(await h.run()).toMatchObject({ status: "skipped" });
    expect(h.status()).toBe("draft");
  });

  it.each<[string, Parameters<typeof world>[0]]>([
    ["a sanction the booker got since", {}],
    [
      "a submission no sanction asked for",
      { submission: { requirement: null } },
    ],
    ["a pending edit", { submission: { kind: "edit" } }],
    ["a submission decided already", { submission: { status: "approved" } }],
    ["somebody else's submission", { submission: { authorId: 2 } }],
    ["a booker whose account is gone", { createdBy: null, submission: {} }],
  ])("still publishes despite %s", async (_, seed) => {
    const h = world(seed);

    expect(await h.run()).toEqual({ status: "executed" });

    expect(h.status()).toBe("published");
    expect(h.memory.rows(core_content_schedules)).toEqual([
      expect.objectContaining({ lastError: null, status: "completed" }),
    ]);
    expect(h.written()).toEqual([1, 1, 1]);
  });

  it("still takes a record off the site", async () => {
    const h = world({ action: "unpublish", submission: {} });

    expect(await h.run()).toEqual({ status: "executed" });
    expect(h.status()).toBe("draft");
  });

  it("counts a submission that opened before its transaction began", async () => {
    const h = world();
    const gate = h.probe.hold();
    const run = h.run();
    await gate.reached;

    await h.memory.db.insert(core_content_submissions).values({
      authorId: BOOKED_BY,
      contentTypeId: policyTopics.definition.id,
      itemId: String(RECORD),
      kind: "create",
      pluginId: POLICY_PLUGIN_ID,
      requirement: "author_sanction",
    });
    gate.release();

    expect(await run).toMatchObject({ reason: "waits for approval" });
    expect(h.status()).toBe("draft");
  });

  it("locks its own row before the record, as booking one does", async () => {
    const h = world();

    await h.run();

    expect(h.probe.locks.slice(0, 2)).toEqual([
      ["core_content_schedules", "update"],
      ["test_policy_topics", "update"],
    ]);
  });
});
