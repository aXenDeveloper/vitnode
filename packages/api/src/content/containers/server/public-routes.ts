import { z } from "@hono/zod-openapi";
import { HTTPException } from "hono/http-exception";

import type { ContentAccessFlags } from "../../access/policy";
import type {
  AnyContentContainerDefinition,
  ContentContainerPublicRecord,
} from "../types";

import { setPageCacheTags } from "../../../lib/page-cache";
import { buildRoute } from "../../../lib/route";
import {
  CONTENT_ACCESS_OPEN_FLAGS,
  zodContentAccessFlags,
} from "../../access/policy";
import { CONTENT_ACCESS_GUEST } from "../../access/server/actor";
import {
  contentAccessFlagsForScopes,
  flagsForAccessGroups,
} from "../../access/server/decide";
import {
  findContentAccessFamily,
  isContentAccessFamilyOpen,
} from "../../access/server/families";
import { CONTENT_ACCESS_PRIVATE_HEADERS } from "../../access/server/http";
import { contentAccessTag, contentContainerTag } from "../../cache";
import { CONTENT_LOCALE_MAX_LENGTH } from "../../const";
import { CONTENT_SERIAL_MAX } from "../../ids";
import { buildFollowRoutes } from "../../server/follow-routes";
import {
  contentLocaleHeaders,
  resolveContentRequestLocale,
} from "../../server/request-locale";
import { CONTENT_CONTAINER_SLUG_MAX_LENGTH } from "../const";
import { contentContainerAncestors } from "../tree";
import {
  contentContainerSlugs,
  createContentContainerService,
} from "./service";

const NUMERIC_ID = /^[1-9][0-9]{0,15}$/;

/**
 * The follow routes of a container collection with `follow: true`: the
 * signed-in viewer's own follow of one container, and who follows it. A
 * container the viewer may not see, or may see but not read, is the same 404.
 * Mounted with the collection's public routes; plugins do not call this
 * directly.
 */
export const contentContainerFollowRoutes = <P extends string>(
  definition: AnyContentContainerDefinition,
  { pluginId }: { pluginId: P },
) => {
  const params = z.object({
    id: z.coerce.number().int().positive().max(CONTENT_SERIAL_MAX),
  });
  const idOf = (c: Parameters<typeof createContentContainerService>[0]) =>
    params.parse({ id: c.req.param("id") }).id;

  return buildFollowRoutes({
    contentTypeId: definition.id,
    idOf,
    name: "container",
    params,
    pluginId,
    readableId: async c => {
      const id = idOf(c);
      const all = await createContentContainerService(c, {
        definition,
        pluginId,
      }).list();
      // A container under one that is gone is gone too.
      const chain = [
        ...contentContainerAncestors(all, id),
        all.find(item => item.id === id),
      ];
      if (chain.some(item => item === undefined)) {
        throw new HTTPException(404, { message: "Container not found." });
      }
      const family = definition.access.enabled
        ? findContentAccessFamily(c, definition.id)
        : undefined;
      if (family) {
        const flags = await contentAccessFlagsForScopes(c, {
          scopes: [{ family: family.id, scopeId: String(id) }],
        });
        if (!flags.canView || !flags.canRead) {
          throw new HTTPException(404, { message: "Container not found." });
        }
      }

      return id;
    },
  });
};

/**
 * The follow routes of a container collection with `follow: true`, and none
 * for one without - so `fetcher({ path: "/{id}/follow" })` only compiles for a
 * collection members can follow.
 */
export type ContentContainerFollowRoutesOf<
  TDefinition extends AnyContentContainerDefinition,
  P extends string,
> = TDefinition extends { follow: { enabled: true } }
  ? ReturnType<typeof contentContainerFollowRoutes<P>>
  : readonly [];

/**
 * The public routes of one content container type, mounted by
 * `buildContentPublicModule`; plugins do not call this directly.
 */
export const buildContentContainerPublicRoutes = <
  TDefinition extends AnyContentContainerDefinition,
  P extends string,
