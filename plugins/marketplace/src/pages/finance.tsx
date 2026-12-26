import {
  ArrowCounterClockwiseIcon,
  BankIcon,
  CheckCircleIcon,
  PercentIcon,
} from "@phosphor-icons/react/ssr";
import { ConfirmActionAlertDialog } from "@vitnode/core/components/confirm-action/confirm-action-alert-dialog";
import { Badge } from "@vitnode/core/components/ui/badge";
import { Button } from "@vitnode/core/components/ui/button";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { lazy } from "react";
import { useFormatter } from "use-intl";

import type { Finance } from "./financial-data";

import { Balances, MoneyTotal } from "./balances";
import { DisputeThread } from "./dispute";
import { Editor } from "./editor";
import {
  actions,
  panel,
  plugin,
  row,
  small,
  useMoney,
  useSave,
  useText,
} from "./shared";
import { Status } from "./workspace";

const CommissionForm = lazy(async () => ({
  default: (await import("./finance-forms")).CommissionForm,
}));
const PayoutForm = lazy(async () => ({
  default: (await import("./finance-forms")).PayoutForm,
}));
const SettleForm = lazy(async () => ({
  default: (await import("./finance-forms")).SettleForm,
}));
const useRate = () => {
  const format = useFormatter();
  return (bps: number) =>
    format.number(bps / 10000, { style: "percent", maximumFractionDigits: 2 });
};
const Commissions = ({
  data,
  sellerId,
  staff,
}: {
  data: Finance;
  sellerId: number;
  staff: boolean;
}) => {
  const t = useText(),
    rate = useRate(),
    save = useSave();
  const current = data.overrideBps ?? data.defaultBps;
  return (
    <section className={panel}>
      <header className={row}>
        <div className="grid gap-1">
          <h2 className="text-lg font-semibold">
            {t("commission")} · {rate(current)}
          </h2>
          <p className={small}>
            {t("default_rate")} · {rate(data.defaultBps)}
          </p>
        </div>
        {staff && (
          <div className={actions}>
            <Editor
              title={t("default_rate")}
              subtitle={t("commission_help")}
              icon={<PercentIcon aria-hidden />}
            >
              {close => (
                <CommissionForm
                  close={close}
                  sellerId={null}
                  rate={data.defaultBps}
                />
              )}
            </Editor>
            <Editor
              title={t("seller_rate")}
              subtitle={t("commission_help")}
              icon={<PercentIcon aria-hidden />}
            >
              {close => (
                <CommissionForm
                  close={close}
                  sellerId={sellerId}
                  rate={current}
                />
              )}
            </Editor>
            {data.overrideBps !== null && (
              <ConfirmActionAlertDialog
                title={t("reset_title")}
                description={t("commission_help")}
                textSubmit={t("reset_rate")}
                onSubmit={async ({ onClose }) =>
                  await save(
                    fetcher({
                      plugin,
                      module: "admin",
                      method: "post",
                      path: "/commission",
                      args: { body: { sellerId, bps: null } },
                    }),
                    t("commission_saved"),
                    rate(data.defaultBps),
                    onClose,
                  )
                }
              >
                <Button variant="ghost">
                  <ArrowCounterClockwiseIcon aria-hidden />
                  {t("reset_rate")}
                </Button>
              </ConfirmActionAlertDialog>
            )}
          </div>
        )}
      </header>
    </section>
  );
};
export const FinanceContent = ({
  data,
  sellerId,
  staff,
  canRequest = false,
}: {
  data: Finance;
  sellerId: number;
  staff: boolean;
  canRequest?: boolean;
}) => {
  const t = useText(),
    money = useMoney(),
    format = useFormatter(),
    rate = useRate();
  const date = (iso: string) =>
    format.dateTime(new Date(iso), { dateStyle: "medium" });
  return (
    <>
      <Balances balances={data.balances} />
      <Commissions data={data} sellerId={sellerId} staff={staff} />
      <section className={panel}>
        <h2 className="p-4 text-lg font-semibold sm:px-5">{t("payouts")}</h2>
        {data.balances.map(b => (
          <div key={b.currency} className={row}>
            <dl className="grid min-w-0 grid-cols-2 gap-4 sm:grid-cols-4">
              {(["refunded", "held", "pending", "paid"] as const).map(k => (
                <div key={k}>
                  <dt className={small}>
                    {t(k === "pending" ? "reserved" : k)}
                  </dt>
                  <dd className="font-semibold wrap-anywhere tabular-nums">
                    <MoneyTotal amount={b[k]} currency={b.currency} />
                  </dd>
                </div>
              ))}
            </dl>
            {!staff && canRequest && b.available > 0 && (
              <Editor
                primary
                title={t("request")}
                icon={<BankIcon aria-hidden weight="duotone" />}
                subtitle={t("request_help", {
                  available: money(b.available, b.currency),
                })}
              >
                {close => (
                  <PayoutForm
                    close={close}
                    sellerId={sellerId}
                    currency={b.currency}
                    available={b.available}
                  />
                )}
              </Editor>
            )}
          </div>
        ))}
        {data.payouts.map(p => (
          <div key={p.id} className={row}>
            <div className={actions}>
              <span className={small}>
                {date(p.created)} · #{p.id}
              </span>
              <strong>{money(p.amount, p.currency)}</strong>
              <Status status={p.status} />
              <span className={small}>{p.reference}</span>
            </div>
            {staff && p.status === "requested" && (
              <Editor
                title={t("settle")}
                subtitle={t("settle_help")}
                icon={<CheckCircleIcon aria-hidden weight="duotone" />}
              >
                {close => <SettleForm close={close} id={p.id} />}
              </Editor>
            )}
          </div>
        ))}
        {!data.payouts.length && (
          <p className={small + " p-4 sm:px-5"}>{t("no_payouts")}</p>
        )}
      </section>
      <section className={panel}>
        <h2 className="p-4 text-lg font-semibold sm:px-5">{t("disputes")}</h2>
        {data.disputes.map(d => (
          <div key={d.id} className="p-4 sm:px-5">
            <DisputeThread
              item={d}
              orderId={d.orderId}
              view={staff ? "staff" : "seller"}
            />
          </div>
        ))}
        {!data.disputes.length && (
          <p className={small + " p-4 sm:px-5"}>{t("no_disputes")}</p>
        )}
      </section>
      <section className={panel}>
        <h2 className="p-4 text-lg font-semibold sm:px-5">{t("sales")}</h2>
        {data.sales.map(s => (
          <article key={s.orderId} className={row}>
            <div className="grid min-w-0 gap-1">
              <div className={actions}>
                <h3 className="font-semibold wrap-anywhere">{s.name}</h3>
                {s.automatic && <Badge variant="info">Stripe Connect</Badge>}
                {s.held && <Badge variant="warning">{t("held")}</Badge>}
              </div>
              <span className={small}>
                {date(s.created)} · {s.orderId}
              </span>
            </div>
            <dl className="flex flex-wrap gap-4 text-sm">
              <div>
                <dt className={small}>{t("gross")}</dt>
                <dd>{money(s.amount, s.currency)}</dd>
              </div>
              <div>
                <dt className={small}>{t("refunded")}</dt>
                <dd>
                  <MoneyTotal amount={s.refunded} currency={s.currency} />
                </dd>
              </div>
              <div>
                <dt className={small}>
                  {t("fees")} · {rate(s.bps)}
                </dt>
                <dd>
                  <MoneyTotal amount={s.fee} currency={s.currency} />
                </dd>
              </div>
            </dl>
          </article>
        ))}
        {!data.sales.length && (
          <p className={small + " p-4 sm:px-5"}>{t("no_sales")}</p>
        )}
      </section>
    </>
  );
};
