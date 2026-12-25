/**
 * Writes the showcase's threads, comments, reactions and reports as ordinary
 * records, a few thousand rows at once. Each post gets everything the public
 * write API leaves behind that a reader or a report looks at: the published
 * row, its `create` and `publish` revisions, the address it reserves, the
 * search document, the follow of whoever wrote in the thread, the accepted
 * answer with its timeline entry, and counted reactions. Left out: audit log
 * entries (nobody did this by hand), notifications (these accounts never sign
 * in) and search popularity.
 */
import type { DemoSql } from "../types";
import type {
  StoryPerson,
  StoryPost,
  StoryReaction,
  StoryReply,
  StoryReport,
  StoryTopic,
} from "./story";

import { richText } from "../lib/rich-text";
import { idList, insertRows } from "../lib/rows";

const FORUM_PLUGIN = "@vitnode/forum";
export const BLOG_PLUGIN = "@vitnode/blog";
export const TOPIC_TYPE = "forum.topic";
export const FORUM_COMMENT_TYPE = "forum.comment";
export const POST_TYPE = "blog.post";
export const BLOG_COMMENT_TYPE = "blog.comment";

const HIDDEN_REASON = "Against the community guidelines.";

export const pluginOf = (type: string): string =>
  type.startsWith("blog.") ? BLOG_PLUGIN : FORUM_PLUGIN;

/** A person of the story with the account they have. */
export interface CastMember extends StoryPerson {
  id: number;
  name: string;
}

/** The page a comment is under, as search shows it. */
export interface CommentPage {
  id: number;
  scopes: string[];
  title: string;
  url: string;
}

/** A planned post with the id reserved for it. */
export interface WrittenPost {
  id: number;
  post: StoryPost;
  slug: string;
  title: string;
  type: string;
  url: string;
}

const member = (person: StoryPerson): CastMember => person as CastMember;
const iso = (at: Date): string => at.toISOString();

/** Like the API's: lowercase ASCII words joined by dashes. */
const slugify = (value: string): string =>
  value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 100)
    .replace(/-+$/, "");

/** Ten characters nobody else has: the id keeps them apart. */
const commentSlug = (id: number): string =>
  `demo${id.toString(36).padStart(6, "0")}`;

/** Search text and report titles: the document's words on one line. */
const plainText = (node: unknown): string => {
  const parts: string[] = [];
  const walk = (value: unknown) => {
    if (typeof value !== "object" || value === null) return;
    const { content, text, type } = value as {
      content?: unknown[];
      text?: string;
      type?: string;
    };
    if (typeof text === "string") parts.push(text);
    if (type === "paragraph" || type === "heading") parts.push(" ");
    for (const child of content ?? []) walk(child);
  };
  walk(node);

  return parts.join("").replace(/\s+/g, " ").trim();
};

interface PostRecord {
  authorId: number;
  body: ReturnType<typeof richText>;
  fields: Record<string, unknown>;
  /** Who hides it, when it is hidden. */
  staffId: number;
  written: WrittenPost;
}

const BASE_COLUMNS = {
  author: "int",
  body: "jsonb",
  createdAt: "timestamp",
  hiddenAt: "timestamp",
  hiddenBy: "int",
  hiddenReason: "text",
  id: "int",
  publishedAt: "timestamp",
  slug: "text",
  status: "text",
  updatedAt: "timestamp",
  version: "int",
} as const;

/** The columns every post table shares. */
const baseRow = ({ authorId, body, staffId, written }: PostRecord) => {
  const { id, post, slug } = written;
  const at = iso(post.at);

  return {
    author: authorId,
    body,
    createdAt: at,
    hiddenAt: post.hiddenAt ? iso(post.hiddenAt) : null,
    hiddenBy: post.hiddenAt ? staffId : null,
    hiddenReason: post.hiddenAt ? HIDDEN_REASON : null,
    id,
    publishedAt: at,
    slug,
    status: "published",
    updatedAt: post.hiddenAt ? iso(post.hiddenAt) : at,
    version: post.hiddenAt ? 3 : 2,
  };
};

