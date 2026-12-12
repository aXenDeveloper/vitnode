import type { WebhookDeliveryStatus } from "@vitnode/api/lib/webhooks/const";

import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { WEBHOOK_DELIVERY_STATUSES } from "@vitnode/api/lib/webhooks/const";
import {
  ChevronDownIcon,
  EyeIcon,
  InboxIcon,
  RefreshCwIcon,
} from "lucide-react";
import React from "react";
import { useTranslations } from "use-intl";

import { DateFormat } from "@/components/date-format";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useAdminIdentity } from "@/tanstack/admin/identity";
import { isAdminMutationError } from "@/views/admin/views/core/shared/admin-mutation";

import type { AdminWebhookDelivery } from "./webhooks-query";

import { WebhookDeliverySheet } from "./webhook-delivery-sheet";
import { WebhookDeliveryStatusBadge } from "./webhook-labels";
import { redeliverAdminWebhookDelivery } from "./webhooks-mutations";
import {
  adminWebhookDeliveriesQueryOptions,
  adminWebhooksQueryRoot,
} from "./webhooks-query";

const DeliveriesSkeleton = () => (
  <div aria-busy="true" className="flex flex-col gap-2">
    {Array.from({ length: 5 }, (_, index) => (
      <Skeleton className="h-12 w-full" key={index} />
    ))}
  </div>
);

const ResponseCell = ({ delivery }: { delivery: AdminWebhookDelivery }) => {
  const tErrors = useTranslations("admin.webhooks.errors");
  const t = useTranslations("admin.webhooks.deliveries");

  if (delivery.responseStatus !== null) {
    return (
      <span className="flex flex-col gap-0.5">
        <span className="font-mono text-sm">
          {String(delivery.responseStatus)}
        </span>
        {delivery.error && delivery.error !== "http_error" ? (
          <span className="text-muted-foreground text-xs">
            {tErrors(delivery.error)}
          </span>
        ) : null}
      </span>
    );
  }
  if (delivery.error) {
    return <span className="text-sm">{tErrors(delivery.error)}</span>;
  }

  return (
    <span className="text-muted-foreground text-sm">{t("no_response")}</span>
  );
};

/** The delivery log of one webhook: newest first, a status filter, a Sheet per delivery. */
export const WebhookDeliveries = ({
  canManage,
  webhookId,
}: {
  canManage: boolean;
  webhookId: number;
}) => {
  const t = useTranslations("admin.webhooks.deliveries");
  const tWebhooks = useTranslations("admin.webhooks");
  const adminUserId = useAdminIdentity();
  const queryClient = useQueryClient();
  const [status, setStatus] = React.useState<undefined | WebhookDeliveryStatus>(
    undefined,
  );
  const [opened, setOpened] = React.useState<AdminWebhookDelivery | null>(null);
  const query = useInfiniteQuery(
    adminWebhookDeliveriesQueryOptions({ adminUserId, id: webhookId, status }),
  );
  const deliveries = query.data?.pages.flatMap(page => page.deliveries) ?? [];

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h2 className="text-lg font-semibold text-balance">{t("title")}</h2>
          <p className="text-muted-foreground text-sm leading-relaxed">
            {t("desc")}
          </p>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <span>{t("filter")}</span>
          <NativeSelect
            onChange={event => {
              const value = event.target.value;
              setStatus(WEBHOOK_DELIVERY_STATUSES.find(item => item === value));
            }}
            value={status ?? ""}
          >
            <NativeSelectOption value="">{t("filter_all")}</NativeSelectOption>
            {WEBHOOK_DELIVERY_STATUSES.map(item => (
              <NativeSelectOption key={item} value={item}>
                {t(`status.${item}`)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </label>
      </div>

      {query.isError && query.data ? (
        <Alert variant="warning">
          <AlertDescription>{t("refetch_error")}</AlertDescription>
        </Alert>
      ) : null}

      {query.isPending ? (
        <DeliveriesSkeleton />
      ) : query.isError && !query.data ? (
        <Empty role="alert">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <InboxIcon />
            </EmptyMedia>
            <EmptyTitle>{t("load_error.title")}</EmptyTitle>
            <EmptyDescription>{t("load_error.desc")}</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button
              isLoading={query.isFetching}
              onClick={() => {
                void query.refetch();
              }}
              variant="outline"
            >
              <RefreshCwIcon aria-hidden />
              {tWebhooks("load_error.retry")}
            </Button>
          </EmptyContent>
        </Empty>
      ) : deliveries.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <InboxIcon />
            </EmptyMedia>
            <EmptyTitle>{t("empty_title")}</EmptyTitle>
            <EmptyDescription>{t("empty_desc")}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div
          aria-busy={query.isFetching}
          className="overflow-x-auto rounded-lg border"
        >
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("columns.status")}</TableHead>
                <TableHead>{t("columns.event")}</TableHead>
                <TableHead>{t("columns.response")}</TableHead>
                <TableHead>{t("columns.duration")}</TableHead>
                <TableHead>{t("columns.time")}</TableHead>
                <TableHead className="w-12" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {deliveries.map(delivery => (
                <TableRow key={delivery.id}>
                  <TableCell>
                    <span className="flex flex-col items-start gap-1">
                      <WebhookDeliveryStatusBadge status={delivery.status} />
                      <span className="text-muted-foreground text-xs">
                        {t("attempts", { count: delivery.attempts })}
                      </span>
                    </span>
                  </TableCell>
                  <TableCell>
                    <code className="text-sm break-all">
                      {delivery.eventName}
                    </code>
                  </TableCell>
                  <TableCell>
                    <ResponseCell delivery={delivery} />
                  </TableCell>
                  <TableCell className="text-sm">
                    {delivery.durationMs === null
                      ? "-"
                      : t("duration", { ms: delivery.durationMs })}
                  </TableCell>
                  <TableCell className="text-sm">
                    <DateFormat date={delivery.createdAt} />
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      aria-label={t("view", { event: delivery.eventName })}
                      onClick={() => {
                        setOpened(delivery);
                      }}
                      size="icon"
                      variant="ghost"
                    >
                      <EyeIcon aria-hidden />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {query.hasNextPage ? (
        <div className="flex justify-center">
          <Button
            isLoading={query.isFetchingNextPage}
            onClick={() => {
              void query.fetchNextPage();
            }}
            variant="outline"
          >
            <ChevronDownIcon aria-hidden />
            {t("load_more")}
          </Button>
        </div>
      ) : null}

      <WebhookDeliverySheet
        canManage={canManage}
        delivery={opened}
        onClose={() => {
          setOpened(null);
        }}
        onRedeliver={async id => {
          const result = await redeliverAdminWebhookDelivery(id);
          if (!isAdminMutationError(result)) {
            await queryClient.invalidateQueries({
              queryKey: adminWebhooksQueryRoot(adminUserId),
            });
          }

          return result;
        }}
      />
    </section>
  );
};
