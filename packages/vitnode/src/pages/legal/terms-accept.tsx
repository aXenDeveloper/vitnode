import type { PluginRoutePageProps } from "@/routing";
import type { TermsAcceptSearch } from "@/tanstack/legal/route-search";

import { TermsAcceptScreen } from "@/tanstack/legal/accept-screen";
import { defineAuthenticatedRoute } from "@/tanstack/plugin-routes";
import { termsAcceptanceQueryOptions } from "@/views/legal/legal-query";

interface TermsAcceptData {
  returnTo?: string;
}

const TermsAcceptPage = ({
  loaderData,
}: PluginRoutePageProps<TermsAcceptData, TermsAcceptSearch>) => (
  <TermsAcceptScreen returnTo={loaderData.returnTo} />
);

export const route = defineAuthenticatedRoute<
  TermsAcceptData,
  TermsAcceptSearch
>({
  // Always read fresh: the screen decides what a member may do next.
  load: async ({ context, search }) => {
    await context.queryClient.query({
      ...termsAcceptanceQueryOptions(context.locale),
      staleTime: 0,
    });

    return { returnTo: search.returnTo };
  },
  head: ({ t }) => ({
    robots: "noindex, nofollow",
    title: t("core.legal.accept.title_first"),
  }),
});

export default TermsAcceptPage;
