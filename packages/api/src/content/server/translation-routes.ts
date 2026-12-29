import type { Context } from "hono";

import { z } from "@hono/zod-openapi";
import { HTTPException } from "hono/http-exception";

import type { AnyContentTypeDefinition } from "../types";
import type { ContentModel } from "./model";
import type { ContentDatabase } from "./service";
import type {
  ContentTranslationEditorialOutcome,
  ContentTranslationEditorialService,
} from "./translation-editorial-service";
import type { ContentTranslationModel } from "./translation-model";

import { buildRoute } from "../../lib/route";
import { contentTypeName } from "../admin/labels";
import {
  zodContentDeliveryConflict,
  zodContentInvalidInput,
  zodContentTranslationConflict,
  zodContentUnprocessable,
} from "../conflicts";
import { CONTENT_LOCALE_MAX_LENGTH, CONTENT_PERMISSIONS } from "../const";
import {
  contentAdminStaffPermission,
  type ContentPermission,
} from "../registry";
import { resolveContentActor } from "./actor";
import {
  contentAdminAuthorGuard,
  writeContentAsAdmin,
} from "./author-standing";
import { commitContentDrafts } from "./live-store";
import { resetContentLiveRecord } from "./live/hooks";
import { contentLocaleRouting } from "./locale-routing";
import {
  assertContentPreviewIsServable,
  contentPreviewSecret,
  contentPreviewUrl,
} from "./preview-link";
import { resolveContentTranslationPreviewSlug } from "./preview-target";
import { createContentPreviewToken } from "./preview-token";
import { contentPublicLocaleStates } from "./public-locales";
import {
  revisionIdentifier,
  revisionQuery,
  translationRevisionDetailSchema,
  translationRevisionPage,
} from "./revision-params";
import {
  contentIdentifier,
  jsonBody,
  jsonResponse,
  plainOutcome,
  readJson,
} from "./route-helpers";
import { contentTranslationEffects } from "./translation-effects";
import { withTranslationHttpErrors } from "./translation-http-errors";

/**
 * The admin routes for a localized content type's translations, mounted with
 * the rest of its admin routes by `buildContentRoutes`.
 */
export const buildContentTranslationRoutes = <
  TDefinition extends AnyContentTypeDefinition,
  P extends string,
