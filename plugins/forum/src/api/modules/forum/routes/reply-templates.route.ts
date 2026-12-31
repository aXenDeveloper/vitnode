import type { Context } from "hono";

import { z } from "@hono/zod-openapi";
import {
  contentContainerScopeResources,
  createContentAccess,
  resolveContentRowContainer,
} from "@vitnode/api/content/server";
import { resolveStaffPermissions } from "@vitnode/api/lib/check-staff-permission";
import { hasStaffPermission } from "@vitnode/api/lib/staff-permission";
import { and, eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import { buildRoute } from "@/api/builders";
import { forumReplyTemplateChangedEvent } from "@/api/event-definitions";
import { forumRef } from "@/content/refs";
import { forum_reply_templates as templates } from "@/database/reply-templates";
import { topicContent } from "@/database/topics";
import { manifest } from "@/manifest.gen";
import {
  REPLY_TEMPLATE_LIMIT,
  zodReplyTemplateChange,
  zodReplyTemplates,
} from "@/reply-templates";

import { json } from "../lib/json-response";

const headers = { "Cache-Control": "private, no-store" };
const params = z.object({ forumId: z.coerce.number().int().positive() });
const responses = {
  200: json(zodReplyTemplates, "Moderator reply templates for this forum"),
  400: { description: "Invalid input" },
  401: { description: "Not signed in" },
  403: { description: "Missing moderator grant" },
  404: { description: "No readable forum" },
};

const access = async (c: Context, forumId: number, write = false) => {
  const user = c.get("user");
  if (!user) throw new HTTPException(401);
  if (!(await createContentAccess(c).canScope(forumRef.id, forumId, "read"))) {
    throw new HTTPException(404);
  }
  const container = await resolveContentRowContainer(
    c,
    c.get("db"),
    topicContent.definition,
    { forum: forumId },
  );
  if (!container) throw new HTTPException(404);
  const permissions = await resolveStaffPermissions(c, {
    type: "moderator",
    user,
  });
  const granted = (permission: "can_use" | "can_manage") =>
    contentContainerScopeResources(container.chain).some(id =>
      hasStaffPermission(permissions, {
        plugin: manifest.id,
        module: "templates",
        permission,
        resource: { family: forumRef.id, id },
      }),
    );
  const canManage = granted("can_manage");
  if (!canManage && (write || !granted("can_use")))
    throw new HTTPException(403);
  return { actorId: user.id, canManage };
};

const library = async (c: Context, forumId: number) => {
  const [row] = await c
    .get("db")
    .select({ items: templates.items, version: templates.version })
    .from(templates)
    .where(eq(templates.forumId, forumId))
    .limit(1);
  return row ?? { items: [], version: 0 };
};

const read = buildRoute({
  route: {
    method: "get",
    path: "/forums/{forumId}/reply-templates",
    description: "List shared replies available to moderators of this forum",
    request: { params },
    responses,
  },
  handler: async c => {
    const { forumId } = c.req.valid("param");
    const { canManage } = await access(c, forumId);
    return c.json({ ...(await library(c, forumId)), canManage }, 200, headers);
  },
});

const change = buildRoute({
  route: {
    method: "post",
    path: "/forums/{forumId}/reply-templates",
    description: "Create, update or delete one shared reply in this forum",
    request: {
      params,
      body: {
        content: {
          "application/json": {
            schema: z.object({
              expectedVersion: z.number().int().nonnegative(),
              change: zodReplyTemplateChange,
            }),
          },
        },
        required: true,
      },
    },
    responses: {
      ...responses,
      409: { description: "Reload the template list before trying again" },
      422: { description: "The forum has reached the template limit" },
    },
  },
  handler: async c => {
    const { forumId } = c.req.valid("param");
    const { actorId, canManage } = await access(c, forumId, true);
    const { expectedVersion, change: edit } = c.req.valid("json");
    const current = await library(c, forumId);
    if (expectedVersion !== current.version) throw new HTTPException(409);

    const items = [...current.items];
    const templateId = edit.action === "create" ? crypto.randomUUID() : edit.id;
    const index = items.findIndex(item => item.id === templateId);
    if (edit.action !== "create" && index < 0) throw new HTTPException(409);
    if (edit.action === "delete") items.splice(index, 1);
    else {
      const item = { id: templateId, title: edit.title, body: edit.body };
      if (edit.action === "create") {
        if (items.length >= REPLY_TEMPLATE_LIMIT) throw new HTTPException(422);
        items.push(item);
      } else items[index] = item;
    }

    // Keep an empty versioned row on the last delete. A stale browser must
    // never be able to recreate an old list by starting at zero again.
    const version = expectedVersion + 1;
    const db = c.get("db");
    const [saved] =
      expectedVersion === 0
        ? await db
            .insert(templates)
            .values({ forumId, version, items })
            .onConflictDoNothing({ target: templates.forumId })
            .returning({ version: templates.version })
        : await db
            .update(templates)
            .set({ version, items })
            .where(
              and(
                eq(templates.forumId, forumId),
                eq(templates.version, expectedVersion),
              ),
            )
            .returning({ version: templates.version });
    if (!saved) throw new HTTPException(409);
    await c.get("events").emit(forumReplyTemplateChangedEvent, {
      action: edit.action,
      actorId,
      forumId,
      templateId,
      version,
    });
    return c.json({ items, version, canManage }, 200, headers);
  },
});

export const replyTemplateRoutes = [read, change] as const;
