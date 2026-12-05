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
