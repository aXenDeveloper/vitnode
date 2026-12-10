import type {
  PromotionConditions,
  PromotionRuleAction,
  PromotionRuleMode,
} from "@vitnode/api/lib/shared/role-automation";

import { queryOptions } from "@tanstack/react-query";
import { manifest } from "@vitnode/api/manifest";

import type { AdminIdentity } from "@/views/admin/views/core/shared/admin-scope";

import { fetcherClient } from "@/lib/fetcher-client";
import { RECORD_STALE_TIME } from "@/lib/query-freshness";
import { fetcher } from "@/tanstack/fetcher";
import { AdminRequestError } from "@/views/admin/admin-request";
import {
  type AdminMutationResult,
  runAdminApiMutation,
} from "@/views/admin/views/core/shared/admin-mutation";
import {
  ADMIN_ROLE_PROMOTIONS_SCREEN,
  adminScopedQueryKey,
  adminScopedQueryRoot,
} from "@/views/admin/views/core/shared/admin-scope";

/** What the rule editor sends: a rule without its id and stats. */
export interface AdminPromotionRuleInput {
  action: PromotionRuleAction;
  conditions: PromotionConditions;
  durationDays: null | number;
  enabled: boolean;
  excludeRoleIds: number[];
  fromRoleIds: number[];
  mode: PromotionRuleMode;
  name: string;
  roleId: number;
  stopProcessing: boolean;
}

const fetchPromotionCriteria = async () => {
  const response = await fetcher({
    plugin: manifest.id,
    method: "get",
    module: "admin/role-promotions",
    path: "/criteria",
  });
  if (!response.ok) {
    throw new AdminRequestError(response.status, "the promotion conditions");
  }

  return await response.json();
};

export type AdminPromotionCriteria = Awaited<
  ReturnType<typeof fetchPromotionCriteria>
>;
export type AdminPromotionCriterion =
  AdminPromotionCriteria["criteria"][number];

const fetchPromotionRules = async () => {
  const response = await fetcher({
    plugin: manifest.id,
    method: "get",
    module: "admin/role-promotions",
    path: "/list",
  });
  if (!response.ok) {
    throw new AdminRequestError(response.status, "the promotion rules");
  }

  return (await response.json()).rules;
};

export type AdminPromotionRule = Awaited<
  ReturnType<typeof fetchPromotionRules>
>[number];

/** Every promotion query of this admin. */
export const adminPromotionsQueryRoot = (adminUserId: AdminIdentity) =>
  adminScopedQueryRoot(ADMIN_ROLE_PROMOTIONS_SCREEN, adminUserId);

export const adminPromotionCriteriaQuery = (adminUserId: AdminIdentity) =>
  queryOptions({
    queryFn: fetchPromotionCriteria,
    queryKey: adminScopedQueryKey(
      ADMIN_ROLE_PROMOTIONS_SCREEN,
      adminUserId,
      "criteria",
    ),
    staleTime: RECORD_STALE_TIME,
  });

export const adminPromotionRulesQuery = (adminUserId: AdminIdentity) =>
  queryOptions({
    queryFn: fetchPromotionRules,
    queryKey: adminScopedQueryKey(
      ADMIN_ROLE_PROMOTIONS_SCREEN,
      adminUserId,
      "list",
    ),
    staleTime: RECORD_STALE_TIME,
  });

const fetchPromotionHistory = async (id: number) => {
  const response = await fetcherClient({
    plugin: manifest.id,
    args: { params: { id } },
    method: "get",
    module: "admin/role-promotions",
    options,
    path: "/{id}/history",
  });
  if (!response.ok) {
    throw new AdminRequestError(response.status, "the promotion history");
  }

  return (await response.json()).items;
};

export type AdminPromotionHistoryItem = Awaited<
  ReturnType<typeof fetchPromotionHistory>
>[number];

export const adminPromotionHistoryQuery = ({
  adminUserId,
  id,
}: {
  adminUserId: AdminIdentity;
  id: number;
}) =>
  queryOptions({
    queryFn: async () => await fetchPromotionHistory(id),
    queryKey: adminScopedQueryKey(
      ADMIN_ROLE_PROMOTIONS_SCREEN,
      adminUserId,
      "history",
      id,
    ),
    staleTime: RECORD_STALE_TIME,
  });

