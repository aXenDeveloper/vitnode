import type { Context } from "hono";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import type { QueueTaskDefinition } from "@/lib/queue";
import type { EnvVitNode } from "@/middlewares/global.middleware";

import { core_queue } from "@/database/queue";
import { buildQueueTask, QueueDeferError } from "@/lib/queue";
import { QueueModel } from "@/models/queue";
import { altGenerateQueueTask } from "@/modules/ai/tasks/alt-generate.task";
import { contentNotificationsQueueTask } from "@/modules/content/tasks/content-notifications.task";
import { contentScheduleEffectsQueueTask } from "@/modules/content/tasks/content-schedule-effects.task";
import { contentScheduleQueueTask } from "@/modules/content/tasks/content-schedule.task";
import { contentSearchDependentsQueueTask } from "@/modules/content/tasks/content-search-dependents.task";
import {
  notificationsCleanupTask,
  notificationsEmailTask,
  notificationsFanoutTask,
} from "@/modules/notifications/tasks/notifications.task";
import {
  sealEmail,
  sendEmailQueueTask,
} from "@/modules/queue/tasks/send-email.task";
import { rebuildSearchIndexTask } from "@/modules/search/tasks/rebuild-index.task";
import { createTestCache } from "@/tests/cache";
import { createMemoryDb } from "@/tests/memory-db";

import { processQueueTasks } from "./process-queue-tasks";

const NOW = new Date("2026-11-11T10:00:00.000Z");
const SECRET = "s3cret-value";

type AnyTask = QueueTaskDefinition;

const setup = (tasks: AnyTask[], plugin = "@vitnode/blog") => {
  const memory = createMemoryDb();
  const log = {
    debug: vi.fn().mockResolvedValue(undefined),
    error: vi.fn().mockResolvedValue(undefined),
    warn: vi.fn().mockResolvedValue(undefined),
  };
  const deliver = vi.fn().mockResolvedValue(undefined);
  const values: Record<string, unknown> = {
    email: { deliver },
    cache: createTestCache(),
    core: { queue: tasks.map(task => ({ ...task, module: "test" })) },
    db: memory.db,
    log,
    plugin: { id: plugin },
  };
  const c = {
    get: (key: string) => values[key],
  } as unknown as Context<EnvVitNode>;

  return {
    c,
    deliver,
    drain: async () => {
      await processQueueTasks(c);
    },
    log,
    memory,
    queue: new QueueModel(c),
    rows: () => memory.rows(core_queue),
  };
};

