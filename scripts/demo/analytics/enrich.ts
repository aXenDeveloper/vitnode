/**
 * Gives a run the history Advanced Analytics reads: the days members came
 * back, views per day, and with `--analytics-showcase` a few hundred more
 * members with threads, comments and reports of their own. Runs in the
 * transaction that backdates the run, after it, so either all of it is there
 * or none. Only ever writes about accounts and records the run made.
 */
import type { DemoAnalyticsFacts, DemoSql, DemoViewedRecord } from "../types";
import type { DemoCalendar, DemoMoment } from "./calendar";
import type { DemoPersona } from "./members";
import type {
  CastMember,
  CommentPage,
  ForumHome,
  ReactionTarget,
  SiteReaction,
  WrittenPost,
} from "./posts";
import type { AnalyticsState } from "./state";
import type { StoryPost, StoryReply, StoryReport, StoryTopic } from "./story";

import { demoStream, type DemoStream } from "../lib/random";
import { idList, insertRows, reserveIds } from "../lib/rows";
import { demoViewCount, setDemoViews } from "../lib/views";
import {
  addDays,
  DAY_MS,
  dayOf,
  daysBetween,
  demoCalendar,
  HOUR_MS,
} from "./calendar";
import { demoMemberCount, planMembers, planVisits } from "./members";
import {
  BLOG_COMMENT_TYPE,
  FORUM_COMMENT_TYPE,
  insertArticleComments,
  insertReactions,
  insertReports,
  insertTopics,
  POST_TYPE,
  TOPIC_TYPE,
} from "./posts";
import {
  addRudeReplies,
  planReactions,
  planReports,
  planTopics,
  STORY,
  storyCast,
} from "./story";
import { spreadViews } from "./views";

/** An account the run created over HTTP, with the days it did something. */
export interface CreatedMember {
  activeDays: ReadonlySet<string>;
  id: number;
  joinedAt: Date;
  name: string;
  /** `null`: keeps to the days it did something, like the spammer. */
  persona: null | DemoPersona;
}

export interface AnalyticsSummary {
  checks: { label: string; ok: boolean; value: string }[];
  coverage: string;
  inserted: string[];
  /** The site's own members the seeded days misrepresent until cleanup. */
  others: number;
  /** What this run leaves out, and why. */
  skipped: string[];
}

const count = (value: number, one: string, many = `${one}s`) =>
  `${String(value)} ${value === 1 ? one : many}`;

