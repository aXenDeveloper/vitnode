import type { Context } from "hono";

import { and, asc, eq, gt } from "drizzle-orm";

import { core_users, core_users_secondary_roles } from "@/database/users";
import { runAfterResponse } from "@/lib/after-response";
import { describeError } from "@/lib/error-details";

import { loadActiveSanctions } from "./load";

/** As many as one realtime message may name. */
const PAGE = 500;

/**
 * Closes the open WebSocket connections of those among `userIds` who are
 * suspended now, on every instance. Call it after someone's roles changed: a
 * role they joined may carry a suspension. Server-only.
 */
export const disconnectSuspendedMembers = async (
  c: Context,
  userIds: readonly number[],
): Promise<void> => {
  const sanctions = await loadActiveSanctions(c.get("db"), userIds);
  const suspended = [...sanctions]
    .filter(([, active]) => active.some(({ type }) => type === "suspension"))
    .map(([userId]) => userId);
  for (let start = 0; start < suspended.length; start += PAGE) {
    c.get("realtime").closeUsersConnections(
      suspended.slice(start, start + PAGE),
    );
  }
};

const closeAll = async (c: Context, roleId: number): Promise<void> => {
  const db = c.get("db");
  const pages = [
    async (after: number) =>
      await db
        .select({ id: core_users.id })
        .from(core_users)
        .where(and(eq(core_users.roleId, roleId), gt(core_users.id, after)))
        .orderBy(asc(core_users.id))
        .limit(PAGE),
    async (after: number) =>
      await db
        .select({ id: core_users_secondary_roles.userId })
        .from(core_users_secondary_roles)
        .where(
          and(
            eq(core_users_secondary_roles.roleId, roleId),
            gt(core_users_secondary_roles.userId, after),
          ),
        )
        .orderBy(asc(core_users_secondary_roles.userId))
        .limit(PAGE),
  ];
  for (const loadPage of pages) {
    let after = 0;
    for (;;) {
      // Page by page: each starts after the last member of the one before.
      // react-doctor-disable-next-line react-doctor/async-await-in-loop
      const members = await loadPage(after);
      if (members.length === 0) break;
      // Not everyone in the role is suspended: a root member inherits nothing.
      await disconnectSuspendedMembers(
        c,
        members.map(({ id }) => id),
      );
      if (members.length < PAGE) break;
      after = members[members.length - 1].id;
    }
  }
};

/**
 * Closes the open WebSocket connections of everyone a role's suspension
 * reaches, on every instance, after it committed. Members who also hold a root
 * role are not suspended by it and stay connected. Members are read and closed
 * 500 at a time, after the response, and no member row is written. Requests need
 * no such help: each reads the sanctions itself. Server-only.
 */
export const disconnectRoleMembers = (c: Context, roleId: number): void => {
  runAfterResponse(
    c,
    closeAll(c, roleId).catch(async (error: unknown) => {
      await c
        .get("log")
        ?.error(
          `Could not close the connections of role ${roleId} after its suspension. ${describeError(error)}`,
        );
    }),
  );
};
