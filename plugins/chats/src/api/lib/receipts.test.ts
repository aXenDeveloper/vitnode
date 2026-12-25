import { describe, expect, it } from "vitest";

import { chats_members } from "@/database/conversations";
import { chats_messages } from "@/database/messages";
import { createWorld, VIEWER, type WorldOptions } from "@/tests/world";

import { acknowledge, loadReceipts } from "./receipts";

const MEMBERS = [1, 2, 3].map(userId => ({
  conversationId: 5,
  deliveredSequence: 38,
  id: 100 + userId,
  lastDeliveredSequence: 10,
  lastReadSequence: 10,
  markedUnread: false,
  readSequence: 40,
  role: "member",
  state: "active",
  userId,
}));

/** A conversation of three where everyone is at 40, and the newest visible message is 30. */
const createReadWorld = (options: WorldOptions = {}) => {
  const kind = options.kind ?? "group";
  const members = kind === "direct" ? MEMBERS.slice(0, 2) : MEMBERS;

  return createWorld({
    kind,
    settings: { globalEnabled: true },
    tables: [
      [
        chats_members,
        fields => {
          if (!fields) return [MEMBERS[0]];

          return "readSequence" in fields
            ? members.filter(row => row.userId !== VIEWER.id)
            : members;
        },
      ],
      [chats_messages, [{ sequence: 30 }]],
    ],
    ...options,
  });
};

const CASES: [string, WorldOptions, number[]][] = [
  ["everyone shares them", {}, [2, 3]],
  ["one does not", { preferences: { 2: { shareReceipts: false } } }, [3]],
  ["the viewer does not", { preferences: { 1: { shareReceipts: false } } }, []],
  ["one is blocked", { blocks: [{ level: "block", other: 1, owner: 2 }] }, [3]],
  // Both ways, so receipts that stop on one side only never give it away.
  [
    "one ignores the viewer",
    { blocks: [{ level: "ignore", other: 1, owner: 2 }] },
    [3],
  ],
  ["it is the global chat", { kind: "global" }, []],
  [
    "a request was not accepted",
    { conversation: { status: "request" }, kind: "direct" },
    [],
  ],
  [
    "the viewer declined it",
    { conversation: { initiatorId: 2, status: "declined" }, kind: "direct" },
    [],
  ],
];

describe("loadReceipts", () => {
  it.each(CASES)("when %s", async (_, options, expected) => {
    const world = createReadWorld(options);
    const receipts = await loadReceipts(world.db, await world.access());

    expect(receipts.map(receipt => receipt.userId)).toEqual(expected);
    // Reading implies that it arrived.
    for (const receipt of receipts) expect(receipt.deliveredSequence).toBe(40);
  });
});

describe("acknowledge", () => {
  const read = async (options: WorldOptions = {}, readSequence = 999) => {
    const world = createReadWorld(options);
    await acknowledge(world.c, world.db, await world.access(), {
      readSequence,
    });

    return world;
  };

  it.each(CASES)(
    "tells the same people when %s",
    async (_, options, expected) => {
      const { sent } = await read(options);
      const told = sent
        .filter(item => item.data.type === "receipt")
        .map(item => item.userId)
        .filter(id => id !== VIEWER.id);

      expect(told).toEqual(expected);
    },
  );

  it("sends nothing about reading into the global chat", async () => {
    const { rooms, sent } = await read({ kind: "global" });

    expect(rooms).toEqual([]);
    // Their own other tabs, for the badge.
    expect(sent.map(item => [item.userId, item.data.type])).toEqual([
      [VIEWER.id, "conversation"],
    ]);
  });

  it("does not move back", async () => {
    const world = await read({
      tables: [
        [chats_members, [MEMBERS[0]]],
        [chats_messages, [{ sequence: 9 }]],
      ],
    });

    expect(world.writes).toEqual([]);
    expect(world.sent).toEqual([]);
  });
});
