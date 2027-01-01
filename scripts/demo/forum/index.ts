import type { WrittenRecord } from "../lib/moderation";
import type { PostMedia } from "../lib/post-document";
import type {
  DemoSavedTranslation,
  DemoTranslation,
} from "../lib/translations";
import type { DemoContext, DemoMember, DemoSql } from "../types";
import type { DemoWarning } from "../warnings";
import type {
  DemoEdit,
  DemoFiltered,
  DemoForum,
  DemoModeration,
  DemoReactions,
} from "./conversations";
import type { DemoTagsState } from "./tags";

import {
  backdateFollows,
  backdateNotification,
  backdatePostRecords,
  backdateReactions,
  backdateReports,
  backdateWarnings,
  deleteSlugHistory,
} from "../lib/backdate";
import { answerOf, api, CORE_PLUGIN } from "../lib/client";
import { approveHeld, isHeld, reportReason } from "../lib/moderation";
import { newPostMedia, postDocument } from "../lib/post-document";
import { reactToPost } from "../lib/reactions";
import { saveDemoTranslations } from "../lib/translations";
import { demoViewCount, setDemoViews } from "../lib/views";
import { defineDemoModule } from "../types";
import { issueDemoWarning } from "../warnings";
import { DEMO_FORUMS, DEMO_TOPICS } from "./conversations";
import { castDemoBallot, demoPollInput } from "./polls";
import { cleanupDemoPrefixes, seedDemoPrefixes } from "./prefixes";
import { seedDemoReplyTemplates } from "./reply-templates";
import {
  backdateDemoTags,
  cleanupDemoTagRole,
  cleanupDemoTags,
  demoTagIds,
  demoTopicTags,
  initialDemoTagsState,
  reviewDemoSuggestions,
  seedDemoVocabulary,
} from "./tags";
import { demoTopicAnswers } from "./topic-forms";

const FORUM_PLUGIN = "@vitnode/forum";
const FORUMS_ADMIN = api(FORUM_PLUGIN, "/admin/content/forum_forums");
const TOPICS = api(FORUM_PLUGIN, "/content/topics");
const COMMENTS = api(FORUM_PLUGIN, "/content/comments");
/** The forum module's own topic routes: solutions, polls and pins. */
const FORUM_TOPICS = api(FORUM_PLUGIN, "/forum/topics");
/** A role's plugin settings (AdminCP → Users → Roles → edit role). */
const roleSettingsPath = (roleId: number) =>
  api(CORE_PLUGIN, `/admin/roles/${String(roleId)}/settings`);
const POLL_SETTING_KEYS = ["polls.start", "polls.vote"] as const;
const TOPIC_TYPE = "forum.topic";
const COMMENT_TYPE = "forum.comment";

/** The moderator log entry of a merge or split, by its timeline entry on the original topic. */
const AUDITED_ACTIVITY: Partial<Record<string, string>> = {
  merged_into: "topic.merged",
  split_to: "topic.split",
};

/** The timeline the data's `daysAgo` values are written for. */
const DATA_DAYS = 42;

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

interface PostStamp {
  at: string;
  /** When each edit happened, in order. */
  edits: string[];
  id: number;
  /** Topics only: how often it was opened. */
  views?: number;
}

/** A topic changed at `at`: closed, hidden, or given an answer. */
interface TopicStamp {
  at: string;
  topicId: number;
}

/** A role's Forum poll settings, as the run found them. */
interface PollGrant {
  roleId: number;
  values: { key: string; value: boolean }[];
}

interface ForumState {
  forums: { depth: number; id: number }[];
  /**
   * The poll grants of the roles the run changed, as they were before, so
   * cleanup can put them back. `null` when the run changed nothing.
   */
  pollGrants?: null | PollGrant[];
  /** The topic prefixes the run created. Missing in runs from before them. */
  prefixes?: number[];
  /**
   * The default role's editor upload kinds before the run added `video`, so
   * cleanup can put them back. `null` when the run changed nothing.
   */
  roleUploads?: null | { kinds: string[]; roleId: number };
  /** The topic tags the run added, and the role it let suggest them. */
  tags?: DemoTagsState;
  /** When everything should look like it happened; see `backdate`. */
  timeline: {
    /**
     * Timeline entries under a topic's replies (closed, pinned, moved, ...),
     * in the order the run caused them. Missing in runs from before it.
     */
    activity?: (TopicStamp & { action: string })[];
    /** Best answers, with the reply so the author's notification is found. */
    answers: (TopicStamp & { commentId: number })[];
    closed: TopicStamp[];
    comments: PostStamp[];
    follows: { at: string; topicId: number; userId: number }[];
    forumsAt: null | string;
    hidden: TopicStamp[];
    /** A topic's poll, dated with it, when each member voted, and when staff closed it. */
    polls: (TopicStamp & {
      ballots: { at: string; userId: number }[];
      closedAt?: string;
    })[];
    reactions: {
      at: string;
      id: number;
      type: typeof COMMENT_TYPE | typeof TOPIC_TYPE;
      userId: number;
    }[];
    reports: { at: string; topicId: number; userId: number }[];
    topics: PostStamp[];
    warnings: { at: string; id: number }[];
  };
  /** Saved translations of the posts. Missing in runs from before them. */
  translations?: {
    comments: DemoSavedTranslation[];
    topics: DemoSavedTranslation[];
  };
}

