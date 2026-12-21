import { ArrowsClockwiseIcon } from "@phosphor-icons/react/ssr";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Button } from "@vitnode/core/components/ui/button";
import { fetcher } from "@vitnode/core/tanstack/fetcher";

import { Refund } from "./refund";
import {
  check,
  plugin,
  RefreshWarning,
  useNav,
  useRefresh,
  useText,
  Waiting,
} from "./shared";
const Orders = () => {
  const nav = useNav(),
    refresh = useRefresh(),
    t = useText();
  const query = useQuery({
    queryKey: [plugin, "orders"],
    queryFn: async () =>
      check(
        await fetcher({
          plugin,
          module: "admin",
          method: "get",
          path: "/orders",
        }),
      ),
  });
  const retry = useMutation({
    mutationFn: async (key: string) =>
      await fetcher({
        plugin,
        module: "admin",
        method: "post",
        path: "/retry",
        args: { body: { key } },
      }),
    onSuccess: async res => refresh(res.ok),
    onError: async () => refresh(false),
  });
  if (!query.data || query.error?.message === "403")
    return <Waiting query={query} />;
  const { orders, jobs, refunds } = query.data;
  return (
    <section className="max-w-4xl space-y-4 p-5">
      <RefreshWarning query={query} />
      <h1 className="text-2xl font-semibold">{nav("orders")}</h1>
      {!orders.length && <p>{t("empty")}</p>}
      {orders.map(o => (
        <article className="space-y-3 rounded-xl border p-4" key={o.id}>
          <h2 className="font-semibold">
            #{o.customerId} · {o.item.name} · {o.item.variant} ·{" "}
            {o.item.amount / 100} {o.item.currency} · {t(o.state)}
          </h2>
          <small>
            {o.created} · {o.id}
          </small>
          {refunds
            .filter(r => r.orderId === o.id)
            .map(r => (
              <p key={r.id}>
                {t(r.external ? "external" : "refunds")} · {r.amount / 100}{" "}
                {o.item.currency} · {t(r.status)}{" "}
                {r.status === "succeeded" && t(r.correction)}
              </p>
            ))}
          {o.state === "paid" && (
            <Refund
              id={o.id}
              remaining={
                o.item.amount -
                refunds
                  .filter(r => r.orderId === o.id && r.status !== "failed")
                  .reduce((n, r) => n + r.amount, 0)
              }
            />
          )}
          {jobs
            .filter(j => j.orderId === o.id)
            .map(j => (
              <div className="space-y-2" key={j.key}>
                <p>
                  {j.action} · {t(j.status)} · {j.receipt}
                </p>
                <details>
                  <summary>
                    {t("attempts")} ({j.attempts.length})
                  </summary>
                  {j.attempts.map(a => (
                    <p key={a}>{a}</p>
                  ))}
                </details>
                {(j.status === "review" || j.status === "retryable") && (
                  <Button
                    disabled={retry.isPending}
                    onClick={() => retry.mutate(j.key)}
                  >
                    <ArrowsClockwiseIcon aria-hidden />
                    {t("retry")}
                  </Button>
                )}
              </div>
            ))}
        </article>
      ))}
    </section>
  );
};
export default Orders;
