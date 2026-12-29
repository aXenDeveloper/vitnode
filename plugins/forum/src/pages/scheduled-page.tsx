import type {
  ContentMemberScheduleCode,
  ContentMemberScheduleHoldReason,
  ContentMemberScheduleStatus,
} from "@vitnode/core/content";
import type { PluginRoutePageProps } from "@vitnode/core/routing";

import {
  CalendarDotsIcon,
  CalendarXIcon,
  ClockCounterClockwiseIcon,
  HourglassIcon,
  PaperPlaneTiltIcon,
  PencilSimpleIcon,
  TrayIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react/ssr";
import {
  queryOptions,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { ConfirmActionAlertDialog } from "@vitnode/core/components/confirm-action/confirm-action-alert-dialog";
import {
  AutoForm,
  AutoFormSubmitButton,
  setFormFieldError,
} from "@vitnode/core/components/form/auto-form";
import { ScheduledTime } from "@vitnode/core/components/scheduled-time";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@vitnode/core/components/ui/alert";
import { Badge } from "@vitnode/core/components/ui/badge";
import { Button, buttonVariants } from "@vitnode/core/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@vitnode/core/components/ui/dialog";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@vitnode/core/components/ui/empty";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { HrefLink } from "@vitnode/core/tanstack/link";
import {
  type AuthenticatedRouteLoadContext,
  defineAuthenticatedRoute,
} from "@vitnode/core/tanstack/plugin-routes";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { z } from "zod";

import { manifest } from "@/manifest.gen";

import {
  FORUM_HREF,
  FORUM_PENDING_HREF,
  forumHref,
  topicEditHref,
} from "./forum-links";
import { forumQueryKeys, invalidateForumTopics } from "./forum-queries";
import { forumPageCrumbs, ForumShell } from "./forum-ui";
import {
  resolveTopicSchedule,
  type TopicScheduleEligibility,
  topicScheduleEligibilityQueryOptions,
  TopicScheduleField,
  topicScheduleFromState,
  zodTopicScheduleValue,
} from "./topic-schedule";

const scheduledQueryOptions = (userId: number) =>
  queryOptions({
    queryFn: async () => {
      const res = await fetcher({
        plugin: "@vitnode/core",
        method: "get",
        module: "content",
        path: "/member-schedules",
        args: { query: { pluginId: manifest.id } },
      });
      if (res.status !== 200) {
        throw new Error("Loading your scheduled topics failed.");
      }

      return (await res.json()).items;
    },
    queryKey: forumQueryKeys.scheduledList(userId),
    staleTime: 30_000,
  });

type ScheduledItem = Awaited<
  ReturnType<NonNullable<ReturnType<typeof scheduledQueryOptions>["queryFn"]>>
>[number];

const loadScheduled = async ({
  auth,
  queryClient,
}: AuthenticatedRouteLoadContext) => {
  const [, eligibility] = await Promise.all([
    queryClient.query(scheduledQueryOptions(auth.user.id)),
    // Only for changing a time; a failure leaves Change time out.
    queryClient
      .query(topicScheduleEligibilityQueryOptions(auth.user.id))
      .catch(() => null),
  ]);

  return { eligibility, userId: auth.user.id };
};

type ScheduledPageData = Awaited<ReturnType<typeof loadScheduled>>;

const ScheduledBreadcrumb = () => {
  const t = useTranslations("@vitnode/forum.scheduled");

  return <span>{t("title")}</span>;
};

export const route = defineAuthenticatedRoute<ScheduledPageData>({
  load: async ({ context }) => await loadScheduled(context),

  head: ({ t }) => ({
    description: t("@vitnode/forum.scheduled.desc"),
    robots: "noindex, nofollow",
    title: t("@vitnode/forum.scheduled.title"),
  }),

  breadcrumb: forumPageCrumbs(ScheduledBreadcrumb),
});

const STATUS_VARIANT: Record<
  ContentMemberScheduleStatus,
  "destructive" | "outline" | "success" | "warning"
> = {
  awaiting_approval: "warning",
  cancelled: "outline",
  held: "destructive",
  scheduled: "success",
};

const STATUS_ICON = {
  awaiting_approval: HourglassIcon,
  cancelled: CalendarXIcon,
  held: ClockCounterClockwiseIcon,
  scheduled: CalendarDotsIcon,
} as const;

const scheduleBody = z.object({ code: z.string() }).catch({ code: "" });

/** The member scheduling routes' refusal, as a message key. */
const useScheduleErrors = () => {
  const t = useTranslations("@vitnode/forum.scheduled.errors");

  return async (res: Response) => {
    const { code } = scheduleBody.parse(await res.json().catch(() => null));
    const known: Partial<Record<ContentMemberScheduleCode, string>> = {
      CONTENT_MEMBER_SCHEDULE_CONFLICT: t("conflict"),
      CONTENT_MEMBER_SCHEDULE_NOT_ALLOWED: t("not_allowed"),
      CONTENT_MEMBER_SCHEDULE_NOT_FOUND: t("not_found"),
      CONTENT_MEMBER_SCHEDULE_QUOTA: t("quota"),
      CONTENT_MEMBER_SCHEDULE_RUNNER_UNAVAILABLE: t("runner"),
      CONTENT_MEMBER_SCHEDULE_TOO_LATE: t("too_late"),
      CONTENT_MEMBER_SCHEDULE_TOO_SOON: t("too_soon"),
    };

    return known[code as ContentMemberScheduleCode] ?? t("unknown");
  };
};

const itemParams = (item: ScheduledItem) => ({
  contentTypeId: item.contentTypeId,
  itemId: item.itemId,
});

/** Change the time (or schedule again) in a dialog with the composer's picker. */
const RescheduleDialog = ({
  eligibility,
  item,
  onOpenChange,
  open,
}: {
  eligibility: TopicScheduleEligibility;
  item: ScheduledItem;
  onOpenChange: (open: boolean) => void;
  open: boolean;
}) => {
  const t = useTranslations("@vitnode/forum.scheduled");
  const tForm = useTranslations("@vitnode/forum.topics.form");
  const queryClient = useQueryClient();
  const errorOf = useScheduleErrors();

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="text-balance">
            {t("reschedule.title")}
          </DialogTitle>
          <DialogDescription className="text-pretty">
            {item.schedule.status === "awaiting_approval"
              ? t("reschedule.desc_awaiting")
              : t("reschedule.desc")}
          </DialogDescription>
        </DialogHeader>
        {open ? (
          <AutoForm
            fields={[
              {
                id: "schedule",
                component: props => (
                  <TopicScheduleField
                    {...props}
                    bare
                    eligibility={eligibility}
                  />
                ),
              },
            ]}
            formSchema={z.object({
              schedule: zodTopicScheduleValue.default(
                topicScheduleFromState(item.schedule, eligibility.timeZone),
              ),
            })}
            layout={fields => (
              <div className="flex flex-col gap-6">
                {fields.schedule}
                <DialogFooter>
                  <DialogClose
                    render={
                      <Button type="button" variant="ghost">
                        {t("reschedule.cancel")}
                      </Button>
                    }
                  />
                  <AutoFormSubmitButton>
                    <CalendarDotsIcon aria-hidden="true" weight="duotone" />
                    {t("reschedule.submit")}
                  </AutoFormSubmitButton>
                </DialogFooter>
              </div>
            )}
            onSubmit={async ({ schedule }, form) => {
              const resolved = resolveTopicSchedule(schedule, eligibility);
              if (resolved.kind !== "ready") {
                setFormFieldError(
                  form,
                  "schedule",
                  tForm(
                    `schedule.${resolved.kind === "now" ? "incomplete" : resolved.kind}`,
                  ),
                );

                return;
              }

              const res = await fetcher({
                plugin: "@vitnode/core",
                method: "put",
                module: "content",
                path: "/member-schedules/{contentTypeId}/{itemId}",
                args: { body: resolved.request, params: itemParams(item) },
              });
              if (res.status !== 200) {
                setFormFieldError(form, "schedule", await errorOf(res));

                return;
              }
              const { schedule: next } = await res.json();
              await invalidateForumTopics(queryClient);
              onOpenChange(false);
              toast.success(
                t(
                  next?.status === "awaiting_approval"
                    ? "toasts.rescheduled_review"
                    : "toasts.rescheduled",
                ),
                {
                  description: t("toasts.rescheduled_desc", {
                    title: item.title ?? t("untitled"),
                  }),
                },
              );
            }}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
};

const ScheduledRow = ({
  eligibility,
  item,
}: {
  eligibility: null | TopicScheduleEligibility;
  item: ScheduledItem;
}) => {
  const t = useTranslations("@vitnode/forum.scheduled");
  const queryClient = useQueryClient();
  const errorOf = useScheduleErrors();
  const [rescheduling, setRescheduling] = React.useState(false);
  const { schedule } = item;
  const Icon = STATUS_ICON[schedule.status];
  const title = item.title ?? t("untitled");
  const canPick = eligibility?.allowed === true;

  const act = async (
    request: () => Promise<Response>,
    success: "cancelled" | "published",
  ) => {
    const res = await request();
    if (res.status !== 200) {
      toast.error(t("errors.title"), { description: await errorOf(res) });
      await invalidateForumTopics(queryClient);

      return false;
    }
    await invalidateForumTopics(queryClient);
    toast.success(t(`toasts.${success}`), {
      description: t(`toasts.${success}_desc`, { title }),
    });

    return true;
  };

  return (
    <li className="flex flex-col gap-3 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={STATUS_VARIANT[schedule.status]}>
          <Icon aria-hidden="true" weight="duotone" />
          {t(`status.${schedule.status}`)}
        </Badge>
        {item.container ? (
          <HrefLink
            className="text-muted-foreground text-sm underline-offset-4 hover:underline"
            href={forumHref(item.container.slug)}
          >
            {item.container.name}
          </HrefLink>
        ) : null}
      </div>

      <HrefLink
        className="text-foreground font-medium text-balance underline-offset-4 hover:underline"
        href={topicEditHref(item.itemId)}
      >
        {title}
      </HrefLink>

      <p className="text-sm leading-relaxed text-pretty">
        <span className="text-muted-foreground">
          {t(
            schedule.status === "cancelled" ? "was_planned" : "goes_live",
          )}{" "}
        </span>
        <ScheduledTime
          className="text-foreground"
          date={schedule.publishAt}
          timeZone={schedule.timeZone}
          viewerTime={time => t("your_time", { time })}
        />
      </p>

      <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
        {schedule.status === "held"
          ? t(
              `hold.${(schedule.holdReason ?? "changed") satisfies ContentMemberScheduleHoldReason}`,
            )
          : t(`explain.${schedule.status}`)}
      </p>

      <div className="flex flex-wrap gap-2">
        <HrefLink
          className={buttonVariants({ size: "sm", variant: "outline" })}
          href={topicEditHref(item.itemId)}
        >
          <PencilSimpleIcon aria-hidden="true" weight="duotone" />
          {t("actions.edit")}
        </HrefLink>

        {canPick && eligibility ? (
          <>
            <Button
              onClick={() => {
                setRescheduling(true);
              }}
              size="sm"
              variant="outline"
            >
              <CalendarDotsIcon aria-hidden="true" weight="duotone" />
              {schedule.status === "cancelled"
                ? t("actions.schedule_again")
                : t("actions.reschedule")}
            </Button>
            <RescheduleDialog
              eligibility={eligibility}
              item={item}
              onOpenChange={setRescheduling}
              open={rescheduling}
            />
          </>
        ) : null}

        {schedule.status === "held" ? (
          <ConfirmActionAlertDialog
            description={t("publish_now.desc")}
            icon={<PaperPlaneTiltIcon aria-hidden weight="duotone" />}
            onSubmit={async ({ onClose }) => {
              await act(
                async () =>
                  await fetcher({
                    plugin: "@vitnode/core",
                    method: "post",
                    module: "content",
                    path: "/member-schedules/{contentTypeId}/{itemId}/publish",
                    args: { params: itemParams(item) },
                  }),
                "published",
              );
              onClose();
            }}
            submitVariant="default"
            textSubmit={t("publish_now.confirm")}
            title={t("publish_now.title")}
          >
            <Button size="sm">
              <PaperPlaneTiltIcon aria-hidden="true" weight="duotone" />
              {t("actions.publish_now")}
            </Button>
          </ConfirmActionAlertDialog>
        ) : null}

        {schedule.status === "cancelled" ? null : (
          <ConfirmActionAlertDialog
            description={t("cancel.desc")}
            icon={<CalendarXIcon aria-hidden weight="duotone" />}
            onSubmit={async ({ onClose }) => {
              await act(
                async () =>
                  await fetcher({
                    plugin: "@vitnode/core",
                    method: "delete",
                    module: "content",
                    path: "/member-schedules/{contentTypeId}/{itemId}",
                    args: { params: itemParams(item) },
                  }),
                "cancelled",
              );
              onClose();
            }}
            textSubmit={t("cancel.confirm")}
            title={t("cancel.title")}
          >
            <Button size="sm" variant="ghost">
              <CalendarXIcon aria-hidden="true" weight="duotone" />
              {t("actions.cancel")}
            </Button>
          </ConfirmActionAlertDialog>
        )}
      </div>
    </li>
  );
};

/**
 * The member's own scheduled topics: booked, waiting for a moderator, held
 * for them, and recently withdrawn - with what each means and what they can
 * do about it. Private: read with their session, never cached for others.
 */
const ScheduledPage = ({
  loaderData: { eligibility, userId },
}: PluginRoutePageProps<ScheduledPageData>) => {
  const t = useTranslations("@vitnode/forum.scheduled");
  const tSchedule = useTranslations("@vitnode/forum.topics.schedule");
  const { data: items } = useSuspenseQuery(scheduledQueryOptions(userId));

  return (
    <ForumShell
      actions={
        <HrefLink
          className={buttonVariants({ variant: "outline" })}
          href={FORUM_PENDING_HREF}
        >
          <HourglassIcon aria-hidden="true" weight="duotone" />
          {t("pending_link")}
        </HrefLink>
      }
      description={t("desc")}
      title={t("title")}
    >
      {eligibility?.reason === "runner" ? (
        <Alert
          icon={<WarningCircleIcon aria-hidden weight="duotone" />}
          variant="warning"
        >
          <AlertTitle>{tSchedule("runner.title")}</AlertTitle>
          <AlertDescription className="text-pretty">
            {tSchedule("runner.desc")}
          </AlertDescription>
        </Alert>
      ) : null}

      {eligibility && !eligibility.allowed && eligibility.reason === "grant" ? (
        <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
          {t("no_grant")}
        </p>
      ) : null}

      {items.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <TrayIcon aria-hidden="true" weight="duotone" />
            </EmptyMedia>
            <EmptyTitle render={<h2 />}>{t("empty.title")}</EmptyTitle>
            <EmptyDescription>{t("empty.desc")}</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <HrefLink
              className={buttonVariants({ variant: "outline" })}
              href={FORUM_HREF}
            >
              {t("empty.action")}
            </HrefLink>
          </EmptyContent>
        </Empty>
      ) : (
        <ul className="bg-card flex flex-col divide-y rounded-xl border">
          {items.map(item => (
            <ScheduledRow
              eligibility={eligibility}
              item={item}
              key={`${item.contentTypeId}:${item.itemId}`}
            />
          ))}
        </ul>
      )}
    </ForumShell>
  );
};

export default ScheduledPage;
