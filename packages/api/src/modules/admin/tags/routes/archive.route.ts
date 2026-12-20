import type { Context } from "hono";

import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";
import { setContentTagArchived } from "@/content/tags/server/vocabulary";
import {
  contentTagArchivedEvent,
  contentTagRestoredEvent,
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

const archiveBody = z.object({ archived: z.boolean() });

const setArchived = async (c: Context, id: number, archived: boolean) => {
  const result = await c.get("db").transaction(async tx => {
    const changed = await setContentTagArchived(tx, { archived, id });
    if (changed.changed) {
      await writeAuditLog(
        c,
        {
          action: archived ? "tag.archived" : "tag.restored",
          target: { id, label: changed.tag.label, type: "tag" },
        },
        tx,
      );
      await queueContentTagReindex(c, id, undefined, tx);
    }

    return changed;
  });

  if (result.changed) {
    await c
      .get("events")
      .emit(archived ? contentTagArchivedEvent : contentTagRestoredEvent, {
        label: result.tag.label,
        slug: result.tag.slug,
        tagId: id,
      });
  }

  return result;
};

export const archiveTagAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.tags.canArchive,
  route: {
    method: "post",
    path: "/{id}/archive",
    description:
      "Archive (`archived: true`) or restore a tag (Admin only). An archived tag leaves the picker, record chips and suggestions; its associations and revision history stay, and restoring brings them back.",
    request: {
      params: tagIdParams,
      body: {
        required: true,
        content: { "application/json": { schema: archiveBody } },
      },
    },
    responses: {
      200: json(adminTagWriteSchema, "Tag archived or restored"),
      403: { description: "Access Denied" },
      404: json(tagErrorSchema, "Not found"),
      409: json(tagErrorSchema, "A merged tag cannot change"),
    },
  },
  handler: async c => {
    const { id } = c.req.valid("param");
    const { archived } = c.req.valid("json");
    try {
      const { tag } = await setArchived(c, id, archived);

      return c.json({ created: false, tag }, 200);
    } catch (error) {
      return tagErrorResponse(c, error);
    }
  },
});
