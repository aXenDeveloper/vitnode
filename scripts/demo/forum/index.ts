import type { DemoImageAttrs } from "../lib/images";
import type { DemoVideoAttrs } from "../lib/videos";
import type { DemoContext, DemoMember } from "../types";
import type {
  DemoEdit,
  DemoForum,
  DemoReaction,
  DemoReactions,
} from "./conversations";

import { api, CORE_PLUGIN } from "../lib/client";
import { isDemoImageKey } from "../lib/images";
import { imageRefsOf, richText, videoRefsOf } from "../lib/rich-text";
import { isDemoVideoKey } from "../lib/videos";
import { defineDemoModule } from "../types";
import { DEMO_FORUMS, DEMO_TOPICS } from "./conversations";

const FORUM_PLUGIN = "@vitnode/forum";
const FORUMS_ADMIN = api(FORUM_PLUGIN, "/admin/content/forum_forums");
const TOPICS = api(FORUM_PLUGIN, "/content/topics");
const COMMENTS = api(FORUM_PLUGIN, "/content/comments");
const TOPIC_TYPE = "forum.topic";
const COMMENT_TYPE = "forum.comment";

/** The timeline the data's `daysAgo` values are written for. */
const DATA_DAYS = 42;
/** Accounts that never react: the spammer. */
const NON_REACTORS = new Set(["deals"]);

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

interface PostStamp {
  at: string;
  /** When each edit happened, in order. */
  edits: string[];
  id: number;
}

interface ForumState {
  forums: { depth: number; id: number }[];
  /**
   * The default role's editor upload kinds before the run added `video`, so
   * cleanup can put them back. `null` when the run changed nothing.
   */
  roleUploads?: null | { kinds: string[]; roleId: number };
  /** When everything should look like it happened; see `backdate`. */
  timeline: {
    comments: PostStamp[];
    follows: { at: string; topicId: number; userId: number }[];
    forumsAt: null | string;
    reactions: {
      at: string;
      id: number;
      type: typeof COMMENT_TYPE | typeof TOPIC_TYPE;
      userId: number;
    }[];
    reports: { at: string; topicId: number; userId: number }[];
    topics: PostStamp[];
  };
}

interface Created {
  id: number;
  version?: number;
}

/** A post as the script tracks it: its text, version and when it was written. */
interface Post {
  at: Date;
  authorHandle: string;
  current: string;
  id: number;
  images: Map<string, DemoImageAttrs | null>;
  kind: "comment" | "topic";
  videos: Map<string, DemoVideoAttrs | null>;
  stamp: PostStamp;
  version: number;
}

const newPost = (
  kind: Post["kind"],
  authorHandle: string,
  text: string,
  at: Date,
): Post => ({
  at,
  authorHandle,
  current: text,
  id: 0,
  images: new Map(),
  kind,
  stamp: { at: at.toISOString(), edits: [], id: 0 },
  videos: new Map(),
  version: 1,
});