/** Created, then published, and hidden later or not. */
const revisionsOf = ({
  authorId,
  body,
  fields,
  staffId,
  written: { id, post, slug, type },
}: PostRecord) => {
  const at = iso(post.at);
  const revision = (
    version: number,
    operation: "create" | "hide" | "publish",
    when: string,
  ) => ({
    actorType: "api",
    actorUserId: operation === "hide" ? staffId : authorId,
    changedFields:
      operation === "create" ? ["body", "slug", ...Object.keys(fields)] : [],
    contentTypeId: type,
    createdAt: when,
    itemId: String(id),
    operation,
    pluginId: pluginOf(type),
    snapshot: {
      contentTypeId: type,
      createdAt: at,
      fields: { ...fields, body, slug },
      id,
      publication:
        operation === "create"
          ? { publishedAt: null, status: "draft" }
          : { publishedAt: at, status: "published" },
      schemaVersion: 1,
      updatedAt: when,
      version,
      visibility:
        operation === "hide"
          ? { hiddenAt: when, hiddenBy: staffId }
          : { hiddenAt: null, hiddenBy: null },
    },
    version,
  });

  return [
    revision(1, "create", at),
    revision(2, "publish", at),
    ...(post.hiddenAt ? [revision(3, "hide", iso(post.hiddenAt))] : []),
  ];
};

const insertRevisions = async (sql: DemoSql, records: PostRecord[]) => {
  await insertRows(
    sql,
    "core_content_revisions",
    {
      actorType: "text",
      actorUserId: "int",
      changedFields: "jsonb",
      contentTypeId: "text",
      createdAt: "timestamp",
      itemId: "text",
      operation: "text",
      pluginId: "text",
      snapshot: "jsonb",
      version: "int",
    },
    records.flatMap(revisionsOf),
  );
};

interface SearchRow {
  containerId: number;
  containerType: string;
  metadata: Record<string, unknown>;
  /** Its page is hidden, so search does not list it either. */
  pageHidden?: boolean;
  record: PostRecord;
  scopes: string[];
}

const insertSearchDocuments = async (sql: DemoSql, rows: SearchRow[]) => {
  await insertRows(
    sql,
    "core_search_index",
    {
      accessScopes: "text[]",
      authorIds: "int[]",
      containerId: "int",
      containerType: "text",
      content: "text",
      createdAt: "timestamp",
      indexedAt: "timestamp",
      isHidden: "boolean",
      isPublic: "boolean",
      itemId: "text",
      itemType: "text",
      languageCode: "text",
      metadata: "jsonb",
      pluginId: "text",
      title: "text",
      updatedAt: "timestamp",
      url: "text",
    },
    rows.map(row => {
      const { authorId, body, written } = row.record;
      const { at, hiddenAt } = written.post;
      const updatedAt = iso(hiddenAt ?? at);

      return {
        accessScopes: row.scopes,
        authorIds: [authorId],
        containerId: row.containerId,
        containerType: row.containerType,
        content: plainText(body),
        createdAt: iso(at),
        indexedAt: updatedAt,
        isHidden: hiddenAt !== undefined,
        isPublic: hiddenAt === undefined && !row.pageHidden,
        itemId: String(written.id),
        itemType: written.type,
        languageCode: "",
        metadata: row.metadata,
        pluginId: pluginOf(written.type),
        title: written.title,
        updatedAt,
        url: written.url,
      };
    }),
  );
};

/** Whoever wrote on a page follows it, from their first post there. */
const insertFollows = async (
  sql: DemoSql,
  contentTypeId: string,
  posts: readonly { at: Date; author: StoryPerson; itemId: number }[],
) => {
  const first = new Map<string, (typeof posts)[number]>();
  for (const post of posts) {
    const key = `${String(post.itemId)}:${String(member(post.author).id)}`;
    const known = first.get(key);
    if (!known || post.at < known.at) first.set(key, post);
  }
  await insertRows(
    sql,
    "core_content_follows",
    {
      contentTypeId: "text",
      email: "text",
      followedAt: "timestamp",
      inApp: "boolean",
      itemId: "text",
      updatedAt: "timestamp",
      userId: "int",
    },
    [...first.values()].map(({ at, author, itemId }) => ({
      contentTypeId,
      email: "none",
      followedAt: iso(at),
      inApp: true,
      itemId: String(itemId),
      updatedAt: iso(at),
      userId: member(author).id,
    })),
    "on conflict do nothing",
  );
};

