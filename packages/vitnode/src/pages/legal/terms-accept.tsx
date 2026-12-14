import { redirect } from "@tanstack/react-router";

import type { PluginRoutePageProps } from "@/routing";
import type { TermsAcceptSearch } from "@/tanstack/legal/route-search";

import { internalDestination } from "@/tanstack/auth/navigation";
import { sanitizeReturnTo } from "@/tanstack/auth/return-to";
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
  // Always read fresh: the screen decides what a member may do next. With
  // nothing to accept there is no screen - straight on to `returnTo`.
  load: async ({ context, search }) => {
    const acceptance = await context.queryClient.query({
      ...termsAcceptanceQueryOptions(context.locale),
      staleTime: 0,
    });
    if (!acceptance.effective || acceptance.standing.status !== "required") {
      // oxlint-disable-next-line typescript/only-throw-error
      throw redirect({
        ...internalDestination(sanitizeReturnTo(search.returnTo)),
        replace: true,
      });
    }

    return { returnTo: search.returnTo };
  },
  head: ({ t }) => ({
    robots: "noindex, nofollow",
    title: t("core.legal.accept.title_first"),
  }),
});

export default TermsAcceptPage;
