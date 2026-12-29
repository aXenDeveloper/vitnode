import type { DemoSql } from "../types";

/**
 * Dates the reactions, and the "your post got reactions" notifications,
 * grouped per post, from its first reaction to its last.
 */
export const backdateReactions = async (
  sql: DemoSql,
  pluginId: string,
  reactions: readonly {
    at: string;
    id: number;
    type: string;
    userId: number;
  }[],
): Promise<void> => {
  const groups = new Map<string, { first: string; last: string }>();
  for (const reaction of reactions) {
    const targetId = String(reaction.id);
    await sql(
      `update core_reactions_entries set "createdAt" = $1::timestamp where "pluginId" = $2 and "targetType" = $3 and "targetId" = $4 and "userId" = $5`,
      [reaction.at, pluginId, reaction.type, targetId, reaction.userId],
    );
    const key = `${pluginId}:${reaction.type}:${targetId}`;
    const group = groups.get(key);
    groups.set(key, {
      first: !group || reaction.at < group.first ? reaction.at : group.first,
      last: !group || reaction.at > group.last ? reaction.at : group.last,
    });
  }
  for (const [groupKey, { first, last }] of groups) {
    await sql(
      `update core_notifications set "createdAt" = $1::timestamp, "lastActivityAt" = $2::timestamp where type = 'core.reaction_received' and "groupKey" = $3`,
      [first, last, groupKey],
    );
  }
};

/**
 * Dates the follows. A member follows an item from their first post in it, or
 * when they chose to, whichever came first.
 */
export const backdateFollows = async (
  sql: DemoSql,
  contentTypeId: string,
  follows: readonly { at: string; itemId: number; userId: number }[],
): Promise<void> => {
  const earliest = new Map<string, (typeof follows)[number]>();
  for (const follow of follows) {
    const key = `${String(follow.itemId)}:${String(follow.userId)}`;
    const known = earliest.get(key);
    if (!known || follow.at < known.at) earliest.set(key, follow);
  }
  for (const follow of earliest.values()) {
    await sql(
      `update core_content_follows set "followedAt" = $1::timestamp, "updatedAt" = $1::timestamp where "contentTypeId" = $2 and "itemId" = $3 and "userId" = $4`,
      [follow.at, contentTypeId, String(follow.itemId), follow.userId],
    );
  }
};

/** Dates the reports, and each report's events, to when they were filed. */
export const backdateReports = async (
  sql: DemoSql,
  { pluginId, targetType }: { pluginId: string; targetType: string },
  reports: readonly { at: string; targetId: number; userId: number }[],
): Promise<void> => {
  for (const report of reports) {
    const rows = await sql(
      `update core_moderation_reports set "createdAt" = $1::timestamp, "updatedAt" = $1::timestamp where "pluginId" = $2 and "targetType" = $3 and "targetId" = $4 and "reporterId" = $5 returning id`,
      [report.at, pluginId, targetType, String(report.targetId), report.userId],
    );
    for (const row of rows) {
      await sql(
        `update core_moderation_report_events set "createdAt" = $1::timestamp where "reportId" = $2`,
        [report.at, Number(row.id)],
      );
    }
  }
};

/**
 * Dates a post's approval queue entries to the post (`at`) and its edits to
 * `editedAt`. Decided ones count as decided at the same moment.
 */
const backdateSubmissions = async (
  sql: DemoSql,
  contentTypeId: string,
  itemId: number,
  at: string,
  editedAt: string,
): Promise<void> => {
  for (const [kind, when] of [
    ["create", at],
    ["edit", editedAt],
  ] as const) {
    await sql(
      `update core_content_submissions set "createdAt" = $1::timestamp, "updatedAt" = $1::timestamp, "decidedAt" = case when "decidedAt" is null then null else $1::timestamp end where "contentTypeId" = $2 and "itemId" = $3 and kind = $4`,
      [when, contentTypeId, String(itemId), kind],
    );
  }
};

/**
 * Dates what a post and its edits left behind: approval queue entries, the
 * edits' revisions, the search entry, mentions and notifications about it.
 */