export interface ForumHome {
  id: number;
  name: string;
  slug: string;
}

/** Inserts the threads with their replies and accepted answers. */
export const insertTopics = async (
  sql: DemoSql,
  {
    commentIds,
    forums,
    staffId,
    topicIds,
    topics,
  }: {
    commentIds: readonly number[];
    forums: ReadonlyMap<string, ForumHome>;
    staffId: number;
    topicIds: readonly number[];
    topics: readonly StoryTopic[];
  },
): Promise<Map<StoryPost, WrittenPost>> => {
  const written = new Map<StoryPost, WrittenPost>();
  const topicRecords: (PostRecord & { forum: ForumHome })[] = [];
  const replyRecords: (PostRecord & {
    forum: ForumHome;
    parentId: null | number;
    topic: WrittenPost;
  })[] = [];
  let used = 0;

  for (const [index, topic] of topics.entries()) {
    const id = topicIds[index];
    const forum = forums.get(topic.forum);
    if (id === undefined || !forum) {
      throw new Error(`No forum "${topic.forum}" for "${topic.title}".`);
    }
    const slug = `${String(id)}-${slugify(topic.title)}`;
    const own: WrittenPost = {
      id,
      post: topic,
      slug,
      title: topic.title,
      type: TOPIC_TYPE,
      url: `/forum/topics/${slug}`,
    };
    const authorId = member(topic.author).id;
    written.set(topic, own);
    topicRecords.push({
      authorId,
      body: richText(topic.text),
      fields: {
        author: authorId,
        forum: forum.id,
        tags: [],
        title: topic.title,
      },
      forum,
      staffId,
      written: own,
    });

    const replies: WrittenPost[] = [];
    for (const reply of topic.replies) {
      const commentId = commentIds[used++];
      if (commentId === undefined) throw new Error("Ran out of comment ids.");
      const parentId =
        reply.re === undefined ? null : (replies[reply.re]?.id ?? null);
      const comment: WrittenPost = {
        id: commentId,
        post: reply,
        slug: commentSlug(commentId),
        title: topic.title,
        type: FORUM_COMMENT_TYPE,
        url: `/forum/comments/${commentSlug(commentId)}`,
      };
      const replyAuthorId = member(reply.author).id;
      replies.push(comment);
      written.set(reply, comment);
      replyRecords.push({
        authorId: replyAuthorId,
        body: richText(reply.text),
        fields: { author: replyAuthorId, parent: parentId, topic: id },
        forum,
        parentId,
        staffId,
        topic: own,
        written: comment,
      });
    }
  }

  await insertRows(
    sql,
    "forum_topics",
    { ...BASE_COLUMNS, forum: "int", title: "text" },
    topicRecords.map(record => ({
      ...baseRow(record),
      forum: record.forum.id,
      title: record.written.title,
    })),
  );
  // Parents come before what answers them, so one pass is enough.
  await insertRows(
    sql,
    "forum_comments",
    { ...BASE_COLUMNS, parent: "int", topic: "int" },
    replyRecords.map(record => ({
      ...baseRow(record),
      parent: record.parentId,
      topic: record.topic.id,
    })),
  );
  await insertRevisions(sql, [...topicRecords, ...replyRecords]);
  await insertRows(
    sql,
    "core_content_slug_history",
    {
      contentTypeId: "text",
      createdAt: "timestamp",
      itemId: "text",
      path: "text",
      pluginId: "text",
      slug: "text",
    },
    topicRecords.map(({ written: { id, post, slug, url } }) => ({
      contentTypeId: TOPIC_TYPE,
      createdAt: iso(post.at),
      itemId: String(id),
      path: url,
      pluginId: FORUM_PLUGIN,
      slug,
    })),
  );
  await insertSearchDocuments(sql, [
    ...topicRecords.map(record => ({
      containerId: record.forum.id,
      containerType: "forum.forums",
      metadata: {
        context: {
          title: record.forum.name,
          url: `/forum/${record.forum.slug}`,
        },
      },
      record,
      scopes: [`forum.forums:${String(record.forum.id)}`],
    })),
    ...replyRecords.map(record => ({
      containerId: record.topic.id,
      containerType: TOPIC_TYPE,
      metadata: {
        context: { title: record.topic.title, url: record.topic.url },
        thread: true,
      },
      pageHidden: record.topic.post.hiddenAt !== undefined,
      record,
      scopes: [`forum.forums:${String(record.forum.id)}`],
    })),
  ]);
  await insertFollows(
    sql,
    TOPIC_TYPE,
    topics.flatMap((topic, index) =>
      [topic, ...topic.replies].map(({ at, author }) => ({
        at,
        author,
        itemId: topicIds[index] ?? 0,
      })),
    ),
  );

  const solutions = topics.flatMap(topic => {
    const answer = topic.solution && topic.replies[topic.solution.reply];
    if (!answer || !topic.solution) return [];

    return [
      {
        commentId: written.get(answer)?.id ?? null,
        selectedAt: iso(topic.solution.at),
        selectedById: member(topic.author).id,
        topicId: written.get(topic)?.id ?? 0,
      },
    ];
  });
  await insertRows(
    sql,
    "forum_topic_solutions",
    {
      commentId: "int",
      selectedAt: "timestamp",
      selectedById: "int",
      topicId: "int",
    },
    solutions,
  );
  await insertRows(
    sql,
    "core_content_activity",
    {
      action: "text",
      actorId: "int",
      contentTypeId: "text",
      createdAt: "timestamp",
      data: "jsonb",
      itemId: "text",
      pluginId: "text",
    },
    solutions.map(({ commentId, selectedAt, selectedById, topicId }) => ({
      action: "solution_selected",
      actorId: selectedById,
      contentTypeId: TOPIC_TYPE,
      createdAt: selectedAt,
      data: { commentId },
      itemId: String(topicId),
      pluginId: FORUM_PLUGIN,
    })),
  );

  return written;
};

