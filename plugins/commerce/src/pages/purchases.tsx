import {
  ArrowsClockwiseIcon,
  CheckIcon,
  CreditCardIcon,
  ShoppingBagIcon,
} from "@phosphor-icons/react/ssr";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useLocation } from "@tanstack/react-router";
import { ConfirmActionAlertDialog } from "@vitnode/core/components/confirm-action/confirm-action-alert-dialog";
import { Alert, AlertDescription } from "@vitnode/core/components/ui/alert";
import { Button } from "@vitnode/core/components/ui/button";
import { Card, CardContent } from "@vitnode/core/components/ui/card";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@vitnode/core/components/ui/empty";
import { PageTitle } from "@vitnode/core/components/ui/page-title";
import { useSessionQuery } from "@vitnode/core/tanstack/auth";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { HrefLink } from "@vitnode/core/tanstack/link";
import { useState } from "react";
import { toast } from "sonner";
import { useFormatter } from "use-intl";

import { matches, type MemberQuote } from "../schemas";
import {
  check,
  plugin,
  RefreshWarning,
  useRefresh,
  useText,
  Waiting,
} from "./shared";
interface Choice {
  item: MemberQuote;
  key: string;
}
const Purchases = () => {
  const refresh = useRefresh(),
    t = useText();
  const userId = useSessionQuery().data?.user?.id;
  const format = useFormatter();
  const date = (iso: string) =>
    format.dateTime(new Date(iso), { dateStyle: "medium", timeStyle: "short" });
  const price = (amount: number, currency: string) =>
    format.number(amount / 100, { style: "currency", currency });
  const search = useLocation({ select: l => l.searchStr });
  const params = new URLSearchParams(search);
  const source = params.get("source") ?? undefined;
  const product = params.get("product") ?? undefined;
  const variant = params.get("variant");
  const [choice, choose] = useState<Choice>();
  const query = useQuery({
    queryKey: [plugin, "mine", userId, source, product],
    enabled: !!userId,
    refetchInterval: state =>
      state.state.data?.refunds.some(r => r.status === "pending") ||
      state.state.data?.jobs.some(j =>
        ["pending", "retryable", "running"].includes(j.status),
      ) ||
      state.state.data?.orders.some(
        o =>
          o.state === "waiting" &&
          Date.now() - Date.parse(o.created) < 15 * 60 * 1000,
      )
        ? 10000
        : false,
    queryFn: async () =>
      check(
        await fetcher({
          plugin,
          module: "shop",
          method: "get",
          path: "/mine",
          args: {
            query: {
              source,
              product,
              history: source || product ? undefined : "1",
            },
          },
        }),
      ),
  });
  const checkout = useMutation({
    mutationFn: async (values: { id: string; refresh: boolean }) =>
      check(
        await fetcher({
          plugin,
          module: "shop",
          method: "post",
          path: "/checkout",
          args: { body: values },
        }),
      ),
    onSuccess: async ({ url }) => {
      if (url) window.location.assign(url);
      else await query.refetch();
    },
    onError: () => toast.error(t("failed")),
  });
  const create = useMutation({
    mutationFn: async ({ item, key }: Choice) =>
      check(
        await fetcher({
          plugin,
          module: "shop",
          method: "post",
          path: "/orders",
          args: {
            body: {
              key,
              variant: item.variant,
              productId: item.productId,
              revision: item.revision,
            },
          },
        }),
      ),
    onSuccess: async () => {
      choose(undefined);
      await refresh(true);
    },
    onError: () => {
      toast.error(t("failed"));
      void query.refetch();
    },
  });
  if (
    !query.data ||
    query.error?.message === "403" ||
    query.error?.message === "401"
  )
    return <Waiting query={query} />;
  const { orders, enabled, jobs, refunds } = query.data;
  const offers = query.data.offers.filter(
    o => !variant || o.variant === variant,
  );
  const delivered = new Set(
    jobs.filter(j => j.status === "done").map(j => j.orderId),
  );
  const requested = new Set(refunds.map(r => r.orderId));
  return (
    <section className="mx-auto max-w-4xl space-y-5 p-5 wrap-anywhere">
      <RefreshWarning query={query} />
      <PageTitle
        back={{ href: "/commerce", label: t("shop") }}
        h1={t("purchases")}
      />
      {orders.some(o => o.item.sellerName) && (
        <HrefLink
          className="underline-offset-4 hover:underline"
          href="/marketplace/purchases"
        >
          {t("marketplace_orders")}
        </HrefLink>
      )}
      <div className="grid gap-3 md:grid-cols-2">
        {(product ?? source) && !offers.length && (
          <Alert className="col-span-full" variant="info">
            <AlertDescription>
              {t(enabled ? "unavailable" : "closed")}
            </AlertDescription>
          </Alert>
        )}
        {offers.map(item => {
          const store = item.sellerName ?? item.store;
          const selected = choice && matches(choice.item, item);
          return (
            <Card
              key={String(item.productId) + item.variant}
              render={<article />}
            >
              <CardContent className="space-y-3">
                <h2 className="font-semibold">
                  {item.name} · {item.variant}
                </h2>
                <p>
                  {store} · {item.days} {t("days")} ·{" "}
                  {price(item.amount, item.currency)}
                </p>
                {item.until && (
                  <p>
                    {t("until")} · {date(item.until)}
                  </p>
                )}
                {selected ? (
                  <Button
                    isLoading={create.isPending}
                    onClick={() => create.mutate(choice)}
                  >
                    <CheckIcon aria-hidden />
                    {t("accept")}
                  </Button>
                ) : (
                  <Button
                    disabled={create.isPending}
                    onClick={() => choose({ item, key: crypto.randomUUID() })}
                  >
                    <ShoppingBagIcon aria-hidden weight="duotone" />
                    {t("choose")}
                  </Button>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>
      {!orders.length && !offers.length && (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <ShoppingBagIcon aria-hidden weight="duotone" />
            </EmptyMedia>
            <EmptyTitle render={<h2 />}>{t("empty")}</EmptyTitle>
            <EmptyDescription>{t("empty_desc")}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
      {orders.map(o => (
        <Card key={o.id} render={<article />}>
          <CardContent className="space-y-2">
            <h2>
              {o.item.name} · {o.item.variant} ·{" "}
              {price(o.item.amount, o.item.currency)}
            </h2>
            <small>
              {date(o.created)} · {o.id}
            </small>
            <p>{t(o.state)}</p>
            {o.accessPath && delivered.has(o.id) && (
              <a
                className="text-primary inline-flex min-h-11 items-center underline-offset-4 hover:underline"
                href={o.accessPath}
              >
                {t("access")}
              </a>
            )}
            {jobs
              .filter(j => j.orderId === o.id)
              .map(j => (
                <p key={j.position}>{t(j.status)}</p>
              ))}
            {refunds
              .filter(r => r.orderId === o.id)
              .map(r => (
                <p key={r.id}>
                  {t("refunds")} · {price(r.amount, o.item.currency)} ·{" "}
                  {t(r.status)}
                </p>
              ))}
            <details>
              <summary>{t("receipt")}</summary>
              <p>
                {o.item.store} · {o.item.quantity} × {o.item.name} ·{" "}
                {o.item.days} {t("days")} ·{" "}
                {price(o.item.amount, o.item.currency)}
              </p>
            </details>
            {o.selfService && delivered.has(o.id) && !requested.has(o.id) && (
              <ConfirmActionAlertDialog
                title={t("request_title", { name: o.item.name })}
                description={t("request_desc")}
                textSubmit={t("request")}
                onSubmit={async ({ onClose }) => {
                  const result = await fetcher({
                    plugin,
                    module: "shop",
                    path: "/request-refund",
                    method: "post",
                    args: { body: { id: o.id } },
                  }).catch(() => null);
                  if (result?.ok) {
                    toast.success(t("request_sent"), {
                      description: t("request_wait"),
                    });
                    onClose();
                  } else if (result?.status === 409) {
                    toast.warning(t("request_manual"), {
                      description: t("request_contact", { id: o.id }),
                    });
                    onClose();
                  } else toast.error(t("failed"));
                  await query.refetch();
                }}
              >
                <Button variant="outline" size="sm">
                  {t("request")}
                </Button>
              </ConfirmActionAlertDialog>
            )}
            {o.state === "waiting" && (
              <div className="flex flex-wrap gap-2">
                <Button
                  disabled={!enabled || checkout.isPending}
                  onClick={() => checkout.mutate({ id: o.id, refresh: false })}
                >
                  <CreditCardIcon aria-hidden weight="duotone" />
                  {t("pay")}
                </Button>
                <Button
                  disabled={checkout.isPending}
                  onClick={() => checkout.mutate({ id: o.id, refresh: true })}
                  variant="outline"
                >
                  <ArrowsClockwiseIcon aria-hidden />
                  {t("sync")}
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      ))}
    </section>
  );
};
export default Purchases;
