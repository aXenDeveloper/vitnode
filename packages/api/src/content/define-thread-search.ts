import type {
  ContentFieldMap,
  ContentSearchConfig,
  ResolvedContentDeliveryConfig,
  ResolvedContentPublicApiConfig,
  ResolvedContentPublicWriteConfig,
  ResolvedContentThreadConfig,
} from "./types";

import {
  CONTENT_SEARCH_SLUG_PLACEHOLDER,
  CONTENT_SEARCH_TEXT_KINDS,
} from "./const";

const DELIVERY_SLUG_SEGMENT = ":slug";

const searchTextKinds: ReadonlySet<string> = new Set(CONTENT_SEARCH_TEXT_KINDS);

const rootIsSearchable = (
  id: string,
  fields: ContentFieldMap,
  rootField: string,
) => {
  const root = fields[rootField];
  if (root?.kind !== "relation" || root.self) return false;

  try {
    return root.target().search.enabled;
  } catch (error) {
    // oxlint-disable-next-line no-console
    console.warn(
      `[Content Engine] ${id}: the target of the thread root "${rootField}" could not be read while this content type was being defined, usually because of a circular import. Its records are left out of search. Break the cycle, or declare \`search\` (\`false\` keeps them out).`,
      error,
    );

    return false;
  }
};

export const defaultThreadSearch = ({
  delivery,
  fields,
  id,
  publicApi,
  publicWrite,
  thread,
}: {
  delivery: ResolvedContentDeliveryConfig;
  fields: ContentFieldMap;
  id: string;
  publicApi: ResolvedContentPublicApiConfig;
  publicWrite: ResolvedContentPublicWriteConfig;
  thread: ResolvedContentThreadConfig;
}): ContentSearchConfig | undefined => {
  if (!thread.enabled || !delivery.enabled || !publicApi.enabled) {
    return undefined;
  }
  if (!rootIsSearchable(id, fields, thread.rootField)) return undefined;

  const exposed = new Set<string>(publicApi.fields);
  const contentFields = Object.entries(fields)
    .filter(
      ([name, descriptor]) =>
        exposed.has(name) &&
        name !== publicApi.slugField &&
        searchTextKinds.has(descriptor.kind),
    )
    .map(([name]) => name);
  const [firstContentField, ...otherContentFields] = contentFields;
  if (firstContentField === undefined) return undefined;

  const pathTemplate = delivery.path
    .split("/")
    .map(segment =>
      segment === DELIVERY_SLUG_SEGMENT
        ? CONTENT_SEARCH_SLUG_PLACEHOLDER
        : segment,
    )
    .join("/");

  const owner = publicWrite.ownerField;
  const search: ContentSearchConfig = {
    contentFields: [firstContentField, ...otherContentFields],
    pathTemplate,
    titleField: thread.rootField,
  };

  return owner !== null && fields[owner]?.kind === "user"
    ? { ...search, authorField: owner }
    : search;
};
