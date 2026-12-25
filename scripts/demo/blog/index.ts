import type { DemoReactions } from "../forum/conversations";
import type { WrittenRecord } from "../lib/moderation";
import type { PostMedia } from "../lib/post-document";
import type { DemoSavedTranslation } from "../lib/translations";
import type { DemoMember } from "../types";
import type { DemoArticle } from "./articles";

import {
  backdateFollows,
  backdatePostRecords,
  backdateReactions,
  backdateReports,
  backdateWarnings,
  deleteSlugHistory,
} from "../lib/backdate";
import { answerOf, api, CORE_PLUGIN } from "../lib/client";
import { ADMIN_EDITOR_UPLOAD } from "../lib/images";
import { approveHeld, isHeld, reportReason } from "../lib/moderation";
import { newPostMedia, postDocument } from "../lib/post-document";
import { reactToPost } from "../lib/reactions";
import { saveDemoTranslations } from "../lib/translations";
import { demoViewCount, setDemoViews } from "../lib/views";
import { defineDemoModule } from "../types";
import { issueDemoWarning } from "../warnings";
import { DEMO_ARTICLES, DEMO_BLOG_CATEGORIES } from "./articles";
import { SPOTLIGHT_ARTICLES } from "./showcase";

const BLOG_PLUGIN = "@vitnode/blog";
const ADMIN = api(BLOG_PLUGIN, "/admin/content");
const CATEGORIES_ADMIN = `${ADMIN}/categories`;
const POSTS_ADMIN = `${ADMIN}/posts`;
const ARTICLES = api(BLOG_PLUGIN, "/content/blog");
const COMMENTS = api(BLOG_PLUGIN, "/content/comments");
const POST_TYPE = "blog.post";
const COMMENT_TYPE = "blog.comment";

/** The timeline the data's `daysAgo` values are written for. */
const DATA_DAYS = 42;

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

interface Stamp {
  at: string;
  /** When each edit happened, in order. */
  edits: string[];
  id: number;
  /** Articles only. Missing in runs from before it. */
  title?: string;
  /** Articles only: how often it was opened. */
  views?: number;
}

interface BlogState {
  categories: number[];
  /** Articles this run created, published or not, for cleanup. */
  articles: number[];
  /** When everything should look like it happened; see `backdate`. */
  timeline: {
    /** Published articles only: drafts and scheduled ones keep their dates. */
    articles: Stamp[];
    categoriesAt: null | string;
    comments: Stamp[];
    follows: { at: string; articleId: number; userId: number }[];
    reactions: {
      at: string;
      id: number;
      type: typeof COMMENT_TYPE | typeof POST_TYPE;
      userId: number;
    }[];
    reports: { at: string; commentId: number; userId: number }[];
    warnings: { at: string; id: number }[];
  };
  /** Saved translations of the comments. Missing in runs from before them. */
  translations?: DemoSavedTranslation[];
}

interface Created {
  id: number;
  version?: number;
}

