import { expect, it, vi } from "vitest";

import {
  core_notification_receipts,
  core_notification_user_state,
  core_notifications,
} from "@/database/notifications";
import { createMemoryDb } from "@/tests/memory-db";

import type { NotificationsContext } from "./shared";

import { detachNotificationEvents } from "./inbox";

it("revises each affected inbox once, counting only removed unread items, and is safe to retry", async () => {
  const items = [1, 2, 3, 4].map(id => ({
    id,
    userId: 7,
    activitySeq: 3,
    readSeq: id === 2 ? 3 : 0,
    archivedAt: id === 3 ? new Date() : null,
  }));
  const memory = createMemoryDb([
    [core_notifications, items],
    [
      core_notification_receipts,
      [
        ...items.map(item => ({
          userId: 7,
          eventId: item.id,
          notificationId: item.id,
          seq: 1,
        })),
        { userId: 8, eventId: 1, notificationId: null, seq: null },
      ],
    ],
    [
      core_notification_user_state,
      [
        { userId: 7, revision: 6, unreadCount: 2 },
        { userId: 8, revision: 2, unreadCount: 0 },
      ],
    ],
  ]);
  // No receipts remain for any of the four groups.
  const latest = vi.fn(() => ({
    from: () => ({
      innerJoin: () => ({ where: () => ({ orderBy: () => [] }) }),
    }),
  }));
  const sendToUsers = vi.fn();
  const db = {
    ...memory.db,
    transaction: async (run: (tx: unknown) => Promise<unknown>) =>
      await memory.db.transaction(
        async tx => await run({ ...(tx as object), selectDistinctOn: latest }),
      ),
  };
  const c = {
    get: (key: string) => (key === "db" ? db : { sendToUsers }),
  } as unknown as NotificationsContext;
  const detach = async () => await detachNotificationEvents(c, [1, 2, 3, 4]);
  expect(await detach()).toEqual({ removed: 4, updated: 0 });
  expect(await detach()).toEqual({ removed: 0, updated: 0 });
  expect(memory.rows(core_notification_receipts)).toHaveLength(0);
  expect(memory.rows(core_notification_user_state)).toMatchObject([
    { userId: 7, revision: 7, unreadCount: 0 },
    { userId: 8, revision: 2, unreadCount: 0 },
  ]);
  expect(latest).toHaveBeenCalledTimes(1);
  expect(sendToUsers).toHaveBeenCalledExactlyOnceWith(expect.anything(), [
    { userId: 7, data: { reason: "removed", revision: 7, unread: 0 } },
  ]);
});
