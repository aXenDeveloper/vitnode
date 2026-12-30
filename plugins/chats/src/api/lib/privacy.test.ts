import { describe, expect, it } from "vitest";

import { chatsEventDefinitions } from "@/api/event-definitions";
import { chats_conversations, chats_members } from "@/database/conversations";
import {
  chats_files,
  chats_messages,
  chats_reactions,
  chats_scheduled,
} from "@/database/messages";
import { createWorld, doc, VIEWER, type WorldOptions } from "@/tests/world";

import { chatsPersonalData } from "./personal-data";
import {
  chatsGlobalMessageReportTarget,
  chatsMessageReportTarget,
} from "./report-target";

const MESSAGE = {
  body: doc("Rude words"),
  conversationId: 5,
  createdAt: new Date("2026-01-02T00:00:00Z"),
  editedAt: null,
  id: 60,
  senderId: 2,
  senderName: "Ben",
  text: "Rude words",
  version: 1,
};

const capture = async (
  options: WorldOptions = {},
  message: object = MESSAGE,
) => {
  const world = createWorld({
    tables: [
      [chats_messages, [message]],
      [
        chats_files,
        [{ fileId: 77, id: 9, mimeType: "image/png", name: "a.png", size: 12 }],
      ],
    ],
    ...options,
  });

  return await chatsMessageReportTarget.capture(world.c, {
    locale: "en",
    targetId: "60",
  });
};

describe("a reported private message", () => {
  it("shows staff that message and nothing around it", async () => {
    const report = await capture();

    expect(report).toMatchObject({
      authors: [{ id: 2, name: "Ben" }],
      scope: null,
      title: null,
      url: null,
    });
    expect(report?.fields).toEqual([
      { kind: "richText", label: null, name: "message", value: MESSAGE.body },
      {
        kind: "file",
        label: null,
        name: "files",
        value: [
          { id: 9, mimeType: "image/png", name: "a.png", size: 12, url: null },
        ],
      },
    ]);
    // Not even which conversation it was.
    expect(JSON.stringify(report)).not.toContain("conversation");
  });

  it("cannot be reported by its author or by who is not in the chat", async () => {
    expect(await capture({}, { ...MESSAGE, senderId: VIEWER.id })).toBeNull();
    expect(await capture({ members: [2, 3] })).toBeNull();
  });

  it("gives staff no action on it, unlike one in the global chat", () => {
    expect(chatsMessageReportTarget.actions).toBeUndefined();
    expect(chatsGlobalMessageReportTarget.actions?.hide?.permission).toBe(
      "can_remove",
    );
  });

  it.each([
    ["60", "60"],
    ["0", null],
    ["060", null],
    ["2147483648", null],
    ["1 or 1=1", null],
  ])("reads the id %s as %s", (value, id) => {
    expect(chatsMessageReportTarget.parseId(value)).toBe(id);
  });
});

describe("a member's data download", () => {
  const download = async () => {
    const world = createWorld({
      tables: [
        [chats_conversations, [{ kind: "group", name: "Trip" }]],
        [chats_members, [{ conversationId: 5, role: "member" }]],
        [chats_messages, [MESSAGE]],
        [
          chats_files,
          [{ fileId: 77, name: "a.png", size: 12, uploaderId: VIEWER.id }],
        ],
        [chats_reactions, [{ emoji: "👍", messageId: 60 }]],
        [chats_scheduled, [{ body: doc("Later"), status: "pending" }]],
      ],
    });
    const data = await chatsPersonalData.export?.({
      c: world.c as never,
      userId: VIEWER.id,
    });

    return data as Record<string, unknown[]>;
  };

  it("has everything they wrote and chose", async () => {
    const data = await download();

    expect(Object.keys(data).sort()).toEqual([
      "conversations",
      "files",
      "globalChatSilences",
      "invitations",
      "messages",
      "messagesTruncated",
      "preferences",
      "reactions",
      "scheduledMessages",
    ]);
    expect(data.messages).toMatchObject([{ body: MESSAGE.body, id: 60 }]);
    expect(data.scheduledMessages).toMatchObject([{ body: doc("Later") }]);
    expect(data.messagesTruncated).toBe(false);
  });

  it("names no other member and no stored file", async () => {
    const data = await download();
    const keys = Object.values(data)
      .filter(Array.isArray)
      .flat()
      .flatMap(row => Object.keys(row as object));

    for (const key of [
      "actorId",
      "fileId",
      "inviterId",
      "ownerId",
      "senderId",
      "userId",
    ]) {
      expect(keys).not.toContain(key);
    }
  });
});

describe("events for other plugins", () => {
  it("cannot carry what a message says", () => {
    for (const { payload } of chatsEventDefinitions) {
      const ids = {
        acceptedById: 1,
        actorId: 1,
        conversationId: 5,
        isRequest: false,
        kind: "group",
        messageId: 60,
        senderId: 2,
        startedById: 1,
      };

      expect(
        payload.parse({ ...ids, body: MESSAGE.body, text: MESSAGE.text }),
      ).not.toHaveProperty("text");
      expect(payload.parse({ ...ids, body: MESSAGE.body })).not.toHaveProperty(
        "body",
      );
    }
  });
});