export const enrichDemoHistory = async (
  sql: DemoSql,
  {
    days,
    facts,
    members,
    now,
    runId,
    save,
    seed,
    showcase,
    staffId,
    startsAt,
  }: {
    days: number;
    facts: readonly DemoAnalyticsFacts[];
    members: readonly CreatedMember[];
    now: Date;
    runId: string;
    /** Writes the manifest; called before the first row is. */
    save: (state: AnalyticsState) => Promise<void>;
    seed: string;
    showcase: boolean;
    /** The admin who acts as the moderator. */
    staffId: number;
    /** When the community opened. */
    startsAt: Date;
  },
): Promise<AnalyticsSummary> => {
  const stream = demoStream(seed, "analytics");
  const forums = facts.flatMap(fact => fact.forums ?? []);
  const viewed = facts.flatMap(({ viewed: { contentTypeId, records } }) =>
    records.map(record => ({ contentTypeId, ...record })),
  );
  const spotlight = showcase ? viewed.filter(({ readers }) => readers) : [];
  const moments: DemoMoment[] = spotlight.map(({ at }) => ({
    day: dayOf(new Date(at)),
    lift: 0.5,
  }));
  if (showcase && forums.length > 0) {
    moments.push({
      day: dayOf(new Date(now.getTime() - STORY.brewAlong * days * DAY_MS)),
      lift: 0.35,
    });
  }
  const calendar = demoCalendar({
    moments,
    now,
    start: dayOf(startsAt),
    stream: stream.fork("calendar"),
  });

  // Who there is. The people of the run first, then the showcase's.
  const cast = members.map(member => {
    const visits = new Set(member.activeDays);
    if (member.persona) {
      for (const day of planVisits({
        calendar,
        joinedOn: dayOf(member.joinedAt),
        persona: member.persona,
        settled: true,
        stream: stream.fork(`visits/${member.name}`),
      })) {
        visits.add(day);
      }
    }

    return { ...member, persona: member.persona ?? "visitor", visits };
  });
  const planned = showcase
    ? await planShowcaseMembers(sql, { calendar, days, now, stream })
    : [];
  const userIds = await reserveIds(sql, "core_users", planned.length);
  const people = planned.map((person, index) => ({
    ...person,
    id: userIds[index] ?? 0,
    joinedAt: person.signedUpAt,
    visits: new Set(
      planVisits({
        calendar,
        joinedOn: dayOf(person.signedUpAt),
        persona: person.persona,
        stream: stream.fork(`visits/${String(index)}`),
      }),
    ),
  }));

  const story = showcase
    ? await planShowcase(sql, {
        calendar,
        cast: [
          ...cast.filter((_, index) => members[index]?.persona),
          ...people,
        ],
        days,
        hasForums: forums.length > 0,
        now,
        spotlight,
        stream: stream.fork("story"),
        writers: new Set(cast.map(({ id }) => id)),
      })
    : null;
  const topicIds = await reserveIds(
    sql,
    "forum_topics",
    story?.topics.length ?? 0,
  );
  const forumCommentIds = await reserveIds(
    sql,
    "forum_comments",
    story?.topics.reduce((sum, topic) => sum + topic.replies.length, 0) ?? 0,
  );
  const blogCommentIds = await reserveIds(
    sql,
    "blog_comments",
    story?.comments.length ?? 0,
  );
  const reportIds = await reserveIds(
    sql,
    "core_moderation_reports",
    story?.reports.length ?? 0,
  );

  // Views: the totals of what the run made over HTTP, the showcase's threads,
  // and on top of an ordinary day's crowd the ones that were shared around.
  const viewStream = stream.fork("views");
  const totals = planTotals({
    days,
    now,
    spotlight: new Set(spotlight),
    stream: viewStream.fork("totals"),
    topicIds,
    topics: story?.topics ?? [],
    viewed,
  });
  const dated = totals
    .filter(({ views }) => views > 0)
    .map(({ at, contentTypeId, id, shared, until, views }, index) => ({
      contentTypeId,
      id,
      ...spreadViews({
        calendar,
        publishedAt: new Date(at),
        spotlight: shared,
        // By position, not by id: ids differ between two runs.
        stream: viewStream.fork(String(index)),
        total: views,
        until: until === undefined ? undefined : new Date(until),
      }),
    }));

  const everyone = [...cast, ...people];
  const yesterday = addDays(calendar.end, -1);
  const state: AnalyticsState = {
    comments: {
      [BLOG_COMMENT_TYPE]: blogCommentIds,
      [FORUM_COMMENT_TYPE]: forumCommentIds,
    },
    coverageOwner: runId,
    memberDays: Object.fromEntries(
      everyone.flatMap(({ id, visits }) => {
        const packed = packDays(visits);

        return packed ? [[String(id), packed]] : [];
      }),
    ),
    reports: reportIds,
    timeline: { end: yesterday, start: calendar.start },
    topics: topicIds,
    users: userIds,
    version: 1,
    views: Object.fromEntries(
      [...Map.groupBy(dated, ({ contentTypeId }) => contentTypeId)].map(
        ([type, records]) => [
          type,
          Object.fromEntries(
            records.map(({ counts, id, start }) => [
              String(id),
              `${start}:${counts.join(",")}`,
            ]),
          ),
        ],
      ),
    ),
  };
  await save(state);

  const inserted: string[] = [];
  if (people.length > 0) {
    await insertMembers(sql, people, now);
    inserted.push(count(people.length, "showcase member"));
  }
  if (story) {
    inserted.push(
      ...(await insertStory(sql, {
        blogCommentIds,
        forumCommentIds,
        forums,
        reportIds,
        staffId,
        story,
        topicIds,
      })),
    );
  }

  const memberDays = await insertMemberDays(sql, everyone, now);
  inserted.push(count(memberDays, "member day"));

  for (const [type, records] of Map.groupBy(
    totals,
    ({ contentTypeId }) => contentTypeId,
  )) {
    await setDemoViews(sql, type, records);
    // What opening a page over HTTP counted today is part of the total.
    await sql(
      `delete from core_analytics_content_views where "contentTypeId" = $1 and "itemId" = any($2::text[])`,
      [type, idList(records.map(({ id }) => id))],
    );
  }
  const viewRows = dated.flatMap(({ contentTypeId, counts, id, start }) =>
    counts.flatMap((views, age) =>
      views === 0
        ? []
        : [
            {
              contentTypeId,
              count: views,
              day: addDays(start, age),
              itemId: String(id),
            },
          ],
    ),
  );
  await insertRows(
    sql,
    "core_analytics_content_views",
    { contentTypeId: "text", count: "bigint", day: "date", itemId: "text" },
    viewRows,
  );
  const allViews = totals.reduce((sum, { views }) => sum + views, 0);
  if (dated.length > 0) {
    inserted.push(
      `${count(allViews, "dated view")} of ${count(dated.length, "record")}`,
    );
  }

  // Nothing is complete yet when the community opened today.
  const series = [
    ...(everyone.length > 0 ? ["member_activity"] : []),
    ...(dated.length > 0 ? ["content_views"] : []),
  ];
  const covers = calendar.start <= yesterday && series.length > 0;
  if (covers) {
    await insertRows(
      sql,
      "core_analytics_coverage",
      { endsOn: "date", owner: "text", series: "text", startsOn: "date" },
      series.map(name => ({
        endsOn: yesterday,
        owner: runId,
        series: name,
        startsOn: calendar.start,
      })),
    );
  }
  await markActiveDays(sql, state.timeline);
  // Nobody recorded the visits of these members on the days just covered.
  const [others] = covers
    ? await sql(
        `select count(*) as n from core_users where "createdAt" < $1::date and not (id = any($2::int[]))`,
        [calendar.end, idList(everyone.map(({ id }) => id))],
      )
    : [];

  return {
    checks: await checkDemoHistory(sql, state, {
      expectedViews: allViews,
      userIds: everyone.map(({ id }) => id),
    }),
    coverage: covers
      ? `${calendar.start} to ${yesterday} (${series.join(", ")})`
      : "none: there is no finished day yet",
    inserted,
    others: Number(others?.n ?? 0),
    skipped: [
      ...(showcase
        ? []
        : ["showcase members, threads and reports (--analytics-showcase)"]),
      ...(showcase && forums.length === 0
        ? ["showcase threads: the run has no forum"]
        : []),
      ...(showcase && spotlight.length === 0
        ? ["widely read articles: the run has no blog"]
        : []),
    ],
  };
};

