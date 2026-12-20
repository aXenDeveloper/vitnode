import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";
import { removeContentTagSuggestedNotifications } from "@/content/tags/server/notification";
import {
  approveContentTag,
  rejectContentTag,
} from "@/content/tags/server/vocabulary";
import {
  contentTagApprovedEvent,
  contentTagRejectedEvent,
} from "@/events/content-tags";
import { writeAuditLog } from "@/lib/audit/write";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { json } from "@/modules/moderation/moderation.schema";
import { queueContentTagReindex } from "@/modules/tags/tasks/tags.tasks";

import { tagErrorResponse } from "../lib/tag-errors";
import {
  adminTagWriteSchema,
  tagErrorSchema,
  tagIdParams,
} from "../tags.schema";

export const approveTagAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.tags.canCreate,
  route: {
    method: "post",
    path: "/{id}/approve",
    description:
      "Approve a member's tag suggestion (Admin only): it joins the vocabulary and shows on the records that suggested it, which are re-indexed in the background. Rename it first to fix its label, or merge it into an existing tag instead.",
    request: { params: tagIdParams },
    responses: {
      200: json(adminTagWriteSchema, "Suggestion approved"),
      403: { description: "Access Denied" },
      404: json(tagErrorSchema, "Not found"),
      409: json(tagErrorSchema, "The tag is not a suggestion"),
    },
  },
  handler: async c => {
    const { id } = c.req.valid("param");
    try {
      const { suggestedBy, tag } = await c.get("db").transaction(async tx => {
        const approved = await approveContentTag(tx, { id });
        await writeAuditLog(
          c,
          {
            action: "tag.approved",
            metadata: { suggestedBy: approved.suggestedBy },
            target: { id, label: approved.tag.label, type: "tag" },
          },
          tx,
        );
        // Its records now show the tag: their documents gain it once the
        // approval is visible.
        await queueContentTagReindex(c, id, undefined, tx);

        return approved;
      });

      await removeContentTagSuggestedNotifications(c, id);
      await c.get("events").emit(contentTagApprovedEvent, {
        label: tag.label,
        slug: tag.slug,
        suggestedBy,
        tagId: id,
      });

      return c.json({ created: false, tag }, 200);
    } catch (error) {
      return tagErrorResponse(c, error);
    }
  },
});

export const rejectTagAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.tags.canCreate,
  route: {
    method: "post",
    path: "/{id}/reject",
    description:
      "Reject a member's tag suggestion (Admin only): the tag is deleted, and so are the records' associations with it. Readers never saw it, so nothing they read changes.",
    request: { params: tagIdParams },
    responses: {
      200: json(
        z.object({ records: z.number().int(), tagId: z.number().int() }),
        "Suggestion rejected",
      ),
      403: { description: "Access Denied" },
      404: json(tagErrorSchema, "Not found"),
      409: json(tagErrorSchema, "The tag is not a suggestion"),
    },
  },
  handler: async c => {
    const { id } = c.req.valid("param");
    try {
      const { records, suggestedBy, tag } = await c
        .get("db")
        .transaction(async tx => {
          const rejected = await rejectContentTag(tx, { id });
          await writeAuditLog(
            c,
            {
              action: "tag.rejected",
              metadata: {
                records: rejected.records,
                suggestedBy: rejected.suggestedBy,
              },
              target: { id, label: rejected.tag.label, type: "tag" },
            },
            tx,
          );

          return rejected;
        });

      await removeContentTagSuggestedNotifications(c, id);
      await c.get("events").emit(contentTagRejectedEvent, {
        label: tag.label,
        slug: tag.slug,
        suggestedBy,
        tagId: id,
      });

      return c.json({ records, tagId: id }, 200);
    } catch (error) {
      return tagErrorResponse(c, error);
    }
  },
});
