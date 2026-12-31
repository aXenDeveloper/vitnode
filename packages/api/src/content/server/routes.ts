import type { Context } from "hono";

import { z } from "@hono/zod-openapi";
import { HTTPException } from "hono/http-exception";

import type { StorageFileUploadResult } from "../../models/storage";
import type { ContentId, ContentIdOf, ContentIdStrategy } from "../ids";
import type {
  AnyContentTypeDefinition,
  ContentFilterInput,
  ContentOrderableFieldName,
  ContentReferenceFieldName,
  ContentSelect,
} from "../types";
import type { ContentVisibilityAction } from "../visibility";
import type {
  ContentDuplicateOverrides,
  ContentDuplicationMethods,
  ContentEditorialDuplicationMethods,
} from "./duplicate";
import type { ContentEditorialOutcome } from "./editorial-service";
import type { ContentModel } from "./model";
import type { ContentPreviewTarget } from "./preview-target";
import type { ContentDatabase } from "./service";

import { checkStaffPermission } from "../../lib/check-staff-permission";
import { loadPublicPeople, zodPublicPerson } from "../../lib/public-people";
import { buildRoute } from "../../lib/route";
import {
  zodPaginationPageInfo,
  zodPaginationQuery,
} from "../../lib/with-pagination";
import { StorageImageUnprocessableError } from "../../models/storage";
import {
  buildContentAccessAdminRoutes,
  buildContentAccessEffectiveRoute,
} from "../access/server/admin-routes";
import { contentUploadVisibility } from "../access/server/files";
import { contentTypeName } from "../admin/labels";
import {
  zodContentConflict,
  zodContentDeliveryConflict,
  zodContentDuplicateRejection,
  zodContentInvalidInput,
  zodContentScheduleRejection,
  zodContentUnprocessable,
} from "../conflicts";
import {
  CONTENT_FILE_CODES,
  CONTENT_LOCALE_MAX_LENGTH,
  CONTENT_OPTIONS_LIMIT,
  CONTENT_PERMISSIONS,
  CONTENT_SCHEDULE_ACTIONS,
  CONTENT_SCHEDULE_STATUSES,
} from "../const";
import {
  contentFileConstraints,
  contentFileFolder,
  validateContentFile,
  zodContentFileDescriptor,
  zodContentFileFieldValue,
  zodContentFileReferenceRejection,
} from "../files";
import {
  CONTENT_SERIAL_MAX,
  contentIdKey,
  contentIdSchema,
  contentRelationStrategy,
  parseContentId,
  requireContentId,
} from "../ids";
import { partitionContentFields } from "../localization";
import {
  contentAdminStaffPermission,
  type ContentPermission,
  orderableColumns,
} from "../registry";
import { resolveContentActor } from "./actor";
import {
  contentAdminAuthorGuard,
  writeContentAsAdmin,
} from "./author-standing";
import { duplicationMethods } from "./duplicate";
import { contentDuplicateEffects } from "./duplicate-effects";
import { contentEditorialEffects } from "./editorial-effects";
import { emitContentEvent } from "./emit";
import {
  contentFileDescriptorFromUpload,
  contentFileFields,
  withContentRowFiles,
} from "./files";
import { withHttpErrors } from "./http-errors";
import { findContentLanguage } from "./language-resolver";
import {
  contentReferenceListColumns,
  contentReferenceListIdsAreNumeric,
  withContentReferenceLists,
  zodContentReferenceListItem,
  zodContentReferenceListItemAnyId,
} from "./list-references";
import { buildContentLiveRoutes } from "./live-routes";
import { commitContentDrafts } from "./live-store";
import { resetContentLiveRecord } from "./live/hooks";
import { contentLocaleRouting } from "./locale-routing";
import { buildContentLocalizedAdminRoutes } from "./localized-admin-routes";
import { resolveContentLocalizedValues } from "./localized-display";
import {
  moveContentRecord,
  parseContentMoveTarget,
  zodContentMoveBody,
} from "./move";
import { contentPublicStateOf } from "./page-cache";
import {
  assertContentPreviewIsServable,
  contentPreviewSecret,
  contentPreviewUrl,
} from "./preview-link";
import { resolveContentPreviewTarget } from "./preview-target";
import { createContentPreviewToken } from "./preview-token";
import { publicationMethods } from "./publication";
import { referencedByVisibleContent } from "./referenced-by";
import {
  revisionDetailSchema,
  revisionIdentifier,
  revisionPage,
  revisionQuery,
} from "./revision-params";
import {
  contentIdentifier,
  jsonBody,
  jsonResponse,
  readJson,
  readOptionalJson,
} from "./route-helpers";
import { syncContentRecordSearch, syncContentSearch } from "./search-sync";
import { buildContentTranslationRoutes } from "./translation-routes";
import { editorialVisibilityMethods, visibilityMethods } from "./visibility";
import { contentVisibilityEffects } from "./visibility-effects";

const zodLabels = z.record(z.string(), z.string().nullable());

const zodOptionsOf = (value: z.ZodType) =>
  z.object({
    items: z.array(
      z.object({
        avatarColor: z.string().optional(),
        color: z.string().optional(),
        label: z.string(),
        nameCode: z.string().optional(),
        value,
      }),
    ),
  });

const zodOptions = zodOptionsOf(z.number());
const zodOptionsAnyId = zodOptionsOf(z.union([z.number(), z.string()]));

// Independent of the content type, unlike what `buildContentRoutes` holds.
const versionSchema = z.number().int().positive();
const versionEnvelope = z.strictObject({ expectedVersion: versionSchema });
const visibilityBody = z.strictObject({
  expectedVersion: versionSchema.optional(),
});
const fieldParams = z.object({ field: z.string() });
const zodFileRejection = z.object({ code: z.string(), message: z.string() });

const scheduleAction = z.enum(CONTENT_SCHEDULE_ACTIONS);
const scheduleBody = z.strictObject({
  action: scheduleAction,
  scheduledFor: z.iso.datetime(),
});
const scheduleTime = z.union([z.date(), z.string()]);
const zodSchedule = z.object({
  action: scheduleAction,
  actorName: z.string().nullable(),
  completedAt: scheduleTime.nullable(),
  createdAt: scheduleTime,
  createdBy: z.number().nullable(),
  /** Set when the transition committed but its announcements have not. */
  effectsError: z.string().nullable(),
  id: z.number(),
  lastError: z.string().nullable(),
  scheduledFor: scheduleTime,
  status: z.enum(CONTENT_SCHEDULE_STATUSES),
});

const schedulePage = z.object({
  edges: z.array(zodSchedule),
  /**
   * Whether an in-process scheduler is running, so the dialog can refuse
   * schedules that would never fire. On this route because the debug endpoint
   * needs a permission the editor may not have.
   */
  hasCronAdapter: z.boolean(),
});

const scheduleResult = z.object({
  generation: z.number(),
  id: z.number(),
  scheduledFor: scheduleTime,
});

const deliveryState = z.object({
  /** `null` while the record has no public URL - a draft, say. */
  canonicalPath: z.string().nullable(),
  /**
   * Every address it has ever answered to, current one first, without the
   * storage columns of `core_content_slug_history`.
   */
  history: z.array(
    z.object({
      createdAt: z.date(),
      path: z.string(),
      retiredAt: z.date().nullable(),
      slug: z.string(),
    }),
  ),
  /** Whether the record is publicly reachable in this language now. */
  isPublic: z.boolean(),
  locale: z.string().nullable(),
});

const previewLink = z.object({
  expiresAt: z.date(),
  /** `0` when the record predates its content type opting in. */
  revisionId: z.number(),
  token: z.string(),
  /** Absolute: the web page when one is configured, else the API. */
  url: z.url(),
  version: z.number(),
});

const referenceStrategy = (
  definition: AnyContentTypeDefinition,
  field: string,
): ContentIdStrategy => {
  const fieldValue = definition.fields[field];

  return fieldValue.kind === "relation"
    ? contentRelationStrategy(definition, fieldValue)
    : "serial";
};

