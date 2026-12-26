import { z } from "@hono/zod-openapi";
import { and, eq, isNull } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import { buildRoute } from "@/builders";
import { core_files as files } from "@/database/files";
import { ALT_IMAGE_MEDIA_TYPES } from "@/lib/ai/alt-actions";
import {
  DESCRIBE_MEDIA,
  describeMediaAction,
  SEARCH_MEDIA,
  searchMediaAction,
} from "@/lib/ai/media-action";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { json, jsonBody } from "@/modules/openapi";

import { mediaActor } from "./list";

export const mediaSuggestions = (admin: boolean) =>
  buildRoute({
    ...(admin
      ? { adminStaffPermission: coreStaffPermissions.admin.files.canEditAlt }
      : {}),
    route: {
      method: "post",
      path: "/media/suggest",
      description:
        "Suggest metadata and a focal point for an owned public image on request.",
      request: {
        body: jsonBody(
          z.object({
            id: z.number().int().positive(),
            language: z.string().regex(/^[a-zA-Z-]{2,30}$/),
          }),
        ),
      },
      responses: {
        200: json(describeMediaAction.outputSchema, "Suggestions to review"),
        403: { description: "Unavailable action" },
        404: { description: "Unavailable image" },
      },
    },
    handler: async c => {
      const actor = await mediaActor(c, admin);
      if (!actor.policy.ai) throw new HTTPException(403);
      const { id, language } = c.req.valid("json");
      const [file] = await c
        .get("db")
        .select({ key: files.key, mimeType: files.mimeType })
        .from(files)
        .where(
          and(
            eq(files.id, id),
            eq(files.userId, actor.id),
            eq(files.visibility, "public"),
            isNull(files.mediaVersionOf),
            isNull(files.mediaTrashedAt),
          ),
        );
      if (
        !file ||
        !z.enum(ALT_IMAGE_MEDIA_TYPES).safeParse(file.mimeType).success
      )
        throw new HTTPException(404);
      const { prepareImage } = await import("@/lib/ai/alt");
      const image = await prepareImage(c, file);
      if (!image) throw new HTTPException(404);
      const result = await c.get("ai").run({
        action: DESCRIBE_MEDIA,
        input: {
          image: image.bytes,
          mediaType: image.mediaType,
          language,
          actor: actor.id,
        },
        resource: { type: "file", id },
        signal: c.req.raw.signal,
      });
      c.header("Cache-Control", "private, no-store");
      return c.json(result.output, 200);
    },
  });

export const mediaSearchTerms = (admin: boolean) =>
  buildRoute({
    ...(admin
      ? { adminStaffPermission: coreStaffPermissions.admin.files.canView }
      : {}),
    route: {
      method: "post",
      path: "/media/search-terms",
      description: "Expand a member's search phrase without sending any files.",
      request: {
        body: jsonBody(z.object({ phrase: z.string().trim().min(1).max(255) })),
      },
      responses: {
        200: json(searchMediaAction.outputSchema, "Related keywords"),
        403: { description: "Unavailable action" },
      },
    },
    handler: async c => {
      const actor = await mediaActor(c, admin);
      if (!actor.policy.ai) throw new HTTPException(403);
      const result = await c.get("ai").run({
        action: SEARCH_MEDIA,
        input: { actor: actor.id, phrase: c.req.valid("json").phrase },
        signal: c.req.raw.signal,
      });
      c.header("Cache-Control", "private, no-store");
      return c.json(result.output, 200);
    },
  });
