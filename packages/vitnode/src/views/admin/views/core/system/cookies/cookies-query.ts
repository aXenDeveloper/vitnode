import type { CookieConsentSettingsUpdate } from "@vitnode/api/lib/cookie-consent";
import type { CookieConsentAdmin } from "@vitnode/api/modules/admin/site/cookies.schema";

import { queryOptions } from "@tanstack/react-query";
import { manifest } from "@vitnode/api/manifest";

import { fetcherClient } from "@/lib/fetcher-client";
import { RECORD_STALE_TIME } from "@/lib/query-freshness";
import { fetcher } from "@/tanstack/fetcher";
import { AdminRequestError } from "@/views/admin/admin-request";
import { adminQueryRoot } from "@/views/admin/table/query";
import {
  type AdminMutationResult,
  runAdminApiMutation,
} from "@/views/admin/views/core/shared/admin-mutation";

export type { CookieConsentAdmin };

export const adminCookieConsentQueryRoot = adminQueryRoot("cookie-consent");

/** AdminCP → System → Cookies & privacy: saved settings and the registry. */
export const adminCookieConsentQueryOptions = () =>
  queryOptions({
    queryFn: async (): Promise<CookieConsentAdmin> => {
      const response = await fetcher({
        plugin: manifest.id,
        method: "get",
        module: "admin/site",
        path: "/cookies",
      });
      if (!response.ok) {
        throw new AdminRequestError(response.status, "the cookie settings");
      }

      return await response.json();
    },
    queryKey: adminCookieConsentQueryRoot,
    retry: false,
    staleTime: RECORD_STALE_TIME,
  });

export interface CookieConsentSaved {
  changed: boolean;
  policyVersion: string;
  revision: number;
}

/** Saves the settings against the loaded revision. */
export const saveAdminCookieConsent = async (
  body: CookieConsentSettingsUpdate,
): Promise<AdminMutationResult<CookieConsentSaved>> =>
  await runAdminApiMutation({
    expected: 200,
    parse: async response => (await response.json()) as CookieConsentSaved,
    request: async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body },
        method: "put",
        module: "admin/site",
        options: { credentials: "include" },
        path: "/cookies",
      }),
  });
