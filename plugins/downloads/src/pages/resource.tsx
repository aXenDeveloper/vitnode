import type { PluginRoutePageProps } from "@vitnode/core/routing";

import { useQuery } from "@tanstack/react-query";
import { PageTitle } from "@vitnode/core/components/ui/page-title";
import {
  sessionQueryOptions,
  useSessionQuery,
} from "@vitnode/core/tanstack/auth";
import { defineRoute } from "@vitnode/core/tanstack/plugin-routes";
import { sharedPagePart } from "@vitnode/core/tanstack/view-transitions";

import { resourceOptions } from "./catalog-data";
import { EditionCard } from "./edition";
import {
  catalogSearch,
  Placeholder,
  Results,
  shell,
  useCatalogFilter,
  useText,
} from "./shared";

export const route = defineRoute<string | null>({
  load: async ({ context: { queryClient }, params }) => {
    const userId =
      queryClient.getQueryData(sessionQueryOptions().queryKey)?.user?.id ??
      null;
    const data = await queryClient
      .query(resourceOptions(Number(params.id), userId))
      .catch(() => null);
    return data?.item.name ?? null;
  },
  head: ({ loaderData, t }) => ({
    title: loaderData ?? t("@vitnode/downloads.ui.catalog"),
  }),
});

const ResourcePage = ({ params }: PluginRoutePageProps<string | null>) => {
  const userId = useSessionQuery().data?.user?.id ?? null;
  const query = useQuery(resourceOptions(Number(params.id), userId));
  const t = useText();
  const backHref = "/downloads" + catalogSearch(useCatalogFilter());
  const item = !query.error ? query.data?.item : null;
  return (
    <section className={shell}>
      <PageTitle
        back={{ href: backHref, label: t("back") }}
        desc={
          item && (
            <span className="wrap-anywhere whitespace-pre-wrap">
              {item.description}
            </span>
          )
        }
        h1={
          <span className="wrap-anywhere" {...sharedPagePart("title")}>
            {item?.name ?? t("catalog")}
          </span>
        }
      />
      <Results query={query}>
        {({ item: resource, signedIn }) =>
          resource.editions.length ? (
            resource.editions.map(edition => (
              <EditionCard
                edition={edition}
                key={edition.id}
                resourceId={resource.id}
                signedIn={signedIn}
              />
            ))
          ) : (
            <Placeholder title={t("no_editions")} />
          )
        }
      </Results>
    </section>
  );
};
export default ResourcePage;
