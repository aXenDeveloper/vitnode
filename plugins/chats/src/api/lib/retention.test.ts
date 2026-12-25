import { expect, it } from "vitest";

import { chats_messages } from "@/database/messages";
import { createWorld } from "@/tests/world";

import { loadChanges } from "./history";
import { deleteOldMessages } from "./retention";

it("tells every member's open windows that old messages went, once each", async () => {
  const world = createWorld({
    tables: [
      [
        chats_messages,
        [
          { conversationId: 5, id: 1 },
          { conversationId: 5, id: 2 },
        ],
      ],
    ],
  });

  expect(await deleteOldMessages(world.c, ["direct"], new Date())).toBe(2);
  expect(world.sent.map(({ data, userId }) => [userId, data.type])).toEqual([
    [1, "messages"],
    [2, "messages"],
  ]);
});

it.each([
  ["the oldest message left", [{ sequence: 12 }], 12],
  ["past the last one when none is left", [], 41],
])("says what is still kept: %s", async (_, left, keptFrom) => {
  const world = createWorld({
    tables: [
      [
        chats_messages,
        fields => (Object.keys(fields ?? {}).join() === "sequence" ? left : []),
      ],
    ],
  });

  expect(
    await loadChanges(world.db, await world.access(), {
      from: 1,
      since: 90,
      to: 40,
    }),
  ).toMatchObject({ keptFrom, reset: false });
});
