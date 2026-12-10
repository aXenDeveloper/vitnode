import { queryOptions } from "@tanstack/react-query";
import { manifest } from "@vitnode/api/manifest";

import { fetcherClient } from "@/lib/fetcher-client";
import { RECORD_STALE_TIME } from "@/lib/query-freshness";
import { fetcher } from "@/tanstack/fetcher";

/** Everything the memberships page caches, per member. */
export const MEMBERSHIPS_QUERY_ROOT = ["memberships"] as const;

/** Thrown by the memberships reads; `status` is the API's answer. */
export class MembershipsRequestError extends Error {
  constructor(status: number, what: string) {
    super(`The API answered ${status} for ${what}.`);
    this.name = "MembershipsRequestError";
    this.status = status;
  }

  readonly status: number;
}

const fetchMemberships = async () => {
  const response = await fetcher({
    plugin: manifest.id,
    method: "get",
    module: "roles",
    path: "/memberships",
  });
  if (!response.ok) {
    throw new MembershipsRequestError(response.status, "your memberships");
  }

  return (await response.json()).grants;
};

export type Membership = Awaited<ReturnType<typeof fetchMemberships>>[number];

/** The member's running temporary roles. */
export const membershipsQueryOptions = ({ userId }: { userId: number }) =>
  queryOptions({
    queryFn: fetchMemberships,
    queryKey: [...MEMBERSHIPS_QUERY_ROOT, userId, "grants"] as const,
    retry: false,
    staleTime: RECORD_STALE_TIME,
  });

const fetchRoleStore = async () => {
  const response = await fetcher({
    plugin: manifest.id,
    method: "get",
    module: "roles",
    path: "/store",
  });
  if (!response.ok) {
    throw new MembershipsRequestError(response.status, "the role store");
  }

  return await response.json();
};

export type RoleStore = Awaited<ReturnType<typeof fetchRoleStore>>;
export type RoleStorePackage = RoleStore["packages"][number];
export type RoleStoreBlock = NonNullable<RoleStorePackage["block"]>;

/** The packages on sale and whether this member can buy each. */
export const roleStoreQueryOptions = ({ userId }: { userId: number }) =>
  queryOptions({
    queryFn: fetchRoleStore,
    queryKey: [...MEMBERSHIPS_QUERY_ROOT, userId, "store"] as const,
    retry: false,
    staleTime: RECORD_STALE_TIME,
  });

const fetchPurchase = async (purchaseId: string) => {
  const response = await fetcher({
    plugin: manifest.id,
    args: { params: { id: purchaseId } },
    method: "get",
    module: "roles",
    path: "/store/purchases/{id}",
  });
  if (!response.ok) {
    throw new MembershipsRequestError(response.status, "your purchase");
  }

  return await response.json();
};

export type RolePurchaseState = Awaited<ReturnType<typeof fetchPurchase>>;

/** A purchase is settled once its role is given or its payment failed or lapsed. */
export const isRolePurchaseSettled = (
  purchase: RolePurchaseState | undefined,
): boolean =>
  purchase !== undefined &&
  (purchase.fulfilled ||
    purchase.status === "failed" ||
    purchase.status === "expired");

/** How often the return page asks whether the payment came through, in ms. */
export const ROLE_PURCHASE_POLL_MS = 3000;

/**
 * One purchase, after the provider sent the member back. Polls until it is
 * settled: the provider's confirmation reaches the API on its own time.
 */
export const rolePurchaseQueryOptions = ({
  purchaseId,
  userId,
}: {
  purchaseId: string;
  userId: number;
}) =>
  queryOptions({
    queryFn: async () => await fetchPurchase(purchaseId),
    queryKey: [
      ...MEMBERSHIPS_QUERY_ROOT,
      userId,
      "purchase",
      purchaseId,
    ] as const,
    refetchInterval: query =>
      isRolePurchaseSettled(query.state.data) ? false : ROLE_PURCHASE_POLL_MS,
    retry: false,
  });

/** Why a checkout could not start, as the API names it. */
export type RoleCheckoutError =
  | { code: "unreachable"; status: 500 }
  | { code: string; status: number };

/**
 * Starts (or resumes) the checkout of a package. On success the caller sends
 * the browser to `redirectUrl`. Browser-only.
 */
export const startRoleCheckout = async (
  packageId: number,
): Promise<{ error: RoleCheckoutError } | { redirectUrl: string }> => {
  try {
    const response = await fetcherClient({
      plugin: manifest.id,
      args: { params: { id: packageId } },
      method: "post",
      module: "roles",
      options: { credentials: "include" },
      path: "/store/{id}/checkout",
    });
    if (response.ok) {
      return { redirectUrl: (await response.json()).redirectUrl };
    }
    let code = "unknown";
    try {
      const body: unknown = await response.json();
      if (
        typeof body === "object" &&
        body !== null &&
        "error" in body &&
        typeof body.error === "string"
      ) {
        code = body.error;
      }
    } catch {
      // No JSON body: the status alone has to do.
    }

    return { error: { code, status: response.status } };
  } catch {
    return { error: { code: "unreachable", status: 500 } };
  }
};
