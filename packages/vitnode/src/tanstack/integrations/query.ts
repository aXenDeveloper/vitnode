import { queryOptions } from "@tanstack/react-query";
import { manifest } from "@vitnode/api/manifest";

import { fetcherClient } from "@/lib/fetcher-client";
import { isIdentityConfirmationCancelled } from "@/lib/fetcher/identity-confirmation";
import { RECORD_STALE_TIME } from "@/lib/query-freshness";
import { fetcher } from "@/tanstack/fetcher";

import type { IntegrationList } from "./contract";

export const INTEGRATION_QUERY_ROOT = ["core.integrations"] as const;

export const integrationQueryOptions = (userId: number) =>
  queryOptions({
    queryFn: async (): Promise<IntegrationList> => {
      const response = await fetcher({
        plugin: manifest.id,
        method: "get",
        module: "integrations",
        path: "/list",
      });
      if (response.status !== 200)
        throw new Error("Unable to load integrations", {
          cause: response.status,
        });
      return await response.json();
    },
    queryKey: [...INTEGRATION_QUERY_ROOT, userId],
    retry: false,
    staleTime: RECORD_STALE_TIME,
  });

export const completeIntegration = async (body: {
  code?: string;
  provider: string;
  state: string;
}) => {
  const response = await fetcherClient({
    plugin: manifest.id,
    args: { body },
    method: "post",
    module: "integrations",
    path: "/callback",
  });
  return response.status === 200 && (await response.json()).success;
};

export type UpdateAccessResult =
  /** They closed the "Confirm it's you" prompt. */
  | { kind: "cancelled" | "failed" | "updated" }
  | { kind: "redirect"; url: string };

/** Grants everything plugins need at `provider`, or says where to ask for it. */
export const updateAccess = async (
  provider: string,
): Promise<UpdateAccessResult> => {
  try {
    const response = await fetcherClient({
      plugin: manifest.id,
      args: { body: { provider } },
      method: "post",
      module: "integrations",
      path: "/authorize",
    });
    if (response.status === 200) {
      const { url } = await response.json();

      return url ? { kind: "redirect", url } : { kind: "updated" };
    }

    return {
      kind: isIdentityConfirmationCancelled(response) ? "cancelled" : "failed",
    };
  } catch {
    return { kind: "failed" };
  }
};

/** Takes everything plugins may do with the member's account at `provider` away. */
export const removeAccess = async (
  provider: string,
): Promise<"cancelled" | "failed" | "removed"> => {
  try {
    const response = await fetcherClient({
      plugin: manifest.id,
      args: { body: { provider } },
      method: "post",
      module: "integrations",
      path: "/revoke",
    });
    if (response.status === 200) return "removed";

    return isIdentityConfirmationCancelled(response) ? "cancelled" : "failed";
  } catch {
    return "failed";
  }
};
