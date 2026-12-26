import type { Context } from "hono";

import { z } from "@hono/zod-openapi";
import {
  contentContainerScopeResources,
  resolveContentRowContainer,
} from "@vitnode/api/content/server";
import { resolveStaffPermissions } from "@vitnode/api/lib/check-staff-permission";
import { hasStaffPermission } from "@vitnode/api/lib/staff-permission";
import { and, eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import { buildRoute } from "@/api/builders";
import { forumRef } from "@/content/refs";
import { forum_comments as comments } from "@/database/comments";
import { forum_staff_replies as marks } from "@/database/staff-replies";
import { topicContent } from "@/database/topics";
import { manifest } from "@/manifest.gen";

import { json } from "../lib/json-response";
import {
  eligibleReplyQuery,
  isEligibleAnswer,
} from "../lib/solution-eligibility";
import { loadSolutionTopic } from "../lib/solutions";

const headers = { "Cache-Control": "private, no-store" };
const id = z.coerce.number().int().positive().max(2147483647);
const params = z.object({ id });

const rights = async (c: Context, topicId: number) => {
  const topic = await loadSolutionTopic(c, topicId);
  if (!topic) throw new HTTPException(404);
  const user = c.get("user");
  if (!user) return false;
  const container = await resolveContentRowContainer(
    c,
    c.get("db"),
    topicContent.definition,
    topic,
  );
  if (!container) return false;
  const set = await resolveStaffPermissions(c, { type: "moderator", user });
  return contentContainerScopeResources(container.chain).some(resourceId =>
    hasStaffPermission(set, {
      plugin: manifest.id,
      module: "staff_replies",
      permission: "can_mark",
      resource: { family: forumRef.id, id: resourceId },
    }),
  );
};

export const staffRepliesRoute = buildRoute({
  route: {
    method: "get",
    path: "/topics/{id}/staff-replies",
    description: "Visible official replies and the viewer's marking permission",
    request: { params },
    responses: {
      200: json(
        z.object({ canMark: z.boolean(), ids: z.array(z.number()) }),
        "Staff replies",
      ),
      404: { description: "Topic unavailable" },
    },
  },
  handler: async c => {
    const topicId = c.req.valid("param").id;
    const canMark = await rights(c, topicId);
    const db = c.get("db");
    const eligible = eligibleReplyQuery(db, topicId).as("eligible");
    const rows = await db
      .select({ id: marks.commentId })
      .from(marks)
      .innerJoin(
        eligible,
        and(
          eq(eligible.id, marks.commentId),
          eq(eligible.author, marks.authorId),
          eq(eligible.version, marks.version),
        ),
      )
      .where(eq(marks.topicId, topicId));
    return c.json({ canMark, ids: rows.map(r => r.id) }, 200, headers);
  },
});

export const setStaffReplyRoute = buildRoute({
  route: {
    method: "put",
    path: "/topics/{id}/staff-replies/{commentId}",
    description:
      "Sign your own visible reply as an official response, or remove a staff label",
    request: {
      params: params.extend({ commentId: id }),
      body: {
        required: true,
        content: {
          "application/json": { schema: z.object({ marked: z.boolean() }) },
        },
      },
    },
    responses: {
      200: json(z.object({ marked: z.boolean() }), "Staff reply updated"),
      401: { description: "Sign in" },
      403: { description: "Not permitted" },
      404: { description: "Topic or reply unavailable" },
    },
  },
  handler: async c => {
    const user = c.get("user");
    if (!user) throw new HTTPException(401);
    const { id: topicId, commentId } = c.req.valid("param");
    const { marked } = c.req.valid("json");
    if (!(await rights(c, topicId))) throw new HTTPException(403);
    await c.get("db").transaction(async tx => {
      const [reply] = await tx
        .select({ author: comments.author, version: comments.version })
        .from(comments)
        .where(and(eq(comments.id, commentId), eq(comments.topic, topicId)))
        .for("update");
      if (!reply || !(await isEligibleAnswer(tx, { topicId, commentId })))
        throw new HTTPException(404);
      if (!marked) {
        await tx
          .delete(marks)
          .where(
            and(eq(marks.commentId, commentId), eq(marks.topicId, topicId)),
          );
        return;
      }
      if (reply.author !== user.id) throw new HTTPException(403);
      const data = { topicId, authorId: user.id, version: reply.version };
      await tx
        .insert(marks)
        .values({ commentId, ...data })
        .onConflictDoUpdate({
          target: marks.commentId,
          set: { ...data, markedAt: new Date() },
        });
    });
    return c.json({ marked }, 200, headers);
  },
});
