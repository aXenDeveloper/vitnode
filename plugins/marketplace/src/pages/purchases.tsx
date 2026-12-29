import { queryOptions, useQuery } from "@tanstack/react-query";
import { PageTitle } from "@vitnode/core/components/ui/page-title";
import { useSessionQuery } from "@vitnode/core/tanstack/auth";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { defineAuthenticatedRoute } from "@vitnode/core/tanstack/plugin-routes";

import { DisputeThread } from "./dispute";
import {
  panel,
  Placeholder,
  plugin,
  RequestFailure,
  Results,
  row,
  shell,
  small,
  useMoney,
  useText,
} from "./shared";
const purchases = (userId: number | null) =>
  queryOptions({
    queryKey: [plugin, "purchases", userId],
    queryFn: async () => {
      const res = await fetcher({
        plugin,
        module: "market",
        method: "get",
        path: "/purchases",
      });
      if (res.status !== 200) throw new RequestFailure(res.status);
      return res.json();
    },
    enabled: !!userId,
    staleTime: 15000,
  });
export const route = defineAuthenticatedRoute<undefined>({
  load: async ({ context: { auth, queryClient } }) => {
    await queryClient.query(purchases(auth.user.id)).catch(() => undefined);
    return undefined;
  },
  head: ({ t }) => ({
    title: t("@vitnode/marketplace.ui.purchases"),
    robots: "noindex, nofollow",
  }),
});
const Purchases = () => {
  const id = useSessionQuery().data?.user?.id ?? null;
  const query = useQuery(purchases(id));
  const t = useText(),
    money = useMoney();
  return (
    <section className={shell}>
      <PageTitle
        h1={t("purchases")}
        desc={t("purchases_help")}
        back={{ href: "/marketplace", label: t("back") }}
      />
      <Results query={query}>
        {({ items }) =>
          items.length ? (
            items.map(item => (
              <article key={item.orderId} className={panel}>
                <header className={row}>
                  <div>
                    <h2 className="text-lg font-semibold wrap-anywhere">
                      {item.name}
                    </h2>
                    <p className={small}>{item.seller}</p>
                  </div>
                  <strong>{money(item.amount, item.currency)}</strong>
                </header>
                <div className="p-4 sm:px-5">
                  <DisputeThread
                    orderId={item.orderId}
                    item={item.dispute}
                    view="buyer"
                  />
                </div>
              </article>
            ))
          ) : (
            <Placeholder title={t("no_purchases")} />
          )
        }
      </Results>
    </section>
  );
};
export default Purchases;