/** The longest window of active members: a changed day moves the 29 after it. */
const WINDOW_DAYS = 30;

/**
 * Has the finished days from `start` to `end`, and those whose windows reach
 * back into them, counted by the next refresh. Days without a row get an empty
 * marked one, so a refresh that is running right now cannot miss the change.
 */
export const markActiveDays = async (
  sql: DemoSql,
  { end, start }: { end: string; start: string },
): Promise<void> => {
  await sql(
    `insert into core_analytics_active_days as a ("day", "active1", "active7", "active30", "computedAt", "dirtyAt") select step::date, 0, 0, 0, timestamp 'epoch', clock_timestamp() at time zone 'utc' from generate_series($1::timestamp, least($2::timestamp, (now() at time zone 'utc')::date - 1), interval '1 day') step order by 1 on conflict ("day") do update set "dirtyAt" = excluded."dirtyAt"`,
    [start, addDays(end, WINDOW_DAYS - 1)],
  );
};

/** `YYYY-MM-DD:1011`: the first day, then one digit per day. */
const packDays = (days: ReadonlySet<string>): null | string => {
  const sorted = [...days].sort();
  const first = sorted[0];
  const last = sorted.at(-1);
  if (first === undefined || last === undefined) return null;
  const digits = Array.from(
    { length: daysBetween(first, last) + 1 },
    (_, index) => (days.has(addDays(first, index)) ? "1" : "0"),
  );

  return `${first}:${digits.join("")}`;
};

