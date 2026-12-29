import { redirect } from "@tanstack/react-router";

import type { PluginRoutePageProps } from "@/routing";
import type { TermsAcceptSearch } from "@/tanstack/legal/route-search";

import { internalDestination } from "@/tanstack/auth/navigation";
import { sanitizeReturnTo } from "@/tanstack/auth/return-to";
import { sessionQueryOptions } from "@/tanstack/auth/session-query";
import { isTwoFactorSetupRequired } from "@/tanstack/legal/terms-gate";
import { defineAuthenticatedRoute } from "@/tanstack/plugin-routes";
import { MemberTwoFactorSetup } from "@/tanstack/two-factor/member-setup";
import { twoFactorQueryOptions } from "@/views/auth/settings/two-factor/two-factor-query";

interface TwoFactorSetupData {
  hasPassword: boolean;
  returnTo?: string;
  userId: number;
}

const TwoFactorSetupPage = ({
  loaderData,
}: PluginRoutePageProps<TwoFactorSetupData, TermsAcceptSearch>) => (
  <MemberTwoFactorSetup {...loaderData} />
);

export const route = defineAuthenticatedRoute<
  TwoFactorSetupData,
  TermsAcceptSearch
>({
  // Always read fresh: with nothing to set up there is no screen - straight on
  // to `returnTo`.
  load: async ({ context, search }) => {
    const session = await context.queryClient.query({
      ...sessionQueryOptions(),
      staleTime: 0,
    });
    if (!isTwoFactorSetupRequired(session)) {
      // oxlint-disable-next-line typescript/only-throw-error
      throw redirect({
        ...internalDestination(sanitizeReturnTo(search.returnTo)),
        replace: true,
      });
    }

    const userId = context.auth.user.id;
    const { hasPassword } = await context.queryClient.query(
      twoFactorQueryOptions({ userId }),
    );

    return { hasPassword, returnTo: search.returnTo, userId };
  },
  head: ({ t }) => ({
    robots: "noindex, nofollow",
    title: t("core.auth.mfa_required.title"),
  }),
});

export default TwoFactorSetupPage;
