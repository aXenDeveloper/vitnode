import { queryOptions } from "@tanstack/react-query";
import { manifest } from "@vitnode/api/manifest";

import { RECORD_STALE_TIME } from "@/lib/query-freshness";
import { fetcher } from "@/tanstack/fetcher";
import { AdminRequestError } from "@/views/admin/admin-request";
import { adminQueryRoot } from "@/views/admin/table/query";

/** One AI model the "test AI" dialog can be pointed at. */
export interface AdminIntegrationModel {
  id: string;
  name: string;
}

/** Redacted state of one service key. Never carries a value. */
export interface AdminServiceSecret {
  mode: "dedicated" | "development" | "legacy" | "unconfigured";
  purpose: "cron" | "internal" | "revalidation";
  reason: null | string;
  rotation: "active" | "expired" | "none";
  shared: boolean;
  status: "configured" | "invalid" | "missing";
}

export interface AdminIntegrations {
  ai: { active: boolean; models: AdminIntegrationModel[] };
  captcha: {
    active: boolean;
    type: "cloudflare_turnstile" | "recaptcha_v3" | null;
  };
  contentPreview: { active: boolean; contentTypes: number };
  cron: {
    active: boolean;
    jobs: number;
    lastRun: null | string;
    overdueJobs: number;
    secure: boolean;
    stale: boolean;
  };
  email: { active: boolean };
  queue: {
    active: boolean;
    cronStale: boolean;
    pending: number;
    processing: number;
    tasks: number;
  };
  redis: { active: boolean; configuredButDown: boolean };
  serviceSecrets: {
    purposes: AdminServiceSecret[];
    revalidationOrigins: number;
  };
  storage: { active: boolean };
  websocket: { active: boolean; crossInstance: boolean };
  webUrl: { configured: boolean };
}

/** The read, as arguments to whichever fetcher is carrying it. */
/** How the board's data is actually fetched. */
export type IntegrationsFetcher = () => Promise<AdminIntegrations>;

/** The board's data, over whichever transport the host hands in. */
export const fetchIntegrations: IntegrationsFetcher = async () => {
  const response = await fetcher({
    plugin: manifest.id,
    method: "get",
    module: "admin/debug",
    path: "/integrations",
  });

  if (!response.ok) {
    throw new AdminRequestError(response.status, "the integrations board");
  }

  return await response.json();
};

/** The cache entry the board reads and writes. */
export const integrationsQueryKey = adminQueryRoot("integrations");

export const integrationsQueryOptions = () =>
  queryOptions({
    queryFn: async () => await fetchIntegrations(),
    queryKey: integrationsQueryKey,
    retry: false,
    /** {@link RECORD_STALE_TIME} - An integration changes when an administrator configures it. */
    staleTime: RECORD_STALE_TIME,
  });
