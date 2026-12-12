import { RotateCcwIcon } from "lucide-react";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { AdminMutationResult } from "@/views/admin/views/core/shared/admin-mutation";

import { DateFormat } from "@/components/date-format";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useLastPresent } from "@/hooks/use-last-present";

import type { AdminWebhookDelivery } from "./webhooks-query";

import { WebhookDeliveryStatusBadge } from "./webhook-labels";
import { webhookErrorCodeOf } from "./webhooks-mutations";

/** The request body, indented when it is JSON. */
const prettyJson = (text: string): string => {
  try {
    return JSON.stringify(JSON.parse(text) as unknown, null, 2);
  } catch {
    return text;
  }
};

const Field = ({
  children,
  label,
}: {
  children: React.ReactNode;
  label: string;
}) => (
  <div className="flex flex-col gap-1">
    <dt className="text-muted-foreground text-sm">{label}</dt>
    <dd className="text-sm leading-relaxed break-all">{children}</dd>
  </div>
);

/** One delivery: what was sent, how the endpoint answered, and Redeliver. */
export const WebhookDeliverySheet = ({
  canManage,
  delivery: openDelivery,
  onClose,
  onRedeliver,
}: {
  canManage: boolean;
  delivery: AdminWebhookDelivery | null;
  onClose: () => void;
  onRedeliver: (id: string) => Promise<AdminMutationResult<true>>;
}) => {
  const t = useTranslations("admin.webhooks.deliveries");
  const tErrors = useTranslations("admin.webhooks.errors");
  const delivery = useLastPresent(openDelivery);
  const [isRedelivering, setIsRedelivering] = React.useState(false);

  const redeliver = async () => {
    if (!delivery) return;
    setIsRedelivering(true);
    const result = await onRedeliver(delivery.id);
    setIsRedelivering(false);
    if ("error" in result) {
      const code = webhookErrorCodeOf(result.error);
      toast.error(t("redeliver_error"), {
        description:
          code === "pending"
            ? t("redeliver_pending")
            : code === "endpoint_disabled"
              ? t("redeliver_disabled")
              : undefined,
      });

      return;
    }
    toast.success(t("redeliver_success"), {
      description: t("redeliver_success_desc"),
    });
    onClose();
  };

  return (
    <Sheet
      onOpenChange={open => {
        if (!open) onClose();
      }}
      open={openDelivery !== null}
    >
      <SheetContent className="w-full gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-xl">
        <SheetHeader className="border-b pe-14">
          <SheetTitle className="font-mono text-base text-balance break-all">
            {delivery?.eventName}
          </SheetTitle>
          <SheetDescription className="leading-relaxed text-pretty">
            {t("sheet.desc")}
          </SheetDescription>
        </SheetHeader>
        {delivery ? (
          <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto overscroll-contain p-4">
            <dl className="grid gap-4 sm:grid-cols-2">
              <Field label={t("columns.status")}>
                <WebhookDeliveryStatusBadge status={delivery.status} />
              </Field>
              <Field label={t("sheet.attempts")}>
                {t("attempts", { count: delivery.attempts })}
              </Field>
              <Field label={t("columns.time")}>
                <DateFormat date={delivery.createdAt} showFullDate />
              </Field>
              <Field label={t("columns.duration")}>
                {delivery.durationMs === null
                  ? "-"
                  : t("duration", { ms: delivery.durationMs })}
              </Field>
              <Field label={t("sheet.webhook_id")}>
                <code className="text-xs">{delivery.id}</code>
              </Field>
              <Field label={t("sheet.event_id")}>
                <code className="text-xs">{delivery.eventId}</code>
              </Field>
              {delivery.error ? (
                <Field label={t("sheet.error")}>
                  {tErrors(delivery.error)}
                </Field>
              ) : null}
            </dl>

            <section className="flex flex-col gap-2">
              <h3 className="text-sm font-semibold">{t("sheet.request")}</h3>
              <pre className="bg-muted max-h-80 overflow-auto rounded-md p-3 text-xs leading-relaxed">
                {prettyJson(delivery.body)}
              </pre>
            </section>

            <section className="flex flex-col gap-2">
              <h3 className="text-sm font-semibold">
                {t("sheet.response")}
                {delivery.responseStatus === null
                  ? null
                  : ` · HTTP ${String(delivery.responseStatus)}`}
              </h3>
              {delivery.responseBody ? (
                <pre className="bg-muted max-h-60 overflow-auto rounded-md p-3 text-xs leading-relaxed whitespace-pre-wrap">
                  {delivery.responseBody}
                </pre>
              ) : (
                <p className="text-muted-foreground text-sm">
                  {t("no_response")}
                </p>
              )}
            </section>
          </div>
        ) : null}
        {canManage && delivery && delivery.status !== "pending" ? (
          <SheetFooter className="border-t">
            <Button
              isLoading={isRedelivering}
              onClick={() => {
                void redeliver();
              }}
            >
              <RotateCcwIcon aria-hidden />
              {t("redeliver")}
            </Button>
          </SheetFooter>
        ) : null}
      </SheetContent>
    </Sheet>
  );
};
