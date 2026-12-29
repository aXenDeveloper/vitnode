import { expect, it } from "vitest";

import { chats_messages } from "@/database/messages";
import { createWorld, VIEWER } from "@/tests/world";

import { announceChangesTask } from "./announce-changes";
import { eraseMember } from "./personal-data-erase";

it("queues news of an erased account with the erasure, for open windows", async () => {
  const world = createWorld({
    tables: [[chats_messages, [{ conversationId: 5, id: 30 }]]],
  });
  await eraseMember(world.c, world.db, VIEWER.id);

  expect(world.c.get("queue").dispatch).toHaveBeenCalledWith(
    announceChangesTask,
    { conversationIds: [5] },
    { tx: world.db },
  );
});

it("has open global chats read the pages again", async () => {
  const world = createWorld({
    kind: "global",
    settings: { globalEnabled: true },
  });
  await announceChangesTask.handler(world.c, { conversationIds: [5] });

  expect(world.rooms).toMatchObject([
    { data: { reload: true, type: "messages" } },
  ]);
});

it("has every member still there read the pages again", async () => {
  const world = createWorld({ kind: "group", members: [1, 2] });
  await announceChangesTask.handler(world.c, { conversationIds: [5] });

  expect(world.sent).toMatchObject([
    { data: { reload: true, type: "messages" }, userId: 1 },
    { data: { reload: true, type: "messages" }, userId: 2 },
  ]);
});
