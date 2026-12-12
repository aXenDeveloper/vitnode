import type {
  PersonalInformationFields,
  UserPersonalInformation,
} from "@vitnode/api/lib/user-personal-information";
import type { BrowseAnonymouslyPolicy } from "@vitnode/api/lib/user-presence";

import { queryOptions } from "@tanstack/react-query";
import { manifest } from "@vitnode/api/manifest";

import { fetcherClient } from "@/lib/fetcher-client";
import { OPERATIONAL_STALE_TIME } from "@/lib/query-freshness";
import { fetcher } from "@/tanstack/fetcher";

export interface PersonalInfoPolicy {
  /** Whether the member's roles let them choose Browse anonymously. */
  browseAnonymously: BrowseAnonymouslyPolicy;
  canEdit: boolean;
  fields: PersonalInformationFields;
}

export type PersonalInfoPolicyFetcher = () => Promise<PersonalInfoPolicy>;

export const fetchPersonalInfoPolicy: PersonalInfoPolicyFetcher = async () => {
  const response = await fetcher({
    plugin: manifest.id,
    method: "get",
    module: "users",
    path: "/me/policy",
  });

  if (!response.ok) {
    throw new Error(`The account policy route answered ${response.status}.`);
  }

  return await response.json();
};

export const personalInfoPolicyQueryKey = () =>
  ["vitnode", "users", "me", "policy"] as const;

export const personalInfoPolicyQueryOptions = ({
  fetchPolicy = fetchPersonalInfoPolicy,
}: { fetchPolicy?: PersonalInfoPolicyFetcher } = {}) =>
  queryOptions({
    queryFn: async () => await fetchPolicy(),
    queryKey: personalInfoPolicyQueryKey(),
    retry: false,
    staleTime: OPERATIONAL_STALE_TIME,
  });

export type UpdatePersonalInformationInput = Partial<UserPersonalInformation>;

export interface UpdatePersonalInformationResult {
  data?: true;
  /**
   * With `422`, a word filter refused `field`; `words` are the parts to
   * remove.
   */
  error?: { field?: string; status: number; words?: string[] };
}

export type UpdatePersonalInformation = (
  input: UpdatePersonalInformationInput,
) => Promise<UpdatePersonalInformationResult>;

export const updatePersonalInformationInBrowser: UpdatePersonalInformation =
  async input => {
    try {
      const response = await fetcherClient({
        plugin: manifest.id,
        args: { body: input },
        method: "patch",
        module: "users",
        options: { credentials: "include" },
        path: "/me",
      });

      if (response.ok) return { data: true };
      if (response.status === 422) {
        const body = (await response.json().catch(() => null)) as null | {
          field?: unknown;
          words?: unknown;
        };

        return {
          error: {
            field: typeof body?.field === "string" ? body.field : undefined,
            status: 422,
            words: Array.isArray(body?.words)
              ? body.words.filter(word => typeof word === "string")
              : [],
          },
        };
      }

      return { error: { status: response.status } };
    } catch {
      return { error: { status: 500 } };
    }
  };
