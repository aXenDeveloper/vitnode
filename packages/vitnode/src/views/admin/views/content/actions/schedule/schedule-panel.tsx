import type { ContentId } from "@vitnode/api/content/ids";
import type { ContentSchedule } from "@vitnode/api/content/schedules";

import {
  CalendarBlankIcon,
  CalendarDotsIcon,
  CheckIcon,
  XIcon,
} from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import { contentScheduleTimingError } from "@vitnode/api/content/schedules";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { z } from "zod";

import type { AutoFormOnSubmit } from "@/components/form/auto-form";

import { DateFormat } from "@/components/date-format";
import { AutoForm } from "@/components/form/auto-form";
import { AutoFormDateTime } from "@/components/form/fields/date-time";
import { AutoFormSelect } from "@/components/form/fields/select";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyMessage } from "@/components/ui/empty";

import { contentErrorKey } from "../../lib/mutation-feedback";
import { ContentPanelError, ContentPanelSkeleton } from "../content-panel";
import { contentSchedulesQueryOptions } from "../editorial-query";
import { useContentEditorialTransport } from "../editorial-transport";

const formSchema = z.object({
  action: z.enum(["publish", "unpublish"]),
  scheduledFor: z.iso.datetime(),
});

const ScheduleRow = ({
  now,
  onCancel,
  schedule,
}: {
  /** When the schedule list was last read - `dataUpdatedAt`. */
  now: number;
  onCancel: (scheduleId: number) => Promise<void>;
  schedule: ContentSchedule;
}) => {
  const t = useTranslations("core.content.schedule");
  const [cancelling, setCancelling] = React.useState(false);
  const pending = schedule.status === "pending";
  const overdue = pending && new Date(schedule.scheduledFor).getTime() < now;

  return (
    <li className="flex flex-wrap items-center gap-2 border-b py-2 last:border-b-0">
      <Badge variant={pending ? "default" : "secondary"}>
        {t(`actions.${schedule.action}`)}
      </Badge>

      <span className="text-sm">
        <DateFormat date={schedule.scheduledFor} showFullDate />
      </span>

      <span className="text-muted-foreground text-xs">
        {t(`status.${schedule.status}`)}
        {schedule.actorName ? ` · ${schedule.actorName}` : null}
      </span>

      {overdue ? (
        <span className="text-warn text-xs">{t("overdue")}</span>
      ) : null}

      {schedule.lastError ? (
        <span className="text-destructive w-full text-xs wrap-break-word">
          {t("run_failed")}
          <span className="text-muted-foreground block">
            {schedule.lastError}
          </span>
        </span>
      ) : null}

      {schedule.effectsError ? (
        <span className="text-warn w-full text-xs wrap-break-word">
          {t("effects_failed")}
        </span>
      ) : null}

      {pending ? (
        <Button
          aria-label={t("cancel")}
          className="ms-auto"
          disabled={cancelling}
          isLoading={cancelling}
          onClick={() => {
            setCancelling(true);
            void onCancel(schedule.id).finally(() => {
              setCancelling(false);
            });
          }}
          size="sm"
          type="button"
          variant="ghost"
        >
          <XIcon aria-hidden className="size-4" />
          {t("cancel")}
        </Button>
      ) : (
        <CheckIcon
          aria-hidden
          className="text-muted-foreground ms-auto size-4"
        />
      )}
    </li>
  );
};

