/** Takes back exactly what the history enrichment added. */
import type { DemoPosts, DemoSql } from "../types";
import type { AnalyticsState } from "./state";

import { idList } from "../lib/rows";
import { addDays } from "./calendar";
import { markActiveDays } from "./enrich";
import { BLOG_COMMENT_TYPE, FORUM_COMMENT_TYPE, TOPIC_TYPE } from "./posts";

/** Tables that keep something per record, and the columns naming it. */
const RECORD_TABLES: readonly [table: string, type: string, id: string][] = [
  ["core_analytics_content_views", "contentTypeId", "itemId"],
  ["core_content_activity", "contentTypeId", "itemId"],
  ["core_content_documents", "contentTypeId", "itemId"],
  ["core_content_drafts", "contentTypeId", "itemId"],
  ["core_content_field_locks", "contentTypeId", "itemId"],
  ["core_content_follows", "contentTypeId", "itemId"],
  ["core_content_revisions", "contentTypeId", "itemId"],
  ["core_content_schedules", "contentTypeId", "itemId"],
  ["core_content_slug_history", "contentTypeId", "itemId"],
  ["core_content_submissions", "contentTypeId", "itemId"],
  ["core_content_tags", "contentTypeId", "itemId"],
  ["core_content_views", "contentTypeId", "itemId"],
  ["core_mentions", "targetType", "targetId"],
  ["core_reactions_counts", "targetType", "targetId"],
  ["core_reactions_entries", "targetType", "targetId"],
  ["core_search_index", "itemType", "itemId"],
  ["core_search_popularity", "itemType", "itemId"],
];

const deleteRecords = async (
  sql: DemoSql,
  table: string,
  type: string,
  ids: readonly number[],
): Promise<void> => {
  if (ids.length === 0) return;
  for (const [name, typeColumn, idColumn] of RECORD_TABLES) {
    await sql(
      `delete from ${name} where "${typeColumn}" = $1 and "${idColumn}"::text = any($2::text[])`,
      [type, idList(ids)],
    );
  }
  await sql(`delete from ${table} where id = any($1::int[])`, [idList(ids)]);
};

/**
 * Deletes the showcase's posts, reports and accounts, before the modules
 * delete the forums and articles they are in: one by one over HTTP would take
 * many minutes. Replies a visitor left under a demo topic go with it.
 *
 * @returns Showcase accounts something else points at, such as a follower or
 * an upload. The API has to erase those.
 */
export const cleanupDemoStory = async (
  sql: DemoSql,
  state: AnalyticsState,
): Promise<number[]> => {
  await sql(`delete from core_moderation_reports where id = any($1::int[])`, [
    idList(state.reports),
  ]);
  const replies = await sql(
    `select id from forum_comments where topic = any($1::int[])`,
    [idList(state.topics)],
  );
  await deleteRecords(
    sql,
    "forum_comments",
    FORUM_COMMENT_TYPE,
    replies.map(({ id }) => Number(id)),
  );
  await deleteRecords(sql, "forum_topics", TOPIC_TYPE, state.topics);
  await deleteRecords(
    sql,
    "blog_comments",
    BLOG_COMMENT_TYPE,
    state.comments[BLOG_COMMENT_TYPE] ?? [],
  );

  for (const [userId, packed] of Object.entries(state.memberDays)) {
    const [start = "", digits = ""] = packed.split(":");
    const days = [...digits].flatMap((digit, index) =>
      digit === "1" ? [addDays(start, index)] : [],
    );
    await sql(
      `delete from core_analytics_member_days where "userId" = $1::int and day = any($2::date[])`,
      [Number(userId), idList(days)],
    );
  }

  const kept = await sql(
    `select id from core_users u where id = any($1::int[]) and (exists (select 1 from core_user_follows f where f."followerId" = u.id or f."followingId" = u.id) or exists (select 1 from core_files f where f."userId" = u.id) or exists (select 1 from core_sessions s where s."userId" = u.id))`,
    [idList(state.users)],
  );
  const left = kept.map(({ id }) => Number(id));
  await sql(
    `delete from core_users where id = any($1::int[]) and not (id = any($2::int[]))`,
    [idList(state.users), idList(left)],
  );

  return left;
};