/** A post as the script tracks it: its text, version and when it was written. */
interface Post {
  at: Date;
  authorHandle: string;
  current: string;
  /** Left waiting in the approval queue: nobody else can see it, react or reply. */
  held?: boolean;
  id: number;
  kind: "comment" | "topic";
  media: PostMedia;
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
  kind,
  media: newPostMedia(),
  stamp: { at: at.toISOString(), edits: [], id: 0 },
  version: 1,
});

export const forumDemo = defineDemoModule<ForumState>({
  id: "forum",
  description:
    "Forum tree with subforums and forums that link to the blog and another site, conversations over weeks with nested replies, photos, GIFs, an uploaded video, reactions, follows, edited posts, best answers marked by starters and a moderator, topic prefixes, templates and custom fields, polls of every kind (several questions, ranked, public votes, open and hidden results, scheduled and closed), topics staff merge, split and rename, shared reply templates, topic tags with recommended and team-only tags and members' suggestions (approved, merged and waiting), closed topics, a reported spam topic that staff warn about and hide, a warning for a heated reply, topics written in Polish and in English with saved translations into the other language, and posts the word filters mask, hold for approval or refuse",
  initialState: () => ({
    forums: [],
    pollGrants: null,
    roleUploads: null,
    tags: initialDemoTagsState(),
    timeline: {
      activity: [],
      answers: [],
      closed: [],
      comments: [],
      follows: [],
      forumsAt: null,
      hidden: [],
      polls: [],
      reactions: [],
      reports: [],
      topics: [],
      warnings: [],
    },
    translations: { comments: [], topics: [] },
  }),
  cachePrefixes: [
    `vitnode:cache-entry:${FORUM_PLUGIN}:`,
    `vitnode:cache:${FORUM_PLUGIN}:`,
  ],

  seed: async (context, state) => {
    const { admin, log, member, now, random } = context;
    const { timeline } = state;
    const latest = new Date(now.getTime() - 2 * MINUTE);
    const clamp = (at: Date) => (at > latest ? latest : at);
    const within = (from: Date, hours: number) =>
      clamp(new Date(from.getTime() + random() * hours * HOUR));
    const scale = context.days / DATA_DAYS;
    const activity = (timeline.activity ??= []);
    const translations = (state.translations ??= { comments: [], topics: [] });
    /** A timeline entry the API just wrote, dated when it "happened". */
    const recordActivity = (topicId: number, action: string, at: Date) => {
      activity.push({ action, at: at.toISOString(), topicId });
    };

    state.roleUploads = await allowMemberVideos(context);
    await context.save();
    state.pollGrants = await allowMemberPolls(context);
    await context.save();

    const forumIds = new Map<string, number>();
    const createForums = async (
      forums: DemoForum[],
      parentId: null | number,
      depth: number,
    ) => {
      for (const forum of forums) {
        const created = await admin.send<WrittenRecord>(FORUMS_ADMIN, {
          body: {
            name: forum.name,
            parentId,
            metadata: {
              color: forum.color,
              description: forum.description,
              icon: forum.icon,
              ...(forum.redirectUrl ? { redirectUrl: forum.redirectUrl } : {}),
              ...(forum.resultsBeforeVote
                ? { pollResultsBeforeVote: true }
                : {}),
              ...(forum.solutions ? { solutions: forum.solutions } : {}),
              ...(forum.topicForm
                ? { topicFields: JSON.stringify(forum.topicForm) }
                : {}),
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
    const prefixIds = await seedDemoPrefixes(
      context,
      DEMO_FORUMS,
      forumIds,
      (state.prefixes ??= []),
    );
    const prefixIdOf = (name: string) => {
      const id = prefixIds.get(name);
      if (id === undefined) throw new Error(`No demo prefix "${name}".`);

      return id;
    };
    const hasModerationTools = await seedDemoReplyTemplates(context, forumIds);
    const tags = (state.tags ??= initialDemoTagsState());
    const vocabulary = await seedDemoVocabulary(
      context,
      tags,
      new Date(timeline.forumsAt),
    );

    const counts = {
      answers: 0,
      closed: 0,
      edits: 0,
      moderation: 0,
      hidden: 0,
      polls: 0,
      votes: 0,
      follows: 0,
      images: 0,
      reactions: 0,
      videos: 0,
      replies: 0,
      reports: 0,
      warnings: 0,
      filterApproved: 0,
      filterHeld: 0,
      filterRefused: 0,
      translations: 0,
    };
    /** The editor document for `text`, uploading its photos and clips as `author`. */
    const documentOf = async (post: Post, author: DemoMember, text: string) =>
      await postDocument(context, {
        contentType: post.kind === "topic" ? TOPIC_TYPE : COMMENT_TYPE,
        counts,
        media: post.media,
        text,
        uploader: author,
      });

    /**
     * Writes a post through the word filter and the new-member link rules
     * (`filters.ts`). Refused (`422`): the author tries `filtered.retry` once,
     * then gives up (`null`). Held for approval: staff approve it at once,
     * unless `filtered.keepInQueue` leaves it waiting. Returns what was saved
     * and the text that went through.
     */
    const writeFiltered = async ({
      author,
      contentTypeId,
      filtered,
      label,
      text,
      title,
      write,
    }: {
      author: DemoMember;
      contentTypeId: typeof COMMENT_TYPE | typeof TOPIC_TYPE;
      filtered: DemoFiltered | undefined;
      label: string;
      text: string;
      title?: string;
      write: (attempt: {
        text: string;
        title?: string;
      }) => Promise<{ data: WrittenRecord; ok: boolean; status: number }>;
    }): Promise<null | {
      created: WrittenRecord;
      held: boolean;
      text: string;
    }> => {
      let attempt = { text, title };
      let result = await write(attempt);
      if (result.status === 422 && filtered?.retry) {
        counts.filterRefused++;
        attempt = {
          text: filtered.retry.text,
          title: filtered.retry.title ?? title,
        };
        result = await write(attempt);
      }
      if (result.status === 422) {
        counts.filterRefused++;
        log(`refused by the word filter: ${label}`);

        return null;
      }
      if (!result.ok) {
        throw new Error(`${label} -> ${answerOf(result)}`);
      }
      const created = result.data;
      if (!isHeld(created)) {
        return { created, held: false, text: attempt.text };
      }
      if (filtered?.keepInQueue) {
        counts.filterHeld++;

        return { created, held: true, text: attempt.text };
      }
      const version = await approveHeld(context, {
        author: author.client,
        contentTypeId,
        id: created.id,
        path: contentTypeId === TOPIC_TYPE ? TOPICS : COMMENTS,
      });
      counts.filterApproved++;

      return {
        created: { ...created, version },
        held: false,
        text: attempt.text,
      };
    };

    /** Keeps the post's translation for `backdate`, which stores it. */
    const translate = async (
      post: Post,
      translation: DemoTranslation | undefined,
    ) => {
      if (!translation) return;
      const { locale, text, title } = translation;
      translations[post.kind === "topic" ? "topics" : "comments"].push({
        at: post.stamp.edits.at(-1) ?? post.stamp.at,
        id: post.id,
        locale,
        values: {
          body: await documentOf(post, member(post.authorHandle), text),
          ...(title && post.kind === "topic" ? { title } : {}),
        },
      });
      counts.translations++;
    };

    const react = async (post: Post, wanted: DemoReactions | undefined) => {
      const reactions = await reactToPost(context, {
        authors: [post.authorHandle],
        pluginId: FORUM_PLUGIN,
        target: {
          at: post.at,
          id: post.id,
          type: post.kind === "topic" ? TOPIC_TYPE : COMMENT_TYPE,
        },
        wanted,
        within,
      });
      timeline.reactions.push(...reactions);
      counts.reactions += reactions.length;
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
        const path = post.kind === "topic" ? TOPICS : COMMENTS;
        const result = await author.client.send<WrittenRecord>(
          `${path}/${String(post.id)}`,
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
        post.version = isHeld(result)
          ? await approveHeld(context, {
              author: author.client,
              contentTypeId: post.kind === "topic" ? TOPIC_TYPE : COMMENT_TYPE,
              id: post.id,
              path,
            })
          : (result.version ?? post.version + 1);
        post.stamp.edits.push(at.toISOString());
        if (change.title && post.kind === "topic") {
          recordActivity(post.id, "renamed", at);
        }
        context.activity(author.id, at);
      }

      return edits.length;
    };

    /** The topics posted so far, by their title in the data. */
    const topicIds = new Map<string, number>();
    const threads: { replies: number; stamp: PostStamp }[] = [];

    /** Merges or splits a topic as staff, with every reply as it is now. */
    const restructure = async (
      topicId: number,
      change: Record<string, unknown>,
    ) => {
      const staff = member("staff").client;
      const path = `${FORUM_TOPICS}/${String(topicId)}/restructure`;
      const { expected } = await staff.send<{ expected: unknown }>(path);

      return await staff.send<{ count: number; destinationId: number }>(path, {
        body: { ...change, expected },
        method: "POST",
      });
    };

    /**
     * What staff do to a topic later (`moderation` in the data): pin, unpin,
     * move, retag, retitle, merge and split it through the API, in order.
     * Moves and edits leave a revision, dated with the topic's edits.
     */
    const moderate = async (
      post: Post,
      steps: DemoModeration[] | undefined,
      threadEnd: Date,
      replies: readonly (null | Post)[],
    ) => {
      if (!steps) return 0;
      const staff = member("staff");
      const topicPath = `${TOPICS}/${String(post.id)}`;
      let previous = post.at;
      for (const step of steps) {
        let at =
          step.after === "end"
            ? new Date(threadEnd.getTime() + (1 + random() * 2) * HOUR)
            : new Date(post.at.getTime() + step.after * HOUR);
        if (at <= previous) at = new Date(previous.getTime() + MINUTE);
        at = clamp(at);
        previous = at;

        /** A PATCH of the topic as staff, dated with its edits. */
        const edit = async (values: Record<string, unknown>) => {
          const result = await staff.client.send<WrittenRecord>(topicPath, {
            body: { expectedVersion: post.version, values },
            method: "PATCH",
          });
          post.version = result.version ?? post.version + 1;
          post.stamp.edits.push(at.toISOString());
        };
        switch (step.action) {
          case "merge": {
            const destinationId = topicIds.get(step.into);
            if (destinationId === undefined) {
              throw new Error(`No older topic "${step.into}" to merge into.`);
            }
            await restructure(post.id, { action: "merge", destinationId });
            timeline.closed.push({ at: at.toISOString(), topicId: post.id });
            recordActivity(post.id, "merged_into", at);
            recordActivity(post.id, "closed", at);
            recordActivity(destinationId, "merged_from", at);
            break;
          }
          case "move": {
            const to = forumIds.get(step.to);
            if (to === undefined) {
              throw new Error(`Unknown forum "${step.to}" to move to.`);
            }
            await staff.client.send(`${topicPath}/move`, {
              body: { expectedVersion: post.version, to },
              method: "POST",
            });
            post.version++;
            post.stamp.edits.push(at.toISOString());
            recordActivity(post.id, "moved", at);
            break;
          }
          case "pin":
          case "unpin": {
            const pinned = step.action === "pin";
            await staff.client.send(`${FORUM_TOPICS}/${String(post.id)}/pin`, {
              body: { pinned },
              method: "PUT",
            });
            recordActivity(post.id, pinned ? "pinned" : "unpinned", at);
            break;
          }
          case "prefix":
            await edit({
              prefix: step.prefix === null ? null : prefixIdOf(step.prefix),
            });
            recordActivity(post.id, "prefix_changed", at);
            break;
          case "retag":
            await edit({ tags: demoTagIds(vocabulary, step.tags) });
            recordActivity(post.id, "tags_changed", at);
            break;
          case "retitle":
            await edit({ title: step.title });
            recordActivity(post.id, "renamed", at);
            break;
          case "split": {
            const roots = step.replies.map(index => replies[index]?.id);
            const { count, destinationId } = await restructure(post.id, {
              action: "split",
              introduction: step.introduction,
              roots,
              title: step.title,
            });
            const created = newPost("topic", "staff", step.introduction, at);
            created.id = destinationId;
            created.stamp.id = destinationId;
            timeline.topics.push(created.stamp);
            // Recorded at once, so cleanup finds it even if the run stops here.
            await context.save();
            threads.push({ replies: count, stamp: created.stamp });
            timeline.follows.push({
              at: at.toISOString(),
              topicId: destinationId,
              userId: staff.id,
            });
            recordActivity(post.id, "split_to", at);
            recordActivity(destinationId, "split_from", at);
            await translate(created, step.translation);
            break;
          }
        }
        context.activity(staff.id, at);
      }

      return steps.length;
    };

    const reason = await reportReason(context);
    const topics = DEMO_TOPICS.filter(
      ({ moderation }) =>
        hasModerationTools ||
        !moderation?.some(
          ({ action }) => action === "merge" || action === "split",
        ),
    ).sort((a, b) => b.daysAgo - a.daysAgo);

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
      // Picked, and suggested, once: a write the word filter refuses is
      // retried with the same tags.
      const tagIds = await demoTopicTags({
        at: topicAt,
        author,
        context,
        keys: topic.tags,
        state: tags,
        suggest: topic.suggestTags,
        vocabulary,
      });
      const written = await writeFiltered({
        author,
        contentTypeId: TOPIC_TYPE,
        filtered: topic.filtered,
        label: `topic "${topic.title}"`,
        text: topic.text,
        title: topic.title,
        write: async attempt => {
          const values = {
            body: await documentOf(topicPost, author, attempt.text),
            forum: forumId,
            ...(topic.prefix ? { prefix: prefixIdOf(topic.prefix) } : {}),
            ...(topic.form
              ? { topicAnswers: demoTopicAnswers(topic.form, topicAt) }
              : {}),
            tags: tagIds,
            title: attempt.title,
          };
          if (!topic.poll) {
            return await author.client.request<WrittenRecord>(TOPICS, {
              body: { values },
              method: "POST",
            });
          }

          // A topic with a poll is started through the forum, in one write.
          return await author.client.request<WrittenRecord>(
            `${FORUM_TOPICS}/poll`,
            {
              body: { poll: demoPollInput(topic.poll, now), topic: { values } },
              method: "POST",
            },
          );
        },
      });
      if (!written) {
        if (topic.replies.length > 0) {
          throw new Error(
            `"${topic.title}" is refused by the word filter, so nobody can reply to it.`,
          );
        }
        continue;
      }
      const { created } = written;
      topicPost.current = written.text;
      topicPost.held = written.held;
      topicPost.id = created.id;
      topicPost.stamp.id = created.id;
      topicPost.version = created.version ?? 1;
      topicIds.set(topic.title, created.id);
      timeline.topics.push(topicPost.stamp);
      // Recorded at once, so cleanup finds it even if the run stops here.
      await context.save();
      context.activity(author.id, topicAt);
      // Starting a topic follows it.
      timeline.follows.push({
        at: topicAt.toISOString(),
        topicId: created.id,
        userId: author.id,
      });
      if (topicPost.held) {
        if (topic.replies.length > 0) {
          throw new Error(
            `"${topic.title}" stays in the approval queue, so nobody can reply to it.`,
          );
        }
        // Nobody but the author and the moderators can open it.
        topicPost.stamp.views = 0;
        await translate(topicPost, topic.translation);
        await context.save();
        log(`topic: ${topic.title} (waiting for approval)`);
        continue;
      }

      // Replies, each some time after the one before it. A refused reply
      // leaves a gap, so `re` keeps pointing at the right one.
      const replies: (null | Post)[] = [];
      let previousAt = topicAt;
      for (const [index, reply] of topic.replies.entries()) {
        const parent = reply.re === undefined ? null : replies[reply.re];
        if (reply.re !== undefined && !parent) {
          throw new Error(
            `Reply ${String(index)} of "${topic.title}" answers reply ${String(reply.re)}, which comes later or was refused.`,
          );
        }
        if (parent?.held) {
          throw new Error(
            `Reply ${String(index)} of "${topic.title}" answers a reply still waiting for approval.`,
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
        const writtenReply = await writeFiltered({
          author: who,
          contentTypeId: COMMENT_TYPE,
          filtered: reply.filtered,
          label: `reply ${String(index)} of "${topic.title}"`,
          text: reply.text,
          write: async attempt =>
            await who.client.request<WrittenRecord>(COMMENTS, {
              body: {
                values: {
                  body: await documentOf(post, who, attempt.text),
                  parent: parent?.id ?? null,
                  topic: created.id,
                },
              },
              method: "POST",
            }),
        });
        if (!writtenReply) {
          replies.push(null);
          continue;
        }
        const comment = writtenReply.created;
        post.current = writtenReply.text;
        post.held = writtenReply.held;
        post.id = comment.id;
        post.stamp.id = comment.id;
        post.version = comment.version ?? 1;
        replies.push(post);
        timeline.comments.push(post.stamp);
        // Recorded at once, so cleanup finds it even if the run stops here.
        await context.save();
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
      threads.push({
        replies: replies.filter(post => post && !post.held).length,
        stamp: topicPost.stamp,
      });

      // Nobody reacts to the spam itself, only to the replies calling it out.
      if (!topic.reportedBy) {
        await react(topicPost, topic.react);
      }
      for (const [index, reply] of topic.replies.entries()) {
        const post = replies[index];
        if (post && !post.held) await react(post, reply.react);
      }

      if (topic.poll) {
        const { closedAfter, publicVotes, votes } = topic.poll;
        const ballots: { at: string; userId: number }[] = [];
        const path = `${FORUM_TOPICS}/${String(created.id)}/poll`;
        for (const [handle, picks] of Object.entries(votes)) {
          const voter = member(handle);
          await castDemoBallot({
            path,
            picks,
            publicVotes,
            topicTitle: topic.title,
            voter,
          });
          // Most vote in the first day, the rest over the next two.
          const at = within(topicAt, random() < 0.7 ? 24 : 72);
          ballots.push({ at: at.toISOString(), userId: voter.id });
          context.activity(voter.id, at);
          counts.votes++;
        }
        let closedAt: string | undefined;
        if (closedAfter !== undefined) {
          const staff = member("staff");
          await staff.client.send(`${path}/close`, { method: "POST" });
          const at = clamp(new Date(topicAt.getTime() + closedAfter * HOUR));
          closedAt = at.toISOString();
          context.activity(staff.id, at);
        }
        timeline.polls.push({
          at: topicAt.toISOString(),
          ballots,
          closedAt,
          topicId: created.id,
        });
        counts.polls++;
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
        if (post && !post.held)
          counts.edits += await applyEdits(post, reply.edits, threadEnd);
      }
      counts.moderation += await moderate(
        topicPost,
        topic.moderation,
        threadEnd,
        replies,
      );

      await translate(topicPost, topic.translation);
      for (const [index, reply] of topic.replies.entries()) {
        const post = replies[index];
        if (post) await translate(post, reply.translation);
      }

      const reportIds: number[] = [];
      let lastReportAt = topicAt;
      for (const report of reason ? (topic.reportedBy ?? []) : []) {
        const reporter = member(report.by);
        const filed = await reporter.client.send<WrittenRecord>(
          api(CORE_PLUGIN, "/moderation/reports"),
          {
            body: {
              description: report.description,
              pluginId: FORUM_PLUGIN,
              reason,
              targetId: String(created.id),
              targetType: TOPIC_TYPE,
            },
            method: "POST",
          },
        );
        reportIds.push(filed.id);
        const at = within(new Date(topicAt.getTime() + 15 * MINUTE), 2);
        if (at > lastReportAt) lastReportAt = at;
        timeline.reports.push({
          at: at.toISOString(),
          topicId: created.id,
          userId: reporter.id,
        });
        context.activity(reporter.id, at);
        counts.reports++;
      }

      // Staff step in after the reports, or a few hours after a reply.
      const warn = async (
        post: Post,
        warning: DemoWarning | undefined,
        from: Date,
        reportId?: number,
      ): Promise<Date | null> => {
        if (!warning) return null;
        const id = await issueDemoWarning(context, {
          content: {
            pluginId: FORUM_PLUGIN,
            targetId: post.id,
            targetType: post.kind === "topic" ? TOPIC_TYPE : COMMENT_TYPE,
          },
          reportId,
          userId: member(post.authorHandle).id,
          warning,
        });
        if (id === null) return null;
        const at = within(new Date(from.getTime() + HOUR), 3);
        timeline.warnings.push({ at: at.toISOString(), id });
        context.activity(member("staff").id, at);
        counts.warnings++;

        return at;
      };
      const topicWarnedAt = await warn(
        topicPost,
        topic.warning,
        lastReportAt,
        reportIds[0],
      );
      for (const [index, reply] of topic.replies.entries()) {
        const post = replies[index];
        if (post && !post.held) await warn(post, reply.warning, post.at);
      }

      // The answer first: once a topic is closed its starter can no longer
      // choose one.
      if (topic.answer) {
        const answer = replies[topic.answer.reply];
        if (!answer || answer.held) {
          throw new Error(
            `The answer of "${topic.title}" is reply ${String(topic.answer.reply)}, which was refused or waits for approval.`,
          );
        }
        const chooser = topic.answer.byStaff ? member("staff") : author;
        const solution = `${FORUM_TOPICS}/${String(created.id)}/solution`;
        const { version } = await chooser.client.send<{ version: number }>(
          `${solution}/controls`,
        );
        await chooser.client.send(solution, {
          body: { commentId: answer.id, expectedVersion: version },
          method: "PUT",
        });
        const at =
          topic.answer.after === undefined
            ? within(threadEnd, 4)
            : clamp(new Date(threadEnd.getTime() + topic.answer.after * HOUR));
        timeline.answers.push({
          at: at.toISOString(),
          commentId: answer.id,
          topicId: created.id,
        });
        recordActivity(created.id, "solution_selected", at);
        context.activity(chooser.id, at);
        counts.answers++;
      }

      if (topic.closed) {
        await member("staff").client.send(
          `${TOPICS}/${String(created.id)}/close`,
          { method: "POST" },
        );
        const at = clamp(
          new Date(threadEnd.getTime() + topic.closed.after * HOUR),
        );
        timeline.closed.push({ at: at.toISOString(), topicId: created.id });
        recordActivity(created.id, "closed", at);
        context.activity(member("staff").id, at);
        counts.closed++;

        if (topic.closed.reopenAfter !== undefined) {
          await member("staff").client.send(
            `${TOPICS}/${String(created.id)}/reopen`,
            { method: "POST" },
          );
          const reopenedAt = clamp(
            new Date(at.getTime() + topic.closed.reopenAfter * HOUR),
          );
          // Open again: the topic keeps no close time.
          timeline.closed.pop();
          recordActivity(created.id, "reopened", reopenedAt);
          context.activity(member("staff").id, reopenedAt);
        }
      }

      if (topic.hidden) {
        await member("staff").client.send(
          `${TOPICS}/${String(created.id)}/hide`,
          { body: { reason: topic.hidden.reason }, method: "POST" },
        );
        // After the reports, and the warning that came of them.
        const from = topicWarnedAt ?? lastReportAt;
        const at = clamp(new Date(from.getTime() + topic.hidden.after * HOUR));
        timeline.hidden.push({ at: at.toISOString(), topicId: created.id });
        context.activity(member("staff").id, at);
        counts.hidden++;
      }

      await context.save();
      log(`topic: ${topic.title}`);
    }

    // Staff catch up on the suggestions over the last couple of days.
    await reviewDemoSuggestions(context, tags, vocabulary, index =>
      within(new Date(now.getTime() - (40 - index * 12) * HOUR), 6),
    );

    // Drawn after everything else, so the views leave the rest of a seeded
    // run as it was.
    for (const { replies, stamp } of threads) {
      stamp.views = demoViewCount({
        at: stamp.at,
        now,
        random,
        reactions: timeline.reactions.filter(
          reaction => reaction.type === TOPIC_TYPE && reaction.id === stamp.id,
        ).length,
        replies,
      });
    }
    await context.save();

    log(
      `${String(topics.length)} topics, ${String(counts.replies)} replies, ${String(counts.images)} photos${context.images.linked ? " (linked by URL)" : ""}, ${String(counts.videos)} videos${context.videos.linked ? " (linked by URL)" : ""}, ${String(counts.edits)} edits, ${String(counts.translations)} translations, ${String(counts.answers)} answers, ${String(counts.closed)} closed, ${String(counts.moderation)} staff tidy-ups (pins, moves, titles, tags, merges, splits), ${String(counts.hidden)} hidden, ${String(counts.polls)} polls with ${String(counts.votes)} votes, ${String(counts.reactions)} reactions, ${String(counts.follows)} extra follows, ${String(counts.reports)} reports, ${String(counts.warnings)} warnings; word filter: ${String(counts.filterRefused)} refused, ${String(counts.filterHeld)} left in the queue, ${String(counts.filterApproved)} held and approved`,
    );
  },

  backdate: async (
    sql,
    { forums, tags, timeline, translations },
    readPublic,
  ) => {
    await saveDemoTranslations(
      sql,
      { contentTypeId: TOPIC_TYPE, path: TOPICS, table: "forum_topics" },
      translations?.topics ?? [],
      readPublic,
    );
    await saveDemoTranslations(
      sql,
      { contentTypeId: COMMENT_TYPE, path: COMMENTS, table: "forum_comments" },
      translations?.comments ?? [],
      readPublic,
    );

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
      await sql(
        `update ${table} set "createdAt" = $1::timestamp, "publishedAt" = case when "publishedAt" is null then null else $1::timestamp end, "updatedAt" = $2::timestamp where id = $3`,
        [post.at, post.edits.at(-1) ?? post.at, post.id],
      );
      await sql(
        `update core_content_revisions set "createdAt" = $1::timestamp where "contentTypeId" = $2 and "itemId" = $3 and operation in ('create', 'publish')`,
        [post.at, type, String(post.id)],
      );
      // Edit and title history skip revisions dated before the publish date
      // in their own snapshot.
      await sql(
        `update core_content_revisions set snapshot = jsonb_set(snapshot, '{publication,publishedAt}', to_jsonb($1::text)) where "contentTypeId" = $2 and "itemId" = $3 and snapshot #>> '{publication,publishedAt}' is not null`,
        [post.at, type, String(post.id)],
      );
      await backdatePostRecords(sql, type, post);
    }

    if (tags) await backdateDemoTags(sql, tags, timeline.topics);
    await setDemoViews(sql, TOPIC_TYPE, timeline.topics);
    await backdateReactions(sql, FORUM_PLUGIN, timeline.reactions);
    await backdateFollows(
      sql,
      TOPIC_TYPE,
      timeline.follows.map(({ at, topicId, userId }) => ({
        at,
        itemId: topicId,
        userId,
      })),
    );
    await backdateReports(
      sql,
      { pluginId: FORUM_PLUGIN, targetType: TOPIC_TYPE },
      timeline.reports.map(({ at, topicId, userId }) => ({
        at,
        targetId: topicId,
        userId,
      })),
    );
    await backdateWarnings(sql, timeline.warnings);

    // A moderator's choice also left a moderator log entry.
    for (const { at, commentId, topicId } of timeline.answers) {
      await sql(
        `update forum_topic_solutions set "selectedAt" = $1::timestamp where "topicId" = $2`,
        [at, topicId],
      );
      await sql(
        `update core_audit_logs set "createdAt" = $1::timestamp where "pluginId" = $2 and action like 'solution.%' and "targetId" = $3`,
        [at, FORUM_PLUGIN, String(topicId)],
      );
      await backdateNotification(
        sql,
        "forum.comment_solution",
        `forum.solution:${String(topicId)}:${String(commentId)}`,
        at,
      );
    }
    for (const { at, ballots, closedAt, topicId } of timeline.polls) {
      await sql(
        `update forum_polls set "createdAt" = $1::timestamp, "updatedAt" = $1::timestamp where "topicId" = $2`,
        [at, topicId],
      );
      for (const ballot of ballots) {
        await sql(
          `update forum_poll_ballots b set "createdAt" = $1::timestamp, "updatedAt" = $1::timestamp from forum_polls p where p.id = b."pollId" and p."topicId" = $2 and b."userId" = $3`,
          [ballot.at, topicId, ballot.userId],
        );
      }
      if (closedAt) {
        await sql(
          `update forum_polls set "closedAt" = $1::timestamp, "updatedAt" = $1::timestamp where "topicId" = $2`,
          [closedAt, topicId],
        );
        await sql(
          `update core_audit_logs a set "createdAt" = $1::timestamp from forum_polls p where p."topicId" = $2 and a."pluginId" = $3 and a.action = 'poll.closed' and a."targetId" = p.id::text`,
          [closedAt, topicId, FORUM_PLUGIN],
        );
      }
    }
    for (const { at, topicId } of timeline.closed) {
      await sql(
        `update forum_topics set "closedAt" = $1::timestamp where id = $2`,
        [at, topicId],
      );
    }
    await backdateTopicActivity(sql, timeline.activity ?? []);
    for (const { action, at, topicId } of timeline.activity ?? []) {
      const audited = AUDITED_ACTIVITY[action];
      if (!audited) continue;
      await sql(
        `update core_audit_logs set "createdAt" = $1::timestamp where "pluginId" = $2 and action = $3 and "targetId" = $4`,
        [at, FORUM_PLUGIN, audited, String(topicId)],
      );
    }
    // With the revision and moderator log entry the hide wrote.
    for (const { at, topicId } of timeline.hidden) {
      await sql(
        `update forum_topics set "hiddenAt" = $1::timestamp where id = $2`,
        [at, topicId],
      );
      await sql(
        `update core_content_revisions set "createdAt" = $1::timestamp where "contentTypeId" = $2 and "itemId" = $3 and operation = 'hide'`,
        [at, TOPIC_TYPE, String(topicId)],
      );
      await sql(
        `update core_audit_logs set "createdAt" = $1::timestamp where "contentTypeId" = $2 and "targetId" = $3 and action = 'content.hidden'`,
        [at, TOPIC_TYPE, String(topicId)],
      );
    }
  },

  cleanupDatabase: async (sql, { tags, timeline }) => {
    // After the forums: their topics' associations go with the tags.
    if (tags) await cleanupDemoTags(sql, tags);
    await deleteSlugHistory(
      sql,
      TOPIC_TYPE,
      "forum_topics",
      timeline.topics.map(post => post.id),
    );
    await deleteSlugHistory(
      sql,
      COMMENT_TYPE,
      "forum_comments",
      timeline.comments.map(post => post.id),
    );
  },

  cleanup: async (admin, state, log, refuse) => {
    // Deepest first: a forum with subforums cannot be deleted. Each delete
    // takes the forum's topics, and their replies, with it.
    const forums = [...state.forums].sort((a, b) => b.depth - a.depth);
    for (const { id } of forums) {
      const result = await admin.request(`${FORUMS_ADMIN}/${String(id)}`, {
        body: { content: { action: "delete" } },
        method: "DELETE",
      });
      if (!result.ok && result.status !== 404) {
        refuse(`forum ${String(id)}: ${answerOf(result)}`);
      }
    }
    log(`forums deleted: ${String(forums.length)}`);
    await cleanupDemoPrefixes(admin, state.prefixes ?? [], log, refuse);
    if (state.tags) await cleanupDemoTagRole(admin, state.tags, refuse);

    if (state.pollGrants) {
      let restored = 0;
      for (const { roleId, values } of state.pollGrants) {
        const result = await admin.request(roleSettingsPath(roleId), {
          body: {
            values: values.map(({ key, value }) => ({
              key,
              pluginId: FORUM_PLUGIN,
              value,
            })),
          },
          method: "PUT",
        });
        if (result.ok || result.status === 404) {
          restored++;
        } else {
          refuse(
            `poll settings of role ${String(roleId)}: ${answerOf(result)}`,
          );
        }
      }
      log(`poll settings: ${String(restored)} roles back as they were`);
    }

    if (state.roleUploads) {
      const { kinds, roleId } = state.roleUploads;
      const result = await admin.request(
        api(CORE_PLUGIN, `/admin/roles/${String(roleId)}`),
        { body: { editorUploadKinds: kinds }, method: "PATCH" },
      );
      if (result.ok) {
        log(
          `role ${String(roleId)}: editor uploads back to ${kinds.join(", ") || "none"}`,
        );
      } else if (result.status !== 404) {
        refuse(`role ${String(roleId)}: ${answerOf(result)}`);
      }
    }
  },
});

/**
 * Dates the timeline entries under the topics' replies when the run says
 * they happened. The API wrote them in the order the run recorded them, so
 * each topic's entries of one action are matched up in that order.
 */
const backdateTopicActivity = async (
  sql: DemoSql,
  entries: readonly (TopicStamp & { action: string })[],
): Promise<void> => {
  if (entries.length === 0) return;
  const queues = Map.groupBy(
    entries,
    entry => `${String(entry.topicId)}:${entry.action}`,
  );
  const topicIds = [...new Set(entries.map(entry => entry.topicId))];
  const rows = await sql(
    `select id, "itemId", action from core_content_activity where "contentTypeId" = $1 and "itemId" = any($2::text[]) order by id`,
    [TOPIC_TYPE, `{${topicIds.join(",")}}`],
  );
  for (const row of rows) {
    const next = queues
      .get(`${String(row.itemId)}:${String(row.action)}`)
      ?.shift();
    if (!next) continue;
    await sql(
      `update core_content_activity set "createdAt" = $1::timestamp where id = $2`,
      [next.at, Number(row.id)],
    );
  }
};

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

/**
 * Turns on Start polls and Vote in polls for every member role (AdminCP →
 * Users → Roles → edit role → Forum), in case an admin turned them off; they
 * are on by default. Returns the changed
 * roles' values as they were, for cleanup; `null` when nothing changed or the
 * roles could not be read.
 */
const allowMemberPolls = async ({
  admin,
  log,
}: DemoContext): Promise<ForumState["pollGrants"]> => {
  const roles = await admin.request<{ edges?: { id: number }[] }>(
    api(CORE_PLUGIN, "/admin/roles/list"),
  );
  if (!roles.ok || !roles.data.edges) {
    log(
      `poll settings: could not read the roles (${String(roles.status)}); polls may be refused`,
    );

    return null;
  }

  const before: PollGrant[] = [];
  for (const { id } of roles.data.edges) {
    const current = await admin.request<{
      plugins: {
        groups: { settings: { key: string; value: unknown }[] }[];
        pluginId: string;
      }[];
    }>(roleSettingsPath(id));
    // The Guest role has no poll settings: guests never start or vote.
    const settings =
      current.data.plugins
        ?.find(plugin => plugin.pluginId === FORUM_PLUGIN)
        ?.groups.flatMap(group => group.settings)
        .filter(setting =>
          (POLL_SETTING_KEYS as readonly string[]).includes(setting.key),
        ) ?? [];
    if (!current.ok || settings.length === 0) continue;
    if (settings.every(setting => setting.value === true)) continue;

    const updated = await admin.request(roleSettingsPath(id), {
      body: {
        values: POLL_SETTING_KEYS.map(key => ({
          key,
          pluginId: FORUM_PLUGIN,
          value: true,
        })),
      },
      method: "PUT",
    });
    if (!updated.ok) {
      log(
        `poll settings of role ${String(id)}: could not turn them on (${String(updated.status)})`,
      );
      continue;
    }
    before.push({
      roleId: id,
      values: settings.map(({ key, value }) => ({
        key,
        value: value === true,
      })),
    });
  }
  if (before.length === 0) return null;
  log(`poll settings: ${String(before.length)} roles may start and vote`);

  return before;
};