export const forumDemo = defineDemoModule<ForumState>({
  id: "forum",
  description:
    "Forum tree with subforums, conversations over weeks with nested replies, photos, an uploaded video, reactions, follows, edited posts and a reported spam topic",
  initialState: () => ({
    forums: [],
    roleUploads: null,
    timeline: {
      comments: [],
      follows: [],
      forumsAt: null,
      reactions: [],
      reports: [],
      topics: [],
    },
  }),
  cachePrefixes: [
    `vitnode:cache-entry:${FORUM_PLUGIN}:`,
    `vitnode:cache:${FORUM_PLUGIN}:`,
  ],

  seed: async (context, state) => {
    const { admin, log, member, members, now, random } = context;
    const { timeline } = state;
    const latest = new Date(now.getTime() - 2 * MINUTE);
    const clamp = (at: Date) => (at > latest ? latest : at);
    const within = (from: Date, hours: number) =>
      clamp(new Date(from.getTime() + random() * hours * HOUR));
    const scale = context.days / DATA_DAYS;

    // 0. Members may upload videos, so the demo clip is a real upload --------
    state.roleUploads = await allowMemberVideos(context);
    await context.save();

    // 1. Forums, parents before children --------------------------------------
    const forumIds = new Map<string, number>();
    const createForums = async (
      forums: DemoForum[],
      parentId: null | number,
      depth: number,
    ) => {
      for (const forum of forums) {
        const created = await admin.send<Created>(FORUMS_ADMIN, {
          body: {
            name: forum.name,
            parentId,
            metadata: {
              color: forum.color,
              description: forum.description,
              icon: forum.icon,
            },
            translations: {
              pl: {
                name: forum.namePl,
                metadata: { description: forum.descriptionPl },
              },
            },
          },
          method: "POST",
        });
        forumIds.set(forum.key, created.id);
        state.forums.push({ depth, id: created.id });
        await context.save();
        if (forum.children) {
          await createForums(forum.children, created.id, depth + 1);
        }
      }
    };
    await createForums(DEMO_FORUMS, null, 1);
    const oldest = Math.max(...DEMO_TOPICS.map(topic => topic.daysAgo));
    timeline.forumsAt = new Date(
      now.getTime() - (oldest * scale * 24 + 20) * HOUR,
    ).toISOString();
    log(`forums: ${String(state.forums.length)}`);

    // 2. Helpers ---------------------------------------------------------------
    /** The editor document for `text`, uploading its photos as `author`. */
    const documentOf = async (post: Post, author: DemoMember, text: string) => {
      for (const { alt, key } of imageRefsOf(text)) {
        if (post.images.has(key)) continue;
        post.images.set(
          key,
          isDemoImageKey(key)
            ? await context.images.prepare(
                author.client,
                key,
                alt,
                post.kind === "topic" ? TOPIC_TYPE : COMMENT_TYPE,
              )
            : null,
        );
      }

      for (const { key, label } of videoRefsOf(text)) {
        if (post.videos.has(key)) continue;
        post.videos.set(
          key,
          isDemoVideoKey(key)
            ? await context.videos.prepare(
                author.client,
                key,
                label,
                post.kind === "topic" ? TOPIC_TYPE : COMMENT_TYPE,
              )
            : null,
        );
      }

      return richText(
        text,
        context.mention,
        key => {
          const attrs = post.images.get(key);

          return attrs ? { ...attrs } : undefined;
        },
        key => {
          const attrs = post.videos.get(key);

          return attrs ? { ...attrs } : undefined;
        },
      );
    };

    const reactors = members.filter(m => !NON_REACTORS.has(m.handle));
    const react = async (post: Post, wanted: DemoReactions | undefined) => {
      const plan: [DemoReaction, number][] = wanted
        ? (Object.entries(wanted) as [DemoReaction, number][])
        : [["like", Math.floor(random() * 3)]];
      const pool = reactors
        .filter(m => m.handle !== post.authorHandle)
        .sort(() => random() - 0.5);
      const type = post.kind === "topic" ? TOPIC_TYPE : COMMENT_TYPE;
      let count = 0;
      for (const [reaction, wantedCount] of plan) {
        for (const who of pool.splice(0, wantedCount)) {
          await who.client.send(api(CORE_PLUGIN, "/reactions"), {
            body: {
              id: String(post.id),
              pluginId: FORUM_PLUGIN,
              reaction,
              type,
            },
            method: "PUT",
          });
          // Most reactions come within a day, a few up to three days later.
          const at = within(post.at, random() < 0.8 ? 24 : 72);
          timeline.reactions.push({
            at: at.toISOString(),
            id: post.id,
            type,
            userId: who.id,
          });
          context.activity(who.id, at);
          count++;
        }
      }

      return count;
    };

    /** When each edit happens: after the post, never before the previous edit. */
    const editTimes = (post: Post, edits: DemoEdit[], threadEnd: Date) => {
      let previous = post.at;

      return edits.map(change => {
        let at =
          change.after === "end"
            ? new Date(threadEnd.getTime() + (0.5 + random() * 2.5) * HOUR)
            : change.after === undefined
              ? new Date(post.at.getTime() + (3 + random() * 22) * MINUTE)
              : new Date(post.at.getTime() + change.after * HOUR);
        if (at <= previous) at = new Date(previous.getTime() + MINUTE);
        at = clamp(at);
        previous = at;

        return at;
      });
    };

    const applyEdits = async (
      post: Post,
      edits: DemoEdit[] | undefined,
      threadEnd: Date,
    ) => {
      if (!edits || edits.length === 0) return 0;
      const author = member(post.authorHandle);
      const times = editTimes(post, edits, threadEnd);
      for (const [index, change] of edits.entries()) {
        const text =
          change.text ??
          (change.append
            ? `${post.current}\n\n${change.append}`
            : post.current);
        const result = await author.client.send<{ version?: number }>(
          `${post.kind === "topic" ? TOPICS : COMMENTS}/${String(post.id)}`,
          {
            body: {
              expectedVersion: post.version,
              values: {
                body: await documentOf(post, author, text),
                ...(change.title && post.kind === "topic"
                  ? { title: change.title }
                  : {}),
              },
            },
            method: "PATCH",
          },
        );
        const at = times[index] ?? post.at;
        post.current = text;
        post.version = result.version ?? post.version + 1;
        post.stamp.edits.push(at.toISOString());
        context.activity(author.id, at);
      }

      return edits.length;
    };

    // 3. Conversations, oldest first ------------------------------------------
    const reason = await reportReason(context);
    const counts = {
      edits: 0,
      follows: 0,
      images: 0,
      reactions: 0,
      videos: 0,
      replies: 0,
      reports: 0,
    };
    const topics = [...DEMO_TOPICS].sort((a, b) => b.daysAgo - a.daysAgo);

    for (const topic of topics) {
      const author = member(topic.by);
      const forumId = forumIds.get(topic.forum);
      if (forumId === undefined) {
        throw new Error(`Unknown forum "${topic.forum}" in "${topic.title}".`);
      }

      // The day from the data, give or take a few hours.
      const topicAt = clamp(
        new Date(
          now.getTime() -
            topic.daysAgo * scale * 24 * HOUR +
            (random() - 0.5) * 6 * HOUR,
        ),
      );
      const topicPost = newPost("topic", topic.by, topic.text, topicAt);
      const created = await author.client.send<Created>(TOPICS, {
        body: {
          values: {
            body: await documentOf(topicPost, author, topic.text),
            forum: forumId,
            title: topic.title,
          },
        },
        method: "POST",
      });
      topicPost.id = created.id;
      topicPost.stamp.id = created.id;
      topicPost.version = created.version ?? 1;
      timeline.topics.push(topicPost.stamp);
      context.activity(author.id, topicAt);
      // Starting a topic follows it.
      timeline.follows.push({
        at: topicAt.toISOString(),
        topicId: created.id,
        userId: author.id,
      });

      // Replies, each some time after the one before it.
      const replies: Post[] = [];
      let previousAt = topicAt;
      for (const [index, reply] of topic.replies.entries()) {
        const parent = reply.re === undefined ? null : replies[reply.re];
        if (parent === undefined) {
          throw new Error(
            `Reply ${String(index)} of "${topic.title}" answers reply ${String(reply.re)}, which comes later.`,
          );
        }
        const gapHours =
          reply.wait ??
          (index === 0
            ? 0.3 + random() * 5
            : parent
              ? 0.1 + random() * 6
              : 0.2 + random() * 18);
        const at = clamp(new Date(previousAt.getTime() + gapHours * HOUR));
        previousAt = at;

        const who = member(reply.by);
        const post = newPost("comment", reply.by, reply.text, at);
        const comment = await who.client.send<Created>(COMMENTS, {
          body: {
            values: {
              body: await documentOf(post, who, reply.text),
              parent: parent?.id ?? null,
              topic: created.id,
            },
          },
          method: "POST",
        });
        post.id = comment.id;
        post.stamp.id = comment.id;
        post.version = comment.version ?? 1;
        replies.push(post);
        timeline.comments.push(post.stamp);
        context.activity(who.id, at);
        // Replying follows the topic.
        timeline.follows.push({
          at: at.toISOString(),
          topicId: created.id,
          userId: who.id,
        });
        counts.replies++;
      }
      const threadEnd = previousAt;

      // Nobody reacts to the spam itself, only to the replies calling it out.
      if (!topic.reportedBy) {
        counts.reactions += await react(topicPost, topic.react);
      }
      for (const [index, reply] of topic.replies.entries()) {
        const post = replies[index];
        if (post) counts.reactions += await react(post, reply.react);
      }

      for (const handle of topic.followers ?? []) {
        const follower = member(handle);
        await follower.client.send(`${TOPICS}/${String(created.id)}/follow`, {
          body: {},
          method: "PUT",
        });
        const at = within(topicAt, 48);
        timeline.follows.push({
          at: at.toISOString(),
          topicId: created.id,
          userId: follower.id,
        });
        context.activity(follower.id, at);
        counts.follows++;
      }

      // Edits go through the API last, but are dated when they "happened".
      counts.edits += await applyEdits(topicPost, topic.edits, threadEnd);
      for (const [index, reply] of topic.replies.entries()) {
        const post = replies[index];
        if (post)
          counts.edits += await applyEdits(post, reply.edits, threadEnd);
      }

      for (const report of reason ? (topic.reportedBy ?? []) : []) {
        const reporter = member(report.by);
        await reporter.client.send(api(CORE_PLUGIN, "/moderation/reports"), {
          body: {
            description: report.description,
            pluginId: FORUM_PLUGIN,
            reason,
            targetId: String(created.id),
            targetType: TOPIC_TYPE,
          },
          method: "POST",
        });
        const at = within(new Date(topicAt.getTime() + 15 * MINUTE), 2);
        timeline.reports.push({
          at: at.toISOString(),
          topicId: created.id,
          userId: reporter.id,
        });
        context.activity(reporter.id, at);
        counts.reports++;
      }

      for (const post of [topicPost, ...replies]) {
        counts.images += [...post.images.values()].filter(Boolean).length;
        counts.videos += [...post.videos.values()].filter(Boolean).length;
      }
      await context.save();
      log(`topic: ${topic.title}`);
    }

    log(
      `${String(topics.length)} topics, ${String(counts.replies)} replies, ${String(counts.images)} photos${context.images.linked ? " (linked by URL)" : ""}, ${String(counts.videos)} videos${context.videos.linked ? " (linked by URL)" : ""}, ${String(counts.edits)} edits, ${String(counts.reactions)} reactions, ${String(counts.follows)} extra follows, ${String(counts.reports)} reports`,
    );
  },

  backdate: async (sql, { forums, timeline }) => {
    if (timeline.forumsAt && forums.length > 0) {
      await sql(
        `update core_content_containers set "createdAt" = $1::timestamp, "updatedAt" = $1::timestamp where id = any($2::int[])`,
        [timeline.forumsAt, `{${forums.map(forum => forum.id).join(",")}}`],
      );
    }

    // Posts, their revision history ("Edited 2 times"), search entries,
    // mentions, and the notifications about them.
    const posts = [
      ...timeline.topics.map(post => ({
        post,
        table: "forum_topics",
        type: TOPIC_TYPE,
      })),
      ...timeline.comments.map(post => ({
        post,
        table: "forum_comments",
        type: COMMENT_TYPE,
      })),
    ];
    for (const { post, table, type } of posts) {
      const itemId = String(post.id);
      const updatedAt = post.edits.at(-1) ?? post.at;
      await sql(
        `update ${table} set "createdAt" = $1::timestamp, "publishedAt" = $1::timestamp, "updatedAt" = $2::timestamp where id = $3`,
        [post.at, updatedAt, post.id],
      );
      await sql(
        `update core_content_revisions set "createdAt" = $1::timestamp where "contentTypeId" = $2 and "itemId" = $3 and operation in ('create', 'publish')`,
        [post.at, type, itemId],
      );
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
    }

    // Reactions, and the "your post got reactions" notifications grouped per post.
    const groups = new Map<string, { first: string; last: string }>();
    for (const reaction of timeline.reactions) {
      const targetId = String(reaction.id);
      await sql(
        `update core_reactions_entries set "createdAt" = $1::timestamp where "pluginId" = $2 and "targetType" = $3 and "targetId" = $4 and "userId" = $5`,
        [reaction.at, FORUM_PLUGIN, reaction.type, targetId, reaction.userId],
      );
      const key = `${FORUM_PLUGIN}:${reaction.type}:${targetId}`;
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

    // A member follows a topic from their first post in it, or when they chose to.
    const follows = new Map<
      string,
      ForumState["timeline"]["follows"][number]
    >();
    for (const follow of timeline.follows) {
      const key = `${String(follow.topicId)}:${String(follow.userId)}`;
      const known = follows.get(key);
      if (!known || follow.at < known.at) follows.set(key, follow);
    }
    for (const follow of follows.values()) {
      await sql(
        `update core_content_follows set "followedAt" = $1::timestamp, "updatedAt" = $1::timestamp where "contentTypeId" = $2 and "itemId" = $3 and "userId" = $4`,
        [follow.at, TOPIC_TYPE, String(follow.topicId), follow.userId],
      );
    }

    for (const report of timeline.reports) {
      const rows = await sql(
        `update core_moderation_reports set "createdAt" = $1::timestamp, "updatedAt" = $1::timestamp where "pluginId" = $2 and "targetType" = $3 and "targetId" = $4 and "reporterId" = $5 returning id`,
        [
          report.at,
          FORUM_PLUGIN,
          TOPIC_TYPE,
          String(report.topicId),
          report.userId,
        ],
      );
      for (const row of rows) {
        await sql(
          `update core_moderation_report_events set "createdAt" = $1::timestamp where "reportId" = $2`,
          [report.at, Number(row.id)],
        );
      }
    }
  },

  cleanupDatabase: async (sql, { timeline }) => {
    // Deleted topics keep their slugs for redirects, which would stop the next
    // demo run from posting the same titles. Only rows of the demo's own
    // posts that are gone are removed.
    for (const [type, table, posts] of [
      [TOPIC_TYPE, "forum_topics", timeline.topics],
      [COMMENT_TYPE, "forum_comments", timeline.comments],
    ] as const) {
      if (posts.length === 0) continue;
      await sql(
        `delete from core_content_slug_history h where h."contentTypeId" = $1 and h."itemId" = any($2::text[]) and not exists (select 1 from ${table} t where t.id::text = h."itemId")`,
        [type, `{${posts.map(post => String(post.id)).join(",")}}`],
      );
    }
  },

  cleanup: async (admin, state, log) => {
    // Deepest first: a forum with subforums cannot be deleted. Each delete
    // takes the forum's topics, and their replies, with it.
    const forums = [...state.forums].sort((a, b) => b.depth - a.depth);
    for (const { id } of forums) {
      const result = await admin.request(`${FORUMS_ADMIN}/${String(id)}`, {
        body: { content: { action: "delete" } },
        method: "DELETE",
      });
      if (!result.ok && result.status !== 404) {
        log(
          `forum ${String(id)}: ${String(result.status)} ${JSON.stringify(result.data).slice(0, 300)}`,
        );
      }
    }
    log(`forums deleted: ${String(forums.length)}`);

    if (state.roleUploads) {
      const { kinds, roleId } = state.roleUploads;
      const result = await admin.request(
        api(CORE_PLUGIN, `/admin/roles/${String(roleId)}`),
        { body: { editorUploadKinds: kinds }, method: "PATCH" },
      );
      log(
        result.ok
          ? `role ${String(roleId)}: editor uploads back to ${kinds.join(", ") || "none"}`
          : `role ${String(roleId)}: ${String(result.status)} ${JSON.stringify(result.data).slice(0, 300)}`,
      );
    }
  },
});

/**
 * Adds `video` to the default role's editor uploads (AdminCP → Roles →
 * Upload videos in editors) and returns what it was, for cleanup. `null`
 * when it already allowed videos or the roles could not be read.
 */
const allowMemberVideos = async ({
  admin,
  log,
}: DemoContext): Promise<ForumState["roleUploads"]> => {
  const roles = await admin.request<{
    edges?: { default: boolean; editorUploadKinds?: string[]; id: number }[];
  }>(api(CORE_PLUGIN, "/admin/roles/list"));
  const role = roles.data.edges?.find(edge => edge.default);
  if (!roles.ok || !role?.editorUploadKinds) {
    log("roles: could not read the default role; videos may be linked by URL");

    return null;
  }
  if (role.editorUploadKinds.includes("video")) return null;

  const updated = await admin.request(
    api(CORE_PLUGIN, `/admin/roles/${String(role.id)}`),
    {
      body: { editorUploadKinds: [...role.editorUploadKinds, "video"] },
      method: "PATCH",
    },
  );
  if (!updated.ok) {
    log(
      `roles: could not allow videos (${String(updated.status)}); videos will be linked by URL`,
    );

    return null;
  }
  log(`roles: members may upload videos in editors (role ${String(role.id)})`);

  return { kinds: role.editorUploadKinds, roleId: role.id };
};

/** The spam reason, or the first one that needs no details; `null` without any. */
const reportReason = async ({
  admin,
  log,
}: DemoContext): Promise<null | string> => {
  const result = await admin.request<{
    reasons?: { code: string; requiresDetails: boolean }[];
  }>(api(CORE_PLUGIN, "/moderation/reasons"));
  const list = result.data.reasons ?? [];
  const reason =
    list.find(item => /spam/i.test(item.code)) ??
    list.find(item => !item.requiresDetails) ??
    list[0];
  if (!reason) log("no report reasons configured: skipping reports");

  return reason?.code ?? null;
};
