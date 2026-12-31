import type { Context } from "hono";

import { z } from "@hono/zod-openapi";
import {
  CONTENT_SERIAL_MAX,
  ContentPublicWriteInputError,
  richTextToPlainText,
  zodContentConflict,
  zodContentPublicWriteRejection,
} from "@vitnode/api/content";
import {
  createContentAccess,
  createContentPublicWriteService,
  throwContentPublicWriteError,
} from "@vitnode/api/content/server";
import {
  core_reactions,
  core_reactions_entries as entries,
} from "@vitnode/api/database/reactions";
import { getUserRoleIds } from "@vitnode/api/lib/check-staff-permission";
import { resolveRoleNames } from "@vitnode/api/lib/resolve-role-names";
import { and, count, eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import { buildRoute } from "@/api/builders";
import { forum_comments as comments } from "@/database/comments";
import { forum_topic_passages as passages } from "@/database/passages";
import { forum_topics as topics, topicContent } from "@/database/topics";
import { manifest } from "@/manifest.gen";
import {
  duplicatesPublicText,
  passageHint,
  zodPassage,
  zodPassageRule,
  zodPassageView,
} from "@/protected/contract";

import { json } from "../lib/json-response";
import { mayRevealPassage } from "../lib/passage-access";
import { publicComment, publicTopic } from "../lib/public-condition";

const contentTypeId = topicContent.definition.id;
const PRIVATE = { "Cache-Control": "private, no-store" };
const param = z.object({
  id: z.coerce.number().int().positive().max(CONTENT_SERIAL_MAX),
});

/** A role picker lists the current member's own roles, never the staff directory. */
export const passageRolesRoute = buildRoute({
  route: {
    method: "get",
    path: "/passages/roles",
    description: "My roles available as audiences for protected text",
    responses: {
      200: json(
        z.array(
          z.object({
            id: z.number(),
            names: z.array(
              z.object({ languageCode: z.string(), name: z.string() }),
            ),
          }),
        ),
        "My primary and secondary roles",
      ),
      401: { description: "Not signed in" },
    },
  },
  handler: async c => {
    const user = c.get("user");
    if (!user) throw new HTTPException(401);
    const ids = await getUserRoleIds(c, user);
    const names = await resolveRoleNames(c, [...ids]);

    return c.json(
      ids.map(id => ({ id, names: names.get(id) ?? [] })),
      200,
      PRIVATE,
    );
  },
});

/** The protected text is filtered alongside the topic but never added to its fields. */
export const createTopicWithPassageRoute = buildRoute({
  rateLimit: "contentWrite",
  route: {
    method: "post",
    path: "/topics/protected",
    description: "Create a topic with one protected passage in its transaction",
    request: {
      body: {
        content: {
          "application/json": {
            schema: z.object({
              topic: topicContent.schemas.publicWrite.createBody,
              passage: zodPassage,
            }),
          },
        },
        required: true,
      },
    },
    responses: {
      201: json(
        topicContent.schemas.publicWrite.record,
        "The topic without protected text",
      ),
      400: json(zodContentPublicWriteRejection, "Invalid topic or passage"),
      401: json(zodContentPublicWriteRejection, "Not signed in"),
      403: json(
        zodContentPublicWriteRejection,
        "Not allowed to create this topic",
      ),
      404: json(zodContentPublicWriteRejection, "Forum unavailable"),
      409: json(zodContentConflict, "A unique value is taken"),
      422: json(zodContentPublicWriteRejection, "Content refused"),
    },
  },
  handler: async c => {
    const { passage, topic } = c.req.valid("json");
    const { rule } = passage;
    const user = c.get("user");
    if (!user) throw new HTTPException(401);
    const invalid = () =>
      new ContentPublicWriteInputError({
        contentTypeId,
        field: "passage",
        message: "Check the protected text and audience.",
      });

    try {
      if (rule.kind === "roles") {
        const ids = await getUserRoleIds(c, user);
        if (!rule.ids.every(id => ids.includes(id))) throw invalid();
      }
      if (rule.kind === "date" && Date.parse(rule.at) <= Date.now()) {
        throw invalid();
      }
      const record = await createContentPublicWriteService({
        c,
        model: topicContent,
        pluginId: manifest.id,
      }).create(topic.values, {
        contribution: {
          texts: { passage: passage.text },
          write: async (tx, { itemId, texts }) => {
            const checked = zodPassage.safeParse({ rule, text: texts.passage });
            if (!checked.success) throw invalid();
            const { text } = checked.data;
            const body = richTextToPlainText(topic.values.body);
            if (
              duplicatesPublicText(passage.text, topic.values.title, body) ||
              duplicatesPublicText(text, topic.values.title, body)
            )
              throw invalid();

            await tx.insert(passages).values({
              authorId: user.id,
              rule,
              text,
              topicId: Number(itemId),
            });

            // Only the moderator reviewing a held creation receives this field.
            return { review: { passage: text } };
          },
        },
      });

      return c.json(record, 201, PRIVATE);
    } catch (error) {
      return throwContentPublicWriteError(error, {
        action: "create",
        contentTypeId,
      });
    }
  },
});

/** Count live topics and replies to live topics. A hidden or deleted reply never counts. */
const wroteAtLeast = async (c: Context, userId: number, minimum: number) => {
  const db = c.get("db");
  const starts = db
    .select({ id: topics.id })
    .from(topics)
    .where(and(eq(topics.author, userId), publicTopic()))
    .limit(minimum)
    .as("passage_topics");
  const [total] = await db.select({ value: count() }).from(starts);
  const remaining = minimum - (total?.value ?? 0);
  if (!remaining) return true;
  const replies = db
    .select({ id: comments.id })
    .from(comments)
    .innerJoin(topics, eq(topics.id, comments.topic))
    .where(and(eq(comments.author, userId), publicComment(), publicTopic()))
    .limit(remaining)
    .as("passage_replies");
  const [posted] = await db.select({ value: count() }).from(replies);

  return posted?.value === remaining;
};

/** A private request only. Fetch the text column after admission, never in the hint query. */
export const passageViewerRoute = buildRoute({
  route: {
    method: "get",
    path: "/topics/{id}/protected",
    description:
      "Read a protected passage hint or request its text as the current viewer",
    request: {
      params: param,
      query: z.object({ reveal: z.enum(["0", "1"]) }),
    },
    responses: {
      200: json(zodPassageView, "Hint and authorized text, otherwise null"),
      400: { description: "Invalid topic id or query" },
    },
  },
  handler: async c => {
    const { id } = c.req.valid("param");
    const { reveal } = c.req.valid("query");
    const db = c.get("db");
    const user = c.get("user");
    const empty = { hint: null, text: null };
    // Missing topics and topics without passages share the empty response.
    const [row] = await db
      .select({
        authorId: passages.authorId,
        forum: topics.forum,
        rule: passages.rule,
      })
      .from(passages)
      .innerJoin(topics, eq(passages.topicId, topics.id))
      .where(and(eq(topics.id, id), publicTopic()))
      .limit(1);
    if (
      !row ||
      !(await createContentAccess(c).canRecord(topicContent, id, "read"))
    ) {
      return c.json(empty, 200, PRIVATE);
    }
    const parsed = zodPassageRule.safeParse(row.rule);
    if (!parsed.success) return c.json(empty, 200, PRIVATE);
    const rule = parsed.data;
    const hint = passageHint(rule);
    const locked = { hint, text: null };
    if (reveal !== "1") return c.json(locked, 200, PRIVATE);

    const allowed = await mayRevealPassage(rule, {
      author: user?.id === row.authorId,
      member: Boolean(user),
      now: Date.now(),
      roles: async () => (user ? await getUserRoleIds(c, user) : []),
      replied: async () => {
        if (!user) return false;
        const [reply] = await db
          .select({ id: comments.id })
          .from(comments)
          .where(
            and(
              eq(comments.topic, id),
              eq(comments.author, user.id),
              publicComment(),
            ),
          )
          .limit(1);

        return !!reply;
      },
      reacted: async () => {
        if (!user) return false;
        const [entry] = await db
          .select({ id: entries.id })
          .from(entries)
          .innerJoin(core_reactions, eq(core_reactions.id, entries.reactionId))
          .where(
            and(
              eq(entries.pluginId, manifest.id),
              eq(entries.targetType, contentTypeId),
              eq(entries.targetId, String(id)),
              eq(entries.userId, user.id),
              eq(core_reactions.enabled, true),
            ),
          )
          .limit(1);

        return !!entry;
      },
      wroteAtLeast: async minimum =>
        !!user && (await wroteAtLeast(c, user.id, minimum)),
    });
    if (!allowed) return c.json(locked, 200, PRIVATE);

    // Check publication and the authorized forum again in case of a move or hide.
    const [result] = await db
      .select({ text: passages.text })
      .from(passages)
      .innerJoin(topics, eq(topics.id, passages.topicId))
      .where(
        and(
          eq(topics.id, id),
          eq(topics.forum, row.forum),
          eq(passages.authorId, row.authorId),
          publicTopic(),
        ),
      )
      .limit(1);

    return c.json({ hint, text: result?.text ?? null }, 200, PRIVATE);
  },
});
