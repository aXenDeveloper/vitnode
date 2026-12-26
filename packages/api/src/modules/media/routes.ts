import { z } from "@hono/zod-openapi";

import type { MediaPage } from "@/lib/media-contract";

import { buildRoute } from "@/builders";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { json, jsonBody } from "@/modules/openapi";

import { changeMedia } from "./change";
import { listMedia, mediaActor } from "./list";
import { mediaBody, mediaQuery, mediaUpload } from "./rules";
import { storeMedia } from "./upload";

const errors = {
  400: { description: "Unsupported file or malformed request" },
  401: { description: "Sign in required" },
  403: { description: "Insufficient permission or storage quota" },
  404: { description: "File or folder unavailable" },
  409: { description: "In use or changed while open" },
};

export const mediaRoutes = (admin: boolean) => {
  const guard = admin
    ? { adminStaffPermission: coreStaffPermissions.admin.files.canView }
    : {};
  return [
    buildRoute({
      ...guard,
      route: {
        method: "get",
        path: "/media",
        description: "Browse the media library and inspect one listed asset.",
        request: { query: mediaQuery },
        responses: {
          200: json(
            z.custom<MediaPage>().openapi({ type: "object" }),
            "A page of files, folder tree and effective policy",
          ),
          ...errors,
        },
      },
      handler: async c =>
        c.json(
          await listMedia(c, await mediaActor(c, admin), c.req.valid("query")),
          200,
        ),
    }),
    buildRoute({
      ...guard,
      route: {
        method: "post",
        path: "/media",
        description: "Organize media, recover a version, or manage trash.",
        request: { body: jsonBody(mediaBody) },
        responses: {
          200: json(z.object({ id: z.number() }), "First changed item"),
          ...errors,
        },
      },
      handler: async c =>
        c.json(
          {
            id: await changeMedia(
              c,
              await mediaActor(c, admin),
              c.req.valid("json"),
            ),
          },
          200,
        ),
    }),
    buildRoute({
      ...guard,
      route: {
        method: "post",
        path: "/media/upload",
        description: "Upload library media or replace an owned asset.",
        request: {
          body: {
            required: true,
            content: { "multipart/form-data": { schema: mediaUpload } },
          },
        },
        responses: {
          200: json(
            z.object({ id: z.number(), duplicate: z.boolean() }),
            "The stored file or an existing match",
          ),
          ...errors,
        },
      },
      handler: async c =>
        c.json(
          await storeMedia(c, await mediaActor(c, admin), c.req.valid("form")),
          200,
        ),
    }),
  ] as const;
};