const notFound = (definition: AnyContentTypeDefinition): HTTPException =>
  new HTTPException(404, {
    message: `${contentTypeName(definition.id)} not found.`,
  });

/**
 * The five CRUD routes plus the picker-options route for one content type,
 * and every admin route its options add (revisions, schedules, translations,
 * duplicates, uploads and more). `buildContentAdminModule` mounts them; plugins
 * do not call this directly.
 *
 * Every route carries an explicit `adminStaffPermission`, and every path sits
 * under `/admin/` so the global admin session middleware runs - both are
 * required for `assertStaffPermission` to have an admin to check.
 */
export const buildContentRoutes = <
  TDefinition extends AnyContentTypeDefinition,
  P extends string,
>(
  model: ContentModel<TDefinition>,
  { pluginId }: { pluginId: P },
) => {
  const { definition, schemas } = model;
  const module = definition.permissionModule;

  const staffPermission = (permission: ContentPermission) =>
    contentAdminStaffPermission(pluginId, definition, permission);
  const name = contentTypeName(definition.id);

  const localized = definition.localization.enabled;

  /**
   * The file fields, by name. Without one the upload route is not mounted and
   * no `files` key is added to any response.
   */
  const fileFields = contentFileFields(definition);
  const hasFileFields = Object.keys(fileFields).length > 0;

  const hasReferenceLists = contentReferenceListColumns(definition).length > 0;

  /**
   * The resolved descriptor of each file field, keyed by field name, beside the
   * row: the form submits the identifier back and previews the descriptor.
   * `null` for a field holding no file, a list in stored order for a `multiple:
   * true` one - absent on the list route, which loads no junction table.
   */
  const zodFiles = z.record(z.string(), zodContentFileFieldValue);

  const withFiles = async <TRow extends object>(
    c: Context,
    rows: readonly TRow[],
  ): Promise<TRow[]> =>
    hasFileFields ? await withContentRowFiles(c, definition, rows) : [...rows];

  /**
   * One row's state in the language the list is being viewed in, only on a
   * localized content type. `null` when that language has no translation, which
   * the table renders as `Missing`.
   */
  const zodRowTranslation = z
    .object({
      locale: z.string(),
      publishedAt: z.date().nullable().optional(),
      status: z.string().optional(),
      title: z.string(),
      /**
       * Every localized value of that translation: the list shows localized
       * columns in the reader's own language. Loose, because the shape is the
       * content type's own.
       */
      values: z.record(z.string(), z.unknown()),
      version: z.number(),
    })
    .nullable();

  /**
   * One record, as the form that edits it needs it: the base row, the labels
   * behind its to-one references, and its collections. A list response leaves
   * the collections out, but without them the edit form would open on empty
   * sets and save them. `schemas.advancedSelect` is empty for a content type
   * that declares none.
   */
  const detailRow = schemas.selectObject.extend({
    labels: zodLabels,
    ...(hasFileFields ? { files: zodFiles } : {}),
    ...schemas.advancedSelect.shape,
  });
  const listRow = schemas.selectObject.extend({
    labels: zodLabels,
    ...(hasFileFields ? { files: zodFiles } : {}),
    ...(hasReferenceLists
      ? {
          references: z.record(
            z.string(),
            z.array(
              contentReferenceListIdsAreNumeric(definition)
                ? zodContentReferenceListItem
                : zodContentReferenceListItemAnyId,
            ),
          ),
        }
      : {}),
    ...(localized
      ? {
          localizedValues: z.record(z.string(), z.unknown()).optional(),
          translation: zodRowTranslation.optional(),
        }
      : {}),
  });
  const publicationResponse = z.object({
    /** `false` when the record was already in the requested state. */
    changed: z.boolean(),
    row: schemas.selectObject,
  });

  const referenceFieldNames = Object.entries(definition.fields)
    .filter(
      ([, fieldValue]) =>
        fieldValue.kind === "relation" || fieldValue.kind === "user",
    )
    .map(([name]) => name);

  // A predicate, not a cast: the picker route takes the field from the URL.
  const isReferenceField = (
    value: string,
  ): value is ContentReferenceFieldName<TDefinition> =>
    referenceFieldNames.includes(value);

  // A literal enum, so a column outside the allowlist is a 400 and shows in the
  // OpenAPI document. The service re-checks as defence in depth.
  const orderable = orderableColumns(definition) as [string, ...string[]];
  const paginationQuery = zodPaginationQuery.extend({
    order: z.enum(["asc", "desc"]).optional(),
    orderBy: z.enum(orderable).optional(),
    search: z.string().optional(),
  });
  const invalidIdentifier = { description: "Invalid identifier" };
  const editorial = definition.editorial.enabled;

  const writeRejection = (description: string) =>
    hasFileFields
      ? jsonResponse(
          z.union([zodContentInvalidInput, zodContentFileReferenceRejection]),
          `${description}, or a file this field may not hold`,
        )
      : jsonResponse(zodContentInvalidInput, description);

  // An editorial content type answers conflicts with a JSON body, so a client
  // can tell "someone saved first" from "that value is taken"; everything else
  // keeps the plain-text 409. `delivery.redirects` adds a third arm to the
  // union: an address another record's URL history still owns.
  const conflictSchema =
    definition.delivery.enabled && definition.delivery.redirects.enabled
      ? z.union([zodContentConflict, zodContentDeliveryConflict])
      : zodContentConflict;

  const uniqueConflict = editorial
    ? jsonResponse(
        conflictSchema,
        definition.delivery.redirects.enabled
          ? "A record with these values already exists, the version moved, or the address is reserved by a historical URL"
          : "A record with these values already exists, or the version moved",
      )
    : { description: "A record with these values already exists" };

  /**
   * The editorial service, for a route that only exists when there is one. A
   * revision is stamped with the content type's owner, so the plugin id is
   * passed in: `c.get("plugin")` is the plugin handling the request.
   */
  const editorialService = (c: Context) => {
    const build = model.editorialService;
    if (!build) {
      throw new HTTPException(500, {
        message: "This content type has no editorial workflow.",
      });
    }

    return build(c, { pluginId });
  };

  const previewEnabled = definition.editorial.preview.enabled;

  const previewUrl = (
    c: Context,
    token: string,
    target: ContentPreviewTarget,
  ): string =>
    contentPreviewUrl({
      definition,
      locale: target.locale,
      pluginId,
      routing: contentLocaleRouting(c),
      slug: target.slug,
      token,
    });

  const list = buildRoute({
    pluginId,
    adminStaffPermission: staffPermission(CONTENT_PERMISSIONS.view),
    route: {
      method: "get",
      path: "/",
      description: `List ${name} records`,
      request: {
        query: paginationQuery.extend({
          ...schemas.filters.shape,
          // The language the list is viewed in. It never filters: an admin list
          // shows the records a translator has not reached yet too.
          ...(localized
            ? {
                locale: z
                  .string()
                  .min(1)
                  .max(CONTENT_LOCALE_MAX_LENGTH)
                  .optional(),
              }
            : {}),
        }),
      },
      responses: {
        200: jsonResponse(
          z.object({
            edges: z.array(listRow),
            pageInfo: zodPaginationPageInfo,
          }),
          `${name} records retrieved successfully`,
        ),
        400: { description: "Invalid query parameters" },
      },
    },
    handler: async c => {
      // Each schema reads only the keys it owns and neither is strict, so a
      // stale bookmark or tracking parameter is ignored. A present but unknown
      // `orderBy` is a 400: it is a literal enum.
      const raw = c.req.query();
      const { cursor, first, last, order, orderBy, page, search } =
        paginationQuery.parse(raw);
      // Values are coerced from text here and an unsupported field cannot
      // survive the parse. The service checks kind and nullability again for
      // direct callers.
      const filters = schemas.filters.parse(raw) as ContentFilterInput<
        typeof definition
      >;

      const data = await model.service(c).findMany({
        filters,
        // From `z.enum(orderableColumns(definition))`, the allowlist
        // `ContentOrderableFieldName` approximates, but that type is deferred
        // while `TDefinition` is open. The service re-checks the name.
        orderBy: {
          column: orderBy as ContentOrderableFieldName<TDefinition>,
          order,
        },
        query: { cursor, first, last, page, search },
      });

      // One `WHERE id IN (...)` per enricher for the whole page, never one per
      // row, each skipped by a content type with nothing for it. They read the
      // base row and add keys of their own, so they run side by side and merge.
      const [withTranslations, withFileValues, withReferences] =
        await Promise.all([
          withRowTranslations(c, data, raw.locale),
          withFiles(c, data.edges),
          withContentReferenceLists(c, model, data.edges),
        ]);

      return c.json(
        {
          ...withTranslations,
          edges: withTranslations.edges.map((row, index) => ({
            ...withFileValues[index],
            ...withReferences[index],
            ...row,
          })),
        },
        200,
      );
    },
  });

  /**
   * Attaches each row's translation in the language the list is being viewed
   * in. One extra query for the page rather than a join, which would make the
   * page size depend on how many languages a record has.
   *
   * A locale with no translation comes back as `null` rather than being
   * dropped, so the list shows which records a translator has not reached yet.
   */
  const withRowTranslations = async (
    c: Context,
    data: { edges: { id: ContentId }[]; pageInfo: unknown },
    locale: string | undefined,
  ) => {
    const build = model.translationService;
    if (!localized || !build) return data;

    // An unknown locale means "no translation", not an error: a stale bookmark
    // naming a removed language should still show the list.
    const language =
      locale === undefined || locale.trim() === ""
        ? null
        : await findContentLanguage(c, locale);

    const translations = build(c);
    const { localizedFields } = partitionContentFields(definition.fields);
    const localizedFieldNames = Object.keys(localizedFields);
    // The first localized text field, like the locale editor's tab titles.
    const titleField =
      Object.entries(localizedFields).find(
        ([, fieldValue]) => fieldValue.kind === "text",
      )?.[0] ?? null;

    const rows = await translations.findManyRowsForItems(
      data.edges.map(row => row.id as ContentIdOf<TDefinition>),
    );
    const byItem = Map.groupBy(rows, row => contentIdKey(row.itemId));

    return {
      ...data,
      edges: data.edges.map(row => {
        const all = byItem.get(contentIdKey(row.id)) ?? [];
        const localizedValues = resolveContentLocalizedValues({
          defaultLocale: definition.localization.defaultLocale,
          fields: localizedFieldNames,
          locale: language?.locale ?? null,
          translations: all.map(item => ({
            locale: item.locale,
            values: item.values,
          })),
        });
        const translation = language
          ? all.find(item => item.locale === language.locale)
          : undefined;
        if (!translation) return { ...row, localizedValues, translation: null };

        const values = translation.values as Record<string, unknown>;
        const meta = translation as unknown as Record<string, unknown>;

        return {
          ...row,
          localizedValues,
          translation: {
            locale: translation.locale,
            ...(definition.publication.enabled
              ? {
                  publishedAt: meta.publishedAt as Date | null,
                  status: meta.status as string,
                }
              : {}),
            title:
              titleField === null
                ? ""
                : typeof values[titleField] === "string"
                  ? values[titleField]
                  : "",
            values,
            version: translation.version,
          },
        };
      }),
    };
  };

  const options = buildRoute({
    pluginId,
    adminStaffPermission: staffPermission(CONTENT_PERMISSIONS.view),
    route: {
      method: "get",
      path: "/options/{field}",
      description: `Picker options for a ${name} relation`,
      request: {
        params: fieldParams,
        query: z.object({
          /**
           * Label these identifiers instead of searching - a comma-separated
           * list. A form that opens holding to-many references has no labels on
           * its row, and would otherwise show co-authors as `7` and `12`.
           */
          ids: z.string().optional(),
          search: z.string().optional(),
        }),
      },
      responses: {
        200: jsonResponse(
          referenceFieldNames.every(
            field => referenceStrategy(definition, field) === "serial",
          )
            ? zodOptions
            : zodOptionsAnyId,
          `Up to ${CONTENT_OPTIONS_LIMIT} options`,
        ),
        400: { description: "Not a relation or user field" },
      },
    },
    handler: async c => {
      const field = c.req.param("field");
      if (!isReferenceField(field)) {
        throw new HTTPException(400, {
          message: "This field has no picker.",
        });
      }

      const raw = c.req.query("ids");
      const strategy = referenceStrategy(definition, field);
      const ids =
        raw === undefined
          ? undefined
          : raw
              .split(",")
              .map(value => parseContentId(strategy, value.trim()))
              .filter((value): value is ContentId => value !== null);

      const items = await model
        .service(c)
        .options(field, c.req.query("search"), ids);

      return c.json({ items }, 200);
    },
  });

  /**
   * The generated binary endpoint: one `multipart/form-data` upload per
   * request. The bytes travel here, and the JSON mutation carries an
   * identifier.
   *
   * The field is resolved from the URL and its descriptor is the authority:
   * `maxBytes`, `allowedMimeTypes` and `allowedExtensions` are the ones the
   * save-time check reads.
   *
   * One file per request, `multiple: true` or not: the AdminCP uploads a
   * gallery concurrently, and each file has its own progress, outcome and
   * error.
   *
   * Gated on `can_view` by the middleware and on `can_create` or `can_edit` in
   * the handler: a create-only role has to upload a cover for its new article,
   * and an edit-only role to replace one.
   */
  const uploadForm = z.object({
    file: z.instanceof(File).openapi({ format: "binary", type: "string" }),
  });

  const upload = buildRoute({
    pluginId,
    adminStaffPermission: staffPermission(CONTENT_PERMISSIONS.view),
    route: {
      method: "post",
      path: "/uploads/{field}",
      description: `Upload a file for one ${name} file field`,
      request: {
        params: fieldParams,
        body: {
          required: true,
          content: { "multipart/form-data": { schema: uploadForm } },
        },
      },
      responses: {
        200: jsonResponse(
          zodContentFileDescriptor,
          "File stored and recorded in core_files",
        ),
        400: jsonResponse(
          zodFileRejection,
          "Not a file field, or the file failed the field's own rules",
        ),
        403: jsonResponse(
          zodFileRejection,
          "Not allowed to write this content type",
        ),
        500: jsonResponse(
          zodFileRejection,
          "The install cannot store files - no adapter, or the image pipeline failed",
        ),
      },
    },
    handler: async c => {
      const field = c.req.param("field");
      const fieldValue = fileFields[field];
      // Every rejection below is a JSON `{ code, message }`: Hono renders an
      // `HTTPException` as plain text, which the browser cannot tell from an
      // HTML error page, and the uploader would only say "the upload failed".
      if (!fieldValue) {
        return c.json(
          {
            code: CONTENT_FILE_CODES.unknownField,
            message: `"${field}" is not a file field on this content type.`,
          },
          400,
        );
      }

      // Either write permission is enough - see the doc comment.
      const allowed = await Promise.all(
        [CONTENT_PERMISSIONS.create, CONTENT_PERMISSIONS.edit].map(
          async permission =>
            await checkStaffPermission(c, {
              module,
              permission,
              plugin: pluginId,
              type: "admin",
            }),
        ),
      );
      if (!allowed.some(Boolean)) {
        return c.json(
          {
            code: CONTENT_FILE_CODES.forbidden,
            message: `You do not have permission to upload a ${name}.`,
          },
          403,
        );
      }

      // `c.req.valid("form")` cannot infer through a generic route config. Hono
      // caches the parsed body, so the stream is not read twice.
      const { file } = uploadForm.parse(await c.req.parseBody());

      const constraints = contentFileConstraints(fieldValue);

      // Every configured rule, before a byte reaches the storage adapter.
      const rejected = validateContentFile(constraints, {
        mimeType: file.type === "" ? null : file.type,
        name: file.name,
        size: file.size,
      });
      if (rejected) return c.json(rejected, 400);

      let stored: StorageFileUploadResult;
      try {
        stored = await c.get("storage").upload({
          file,
          folder: contentFileFolder({ module, pluginId }),
          // Handed to the adapter too, as defence in depth.
          ...(constraints.allowedMimeTypes
            ? { allowedMimeTypes: [...constraints.allowedMimeTypes] }
            : {}),
          maxBytes: constraints.maxBytes,
          metadata: { contentTypeId: definition.id, field },
          // Behind access rules, and the adapter can keep it private: never a
          // public URL, only the record's authorized download route.
          visibility: contentUploadVisibility(c, model),
        });
      } catch (error) {
        // `StorageModel` throws `HTTPException`s whose messages the person
        // needs to read, so they are re-shaped into JSON rather than
        // rethrown. `StorageImageUnprocessableError` is the one 400 that is not
        // a bad file: only the conversion refused it, so `invalid` would have
        // somebody re-export a PNG that was never broken.
        if (!(error instanceof HTTPException)) throw error;

        const code =
          error instanceof StorageImageUnprocessableError
            ? CONTENT_FILE_CODES.unprocessable
            : error.status === 400
              ? CONTENT_FILE_CODES.invalid
              : CONTENT_FILE_CODES.storage;

        return c.json(
          { code, message: error.message },
          error.status === 400 ? 400 : 500,
        );
      }

      const descriptor = contentFileDescriptorFromUpload(stored);

      // The same rules against what was stored: `storage.image.webp` re-encodes
      // a PNG to `.webp`, which a `.png`-only field has to refuse now rather
      // than at save - and an image over WebP's 16383px per side keeps its own
      // format. The file is removed because nothing else refers to it.
      const stale = validateContentFile(constraints, descriptor);
      if (stale) {
        await c.get("storage").deleteFile(stored.id);

        return c.json(
          {
            code: stale.code,
            message: `${stale.message} The stored file is "${descriptor.name}" (${descriptor.mimeType ?? "unknown type"}). Image processing re-encodes uploads to WebP, and keeps an image too large for WebP in its original format - so this field's allowlist has to accept both.`,
          },
          400,
        );
      }

      return c.json(descriptor, 200);
    },
  });

  const detail = buildRoute({
    pluginId,
    adminStaffPermission: staffPermission(CONTENT_PERMISSIONS.view),
    route: {
      method: "get",
      path: "/{id}",
      description: `Get one ${name}`,
      request: { params: schemas.params },
      responses: {
        // `labels` like the list returns: a `relation` holds an identifier, and
        // the form has to show the name behind it.
        200: jsonResponse(detailRow, `${name} found`),
        400: invalidIdentifier,
        404: { description: `${name} not found` },
      },
    },
    handler: async c => {
      const id = contentIdentifier(c, definition);
      const service = model.service(c);
      const row = await service.findRowById(id);
      if (!row) throw notFound(definition);

      // Two queries per collection field, none without one. Spread after the
      // row because a collection is never one of its columns.
      const [withFileDescriptors] = await withFiles(c, [
        { ...row, ...(await service.advanced(id)) },
      ]);

      return c.json(withFileDescriptors, 200);
    },
  });

  const create = buildRoute({
    pluginId,
    adminStaffPermission: staffPermission(CONTENT_PERMISSIONS.create),
    route: {
      method: "post",
      path: "/",
      description: `Create a ${name}`,
      middleware: [contentAdminAuthorGuard(model, "create")],
      request: { body: jsonBody(schemas.create) },
      responses: {
        201: jsonResponse(schemas.selectObject, `${name} created successfully`),
        400: writeRejection("Invalid input data"),
        409: uniqueConflict,
      },
    },
    handler: async c => {
      const values = await readJson(c, schemas.create);

      // The transactional service writes the row and its first revision
      // together, so the history always has a state to restore back to.
      if (editorial) {
        const result = await withHttpErrors(
          "create",
          async () =>
            await writeContentAsAdmin(
              c,
              model,
              { action: "create" },
              async tx =>
                await editorialService(c).create(values, {
                  actor: resolveContentActor(c),
                  tx,
                }),
            ),
          { contentTypeId: definition.id, structured: true },
        );

        await contentEditorialEffects(c, definition, result, {
          model,
          pluginId,
        });

        return c.json(result.row, 201);
      }

      const row = await withHttpErrors(
        "create",
        async () =>
          await writeContentAsAdmin(
            c,
            model,
            { action: "create" },
            async tx => await model.service(c).create(values, { tx }),
          ),
      );

      // After the write has returned, never inside a transaction. `pluginId`
      // makes the envelope's owner the content type's plugin on every path.
      await emitContentEvent(
        c,
        definition,
        "created",
        { contentId: row.id },
        {
          pluginId,
          publicState: contentPublicStateOf(definition, null, row),
          row,
        },
      );

      // Normally a draft, but visibility is computed from the row.
      await syncContentRecordSearch(c, model, {
        operation: "create",
        pluginId,
        row,
      });

      return c.json(row, 201);
    },
  });

  const patchObject = (schema: z.ZodType): z.ZodObject =>
    z.strictObject((schema as z.ZodObject).shape);

  const translationSchemas = model.translationSchemas;
  const duplicateBody = z.strictObject({
    overrides: patchObject(schemas.update).optional(),
    ...(translationSchemas
      ? {
          translations: z
            .record(
              z.string().min(1).max(CONTENT_LOCALE_MAX_LENGTH),
              patchObject(translationSchemas.update),
            )
            .optional(),
        }
      : {}),
  });

  const duplicateId = contentIdSchema(definition.idStrategy);
  const duplicateResponse = z.object({
    id: duplicateId,
    locales: z.array(z.string()),
    row: schemas.selectObject,
    skippedLocales: z.array(z.string()),
    sourceId: duplicateId,
  });

  const copyOf = (
    sourceId: ContentIdOf<TDefinition>,
    copy: {
      row: ContentSelect<TDefinition>;
      skippedLocales: string[];
      translations: { locale: string }[];
    },
  ) => ({
    id: requireContentId(definition.idStrategy, copy.row.id, definition.id),
    locales: copy.translations.map(entry => entry.locale),
    row: copy.row,
    skippedLocales: copy.skippedLocales,
    sourceId,
  });

  const duplicate = buildRoute({
    pluginId,
    adminStaffPermission: staffPermission(CONTENT_PERMISSIONS.create),
    route: {
      method: "post",
      path: "/{id}/duplicate",
      middleware: [contentAdminAuthorGuard(model, "create")],
      description: `Duplicate a ${name} as a draft`,
      request: { params: schemas.params, body: jsonBody(duplicateBody) },
      responses: {
        201: jsonResponse(duplicateResponse, `${name} duplicated as a draft`),
        400: writeRejection("Invalid identifier or overrides"),
        403: { description: "Missing can_create or can_view" },
        404: { description: `${name} not found` },
        409: jsonResponse(
          z.union([
            zodContentConflict,
            zodContentDeliveryConflict,
            zodContentDuplicateRejection,
          ]),
          "No free slug for the copy, or an override collides with another record",
        ),
        422: jsonResponse(
          zodContentDuplicateRejection,
          "A unique field needs an override",
        ),
      },
    },
    handler: async c => {
      const canView = await checkStaffPermission(c, {
        module,
        permission: CONTENT_PERMISSIONS.view,
        plugin: pluginId,
        type: "admin",
      });
      if (!canView) {
        throw new HTTPException(403, {
          message: `You do not have permission to view this ${name}.`,
        });
      }

      const id = contentIdentifier(c, definition);
      const { overrides, translations } = (await readOptionalJson(
        c,
        duplicateBody,
      )) as ContentDuplicateOverrides<TDefinition>;
      const actor = resolveContentActor(c);

      if (editorial) {
        const outcome = await withHttpErrors(
          "create",
          async () =>
            await writeContentAsAdmin(
              c,
              model,
              { action: "create" },
              async tx =>
                await duplicationMethods<
                  ContentEditorialDuplicationMethods<TDefinition>
                >(definition, editorialService(c)).duplicate(id, {
                  actor,
                  overrides,
                  translations,
                  tx,
                }),
            ),
          { contentTypeId: definition.id, itemId: id, structured: true },
        );
        if (!outcome) throw notFound(definition);

        await contentDuplicateEffects(
          c,
          model,
          { kind: "editorial", outcome },
          { actorUserId: actor.userId, pluginId },
        );

        return c.json(copyOf(id, outcome), 201);
      }

      const result = await withHttpErrors(
        "create",
        async () =>
          await writeContentAsAdmin(
            c,
            model,
            { action: "create" },
            async tx =>
              await duplicationMethods<ContentDuplicationMethods<TDefinition>>(
                definition,
                model.service(c),
              ).duplicate(id, { overrides, translations, tx }),
          ),
        { contentTypeId: definition.id, itemId: id, structured: true },
      );
      if (!result) throw notFound(definition);

      await contentDuplicateEffects(
        c,
        model,
        { kind: "plain", result },
        { actorUserId: actor.userId, pluginId },
      );

      return c.json(copyOf(id, result), 201);
    },
  });

  /**
   * The editorial `PUT`: same path and method, one extra key in the body.
   * `expectedVersion` sits beside `values` because `schemas.update` is a strict
   * object of the content type's own fields. It is required: an update that
   * does not say which version it read could be a lost write.
   */
  const editorialUpdate = buildRoute({
    pluginId,
    adminStaffPermission: staffPermission(CONTENT_PERMISSIONS.edit),
    route: {
      method: "put",
      path: "/{id}",
      description: `Update a ${name}`,
      middleware: [contentAdminAuthorGuard(model, "edit")],
      request: {
        params: schemas.params,
        body: jsonBody(schemas.updateEnvelope),
      },
      responses: {
        200: jsonResponse(schemas.selectObject, `${name} updated successfully`),
        400: writeRejection("Invalid or empty payload"),
        404: { description: `${name} not found` },
        409: uniqueConflict,
      },
    },
    handler: async c => {
      const savedFrom = new Date();
      const id = contentIdentifier(c, definition);
      const { expectedVersion, values } = await readJson(
        c,
        schemas.updateEnvelope,
      );

      const result = await withHttpErrors(
        "update",
        async () =>
          await writeContentAsAdmin(
            c,
            model,
            { action: "edit", id },
            async tx =>
              await editorialService(c).update(id, values, {
                actor: resolveContentActor(c),
                expectedVersion,
                tx,
              }),
          ),
        { contentTypeId: definition.id, itemId: id, structured: true },
      );
      if (!result) throw notFound(definition);

      // `contentEditorialEffects` owns which event and which search operation
      // an outcome gets.
      await contentEditorialEffects(c, definition, result, { model, pluginId });

      if (definition.liveEditing.enabled) {
        await commitContentDrafts(
          c,
          { contentTypeId: definition.id, itemId: id },
          { locales: [null], savedFrom },
        );
      }

      return c.json(result.row, 200);
    },
  });

  const update = buildRoute({
    pluginId,
    adminStaffPermission: staffPermission(CONTENT_PERMISSIONS.edit),
    route: {
      // PUT, not PATCH: an update replaces the record it addresses.
      method: "put",
      path: "/{id}",
      description: `Update a ${name}`,
      middleware: [contentAdminAuthorGuard(model, "edit")],
      request: { params: schemas.params, body: jsonBody(schemas.update) },
      responses: {
        200: jsonResponse(schemas.selectObject, `${name} updated successfully`),
        400: writeRejection("Invalid or empty payload"),
        404: { description: `${name} not found` },
        409: uniqueConflict,
      },
    },
    handler: async c => {
      const values = await readJson(c, schemas.update);
      const id = contentIdentifier(c, definition);

      const result = await withHttpErrors(
        "update",
        async () =>
          await writeContentAsAdmin(
            c,
            model,
            { action: "edit", id },
            async tx => await model.service(c).update(id, values, { tx }),
          ),
      );
      if (!result) throw notFound(definition);

      if (result.changedFields.length > 0) {
        await emitContentEvent(
          c,
          definition,
          "updated",
          {
            changedFields: result.changedFields,
            contentId: result.row.id,
          },
          {
            pluginId,
            // An edit cannot move publication, so the row after it says both.
            publicState: contentPublicStateOf(
              definition,
              result.row,
              result.row,
            ),
          },
        );
      }

      // A slug change is just a rewritten `url`: the search document is keyed by
      // item type and id, so there is no stale document to clean up.
      await syncContentRecordSearch(c, model, {
        changedFields: result.changedFields,
        operation: "update",
        pluginId,
        row: result.row,
      });

      return c.json(result.row, 200);
    },
  });

  // `status` and `publishedAt` are absent from the strict create/update
  // schemas, so only these two routes move them over HTTP. Both are idempotent:
  // publishing a published record is a 200 that changed nothing.
  const publicationRoute = (action: "publish" | "unpublish") =>
    buildRoute({
      pluginId,
      adminStaffPermission: staffPermission(CONTENT_PERMISSIONS.publish),
      route: {
        method: "post",
        path: `/{id}/${action}` as const,
        description: `${action === "publish" ? "Publish" : "Unpublish"} a ${name}`,
        middleware:
          action === "publish"
            ? [contentAdminAuthorGuard(model, "publish")]
            : [],
        request: { params: schemas.params },
        responses: {
          200: jsonResponse(
            publicationResponse,
            `${name} ${action}ed, or already in that state`,
          ),
          400: invalidIdentifier,
          404: { description: `${name} not found` },
        },
      },
      handler: async c => {
        const id = contentIdentifier(c, definition);
        // Withdrawing one's own record stays possible under any sanction.
        const transition = async <TResult>(
          write: (tx?: ContentDatabase) => Promise<TResult>,
        ): Promise<TResult> =>
          action === "publish"
            ? await writeContentAsAdmin(c, model, { action, id }, write)
            : await write();

        if (editorial) {
          const result = await withHttpErrors(
            "update",
            async () =>
              await transition(
                async tx =>
                  await editorialService(c)[action](id, {
                    actor: resolveContentActor(c),
                    tx,
                  }),
              ),
            { contentTypeId: definition.id, itemId: id, structured: true },
          );
          if (!result) throw notFound(definition);

          // A no-op emits nothing, indexes nothing and leaves no revision.
          await contentEditorialEffects(c, definition, result, {
            model,
            pluginId,
          });

          return c.json({ changed: result.changed, row: result.row }, 200);
        }

        const service = publicationMethods(definition, model.service(c));

        const result = await withHttpErrors(
          "update",
          async () =>
            await transition(async tx => await service[action](id, { tx })),
        );
        if (!result) throw notFound(definition);

        // A no-op emits nothing.
        if (result.changed) {
          await emitContentEvent(
            c,
            definition,
            action === "publish" ? "published" : "unpublished",
            action === "publish" && result.publishedAt
              ? { contentId: id, publishedAt: result.publishedAt }
              : { contentId: id },
            {
              pluginId,
              // The transition is guarded on the status it flips, so the row
              // before it differs from the one after in that column alone.
              publicState: contentPublicStateOf(
                definition,
                {
                  ...result.row,
                  status: action === "publish" ? "draft" : "published",
                },
                result.row,
              ),
            },
          );
        }

        await syncContentRecordSearch(c, model, {
          changed: result.changed,
          operation: action,
          pluginId,
          row: result.row,
        });

        return c.json({ changed: result.changed, row: result.row }, 200);
      },
    });

  const visibilityRoute = (action: ContentVisibilityAction) =>
    buildRoute({
      pluginId,
      adminStaffPermission: staffPermission(CONTENT_PERMISSIONS.hide),
      route: {
        method: "post",
        path: `/{id}/${action}` as const,
        description:
          action === "hide"
            ? `Hide a ${name} from the public site, whatever its publication status`
            : `Make a hidden ${name} publicly available again`,
        middleware:
          action === "unhide" ? [contentAdminAuthorGuard(model, "edit")] : [],
        request: {
          params: schemas.params,
          body: { ...jsonBody(visibilityBody), required: false },
        },
        responses: {
          200: jsonResponse(
            publicationResponse,
            action === "hide"
              ? `${name} hidden, or already hidden`
              : `${name} visible again, or already visible`,
          ),
          400: invalidIdentifier,
          404: { description: `${name} not found` },
          ...(editorial
            ? {
                409: jsonResponse(
                  conflictSchema,
                  definition.delivery.redirects.enabled
                    ? "The version moved, or another record took the address meanwhile"
                    : "The version moved",
                ),
              }
            : {}),
        },
      },
      handler: async c => {
        const id = contentIdentifier(c, definition);
        const { expectedVersion } = await readOptionalJson(c, visibilityBody);
        const actor = resolveContentActor(c);

        // Showing one's own record again is an edit of it. Hiding it is not.
        const transition = async <TResult>(
          write: (tx?: ContentDatabase) => Promise<TResult>,
        ): Promise<TResult> =>
          action === "unhide"
            ? await writeContentAsAdmin(c, model, { action: "edit", id }, write)
            : await write();

        let outcome: ContentEditorialOutcome<AnyContentTypeDefinition>;

        if (editorial) {
          const result = await withHttpErrors(
            "update",
            async () =>
              await transition(
                async tx =>
                  await editorialVisibilityMethods(
                    definition,
                    editorialService(c),
                  )[action](id, { actor, expectedVersion, tx }),
              ),
            { contentTypeId: definition.id, itemId: id, structured: true },
          );
          if (!result) throw notFound(definition);

          outcome = result;
        } else {
          const result = await withHttpErrors(
            "update",
            async () =>
              await transition(
                async tx =>
                  await visibilityMethods(definition, model.service(c))[action](
                    id,
                    { actorUserId: actor.userId, tx },
                  ),
              ),
          );
          if (!result) throw notFound(definition);

          outcome = {
            changed: result.changed,
            changedFields: [],
            operation: action,
            previousSlug: null,
            restoredFromRevisionId: null,
            revisionId: null,
            row: result.row,
            version: 0,
            visibility: result.visibility,
          };
        }

        await contentVisibilityEffects(c, model, outcome, { pluginId });

        return c.json({ changed: outcome.changed, row: outcome.row }, 200);
      },
    });

  /**
   * `POST /{id}/move`: files the record under another container or category
   * (`move.field`), through the same write an edit takes, then emits `moved`.
   * Its own permission, because moving can change who may read the record.
   */
  const move = () =>
    buildRoute({
      pluginId,
      adminStaffPermission: staffPermission(CONTENT_PERMISSIONS.move),
      route: {
        method: "post",
        path: "/{id}/move",
        description: `Move a ${name} to another ${definition.move.field ?? "container"}`,
        middleware: [contentAdminAuthorGuard(model, "edit")],
        request: {
          params: schemas.params,
          body: jsonBody(zodContentMoveBody),
        },
        responses: {
          200: jsonResponse(
            publicationResponse,
            `${name} moved, or already there`,
          ),
          400: writeRejection(
            "Invalid identifier, or a destination the record cannot be filed under",
          ),
          404: { description: `${name} not found` },
          ...(editorial
            ? {
                409: jsonResponse(
                  conflictSchema,
                  "The version moved since the record was read",
                ),
              }
            : {}),
        },
      },
      handler: async c => {
        const id = contentIdentifier(c, definition);
        const body = await readJson(c, zodContentMoveBody);
        const to = parseContentMoveTarget(definition, body.to);
        if (to === null) {
          throw new HTTPException(400, {
            message: "That is not a destination this record can be moved to.",
          });
        }

        const result = await moveContentRecord(
          c,
          model as unknown as ContentModel<AnyContentTypeDefinition>,
          {
            expectedVersion: body.expectedVersion,
            id,
            pluginId,
            to,
            transact: async write =>
              await writeContentAsAdmin(
                c,
                model,
                { action: "edit", id },
                write,
              ),
          },
        );
        if (!result) throw notFound(definition);

        return c.json(
          { changed: result.changed, row: result.row as never },
          200,
        );
      },
    });

  const revisionParams = z.object({
    id: schemas.params.shape.id,
    revisionId: z.coerce.number(),
  });

  const revisionList = buildRoute({
    pluginId,
    adminStaffPermission: staffPermission(CONTENT_PERMISSIONS.view),
    route: {
      method: "get",
      path: "/{id}/revisions",
      description: `History of one ${name}`,
      request: { params: schemas.params, query: revisionQuery },
      responses: {
        200: jsonResponse(revisionPage, "Revisions, newest first"),
        400: { description: "Invalid query parameters" },
      },
    },
    handler: async c => {
      // Through the declared schema: `Number("abc")` would be `NaN` and
      // silently fall through to the default page size.
      const { cursor, first } = revisionQuery.parse(c.req.query());

      // Metadata only: the detail route loads one snapshot on demand.
      const page = await editorialService(c).revisions.list(
        contentIdentifier(c, definition),
        {
          cursor,
          limit: first,
        },
      );

      return c.json(page, 200);
    },
  });

  const revisionDetail = buildRoute({
    pluginId,
    adminStaffPermission: staffPermission(CONTENT_PERMISSIONS.view),
    route: {
      method: "get",
      path: "/{id}/revisions/{revisionId}",
      description: `One revision of a ${name}, with its snapshot`,
      request: { params: revisionParams },
      responses: {
        200: jsonResponse(revisionDetailSchema, "Revision found"),
        400: invalidIdentifier,
        404: { description: "Revision not found" },
      },
    },
    handler: async c => {
      // Scoped by the record in the URL as well as the revision id - the
      // revisions table is shared by every editorial content type in the
      // install, so an id on its own proves nothing about ownership.
      const revision = await editorialService(c).revisions.findById(
        contentIdentifier(c, definition),
        revisionIdentifier(c),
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
        path: "/{id}/revisions/{revisionId}/restore",
        middleware: [contentAdminAuthorGuard(model, "edit")],
        description: `Restore a ${name} to an earlier revision`,
        request: {
          params: revisionParams,
          body: jsonBody(versionEnvelope),
        },
        responses: {
          200: jsonResponse(
            publicationResponse,
            `${name} restored, or already at those values`,
          ),
          400: invalidIdentifier,
          404: { description: "Revision not found" },
          409: uniqueConflict,
          422: jsonResponse(
            zodContentUnprocessable,
            "The revision no longer fits this content type",
          ),
        },
      },
      handler: async c => {
        const id = contentIdentifier(c, definition);
        const revisionId = revisionIdentifier(c);
        const { expectedVersion } = await readJson(c, versionEnvelope);

        const result = await withHttpErrors(
          "update",
          async () =>
            await writeContentAsAdmin(
              c,
              model,
              { action: "edit", id },
              async tx =>
                await editorialService(c).restore(id, revisionId, {
                  actor: resolveContentActor(c),
                  expectedVersion,
                  tx,
                }),
            ),
          { contentTypeId: definition.id, itemId: id, structured: true },
        );
        if (!result) {
          throw new HTTPException(404, { message: "Revision not found." });
        }

        await contentEditorialEffects(c, definition, result, {
          model,
          pluginId,
        });
        await resetContentLiveRecord(
          c,
          { contentTypeId: definition.id, itemId: id },
          "restored",
        );

        return c.json({ changed: result.changed, row: result.row }, 200);
      },
    });

  /**
   * The delivery state of one record: where it lives, and where it used to.
   * `can_view` is enough, as it only reports what the slug mutations already
   * did. `locale` scopes it to one language when the slug is localized.
   */
  const deliveryDetail = buildRoute({
    pluginId,
    adminStaffPermission: staffPermission(CONTENT_PERMISSIONS.view),
    route: {
      method: "get",
      path: "/{id}/delivery",
      description: `Canonical URL and historical URLs of one ${name}`,
      request: {
        params: schemas.params,
        query: z.object({
          locale: z.string().min(1).max(CONTENT_LOCALE_MAX_LENGTH).optional(),
        }),
      },
      responses: {
        200: jsonResponse(deliveryState, `Delivery state of one ${name}`),
        400: invalidIdentifier,
        404: { description: `${name} not found` },
      },
    },
    handler: async c => {
      const build = model.deliveryService;
      if (!build) throw notFound(definition);

      const id = contentIdentifier(c, definition);
      const locale = c.req.query("locale");
      const delivery = build(c, { pluginId });

      // The canonical path comes from the public read, so a draft reports
      // `null` rather than a URL that answers 404.
      const [metadata, history] = await Promise.all([
        delivery.findById(id, { locale }),
        delivery.history(id, { locale }),
      ]);

      return c.json(
        {
          canonicalPath: metadata?.canonicalPath ?? null,
          history: history.map(entry => ({
            createdAt: entry.createdAt,
            path: entry.path,
            retiredAt: entry.retiredAt,
            slug: entry.slug,
          })),
          isPublic: metadata !== null,
          locale: metadata?.locale ?? null,
        },
        200,
      );
    },
  });

  const livePreviewPeople = buildRoute({
    pluginId,
    adminStaffPermission: staffPermission(CONTENT_PERMISSIONS.view),
    route: {
      method: "get",
      path: "/live-preview/people",
      description: `Public summaries of the people a ${name} live preview names`,
      request: {
        query: z.object({
          ids: z.string().optional(),
        }),
      },
      responses: {
        200: jsonResponse(
          z.object({ items: z.array(zodPublicPerson) }),
          "The people found, in the order asked",
        ),
      },
    },
    handler: async c => {
      const ids = (c.req.valid("query").ids ?? "")
        .split(",")
        .map(Number)
        .filter(id => Number.isSafeInteger(id) && id > 0)
        .slice(0, CONTENT_OPTIONS_LIMIT);
      const people = await loadPublicPeople(c, ids);

      return c.json(
        {
          items: ids.flatMap(id => {
            const person = people.get(id);

            return person ? [person] : [];
          }),
        },
        200,
      );
    },
  });

  /**
   * Mints a preview link for the record's newest revision. `can_view` is
   * enough, as a preview shows what the public route would; from there on the
   * link itself is the credential.
   *
   * Minted on demand, never with the list payload: a table of 25 rows must not
   * be 25 live bearer tokens for unpublished records in a browser's memory.
   */
  const previewToken = buildRoute({
    pluginId,
    adminStaffPermission: staffPermission(CONTENT_PERMISSIONS.view),
    route: {
      method: "post",
      path: "/{id}/preview",
      description: `Create a preview link for one ${name}`,
      request: { params: schemas.params },
      responses: {
        200: jsonResponse(previewLink, "Preview link created"),
        400: invalidIdentifier,
        404: { description: `${name} not found` },
        503: {
          description:
            "This deployment has no usable web or API origin, so no link can be built",
        },
      },
    },
    handler: async c => {
      // Before the lookup, so a misconfigured install answers the same way for
      // a record that exists and one that does not.
      assertContentPreviewIsServable();

      const id = contentIdentifier(c, definition);

      const row = await model.service(c).findById(id);
      if (!row) throw notFound(definition);

      // The newest revision is what the editor was looking at and the last one
      // retention prunes, so a shared link lasts as long as any could.
      const latest = await editorialService(c).revisions.latest(id);
      const version = (row as Record<string, unknown>).version;

      // Which page this previews, and in which language. A localized token must
      // carry one: the public preview route refuses a token that names a
      // different locale than it resolved.
      const target = await resolveContentPreviewTarget(c, model, { id, row });

      // The translation's own newest revision, so both halves of the preview
      // are frozen. `0` means "read it live", like `revisionId: 0` for the base
      // row.
      const translationRevisionId =
        target.locale !== undefined && model.translationEditorialService
          ? ((
              await model
                .translationEditorialService(c, { pluginId })
                .listRevisions(id, target.locale, { limit: 1 })
            ).edges[0]?.id ?? 0)
          : undefined;

      const { expiresAt, token } = createContentPreviewToken({
        definition,
        itemId: id,
        languageId: target.languageId,
        locale: target.locale,
        pluginId,
        revisionId: latest?.id ?? 0,
        secret: await contentPreviewSecret(c),
        translationRevisionId,
        version: latest?.version ?? (typeof version === "number" ? version : 1),
      });

      return c.json(
        {
          expiresAt,
          revisionId: latest?.id ?? 0,
          token,
          url: previewUrl(c, token, target),
          version:
            latest?.version ?? (typeof version === "number" ? version : 1),
        },
        200,
      );
    },
  });

  /** The schedules model, for a route that only exists when there is one. */
  const schedulesModel = (c: Context) => {
    const schedules = editorialService(c).schedules;
    if (!schedules) {
      throw new HTTPException(500, {
        message: "This content type has no scheduling.",
      });
    }

    return schedules;
  };

  const scheduleList = buildRoute({
    pluginId,
    adminStaffPermission: staffPermission(CONTENT_PERMISSIONS.view),
    route: {
      method: "get",
      path: "/{id}/schedules",
      description: `Pending and recent schedules for one ${name}`,
      request: { params: schemas.params },
      responses: {
        200: jsonResponse(
          schedulePage,
          "Pending schedules first, then the most recent settled ones",
        ),
        400: invalidIdentifier,
      },
    },
    handler: async c => {
      const edges = await schedulesModel(c).listForItem(
        contentIdentifier(c, definition),
      );

      return c.json(
        { edges, hasCronAdapter: c.get("core")?.hasCronAdapter ?? false },
        200,
      );
    },
  });

  const scheduleCreate = () =>
    buildRoute({
      pluginId,
      // `can_publish`, not `can_edit`: booking a publication is publishing.
      adminStaffPermission: staffPermission(CONTENT_PERMISSIONS.publish),
      route: {
        method: "post",
        path: "/{id}/schedule",
        middleware: [contentAdminAuthorGuard(model, "publish")],
        description: `Schedule a ${name} to publish or unpublish later`,
        request: {
          params: schemas.params,
          body: jsonBody(scheduleBody),
        },
        responses: {
          200: jsonResponse(scheduleResult, "Scheduled"),
          400: jsonResponse(
            zodContentScheduleRejection,
            "That time will not work",
          ),
          404: { description: `${name} not found` },
        },
      },
      handler: async c => {
        const id = contentIdentifier(c, definition);
        const { action, scheduledFor } = await readJson(c, scheduleBody);

        // Before anything is written: a schedule for a missing record is dead.
        // After the body is parsed, so an invalid one is a 400 without a read.
        // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
        const row = await model.service(c).findById(id);
        if (!row) throw notFound(definition);

        const actor = resolveContentActor(c);
        const result = await withHttpErrors(
          "update",
          async () =>
            await writeContentAsAdmin(
              c,
              model,
              {
                action: "publish",
                id,
                // A running schedule holds its own row while it waits for the
                // record, so this one takes them in the same order.
                lockFirst: async tx => {
                  await schedulesModel(c).lockPending(id, tx);
                },
              },
              async tx =>
                await schedulesModel(c).schedule({
                  action,
                  actorUserId: actor.userId,
                  itemId: id,
                  scheduledFor: new Date(scheduledFor),
                  tx,
                }),
            ),
          { contentTypeId: definition.id, itemId: id, structured: true },
        );

        // Scheduling changes no field value, so it writes no revision and burns
        // no version, but other plugins may react to it.
        await emitContentEvent(
          c,
          definition,
          "scheduled",
          {
            action,
            actorUserId: actor.userId,
            contentId: id,
            scheduledFor: result.scheduledFor,
            scheduleId: result.id,
          } as never,
          { pluginId },
        );

        return c.json(result, 200);
      },
    });

  const scheduleCancel = () =>
    buildRoute({
      pluginId,
      adminStaffPermission: staffPermission(CONTENT_PERMISSIONS.publish),
      route: {
        method: "post",
        path: "/{id}/schedule/{scheduleId}/cancel",
        description: `Cancel a pending schedule for one ${name}`,
        request: {
          params: z.object({
            id: schemas.params.shape.id,
            scheduleId: z.coerce.number(),
          }),
        },
        responses: {
          200: jsonResponse(z.object({ cancelled: z.boolean() }), "Cancelled"),
          400: invalidIdentifier,
          404: { description: "Schedule not found" },
        },
      },
      handler: async c => {
        const id = contentIdentifier(c, definition);
        const scheduleId = Number(c.req.param("scheduleId"));
        if (
          !Number.isInteger(scheduleId) ||
          scheduleId <= 0 ||
          scheduleId > CONTENT_SERIAL_MAX
        ) {
          throw new HTTPException(400, {
            message: "Invalid schedule identifier.",
          });
        }

        // Scoped by the record in the URL as well as the schedule id: the table
        // is shared, so an id alone proves nothing about ownership.
        const cancelled = await schedulesModel(c).cancel(id, scheduleId);
        if (!cancelled) {
          throw new HTTPException(404, { message: "Schedule not found." });
        }

        const actor = resolveContentActor(c);
        await emitContentEvent(
          c,
          definition,
          "schedule_cancelled",
          {
            action: cancelled.action,
            actorUserId: actor.userId,
            contentId: id,
            scheduleId,
          } as never,
          { pluginId },
        );

        // The queued task is left alone: it wakes up, finds the row cancelled
        // and does nothing.
        return c.json({ cancelled: true }, 200);
      },
    });

  const deleteQuery = z.object({ warnIfLinked: z.literal("1").optional() });
  const referenceWarning = jsonResponse(
    z.object({ code: z.literal("CONTENT_HAS_BACKLINKS") }),
    "Another record links here. Confirm deletion to continue.",
  );
  const checkLinks = async (c: Context, id: ContentId) =>
    c.req.query("warnIfLinked") === "1" &&
    (await referencedByVisibleContent(c, definition.id, id));

  /**
   * The editorial `DELETE`: same path and method, one required body key. In the
   * body because a query parameter would end up in access logs and browser
   * history. Required because deleting is the widest overwrite there is, and
   * the dialog cannot describe a change the person has not seen.
   */
  const editorialRemove = buildRoute({
    pluginId,
    adminStaffPermission: staffPermission(CONTENT_PERMISSIONS.delete),
    route: {
      method: "delete",
      path: "/{id}",
      description: `Delete a ${name}`,
      request: {
        params: schemas.params,
        query: deleteQuery,
        body: jsonBody(versionEnvelope),
      },
      responses: {
        200: jsonResponse(schemas.selectObject, `${name} deleted successfully`),
        400: invalidIdentifier,
        404: { description: `${name} not found` },
        409: jsonResponse(
          zodContentConflict,
          "Still referenced by other content, or the version moved",
        ),
        412: referenceWarning,
      },
    },
    handler: async c => {
      const id = contentIdentifier(c, definition);
      const { expectedVersion } = await readJson(c, versionEnvelope);

      if (await checkLinks(c, id)) {
        return c.json({ code: "CONTENT_HAS_BACKLINKS" as const }, 412);
      }

      // The history outlives the record: a final `delete` revision is what makes
      // "who removed this, and what did it say" answerable afterwards.
      const result = await withHttpErrors(
        "delete",
        async () =>
          await editorialService(c).delete(id, {
            actor: resolveContentActor(c),
            expectedVersion,
          }),
        { contentTypeId: definition.id, itemId: id, structured: true },
      );
      if (!result) throw notFound(definition);

      await contentEditorialEffects(c, definition, result, { model, pluginId });
      await resetContentLiveRecord(
        c,
        { contentTypeId: definition.id, itemId: id },
        "deleted",
      );

      return c.json(result.row, 200);
    },
  });

  const remove = buildRoute({
    pluginId,
    adminStaffPermission: staffPermission(CONTENT_PERMISSIONS.delete),
    route: {
      method: "delete",
      path: "/{id}",
      description: `Delete a ${name}`,
      request: { params: schemas.params, query: deleteQuery },
      responses: {
        200: jsonResponse(schemas.selectObject, `${name} deleted successfully`),
        400: invalidIdentifier,
        404: { description: `${name} not found` },
        409: { description: "Still referenced by other content" },
        412: referenceWarning,
      },
    },
    handler: async c => {
      const id = contentIdentifier(c, definition);

      if (await checkLinks(c, id)) {
        return c.json({ code: "CONTENT_HAS_BACKLINKS" as const }, 412);
      }

      const row = await withHttpErrors("delete", async () =>
        model.service(c).delete(id),
      );
      if (!row) throw notFound(definition);

      await emitContentEvent(
        c,
        definition,
        "deleted",
        { contentId: row.id },
        {
          pluginId,
          publicState: contentPublicStateOf(definition, row, null),
          row,
        },
      );

      // Drafts are indexed as private documents, so every delete removes one;
      // deleting a missing document is harmless and repairs drift.
      await syncContentSearch(c, definition, {
        operation: "delete",
        pluginId,
        row,
      });

      return c.json(row, 200);
    },
  });

  return [
    list,
    options,
    detail,
    create,
    // Same method and path either way; only the body shape differs, so exactly
    // one of the two is ever mounted.
    editorial ? editorialUpdate : update,
    editorial ? editorialRemove : remove,
    ...(definition.publication.enabled
      ? [publicationRoute("publish"), publicationRoute("unpublish")]
      : []),
    ...(definition.duplication.enabled ? [duplicate] : []),
    ...(definition.move.enabled ? [move()] : []),
    ...(definition.visibility.enabled
      ? [visibilityRoute("hide"), visibilityRoute("unhide")]
      : []),
    ...(editorial ? [revisionList, revisionDetail, restore()] : []),
    ...(definition.liveEditing.enabled
      ? buildContentLiveRoutes(model, { pluginId })
      : []),
    // Mounted only for a content type that declares a file field, so nothing
    // else gains a binary endpoint it has no use for.
    ...(hasFileFields ? [upload] : []),
    ...(previewEnabled ? [previewToken, livePreviewPeople] : []),
    ...(definition.delivery.enabled ? [deliveryDetail] : []),
    ...(definition.editorial.scheduling.enabled
      ? [scheduleList, scheduleCreate(), scheduleCancel()]
      : []),
    // Same module, same permissions. A scope content type gets the access
    // editor routes a container collection has; one filed under scopes gets the
    // effective-access check its editor shows.
    ...(definition.access.scope.enabled
      ? buildContentAccessAdminRoutes({
          familyId: definition.id,
          permissions: {
            edit: staffPermission(CONTENT_PERMISSIONS.edit),
            view: staffPermission(CONTENT_PERMISSIONS.view),
          },
          pluginId,
        })
      : []),
    ...(definition.access.from
      ? [
          buildContentAccessEffectiveRoute({
            contentTypeId: definition.id,
            permission: staffPermission(CONTENT_PERMISSIONS.view),
            pluginId,
          }),
        ]
      : []),
    ...(definition.localization.enabled
      ? [
          ...buildContentTranslationRoutes(model, { pluginId }),
          // One transaction across the base row and every language it changed.
          ...buildContentLocalizedAdminRoutes(model, { pluginId }),
        ]
      : []),
  ];
};