describe("processQueueTasks", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });

  it("seals the entire email, retries without leaking provider errors and clears the delivered payload", async () => {
    vi.stubEnv("VITNODE_EMAIL_QUEUE_KEY", "12".repeat(32));
    const { queue, drain, deliver, rows } = setup([sendEmailQueueTask]);
    const email = {
      to: "member@example.org",
      subject: "Reset",
      html: SECRET,
      text: SECRET,
    };
    await queue.dispatch(sendEmailQueueTask, await sealEmail(email));
    expect(JSON.stringify(rows())).not.toContain(SECRET);
    expect(JSON.stringify(rows())).not.toContain(email.to);
    deliver.mockRejectedValueOnce(new Error(SECRET));
    await drain();
    expect(rows()[0].status).toBe("pending");
    expect(JSON.stringify(rows())).not.toContain(SECRET);
    vi.setSystemTime(NOW.getTime() + 3600_000);
    await drain();
    expect(deliver).toHaveBeenCalledWith(email);
    expect(rows()[0]).toMatchObject({ status: "completed", payload: {} });
  });

  it("never delivers encrypted email with the wrong key", async () => {
    vi.stubEnv("VITNODE_EMAIL_QUEUE_KEY", "12".repeat(32));
    const { queue, drain, deliver, rows } = setup([sendEmailQueueTask]);
    await queue.dispatch(
      sendEmailQueueTask,
      await sealEmail({
        to: "member@example.org",
        subject: "Reset",
        html: SECRET,
        text: SECRET,
      }),
    );
    vi.stubEnv("VITNODE_EMAIL_QUEUE_KEY", "34".repeat(32));
    await drain();
    expect(deliver).not.toHaveBeenCalled();
    expect(rows()[0].status).toBe("pending");
  });

  it("recovers expired reservations beyond a page of active longer leases", async () => {
    const task = buildQueueTask({
      pluginId: "@vitnode/notes",
      name: "slow",
      leaseSeconds: 900,
      payload: z.object({}),
      handler: vi.fn(),
    });
    const { c, memory, rows } = setup([task]);
    const reservedAt = new Date(NOW.getTime() - 700_000);
    const active = {
      attempts: 1,
      maxAttempts: 3,
      pluginId: task.pluginId,
      name: task.name,
      reservedAt,
      status: "processing",
    };
    await memory.db.insert(core_queue).values([
      ...Array.from({ length: 100 }, (_, index) => ({
        ...active,
        id: index + 1,
      })),
      { ...active, name: "other", id: 101 },
      { ...active, name: "other", id: 102, attempts: 3 },
      { ...active, name: "other", id: 103, reservedAt: NOW },
    ]);
    await processQueueTasks(c, { maxBatches: 0 });
    expect(rows().filter(task => task.status === "processing")).toHaveLength(
      101,
    );
    expect(rows().find(task => task.id === 101)).toMatchObject({
      reservedAt: null,
      status: "pending",
    });
    expect(rows().find(task => task.id === 102)).toMatchObject({
      completedAt: NOW,
      reservedAt: null,
      status: "failed",
    });
  });

  it("lets only the worker that holds the claim say how a task ended", async () => {
    const finish: ((error?: Error) => void)[] = [];
    const task = buildQueueTask({
      pluginId: "@vitnode/notes",
      name: "slow",
      payload: z.object({}),
      handler: async () => {
        await new Promise<void>((resolve, reject) => {
          finish.push(error => {
            if (error) reject(error);
            else resolve();
          });
        });
      },
    });
    const { c, drain, queue, rows } = setup([task]);
    await queue.dispatch(task, {});

    const stalled = drain();
    await vi.waitFor(() => {
      expect(finish).toHaveLength(1);
    });
    // Its lease ends while it still runs, so another worker takes over.
    vi.setSystemTime(NOW.getTime() + 700_000);
    // The first one's lock has expired as well.
    const second = processQueueTasks(c, { lockKey: "queue:second" });
    await vi.waitFor(() => {
      expect(finish).toHaveLength(2);
    });

    finish[0]();
    await stalled;
    expect(rows()[0]).toMatchObject({
      attempts: 2,
      completedAt: null,
      reservedAt: expect.any(Date),
      status: "processing",
    });

    finish[1](new Error("still down"));
    await second;
    expect(rows()[0]).toMatchObject({
      attempts: 2,
      lastError: "still down",
      status: "pending",
    });
  });

  it("hands the handler the schema's output of the stored JSON, transformed once", async () => {
    const handler = vi.fn();
    const task = buildQueueTask({
      pluginId: "@vitnode/notes",
      name: "remind",
      payload: z.object({
        at: z.iso.datetime().transform(value => new Date(value)),
        score: z.number().transform(score => score * 10),
      }),
      handler,
    });
    const { drain, queue, rows } = setup([task], "@vitnode/blog");

    await queue.dispatch(task, { at: NOW.toISOString(), score: 2 });
    expect(rows()[0]).toMatchObject({
      payload: { at: NOW.toISOString(), score: 2 },
      pluginId: "@vitnode/notes",
    });

    await drain();

    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler.mock.calls[0][1]).toEqual({ at: NOW, score: 20 });
    expect(rows()[0]).toMatchObject({
      attempts: 1,
      completedAt: NOW,
      lastError: null,
      status: "completed",
    });
  });

  it("fails a stored payload the schema rejects at once, without a retry or its value", async () => {
    const handler = vi.fn();
    const { drain, memory, rows } = setup([
      { ...altGenerateQueueTask, handler },
    ]);
    await memory.db.insert(core_queue).values({
      maxAttempts: 3,
      name: altGenerateQueueTask.name,
      payload: { fileId: SECRET },
      pluginId: "@vitnode/core",
    });

    await drain();
    vi.setSystemTime(new Date(NOW.getTime() + 60 * 60 * 1000));
    await drain();

    expect(handler).not.toHaveBeenCalled();
    expect(rows()[0]).toMatchObject({
      attempts: 1,
      completedAt: NOW,
      lastError:
        "Invalid payload: payload.fileId: invalid_type (expected number)",
      payload: { fileId: SECRET },
      status: "failed",
    });
  });

  it("retries a throwing handler with backoff, then fails it at maxAttempts", async () => {
    const task = buildQueueTask({
      pluginId: "@vitnode/notes",
      name: "flaky",
      payload: z.object({}),
      maxAttempts: 2,
      handler: () => {
        throw new Error("upstream down");
      },
    });
    const { drain, queue, rows } = setup([task]);
    await queue.dispatch(task, {});

    await drain();
    expect(rows()[0]).toMatchObject({
      attempts: 1,
      availableAt: new Date(NOW.getTime() + 10_000),
      lastError: "upstream down",
      status: "pending",
    });

    await drain();
    expect(rows()[0].attempts).toBe(1);

    const retryAt = new Date(NOW.getTime() + 10_000);
    vi.setSystemTime(retryAt);
    await drain();
    expect(rows()[0]).toMatchObject({
      attempts: 2,
      completedAt: retryAt,
      lastError: "upstream down",
      status: "failed",
    });
  });

  it("defers a task without using up an attempt", async () => {
    const until = new Date(NOW.getTime() + 5 * 60 * 1000);
    const handler = vi
      .fn()
      .mockRejectedValueOnce(new QueueDeferError(until, "rate limited"))
      .mockResolvedValueOnce(undefined);
    const task = buildQueueTask({
      pluginId: "@vitnode/notes",
      name: "deferred",
      payload: z.object({}),
      handler,
    });
    const { drain, queue, rows } = setup([task]);
    await queue.dispatch(task, {});

    await drain();
    expect(rows()[0]).toMatchObject({
      attempts: 0,
      availableAt: until,
      completedAt: null,
      lastError: "rate limited",
      status: "pending",
    });

    vi.setSystemTime(until);
    await drain();
    expect(handler).toHaveBeenCalledTimes(2);
    expect(rows()[0]).toMatchObject({ attempts: 1, status: "completed" });
  });

  it("retries a row whose task is not registered", async () => {
    const { drain, memory, rows } = setup([]);
    await memory.db.insert(core_queue).values({
      name: "gone",
      pluginId: "@vitnode/notes",
    });

    await drain();

    expect(rows()[0]).toMatchObject({
      attempts: 1,
      lastError: 'No handler registered for queue task "@vitnode/notes:gone"',
      status: "pending",
    });
  });

  it("enqueues nothing when the transaction it was dispatched in rolls back", async () => {
    const task = buildQueueTask({
      pluginId: "@vitnode/notes",
      name: "after-write",
      payload: z.object({}),
      handler: () => undefined,
    });
    const { memory, queue, rows } = setup([task]);

    await expect(
      memory.db.transaction(async tx => {
        await queue.dispatch(task, {}, { tx: tx as never });
        throw new Error("write failed");
      }),
    ).rejects.toThrow("write failed");
    expect(rows()).toHaveLength(0);

    await memory.db.transaction(async tx => {
      await queue.dispatch(task, {}, { tx: tx as never });
    });
    expect(rows()).toHaveLength(1);
  });
});

