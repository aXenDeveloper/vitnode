import { ROLE_GRANT_STATUSES } from "@vitnode/api/lib/shared/role-automation";

import { readFirstValue } from "@/lib/table-params";

import type { AdminTableContract } from "./params";

// URL validation runs when the router starts. Keep the table rules independent
// of the API clients, mutations and query options loaded with each screen.

export const CRON_ORDER_BY = ["createdAt", "lastRun", "nextRun"] as const;
export type CronOrderBy = (typeof CRON_ORDER_BY)[number];

export const CRON_TABLE_CONTRACT: AdminTableContract<CronOrderBy> = {
  orderBy: CRON_ORDER_BY,
  search: true,
};

/** The statuses a task can be in - `QUEUE_STATUSES` on `getQueueTasksRoute`. */
export const QUEUE_STATUSES = [
  "pending",
  "processing",
  "completed",
  "failed",
] as const;
export type QueueStatus = (typeof QUEUE_STATUSES)[number];

export const QUEUE_DEFAULT_STATUSES: readonly QueueStatus[] = [
  "failed",
  "pending",
  "processing",
];

export const QUEUE_ORDER_BY = ["createdAt", "availableAt", "status"] as const;
export type QueueOrderBy = (typeof QUEUE_ORDER_BY)[number];

export const QUEUE_TABLE_CONTRACT: AdminTableContract<QueueOrderBy> = {
  defaultStatus: QUEUE_DEFAULT_STATUSES,
  orderBy: QUEUE_ORDER_BY,
  status: QUEUE_STATUSES,
};

export const AI_HISTORY_ORDER_BY = ["createdAt"] as const;
export type AiHistoryOrderBy = (typeof AI_HISTORY_ORDER_BY)[number];

export const AI_HISTORY_TABLE_CONTRACT: AdminTableContract<AiHistoryOrderBy> = {
  orderBy: AI_HISTORY_ORDER_BY,
};

export const AI_HISTORY_ACTOR_TYPES = ["user", "system"] as const;
export type AiHistoryActorType = (typeof AI_HISTORY_ACTOR_TYPES)[number];

export const DEBUG_LOGS_ORDER_BY = ["type", "createdAt", "pluginId"] as const;
export type DebugLogsOrderBy = (typeof DEBUG_LOGS_ORDER_BY)[number];

/** The log table's URL contract: three sortable columns, no search, no filter. */
export const DEBUG_LOGS_TABLE_CONTRACT: AdminTableContract<DebugLogsOrderBy> = {
  orderBy: DEBUG_LOGS_ORDER_BY,
};

export const ACCOUNT_DELETION_STATUSES = [
  "failed",
  "pending",
  "completed",
  "cancelled",
] as const;

export type AccountDeletionStatus = (typeof ACCOUNT_DELETION_STATUSES)[number];

export const ACCOUNT_DELETION_DEFAULT_STATUSES: readonly AccountDeletionStatus[] =
  ["completed", "failed", "pending"];

export type AccountDeletionsOrderBy = "createdAt" | "scheduledAt";

export const ACCOUNT_DELETIONS_TABLE_CONTRACT: AdminTableContract<AccountDeletionsOrderBy> =
  {
    defaultStatus: ACCOUNT_DELETION_DEFAULT_STATUSES,
    orderBy: ["createdAt", "scheduledAt"],
    search: true,
    status: ACCOUNT_DELETION_STATUSES,
  };

/** The columns the temporary roles list sorts by. */
export const ADMIN_ROLE_GRANTS_ORDER_BY = ["expiresAt", "createdAt"] as const;
export type AdminRoleGrantsOrderBy =
  (typeof ADMIN_ROLE_GRANTS_ORDER_BY)[number];

export const ADMIN_ROLE_GRANTS_TABLE_CONTRACT: AdminTableContract<AdminRoleGrantsOrderBy> =
  {
    orderBy: ADMIN_ROLE_GRANTS_ORDER_BY,
    search: true,
    status: ROLE_GRANT_STATUSES,
  };

/** The columns `listRolesAdminRoute` sorts by. */
export const ADMIN_ROLES_ORDER_BY = ["id", "createdAt", "updatedAt"] as const;
export type AdminRolesOrderBy = (typeof ADMIN_ROLES_ORDER_BY)[number];

export const ADMIN_ROLES_TABLE_CONTRACT: AdminTableContract<AdminRolesOrderBy> =
  {
    orderBy: ADMIN_ROLES_ORDER_BY,
    search: true,
  };

