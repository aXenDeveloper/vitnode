import { z } from "@hono/zod-openapi";
import { and, eq, isNull } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { CONTENT_ACCESS_PRIVATE_HEADERS } from "@/content/access/server/http";
import {
  zodContentFollowers,
  zodContentFollowState,
} from "@/content/server/follow-routes";
import { contentFollowAvailability } from "@/content/server/notifications/follow-delivery";
import { core_user_follows } from "@/database/user-follows";
import { listMemberFollows } from "@/lib/member-follows/follows";
import { MEMBER_FOLLOW_CONTEXT_TYPE } from "@/lib/member-follows/limits";
import { followDeliverySchema } from "@/lib/notifications/follow";
import { loadPublicPeople, zodPublicPerson } from "@/lib/public-people";
import {
  withPagination,
  zodPaginationPageInfo,
  zodPaginationQuery,
} from "@/lib/with-pagination";
import { json } from "@/modules/openapi";

import {
  canSeeMemberFollows,
  findFollowTarget,
  requireFollowViewer,
  zodFollowError,
  zodFollowUserParams,
} from "./follows.lib";

const zodCursorQuery = z.object({ cursor: z.string().max(200).optional() });

/** `GET /{userId}/followers` or `/{userId}/following`, a page at a time. */
const buildListRoute = <TDirection extends "followers" | "following">(
  direction: TDirection,
) =>
  buildRoute({
    route: {
      method: "get",
      path: `/{userId}/${direction}`,
      description: `${direction === "followers" ? "Who follows a member" : "Whom a member follows"}, newest first. 403 \`follows_hidden\` when the member hides their follows (they and staff still see them)`,
      request: { params: zodFollowUserParams, query: zodCursorQuery },
      responses: {
        200: json(zodContentFollowers, "One page of the list"),
        403: json(zodFollowError, "The member hides their follows"),
        404: json(zodFollowError, "Member not found"),
      },
    },
    handler: async c => {
      const { userId } = c.req.valid("param");
      const { cursor } = c.req.valid("query");
      const target = await findFollowTarget(c, userId);
      if (!target) return c.json({ error: "not_found" }, 404);
      if (!(await canSeeMemberFollows(c, target))) {
        return c.json({ error: "follows_hidden" }, 403);
      }

      const viewerId = c.get("user")?.id ?? null;
      const page = await listMemberFollows(c.get("db"), {
        cursor,
        direction,
        userId: target.id,
        viewerId,
      });
      const people = await loadPublicPeople(
        c,
        page.rows.map(row => row.userId),
      );

      return c.json(
        {
          anonymousCount: page.anonymousCount,
          edges: page.rows.flatMap(row => {
            const person = people.get(row.userId);

            return person
              ? [
                  {
                    anonymous: row.anonymous,
                    followedAt: row.followedAt,
                    user: person,
                    viewer: row.userId === viewerId,
                  },
                ]
              : [];
          }),
          nextCursor: page.nextCursor,
        },
        200,
        CONTENT_ACCESS_PRIVATE_HEADERS,
      );
    },
  });

export const memberFollowersRoute = buildListRoute("followers");
export const memberFollowingRoute = buildListRoute("following");

/** What `GET /me/follows` returns. */
export const zodOwnMemberFollows = z
  .object({
    availableDelivery: zodContentFollowState.shape.availableDelivery,
    edges: z.array(
      z.object({
        anonymous: z.boolean(),
        delivery: followDeliverySchema,
        followedAt: z.date(),
        user: zodPublicPerson,
      }),
    ),
    pageInfo: zodPaginationPageInfo,
  })
  .openapi("OwnMemberFollows");

export const ownMemberFollowsRoute = buildRoute({
  route: {
    method: "get",
    path: "/me/follows",
    description:
      "The members the signed-in member follows, newest first, with each follow's delivery",
    request: { query: zodPaginationQuery },
    responses: {
      200: json(zodOwnMemberFollows, "One page of follows"),
      401: { description: "Not signed in" },
    },
  },
  handler: async c => {
    const viewer = requireFollowViewer(c);
    const [page, availableDelivery] = await Promise.all([
      withPagination({
        c,
        params: { query: c.req.valid("query") },
        table: core_user_follows,
        // Unique within one member's follows, which is all the filter keeps.
        primaryCursor: core_user_follows.followingId,
        where: and(
          eq(core_user_follows.followerId, viewer.id),
          isNull(core_user_follows.unfollowedAt),
        ),
        orderBy: { column: core_user_follows.followedAt, order: "desc" },
        query: async ({ cursorSelection, limit, offset, orderBy, where }) =>
          await c
            .get("db")
            .select({
              ...cursorSelection,
              anonymous: core_user_follows.anonymous,
              email: core_user_follows.email,
              followedAt: core_user_follows.followedAt,
              followingId: core_user_follows.followingId,
              inApp: core_user_follows.inApp,
            })
            .from(core_user_follows)
            .where(where)
            .orderBy(orderBy)
            .limit(limit)
            .offset(offset),
      }),
      contentFollowAvailability(c, MEMBER_FOLLOW_CONTEXT_TYPE),
    ]);
    const people = await loadPublicPeople(
      c,
      page.edges.map(row => row.followingId),
    );

    return c.json(
      {
        availableDelivery,
        edges: page.edges.flatMap(row => {
          const person = people.get(row.followingId);

          return person
            ? [
                {
                  anonymous: row.anonymous,
                  delivery: { email: row.email, inApp: row.inApp },
                  followedAt: row.followedAt,
                  user: person,
                },
              ]
            : [];
        }),
        pageInfo: page.pageInfo,
      },
      200,
      CONTENT_ACCESS_PRIVATE_HEADERS,
    );
  },
});
