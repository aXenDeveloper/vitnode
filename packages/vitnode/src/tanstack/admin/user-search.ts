import { manifest } from "@vitnode/api/manifest";
import { z } from "zod";

import type { AdminSearchUser } from "@/views/admin/layouts/search/search-users";

import { fetcher } from "@/tanstack/fetcher";
import { MAX_SEARCH_RESULTS } from "@/views/admin/layouts/search/constants";
import { readAdminJson } from "@/views/admin/views/core/shared/admin-read";

export const adminUserSearchInputSchema = z.string().trim().min(1).max(128);

/** The members matching a search; none for a search that is not valid. Rejects when the request fails. */
export const readAdminUserSearch = async (
  search: string,
): Promise<AdminSearchUser[]> => {
  const parsed = adminUserSearchInputSchema.safeParse(search);

  if (!parsed.success) return [];

  const response = await fetcher({
    plugin: manifest.id,
    args: {
      query: { first: String(MAX_SEARCH_RESULTS), search: parsed.data },
    },
    method: "get",
    module: "admin/users",
    path: "/list",
    withPagination: true,
  });
  const { edges } = await readAdminJson(response, "the user search");

  return edges.map(({ avatarColor, email, id, name, nameCode }) => ({
    avatarColor,
    email,
    id,
    name,
    nameCode,
  }));
};
