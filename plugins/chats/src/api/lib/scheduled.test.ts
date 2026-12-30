import { QueueDeferError } from "@vitnode/api/lib/queue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { chats_messages, chats_scheduled } from "@/database/messages";
import {
  createWorld,
  doc,
  refusalOf,
  VIEWER,
  type WorldOptions,
} from "@/tests/world";

import { scheduleMessage } from "./scheduled";
import { dispatchScheduled } from "./scheduled-dispatch";

const NOW = new Date("2026-03-01T12:00:00Z");
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const at = (offset: number) => new Date(NOW.getTime() + offset);

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
});
afterEach(() => {
  vi.useRealTimers();
});

const dispatch = async (row: object = {}, options: WorldOptions = {}) => {
  const world = createWorld({
    tables: [
      [
        chats_scheduled,
        [
          {
            body: doc("Happy birthday"),
            conversationId: 5,
            id: 8,
            replyToId: null,
            sendAt: at(-MINUTE),
            senderId: VIEWER.id,
            status: "pending",
            version: 1,
            ...row,
          },
        ],
      ],
    ],
    ...options,
  });
  const error: unknown = await dispatchScheduled(world.c, 8).then(
    () => null,
    (reason: unknown) => reason,
  );

  return {
    error,
    isWritten: world.writes.some(write => write.table === "chats_messages"),
    /** Whom the browser was told to read again. */
    told: world.sent.filter(item => item.data.type === "conversation"),
    update: world.writes.find(write => write.table === "chats_scheduled")
      ?.values,
  };
};

describe("dispatchScheduled", () => {
  it("sends a due message and keeps no second copy of its text", async () => {
    const { error, isWritten, told, update } = await dispatch();

    expect(error).toBeNull();
    expect(isWritten).toBe(true);
    expect(update).toMatchObject({ messageId: 1, status: "sent" });
    expect(JSON.stringify(update)).not.toContain("birthday");
    expect(told.map(item => item.userId)).toEqual([VIEWER.id]);
  });

  it.each([
    ["it was cancelled", { status: "cancelled" }],
    ["it was sent", { status: "sent" }],
    ["it was moved to later", { sendAt: at(MINUTE) }],
  ])("does nothing when %s", async (_, row) => {
    expect(await dispatch(row)).toEqual({
      error: null,
      isWritten: false,
      told: [],
      update: undefined,
    });
  });

  it.each<[string, object, WorldOptions]>([
    ["it is over an hour late", { sendAt: at(-61 * MINUTE) }, {}],
    ["its sender is gone", {}, { users: [] }],
    [
      "scheduling was turned off",
      {},
      { settings: { scheduledEnabled: false } },
    ],
    [
      "their role lost scheduling",
      {},
      { roles: { viewer: { "messages.schedule": false } } },
    ],
    [
      "someone blocked the other since",
      {},
      { blocks: [{ level: "block", other: 1, owner: 2 }] },
    ],
    ["they left the conversation", {}, { members: [2, 3] }],
  ])(
    "fails without sending when %s, and says so to its sender only",
    async (_, row, options) => {
      const { error, isWritten, told, update } = await dispatch(row, options);

      expect(error).toBeNull();
      expect(isWritten).toBe(false);
      expect(update).toEqual({ status: "failed" });
      expect(told.map(item => item.userId)).toEqual([VIEWER.id]);
    },
  );

  it("waits half a minute when its sender is over a rate limit", async () => {
    const { error, isWritten, update } = await dispatch(
      {},
      {
        roles: { viewer: { "messages.per_minute": 1 } },
        tables: [
          [
            chats_scheduled,
            [
              {
                body: doc("Hi"),
                conversationId: 5,
                id: 8,
                sendAt: at(-MINUTE),
                senderId: VIEWER.id,
                status: "pending",
                version: 1,
              },
            ],
          ],
          [
            chats_messages,
            fields =>
              fields && "body" in fields ? [] : [{ createdAt: at(-1000) }],
          ],
        ],
      },
    );

    expect(error).toBeInstanceOf(QueueDeferError);
    expect(error).toMatchObject({ until: at(30_000) });
    expect(isWritten).toBe(false);
    expect(update).toBeUndefined();
  });
});

describe("scheduleMessage", () => {
  const schedule = async (
    { sendAt = at(DAY), timeZone = "Europe/Warsaw" } = {},
    options: WorldOptions = {},
  ) => {
    const world = createWorld(options);

    return await refusalOf(async () => {
      await scheduleMessage(world.c, VIEWER, 5, {
        body: doc("Hi"),
        sendAt: sendAt.toISOString(),
        timeZone,
      });
    });
  };

  it.each([
    [MINUTE, null],
    [MINUTE - 1, "schedule_time"],
    [-DAY, "schedule_time"],
    [365 * DAY, null],
    [365 * DAY + 1, "schedule_time"],
  ])("for %i ms ahead answers %s", async (ahead, code) => {
    expect((await schedule({ sendAt: at(ahead) }))?.code ?? null).toBe(code);
  });

  it("refuses a time zone nobody knows", async () => {
    expect((await schedule({ timeZone: "Mars/Olympus" }))?.code).toBe(
      "schedule_time",
    );
  });

  it("needs the right to write there now, not only later", async () => {
    expect(
      (await schedule({}, { preferences: { 2: { allowDirect: false } } }))
        ?.code,
    ).toBe("unavailable");
  });
});
