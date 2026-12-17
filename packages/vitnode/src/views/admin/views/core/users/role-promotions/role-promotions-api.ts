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

export const PROMOTION_HISTORY_PAGE_SIZE = 10;

const options = { credentials: "include" } as const;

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

/** A rule still being written, whose role may not be picked yet. */
export interface AdminPromotionRuleDraft extends Omit<
  AdminPromotionRuleInput,
  "roleId"
> {
  roleId: null | number;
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

  return await response.json();
};

export type AdminPromotionRule = Awaited<
  ReturnType<typeof fetchPromotionRules>
>["rules"][number];

/** A stored rule as the API takes it back, to save it with one thing changed. */
export const promotionRuleInputOf = (
  rule: AdminPromotionRule,
): AdminPromotionRuleInput => ({
  action: rule.action,
  conditions: rule.conditions,
  durationDays: rule.durationDays,
  enabled: rule.enabled,
  excludeRoleIds: rule.excludeRoleIds,
  fromRoleIds: rule.fromRoleIds,
  mode: rule.mode,
  name: rule.name,
  roleId: rule.roleId,
  stopProcessing: rule.stopProcessing,
});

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

const fetchPromotionHistory = async ({
  first,
  id,
  page,
}: {
  first: number;
  id: number;
  page: number;
}) => {
  const response = await fetcherClient({
    plugin: manifest.id,
    args: {
      params: { id },
      query: { first: String(first), page: String(page) },
    },
    method: "get",
    module: "admin/role-promotions",
    options,
    path: "/{id}/history",
  });
  if (!response.ok) {
    throw new AdminRequestError(response.status, "the promotion history");
  }

  return await response.json();
};

export type AdminPromotionHistoryItem = Awaited<
  ReturnType<typeof fetchPromotionHistory>
>["edges"][number];

export const adminPromotionHistoryQuery = ({
  adminUserId,
  first,
  id,
  page,
}: {
  adminUserId: AdminIdentity;
  first: number;
  id: number;
  page: number;
}) =>
  queryOptions({
    queryFn: async () => await fetchPromotionHistory({ first, id, page }),
    queryKey: adminScopedQueryKey(
      ADMIN_ROLE_PROMOTIONS_SCREEN,
      adminUserId,
      "history",
      id,
      page,
      first,
    ),
    staleTime: RECORD_STALE_TIME,
  });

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

/** Counts the members a draft rule matches. */
export const previewAdminPromotionRule = async ({
  id,
  rule,
}: {
  id?: number;
  rule: AdminPromotionRuleDraft;
}) => {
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

/** Checks a draft rule against one member. */
export const explainAdminPromotionRule = async ({
  id,
  rule,
  userId,
}: {
  id?: number;
  rule: AdminPromotionRuleInput;
  userId: number;
}) => {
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

export type AdminPromotionExplanation = Awaited<
  ReturnType<typeof explainAdminPromotionRule>
>;
