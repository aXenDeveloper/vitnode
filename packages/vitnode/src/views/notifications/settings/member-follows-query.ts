import { queryOptions } from "@tanstack/react-query";
import { zodContentPublicPerson } from "@vitnode/api/content/public-person";
import { followDeliverySchema } from "@vitnode/api/lib/notifications/follow";
import { NOTIFICATION_EMAIL_MODES } from "@vitnode/api/lib/notifications/types";
import { z } from "zod";

import { fetcher } from "@/tanstack/fetcher";
import { ownMemberFollowsQueryKey } from "@/tanstack/follow/member-query";

/** Rows per page the list offers, the first one by default. */
export const MEMBER_FOLLOWS_PAGE_SIZES = [5, 10, 20, 40] as const;

const ownMemberFollowsSchema = z.object({
  availableDelivery: z.object({
    emailModes: z.array(z.enum(NOTIFICATION_EMAIL_MODES)),
    inApp: z.boolean(),
  }),
  edges: z.array(
    z.object({
      anonymous: z.boolean(),
      delivery: followDeliverySchema,
      followedAt: z.coerce.date(),
      user: zodContentPublicPerson,
    }),
  ),
  pageInfo: z.object({
    count: z.number(),
    currentPage: z.number().nullable(),
    endCursor: z.string().nullable(),
    hasNextPage: z.boolean(),
    hasPreviousPage: z.boolean(),
    pageSize: z.number(),
    startCursor: z.string().nullable(),
    totalCount: z.number(),
    totalPages: z.number(),
  }),
});

export type OwnMemberFollowsPage = z.infer<typeof ownMemberFollowsSchema>;

/** One member the viewer follows, with how they hear about them. */
export type OwnMemberFollow = OwnMemberFollowsPage["edges"][number];

export class MemberFollowsRequestError extends Error {
  constructor(status: number) {
    super(`Member follows request failed with ${status}.`);
    this.name = "MemberFollowsRequestError";
    this.status = status;
  }

  readonly status: number;
}

/** One page of the members the viewer follows, newest first. */
export const ownMemberFollowsQueryOptions = ({
  page = 1,
  pageSize = MEMBER_FOLLOWS_PAGE_SIZES[0],
  userId,
}: {
  page?: number;
  pageSize?: number;
  userId: number;
}) =>
  queryOptions({
    queryFn: async () => {
      const response = await fetcher({
        plugin: "@vitnode/core",
        method: "get",
        module: "users",
        path: "/me/follows",
        args: { query: { first: String(pageSize), page: String(page) } },
      });
      if (!response.ok) throw new MemberFollowsRequestError(response.status);

      return ownMemberFollowsSchema.parse(await response.json());
    },
    retry: false,
    queryKey: [
      ...ownMemberFollowsQueryKey(userId),
      { page, pageSize },
    ] as const,
  });
