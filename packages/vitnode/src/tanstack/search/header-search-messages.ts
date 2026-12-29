import type { QueryClient } from "@tanstack/react-query";

import { intlQueryOptions } from "../i18n/query";
import { SEARCH_NAMESPACES } from "./namespaces";
import { getSearchSources } from "./sources";

// Resolve the registered sources at call time, after the host router starts.
export const headerSearchNamespaces = (): string[] => [
  ...new Set([
    ...SEARCH_NAMESPACES,
    ...getSearchSources().map(source => source.namespace),
  ]),
];

export const prepareHeaderSearch = async ({
  locale,
  queryClient,
}: {
  locale: string;
  queryClient: QueryClient;
}) => {
  // Search is optional. If SSR misses the labels, retry on search intent.
  await queryClient
    .query({
      ...intlQueryOptions({ locale, namespaces: headerSearchNamespaces() }),
      staleTime: "static",
    })
    .catch(() => undefined);
};