/**
 * Reports the run's own accounts filed on its posts; they would outlive both.
 * Without a reporter: an earlier cleanup erased the account already.
 */
export const cleanupDemoReports = async (
  sql: DemoSql,
  users: readonly number[],
  posts: readonly DemoPosts[],
): Promise<void> => {
  for (const { ids, type } of posts) {
    await sql(
      `delete from core_moderation_reports where ("reporterId" is null or "reporterId" = any($1::int[])) and "targetType" = $2 and "targetId" = any($3::text[])`,
      [idList(users), type, idList(ids)],
    );
  }
};

/**
 * Reactions to posts the modules deleted: the API leaves those of a deleted
 * thread's replies in the database.
 */
export const cleanupDemoReactions = async (
  sql: DemoSql,
  posts: readonly DemoPosts[],
): Promise<void> => {
  for (const { ids, table, type } of posts) {
    for (const reactions of [
      "core_reactions_entries",
      "core_reactions_counts",
    ]) {
      await sql(
        `delete from ${reactions} r where "targetType" = $1 and "targetId" = any($2::text[]) and not exists (select 1 from ${table} p where p.id::text = r."targetId")`,
        [type, idList(ids)],
      );
    }
  }
};

/**
 * Last, once the modules and accounts are gone: the coverage, and the dated
 * views. Those of a deleted record go completely; should a record still
 * exist, only what the run added is taken off again.
 */
export const cleanupDemoFacts = async (
  sql: DemoSql,
  state: AnalyticsState,
): Promise<void> => {
  // Written in the same transaction as the views: without it they never were.
  const covered = await sql(
    `delete from core_analytics_coverage where owner = $1 returning id`,
    [state.coverageOwner],
  );
  for (const [type, records] of Object.entries(state.views)) {
    const ids = idList(Object.keys(records));
    const remaining = await sql(
      `select "itemId" as id from core_content_views where "contentTypeId" = $1 and "itemId" = any($2::text[])`,
      [type, ids],
    );
    const existing = new Set(remaining.map(({ id }) => String(id)));
    await sql(
      `delete from core_analytics_content_views where "contentTypeId" = $1 and "itemId" = any($2::text[]) and not ("itemId" = any($3::text[]))`,
      [type, ids, idList([...existing])],
    );
    if (covered.length === 0) continue;
    for (const [id, packed] of Object.entries(records)) {
      if (!existing.has(id)) continue;
      const [start = "", counts = ""] = packed.split(":");
      for (const [index, views] of counts.split(",").map(Number).entries()) {
        if (views === 0) continue;
        const key = [type, id, addDays(start, index)];
        await sql(
          `delete from core_analytics_content_views where "contentTypeId" = $1 and "itemId" = $2 and day = $3::date and count <= $4::bigint`,
          [...key, views],
        );
        await sql(
          `update core_analytics_content_views set count = count - $4::bigint where "contentTypeId" = $1 and "itemId" = $2 and day = $3::date and count > $4::bigint`,
          [...key, views],
        );
      }
    }
  }
  await markActiveDays(sql, state.timeline);
};

/** Finished covered days whose active members are not counted yet. */
export const waitingDays = async (sql: DemoSql): Promise<number> => {
  const [row] = await sql(
    `select count(*) as n from (select distinct step::date as day from core_analytics_coverage c cross join lateral generate_series(c."startsOn"::timestamp, least(c."endsOn", (now() at time zone 'utc')::date - 1)::timestamp, interval '1 day') step where c.series = 'member_activity') covered left join core_analytics_active_days a using (day) where a.day is null or a."dirtyAt" is not null`,
  );

  return Number(row?.n ?? 0);
};
