import type { Context } from "hono";

import { z } from "@hono/zod-openapi";
import { HTTPException } from "hono/http-exception";

import type { ContentId } from "../ids";
import type { AnyContentTypeDefinition } from "../types";
import type { ContentModel } from "./model";

import {
  notificationsFollowSavedEvent,
  notificationsUnfollowedEvent,
} from "../../events/notifications";
import { followDeliverySchema } from "../../lib/notifications/follow";
import { NOTIFICATION_EMAIL_MODES } from "../../lib/notifications/types";
import { loadPublicPeople, zodPublicPerson } from "../../lib/public-people";
import { buildRoute } from "../../lib/route";
import { CONTENT_ACCESS_PRIVATE_HEADERS } from "../access/server/http";
import { contentTypeName } from "../admin/labels";
import { ContentEngineError } from "../errors";
import { contentIdKey } from "../ids";
import {
  countContentFollowers,
  followContent,
  followsAnonymouslyByDefault,
  listContentFollowers,
  readContentFollow,
  unfollowContent,
} from "./follows";
import { contentFollowAvailability } from "./notifications/follow-delivery";
import { contentIdentifier } from "./route-helpers";

/** What `GET` and `PUT /{id}/follow` return. */
export const zodContentFollowState = z
  .object({
    /**
     * Hidden from the public followers list. While not following, what a new
     * follow would use: `true` for a member who browses anonymously.
     */
    anonymous: z.boolean(),
    availableDelivery: z.object({
      emailModes: z.array(z.enum(NOTIFICATION_EMAIL_MODES)),
      inApp: z.boolean(),
    }),
    delivery: followDeliverySchema.nullable(),
    /** Active followers of the record, anonymous ones included. */
    followerCount: z.number().int().nonnegative(),
    following: z.boolean(),
  })
  .openapi("ContentFollowState");

export const zodContentFollowBody = z.object({
  anonymous: z.boolean().optional(),
  delivery: followDeliverySchema.optional(),
});

/** What `GET /{id}/followers` returns. */
export const zodContentFollowers = z
  .object({
    /** Anonymous followers left out of `edges`, the viewer excluded. */
    anonymousCount: z.number().int().nonnegative(),
    edges: z.array(
      z.object({
        /** `true` only on the viewer's own anonymous follow. */
        anonymous: z.boolean(),
        followedAt: z.date(),
        user: zodPublicPerson,
        /** The signed-in viewer's own row. */
        viewer: z.boolean(),
      }),
    ),
    nextCursor: z.string().nullable(),
  })
  .openapi("ContentFollowers");

/**
 * `GET`, `PUT` and `DELETE /{id}/follow` and `GET /{id}/followers` of one
 * followable thing - a record of a content type with `follow`, or a container
 * of a collection with `follow`. `readableId` answers the `id` the viewer may
 * read, or throws the route's 404; `idOf` parses it without reading, for an
 * unfollow after access was lost. Server-only.
 */
export const buildFollowRoutes = <
  P extends string,
  TParams extends z.ZodObject,
