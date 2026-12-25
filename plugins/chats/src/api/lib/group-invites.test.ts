import { describe, expect, it } from "vitest";

import { zodChatsSettings } from "@/contract/settings";
import { chats_invites, chats_members } from "@/database/conversations";
import { createWorld, VIEWER } from "@/tests/world";

import { inviteMembers } from "./group-invites";

const settings = { ...zodChatsSettings.parse({}), revision: 3 };
const DAY = 24 * 60 * 60_000;

/** `known` are invitations of this group, `today` how many the inviter sent in 24 hours. */
const invite = async (
  userIds: number[],
  { known = [], today = 0 }: { known?: object[]; today?: number } = {},
) => {
  const { c, db, writes } = createWorld({
    kind: "group",
    tables: [
      [chats_members, []],
      [
        chats_invites,
        fields => (fields && "value" in fields ? [{ value: today }] : known),
      ],
    ],
    users: [VIEWER.id, 2, 3, 4],
  });
  const { refused } = await inviteMembers(c, db, {
    conversation: { id: 5 },
    inviter: VIEWER,
    settings,
    userIds,
  });

  return {
    asked: writes
      .filter(row => row.kind === "insert" && row.table === "chats_invites")
      .flatMap(row => row.values).length,
    refused,
  };
};

describe("inviteMembers", () => {
  it.each(["cancelled", "declined"])(
    "does not ask again right after an invitation was %s",
    async status => {
      const known = [
        { expiresAt: new Date(Date.now() + DAY), id: 9, inviteeId: 2, status },
      ];

      expect(await invite([2], { known })).toEqual({ asked: 0, refused: [2] });
    },
  );

  it("stops at the inviter's daily number", async () => {
    expect((await invite([2, 3, 4], { today: 99 })).asked).toBe(1);
    expect(await invite([2, 3], { today: 100 })).toEqual({
      asked: 0,
      refused: [2, 3],
    });
  });
});