describe("rows stored before typed queue tasks", () => {
  const intent = {
    actorId: 1,
    contentTypeId: "blog.post",
    itemId: "12",
    ruleIds: ["first-publication"],
    trigger: "firstPublication",
    v: 1,
  };

  it.each<[AnyTask, Record<string, unknown>]>([
    [altGenerateQueueTask, { fileId: 5 }],
    [rebuildSearchIndexTask, {}],
    [rebuildSearchIndexTask, { itemType: "blog.post" }],
    [
      sendEmailQueueTask,
      { html: "<p>Hi</p>", subject: "Hi", text: "Hi", to: "a@b.com" },
    ],
    [notificationsFanoutTask, { eventId: 9 }],
    [notificationsEmailTask, {}],
    [notificationsCleanupTask, {}],
    [contentNotificationsQueueTask, intent],
    [
      contentNotificationsQueueTask,
      {
        ...intent,
        decision: "approved",
        submissionId: 3,
        trigger: "moderationDecision",
      },
    ],
    [
      contentNotificationsQueueTask,
      { contentTypeId: "blog.post", itemId: "12", trigger: "deleted", v: 1 },
    ],
    [contentScheduleQueueTask, { generation: 2, scheduleId: 7 }],
    [
      contentScheduleEffectsQueueTask,
      {
        changedFields: [],
        contentTypeId: "blog.post",
        itemId: 12,
        operation: "publish",
        pluginId: "@vitnode/blog",
        previousSlug: null,
        revisionId: 4,
        row: { id: 12, publishedAt: NOW.toISOString(), tags: ["a"] },
        scheduleId: 7,
        scheduledBy: null,
        version: 3,
        wasPublic: false,
      },
    ],
    [
      contentSearchDependentsQueueTask,
      {
        after: 40,
        contentTypeId: "blog.post",
        dependentTypeId: "blog.comment",
        field: "post",
        itemId: 12,
      },
    ],
  ])("%# runs %s", async (task, payload) => {
    const handler = vi.fn();
    const { drain, memory, rows } = setup([{ ...task, handler }]);
    await memory.db.insert(core_queue).values({
      name: task.name,
      payload,
      pluginId: task.pluginId,
    });

    await drain();

    expect(rows()[0]).toMatchObject({ lastError: null, status: "completed" });
    expect(handler).toHaveBeenCalledTimes(1);
  });
});
