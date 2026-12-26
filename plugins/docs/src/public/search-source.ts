import type { SearchSource } from "@vitnode/core/tanstack/search";

import { BookOpenIcon } from "@phosphor-icons/react/ssr";

/** Register with configureSearchSources to include docs in VitNode's search dialog. */
export const docsSearchSource: SearchSource = {
  icon: BookOpenIcon,
  id: "vitnode-docs",
  labelKey: "@vitnode/docs.reader.title",
  namespace: "@vitnode/docs.reader",
  search: async query => {
    const { search } = await import("./search");
    return await search(query);
  },
};
