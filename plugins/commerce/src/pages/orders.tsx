import { FunnelIcon } from "@phosphor-icons/react/ssr";
import { ArrowsClockwiseIcon } from "@phosphor-icons/react/ssr";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useLocation } from "@tanstack/react-router";
import { Button } from "@vitnode/core/components/ui/button";
import { Card, CardContent } from "@vitnode/core/components/ui/card";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { useState } from "react";

import { balances } from "../balances";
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
const Orders = ({ directory = false }: { directory?: boolean } = {}) => {
  const requested = useLocation({
    select: l => new URLSearchParams(l.searchStr).get("user"),
  });
  const [selected, select] = useState<number>();
  const [attention, setAttention] = useState(false);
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
  const { orders: all, jobs, refunds, customers, settlements } = query.data;
  const customer = customers.find(c =>
    selected ? c.id === selected : requested && c.userId === Number(requested),
  );
  const scoped = directory
    ? all.filter(o => o.customerId === customer?.id)
    : all;
  const orders = attention
    ? scoped.filter(
        o =>
          jobs.some(
            j =>
              j.orderId === o.id && ["retryable", "review"].includes(j.status),
          ) ||
          refunds.some(r => r.orderId === o.id && r.correction === "review") ||
          settlements.some(r => r.orderId === o.id && r.status !== "accepted"),
      )
    : scoped;
  return (
    <section className="max-w-4xl space-y-4 p-5">
      <RefreshWarning query={query} />
      <h1 className="text-2xl font-semibold">
        {nav(directory ? "customers" : "orders")}
      </h1>
      {directory && (
        <div className="flex flex-wrap gap-2">
          {customers.map(c => (
            <Button
              key={c.id}
              onClick={() => select(c.id)}
              variant={customer?.id === c.id ? "default" : "outline"}
            >
              #{c.id} · {c.name ?? t("detached")}
            </Button>
          ))}
        </div>
      )}
      {(!directory || customer) && (
        <>
          {customer && (
            <h2 className="text-xl">
              {t("customer")} #{customer.id} · {customer.name ?? t("detached")}
            </h2>
          )}
          {balances(scoped, refunds).map(b => (
            <div
              className="bg-muted flex flex-wrap gap-4 rounded-lg p-4"
              key={b.currency}
            >
              <span>
                {t("sales")} · {b.paid / 100} {b.currency}
              </span>
              <span>
                {t("refunds")} · {b.returned / 100} {b.currency}
              </span>
              <strong>
                {t("net")} · {b.net / 100} {b.currency}
              </strong>
            </div>
          ))}
          <Button
            aria-pressed={attention}
            onClick={() => setAttention(a => !a)}
            variant="outline"
          >
            <FunnelIcon aria-hidden weight="duotone" />
            {t(attention ? "all" : "attention")}
          </Button>
        </>
      )}
      <RefreshWarning query={query} />
      {!orders.length && <p>{t("empty")}</p>}
      {orders.map(o => (
        <Card key={o.id} render={<article />}>
          <CardContent className="space-y-3">
            <h2 className="font-semibold">
              #{o.customerId} · {o.item.name} · {o.item.variant} ·{" "}
              {o.item.amount / 100} {o.item.currency} · {t(o.state)}
            </h2>
            <small>
              {o.created} · {o.id}
            </small>
            {settlements
              .filter(s => s.orderId === o.id)
              .map(s => (
                <p key={s.paymentId}>
                  {t(s.status)} · {s.paymentId}
                </p>
              ))}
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
          </CardContent>
        </Card>
      ))}
    </section>
  );
};
export default Orders;
