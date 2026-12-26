import type { PluginRoutePageProps } from "@vitnode/core/routing";

import { defineAuthenticatedRoute } from "@vitnode/core/tanstack/plugin-routes";

import type { CatalogSearch } from "@/catalog-search";

import { Library } from "./catalog";
import { warm } from "./shell";

export const route = defineAuthenticatedRoute<undefined, CatalogSearch>({
  load: async ({ context, search }) =>
    await warm(context.queryClient, {
      type: "catalog",
      filters: { ...search, mine: true },
    }),
  head: ({ t }) => ({
    title: t("@vitnode/course.learn.mine"),
    robots: "noindex, nofollow",
  }),
});

const Enrolled = (props: PluginRoutePageProps<undefined, CatalogSearch>) => (
  <Library {...props} mine />
);
export default Enrolled;
