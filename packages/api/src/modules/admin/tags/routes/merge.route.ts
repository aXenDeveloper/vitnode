import { z } from "@hono/zod-openapi";
import { inArray } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { removeContentTagSuggestedNotifications } from "@/content/tags/server/notification";
import {
  contentTagUsage,
  startContentTagMerge,
} from "@/content/tags/server/vocabulary";
import { core_tags } from "@/database/tags";
import { contentTagMergedEvent } from "@/events/content-tags";
import { writeAuditLog } from "@/lib/audit/write";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { json } from "@/modules/moderation/moderation.schema";
import { queueContentTagMerge } from "@/modules/tags/tasks/tags.tasks";

import { tagErrorResponse } from "../lib/tag-errors";
import {
  adminTagMergePreviewSchema,
  tagErrorSchema,
  tagIdParams,
  tagMergeBody,
} from "../tags.schema";

export const mergePreviewTagAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.tags.canMerge,
  route: {
    method: "get",
    path: "/{id}/merge-preview",
    description:
      "What merging this tag into `targetId` would do: how many records carry each, how many carry both and how many the target ends up with (Admin only).",
    request: {
      params: tagIdParams,
      query: z.object({ targetId: z.coerce.number().int().positive() }),
    },
    responses: {
      200: json(adminTagMergePreviewSchema, "Merge preview"),
      403: { description: "Access Denied" },
      404: json(tagErrorSchema, "Not found"),
    },
  },
  handler: async c => {
    const { id } = c.req.valid("param");
    const { targetId } = c.req.valid("query");
    const db = c.get("db");
    const rows = await db
      .select({
        id: core_tags.id,
        label: core_tags.label,
        slug: core_tags.slug,
      })
      .from(core_tags)
      .where(inArray(core_tags.id, [id, targetId]));
    const source = rows.find(row => row.id === id);
    const target = rows.find(row => row.id === targetId);
    if (!source || !target || id === targetId) {
      return c.json(
        { code: "TAG_NOT_FOUND", message: "The tag does not exist." },
        404,
      );
    }

    const { overlap, usage } = await contentTagUsage(db, [id, targetId]);
    const sourceUsage = usage.get(id) ?? 0;
    const targetUsage = usage.get(targetId) ?? 0;

    return c.json(
      {
        overlap,
        result: sourceUsage + targetUsage - overlap,
        source: { ...source, usage: sourceUsage },
        target: { ...target, usage: targetUsage },
      },
      200,
    );
  },
});

export const mergeTagAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.tags.canMerge,
  route: {
    method: "post",
    path: "/{id}/merge",
    description:
      "Merge this tag into `targetId` (Admin only) - also how a member's suggestion becomes an existing tag. Links and search filters for the source resolve to the target at once; its associations move in background batches, shown as `pendingMerge` until done. Merging into a merged tag, or into itself, is refused.",
    request: {
      params: tagIdParams,
      body: {
        required: true,
        content: { "application/json": { schema: tagMergeBody } },
      },
    },
    responses: {
      202: json(
        z.object({ sourceId: z.number().int(), targetId: z.number().int() }),
        "Merge started",
      ),
      403: { description: "Access Denied" },
      404: json(tagErrorSchema, "Not found"),
      409: json(tagErrorSchema, "The merge is not possible"),
    },
  },
  handler: async c => {
    const { id } = c.req.valid("param");
    const { targetId } = c.req.valid("json");
    try {
      const { source, target } = await c.get("db").transaction(async tx => {
        const merged = await startContentTagMerge(tx, {
          sourceId: id,
          targetId,
        });
        await writeAuditLog(
          c,
          {
            action: "tag.merged",
            metadata: { targetId, targetLabel: merged.target.label },
            target: { id, label: merged.source.label, type: "tag" },
          },
          tx,
        );
        // In the merge's transaction: the job exists exactly when the merge
        // committed, and the pending count it works down is visible at once.
        await queueContentTagMerge(c, id, tx);

        return merged;
      });

      // A suggestion merged into an existing tag stops waiting for staff.
      if (source.status === "pending") {
        await removeContentTagSuggestedNotifications(c, source.id);
      }
      await c.get("events").emit(contentTagMergedEvent, {
        sourceId: source.id,
        sourceSlug: source.slug,
        targetId: target.id,
        targetSlug: target.slug,
      });

      return c.json({ sourceId: source.id, targetId: target.id }, 202);
    } catch (error) {
      return tagErrorResponse(c, error);
    }
  },
});
