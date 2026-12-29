import { queryOptions } from "@tanstack/react-query";
import { manifest } from "@vitnode/api/manifest";

import { RECORD_STALE_TIME } from "@/lib/query-freshness";
import { fetcher } from "@/tanstack/fetcher";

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
    queryKey: ["memberships", userId] as const,
    retry: false,
    staleTime: RECORD_STALE_TIME,
  });
