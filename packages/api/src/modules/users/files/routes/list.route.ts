import { and, eq, isNull } from "drizzle-orm";
import z from "zod";

import { buildRoute } from "@/builders";
import { core_files } from "@/database/files";
import {
  listedFile,
  listedFileColumns,
  listFilesRequest,
} from "@/lib/api/file-contracts";
import { parseImageDimensions } from "@/lib/api/upload";
import { CONFIG } from "@/lib/config";
import { notAttachedAsUserImage } from "@/lib/user-images";
import { withPagination, zodPaginationPageInfo } from "@/lib/with-pagination";
import { json } from "@/modules/openapi";
import { requireSignedInUser } from "@/modules/users/passkeys/lib/failure";

export const listUserFilesRoute = buildRoute({
  route: {
    method: "get",
    description: "List files uploaded by the current user.",
    path: "/",
    request: listFilesRequest,
    responses: {
      200: json(
        z.object({
          edges: z.array(listedFile),
          pageInfo: zodPaginationPageInfo,
        }),
        "List of the current user's files",
      ),
      401: {
        description: "Not signed in",
      },
    },
  },
  handler: async c => {
    const user = requireSignedInUser(c.get("user"));

    const query = c.req.valid("query");
    const hasAdapter = !!c.get("core").storage?.adapter;
    const storage = c.get("storage");

    const data = await withPagination({
      params: { query },
      c,
      primaryCursor: core_files.id,
      search: [core_files.name],
      where: and(
        isNull(core_files.mediaTrashedAt),
        isNull(core_files.mediaVersionOf),
        eq(core_files.userId, user.id),
        notAttachedAsUserImage(c.get("db")),
      ),
      query: async ({ cursorSelection, limit, offset, where, orderBy }) =>
        await c
          .get("db")
          .select({
            ...cursorSelection,
            ...listedFileColumns,
          })
          .from(core_files)
          .where(where)
          .orderBy(orderBy)
          .limit(limit)
          .offset(offset),
      table: core_files,
      orderBy: {
        column: query.orderBy
          ? core_files[query.orderBy]
          : core_files.createdAt,
        order: query.order ?? "desc",
      },
    });

    return c.json({
      ...data,
      edges: data.edges.map(({ key, visibility, ...file }) => ({
        ...file,
        // A private file has no public address: the list shows it through the
        // session's own download route.
        url: hasAdapter
          ? visibility === "private"
            ? `${CONFIG.api.origin.replace(/\/$/, "")}/api/@vitnode/core/users/files/${file.id}/download?inline=true`
            : storage.getUrl(key)
          : null,
        dimensions: parseImageDimensions(file.metadata),
      })),
    });
  },
});
