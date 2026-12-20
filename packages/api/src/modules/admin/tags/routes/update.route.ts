import { eq } from "drizzle-orm";

import { buildRoute } from "@/builders";
import {
  CONTENT_TAG_ERROR_CODES,
  ContentTagError,
  renameContentTag,
  setContentTagOptions,
} from "@/content/tags/server/vocabulary";
import { core_tags } from "@/database/tags";
import {
  contentTagOptionsChangedEvent,
  contentTagUpdatedEvent,
} from "@/events/content-tags";
import { auditDiff } from "@/lib/audit/diff";
import { writeAuditLog } from "@/lib/audit/write";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { json } from "@/modules/moderation/moderation.schema";
import { queueContentTagReindex } from "@/modules/tags/tasks/tags.tasks";

import { tagErrorResponse } from "../lib/tag-errors";
import {
  adminTagWriteSchema,
  tagErrorSchema,
  tagIdParams,
  tagUpdateBody,
} from "../tags.schema";

export const updateTagAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.tags.canEdit,
  route: {
    method: "patch",
    path: "/{id}",
    description:
      "Rename a tag, or change whether it is recommended and which roles may add it (`roleIds`, `null` for everyone), or both (Admin only). A new slug keeps the old one as an alias, so shared links still resolve; tagged records are re-indexed in the background. Options never change what readers see.",
    request: {
      params: tagIdParams,
      body: {
        required: true,
        content: { "application/json": { schema: tagUpdateBody } },
      },
    },
    responses: {
      200: json(adminTagWriteSchema, "Tag updated"),
      400: json(tagErrorSchema, "Invalid label"),
      403: { description: "Access Denied" },
      404: json(tagErrorSchema, "Not found"),
      409: json(tagErrorSchema, "Another tag has this label"),
    },
  },
  handler: async c => {
    const { id } = c.req.valid("param");
    const { label, recommended, roleIds } = c.req.valid("json");
    try {
      const result = await c.get("db").transaction(async tx => {
        const renamed =
          label === undefined
            ? null
            : await renameContentTag(tx, { id, label });
        const options =
          recommended === undefined && roleIds === undefined
            ? null
            : await setContentTagOptions(tx, {
                id,
                options: { recommended, roleIds },
              });
        const [tag] = await tx
          .select({
            id: core_tags.id,
            label: core_tags.label,
            slug: core_tags.slug,
          })
          .from(core_tags)
          .where(eq(core_tags.id, id))
          .limit(1);
        if (!tag) {
          throw new ContentTagError(
            CONTENT_TAG_ERROR_CODES.notFound,
            "The tag does not exist.",
          );
        }

        if (renamed?.changed) {
          await writeAuditLog(
            c,
            {
              action: "tag.updated",
              changes: auditDiff({
                after: { label: renamed.tag.label, slug: renamed.tag.slug },
                before: {
                  label: renamed.before.label,
                  slug: renamed.before.slug,
                },
              }),
              target: { id, label: tag.label, type: "tag" },
            },
            tx,
          );
          // Committed with the rename, so the documents are re-stamped once
          // the new label is visible - never before.
          await queueContentTagReindex(c, id, undefined, tx);
        }
        if (options?.changed) {
          await writeAuditLog(
            c,
            {
              action: "tag.options_changed",
              changes: auditDiff({
                after: options.after,
                before: options.before,
              }),
              target: { id, label: tag.label, type: "tag" },
            },
            tx,
          );
        }

        return { options, renamed, tag };
      });

      const { options, renamed, tag } = result;
      if (renamed?.changed) {
        await c.get("events").emit(contentTagUpdatedEvent, {
          label: renamed.tag.label,
          previousLabel: renamed.before.label,
          previousSlug: renamed.before.slug,
          slug: renamed.tag.slug,
          tagId: id,
        });
      }
      if (options?.changed) {
        await c.get("events").emit(contentTagOptionsChangedEvent, {
          label: tag.label,
          recommended: options.after.recommended,
          roleIds: options.after.roleIds,
          slug: tag.slug,
          tagId: id,
        });
      }

      return c.json({ created: false, tag }, 200);
    } catch (error) {
      return tagErrorResponse(c, error);
    }
  },
});