>(
  definition: TDefinition,
  { pluginId }: { pluginId: P },
) => {
  // Every container says what the viewer may do in it - the frontend shows
  // "sign in to read" from this, the server still decides. Without access
  // rules every flag is `true`.
  const record = definition.schemas.publicRecord.extend({
    access: zodContentAccessFlags,
    // What a guest may do, whoever is asking: the same for every viewer, so
    // it never makes a response private. Feeds are offered only when it is
    // `true`, since a feed is always read as a guest.
    guestCanRead: z.boolean(),
  }) as unknown as z.ZodType<
    ContentContainerPublicRecord<TDefinition> & {
      access: ContentAccessFlags;
      guestCanRead: boolean;
    }
  >;
  const service = (c: Parameters<typeof createContentContainerService>[0]) =>
    createContentContainerService(c, { definition, pluginId });

  type Context = Parameters<typeof createContentContainerService>[0];
  type Item = Awaited<ReturnType<ReturnType<typeof service>["list"]>>[number];

  /**
   * Every container the viewer may see, each with its flags; a container
   * inside a hidden one is hidden too. `shareable` when no rule of the
   * collection keeps anybody out, so the answer is everybody's.
   */
  const visibleContainers = async (
    c: Context,
    all: Item[],
  ): Promise<{
    flags: Map<number, ContentAccessFlags>;
    guest: Map<number, ContentAccessFlags>;
    items: Item[];
    shareable: boolean;
  }> => {
    const family = definition.access.enabled
      ? findContentAccessFamily(c, definition.id)
      : undefined;
    if (!family) {
      const open = new Map(
        all.map(item => [item.id, CONTENT_ACCESS_OPEN_FLAGS]),
      );
      return { flags: open, guest: open, items: all, shareable: true };
    }

    const scopes = new Map(
      all.map(({ id }) => [id, [{ family: family.id, scopeId: String(id) }]]),
    );
    const [flags, guest] = await Promise.all([
      flagsForAccessGroups(c, scopes),
      flagsForAccessGroups(c, scopes, CONTENT_ACCESS_GUEST),
    ]);

    return {
      flags,
      guest,
      items: all.filter(item => flags.get(item.id)?.canView === true),
      shareable: await isContentAccessFamilyOpen(c, family),
    };
  };

  const withAccess =
    (
      containers: ReturnType<typeof service>,
      {
        flags,
        guest,
      }: Pick<Awaited<ReturnType<typeof visibleContainers>>, "flags" | "guest">,
      locale: string | undefined,
    ) =>
    (item: Item) => {
      const asGuest = guest.get(item.id) ?? CONTENT_ACCESS_OPEN_FLAGS;

      return {
        ...containers.toPublic(item, locale),
        access: flags.get(item.id) ?? CONTENT_ACCESS_OPEN_FLAGS,
        guestCanRead: asGuest.canView && asGuest.canRead,
      };
    };

  type ResolvedLocale = NonNullable<
    Awaited<ReturnType<typeof resolveContentRequestLocale>>
  >;

  const localeFor = async (c: Context): Promise<ResolvedLocale> => {
    const resolved = await resolveContentRequestLocale(c, definition);
    if (!resolved) {
      throw new HTTPException(404, { message: "This language is not served." });
    }

    return resolved;
  };

  const respond = <T>(
    c: Context,
    body: T,
    shareable: boolean,
    locale: ResolvedLocale,
  ) => {
    const headers = contentLocaleHeaders(locale);
    if (!shareable) {
      return c.json(body, 200, {
        ...headers,
        ...CONTENT_ACCESS_PRIVATE_HEADERS,
      });
    }

    setPageCacheTags(c, [
      contentContainerTag(definition.id),
      ...(definition.access.enabled ? [contentAccessTag(definition.id)] : []),
    ]);

    return c.json(body, 200, headers);
  };

  const localeQuery = definition.localization.enabled
    ? {
        locale: z.string().min(1).max(CONTENT_LOCALE_MAX_LENGTH).optional(),
      }
    : {};

  const list = buildRoute({
    pluginId,
    route: {
      method: "get",
      path: "/",
      description: `List the containers of ${definition.id}, in tree order. \`parent=root\` or \`parent={id}\` narrows the list to one level.`,
      request: {
        query: z.object({
          ...localeQuery,
          parent: z
            .union([z.literal("root"), z.coerce.number().int().positive()])
            .optional(),
        }),
      },
      responses: {
        200: {
          content: {
            "application/json": {
              schema: z.object({ items: z.array(record) }),
            },
          },
          description:
            "Containers, each parent followed by its subtree - nest them with `contentContainerTree`",
        },
        404: {
          description:
            "The parent does not exist, or `locale` names a language this install does not serve",
        },
      },
    },
    handler: async c => {
      const { parent } = c.req.valid("query");
      const locale = await localeFor(c);
      const containers = service(c);
      const visible = await visibleContainers(c, await containers.list());
      const { items: all, shareable } = visible;
      let items = all;

      if (parent === "root") {
        items = all.filter(item => item.parentId === null);
      } else if (parent !== undefined) {
        if (!all.some(item => item.id === parent)) {
          throw new HTTPException(404, { message: "Container not found." });
        }
        items = all.filter(item => item.parentId === parent);
      }

      return respond(
        c,
        { items: items.map(withAccess(containers, visible, locale.locale)) },
        shareable,
        locale,
      );
    },
  });

  const detail = buildRoute({
    pluginId,
    route: {
      method: "get",
      path: "/{idOrSlug}",
      description: `One container of ${definition.id} by id or slug, with its ancestors (root first) and its direct children`,
      request: {
        params: z.object({
          idOrSlug: z.string().min(1).max(CONTENT_CONTAINER_SLUG_MAX_LENGTH),
        }),
        ...(definition.localization.enabled
          ? { query: z.object(localeQuery) }
          : {}),
      },
      responses: {
        200: {
          content: {
            "application/json": {
              schema: z.object({
                ancestors: z.array(record),
                children: z.array(record),
                container: record,
              }),
            },
          },
          description: "The container, its breadcrumb and its children",
        },
        404: { description: "Container not found" },
      },
    },
    handler: async c => {
      const { idOrSlug } = c.req.valid("param");
      const locale = await localeFor(c);
      const containers = service(c);
      const visible = await visibleContainers(c, await containers.list());
      const { items: all, shareable } = visible;
      // A container the viewer may not see is not found, like one that never
      // existed - its slug and id answer the same.
      const container = NUMERIC_ID.test(idOrSlug)
        ? all.find(item => item.id === Number(idOrSlug))
        : all.find(item => contentContainerSlugs(item).includes(idOrSlug));
      if (!container) {
        throw new HTTPException(404, { message: "Container not found." });
      }

      const ancestors = contentContainerAncestors(all, container.id);
      const toPublic = withAccess(containers, visible, locale.locale);

      return respond(
        c,
        {
          ancestors: ancestors.map(toPublic),
          children: all
            .filter(item => item.parentId === container.id)
            .map(toPublic),
          container: toPublic(container),
        },
        shareable,
        locale,
      );
    },
  });

  return [
    list,
    // Typed by `ContentContainerPublicRoutes`, which adds them only for a
    // collection with `follow`.
    ...((definition.follow.enabled
      ? contentContainerFollowRoutes(definition, { pluginId })
      : []) as never[]),
    detail,
  ];
};
