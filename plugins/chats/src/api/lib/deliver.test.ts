import { core_users } from "@vitnode/api/database/users";
import { describe, expect, it } from "vitest";

import type { ChatsPreferences } from "@/contract/settings";
import type { ConversationKind, NotificationMode } from "@/contract/values";

import { chats_conversations, chats_members } from "@/database/conversations";
import { createWorld, type WorldOptions } from "@/tests/world";

import type { MessageRow } from "./message-row";

import { isQuiet } from "./alerts";
import { deliverChange } from "./deliver";
import { effectiveNotificationMode } from "./notification-mode";

const SENT_AT = new Date("2026-03-01T12:00:00Z");
const NOW = new Date("2026-03-01T12:30:00Z");

/** Member 3 writes; the rows are the members the alert query would find. */
const deliver = async ({
  isNew = true,
  recipients = [1, 2],
  ...options
}: { isNew?: boolean; recipients?: number[] } & WorldOptions = {}) => {
  const members = [1, 2, 3];
  const world = createWorld({
    kind: "group",
    members,
    tables: [
      [
        chats_members,
        fields =>
          fields && "isMention" in fields
            ? recipients.map(userId => ({
                isMention: userId === 2,
                mutedUntil: null,
                notificationMode: "all",
                timeZone: null,
                userId,
              }))
            : members.map(userId => ({ userId })),
      ],
    ],
    ...options,
  });
  await deliverChange(world.c, {
    conversationId: 5,
    isNew,
    row: {
      body: { type: "doc" },
      conversationId: 5,
      createdAt: SENT_AT,
      id: 60,
      mentionsAll: false,
      senderId: 3,
      system: null,
      text: "Our secret",
    } as unknown as MessageRow,
  });

  return {
    ...world,
    alerted: world.sent.flatMap(({ data, userId }) =>
      "incoming" in data ? [userId] : [],
    ),
  };
};

describe("deliverChange", () => {
  it("sends each member ids and counters, never text or who else got it", async () => {
    const { sent } = await deliver();
    const change = {
      conversationId: 5,
      eventId: expect.any(String) as string,
      mutation: 90,
      type: "messages",
    };
    const incoming = {
      actorId: 3,
      isMention: false,
      kind: "group",
      messageId: 60,
      sentAt: SENT_AT.toISOString(),
    };

    expect(sent).toEqual([
      { data: { ...change, incoming }, userId: 1 },
      {
        data: { ...change, incoming: { ...incoming, isMention: true } },
        userId: 2,
      },
      { data: change, userId: 3 },
    ]);
    // One id for all of them, so a browser handles it once.
    expect(new Set(sent.map(({ data }) => data.eventId)).size).toBe(1);
  });

  it("leaves out members with a block between them and the author", async () => {
    const { sent } = await deliver({
      blocks: [{ level: "block", other: 3, owner: 2 }],
    });

    expect(sent.map(item => item.userId)).toEqual([1, 3]);
  });

  it.each([
    ["a deletion in the direct history both keep", false, [1, 2]],
    ["nothing new", true, [1]],
  ])("tells a blocked peer of %s", async (_, isNew, heard) => {
    const world = createWorld({
      blocks: [{ level: "block", other: 1, owner: 2 }],
    });
    await deliverChange(world.c, {
      actorId: 1,
      conversationId: 5,
      isNew,
    });

    expect(world.sent.map(item => item.userId)).toEqual(heard);
  });

  it("reaches the open global chats, and beyond them only whoever asked for alerts", async () => {
    const { rooms, sent } = await deliver({
      kind: "global",
      recipients: [2],
      settings: { globalEnabled: true },
    });

    expect(rooms).toEqual([
      {
        data: {
          conversationId: 5,
          eventId: expect.any(String) as string,
          mutation: 90,
          type: "messages",
        },
        room: expect.any(String) as string,
      },
    ]);
    expect(sent.map(item => item.userId)).toEqual([2]);
  });

  it("alerts nobody about an edit or a request, which has its own notification", async () => {
    expect((await deliver({ isNew: false })).alerted).toEqual([]);
    expect(
      (await deliver({ conversation: { status: "request" } })).alerted,
    ).toEqual([]);
  });

  it("alerts nobody who asked for silence", async () => {
    const until = new Date(Date.now() + 60_000).toISOString();

    expect(
      (await deliver({ preferences: { 1: { dndUntil: until } } })).alerted,
    ).toEqual([2]);
  });

  it("alerts nobody whose role no longer reads the global chat", async () => {
    const { alerted } = await deliver({
      kind: "global",
      recipients: [2],
      roles: { peer: { "global.read": false } },
      settings: { globalEnabled: true },
    });

    expect(alerted).toEqual([]);
  });

  it("never fails a message that was already saved, nor logs what went wrong", async () => {
    const { c } = await deliver({
      tables: [
        [
          chats_conversations,
          () => {
            throw new Error("near 'Our secret'");
          },
        ],
        [core_users, []],
      ],
    });

    expect(c.get("log").error).toHaveBeenCalledWith(
      expect.not.stringContaining("secret"),
    );
  });
});

describe("effectiveNotificationMode", () => {
  const later = new Date("2026-03-01T13:00:00Z");
  const earlier = new Date("2026-03-01T12:00:00Z");

  it.each<
    [ConversationKind, NotificationMode | null, Date | null, NotificationMode]
  >([
    ["direct", null, null, "all"],
    ["group", null, null, "all"],
    // Quiet for everyone until they turn it on.
    ["global", null, null, "none"],
    ["global", "mentions", null, "mentions"],
    ["direct", "all", later, "none"],
    ["direct", "mentions", earlier, "mentions"],
  ])(
    "in a %s chat set to %s, muted until %s, is %s",
    (kind, notificationMode, mutedUntil, mode) => {
      expect(
        effectiveNotificationMode(kind, { mutedUntil, notificationMode }, NOW),
      ).toBe(mode);
    },
  );
});

describe("isQuiet", () => {
  const quietHours = { from: 13 * 60, to: 14 * 60 };

  it.each<
    [
      string,
      Pick<ChatsPreferences, "dndUntil" | "quietHours">,
      null | string,
      boolean,
    ]
  >([
    [
      "do not disturb",
      { dndUntil: "2026-03-01T13:00:00Z", quietHours: null },
      null,
      true,
    ],
    [
      "one that ended",
      { dndUntil: "2026-03-01T12:00:00Z", quietHours: null },
      null,
      false,
    ],
    // 12:30 UTC is 13:30 in Warsaw.
    [
      "quiet hours on their own clock",
      { dndUntil: null, quietHours },
      "Europe/Warsaw",
      true,
    ],
    ["quiet hours elsewhere", { dndUntil: null, quietHours }, "UTC", false],
    [
      "quiet hours and a broken time zone",
      { dndUntil: null, quietHours },
      "Mars/Olympus",
      false,
    ],
  ])("reads %s", (_, preferences, timeZone, expected) => {
    expect(isQuiet(preferences, timeZone, NOW)).toBe(expected);
  });
});
