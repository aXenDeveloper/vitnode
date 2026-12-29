import type { QueryClient } from "@tanstack/react-query";

import { queryOptions } from "@tanstack/react-query";

import {
  MAX_NAMESPACE_DEPTH,
  MAX_NAMESPACE_LENGTH,
  MAX_NAMESPACES,
  namespaceProblem,
  normalizeNamespaceList,
} from "@/routing";

import { getIntlRuntime } from "./runtime";

export { MAX_NAMESPACE_DEPTH, MAX_NAMESPACE_LENGTH, MAX_NAMESPACES };

/** The strings every page needs, whatever else it renders. */
export const GLOBAL_NAMESPACE = "core.global";

/** Everything a message entry's key starts with, before the language. */
export const INTL_QUERY_SCOPE = ["vitnode", "intl"] as const;

const intlQueryPrefix = (locale: string) => [...INTL_QUERY_SCOPE, locale];

const normalizeNamespaces = normalizeNamespaceList;

const assertNamespace = (value: unknown, index: number): string => {
  const problem = namespaceProblem(value);

  if (problem) throw new Error(`namespaces[${index}] ${problem}`);

  return value as string;
};

/**
 * What the host's server function will accept, passed to
 * `createServerFn().validator(...)` by the host. The input is untrusted: a
 * server function is a public `POST` endpoint.
 *
 * An unknown locale degrades to the default language, so a stale link to a
 * removed one still renders. A namespace is only ever sent by an app's own
 * code, so anything unexpected is rejected.
 */
export const validateIntlInput = (input: unknown) => {
  const { localeRouting } = getIntlRuntime();

  if (typeof input !== "object" || input === null) {
    throw new Error("Expected an object.");
  }

  const { locale, namespaces } = input as {
    locale?: unknown;
    namespaces?: unknown;
  };

  if (typeof locale !== "string") throw new Error("locale must be a string.");
  if (!Array.isArray(namespaces)) {
    throw new Error("namespaces must be an array.");
  }
  // Checked first, so a caller cannot make the server walk an arbitrarily long
  // list.
  if (namespaces.length > MAX_NAMESPACES) {
    throw new Error(`At most ${MAX_NAMESPACES} namespaces may be requested.`);
  }

  return {
    locale: localeRouting.isSupportedLocale(locale)
      ? locale
      : localeRouting.defaultLocale,
    // `Array.from` rather than `map`, which skips the holes of a sparse array
    // and would leave an entry unvalidated.
    namespaces: normalizeNamespaces(Array.from(namespaces, assertNamespace)),
  };
};

/**
 * One language's messages, as a query, and the only way an app should ask. The
 * locale is part of the key, so two languages coexist in one QueryClient and a
 * language switch changes the key.
 *
 * The fetch itself comes from the host, through `configureIntl`: see
 * {@link IntlMessagesFetcher}. `staleTime: Infinity`, because messages only
 * change with a deployment.
 */
export const intlQueryOptions = ({
  locale,
  namespaces = [GLOBAL_NAMESPACE],
}: {
  locale: string;
  namespaces?: readonly string[];
}) => {
  const normalized = normalizeNamespaces(namespaces);

  return queryOptions({
    queryFn: async () =>
      await getIntlRuntime().fetchMessages({
        locale,
        namespaces: normalized,
      }),
    queryKey: [...intlQueryPrefix(locale), ...normalized] as const,
    staleTime: Infinity,
  });
};

/**
 * Every namespace set a client currently holds messages for, in one language,
 * read off the cache. A language switch has to warm all of them: warming only
 * the global set leaves the route's provider suspending, which blanks the page
 * for a round trip. Falls back to the global set.
 */
export const loadedIntlNamespaces = (
  queryClient: QueryClient,
  locale: string,
): string[][] => {
  const prefix = intlQueryPrefix(locale);
  const sets = queryClient
    .getQueryCache()
    .findAll({ queryKey: prefix })
    .map(({ queryKey }) =>
      queryKey
        .slice(prefix.length)
        .filter((part): part is string => typeof part === "string"),
    )
    .filter(namespaces => namespaces.length > 0);

  return sets.length > 0 ? sets : [[GLOBAL_NAMESPACE]];
};