>({
  contentTypeId,
  idOf,
  name,
  params,
  pluginId,
  readableId,
}: {
  /** The key follows are stored under: the content type or container id. */
  contentTypeId: string;
  idOf: (c: Context) => ContentId;
  /** What the routes call one item in their descriptions, such as "topic". */
  name: string;
  params: TParams;
  pluginId: P;
  readableId: (c: Context) => Promise<ContentId>;
}) => {
  const requireUser = (c: Context) => {
    const user = c.get("user");
    if (!user) throw new HTTPException(401, { message: "Sign in first." });

    return user;
  };

  const responses = {
    200: {
      content: { "application/json": { schema: zodContentFollowState } },
      description: "The viewer's follow",
    },
    400: { description: "Malformed id or delivery" },
    401: { description: "Not signed in" },
    404: { description: `${name} not found` },
  } as const;

  const read = buildRoute({
    pluginId,
    route: {
      method: "get",
      path: "/{id}/follow",
      description: `Whether the signed-in viewer follows a ${name}, and how it delivers`,
      request: { params },
      responses,
    },
    handler: async c => {
      const user = requireUser(c);
      const id = await readableId(c);
      const record = { contentTypeId, itemId: id };
      const [state, availableDelivery, followerCount] = await Promise.all([
        readContentFollow(c.get("db"), { ...record, userId: user.id }),
        contentFollowAvailability(c, contentTypeId),
        countContentFollowers(c.get("db"), record),
      ]);
      const anonymous = state.following
        ? state.anonymous
        : await followsAnonymouslyByDefault(c, user.id);

      return c.json(
        { ...state, anonymous, availableDelivery, followerCount },
        200,
        CONTENT_ACCESS_PRIVATE_HEADERS,
      );
    },
  });

  const save = buildRoute({
    pluginId,
    route: {
      method: "put",
      path: "/{id}/follow",
      description: `Follow a ${name}: \`{}\` with the account defaults, or a \`delivery\` and \`anonymous\` to save`,
      request: {
        body: {
          content: { "application/json": { schema: zodContentFollowBody } },
          required: true,
        },
        params,
      },
      responses,
    },
    handler: async c => {
      const user = requireUser(c);
      const id = await readableId(c);
      // Validated by the route; the generic `params` hides the inferred type.
      const { anonymous, delivery } = c.req.valid("json" as never) as z.infer<
        typeof zodContentFollowBody
      >;
      const record = { contentTypeId, itemId: id };
      const defaultAnonymous =
        anonymous ?? (await followsAnonymouslyByDefault(c, user.id));
      const [state, availableDelivery] = await Promise.all([
        followContent(
          c.get("db"),
          { ...record, userId: user.id },
          { anonymous, defaultAnonymous, delivery },
        ),
        contentFollowAvailability(c, contentTypeId),
      ]);
      // After the write, so the count includes this follow.
      const followerCount = await countContentFollowers(c.get("db"), record);
      if (state.delivery) {
        await c.get("events").emit(notificationsFollowSavedEvent, {
          auto: false,
          contentTypeId,
          delivery: state.delivery,
          itemId: contentIdKey(id),
          userId: user.id,
        });
      }

      return c.json(
        { ...state, availableDelivery, followerCount },
        200,
        CONTENT_ACCESS_PRIVATE_HEADERS,
      );
    },
  });

  const followers = buildRoute({
    pluginId,
    route: {
      method: "get",
      path: "/{id}/followers",
      description: `Who follows a ${name}, newest first. Anonymous followers are counted, not listed; the viewer's own follow is always listed`,
      request: {
        params,
        query: z.object({ cursor: z.string().max(200).optional() }),
      },
      responses: {
        200: {
          content: { "application/json": { schema: zodContentFollowers } },
          description: "Followers",
        },
        400: { description: "Malformed id" },
        401: { description: "Not signed in" },
        404: { description: `${name} not found` },
      },
    },
    handler: async c => {
      const user = requireUser(c);
      const id = await readableId(c);
      // Validated by the route, typed by hand like the body in `save`.
      const { cursor } = c.req.valid("query" as never) as {
        cursor?: string;
      };
      const page = await listContentFollowers(
        c.get("db"),
        { contentTypeId, itemId: id, userId: user.id },
        { cursor },
      );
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
                    viewer: row.userId === user.id,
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

  const remove = buildRoute({
    pluginId,
    route: {
      method: "delete",
      path: "/{id}/follow",
      description: `Stop following a ${name}. Works after losing access, and says nothing about whether the ${name} exists`,
      request: { params },
      responses: {
        204: { description: "Not following" },
        400: { description: "Malformed id" },
        401: { description: "Not signed in" },
      },
    },
    handler: async c => {
      const user = requireUser(c);
      // No read: a member who lost access still owns the follow.
      const id = idOf(c);
      const stopped = await unfollowContent(c.get("db"), {
        contentTypeId,
        itemId: id,
        userId: user.id,
      });
      if (stopped) {
        await c.get("events").emit(notificationsUnfollowedEvent, {
          contentTypeId,
          itemId: contentIdKey(id),
          userId: user.id,
        });
      }

      return c.body(null, 204, CONTENT_ACCESS_PRIVATE_HEADERS);
    },
  });

  return [read, save, followers, remove] as const;
};

/**
 * The follow routes of a content type with `follow` - the signed-in viewer's
 * own follow of one record, and who follows it. Mounted by
 * `buildContentPublicRoutes`; plugins do not call this directly.
 */
export const contentFollowRoutes = <
  TDefinition extends AnyContentTypeDefinition,
  P extends string,
>(
  model: ContentModel<TDefinition>,
  { pluginId }: { pluginId: P },
) => {
  const { definition, schemas } = model;
  const name = contentTypeName(definition.id);

  return buildFollowRoutes({
    contentTypeId: definition.id,
    idOf: c => contentIdentifier(c, definition),
    name,
    params: schemas.params,
    pluginId,
    /**
     * The record, read the way a reader reads it: published, visible and
     * inside scopes the viewer may read. Missing, unpublished and unreadable
     * records are the same 404, so the answer never confirms that a draft
     * exists.
     */
    readableId: async c => {
      const id = contentIdentifier(c, definition);
      const build = model.publicService;
      if (!build) {
        throw new ContentEngineError(
          "follow needs a public API to decide who may read a record.",
          { contentTypeId: definition.id },
        );
      }
      if (!(await build(c).findById(id as never, { select: [] }))) {
        throw new HTTPException(404, { message: `${name} not found.` });
      }

      return id;
    },
  });
};
