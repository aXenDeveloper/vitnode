import { eq } from "drizzle-orm";

import { core_notification_events } from "@/database/notifications";

import type { NotificationEventRow } from "./render";
import type { NotificationsDb } from "./shared";

export interface Candidates {
  done: boolean;
  recipientCursor: number;
  userIds: number[];
}

const parseIdList = (value: string): number[] =>
  value === "" ? [] : value.split(",").map(Number);

/** The next slice of an event's recipients, and whether it is the last. */
export const nextCandidates = (
  event: Pick<NotificationEventRow, "recipientCursor">,
  { recipientCount, slice }: { recipientCount: number; slice: string },
): Candidates => {
  const userIds = parseIdList(slice);
  const recipientCursor = event.recipientCursor + userIds.length;

  return {
    done: recipientCursor >= recipientCount,
    recipientCursor,
    userIds,
  };
};

/** Ends an event that can no longer be delivered. */
export const failEvent = async (
  tx: NotificationsDb,
  id: number,
  error: string,
) => {
  await tx
    .update(core_notification_events)
    .set({ completedAt: new Date(), lastError: error, status: "failed" })
    .where(eq(core_notification_events.id, id));
};
