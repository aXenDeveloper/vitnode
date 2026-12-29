import type { PluginRoutePageProps } from "@/routing";
import type { LoginSearch } from "@/tanstack/auth/route-search";

import { loadRegisterRoute } from "../tanstack/auth/register-route";
import { RegisterRouteContent } from "../tanstack/auth/register-screen";
import { defineRoute } from "../tanstack/plugin-routes";

const RegisterPage = ({
  search,
}: PluginRoutePageProps<undefined, LoginSearch>) => (
  <RegisterRouteContent returnTo={search.returnTo} />
);

export const route = defineRoute<undefined, LoginSearch>({
  load: async ({ context }) => {
    await loadRegisterRoute(context);
  },
  head: ({ t }) => ({ title: t("core.global.register") }),
});

export default RegisterPage;
