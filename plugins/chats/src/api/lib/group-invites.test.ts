import { core_role_settings } from "@vitnode/api/database/role-settings";
import { core_users } from "@vitnode/api/database/users";
import { describe, expect, it } from "vitest";

import { zodChatsSettings } from "@/contract/settings";
import { chats_invites, chats_members } from "@/database/conversations";
import { roleSettings } from "@/role-settings";
import { createWorld, VIEWER } from "@/tests/world";

import { inviteMembers } from "./group-invites";

const settings = { ...zodChatsSettings.parse({}), revision: 3 };
const DAY = 24 * 60 * 60_000;

const CLOSED_ROLE = 30;

/** `known` are invitations of this group, `shut` members whose role has no chats, `today` how many the inviter sent in 24 hours. */
const invite = async (
  userIds: number[],
  {
    known = [],
    shut = [],
    today = 0,
  }: { known?: object[]; shut?: number[]; today?: number } = {},
) => {
  const { c, db, reads, writes } = createWorld({
    kind: "group",
    tables: [
      [chats_members, []],
      [
        core_users,
        [2, 3, 4].map(id => ({
          id,
          roleId: shut.includes(id) ? CLOSED_ROLE : 21,
          secondaryRoleId: null,
        })),
      ],
      [
        core_role_settings,
        [
          {
            key: roleSettings.access.use.key,
            roleId: CLOSED_ROLE,
            value: false,
          },
        ],
      ],
      [
        chats_invites,
        fields => (fields && "value" in fields ? [{ value: today }] : known),
      ],
    ],
  });
  const { refused } = await inviteMembers(c, db, {
    conversation: { id: 5 },
    inviter: VIEWER,
    settings,
    userIds,
  });

  return {
    reads: reads.length,
    invitees: writes
      .filter(row => row.kind === "insert" && row.table === "chats_invites")
      .flatMap(row => row.values)
      .map(row => (row as { inviteeId: number }).inviteeId),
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

      expect(await invite([2], { known })).toMatchObject({
        invitees: [],
        refused: [2],
      });
    },
  );

  it("stops at the inviter's daily number", async () => {
    expect((await invite([2, 3, 4], { today: 99 })).invitees).toEqual([2]);
    expect(await invite([2, 3], { today: 100 })).toMatchObject({
      invitees: [],
      refused: [2, 3],
    });
  });

  it("refuses members whose role has no chats, in one batch with the others", async () => {
    const { invitees } = await invite([2, 3, 4, 99], { shut: [3] });

    expect(invitees).toEqual([2, 4]);
  });

  it("reads as often for many members as for one", async () => {
    const one = await invite([2]);

    expect((await invite([2, 3, 4])).reads).toBe(one.reads);
  });
});
