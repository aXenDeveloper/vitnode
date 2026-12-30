import { describe, expect, it } from "vitest";

import { chats_messages, chats_reactions } from "@/database/messages";
import { createWorld, doc, type WorldOptions } from "@/tests/world";

import type { MessageRow } from "./message-row";

import { editableUntilOf, toMessages } from "./serialize-messages";

const NOW = new Date();
const row = (id: number, senderId: number, rest: Partial<MessageRow> = {}) =>
  ({
    body: doc(`From ${senderId}`),
    clientId: `client-${id}`,
    context: null,
    conversationId: 5,
    createdAt: NOW,
    deletedAt: null,
    editedAt: null,
    id,
    isForwarded: false,
    mentionsAll: false,
    replyToId: null,
    senderId,
    sequence: id,
    system: null,
    version: 1,
    ...rest,
  }) as unknown as MessageRow;

const read = async (
  rows: MessageRow[],
  { replyTo, ...options }: { replyTo?: MessageRow } & WorldOptions = {},
) => {
  const world = createWorld({
    blocks: [
      { level: "block", other: 1, owner: 2 },
      { level: "ignore", other: 3, owner: 1 },
    ],
    kind: "group",
    members: [1, 2, 3, 4],
    tables: [
      [
        chats_reactions,
        [1, 2, 4].map(userId => ({ emoji: "👍", messageId: 61, userId })),
      ],
      [chats_messages, replyTo ? [replyTo] : []],
    ],
    ...options,
  });

  return (await toMessages(world.c, world.db, await world.access(), rows))
    .messages;
};

describe("toMessages", () => {
  it("leaves a blocked member's messages and reactions out of a group", async () => {
    const messages = await read([row(60, 2), row(61, 4), row(62, 3)]);

    expect(messages.map(message => message.id)).toEqual([61, 62]);
    expect(messages[0].reactions).toEqual([
      { count: 2, emoji: "👍", mine: true },
    ]);
    expect(messages.map(message => message.isIgnored)).toEqual([false, true]);
  });

  it("keeps the history two members share when one blocks the other", async () => {
    const messages = await read([row(61, 2)], {
      kind: "direct",
      members: [1, 2],
    });

    expect(messages).toHaveLength(1);
    expect(messages[0].reactions[0].count).toBe(3);
  });

  it("gives a deleted message nothing but its place", async () => {
    const [message] = await read([
      row(61, 4, { body: null, deletedAt: NOW, editedAt: NOW, replyToId: 50 }),
    ]);

    expect(message).toMatchObject({
      body: null,
      editedAt: null,
      files: [],
      isDeleted: true,
      reactions: [],
      replyTo: null,
    });
  });

  it("quotes neither a gone message nor one of an ignored member", async () => {
    const reply = [row(61, 4, { replyToId: 50 })];
    const quoteOf = async (replyTo?: MessageRow) =>
      (await read(reply, { replyTo }))[0].replyTo;

    expect(await quoteOf()).toEqual({ state: "unavailable" });
    expect(await quoteOf(row(50, 3))).toEqual({ state: "unavailable" });
    expect(await quoteOf(row(50, 4))).toMatchObject({
      preview: "From 4",
      state: "available",
    });
  });

  it("tells only its sender the id their browser gave it", async () => {
    const messages = await read([row(61, 4), row(62, 1)]);

    expect(messages.map(message => message.clientId)).toEqual([
      null,
      "client-62",
    ]);
  });
});

describe("editableUntilOf", () => {
  it.each<[string, Partial<MessageRow>, null | number, boolean]>([
    ["their own", {}, 15, true],
    ["somebody else's", { senderId: 2 }, 15, false],
    ["a forwarded one", { isForwarded: true }, 15, false],
    ["a deleted one", { deletedAt: NOW }, 15, false],
    ["when editing is off", {}, 0, false],
  ])("for %s", (_, rest, minutes, isEditable) => {
    expect(editableUntilOf(row(61, 1, rest), 1, minutes) !== null).toBe(
      isEditable,
    );
  });
});