export const backdatePostRecords = async (
  sql: DemoSql,
  type: string,
  post: { at: string; edits: readonly string[]; id: number },
): Promise<void> => {
  const itemId = String(post.id);
  const updatedAt = post.edits.at(-1) ?? post.at;
  await backdateSubmissions(sql, type, post.id, post.at, updatedAt);
  const updates = await sql(
    `select id from core_content_revisions where "contentTypeId" = $1 and "itemId" = $2 and operation = 'update' order by id`,
    [type, itemId],
  );
  for (const [index, row] of updates.entries()) {
    await sql(
      `update core_content_revisions set "createdAt" = $1::timestamp where id = $2`,
      [post.edits[index] ?? updatedAt, Number(row.id)],
    );
  }
  await sql(
    `update core_search_index set "createdAt" = $1::timestamp, "updatedAt" = $2::timestamp, "indexedAt" = $2::timestamp where "itemType" = $3 and "itemId" = $4`,
    [post.at, updatedAt, type, itemId],
  );
  await sql(
    `update core_mentions set "createdAt" = $1::timestamp where "targetType" = $2 and "targetId" = $3`,
    [post.at, type, itemId],
  );
  await sql(
    `update core_notifications set "createdAt" = $1::timestamp, "lastActivityAt" = $1::timestamp where "subjectType" = $2 and "subjectId" = $3`,
    [post.at, type, itemId],
  );
};

/**
 * Deleted posts keep their slugs for redirects, which would stop the next
 * demo run from posting the same titles. Removes the slug history of the
 * demo's own posts in `ids` whose row in `table` is gone.
 */
export const deleteSlugHistory = async (
  sql: DemoSql,
  contentTypeId: string,
  table: string,
  ids: readonly number[],
): Promise<void> => {
  if (ids.length === 0) return;
  await sql(
    `delete from core_content_slug_history h where h."contentTypeId" = $1 and h."itemId" = any($2::text[]) and not exists (select 1 from ${table} t where t.id::text = h."itemId")`,
    [contentTypeId, `{${ids.map(String).join(",")}}`],
  );
};

/** Dates a notification, found by its idempotency key, to when it was sent. */
export const backdateNotification = async (
  sql: DemoSql,
  type: string,
  idempotencyKey: string,
  at: string,
): Promise<void> => {
  const events = await sql(
    `update core_notification_events set "createdAt" = $1::timestamp where type = $2 and "idempotencyKey" = $3 returning id`,
    [at, type, idempotencyKey],
  );
  for (const event of events) {
    await sql(
      `update core_notifications set "createdAt" = $1::timestamp, "lastActivityAt" = $1::timestamp where "latestEventId" = $2`,
      [at, Number(event.id)],
    );
    await sql(
      `update core_notification_receipts set "createdAt" = $1::timestamp where "eventId" = $2`,
      [at, Number(event.id)],
    );
  }
};

/**
 * Dates the warnings to when staff issued them: the warning (its expiry moves
 * with it), its audit entry, the member's notification, and the report it
 * resolved, if any.
 */
export const backdateWarnings = async (
  sql: DemoSql,
  warnings: readonly { at: string; id: number }[],
): Promise<void> => {
  for (const warning of warnings) {
    const rows = await sql(
      `update core_moderation_warnings set "issuedAt" = $1::timestamp, "expiresAt" = $1::timestamp + ("expiresAt" - "issuedAt") where id = $2 returning "reportId"`,
      [warning.at, warning.id],
    );
    await sql(
      `update core_audit_logs set "createdAt" = $1::timestamp where action = 'warning.issued' and metadata->>'warningId' = $2`,
      [warning.at, String(warning.id)],
    );
    await backdateNotification(
      sql,
      "core.warning_issued",
      `warning:${String(warning.id)}`,
      warning.at,
    );
    const reportId = rows[0]?.reportId;
    if (typeof reportId !== "number") continue;
    await sql(
      `update core_moderation_report_events set "createdAt" = $1::timestamp where "reportId" = $2 and data->>'warningId' = $3`,
      [warning.at, reportId, String(warning.id)],
    );
    await sql(
      `update core_moderation_reports set "resolvedAt" = $1::timestamp, "updatedAt" = $1::timestamp where id = $2 and "resolvedAt" is not null`,
      [warning.at, reportId],
    );
  }
};
