import { queryOptions, useQuery } from "@tanstack/react-query";
import { PageTitle } from "@vitnode/core/components/ui/page-title";
import {
  requireAdminPermission,
  useAdminUser,
} from "@vitnode/core/tanstack/admin";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { defineAdminRoute } from "@vitnode/core/tanstack/plugin-routes";

import { FinanceContent } from "./finance";
import { financialOptions } from "./financial-data";
import {
  adminKey,
  Placeholder,
  plugin,
  RequestFailure,
  Results,
  useParam,
  useText,
} from "./shared";
import { SellerPicker } from "./workspace";
const payees = (userId: number | null) =>
  queryOptions({
    queryKey: [...adminKey, "payees", userId],
    queryFn: async () => {
      const res = await fetcher({
        plugin,
        module: "admin",
        method: "get",
        path: "/payees",
      });
      if (res.status !== 200) throw new RequestFailure(res.status);
      return res.json();
    },
    enabled: !!userId,
    staleTime: 15000,
  });
export const route = defineAdminRoute<undefined>({
  load: async ({ context: { queryClient, adminAccess } }) => {
    requireAdminPermission(adminAccess, {
      plugin,
      module: "finance",
      permission: "can_manage",
    });
    if (adminAccess.status === "granted")
      await queryClient
        .query(payees(adminAccess.session.user.id))
        .catch(() => undefined);
    return undefined;
  },
  head: ({ t }) => ({ title: t("@vitnode/marketplace.ui.settlements") }),
});
const Settlements = () => {
  const t = useText(),
    userId = useAdminUser()?.id ?? null;
  const selected = Number(useParam("seller"));
  const query = useQuery(payees(userId));
  const sellerId =
    query.data?.items.find(s => s.id === selected)?.id ??
    query.data?.items[0]?.id ??
    0;
  const finance = useQuery(financialOptions(userId, sellerId, true));
  return (
    <section className="mx-auto max-w-6xl p-4 sm:p-6">
      <PageTitle h1={t("settlements")} desc={t("settlement_help")}>
        {query.data && sellerId > 0 && (
          <SellerPicker
            sellers={query.data.items}
            selected={sellerId}
            base="/admin/marketplace/finance"
          />
        )}
      </PageTitle>
      <Results query={query}>
        {() =>
          sellerId ? (
            <Results query={finance}>
              {d => (
                <FinanceContent
                  key={sellerId}
                  sellerId={sellerId}
                  data={d}
                  staff
                />
              )}
            </Results>
          ) : (
            <Placeholder title={t("no_sellers")} />
          )
        }
      </Results>
    </section>
  );
};
export default Settlements;