const planShowcaseMembers = async (
  sql: DemoSql,
  {
    calendar,
    days,
    now,
    stream,
  }: { calendar: DemoCalendar; days: number; now: Date; stream: DemoStream },
) => {
  const rows = await sql(
    `select lower("nameCode") as code, lower(email) as email from core_users`,
  );

  return planMembers({
    calendar,
    count: demoMemberCount(days),
    now,
    stream: stream.fork("members"),
    taken: new Set(
      rows.flatMap(({ code, email }) => [String(code), String(email)]),
    ),
  });
};

/** Hex colours readable behind a white initial, like generated ones. */
const AVATAR_COLORS = [
  "9a3412",
  "854d0e",
  "3f6212",
  "166534",
  "115e59",
  "155e75",
  "1e40af",
  "3730a3",
  "86198f",
  "9f1239",
  "57534e",
  "b45309",
] as const;

const insertMembers = async (
  sql: DemoSql,
  people: readonly (Omit<CastMember, "visits"> & {
    email: string;
    headline: null | string;
    nameCode: string;
  })[],
  now: Date,
) => {
  const [role] = await sql(
    `select id from core_roles where "default" = true order by id limit 1`,
  );
  if (!role) throw new Error("The site has no default role for new members.");
  await insertRows(
    sql,
    "core_users",
    {
      avatarColor: "text",
      createdAt: "timestamp",
      email: "text",
      emailVerified: "boolean",
      headline: "text",
      id: "int",
      lastSeenAt: "timestamp",
      name: "text",
      nameCode: "text",
      roleId: "int",
    },
    // No password: nobody can sign in to these accounts.
    people.map((person, index) => ({
      avatarColor: AVATAR_COLORS[index % AVATAR_COLORS.length],
      createdAt: person.joinedAt.toISOString(),
      email: person.email,
      emailVerified: true,
      headline: person.headline,
      id: person.id,
      lastSeenAt: new Date(
        Math.min(person.joinedAt.getTime() + 10 * 60_000, now.getTime()),
      ).toISOString(),
      name: person.name,
      nameCode: person.nameCode,
      roleId: Number(role.id),
    })),
  );
};

const insertMemberDays = async (
  sql: DemoSql,
  everyone: readonly { id: number; joinedAt: Date; visits: Set<string> }[],
  now: Date,
): Promise<number> => {
  const ids = idList(everyone.map(({ id }) => id));
  // Creating the content just now counted its authors as active today.
  await sql(
    `delete from core_analytics_member_days where "userId" = any($1::int[])`,
    [ids],
  );
  const rows = everyone.flatMap(({ id, visits }) =>
    [...visits].sort().map(day => ({ day, userId: id })),
  );
  await insertRows(
    sql,
    "core_analytics_member_days",
    { day: "date", userId: "int" },
    rows,
  );
  // Last seen on their last day: during it, never after now.
  await sql(
    `update core_users u set "lastSeenAt" = greatest(u."lastSeenAt", least(d.last + interval '9 hours' + (d.nth * 37 % 700) * interval '1 minute', $2::timestamp)) from (select "userId", max(day)::timestamp as last, row_number() over (order by "userId") as nth from core_analytics_member_days where "userId" = any($1::int[]) group by 1) d where d."userId" = u.id`,
    [ids, now.toISOString()],
  );

  return rows.length;
};

interface Showcase {
  articleReactions: ReactionTarget[];
  comments: { page: CommentPage; reply: StoryReply }[];
  reports: StoryReport[];
  topics: StoryTopic[];
}