/** Inserts readers' comments under articles that exist already. */
export const insertArticleComments = async (
  sql: DemoSql,
  {
    commentIds,
    comments,
    staffId,
  }: {
    commentIds: readonly number[];
    comments: readonly { page: CommentPage; reply: StoryReply }[];
    staffId: number;
  },
): Promise<Map<StoryPost, WrittenPost>> => {
  const written = new Map<StoryPost, WrittenPost>();
  const records = comments.map(({ page, reply }, index) => {
    const id = commentIds[index];
    if (id === undefined) throw new Error("Ran out of comment ids.");
    const own: WrittenPost = {
      id,
      post: reply,
      slug: commentSlug(id),
      title: page.title,
      type: BLOG_COMMENT_TYPE,
      url: `/blog/comments/${commentSlug(id)}`,
    };
    const authorId = member(reply.author).id;
    written.set(reply, own);

    return {
      authorId,
      body: richText(reply.text),
      fields: { article: page.id, author: authorId, parent: null },
      page,
      staffId,
      written: own,
    };
  });

  await insertRows(
    sql,
    "blog_comments",
    { ...BASE_COLUMNS, article: "int" },
    records.map(record => ({ ...baseRow(record), article: record.page.id })),
  );
  await insertRevisions(sql, records);
  await insertSearchDocuments(
    sql,
    records.map(record => ({
      containerId: record.page.id,
      containerType: POST_TYPE,
      metadata: {
        context: { title: record.page.title, url: record.page.url },
        thread: true,
      },
      record,
      scopes: record.page.scopes,
    })),
  );
  await insertFollows(
    sql,
    POST_TYPE,
    comments.map(({ page, reply }) => ({
      at: reply.at,
      author: reply.author,
      itemId: page.id,
    })),
  );

  return written;
};

export interface SiteReaction {
  code: string;
  id: number;
}

