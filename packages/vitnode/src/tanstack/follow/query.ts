import type { QueryClient } from "@tanstack/react-query";
import type { ContentId } from "@vitnode/api/content/ids";
import type { FollowDelivery } from "@vitnode/api/lib/notifications/follow";

import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";
import { zodContentPublicPerson } from "@vitnode/api/content/public-person";
import { followDeliverySchema } from "@vitnode/api/lib/notifications/follow";
import { NOTIFICATION_EMAIL_MODES } from "@vitnode/api/lib/notifications/types";
import { z } from "zod";

import { sessionQueryOptions } from "../auth/session-query";
import { isSharedRenderRequest } from "../prerender";

/**
 * The message namespaces the follow control can render with: `core.follow`
 * words it for content, `core.follow.member` for a member.
 */
export type FollowMessages = "core.follow" | "core.follow.member";

/** The namespace of one followers-dialog list of `FollowMessages`. */
export type FollowListMessages =
  | "core.follow.followers"
  | "core.follow.member.followers"
  | "core.follow.member.following_list";

/** The response of a typed `fetcher` call, as the follow control reads it. */
export interface ContentFollowApiResponse {
  json: () => Promise<unknown>;
  ok: boolean;
  status: number;
}

/**
 * Wires a Follow control to one record's typed follow routes. Each handler
 * calls `fetcher` inline - `GET`, `PUT` and `DELETE /{id}/follow` and
 * `GET /{id}/followers` of the content type's public module - and returns the
 * response as is.
 */
export interface ContentFollowConfig {
  /** The followed record's content type id, such as `forum.topic`. */
  contentTypeId: string;
  /** `GET /{id}/followers`, passing `cursor` as the query when given. */
  followers: (args: { cursor?: string }) => Promise<ContentFollowApiResponse>;
  /** The followed record's canonical id - never a slug. */
  id: ContentId;
  /** `GET /{id}/follow`. */
  read: () => Promise<ContentFollowApiResponse>;
  /**
   * `PUT /{id}/follow` with `{}` (account defaults), or the `delivery` and
   * `anonymous` choice to save.
   */
  save: (body: {
    anonymous?: boolean;
    delivery?: FollowDelivery;
  }) => Promise<ContentFollowApiResponse>;
  /** `DELETE /{id}/follow`. */
  unfollow: () => Promise<ContentFollowApiResponse>;
}

export const contentFollowStateSchema = z.object({
  anonymous: z.boolean(),
  availableDelivery: z.object({
    emailModes: z.array(z.enum(NOTIFICATION_EMAIL_MODES)),
    inApp: z.boolean(),
  }),
  delivery: followDeliverySchema.nullable(),
  followerCount: z.number(),
  following: z.boolean(),
});

/** The viewer's follow of one record and the choices the site offers. */
export type ContentFollowState = z.infer<typeof contentFollowStateSchema>;

/** Thrown for a follow request the API refused. */
export class ContentFollowRequestError extends Error {
  constructor(status: number) {
    super(`Follow request failed with ${status}.`);
    this.name = "ContentFollowRequestError";
    this.status = status;
  }

  readonly status: number;
}

/** Every follow query; a new comment refreshes them, since the server may have followed. */
export const CONTENT_FOLLOW_QUERY_ROOT = ["content-follow"] as const;

/**
 * The cache key of one viewer's follow of one record. Private per viewer, so
 * it never shares an entry with public loader data. Universal.
 */
export const contentFollowQueryKey = (
  userId: number,
  contentTypeId: string,
  id: ContentId,
) => [...CONTENT_FOLLOW_QUERY_ROOT, userId, contentTypeId, String(id)] as const;

/** Reads a follow response, or throws {@link ContentFollowRequestError}. */
export const readContentFollowResponse = async (
  response: ContentFollowApiResponse,
): Promise<ContentFollowState> => {
  if (!response.ok) throw new ContentFollowRequestError(response.status);

  return contentFollowStateSchema.parse(await response.json());
};

/**
 * Query options for the signed-in viewer's follow of one record. Never warm it
 * in a shared public loader: it belongs to one viewer. Universal.
 */
export const contentFollowQueryOptions = ({
  config,
  userId,
}: {
  config: Pick<ContentFollowConfig, "contentTypeId" | "id" | "read">;
  userId: number;
}) =>
  queryOptions({
    queryFn: async () => await readContentFollowResponse(await config.read()),
    queryKey: contentFollowQueryKey(userId, config.contentTypeId, config.id),
    staleTime: 30_000,
  });

/**
 * Warms the signed-in viewer's follow of one record from a loader, so the
 * Follow control renders on the server instead of a skeleton. Skipped for
 * guests and on shared renders (prerender, HTML cache), where the page must
 * not carry a viewer's state. Never throws: a failure leaves the control to
 * load in the browser. Universal.
 *
 * @example
 * ```ts
 * import { queryContentFollow } from "@vitnode/core/tanstack/follow";
 *
 * await queryContentFollow(context.queryClient, topicFollowConfig(topic.id));
 * ```
 */
export const queryContentFollow = async (
  queryClient: QueryClient,
  config: Pick<ContentFollowConfig, "contentTypeId" | "id" | "read">,
): Promise<void> => {
  if (isSharedRenderRequest()) return;
  const session = await queryClient
    .query(sessionQueryOptions())
    .catch(() => null);
  const userId = session?.user?.id;
  if (userId === undefined) return;

  await queryClient
    .query(contentFollowQueryOptions({ config, userId }))
    .catch(() => undefined);
};

/** Refreshes every follow query - after a comment, which may have followed its thread. */
export const invalidateContentFollows = async (
  queryClient: QueryClient,
): Promise<void> => {
  await queryClient.invalidateQueries({ queryKey: CONTENT_FOLLOW_QUERY_ROOT });
};

export const contentFollowersPageSchema = z.object({
  anonymousCount: z.number(),
  edges: z.array(
    z.object({
      anonymous: z.boolean(),
      followedAt: z.coerce.date(),
      user: zodContentPublicPerson,
      viewer: z.boolean(),
    }),
  ),
  nextCursor: z.string().nullable(),
});

/** One page of a record's followers, newest first. */
export type ContentFollowersPage = z.infer<typeof contentFollowersPageSchema>;

/**
 * Who follows one record, a page at a time. Private per viewer (their own
 * anonymous follow is listed), so it is keyed by viewer too. Universal.
 */
export const contentFollowersQueryOptions = ({
  config,
  userId,
}: {
  config: Pick<ContentFollowConfig, "contentTypeId" | "followers" | "id">;
  userId: number;
}) =>
  infiniteQueryOptions({
    getNextPageParam: (page: ContentFollowersPage) =>
      page.nextCursor ?? undefined,
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) => {
      const response = await config.followers(
        pageParam ? { cursor: pageParam } : {},
      );
      if (!response.ok) throw new ContentFollowRequestError(response.status);

      return contentFollowersPageSchema.parse(await response.json());
    },
    queryKey: [
      ...contentFollowQueryKey(userId, config.contentTypeId, config.id),
      "followers",
    ] as const,
    staleTime: 30_000,
  });