const planShowcase = async (
  sql: DemoSql,
  {
    calendar,
    cast,
    days,
    hasForums,
    now,
    spotlight,
    stream,
    writers,
  }: {
    calendar: DemoCalendar;
    cast: readonly CastMember[];
    days: number;
    hasForums: boolean;
    now: Date;
    spotlight: readonly DemoViewedRecord[];
    stream: DemoStream;
    /** Accounts made over HTTP: they reacted to the articles already. */
    writers: ReadonlySet<number>;
  },
): Promise<Showcase> => {
  const around = storyCast(cast);
  const readers = storyCast(cast.filter(({ id }) => !writers.has(id)));
  const { spam, topics } = hasForums
    ? planTopics({
        calendar,
        cast: around,
        days,
        now,
        stream: stream.fork("topics"),
      })
    : { spam: [], topics: [] };
  const rude = addRudeReplies({
    cast: around,
    now,
    stream: stream.fork("rude"),
    topics,
  });

  const comments: Showcase["comments"] = [];
  const articleReactions: ReactionTarget[] = [];
  const ordered = [...spotlight].sort((a, b) => (a.at < b.at ? -1 : 1));
  for (const [index, article] of ordered.entries()) {
    const part = stream.fork(`article-${String(index)}`);
    const page = await readArticle(sql, article.id);
    if (!page) continue;
    const publishedAt = new Date(article.at);
    const commented = new Set<(typeof cast)[number]>();
    for (const text of article.readers ?? []) {
      const at = new Date(
        publishedAt.getTime() + part.around(26, 0.9) * HOUR_MS,
      );
      const author = part.pickWeighted(
        readers.around(at, commented),
        ({ persona }) => (persona === "visitor" ? 2 : 1),
      );
      if (!author || at.getTime() > now.getTime() - 10 * 60_000) continue;
      commented.add(author as CastMember);
      author.visits.add(dayOf(at));
      comments.push({ page, reply: { at, author, reactions: [], text } });
    }
    const [lead] = await sql(
      `select "relatedItemId" as id from blog_posts_author_id where "itemId" = $1 order by position limit 1`,
      [article.id],
    );
    // Only the run's own people collect reputation.
    if (lead && writers.has(Number(lead.id))) {
      articleReactions.push({
        authorId: Number(lead.id),
        id: article.id,
        reactions: planReactions({
          at: publishedAt,
          author: null,
          cast: readers,
          count: 28,
          now,
          stream: part,
        }),
        type: POST_TYPE,
      });
    }
  }
  comments.sort((a, b) => a.reply.at.getTime() - b.reply.at.getTime());

  const offenders = [
    ...spam.map(post => ({ post, reason: "spam" })),
    ...rude.map(post => ({ post, reason: "abusive" })),
  ];
  const known = new Set<StoryPost>(offenders.map(({ post }) => post));
  const posts: StoryPost[] = [
    ...topics.flatMap(topic => [topic, ...topic.replies]),
    ...comments.map(({ reply }) => reply),
  ].filter(post => !known.has(post));
  const reports = planReports({
    calendar,
    cast: around,
    days,
    now,
    offenders,
    posts,
    stream: stream.fork("reports"),
  });

  return {
    articleReactions,
    comments,
    reports,
    topics: [...topics, ...spam].sort(
      (a, b) => a.at.getTime() - b.at.getTime(),
    ),
  };
};

const readArticle = async (
  sql: DemoSql,
  id: number,
): Promise<CommentPage | null> => {
  const [row] = await sql(
    `select title, url, to_json("accessScopes")::text as scopes from core_search_index where "itemType" = $1 and "itemId" = $2 order by ("languageCode" = 'en') desc limit 1`,
    [POST_TYPE, String(id)],
  );

  return row
    ? {
        id,
        scopes: JSON.parse(String(row.scopes)) as string[],
        title: String(row.title),
        url: String(row.url),
      }
    : null;
};