const options = { credentials: "include" } as const;

export const saveAdminPromotionRule = async ({
  id,
  values,
}: {
  id?: number;
  values: AdminPromotionRuleInput;
}): Promise<AdminMutationResult<{ id: number }>> =>
  await runAdminApiMutation({
    expected: id === undefined ? 201 : 200,
    parse: async response => (await response.json()) as { id: number },
    request: async () =>
      id === undefined
        ? await fetcherClient({
            plugin: manifest.id,
            args: { body: values },
            method: "post",
            module: "admin/role-promotions",
            options,
            path: "/",
          })
        : await fetcherClient({
            plugin: manifest.id,
            args: { body: values, params: { id } },
            method: "put",
            module: "admin/role-promotions",
            options,
            path: "/{id}",
          }),
  });

export const deleteAdminPromotionRule = async (
  id: number,
): Promise<AdminMutationResult<true>> =>
  await runAdminApiMutation({
    expected: 200,
    parse: () => true as const,
    request: async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { params: { id } },
        method: "delete",
        module: "admin/role-promotions",
        options,
        path: "/{id}",
      }),
  });

export const reorderAdminPromotionRules = async (
  ids: number[],
): Promise<AdminMutationResult<true>> =>
  await runAdminApiMutation({
    expected: 200,
    parse: () => true as const,
    request: async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body: { ids } },
        method: "put",
        module: "admin/role-promotions",
        options,
        path: "/reorder",
      }),
  });

export const runAdminPromotionRule = async (
  id: number,
): Promise<AdminMutationResult<{ applied: number; reverted: number }>> =>
  await runAdminApiMutation({
    expected: 200,
    parse: async response =>
      (await response.json()) as { applied: number; reverted: number },
    request: async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { params: { id } },
        method: "post",
        module: "admin/role-promotions",
        options,
        path: "/{id}/run",
      }),
  });

export interface AdminPromotionPreview {
  changing: number;
  matching: number;
  sample: {
    avatarColor: string;
    id: number;
    name: string;
    nameCode: string;
  }[];
}

/** Counts the members a draft rule matches. Throws with the API error code on a refusal. */
export const previewAdminPromotionRule = async ({
  id,
  rule,
}: {
  id?: number;
  rule: AdminPromotionRuleInput;
}): Promise<AdminPromotionPreview> => {
  const response = await fetcherClient({
    plugin: manifest.id,
    args: { body: { id, rule } },
    method: "post",
    module: "admin/role-promotions",
    options,
    path: "/preview",
  });
  if (!response.ok) {
    throw new AdminRequestError(response.status, "the promotion preview");
  }

  return await response.json();
};

export interface AdminPromotionExplanation {
  actionNeeded: boolean;
  alreadyApplied: boolean;
  conditions: {
    passed: boolean;
    path: number[];
    value: boolean | null | number;
  }[];
  inScope: boolean;
  matches: boolean;
  staff: boolean;
  suspended: boolean;
  wouldApply: boolean;
}

/** Checks a draft rule against one member. */
export const explainAdminPromotionRule = async ({
  id,
  rule,
  userId,
}: {
  id?: number;
  rule: AdminPromotionRuleInput;
  userId: number;
}): Promise<AdminPromotionExplanation> => {
  const response = await fetcherClient({
    plugin: manifest.id,
    args: { body: { id, rule, userId } },
    method: "post",
    module: "admin/role-promotions",
    options,
    path: "/explain",
  });
  if (!response.ok) {
    throw new AdminRequestError(response.status, "the promotion check");
  }

  return await response.json();
};

/** The `{ error }` code of a refused save, or `null`. */
export const promotionErrorCodeOf = (
  message: string | undefined,
): null | string => {
  if (!message) return null;
  try {
    const body = JSON.parse(message) as unknown;

    return typeof body === "object" &&
      body !== null &&
      "error" in body &&
      typeof body.error === "string"
      ? body.error
      : null;
  } catch {
    return null;
  }
};