export const blogDemo = defineDemoModule<BlogState>({
  id: "blog",
  description:
    "Blog categories and long-form articles with covers, co-authors, rich formatting, photos, a video, Polish translations, an edit, a scheduled article and a draft, plus threaded comments in English and Polish with saved translations, reactions, follows and a reported spam comment its author is warned for",
  initialState: () => ({
    articles: [],
    categories: [],
    timeline: {
      articles: [],
      categoriesAt: null,
      comments: [],
      follows: [],
      reactions: [],
      reports: [],
      warnings: [],
    },
    translations: [],
  }),
  cachePrefixes: [
    `vitnode:cache-entry:${BLOG_PLUGIN}:`,
    `vitnode:cache:${BLOG_PLUGIN}:`,
  ],

  // Category names are unique, so a second blog cannot sit next to the first.
  conflict: async (admin, runs) => {
    const { edges } = await admin.send<{
      edges: { id: number; localizedValues?: { name?: string } }[];
    }>(`${CATEGORIES_ADMIN}?first=100`);
    const names = new Set(
      DEMO_BLOG_CATEGORIES.flatMap(({ name, namePl }) => [name, namePl]),
    );
    const taken = edges.filter(({ localizedValues }) =>
      names.has(localizedValues?.name ?? ""),
    );
    if (taken.length === 0) return null;

    return {
      runId: runs.find(({ state }) =>
        taken.some(({ id }) => state.categories.includes(id)),
      )?.runId,
      what: `blog categories already exist (${taken.map(({ localizedValues }) => localizedValues?.name).join(", ")})`,
    };
  },

  seed: async (context, state) => {
    const { admin, log, member, now, random } = context;
    const { timeline } = state;
    const commentTranslations = (state.translations ??= []);
    const latest = new Date(now.getTime() - 2 * MINUTE);
    const clamp = (at: Date) => (at > latest ? latest : at);
    const within = (from: Date, hours: number) =>
      clamp(new Date(from.getTime() + random() * hours * HOUR));
    const scale = context.days / DATA_DAYS;

    let polish = true;
    const categoryIds = new Map<string, number>();
    for (const category of DEMO_BLOG_CATEGORIES) {
      const create = async (withPolish: boolean) =>
        await admin.request<Created>(`${CATEGORIES_ADMIN}/localized`, {
          body: {
            translations: [
              { locale: "en", values: { name: category.name } },
              ...(withPolish
                ? [{ locale: "pl", values: { name: category.namePl } }]
                : []),
            ],
            values: { color: category.color },
          },
          method: "POST",
        });
      let created = await create(polish);
      if (!created.ok && polish) {
        // An install without Polish refuses the whole save; English alone it takes.
        const retry = await create(false);
        if (retry.ok) {
          polish = false;
          log("categories: no Polish language installed, English only");
        }
        created = retry;
      }
      if (!created.ok) {
        throw new Error(
          `Could not create blog category "${category.name}": ${answerOf(created)}`,
        );
      }
      categoryIds.set(category.key, created.data.id);
      state.categories.push(created.data.id);
      await context.save();
    }
    const oldest = Math.max(
      ...DEMO_ARTICLES.filter(article => !article.status).map(a => a.daysAgo),
    );
    timeline.categoriesAt = new Date(
      now.getTime() - (oldest * scale * 24 + 30) * HOUR,
    ).toISOString();
    log(`categories: ${String(state.categories.length)}`);

    const counts = {
      articles: 0,
      comments: 0,
      covers: 0,
      edits: 0,
      follows: 0,
      images: 0,
      reactions: 0,
      reports: 0,
      translations: 0,
      videos: 0,
      warnings: 0,
    };
    let coversFailed = false;

    /**
     * The editor document for `text`, uploading its photos and clips as
     * `uploader`: the admin's AdminCP session for articles, the commenter's
     * own for comments.
     */
    const documentOf = async (
      media: PostMedia,
      text: string,
      uploader: { client: DemoMember["client"]; route?: string },
      contentType: string,
    ) =>
      await postDocument(context, {
        contentType,
        counts,
        media,
        text,
        uploader,
      });
    const asAdmin = { client: admin, route: ADMIN_EDITOR_UPLOAD };

    /** The cover photo's `core_files.id`, uploaded through the article form's field. */
    const uploadCover = async (
      article: DemoArticle,
    ): Promise<null | number> => {
      if (!article.cover || coversFailed) return null;
      const file = await context.images.file(article.cover.image);
      if (!file) return null;
      const form = new FormData();
      form.set("file", file);
      const result = await admin.request<{ id: number }>(
        `${POSTS_ADMIN}/uploads/coverImage`,
        { form, method: "POST" },
      );
      if (!result.ok) {
        coversFailed = true;
        log(
          `covers: upload failed (${answerOf(result)}). Check the storage adapter; articles go out without covers.`,
        );

        return null;
      }
      counts.covers++;

      return result.data.id;
    };

    const react = async (
      target: {
        at: Date;
        id: number;
        type: typeof COMMENT_TYPE | typeof POST_TYPE;
      },
      authors: string[],
      wanted: DemoReactions | undefined,
    ) => {
      const reactions = await reactToPost(context, {
        authors,
        pluginId: BLOG_PLUGIN,
        target,
        wanted,
        within,
      });
      timeline.reactions.push(...reactions);
      counts.reactions += reactions.length;
    };

    /** When an edit happens: `after` hours after the post, or once the comments go quiet. */
    const editAt = (from: Date, after: "end" | number | undefined, end: Date) =>
      clamp(
        after === "end"
          ? new Date(end.getTime() + (0.5 + random() * 2.5) * HOUR)
          : after === undefined
            ? new Date(from.getTime() + (3 + random() * 22) * MINUTE)
            : new Date(from.getTime() + after * HOUR),
      );

    const reason = await reportReason(context);
    const articles = [...DEMO_ARTICLES].sort((a, b) => b.daysAgo - a.daysAgo);
    const discussed: { comments: number; stamp: Stamp }[] = [];
    for (const article of articles) {
      const authors = article.authors.map(member);
      const [lead] = authors;
      if (!lead) throw new Error(`"${article.title}" has no author.`);
      const categoryId = article.categories.map(key => {
        const id = categoryIds.get(key);
        if (id === undefined) {
          throw new Error(`Unknown category "${key}" in "${article.title}".`);
        }

        return id;
      });

      // The day from the data, give or take a few hours.
      const at = clamp(
        new Date(
          now.getTime() -
            article.daysAgo * scale * 24 * HOUR +
            (random() - 0.5) * 6 * HOUR,
        ),
      );
      const media = newPostMedia();
      const coverImage = await uploadCover(article);
      const content = await documentOf(media, article.text, asAdmin, POST_TYPE);
      const translations = [
        {
          locale: "en",
          values: {
            content,
            coverImageAlt: article.cover?.alt ?? null,
            title: article.title,
          },
        },
        ...(article.pl && polish
          ? [
              {
                locale: "pl",
                values: {
                  content: await documentOf(
                    media,
                    article.pl.text,
                    asAdmin,
                    POST_TYPE,
                  ),
                  coverImageAlt: article.cover?.altPl ?? null,
                  title: article.pl.title,
                },
              },
            ]
          : []),
      ];
      const created = await admin.send<Created>(`${POSTS_ADMIN}/localized`, {
        body: {
          translations,
          values: {
            authorId: authors.map(author => author.id),
            categoryId,
            ...(coverImage === null ? {} : { coverImage }),
          },
        },
        method: "POST",
      });
      state.articles.push(created.id);
      // Recorded at once, so cleanup finds it even if the run stops here.
      await context.save();
      counts.articles++;

      if (article.status === "draft") {
        log(`article (draft): ${article.title}`);
        continue;
      }
      if (article.status === "scheduled") {
        const scheduledFor = new Date(
          now.getTime() + article.daysAgo * 24 * HOUR,
        );
        scheduledFor.setUTCHours(8, 0, 0, 0);
        await admin.send(`${POSTS_ADMIN}/${String(created.id)}/schedule`, {
          body: { action: "publish", scheduledFor: scheduledFor.toISOString() },
          method: "POST",
        });
        log(
          `article (scheduled for ${scheduledFor.toISOString().slice(0, 16)}): ${article.title}`,
        );
        continue;
      }

      // Publishing the article publishes every language it was written in.
      await admin.send(`${POSTS_ADMIN}/${String(created.id)}/publish`, {
        method: "POST",
      });
      const stamp: Stamp = {
        at: at.toISOString(),
        edits: [],
        id: created.id,
        title: article.title,
      };
      timeline.articles.push(stamp);
      for (const author of authors) context.activity(author.id, at);

      // Comments, each some time after the one before it.
      const comments: {
        at: Date;
        current: string;
        id: number;
        media: PostMedia;
        stamp: Stamp;
        version: number;
      }[] = [];
      let previousAt = at;
      for (const [index, comment] of article.comments.entries()) {
        const parent = comment.re === undefined ? null : comments[comment.re];
        if (parent === undefined) {
          throw new Error(
            `Comment ${String(index)} on "${article.title}" answers comment ${String(comment.re)}, which comes later.`,
          );
        }
        const gapHours =
          comment.wait ??
          (index === 0
            ? 0.5 + random() * 6
            : parent
              ? 0.1 + random() * 6
              : 0.3 + random() * 20);
        const commentAt = clamp(
          new Date(previousAt.getTime() + gapHours * HOUR),
        );
        previousAt = commentAt;

        const who = member(comment.by);
        const commentMedia = newPostMedia();
        const result = await who.client.send<WrittenRecord>(COMMENTS, {
          body: {
            values: {
              article: created.id,
              body: await documentOf(
                commentMedia,
                comment.text,
                { client: who.client },
                COMMENT_TYPE,
              ),
              parent: parent?.id ?? null,
            },
          },
          method: "POST",
        });
        const version = isHeld(result)
          ? await approveHeld(context, {
              author: who.client,
              contentTypeId: COMMENT_TYPE,
              id: result.id,
              path: COMMENTS,
            })
          : (result.version ?? 1);
        const commentStamp: Stamp = {
          at: commentAt.toISOString(),
          edits: [],
          id: result.id,
        };
        comments.push({
          at: commentAt,
          current: comment.text,
          id: result.id,
          media: commentMedia,
          stamp: commentStamp,
          version,
        });
        timeline.comments.push(commentStamp);
        await context.save();
        context.activity(who.id, commentAt);
        // Commenting follows the article, for members with auto-follow on.
        timeline.follows.push({
          articleId: created.id,
          at: commentAt.toISOString(),
          userId: who.id,
        });
        counts.comments++;
      }
      const lastComment = previousAt;
      discussed.push({ comments: comments.length, stamp });

      await react(
        { at, id: created.id, type: POST_TYPE },
        article.authors,
        article.react,
      );
      for (const [index, comment] of article.comments.entries()) {
        const post = comments[index];
        // Nobody reacts to spam, only to the replies calling it out.
        if (!post || comment.reportedBy) continue;
        await react(
          { at: post.at, id: post.id, type: COMMENT_TYPE },
          [comment.by],
          comment.react,
        );
      }

      for (const handle of article.followers ?? []) {
        const follower = member(handle);
        await follower.client.send(`${ARTICLES}/${String(created.id)}/follow`, {
          body: {},
          method: "PUT",
        });
        const followAt = within(at, 48);
        timeline.follows.push({
          articleId: created.id,
          at: followAt.toISOString(),
          userId: follower.id,
        });
        context.activity(follower.id, followAt);
        counts.follows++;
      }

      // Edits go through the API last, but are dated when they "happened".
      let currentText = article.text;
      for (const change of article.edits ?? []) {
        if (!change.append) {
          throw new Error(
            `An edit of "${article.title}" has no \`append\`: articles only take appended text.`,
          );
        }
        currentText = `${currentText}\n\n${change.append}`;
        const { edges } = await admin.send<{
          edges: { locale: string; version: number }[];
        }>(`${POSTS_ADMIN}/${String(created.id)}/translations`);
        const english = edges.find(edge => edge.locale === "en");
        await admin.send(`${POSTS_ADMIN}/${String(created.id)}/localized`, {
          body: {
            translations: [
              {
                ...(english ? { expectedVersion: english.version } : {}),
                locale: "en",
                values: {
                  content: await documentOf(
                    media,
                    currentText,
                    asAdmin,
                    POST_TYPE,
                  ),
                },
              },
            ],
          },
          method: "PUT",
        });
        const editedAt = editAt(at, change.after, lastComment);
        stamp.edits.push(editedAt.toISOString());
        context.activity(lead.id, editedAt);
        counts.edits++;
      }
      for (const [index, comment] of article.comments.entries()) {
        const post = comments[index];
        if (!post) continue;
        const who = member(comment.by);
        let previous = post.at;
        for (const change of comment.edits ?? []) {
          const text =
            change.text ??
            (change.append
              ? `${post.current}\n\n${change.append}`
              : post.current);
          const result = await who.client.send<WrittenRecord>(
            `${COMMENTS}/${String(post.id)}`,
            {
              body: {
                expectedVersion: post.version,
                values: {
                  body: await documentOf(
                    post.media,
                    text,
                    { client: who.client },
                    COMMENT_TYPE,
                  ),
                },
              },
              method: "PATCH",
            },
          );
          post.current = text;
          post.version = isHeld(result)
            ? await approveHeld(context, {
                author: who.client,
                contentTypeId: COMMENT_TYPE,
                id: post.id,
                path: COMMENTS,
              })
            : (result.version ?? post.version + 1);
          let editedAt = editAt(post.at, change.after, lastComment);
          if (editedAt <= previous) {
            editedAt = clamp(new Date(previous.getTime() + MINUTE));
          }
          previous = editedAt;
          post.stamp.edits.push(editedAt.toISOString());
          context.activity(who.id, editedAt);
          counts.edits++;
        }
      }

      for (const [index, comment] of article.comments.entries()) {
        const post = comments[index];
        if (!post || !comment.translation) continue;
        const { locale, text } = comment.translation;
        commentTranslations.push({
          at: post.stamp.edits.at(-1) ?? post.stamp.at,
          id: post.id,
          locale,
          values: {
            body: await documentOf(
              post.media,
              text,
              { client: member(comment.by).client },
              COMMENT_TYPE,
            ),
          },
        });
        counts.translations++;
      }

      for (const [index, comment] of article.comments.entries()) {
        const post = comments[index];
        if (!post) continue;
        const reportIds: number[] = [];
        let lastReportAt = post.at;
        for (const report of reason ? (comment.reportedBy ?? []) : []) {
          const reporter = member(report.by);
          const filed = await reporter.client.send<Created>(
            api(CORE_PLUGIN, "/moderation/reports"),
            {
              body: {
                description: report.description,
                pluginId: BLOG_PLUGIN,
                reason,
                targetId: String(post.id),
                targetType: COMMENT_TYPE,
              },
              method: "POST",
            },
          );
          reportIds.push(filed.id);
          const reportAt = within(new Date(post.at.getTime() + 10 * MINUTE), 2);
          if (reportAt > lastReportAt) lastReportAt = reportAt;
          timeline.reports.push({
            at: reportAt.toISOString(),
            commentId: post.id,
            userId: reporter.id,
          });
          context.activity(reporter.id, reportAt);
          counts.reports++;
        }

        // Staff step in after the reports; the warning resolves the first.
        if (!comment.warning) continue;
        const warningId = await issueDemoWarning(context, {
          content: {
            pluginId: BLOG_PLUGIN,
            targetId: post.id,
            targetType: COMMENT_TYPE,
          },
          reportId: reportIds[0],
          userId: member(comment.by).id,
          warning: comment.warning,
        });
        if (warningId === null) continue;
        const warnedAt = within(new Date(lastReportAt.getTime() + HOUR), 3);
        timeline.warnings.push({ at: warnedAt.toISOString(), id: warningId });
        context.activity(member("staff").id, warnedAt);
        counts.warnings++;
      }

      await context.save();
      log(`article: ${article.title}`);
    }

    // Drawn after everything else, so the views leave the rest of a seeded
    // run as it was. Articles are read more than they are discussed.
    for (const { comments, stamp } of discussed) {
      stamp.views = demoViewCount({
        at: stamp.at,
        now,
        random,
        reactions: timeline.reactions.filter(
          reaction => reaction.type === POST_TYPE && reaction.id === stamp.id,
        ).length,
        replies: comments,
        weight: 2.5,
      });
    }
    await context.save();

    log(
      `${String(counts.articles)} articles, ${String(counts.covers)} covers, ${String(counts.comments)} comments, ${String(counts.images)} photos${context.images.linked ? " (linked by URL)" : ""}, ${String(counts.videos)} videos${context.videos.linked ? " (linked by URL)" : ""}, ${String(counts.edits)} edits, ${String(counts.translations)} comment translations, ${String(counts.reactions)} reactions, ${String(counts.follows)} extra follows, ${String(counts.reports)} reports, ${String(counts.warnings)} warnings`,
    );
  },

  analytics: ({ timeline }) => ({
    viewed: {
      contentTypeId: POST_TYPE,
      records: timeline.articles.map(({ at, id, title, views }) => ({
        at,
        id,
        readers: title === undefined ? undefined : SPOTLIGHT_ARTICLES[title],
        views: views ?? 0,
      })),
    },
  }),

  posts: ({ timeline }) => [
    {
      ids: timeline.articles.map(({ id }) => id),
      table: "blog_posts",
      type: POST_TYPE,
    },
    {
      ids: timeline.comments.map(({ id }) => id),
      table: "blog_comments",
      type: COMMENT_TYPE,
    },
  ],

  backdate: async (sql, { categories, timeline, translations }, readPublic) => {
    await saveDemoTranslations(
      sql,
      { contentTypeId: COMMENT_TYPE, path: COMMENTS, table: "blog_comments" },
      translations ?? [],
      readPublic,
    );

    if (timeline.categoriesAt && categories.length > 0) {
      const ids = `{${categories.join(",")}}`;
      await sql(
        `update blog_categories set "createdAt" = $1::timestamp, "updatedAt" = $1::timestamp where id = any($2::int[])`,
        [timeline.categoriesAt, ids],
      );
      await sql(
        `update blog_categories_translations set "createdAt" = $1::timestamp, "updatedAt" = $1::timestamp where "itemId" = any($2::int[])`,
        [timeline.categoriesAt, ids],
      );
    }

    // Articles and comments, every language of them, their revision history,
    // search entries, mentions and the notifications about them.
    for (const article of timeline.articles) {
      const updatedAt = article.edits.at(-1) ?? article.at;
      // Written a few hours before it went out.
      const createdAt = new Date(
        new Date(article.at).getTime() - 3 * HOUR,
      ).toISOString();
      await sql(
        `update blog_posts set "createdAt" = $1::timestamp, "publishedAt" = $2::timestamp, "updatedAt" = $3::timestamp where id = $4`,
        [createdAt, article.at, updatedAt, article.id],
      );
      await sql(
        `update blog_posts_translations set "createdAt" = $1::timestamp, "publishedAt" = $2::timestamp, "updatedAt" = $3::timestamp where "itemId" = $4`,
        [createdAt, article.at, updatedAt, article.id],
      );
    }
    for (const comment of timeline.comments) {
      await sql(
        `update blog_comments set "createdAt" = $1::timestamp, "publishedAt" = $1::timestamp, "updatedAt" = $2::timestamp where id = $3`,
        [comment.at, comment.edits.at(-1) ?? comment.at, comment.id],
      );
    }

    const posts = [
      ...timeline.articles.map(post => ({ post, type: POST_TYPE })),
      ...timeline.comments.map(post => ({ post, type: COMMENT_TYPE })),
    ];
    for (const { post, type } of posts) {
      await sql(
        `update core_content_revisions set "createdAt" = $1::timestamp where "contentTypeId" = $2 and "itemId" = $3 and operation <> 'update'`,
        [post.at, type, String(post.id)],
      );
      await backdatePostRecords(sql, type, post);
    }

    await setDemoViews(sql, POST_TYPE, timeline.articles);
    await backdateReactions(sql, BLOG_PLUGIN, timeline.reactions);
    await backdateFollows(
      sql,
      POST_TYPE,
      timeline.follows.map(({ articleId, at, userId }) => ({
        at,
        itemId: articleId,
        userId,
      })),
    );
    await backdateReports(
      sql,
      { pluginId: BLOG_PLUGIN, targetType: COMMENT_TYPE },
      timeline.reports.map(({ at, commentId, userId }) => ({
        at,
        targetId: commentId,
        userId,
      })),
    );
    await backdateWarnings(sql, timeline.warnings);
  },

  cleanupDatabase: async (sql, { articles, timeline }) => {
    await deleteSlugHistory(sql, POST_TYPE, "blog_posts", articles);
    await deleteSlugHistory(
      sql,
      COMMENT_TYPE,
      "blog_comments",
      timeline.comments.map(comment => comment.id),
    );
  },

  cleanup: async (admin, state, log) => {
    // Articles first - a category that still has articles cannot be deleted.
    // Each delete takes the article's comments with it.
    let deleted = 0;
    for (const id of state.articles) {
      const current = await admin.request<{ version?: number }>(
        `${POSTS_ADMIN}/${String(id)}`,
      );
      if (current.status === 404) continue;
      const result = await admin.request(`${POSTS_ADMIN}/${String(id)}`, {
        body: { expectedVersion: current.data.version ?? 1 },
        method: "DELETE",
      });
      if (result.ok) deleted++;
      else if (result.status !== 404) {
        log(`article ${String(id)}: ${answerOf(result)}`);
      }
    }
    log(`articles deleted: ${String(deleted)}`);

    for (const id of state.categories) {
      const result = await admin.request(`${CATEGORIES_ADMIN}/${String(id)}`, {
        method: "DELETE",
      });
      if (!result.ok && result.status !== 404) {
        log(`category ${String(id)}: ${answerOf(result)}`);
      }
    }
    log(`categories deleted: ${String(state.categories.length)}`);
  },
});