const insertStory = async (
  sql: DemoSql,
  {
    blogCommentIds,
    forumCommentIds,
    forums,
    reportIds,
    staffId,
    story,
    topicIds,
  }: {
    blogCommentIds: readonly number[];
    forumCommentIds: readonly number[];
    forums: readonly { id: number; key: string }[];
    reportIds: readonly number[];
    staffId: number;
    story: Showcase;
    topicIds: readonly number[];
  },
): Promise<string[]> => {
  const { comments, reports, topics } = story;
  const written = new Map<StoryPost, WrittenPost>();
  if (topics.length > 0) {
    const homes = await sql(
      `select id, name, slug from core_content_containers where id = any($1::int[])`,
      [idList(forums.map(({ id }) => id))],
    );
    const homeOf = new Map(
      homes.map(({ id, name, slug }): [number, ForumHome] => [
        Number(id),
        { id: Number(id), name: String(name), slug: String(slug) },
      ]),
    );
    const rows = await insertTopics(sql, {
      commentIds: forumCommentIds,
      forums: new Map(
        forums.flatMap(({ id, key }) => {
          const home = homeOf.get(id);

          return home ? [[key, home] as const] : [];
        }),
      ),
      staffId,
      topicIds,
      topics,
    });
    for (const [post, row] of rows) written.set(post, row);
  }
  if (comments.length > 0) {
    const rows = await insertArticleComments(sql, {
      commentIds: blogCommentIds,
      comments,
      staffId,
    });
    for (const [post, row] of rows) written.set(post, row);
  }

  const available = await sql(
    `select id, code from core_reactions where enabled and "allRoles" order by position, id`,
  );
  const reactions = await insertReactions(
    sql,
    available.map(({ code, id }): SiteReaction => ({
      code: String(code),
      id: Number(id),
    })),
    [
      ...[...written].map(([post, { id, type }]) => ({
        authorId: (post.author as CastMember).id,
        id,
        reactions: post.reactions,
        type,
      })),
      ...story.articleReactions,
    ],
  );
  const reasons = await sql(
    `select code from core_moderation_report_reasons order by position, id`,
  );
  if (reports.length > 0) {
    await insertReports(sql, {
      reasons: new Set(reasons.map(({ code }) => String(code))),
      reportIds,
      reports,
      staffId,
      written,
    });
  }

  const solved = topics.filter(({ solution }) => solution).length;
  const open = reports.filter(({ resolution }) => !resolution).length;

  return [
    count(topics.length, "topic"),
    `${count(forumCommentIds.length, "forum reply", "forum replies")} (${count(solved, "accepted answer")})`,
    count(comments.length, "article comment"),
    count(reactions, "reaction"),
    `${count(reports.length, "report")} (${String(open)} still open)`,
  ];
};

interface ViewTotal extends DemoViewedRecord {
  contentTypeId: string;
  /** Draws a crowd in its first days. */
  shared: boolean;
}

/**
 * How often everything was opened. HTTP-made records keep the count the
 * module drew, except the articles in the spotlight and the brew-along: they
 * get a multiple of an ordinary day, so their peak stands out on any site.
 */
const planTotals = ({
  days,
  now,
  spotlight,
  stream,
  topicIds,
  topics,
  viewed,
}: {
  days: number;
  now: Date;
  spotlight: ReadonlySet<DemoViewedRecord>;
  stream: DemoStream;
  topicIds: readonly number[];
  topics: readonly StoryTopic[];
  viewed: readonly (DemoViewedRecord & { contentTypeId: string })[];
}): ViewTotal[] => {
  const own = topics.map((topic, index): ViewTotal => {
    const until = topic.hiddenAt?.toISOString();
    const drawn = demoViewCount({
      at: topic.at.toISOString(),
      now,
      random: stream.next,
      reactions: topic.reactions.length,
      replies: Math.min(6, topic.replies.length),
      weight: 0.8,
    });

    return {
      at: topic.at.toISOString(),
      contentTypeId: TOPIC_TYPE,
      id: topicIds[index] ?? 0,
      shared: false,
      until,
      // Hardly anybody saw the spam before it was gone.
      views: until === undefined ? drawn : 3 + Math.floor(stream.next() * 20),
    };
  });
  const totals = [
    ...viewed.map((record): ViewTotal => ({
      ...record,
      shared: spotlight.has(record),
    })),
    ...own,
  ];
  if (own.length === 0 && spotlight.size === 0) return totals;

  const ordinary =
    totals.reduce((sum, { shared, views }) => sum + (shared ? 0 : views), 0) /
    // A few days hold all the views a month would: not an ordinary day.
    Math.max(30, days);
  const boost = (total: ViewTotal | undefined, crowd: number) => {
    if (!total) return;
    total.shared = true;
    total.views = Math.max(
      total.views,
      Math.round(ordinary * crowd * (0.9 + stream.next() * 0.2)),
    );
  };
  for (const total of totals.filter(({ shared }) => shared)) boost(total, 9);
  const busiest = topics.reduce(
    (best, topic, index) =>
      topic.replies.length > (topics[best]?.replies.length ?? 0) ? index : best,
    0,
  );
  boost(own[busiest], 5);
  // Without articles, a thread takes the place of the first one.
  if (spotlight.size === 0) {
    const around = now.getTime() - 0.64 * days * DAY_MS;
    const nearest = own
      .filter(({ until }) => until === undefined)
      .toSorted(
        (a, b) =>
          Math.abs(Date.parse(a.at) - around) -
          Math.abs(Date.parse(b.at) - around),
      )[0];
    boost(nearest, 7);
  }

  return totals;
};