/** What people reach for, when the site has it. */
const REACTION_WEIGHTS: Readonly<Record<string, number>> = {
  haha: 0.08,
  like: 0.55,
  love: 0.16,
  thanks: 0.16,
  wow: 0.05,
};

const reactionFor = (
  pick: number,
  available: readonly SiteReaction[],
): SiteReaction | undefined => {
  const usual = available.filter(({ code }) => code in REACTION_WEIGHTS);
  const total = usual.reduce(
    (sum, { code }) => sum + (REACTION_WEIGHTS[code] ?? 0),
    0,
  );
  let left = pick * total;
  for (const reaction of usual) {
    left -= REACTION_WEIGHTS[reaction.code] ?? 0;
    if (left < 0) return reaction;
  }

  return usual.at(-1) ?? available[0];
};

/** What a post's reactions go on, and whose reputation they count for. */
export interface ReactionTarget {
  authorId: number;
  id: number;
  reactions: readonly StoryReaction[];
  type: string;
}

/** Inserts reactions, their counts and the reputation of who received them. */
export const insertReactions = async (
  sql: DemoSql,
  available: readonly SiteReaction[],
  targets: readonly ReactionTarget[],
): Promise<number> => {
  const entries = targets.flatMap(({ authorId, id, reactions, type }) =>
    reactions.flatMap(({ at, person, pick }) => {
      const reaction = reactionFor(pick, available);
      if (!reaction) return [];

      return [
        {
          createdAt: iso(at),
          pluginId: pluginOf(type),
          reactionId: reaction.id,
          targetAuthorId: authorId,
          targetId: String(id),
          targetType: type,
          userId: member(person).id,
        },
      ];
    }),
  );
  if (entries.length === 0) return 0;
  await insertRows(
    sql,
    "core_reactions_entries",
    {
      createdAt: "timestamp",
      pluginId: "text",
      reactionId: "int",
      targetAuthorId: "int",
      targetId: "text",
      targetType: "text",
      userId: "int",
    },
    entries,
  );
  const counts = Map.groupBy(
    entries,
    ({ reactionId, targetId, targetType }) =>
      `${targetType} ${targetId} ${String(reactionId)}`,
  );
  await insertRows(
    sql,
    "core_reactions_counts",
    {
      count: "int",
      pluginId: "text",
      reactionId: "int",
      targetId: "text",
      targetType: "text",
      version: "bigint",
    },
    [...counts.values()].flatMap(([entry, ...others]) =>
      entry
        ? [
            {
              count: others.length + 1,
              pluginId: entry.pluginId,
              reactionId: entry.reactionId,
              targetId: entry.targetId,
              targetType: entry.targetType,
              version: 0,
            },
          ]
        : [],
    ),
    `on conflict ("pluginId", "targetType", "targetId", "reactionId") do update set count = core_reactions_counts.count + excluded.count`,
  );
  // Every write of a count takes the next version, so live readers see it.
  await sql(
    `update core_reactions_counts set version = nextval('core_reactions_counts_version_seq') where ("targetType", "targetId") in (select t, i from unnest($1::text[], $2::text[]) as x(t, i))`,
    [
      idList(entries.map(({ targetType }) => targetType)),
      idList(entries.map(({ targetId }) => targetId)),
    ],
  );
  await sql(
    `update core_users u set reputation = s.total from (select e."targetAuthorId" as id, coalesce(sum(r.points), 0)::int as total from core_reactions_entries e join core_reactions r on r.id = e."reactionId" where e."targetAuthorId" = any($1::int[]) group by 1) s where s.id = u.id`,
    [idList([...new Set(entries.map(entry => entry.targetAuthorId))])],
  );

  return entries.length;
};

