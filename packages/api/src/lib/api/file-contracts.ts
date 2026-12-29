import { z } from "@hono/zod-openapi";

import { core_files } from "@/database/files";
import { zodPaginationQuery } from "@/lib/with-pagination";

const params = z.object({ id: z.string().openapi({ example: "1" }) });
const missingFile = {
  content: { "application/json": { schema: z.object({ error: z.string() }) } },
  description: "File not found",
};

export const deleteFileContract = {
  request: {
    params,
    query: z.object({
      force: z.enum(["true", "false"]).optional(),
    }),
  },
  responses: {
    200: {
      description: "File deleted",
    },
    404: missingFile,
    409: {
      content: {
        "application/json": {
          schema: z.object({
            code: z.string(),
            // `true` means live content points at it, which `force` cannot
            // get past; otherwise `revisions` is what is holding it and
            // `force` releases them.
            content: z.boolean(),
            id: z.number(),
            revisions: z.number(),
          }),
        },
      },
      description:
        "Still referenced by content or by a retained revision, so the file was kept",
    },
  },
};

export const downloadFileContract = {
  request: {
    params,
    query: z.object({
      /** `true` shows an image in the page instead of downloading it. */
      inline: z.enum(["true", "false"]).optional(),
    }),
  },
  responses: {
    200: {
      content: {
        "application/octet-stream": {
          schema: z.string().openapi({ format: "binary", type: "string" }),
        },
      },
      description: "File contents",
    },
    404: missingFile,
  },
};

export const listFilesRequest = {
  query: zodPaginationQuery.extend({
    order: z.enum(["asc", "desc"]).optional(),
    orderBy: z.enum(["name", "size", "createdAt"]).optional(),
    search: z.string().optional(),
  }),
};
export const listedFile = z.object({
  id: z.number(),
  name: z.string(),
  folder: z.string(),
  mimeType: z.string().nullable(),
  size: z.number(),
  metadata: z.record(z.string(), z.unknown()),
  createdAt: z.date(),
  dimensions: z.object({ width: z.number(), height: z.number() }).nullable(),
  url: z.string().nullable(),
});
export const listedFileColumns = {
  id: core_files.id,
  name: core_files.name,
  key: core_files.key,
  visibility: core_files.visibility,
  folder: core_files.folder,
  mimeType: core_files.mimeType,
  size: core_files.size,
  metadata: core_files.metadata,
  createdAt: core_files.createdAt,
};
