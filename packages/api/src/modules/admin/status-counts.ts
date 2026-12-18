import { and, eq, sql, type SQL } from "drizzle-orm";

import { core_queue } from "@/database/queue";

export const countWhere = (...conditions: [SQL, ...SQL[]]) =>
  sql`count(*) filter (where ${and(...conditions)})`.mapWith(Number);

export const activeQueueCounts = {
  pending: countWhere(eq(core_queue.status, "pending")),
  processing: countWhere(eq(core_queue.status, "processing")),
};
