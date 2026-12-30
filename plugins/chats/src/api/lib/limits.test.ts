import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { chats_conversations, chats_starts } from "@/database/conversations";
import { createWorld, refusalOf, VIEWER } from "@/tests/world";

import { assertCanOwnGroup, assertCanStart } from "./limits";

const NOW = new Date("2026-03-01T12:00:00Z");
const HOUR = 60 * 60_000;

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
});
afterEach(() => {
  vi.useRealTimers();
});

const createLimited = (
  limits: Record<string, unknown>,
  { hoursAgo = [], used = 0 }: { hoursAgo?: number[]; used?: number } = {},
) =>
  createWorld({
    roles: { viewer: limits },
    tables: [
      [
        chats_starts,
        hoursAgo.map(hours => ({
          createdAt: new Date(NOW.getTime() - hours * HOUR),
        })),
      ],
      // Counted twice: as direct conversations and as groups.
      [chats_conversations, [{ value: used }]],
    ],
  });

describe("assertCanStart", () => {
  const start = async (
    limits: Record<string, unknown>,
    used?: Parameters<typeof createLimited>[1],
    isRequest?: boolean,
  ) => {
    const { c, db } = createLimited(limits, used);

    return await refusalOf(async () => {
      await assertCanStart(c, db, VIEWER, { isRequest });
    });
  };

  it("counts the last 24 hours and says when a start frees up", async () => {
    const limits = { "conversations.new_per_day": 2 };

    expect(await start(limits, { hoursAgo: [20] })).toBeNull();
    expect(await start(limits, { hoursAgo: [20, 5] })).toEqual({
      code: "daily_limit",
      limit: 2,
      retryAt: new Date(NOW.getTime() + 4 * HOUR).toISOString(),
      status: 429,
    });
    // The limit was lowered: the first start that ages out changes nothing yet.
    expect((await start(limits, { hoursAgo: [20, 5, 1] }))?.retryAt).toBe(
      new Date(NOW.getTime() + 19 * HOUR).toISOString(),
    );
  });

  it("gives no time for a limit of zero, since waiting does not help", async () => {
    expect(await start({ "conversations.new_per_day": 0 })).toEqual({
      code: "daily_limit",
      limit: 0,
      status: 429,
    });
  });

  it("has no end for a role without limits", async () => {
    expect(
      await start(
        {
          "conversations.max_active": null,
          "conversations.new_per_day": null,
        },
        { hoursAgo: Array.from({ length: 200 }, () => 1), used: 500 },
      ),
    ).toBeNull();
  });

  it("needs a free active place, which a request takes only once accepted", async () => {
    const limits = { "conversations.max_active": 4 };

    expect((await start(limits, { used: 1 }))?.code).toBeUndefined();
    expect(await start(limits, { used: 2 })).toMatchObject({
      code: "active_limit",
      limit: 4,
    });
    expect(await start(limits, { used: 2 }, true)).toBeNull();
  });

  it("needs the role's grant", async () => {
    expect((await start({ "conversations.start": false }))?.code).toBe(
      "not_allowed",
    );
  });
});

describe("assertCanOwnGroup", () => {
  it.each([
    [{ "groups.max_owned": 3 }, 2, null],
    [{ "groups.max_owned": 3 }, 3, "owned_groups_limit"],
    [{ "groups.create": false }, 0, "not_allowed"],
    // A group is an active conversation too.
    [
      { "conversations.max_active": 4, "groups.max_owned": null },
      2,
      "active_limit",
    ],
  ])("with %o and %i owned answers %s", async (limits, used, code) => {
    const { c, db } = createLimited(limits, { used });

    expect(
      (
        await refusalOf(async () => {
          await assertCanOwnGroup(c, db, VIEWER);
        })
      )?.code ?? null,
    ).toBe(code);
  });
});
