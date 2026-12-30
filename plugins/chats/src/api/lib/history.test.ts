import { expect, it } from "vitest";

import { chats_messages } from "@/database/messages";
import { createWorld, doc, refusalOf, VIEWER } from "@/tests/world";

import { loadChanges } from "./history";
import { deleteMessage, editMessage } from "./message-changes";

const own = {
  body: doc("Our secret"),
  context: null,
  conversationId: 5,
  createdAt: new Date(),
  deletedAt: null,
  id: 30,
  isForwarded: false,
  mutation: 80,
  replyToId: null,
  senderId: VIEWER.id,
  sequence: 30,
  system: null,
  version: 1,
};

/** A group with a blocked member who wrote this many messages in the range asked for. */
const changesWith = async (blocked: number) => {
  const world = createWorld({
    blocks: [{ level: "block", other: 2, owner: VIEWER.id }],
    kind: "group",
    tables: [
      [
        chats_messages,
        fields =>
          Object.keys(fields ?? {}).join() === "id"
            ? Array.from({ length: blocked }, (_, id) => ({ id: 100 + id }))
            : [],
      ],
    ],
  });

  return await loadChanges(world.db, await world.access(), {
    from: 1,
    since: 90,
    to: 5000,
  });
};

it("names every message a block hides, not only the newest", async () => {
  const { removedIds, reset } = await changesWith(900);

  expect(reset).toBe(false);
  expect(removedIds).toHaveLength(900);
});

it("has the pages read again rather than leave some of them out", async () => {
  expect(await changesWith(1001)).toMatchObject({
    removedIds: [],
    reset: true,
  });
});

it.each(["edit", "delete"])(
  "marks the replies to a message as changed too: %s",
  async action => {
    const world = createWorld({ tables: [[chats_messages, [own]]] });
    const ref = { conversationId: 5, messageId: 30 };
    const refusal = await refusalOf(async () => {
      await (action === "edit"
        ? editMessage(world.c, VIEWER, ref, { body: doc("New"), version: 1 })
        : deleteMessage(world.c, VIEWER, ref, undefined));
    });
    const stamps = world.writes.filter(
      ({ table, values }) =>
        table === "chats_messages" && Object.keys(values).join() === "mutation",
    );

    expect(refusal).toBeNull();
    expect(stamps).toHaveLength(1);
  },
);
