import type {
  ContentFieldMap,
  ResolvedContentAdminConfig,
  ResolvedContentBookmarksConfig,
  ResolvedContentDeliveryConfig,
  ResolvedContentLocalizationConfig,
  ResolvedContentPublicApiConfig,
  ResolvedContentSearchConfig,
} from "./types";

import { CONTENT_SEARCH_SLUG_PLACEHOLDER } from "./const";
import { ContentEngineError } from "./errors";

const OPTION_KEYS = new Set(["imageField", "pathTemplate", "titleField"]);

const DISABLED: ResolvedContentBookmarksConfig = { enabled: false };

const optionalName = (
  id: string,
  options: Record<string, unknown>,
  key: string,
): string | undefined => {
  const value = options[key];
  if (value === undefined) return undefined;
  if (typeof value !== "string" || value === "") {
    throw new ContentEngineError(`bookmarks.${key} is a field name.`, {
      contentTypeId: id,
    });
  }

  return value;
};

/**
 * Resolves `bookmarks` on a content type. A bookmark card shows a record the
 * member can still read, in their language, with a working link: so it needs
 * the public API that decides who may read it, a public text title and a way
 * to build the record's current URL. Throws at registration, never at
 * request time.
 */
export const resolveBookmarks = (
  id: string,
  // Checked at runtime: untyped callers can pass anything.
  bookmarks: unknown,
  {
    admin,
    delivery,
    fields,
    localization,
    publicApi,
    search,
  }: {
    admin: Pick<ResolvedContentAdminConfig, "titleField">;
    delivery: ResolvedContentDeliveryConfig;
    fields: ContentFieldMap;
    localization: Pick<ResolvedContentLocalizationConfig, "enabled">;
    publicApi: ResolvedContentPublicApiConfig;
    search: ResolvedContentSearchConfig;
  },
): ResolvedContentBookmarksConfig => {
  if (bookmarks === undefined || bookmarks === false) return DISABLED;
  if (
    bookmarks !== true &&
    (typeof bookmarks !== "object" ||
      bookmarks === null ||
      Array.isArray(bookmarks))
  ) {
    throw new ContentEngineError(
      "bookmarks is `true`, `false` or `{ titleField?, imageField?, pathTemplate? }`.",
      { contentTypeId: id },
    );
  }
  if (!publicApi.enabled) {
    throw new ContentEngineError(
      "bookmarks needs `publicApi`. A saved record is shown only while the member can still read it, and the public API is what decides that.",
      { contentTypeId: id },
    );
  }

  const options: Record<string, unknown> =
    bookmarks === true ? {} : { ...bookmarks };
  for (const key of Object.keys(options)) {
    if (!OPTION_KEYS.has(key)) {
      throw new ContentEngineError(
        `bookmarks has no option "${key}". Use titleField, imageField or pathTemplate.`,
        { contentTypeId: id },
      );
    }
  }
  const exposed = new Set<string>(publicApi.fields);

  const titleField =
    optionalName(id, options, "titleField") ??
    (delivery.enabled ? delivery.seo.titleField : null) ??
    (search.enabled ? search.titleField : null) ??
    admin.titleField;
  if (!titleField) {
    throw new ContentEngineError(
      "bookmarks needs a title: set `bookmarks.titleField`, `delivery.seo.titleField`, `search.titleField` or `admin.titleField`.",
      { contentTypeId: id },
    );
  }
  if (fields[titleField]?.kind !== "text") {
    throw new ContentEngineError(
      `bookmarks.titleField names "${titleField}", which is not a \`field.text()\` of this content type.`,
      { contentTypeId: id },
    );
  }
  if (!exposed.has(titleField)) {
    throw new ContentEngineError(
      `bookmarks.titleField names "${titleField}", which is not in publicApi.fields. A card only shows what a reader may already read.`,
      { contentTypeId: id },
    );
  }

  const imageField =
    optionalName(id, options, "imageField") ??
    (search.enabled ? search.imageField : null) ??
    (delivery.enabled ? (delivery.seo.openGraph?.imageField ?? null) : null);
  if (imageField !== null) {
    const descriptor = fields[imageField];
    if (
      descriptor?.kind !== "file" ||
      descriptor.multiple ||
      descriptor.localized === true
    ) {
      throw new ContentEngineError(
        `bookmarks.imageField names "${imageField}", which is not a shared single \`field.file()\` of this content type.`,
        { contentTypeId: id },
      );
    }
    if (!exposed.has(imageField)) {
      throw new ContentEngineError(
        `bookmarks.imageField names "${imageField}", which is not in publicApi.fields.`,
        { contentTypeId: id },
      );
    }
  }

  const pathTemplate = options.pathTemplate;
  if (pathTemplate !== undefined) {
    if (
      typeof pathTemplate !== "string" ||
      !pathTemplate.startsWith("/") ||
      pathTemplate.split(CONTENT_SEARCH_SLUG_PLACEHOLDER).length !== 2
    ) {
      throw new ContentEngineError(
        `bookmarks.pathTemplate is a path starting with "/" with exactly one ${CONTENT_SEARCH_SLUG_PLACEHOLDER}, such as "/recipes/${CONTENT_SEARCH_SLUG_PLACEHOLDER}".`,
        { contentTypeId: id },
      );
    }
    if (localization.enabled) {
      throw new ContentEngineError(
        "bookmarks.pathTemplate cannot link a localized content type: each language has its own URL. Enable `delivery` instead.",
        { contentTypeId: id },
      );
    }

    return { enabled: true, imageField, pathTemplate, titleField };
  }

  if (!delivery.enabled && !(search.enabled && search.pathTemplate !== "")) {
    throw new ContentEngineError(
      `bookmarks needs a link to the record: enable \`delivery\`, set \`search.pathTemplate\`, or set \`bookmarks.pathTemplate\` (such as "/recipes/${CONTENT_SEARCH_SLUG_PLACEHOLDER}").`,
      { contentTypeId: id },
    );
  }

  return { enabled: true, imageField, pathTemplate: null, titleField };
};
