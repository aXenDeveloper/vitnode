import type { PluginRoutePageProps } from "@vitnode/core/routing";

import { useQuery } from "@tanstack/react-query";
import { PageTitle } from "@vitnode/core/components/ui/page-title";
import {
  sessionQueryOptions,
  useSessionQuery,
} from "@vitnode/core/tanstack/auth";
import { defineRoute } from "@vitnode/core/tanstack/plugin-routes";
import { sharedPagePart } from "@vitnode/core/tanstack/view-transitions";

import { Monogram, Offers, directoryOptions } from "./catalog";
import { Placeholder, Results, shell, useText } from "./shared";
export const route = defineRoute<string | null>({
  load: async ({ context: { queryClient }, params }) => {
    const id =
      queryClient.getQueryData(sessionQueryOptions().queryKey)?.user?.id ??
      null;
    const data = await queryClient
      .query(directoryOptions(id))
      .catch(() => null);
    return data?.sellers.find(s => s.id === Number(params.id))?.name ?? null;
  },
  head: ({ t, loaderData }) => ({
    title: loaderData ?? t("@vitnode/marketplace.ui.title"),
  }),
});
const Profile = ({ params }: PluginRoutePageProps<string | null>) => {
  const t = useText();
  const id = useSessionQuery().data?.user?.id ?? null;
  const query = useQuery(directoryOptions(id));
  const seller = query.data?.sellers.find(s => s.id === Number(params.id));
  return (
    <section className={shell}>
      <PageTitle
        back={{ href: "/marketplace", label: t("back") }}
        h1={
          seller ? (
            <span className="flex flex-wrap items-center gap-3">
              <Monogram name={seller.name} />
              <span className="wrap-anywhere" {...sharedPagePart("title")}>
                {seller.name}
              </span>
            </span>
          ) : (
            t("title")
          )
        }
        desc={
          seller && (
            <span className="wrap-anywhere whitespace-pre-wrap">
              {seller.description}
            </span>
          )
        }
      />
      <Results query={query}>
        {data =>
          seller ? (
            <>
              <h2 className="text-lg font-semibold">{t("products")}</h2>
              <Offers
                items={data.listings.filter(p => p.sellerId === seller.id)}
                signedIn={data.signedIn}
              />
            </>
          ) : (
            <Placeholder title={t("missing")} />
          )
        }
      </Results>
    </section>
  );
};
export default Profile;