>(
  model: ContentModel<TDefinition>,
  { pluginId }: { pluginId: P },
) => {
  const { definition } = model;
  const schemas = model.translationSchemas;
  const staffPermission = (permission: ContentPermission) =>
    contentAdminStaffPermission(pluginId, definition, permission);
  const name = contentTypeName(definition.id);

  if (!schemas || !model.translationService) {
    throw new Error(
      `[Content Engine] ${definition.id}: buildContentTranslationRoutes needs a localized content type.`,
    );
  }

  const translationSchemas = schemas;
  const buildService = model.translationService;
  const buildEditorial = model.translationEditorialService;

  const translations = (c: Context): ContentTranslationModel<TDefinition> =>
    buildService(c);

  /**
   * The editorial layer, for routes only built with `editorial.enabled`: a 500,
   * because reaching the throw is a wiring bug in the engine.
   */
  const editorial = (
    c: Context,
  ): ContentTranslationEditorialService<TDefinition> => {
    if (!buildEditorial) {
      throw new HTTPException(500, {
        message: "This content type has no translation history.",
      });
    }

    return buildEditorial(c, { pluginId });
  };

  /**
   * The locale from the URL, length-checked only: the resolver answers an
   * unknown locale and a malformed one with the same 404, and the value is a
   * bound parameter.
   */
  const locale = (c: Context): string => {
    const value = c.req.param("locale") ?? "";
    if (value === "" || value.length > CONTENT_LOCALE_MAX_LENGTH) {
      throw new HTTPException(400, { message: "Invalid locale." });
    }

    return value;
  };

  // `delivery.redirects` adds a slug another record's URL history owns, in the
  // delivery union - see `withTranslationHttpErrors`. A union, so both shapes
  // are in the generated document.
  const conflict = jsonResponse(
    definition.delivery.enabled && definition.delivery.redirects.enabled
      ? z.union([zodContentTranslationConflict, zodContentDeliveryConflict])
      : zodContentTranslationConflict,
    definition.delivery.redirects.enabled
      ? "The translation moved, already exists, is the default one, a localized value is taken, or the address is reserved by a historical URL"
      : "The translation moved, already exists, is the default one, or a localized value is taken",
  );
  const invalidIdentifier = { description: "Invalid identifier or locale" };
  const notFound = {
    description: `${name}, locale or translation not found`,
  };

  /**
   * Announces one translation mutation, once its transaction has committed. The
   * effects respect `changed`, so a no-op emits nothing.
   */
  const announce = async (
    c: Context,
    outcome: ContentTranslationEditorialOutcome<TDefinition>,
  ): Promise<void> => {
    await contentTranslationEffects(c, definition, outcome, {
      model,
      pluginId,
    });
  };

  const list = buildRoute({
    pluginId,
    adminStaffPermission: staffPermission(CONTENT_PERMISSIONS.view),
    route: {
      method: "get",
      path: "/{id}/translations",
      description: `Which languages one ${name} exists in`,
      request: { params: model.schemas.params },
      responses: {
        200: jsonResponse(
          z.object({ edges: z.array(translationSchemas.select) }),
          "One entry per existing translation, with its values",
        ),
        400: invalidIdentifier,
      },
    },
    handler: async c => {
      // Every language of one record in one query: each localized input of the
      // edit form has its own language switcher, so it needs the whole set up
      // front.
      const edges = await translations(c).findManyRowsForItem(
        contentIdentifier(c, definition),
      );

      return c.json({ edges }, 200);
    },
  });

  const detail = buildRoute({
    pluginId,
    adminStaffPermission: staffPermission(CONTENT_PERMISSIONS.view),
    route: {
      method: "get",
      path: "/{id}/translations/{locale}",
      description: `One ${name} translation`,
      request: { params: translationSchemas.params },
      responses: {
        200: jsonResponse(translationSchemas.select, "Translation found"),
        400: invalidIdentifier,
        404: notFound,
      },
    },
    handler: async c => {
      const row = await translations(c).findByLocale(
        contentIdentifier(c, definition),
        locale(c),
      );
      if (!row) {
        throw new HTTPException(404, { message: "Translation not found." });
      }

      return c.json(row, 200);
    },
  });

  const create = buildRoute({
    pluginId,
    adminStaffPermission: staffPermission(CONTENT_PERMISSIONS.edit),
    route: {
      method: "post",
      path: "/{id}/translations/{locale}",
      description: `Add a ${name} translation`,
      middleware: [contentAdminAuthorGuard(model, "edit")],
      request: {
        params: translationSchemas.params,
        body: jsonBody(translationSchemas.createEnvelope),
      },
      responses: {
        201: jsonResponse(translationSchemas.select, "Translation created"),
        400: jsonResponse(zodContentInvalidInput, "Invalid input data"),
        404: notFound,
        409: conflict,
      },
    },
    handler: async c => {
      const id = contentIdentifier(c, definition);
      const target = locale(c);
      const { values } = await readJson(c, translationSchemas.createEnvelope);

      // On a draft record the translation is a draft too. A published record
      // takes its new language live with it: see the editorial service's `create`.
      const outcome = await withTranslationHttpErrors(
        "create",
        async () =>
          await writeContentAsAdmin(
            c,
            model,
            { action: "edit", id },
            async tx =>
              buildEditorial
                ? await editorial(c).create(id, target, values, {
                    actor: resolveContentActor(c),
                    tx,
                  })
                : plainOutcome(
                    "create",
                    await translations(c).create(id, target, values, { tx }),
                  ),
          ),
        { contentTypeId: definition.id, itemId: id, locale: target },
      );

      await announce(c, outcome);

      return c.json(outcome.row, 201);
    },
  });

  const update = buildRoute({
    pluginId,
    adminStaffPermission: staffPermission(CONTENT_PERMISSIONS.edit),
    route: {
      // PUT, not PATCH: an update replaces the translation it addresses.
      method: "put",
      path: "/{id}/translations/{locale}",
      description: `Update a ${name} translation`,
      middleware: [contentAdminAuthorGuard(model, "edit")],
      request: {
        params: translationSchemas.params,
        body: jsonBody(translationSchemas.updateEnvelope),
      },
      responses: {
        200: jsonResponse(
          z.object({
            /** `false` when nothing moved - the version is unchanged. */
            changed: z.boolean(),
            row: translationSchemas.select,
          }),
          "Translation updated, or already at those values",
        ),
        400: jsonResponse(zodContentInvalidInput, "Invalid or empty payload"),
        404: notFound,
        409: conflict,
      },
    },
    handler: async c => {
      const savedFrom = new Date();
      const id = contentIdentifier(c, definition);
      const target = locale(c);
      const { expectedVersion, values } = await readJson(
        c,
        translationSchemas.updateEnvelope,
      );

      const outcome = await withTranslationHttpErrors(
        "update",
        async () =>
          await writeContentAsAdmin(
            c,
            model,
            { action: "edit", id },
            async tx => {
              if (buildEditorial) {
                return await editorial(c).update(id, target, values, {
                  actor: resolveContentActor(c),
                  expectedVersion,
                  tx,
                });
              }
              const result = await translations(c).update(id, target, values, {
                expectedVersion,
                tx,
              });

              return result
                ? plainOutcome("update", result.row, {
                    changed: result.changed,
                    changedFields: result.changedFields,
                  })
                : null;
            },
          ),
        { contentTypeId: definition.id, itemId: id, locale: target },
      );
      if (!outcome) {
        throw new HTTPException(404, { message: "Translation not found." });
      }

      await announce(c, outcome);

      if (definition.liveEditing.enabled) {
        await commitContentDrafts(
          c,
          { contentTypeId: definition.id, itemId: id },
          { locales: [target], savedFrom },
        );
      }

      return c.json({ changed: outcome.changed, row: outcome.row }, 200);
    },
  });

  /**
   * The default-locale translation is not deletable: a 409, because the request
   * is well formed and the refusal is a state the client can act on.
   *
   * The body carries `expectedVersion` as the editorial delete does: a
   * confirmation dialog cannot ask about a change the person has not seen.
   */
  const remove = buildRoute({
    pluginId,
    adminStaffPermission: staffPermission(CONTENT_PERMISSIONS.delete),
    route: {
      method: "delete",
      path: "/{id}/translations/{locale}",
      description: `Delete a ${name} translation`,
      request: {
        params: translationSchemas.params,
        body: jsonBody(translationSchemas.versionEnvelope),
      },
      responses: {
        200: jsonResponse(translationSchemas.select, "Translation deleted"),
        400: invalidIdentifier,
        404: notFound,
        409: conflict,
      },
    },
    handler: async c => {
      const id = contentIdentifier(c, definition);
      const target = locale(c);
      const { expectedVersion } = await readJson(
        c,
        translationSchemas.versionEnvelope,
      );

      const outcome = await withTranslationHttpErrors(
        "delete",
        async () =>
          buildEditorial
            ? await editorial(c).delete(id, target, {
                actor: resolveContentActor(c),
                expectedVersion,
              })
            : await (async () => {
                const row = await translations(c).delete(id, target, {
                  expectedVersion,
                });

                return row ? plainOutcome("delete", row) : null;
              })(),
        { contentTypeId: definition.id, itemId: id, locale: target },
      );
      if (!outcome) {
        throw new HTTPException(404, { message: "Translation not found." });
      }

      await announce(c, outcome);

      return c.json(outcome.row, 200);
    },
  });

  // Gated on `publication` alone, not on `editorial`: the translation's status
  // column exists because of it, and requiring history to move it would leave
  // no generated way to reach it. With `editorial` the transition also captures
  // a revision in the write's transaction. Both paths meet again at `announce`.

  const transitionRoute = (action: "publish" | "unpublish") =>
    buildRoute({
      pluginId,
      adminStaffPermission: staffPermission(CONTENT_PERMISSIONS.publish),
      route: {
        method: "post",
        path: `/{id}/translations/{locale}/${action}`,
        middleware:
          action === "publish"
            ? [contentAdminAuthorGuard(model, "publish")]
            : [],
        description: `${action === "publish" ? "Publish" : "Unpublish"} one ${name} translation`,
        request: {
          params: translationSchemas.params,
          body: jsonBody(translationSchemas.versionEnvelope),
        },
        responses: {
          200: jsonResponse(
            z.object({
              /** `false` when it was already in that state - a true no-op. */
              changed: z.boolean(),
              row: translationSchemas.select,
            }),
            `Translation ${action}ed, or already ${action}ed`,
          ),
          400: invalidIdentifier,
          404: notFound,
          409: conflict,
        },
      },
      handler: async c => {
        const id = contentIdentifier(c, definition);
        const target = locale(c);
        const { expectedVersion } = await readJson(
          c,
          translationSchemas.versionEnvelope,
        );
        const transition = async (tx?: ContentDatabase) => {
          if (buildEditorial) {
            return await editorial(c)[action](id, target, {
              actor: resolveContentActor(c),
              expectedVersion,
              tx,
            });
          }
          const result = await translations(c)[action](id, target, {
            expectedVersion,
            tx,
          });

          return result
            ? plainOutcome(action, result.row, { changed: result.changed })
            : null;
        };

        const outcome = await withTranslationHttpErrors(
          "update",
          async () =>
            action === "publish"
              ? await writeContentAsAdmin(c, model, { action, id }, transition)
              : await transition(),
          { contentTypeId: definition.id, itemId: id, locale: target },
        );
        if (!outcome) {
          throw new HTTPException(404, { message: "Translation not found." });
        }

        await announce(c, outcome);

        return c.json({ changed: outcome.changed, row: outcome.row }, 200);
      },
    });

  const revisionParams = z.object({
    id: model.schemas.params.shape.id,
    locale: z.string().min(1).max(CONTENT_LOCALE_MAX_LENGTH),
    revisionId: z.coerce.number(),
  });

  const revisionList = buildRoute({
    pluginId,
    adminStaffPermission: staffPermission(CONTENT_PERMISSIONS.view),
    route: {
      method: "get",
      path: "/{id}/translations/{locale}/revisions",
      description: `History of one ${name} translation`,
      request: { params: translationSchemas.params, query: revisionQuery },
      responses: {
        200: jsonResponse(
          translationRevisionPage,
          "Revisions of this locale, newest first",
        ),
        400: invalidIdentifier,
        404: notFound,
      },
    },
    handler: async c => {
      const { cursor, first } = revisionQuery.parse(c.req.query());

      // The model filters on `languageId`, so the English history is
      // unreachable from the Polish tab.
      const page = await withTranslationHttpErrors(
        "read",
        async () =>
          await editorial(c).listRevisions(
            contentIdentifier(c, definition),
            locale(c),
            {
              cursor,
              limit: first,
            },
          ),
        { contentTypeId: definition.id },
      );

      return c.json(page, 200);
    },
  });

  const revisionDetail = buildRoute({
    pluginId,
    adminStaffPermission: staffPermission(CONTENT_PERMISSIONS.view),
    route: {
      method: "get",
      path: "/{id}/translations/{locale}/revisions/{revisionId}",
      description: `One revision of a ${name} translation`,
      request: { params: revisionParams },
      responses: {
        200: jsonResponse(translationRevisionDetailSchema, "Revision found"),
        400: invalidIdentifier,
        404: { description: "Revision not found" },
      },
    },
    handler: async c => {
      const revision = await withTranslationHttpErrors(
        "read",
        async () =>
          await editorial(c).findRevision(
            contentIdentifier(c, definition),
            locale(c),
            revisionIdentifier(c),
          ),
        { contentTypeId: definition.id },
      );
      if (!revision) {
        throw new HTTPException(404, { message: "Revision not found." });
      }

      return c.json(revision, 200);
    },
  });

  const restore = () =>
    buildRoute({
      pluginId,
      adminStaffPermission: staffPermission(CONTENT_PERMISSIONS.restore),
      route: {
        method: "post",
        path: "/{id}/translations/{locale}/revisions/{revisionId}/restore",
        middleware: [contentAdminAuthorGuard(model, "edit")],
        description: `Restore one ${name} translation to an earlier revision`,
        request: {
          params: revisionParams,
          body: jsonBody(translationSchemas.versionEnvelope),
        },
        responses: {
          200: jsonResponse(
            z.object({
              changed: z.boolean(),
              row: translationSchemas.select,
            }),
            "Translation restored, or already at those values",
          ),
          400: invalidIdentifier,
          404: { description: "Revision not found" },
          409: conflict,
          422: jsonResponse(
            zodContentUnprocessable,
            "The revision no longer fits this content type",
          ),
        },
      },
      handler: async c => {
        const id = contentIdentifier(c, definition);
        const target = locale(c);
        const revisionId = revisionIdentifier(c);
        const { expectedVersion } = await readJson(
          c,
          translationSchemas.versionEnvelope,
        );

        const outcome = await withTranslationHttpErrors(
          "update",
          async () =>
            await writeContentAsAdmin(
              c,
              model,
              { action: "edit", id },
              async tx =>
                await editorial(c).restore(id, target, revisionId, {
                  actor: resolveContentActor(c),
                  expectedVersion,
                  tx,
                }),
            ),
          { contentTypeId: definition.id, itemId: id, locale: target },
        );
        if (!outcome) {
          throw new HTTPException(404, { message: "Revision not found." });
        }

        await announce(c, outcome);
        await resetContentLiveRecord(
          c,
          { contentTypeId: definition.id, itemId: id },
          "restored",
        );

        return c.json({ changed: outcome.changed, row: outcome.row }, 200);
      },
    });

  /**
   * Mints a preview link for one language. Like `POST /{id}/preview`, but it
   * freezes both halves of the page: the record's newest shared revision and
   * this locale's newest translation revision.
   *
   * `can_view`, as a preview shows what the public route would. The link is the
   * credential from there on and is bound to this locale: on another language's
   * URL it is a 404. A locale with no translation is a 404 too, never a link to
   * the fallback.
   */
  const previewToken = buildRoute({
    pluginId,
    adminStaffPermission: staffPermission(CONTENT_PERMISSIONS.view),
    route: {
      method: "post",
      path: "/{id}/translations/{locale}/preview",
      description: `Create a preview link for one ${name} in one language`,
      request: { params: translationSchemas.params },
      responses: {
        200: jsonResponse(
          z.object({
            expiresAt: z.date(),
            locale: z.string(),
            /** `0` when the record predates its content type opting in. */
            revisionId: z.number(),
            token: z.string(),
            /** `0` when this locale has no translation revision to freeze. */
            translationRevisionId: z.number(),
            /** Absolute, and carrying `?locale=` so the reader stays bound. */
            url: z.url(),
            version: z.number(),
          }),
          "Preview link created",
        ),
        400: invalidIdentifier,
        404: notFound,
        503: {
          description:
            "This deployment has no usable web or API origin, so no link can be built",
        },
      },
    },
    handler: async c => {
      // Before the lookup, so a misconfigured install answers the same way for a
      // record that exists and one that does not.
      assertContentPreviewIsServable();

      const id = contentIdentifier(c, definition);
      const target = locale(c);

      const translation = await withTranslationHttpErrors(
        "read",
        async () => await translations(c).findByLocale(id, target),
        { contentTypeId: definition.id, itemId: id, locale: target },
      );
      if (!translation) {
        throw new HTTPException(404, { message: "Translation not found." });
      }

      const shared = model.editorialService?.(c, { pluginId });
      const sharedRevision = shared ? await shared.revisions.latest(id) : null;

      // The newest is also the last one retention prunes, so a shared link
      // lasts as long as any could.
      const history = buildEditorial
        ? await editorial(c).listRevisions(id, translation.locale, { limit: 1 })
        : { edges: [] };
      const translationRevisionId = history.edges[0]?.id ?? 0;

      const { expiresAt, token } = createContentPreviewToken({
        definition,
        itemId: id,
        languageId: translation.languageId,
        locale: translation.locale,
        pluginId,
        revisionId: sharedRevision?.id ?? 0,
        secret: await contentPreviewSecret(c),
        translationRevisionId,
        version: translation.version,
      });

      return c.json(
        {
          expiresAt,
          locale: translation.locale,
          revisionId: sharedRevision?.id ?? 0,
          token,
          translationRevisionId,
          url: contentPreviewUrl({
            definition,
            locale: translation.locale,
            pluginId,
            routing: contentLocaleRouting(c),
            slug: await resolveContentTranslationPreviewSlug(c, model, {
              id,
              values: translation.values,
            }),
            token,
          }),
          version: translation.version,
        },
        200,
      );
    },
  });

  /**
   * Which languages this record is publicly reachable in, and under which URL.
   * The front end takes this snapshot on each side of a mutation and expires
   * the difference, so it needs no copy of the fallback rule. `can_view`,
   * because the public API already says as much.
   */
  const publicLocales = buildRoute({
    pluginId,
    adminStaffPermission: staffPermission(CONTENT_PERMISSIONS.view),
    route: {
      method: "get",
      path: "/{id}/public-locales",
      description: `Which languages one ${name} is publicly reachable in`,
      request: { params: model.schemas.params },
      responses: {
        200: jsonResponse(
          z.object({
            edges: z.array(
              z.object({
                /** `false` when the fallback is what makes this locale public. */
                hasOwnTranslation: z.boolean(),
                isPublic: z.boolean(),
                locale: z.string(),
                slug: z.string(),
              }),
            ),
          }),
          "One entry per enabled language",
        ),
        400: invalidIdentifier,
      },
    },
    handler: async c =>
      c.json(
        {
          edges: await contentPublicLocaleStates(
            c,
            model,
            contentIdentifier(c, definition),
          ),
        },
        200,
      ),
  });

  const publication = definition.publication.enabled;
  const editorialEnabled = definition.editorial.enabled;

  return [
    list,
    detail,
    create,
    update,
    remove,
    ...(publication
      ? [transitionRoute("publish"), transitionRoute("unpublish")]
      : []),
    ...(editorialEnabled ? [revisionList, revisionDetail, restore()] : []),
    // `editorial.preview` already requires `publicApi`.
    ...(definition.editorial.preview.enabled ? [previewToken] : []),
    ...(definition.publicApi.enabled ? [publicLocales] : []),
  ];
};