export const SchedulePanel = ({
  contentTypeId,
  id,
  singular,
  title,
}: {
  contentTypeId: string;
  id: ContentId;
  singular: string;
  title: string;
}) => {
  const t = useTranslations("core.content.schedule");
  const tErrors = useTranslations("core.global.errors");
  const tContentErrors = useTranslations("core.content.errors");
  const transport = useContentEditorialTransport();

  const schedules = useQuery(
    contentSchedulesQueryOptions({
      contentTypeId,
      itemId: id,
      listSchedules: transport.listSchedules,
    }),
  );

  const settled = async () => {
    await transport.settled({
      contentTypeId,
      itemId: id,
      scope: "schedules",
    });
  };

  // A retry keeps the form, with what was typed into it.
  const isRetrying = schedules.isPending && schedules.errorUpdateCount > 0;
  if (schedules.isPending && !isRetrying) return <ContentPanelSkeleton />;

  const edges = schedules.data?.edges ?? [];
  const pending = edges.filter(entry => entry.status === "pending");

  const describeFailure = (status: number | undefined): string => {
    const key = contentErrorKey(status);

    return key ? tContentErrors(key) : tErrors("internal_server_error");
  };

  const onSubmit: AutoFormOnSubmit<typeof formSchema> = async values => {
    const timing = contentScheduleTimingError({
      action: values.action,
      now: new Date(),
      pending,
      scheduledFor: new Date(values.scheduledFor),
    });

    if (timing) {
      toast.error(tErrors("title"), {
        description: t(
          timing === "CONTENT_SCHEDULE_ORDER"
            ? "errors.order"
            : "errors.in_past",
        ),
      });

      return;
    }

    const mutation = await transport.schedule(
      contentTypeId,
      id,
      values.action,
      new Date(values.scheduledFor).toISOString(),
    );

    if (mutation.error !== undefined) {
      const description = mutation.rejection
        ? t(
            mutation.rejection.code === "CONTENT_SCHEDULE_ORDER"
              ? "errors.order"
              : mutation.rejection.code === "CONTENT_SCHEDULE_IN_PAST"
                ? "errors.in_past"
                : "errors.unsupported",
          )
        : describeFailure(mutation.status);

      toast.error(tErrors("title"), { description });

      return;
    }

    toast.success(t("success", { name: singular }), { description: title });
    await settled();
  };

  return (
    <div className="flex flex-col gap-4">
      {schedules.data?.hasCronAdapter === false ? (
        <Alert variant="warning">
          <AlertTitle>{t("no_cron.title")}</AlertTitle>
          <AlertDescription>{t("no_cron.desc")}</AlertDescription>
        </Alert>
      ) : null}

      {edges.length > 0 ? (
        <ul className="flex flex-col">
          {edges.map(schedule => (
            <ScheduleRow
              key={schedule.id}
              now={schedules.dataUpdatedAt}
              onCancel={async scheduleId => {
                const mutation = await transport.cancelSchedule(
                  contentTypeId,
                  id,
                  scheduleId,
                );

                if (mutation.error !== undefined) {
                  toast.error(tErrors("title"), {
                    description: describeFailure(mutation.status),
                  });

                  return;
                }

                toast.success(t("cancelled"), { description: title });
                await settled();
              }}
              schedule={schedule}
            />
          ))}
        </ul>
      ) : schedules.data && !schedules.isError ? (
        <EmptyMessage
          illustration="calendar"
          icon={<CalendarBlankIcon aria-hidden weight="duotone" />}
        >
          {t("empty")}
        </EmptyMessage>
      ) : (
        <ContentPanelError
          description={tErrors("internal_server_error")}
          isRetrying={isRetrying}
          onRetry={() => void schedules.refetch()}
        />
      )}

      <p className="text-muted-foreground flex items-start gap-2 text-xs leading-relaxed">
        <CalendarDotsIcon
          aria-hidden
          className="mt-0.5 size-3.5 shrink-0"
          weight="duotone"
        />
        {t("precision")}
      </p>

      <AutoForm
        fields={[
          {
            id: "action",

            component: props => (
              <AutoFormSelect
                label={t("field.action")}
                labels={[
                  { label: t("actions.publish"), value: "publish" },
                  { label: t("actions.unpublish"), value: "unpublish" },
                ]}
                {...props}
              />
            ),
          },
          {
            id: "scheduledFor",

            component: props => (
              <AutoFormDateTime
                description={t("field.when_desc", {
                  zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
                })}
                label={t("field.when")}
                {...props}
              />
            ),
          },
        ]}
        formSchema={formSchema}
        onSubmit={onSubmit}
        submitButtonProps={{
          children: (
            <>
              <CalendarDotsIcon aria-hidden weight="duotone" />
              {t("submit")}
            </>
          ),
        }}
      />
    </div>
  );
};
