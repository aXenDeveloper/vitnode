import { AutoForm } from "@vitnode/core/components/form/auto-form";
import { AutoFormSheetFooter } from "@vitnode/core/components/form/auto-form-sheet-footer";
import { AutoFormInput } from "@vitnode/core/components/form/fields/input";
import { AutoFormNumber } from "@vitnode/core/components/form/fields/number";
import { AutoFormSelect } from "@vitnode/core/components/form/fields/select";
import { AutoFormTextarea } from "@vitnode/core/components/form/fields/textarea";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { useState } from "react";
import { z } from "zod";

import { plugin, useSave, useText } from "./shared";
export const CommissionForm = ({
  close,
  sellerId,
  rate,
}: {
  close: () => void;
  sellerId: number | null;
  rate: number;
}) => {
  const t = useText(),
    save = useSave();

  return (
    <AutoForm
      className="flex min-h-0 flex-1 flex-col gap-0"
      formSchema={z.object({
        rate: z
          .number()
          .min(0)
          .max(100)
          .multipleOf(0.01)
          .default(rate / 100),
      })}
      fields={[
        {
          id: "rate",
          component: p => (
            <AutoFormNumber
              {...p}
              label={t("commission")}
              min={0}
              max={100}
              step={0.01}
              format={{ maximumFractionDigits: 2 }}
              unitLabel="%"
            />
          ),
        },
      ]}
      layout={r => (
        <>
          <div className="flex flex-1 flex-col gap-5 overflow-y-auto overscroll-contain p-4">
            {r.rate}
          </div>
          <AutoFormSheetFooter submitLabel={t("save")} />
        </>
      )}
      onSubmit={async values => {
        await save(
          fetcher({
            plugin,
            module: "admin",
            method: "post",
            path: "/commission",
            args: { body: { sellerId, bps: Math.round(values.rate * 100) } },
          }),
          t("commission_saved"),
          String(values.rate) + "%",
          close,
        );
      }}
    />
  );
};
export const PayoutForm = ({
  close,
  sellerId,
  currency,
  available,
}: {
  close: () => void;
  sellerId: number;
  currency: string;
  available: number;
}) => {
  const t = useText(),
    save = useSave();
  const [key] = useState(() => crypto.randomUUID());
  const max = Math.min(99999999, available) / 100;
  return (
    <AutoForm
      className="flex min-h-0 flex-1 flex-col gap-0"
      formSchema={z.object({
        amount: z.number().min(0.01).max(max).multipleOf(0.01),
      })}
      fields={[
        {
          id: "amount",
          component: p => (
            <AutoFormNumber
              {...p}
              label={t("amount")}
              min={0.01}
              max={max}
              step={0.01}
              format={{ maximumFractionDigits: 2 }}
              unitLabel={currency}
            />
          ),
        },
      ]}
      layout={r => (
        <>
          <div className="flex flex-1 flex-col gap-5 overflow-y-auto overscroll-contain p-4">
            {r.amount}
          </div>
          <AutoFormSheetFooter submitLabel={t("request")} />
        </>
      )}
      onSubmit={async values => {
        await save(
          fetcher({
            plugin,
            module: "market",
            method: "post",
            path: "/payout",
            args: {
              body: {
                sellerId,
                key,
                currency,
                amount: Math.round(values.amount * 100),
              },
            },
          }),
          t("requested_ok"),
          String(values.amount) + " " + currency,
          close,
        );
      }}
    />
  );
};
export const SettleForm = ({
  close,
  id,
}: {
  close: () => void;
  id: number;
}) => {
  const t = useText(),
    save = useSave();
  const status = z.enum(["paid", "rejected"]);
  return (
    <AutoForm
      className="flex min-h-0 flex-1 flex-col gap-0"
      formSchema={z.object({
        status: status,
        reference: z.string().trim().min(1).max(500),
      })}
      fields={[
        {
          id: "status",
          component: p => (
            <AutoFormSelect
              {...p}
              label={t("decision")}
              labels={status.options.map(value => ({ value, label: t(value) }))}
            />
          ),
        },
        {
          id: "reference",
          component: p => <AutoFormInput {...p} label={t("reference")} />,
        },
      ]}
      layout={r => (
        <>
          <div className="flex flex-1 flex-col gap-5 overflow-y-auto overscroll-contain p-4">
            {r.status}
            {r.reference}
          </div>
          <AutoFormSheetFooter submitLabel={t("confirm_decision")} />
        </>
      )}
      onSubmit={async values => {
        await save(
          fetcher({
            plugin,
            module: "admin",
            method: "post",
            path: "/payout",
            args: { body: { id, ...values } },
          }),
          t("reviewed"),
          values.reference,
          close,
        );
      }}
    />
  );
};
export const DisputeForm = ({
  close,
  request,
}: {
  close: () => void;
  request:
    | { type: "dispute"; orderId: string }
    | { type: "reply" | "resolve"; id: number };
}) => {
  const t = useText(),
    save = useSave();

  return (
    <AutoForm
      className="flex min-h-0 flex-1 flex-col gap-0"
      formSchema={z.object({ message: z.string().trim().min(1).max(500) })}
      fields={[
        {
          id: "message",
          component: p => (
            <AutoFormTextarea {...p} label={t("message")} rows={6} />
          ),
        },
      ]}
      layout={r => (
        <>
          <div className="flex flex-1 flex-col gap-5 overflow-y-auto overscroll-contain p-4">
            {r.message}
          </div>
          <AutoFormSheetFooter submitLabel={t("send")} />
        </>
      )}
      onSubmit={async values => {
        await save(
          request.type === "dispute"
            ? fetcher({
                plugin,
                module: "market",
                method: "post",
                path: "/dispute",
                args: {
                  body: { orderId: request.orderId, reason: values.message },
                },
              })
            : request.type === "reply"
              ? fetcher({
                  plugin,
                  module: "market",
                  method: "post",
                  path: "/reply",
                  args: { body: { id: request.id, reply: values.message } },
                })
              : fetcher({
                  plugin,
                  module: "admin",
                  method: "post",
                  path: "/resolve",
                  args: {
                    body: { id: request.id, resolution: values.message },
                  },
                }),
          t("dispute_saved"),
          t(request.type),
          close,
        );
      }}
    />
  );
};
