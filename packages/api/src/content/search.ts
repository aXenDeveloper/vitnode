import type { ContentId } from "./ids";
import type { ContentLocaleRouting } from "./public-url";
import type { AnyContentTypeDefinition } from "./types";

import { CONTENT_SEARCH_SLUG_PLACEHOLDER } from "./const";
import { contentIdKey } from "./ids";
import { isContentReferenceCollection, splitContentFieldPath } from "./paths";
import { contentPublicHref, contentPublicUrl } from "./public-url";

export const contentSearchTemplateUrl = ({
  pathTemplate,
  routing,
  slug,
}: {
  pathTemplate: string;
  routing: ContentLocaleRouting;
  slug: string;
}): null | string => {
  const trimmed = slug.trim();
  if (trimmed === "" || pathTemplate === "") return null;

  const url = contentPublicUrl({
    internalPath: pathTemplate
      .split(CONTENT_SEARCH_SLUG_PLACEHOLDER)
      .join(encodeURIComponent(trimmed)),
    locale: routing.defaultLocale,
    routing,
  });

  return url === null ? null : contentPublicHref(url);
};

export const contentSearchUrl = ({
  definition,
  locale,
  routing,
  slug,
}: {
  definition: AnyContentTypeDefinition;
  locale?: string;
  routing: ContentLocaleRouting;
  slug: string;
}): null | string => {
  const trimmed = slug.trim();
  if (trimmed === "" || definition.search.pathTemplate === "") return null;

  const localized = definition.localization.enabled;
  const language = locale?.trim() ?? "";

  // No locale, no URL: a link to the wrong language is worse than no link.
  if (localized && language === "") return null;

  const url = contentPublicUrl({
    internalPath: definition.search.pathTemplate
      .split(CONTENT_SEARCH_SLUG_PLACEHOLDER)
      .join(encodeURIComponent(trimmed)),
    locale: localized ? language : routing.defaultLocale,
    routing,
  });

  return url === null ? null : contentPublicHref(url);
};

export type ContentSearchContextSource =
  | {
      containerType: string;
      field: string;
      kind: "container";
      pathTemplate: string;
    }
  | { field: string; kind: "relation"; target: AnyContentTypeDefinition };

export const contentSearchContextSource = (
  definition: AnyContentTypeDefinition,
): ContentSearchContextSource | null => {
  const context = definition.search.enabled ? definition.search.context : null;
  if (!context) return null;

  const descriptor = definition.fields[context.field];
  if (context.kind === "relation" && descriptor?.kind === "relation") {
    return {
      field: context.field,
      kind: "relation",
      target: descriptor.target(),
    };
  }
  if (context.kind === "container" && descriptor?.kind === "container") {
    return {
      containerType: descriptor.definition.id,
      field: context.field,
      kind: "container",
      pathTemplate: context.pathTemplate,
    };
  }

  return null;
};

export const contentSearchTitleRelation = (
  definition: AnyContentTypeDefinition,
): null | { field: string; target: AnyContentTypeDefinition } => {
  const { search } = definition;
  if (!search.enabled) return null;

  const descriptor = definition.fields[search.titleField];
  if (descriptor?.kind !== "relation") return null;

  return { field: search.titleField, target: descriptor.target() };
};

export const contentSearchDocumentId = (
  definition: AnyContentTypeDefinition,
  id: ContentId,
  locale?: string,
): string =>
  locale === undefined || locale === ""
    ? `${definition.id}:${contentIdKey(id)}`
    : `${definition.id}:${contentIdKey(id)}:${locale}`;

/**
 * Every field whose value the search document is built from, the URL's slug
 * included: decides whether an update changed the document, and which columns a
 * rebuild projects.
 */
export const contentSearchIndexedFieldNames = (
  definition: AnyContentTypeDefinition,
): string[] => {
  const { publicApi, search } = definition;
  if (!search.enabled) return [];

  return [
    ...new Set(
      [
        search.titleField,
        search.descriptionField,
        ...search.contentFields,
        publicApi.slugField,
        search.authorField,
        search.imageField,
        search.context?.field,
      ].filter((name): name is string => Boolean(name)),
    ),
  ];
};

/**
 * Everything a `changedFields` entry may name that would change the document:
 * the indexed names, plus the container of every indexed leaf path, because a
 * repeatable reports itself whole (`faq`) while the configuration names its
 * leaves (`faq.question`).
 */
export const contentSearchIndexedPaths = (
  definition: AnyContentTypeDefinition,
): Set<string> => {
  const names = contentSearchIndexedFieldNames(definition);

  return new Set(
    names.flatMap(name => {
      const path = splitContentFieldPath(name);

      return path ? [name, path[0]] : [name];
    }),
  );
};

/**
 * The collection fields a search document is made of. Empty when the search
 * config names no collection path; otherwise also the allowlist of what is
 * loaded, so indexing `faq.answer` never queries a private junction table.
 */
export const contentSearchIndexedCollections = (
  definition: AnyContentTypeDefinition,
): string[] => {
  const owners = new Set<string>();

  for (const name of contentSearchIndexedFieldNames(definition)) {
    const owner = splitContentFieldPath(name)?.[0] ?? name;

    const fieldValue = definition.fields[owner];
    if (!fieldValue) continue;
    if (
      fieldValue.kind !== "repeatable" &&
      !isContentReferenceCollection(fieldValue)
    ) {
      continue;
    }

    owners.add(owner);
  }

  return [...owners];
};

/**
 * Whether any indexed field lives in a generated collection table, so the
 * effects layer has to read a record's collections back after a write: child
 * rows are not on the row the mutation returned.
 */
export const contentSearchIndexesCollections = (
  definition: AnyContentTypeDefinition,
): boolean => contentSearchIndexedCollections(definition).length > 0;