/** The columns both staff lists sort by - `staffListAdminQuery`'s enum. */
export const ADMIN_STAFF_ORDER_BY = ["id", "createdAt", "updatedAt"] as const;
export type AdminStaffOrderBy = (typeof ADMIN_STAFF_ORDER_BY)[number];

/** No search box: `staffListAdminQuery` declares no `search` parameter. */
export const ADMIN_STAFF_TABLE_CONTRACT: AdminTableContract<AdminStaffOrderBy> =
  {
    orderBy: ADMIN_STAFF_ORDER_BY,
  };

export const ADMIN_FILES_ORDER_BY = ["name", "size", "createdAt"] as const;
export type AdminFilesOrderBy = (typeof ADMIN_FILES_ORDER_BY)[number];

/** The table's URL contract: three sortable columns and a search box. */
export const ADMIN_FILES_TABLE_CONTRACT: AdminTableContract<AdminFilesOrderBy> =
  {
    orderBy: ADMIN_FILES_ORDER_BY,
    search: true,
  };

/** The columns `listUsersAdminRoute` sorts by. Anything else is a `400`. */
export const ADMIN_USERS_ORDER_BY = ["createdAt", "name"] as const;
export type AdminUsersOrderBy = (typeof ADMIN_USERS_ORDER_BY)[number];

/** Sortable by two columns, searchable, and - uniquely - filtered by role. */
export const ADMIN_USERS_TABLE_CONTRACT: AdminTableContract<AdminUsersOrderBy> =
  {
    orderBy: ADMIN_USERS_ORDER_BY,
    search: true,
  };

export const ADMIN_USER_DELETION_FILTERS = ["pending", "failed"] as const;

export const normalizeAdminRoleFilter = (
  value: null | string | string[] | undefined,
): string | undefined => {
  const ids = [
    ...new Set(
      readFirstValue(value)
        .split(",")
        .map(part => part.trim())
        .filter(part => /^[1-9]\d*$/.test(part)),
    ),
  ].sort((a, b) => Number(a) - Number(b));

  return ids.length > 0 ? ids.join(",") : undefined;
};

/** Keeps the known deletion states, deduplicated and in a stable order. */
export const normalizeAdminDeletionFilter = (
  value: null | string | string[] | undefined,
): string | undefined => {
  const picked = new Set(
    (Array.isArray(value) ? value.join(",") : (value ?? ""))
      .split(",")
      .map(part => part.trim()),
  );
  const states = ADMIN_USER_DELETION_FILTERS.filter(state => picked.has(state));

  return states.length > 0 ? states.join(",") : undefined;
};

/** The bin's sort orders - `CONTENT_TRASH_ORDER_BY` on the list route. */
export const ADMIN_CONTENT_TRASH_ORDER_BY = ["trashedAt", "expiresAt"] as const;
export type AdminContentTrashOrderBy =
  (typeof ADMIN_CONTENT_TRASH_ORDER_BY)[number];

/** Newest first; sorting by expiry reads soonest first. */
export const ADMIN_CONTENT_TRASH_TABLE_CONTRACT: AdminTableContract<AdminContentTrashOrderBy> =
  {
    orderBy: ADMIN_CONTENT_TRASH_ORDER_BY,
    search: true,
  };

/** Relative windows the bin's date and expiry filters offer. */
export const ADMIN_CONTENT_TRASH_WINDOWS = ["24h", "7d", "30d"] as const;
export type AdminContentTrashWindow =
  (typeof ADMIN_CONTENT_TRASH_WINDOWS)[number];

const CONTENT_TYPE_ID = /^[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*)+$/;

/** `?type=forum.topic,blog.post`, kept to well-formed content type ids. */
export const normalizeAdminContentTrashTypes = (
  value: null | string | string[] | undefined,
): string | undefined => {
  const ids = [
    ...new Set(
      (Array.isArray(value) ? value.join(",") : (value ?? ""))
        .split(",")
        .map(part => part.trim())
        .filter(part => CONTENT_TYPE_ID.test(part)),
    ),
  ].sort();

  return ids.length > 0 ? ids.join(",") : undefined;
};

/** One relative window, or nothing. */
export const normalizeAdminContentTrashWindow = (
  value: null | string | string[] | undefined,
): AdminContentTrashWindow | undefined => {
  const picked = readFirstValue(value);

  return (ADMIN_CONTENT_TRASH_WINDOWS as readonly string[]).includes(picked)
    ? (picked as AdminContentTrashWindow)
    : undefined;
};

/** A positive container id, or nothing. */
export const normalizeAdminContentTrashContainer = (
  value: null | string | string[] | undefined,
): string | undefined => {
  const picked = readFirstValue(value);

  return /^[1-9]\d{0,9}$/.test(picked) ? picked : undefined;
};
