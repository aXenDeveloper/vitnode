import { expect, it } from "vitest";

import { chats_messages } from "@/database/messages";
import { createWorld } from "@/tests/world";

import { loadChanges } from "./history";
import { deleteOldMessages } from "./retention";

it.each([
  ["that old messages went", [], undefined],
  ["to read again when an older one was skipped", [{ id: 5 }], true],
])(
  "tells every member's open windows %s, once each",
  async (_, skipped, reload) => {
    const world = createWorld({
      tables: [
        [
          chats_messages,
          fields =>
            "sequence" in (fields ?? {})
              ? [
                  { conversationId: 5, id: 2, sequence: 2 },
                  { conversationId: 5, id: 3, sequence: 3 },
                ]
              : skipped,
        ],
      ],
    });

    expect(await deleteOldMessages(world.c, ["direct"], new Date())).toBe(2);
    expect(
      world.sent.map(({ data, userId }) => [
        userId,
        data.type,
        (data as { reload?: true }).reload,
      ]),
    ).toEqual([
      [1, "messages", reload],
      [2, "messages", reload],
    ]);
  },
);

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
