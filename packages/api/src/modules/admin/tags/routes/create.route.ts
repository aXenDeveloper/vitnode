import { buildRoute } from "@/builders";
import { createContentTag } from "@/content/tags/server/vocabulary";
import { contentTagCreatedEvent } from "@/events/content-tags";
import { auditDiff } from "@/lib/audit/diff";
import { writeAuditLog } from "@/lib/audit/write";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { json } from "@/modules/moderation/moderation.schema";

import { tagErrorResponse } from "../lib/tag-errors";
import {
  adminTagWriteSchema,
  tagCreateBody,
  tagErrorSchema,
} from "../tags.schema";

export const createTagAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.tags.canCreate,
  route: {
    method: "post",
    path: "/create",
    description:
      "Add a tag to the vocabulary (Admin only), optionally recommended or only for some roles (`roleIds`). A label that normalizes to an existing tag's - other case, extra spaces, full-width letters - returns that tag with `created: false` and `200`, its options unchanged.",
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: tagCreateBody } },
      },
    },
    responses: {
      200: json(adminTagWriteSchema, "The tag already existed"),
      201: json(adminTagWriteSchema, "Tag created"),
      400: json(tagErrorSchema, "Invalid label"),
      403: { description: "Access Denied" },
      404: json(tagErrorSchema, "Not found"),
      409: json(tagErrorSchema, "Conflict"),
    },
  },
  handler: async c => {
    const { label, recommended, roleIds } = c.req.valid("json");
    try {
      const result = await c.get("db").transaction(async tx => {
        const written = await createContentTag(tx, {
          label,
          options: { recommended, roleIds },
          userId: c.get("admin")?.user.id ?? null,
        });
        if (written.created) {
          await writeAuditLog(
            c,
            {
              action: "tag.created",
              changes: auditDiff({
                after: {
                  label: written.tag.label,
                  recommended: recommended ?? false,
                  roleIds: roleIds ?? null,
                },
                before: null,
              }),
              target: {
                id: written.tag.id,
                label: written.tag.label,
                type: "tag",
              },
            },
            tx,
          );
        }

        return written;
      });

      const tag = {
        id: result.tag.id,
        label: result.tag.label,
        slug: result.tag.slug,
      };
      if (!result.created) return c.json({ created: false, tag }, 200);

      await c.get("events").emit(contentTagCreatedEvent, {
        label: tag.label,
        slug: tag.slug,
        tagId: tag.id,
      });

      return c.json({ created: true, tag }, 201);
    } catch (error) {
      return tagErrorResponse(c, error);
    }
  },
});
