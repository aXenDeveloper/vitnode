import { describe, expect, it } from "vitest";

import { chats_conversations, chats_invites } from "@/database/conversations";
import { createWorld } from "@/tests/world";

import { purgeConversation } from "./purge";

const purge = async (invites: object[]) => {
  const world = createWorld({
    kind: "group",
    tables: [
      [chats_conversations, [{ avatarFileId: 9 }]],
      [chats_invites, invites],
    ],
  });
  expect(await purgeConversation(world.c, 5)).toBe(true);

  return world.writes.map(({ kind, table, values }) => ({
    kind,
    table,
    values,
  }));
};

describe("removing a deleted group", () => {
  it("removes its row when no invitation from it counts any more", async () => {
    expect((await purge([])).at(-1)).toMatchObject({
      kind: "delete",
      table: "chats_conversations",
    });
  });

  it("keeps an empty row while its invitations count, with nothing about the group", async () => {
    const writes = await purge([{ id: 1 }]);

    expect(writes.slice(-2)).toMatchObject([
      { kind: "delete", table: "chats_members" },
      {
        kind: "update",
        table: "chats_conversations",
        values: { avatarFileId: null, description: null, name: null },
      },
    ]);
  });
});