/** Inserts the reports with everything staff did to them. */
export const insertReports = async (
  sql: DemoSql,
  {
    reasons,
    reportIds,
    reports,
    staffId,
    written,
  }: {
    /** The codes the site offers. */
    reasons: ReadonlySet<string>;
    reportIds: readonly number[];
    reports: readonly StoryReport[];
    staffId: number;
    written: ReadonlyMap<StoryPost, WrittenPost>;
  },
): Promise<void> => {
  const [fallback = "other"] = reasons;
  const events: {
    actorId: number;
    createdAt: string;
    data: Record<string, unknown>;
    reportId: number;
    type: string;
  }[] = [];
  const rows = reports.map((report, index) => {
    const id = reportIds[index];
    const target = written.get(report.post);
    if (id === undefined || !target) throw new Error("A report about nothing.");
    const { claimedAt, reopened, resolution } = report;
    const pluginId = pluginOf(target.type);
    const isTopic = target.type === TOPIC_TYPE;
    const reason = reasons.has(report.reason) ? report.reason : fallback;
    const reporter = member(report.reporter);
    const author = member(report.post.author);
    const body = richText(report.post.text);
    // A comment has no title of its own: its first words name it.
    const title = (isTopic ? target.title : plainText(body)).slice(0, 200);
    const publishedAt = iso(report.post.at);

    const event = (
      type: string,
      at: Date,
      actorId: number,
      data: Record<string, unknown>,
    ) => {
      events.push({ actorId, createdAt: iso(at), data, reportId: id, type });
    };
    event("created", report.at, reporter.id, { reason });
    if (claimedAt) {
      event("assigned", claimedAt, staffId, {
        assigneeId: staffId,
        previousAssigneeId: null,
      });
      event("status_changed", claimedAt, staffId, {
        from: "new",
        to: "in_progress",
      });
    }
    if (reopened) {
      event("resolved", reopened.firstResolvedAt, staffId, {
        resolution: "no_violation",
      });
      event("reopened", reopened.at, staffId, {
        previousResolution: "no_violation",
        reason: "The member wrote again with more context.",
      });
    }
    if (resolution) {
      event("resolved", resolution.at, staffId, {
        explanation: resolution.note,
        resolution: resolution.type,
      });
    }

    return {
      assigneeId: claimedAt ? staffId : null,
      createdAt: iso(report.at),
      description: report.description,
      id,
      openKey: resolution
        ? null
        : `${String(reporter.id)}:${pluginId}:${target.type}:${String(target.id)}`,
      pluginId,
      reason,
      reporterId: reporter.id,
      resolution: resolution?.type ?? null,
      resolutionNote: resolution?.note ?? null,
      resolvedAt: resolution ? iso(resolution.at) : null,
      resolvedById: resolution ? staffId : null,
      snapshot: {
        authors: [{ id: author.id, name: author.name }],
        capturedAt: iso(report.at),
        fields: [
          {
            kind: "richText",
            label: `${pluginId}.content.${isTopic ? "topic" : "comment"}.fields.body`,
            name: "body",
            value: body,
          },
        ],
        locale: { fallback: false, requested: null, served: null },
        scope: null,
        source: { publishedAt, updatedAt: publishedAt, version: 2 },
        target: { id: String(target.id), pluginId, type: target.type },
        title,
        truncated: false,
        url: target.url,
        version: 1,
      },
      status: resolution ? "done" : claimedAt ? "in_progress" : "new",
      targetId: String(target.id),
      targetTitle: title,
      targetType: target.type,
      updatedAt: iso(resolution?.at ?? reopened?.at ?? claimedAt ?? report.at),
      version:
        1 + (claimedAt ? 1 : 0) + (reopened ? 2 : 0) + (resolution ? 1 : 0),
    };
  });

  await insertRows(
    sql,
    "core_moderation_reports",
    {
      assigneeId: "int",
      createdAt: "timestamp",
      description: "text",
      id: "int",
      openKey: "text",
      pluginId: "text",
      reason: "text",
      reporterId: "int",
      resolution: "text",
      resolutionNote: "text",
      resolvedAt: "timestamp",
      resolvedById: "int",
      snapshot: "jsonb",
      status: "text",
      targetId: "text",
      targetTitle: "text",
      targetType: "text",
      updatedAt: "timestamp",
      version: "int",
    },
    rows,
  );
  await insertRows(
    sql,
    "core_moderation_report_events",
    {
      actorId: "int",
      createdAt: "timestamp",
      data: "jsonb",
      reportId: "int",
      type: "text",
    },
    // Ids follow time, as they would have been written.
    events.toSorted(
      (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt),
    ),
  );
};