/** Reads back what must hold for the reports to be true, right after writing. */
const checkDemoHistory = async (
  sql: DemoSql,
  state: AnalyticsState,
  {
    expectedViews,
    userIds,
  }: { expectedViews: number; userIds: readonly number[] },
): Promise<AnalyticsSummary["checks"]> => {
  const number = async (
    query: string,
    params: (null | number | string)[],
  ): Promise<number> => Number((await sql(query, params))[0]?.n ?? 0);
  const checks: AnalyticsSummary["checks"] = [];

  let stored = 0;
  let differing = 0;
  for (const [type, records] of Object.entries(state.views)) {
    const ids = idList(Object.keys(records));
    stored += await number(
      `select coalesce(sum(count), 0) as n from core_analytics_content_views where "contentTypeId" = $1 and "itemId" = any($2::text[])`,
      [type, ids],
    );
    differing += await number(
      `select count(*) as n from core_content_views v left join (select "itemId", sum(count) as total from core_analytics_content_views where "contentTypeId" = $1 group by 1) d on d."itemId" = v."itemId" where v."contentTypeId" = $1 and v."itemId" = any($2::text[]) and v.count <> coalesce(d.total, 0)`,
      [type, ids],
    );
  }
  if (Object.keys(state.views).length > 0) {
    checks.push({
      label: "dated views add up to every record's view count",
      ok: stored === expectedViews && differing === 0,
      value: `${String(stored)} of ${String(expectedViews)}, ${String(differing)} records differ`,
    });
  }

  const none = async (
    label: string,
    query: string,
    params: (null | number | string)[],
  ) => {
    const found = await number(query, params);
    checks.push({ label, ok: found === 0, value: `${String(found)} found` });
  };
  await none(
    "no member active before signing up",
    `select count(*) as n from core_analytics_member_days d join core_users u on u.id = d."userId" where d."userId" = any($1::int[]) and d.day < u."createdAt"::date`,
    [idList(userIds)],
  );
  if (state.topics.length > 0) {
    const topics = idList(state.topics);
    await none(
      "no reply before its topic or the reply it answers",
      `select count(*) as n from forum_comments c join forum_topics t on t.id = c.topic left join forum_comments p on p.id = c.parent where c.topic = any($1::int[]) and (c."publishedAt" < t."publishedAt" or c."publishedAt" < p."publishedAt")`,
      [topics],
    );
    await none(
      "no answer accepted before it was written",
      `select count(*) as n from forum_topic_solutions s join forum_comments c on c.id = s."commentId" where s."topicId" = any($1::int[]) and s."selectedAt" < c."publishedAt"`,
      [topics],
    );
    await none(
      "no topic viewed before it was published",
      `select count(*) as n from core_analytics_content_views v join forum_topics t on t.id::text = v."itemId" where v."contentTypeId" = 'forum.topic' and t.id = any($1::int[]) and v.day < t."publishedAt"::date`,
      [topics],
    );
  }
  if (state.reports.length > 0) {
    await none(
      "no report resolved before it was filed",
      `select count(*) as n from core_moderation_report_events e join core_moderation_reports r on r.id = e."reportId" where r.id = any($1::int[]) and (e."createdAt" < r."createdAt" or r."resolvedAt" < r."createdAt")`,
      [idList(state.reports)],
    );
  }

  return checks;
};
