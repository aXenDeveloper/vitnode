import { redirect } from "@tanstack/react-router";

import type { PluginRoutePageProps } from "@/routing";
import type { AdminSignInSearch } from "@/tanstack/admin/sign-in-search";

import { sanitizeAdminReturnTo } from "@/tanstack/admin/return-to";
import { ensureAdminAccess } from "@/tanstack/admin/session-query";
import {
  ADMIN_ENTRY_PATH,
  needsAdminTwoFactorSetup,
} from "@/tanstack/admin/state";
import { adminTwoFactorQueryOptions } from "@/tanstack/admin/two-factor/query";
import { AdminTwoFactorSetup } from "@/tanstack/admin/two-factor/screen";
import { internalDestination } from "@/tanstack/auth/navigation";
import { defineRoute } from "@/tanstack/plugin-routes";

interface AdminTwoFactorData {
  hasPassword: boolean;
  returnTo?: string;
}

const AdminTwoFactorPage = ({
  loaderData,
}: PluginRoutePageProps<AdminTwoFactorData, AdminSignInSearch>) => (
  <AdminTwoFactorSetup {...loaderData} />
);

export const route = defineRoute<AdminTwoFactorData, AdminSignInSearch>({
  // Outside the AdminCP shell, so it checks the AdminCP session itself: none
  // means signing in first, and one with nothing to set up goes straight on.
  load: async ({ context, search }) => {
    const access = await ensureAdminAccess(context.queryClient);

    if (access.status === "denied") {
      // oxlint-disable-next-line typescript/only-throw-error
      throw redirect({
        search: { returnTo: search.returnTo },
        to: ADMIN_ENTRY_PATH,
      });
    }
    if (!needsAdminTwoFactorSetup(access)) {
      // oxlint-disable-next-line typescript/only-throw-error
      throw redirect({
        ...internalDestination(sanitizeAdminReturnTo(search.returnTo)),
        replace: true,
      });
    }

    const { hasPassword } = await context.queryClient.query(
      adminTwoFactorQueryOptions({ userId: access.session.user.id }),
    );

    return { hasPassword, returnTo: search.returnTo };
  },
  head: ({ t }) => ({
    robots: "noindex, nofollow",
    title: t("core.auth.mfa_required.title"),
  }),
});

export default AdminTwoFactorPage;
