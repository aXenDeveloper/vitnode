import { describe, expect, it } from "vitest";

import { chats_starts } from "@/database/conversations";
import {
  createWorld,
  refusalOf,
  VIEWER,
  type WorldOptions,
} from "@/tests/world";

import { endPendingRequest } from "./block-changes";
import { closeDirect, reopenDirect } from "./direct";

const DAY = 24 * 60 * 60_000;
const later = new Date(Date.now() + 5 * DAY);
const ASKS: WorldOptions = { preferences: { 2: { audience: "following" } } };

describe("a message request", () => {
  it("keeps its expiry date when its sender takes it back", async () => {
    const { c, writes } = createWorld({
      conversation: { requestExpiresAt: later, status: "declined" },
    });
    await closeDirect(c, VIEWER, 5);

    expect(writes).toEqual([
      {
        kind: "update",
        table: "chats_conversations",
        values: { closedById: VIEWER.id },
      },
    ]);
  });

  it.each(["request", "declined"] as const)(
    "cannot be sent again before that date (%s)",
    async status => {
      const { c, writes } = createWorld({
        ...ASKS,
        conversation: {
          closedById: VIEWER.id,
          requestExpiresAt: later,
          status,
        },
      });

      expect(
        await refusalOf(async () => await reopenDirect(c, VIEWER, 5)),
      ).toEqual({
        code: "request_withdrawn",
        retryAt: later.toISOString(),
        status: 409,
      });
      expect(writes).toEqual([]);
    },
  );

  it("counts as one more start when it is sent again after that date", async () => {
    const { c, writes } = createWorld({
      ...ASKS,
      conversation: {
        closedById: VIEWER.id,
        requestExpiresAt: new Date(Date.now() - DAY),
        status: "declined",
      },
    });

    expect((await reopenDirect(c, VIEWER, 5)).change).toBe("requested");
    expect(writes).toContainEqual(
      expect.objectContaining({
        kind: "insert",
        table: "chats_starts",
        values: expect.objectContaining({ userId: VIEWER.id }) as object,
      }),
    );
    expect(writes).toContainEqual(
      expect.objectContaining({
        table: "chats_conversations",
        values: expect.objectContaining({
          closedById: null,
          status: "request",
        }) as object,
      }),
    );
  });

  it("uses up the daily limit when it is sent again", async () => {
    const { c } = createWorld({
      ...ASKS,
      conversation: {
        requestExpiresAt: new Date(Date.now() - DAY),
        status: "request",
      },
      roles: { viewer: { "conversations.new_per_day": 1 } },
      tables: [[chats_starts, [{ createdAt: new Date() }]]],
    });

    expect(
      await refusalOf(async () => await reopenDirect(c, VIEWER, 5)),
    ).toMatchObject({ code: "daily_limit" });
  });

  it("can be answered by the other side after it was taken back", async () => {
    const { c } = createWorld({
      ...ASKS,
      conversation: {
        closedById: 2,
        initiatorId: 2,
        requestExpiresAt: later,
        status: "request",
      },
    });

    expect((await reopenDirect(c, VIEWER, 5)).change).toBe("opened");
  });

  it("does not tell its sender about a block by an earlier end", async () => {
    const { c, variables, writes } = createWorld();
    variables.notifications = { remove: async () => Promise.resolve() };
    await endPendingRequest(c, 2, VIEWER.id);

    const [write] = writes.filter(
      ({ table }) => table === "chats_conversations",
    );
    expect(Object.keys(write.values)).not.toContain("requestExpiresAt");
    expect(Object.keys(write.values)).not.toContain("version");
  });
});
