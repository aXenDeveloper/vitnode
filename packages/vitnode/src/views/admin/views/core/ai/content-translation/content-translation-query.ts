import { queryOptions } from "@tanstack/react-query";
import { manifest } from "@vitnode/api/manifest";

import type { AdminIdentity } from "@/views/admin/views/core/shared/admin-scope";

import { RECORD_STALE_TIME } from "@/lib/query-freshness";
import { fetcher } from "@/tanstack/fetcher";
import { runAdminAction } from "@/views/admin/views/core/shared/admin-mutation";
import { readAdminJson } from "@/views/admin/views/core/shared/admin-read";
import { adminScopedQueryKey } from "@/views/admin/views/core/shared/admin-scope";

import { ADMIN_AI_SCREEN } from "../ai-query";

const fetchContentTranslationSettings = async () => {
  const response = await fetcher({
    plugin: manifest.id,
    method: "get",
    module: "admin/ai",
    path: "/content-translation",
  });

  return await readAdminJson(response, "the automatic translation settings");
};

export type AdminContentTranslation = Awaited<
  ReturnType<typeof fetchContentTranslationSettings>
>;

export type AdminContentTranslationInput = Omit<
  AdminContentTranslation,
  "languages" | "modelReady" | "requestsPerMinute" | "stats"
>;

export const adminContentTranslationQueryOptions = ({
  adminUserId,
}: {
  adminUserId: AdminIdentity;
}) =>
  queryOptions({
    queryFn: fetchContentTranslationSettings,
    queryKey: adminScopedQueryKey(
      ADMIN_AI_SCREEN,
      adminUserId,
      "content-translation",
    ),
    retry: false,
    staleTime: RECORD_STALE_TIME,
  });

export const updateAdminContentTranslation = async (
  body: AdminContentTranslationInput,
) =>
  await runAdminAction(
    async () =>
      await fetcher({
        plugin: manifest.id,
        args: { body },
        method: "put",
        module: "admin/ai",
        path: "/content-translation",
      }),
  );
