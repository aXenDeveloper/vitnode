import {
  ClockCounterClockwiseIcon,
  ArrowSquareOutIcon,
  CalendarCheckIcon,
  CheckIcon,
  ClockCountdownIcon,
  FolderIcon,
  PaperPlaneTiltIcon,
  XIcon,
} from "@phosphor-icons/react/ssr";
import {
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { cn } from "cn";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { ConfirmActionAlertDialog } from "@/components/confirm-action/confirm-action-alert-dialog";
import { DateFormat } from "@/components/date-format";
import { ScheduledTime } from "@/components/scheduled-time";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { EmptyMessage } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { lineIcon } from "@/lib/line-icon";
import { sharedPagePart } from "@/tanstack/view-transitions/shared";
import { ModerationDialogCard } from "@/views/moderation/moderation-dialog-card";

import type { ApprovalResult } from "../../approval-mutations";
import type { ModcpApprovalDetail, ModcpApprovalStatus } from "../modcp-query";

import { approveSubmission } from "../../approval-mutations";
import { MarkSpammerButton } from "../../spam/mark-spammer-button";
import { memberStandingQueryOptions } from "../../warnings/warnings-api";
import { invalidateModcp, modcpApprovalQueryOptions } from "../modcp-query";
import { ModcpPluginMessages } from "../plugin-messages";
import { Person, PersonAvatar, PersonName } from "../report-tone";
import { useApprovalFailure } from "./approval-failure";
import { ComparedFields, isStaleEdit, ProposedFields } from "./approval-fields";
import { approvalTypeLabelKey, useApprovalLabels } from "./approval-labels";
import {
  ApprovalFilterReasonChips,
  ApprovalKindChip,
  ApprovalRequestedChip,
  ApprovalRequirementChip,
  ApprovalStatusChip,
} from "./approval-tone";

const XLineIcon = lineIcon(XIcon);

const ApprovalRejectForm = React.lazy(
  async () => await import("./approval-reject-form"),
);

const QUEUE_PATH = "/modcp/approvals";

const DECISION_ALERT: Record<
  Exclude<ModcpApprovalStatus, "pending">,
  "default" | "destructive" | "success"
> = {
  approved: "success",
  cancelled: "default",
  rejected: "destructive",
  superseded: "default",
};

export const ModcpApprovalContent = ({ id }: { id: number }) => {
  const { data } = useSuspenseQuery(modcpApprovalQueryOptions(id));

  return (
    <ModcpPluginMessages labels={[approvalTypeLabelKey(data)]}>
      <ApprovalDetailView id={id} />
    </ModcpPluginMessages>
  );
};

const Section = ({
  children,
  title,
}: {
  children: React.ReactNode;
  title: string;
}) => {
  const headingId = React.useId();

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-4">
      <h2 className="text-foreground text-sm font-semibold" id={headingId}>
        {title}
      </h2>
      {children}
    </section>
  );
};

const containerPathOf = (container: ModcpApprovalDetail["container"]) =>
  container ? [...container.path, container.name].join(" / ") : null;

const DecisionNotice = ({ data }: { data: ModcpApprovalDetail }) => {
  const t = useTranslations("core.moderation.modcp.approvals.detail.decided");

  if (data.status === "pending") return null;

  return (
    <Alert variant={DECISION_ALERT[data.status]}>
      <AlertTitle>{t(`${data.status}.title`)}</AlertTitle>
      <AlertDescription className="flex flex-col gap-1">
        <span className="text-pretty">{t(`${data.status}.desc`)}</span>
        {data.reviewer || data.decidedAt ? (
          <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs">
            {data.reviewer ? (
              <PersonName className="text-xs" link person={data.reviewer} />
            ) : null}
            {data.reviewer && data.decidedAt ? (
              <span aria-hidden>·</span>
            ) : null}
            {data.decidedAt ? <DateFormat date={data.decidedAt} /> : null}
          </span>
        ) : null}
        {data.reason ? (
          <span className="text-foreground leading-relaxed break-words whitespace-pre-wrap">
            {t("reason", { reason: data.reason })}
          </span>
        ) : null}
      </AlertDescription>
    </Alert>
  );
};

/** A new record its author asked to publish at a set time, not on approval. */
const requestedTimeOf = (data: ModcpApprovalDetail) =>
  data.kind === "create" && data.requestedPublishAt
    ? {
        at: new Date(data.requestedPublishAt),
        timeZone: data.requestedTimeZone,
      }
    : null;

// Read once per render; a stale answer only changes which button is offered,
// and the server decides lateness again when the moderator approves.
// oxlint-disable-next-line react/purity
const isPast = (at: Date) => at.getTime() <= Date.now();

/**
 * The author's requested publication time, exactly as they asked for it, and
 * what approving will do with it: book it, or - when it has passed - hold it
 * for the author unless the moderator publishes now.
 */
const RequestedPublication = ({ data }: { data: ModcpApprovalDetail }) => {
  const t = useTranslations("core.moderation.modcp.approvals.detail.requested");
  const requested = requestedTimeOf(data);
  if (!requested || data.status !== "pending") return null;
  const late = isPast(requested.at);

  return (
    <Alert
      icon={
        late ? (
          <ClockCountdownIcon aria-hidden weight="duotone" />
        ) : (
          <CalendarCheckIcon aria-hidden weight="duotone" />
        )
      }
      variant={late ? "warning" : "info"}
    >
      <AlertTitle>{t(late ? "late_title" : "title")}</AlertTitle>
      <AlertDescription className="flex flex-col gap-1">
        <ScheduledTime
          className="text-foreground font-medium"
          date={requested.at}
          timeZone={requested.timeZone}
          viewerTime={time => t("your_time", { time })}
        />
        <span className="text-pretty">{t(late ? "late_desc" : "desc")}</span>
      </AlertDescription>
    </Alert>
  );
};

const PendingWarnings = ({ data }: { data: ModcpApprovalDetail }) => {
  const t = useTranslations("core.moderation.modcp.approvals.detail.warnings");

  if (data.status !== "pending") return null;

  if (!data.record.exists) {
    return (
      <Alert variant="warning">
        <AlertTitle>{t("gone_title")}</AlertTitle>
        <AlertDescription className="text-pretty">
          {t("gone_desc")}
        </AlertDescription>
      </Alert>
    );
  }

  if (data.kind === "edit" && isStaleEdit(data)) {
    return (
      <Alert variant="warning">
        <AlertTitle>{t("stale_title")}</AlertTitle>
        <AlertDescription className="text-pretty">
          {t("stale_desc")}
        </AlertDescription>
      </Alert>
    );
  }

  return null;
};

const History = ({ data }: { data: ModcpApprovalDetail }) => {
  const t = useTranslations("core.moderation.modcp.approvals");
  const entries = data.history.filter(entry => entry.id !== data.id);

  if (entries.length === 0) {
    return (
      <EmptyMessage
        illustration="history"
        icon={<ClockCounterClockwiseIcon aria-hidden />}
      >
        {t("detail.history_empty")}
      </EmptyMessage>
    );
  }

  return (
    <ul className="ring-foreground/10 divide-foreground/10 divide-y overflow-hidden rounded-xl ring-1">
      {entries.map(entry => (
        <li key={entry.id}>
          <Link
            className="hover:bg-muted/50 focus-visible:ring-ring/50 flex items-start gap-3 px-3.5 py-3 text-sm outline-none focus-visible:ring-3 focus-visible:ring-inset"
            to={`${QUEUE_PATH}/${entry.id}`}
          >
            {entry.author ? (
              <PersonAvatar
                className="mt-0.5"
                person={entry.author}
                size={28}
              />
            ) : null}
            <span className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="flex flex-wrap items-center gap-2">
                <span className="text-muted-foreground tabular-nums">
                  #{entry.id}
                </span>
                <ApprovalKindChip kind={entry.kind} />
                <ApprovalStatusChip status={entry.status} />
              </span>
              <span className="text-muted-foreground flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs">
                {entry.author ? (
                  <>
                    <PersonName className="text-xs" person={entry.author} />
                    <span aria-hidden>·</span>
                  </>
                ) : null}
                <DateFormat date={entry.createdAt} />
              </span>
              {entry.reason ? (
                <span className="text-muted-foreground line-clamp-2 leading-relaxed">
                  {t("reason_preview", { reason: entry.reason })}
                </span>
              ) : null}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
};

const FieldRow = ({
  children,
  label,
}: {
  children: React.ReactNode;
  label: string;
}) => (
  <div className="grid grid-cols-[6rem_minmax(0,1fr)] items-start gap-3 py-2 text-sm">
    <dt className="text-muted-foreground pt-0.5">{label}</dt>
    <dd className="text-foreground min-w-0 pt-0.5">{children}</dd>
  </div>
);

const Decision = ({ data }: { data: ModcpApprovalDetail }) => {
  const t = useTranslations("core.moderation.modcp.approvals");
  const tGlobal = useTranslations("core.global");
  const fail = useApprovalFailure();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [approving, setApproving] = React.useState(false);
  const [rejecting, setRejecting] = React.useState(false);
  const requested = requestedTimeOf(data);
  const late = requested ? isPast(requested.at) : false;

  const settle = async (
    result: ApprovalResult,
    decision: "approve" | "approve_publish_now" | "approve_schedule" | "reject",
  ) => {
    if (fail(result, data.kind)) {
      if (
        !result.ok &&
        (result.failure === "forbidden" || result.failure === "notFound")
      ) {
        await navigate({ to: QUEUE_PATH });
      }
      await invalidateModcp(queryClient);

      return;
    }

    toast.success(t(`${decision}.success`), {
      description: t(`${decision}.success_desc`, {
        title: data.title ?? t("untitled"),
      }),
    });
    setRejecting(false);
    await navigate({ to: QUEUE_PATH });
    await invalidateModcp(queryClient);
  };

  return (
    <div className="flex flex-col gap-2">
      {data.canApprove ? null : (
        <Alert role="status" variant="warning">
          <AlertDescription>{t("detail.own")}</AlertDescription>
        </Alert>
      )}
      <Button
        className="w-full"
        disabled={!data.record.exists || !data.canApprove}
        isLoading={approving}
        onClick={async () => {
          setApproving(true);
          try {
            await settle(
              await approveSubmission({
                id: data.id,
                revision: data.revision,
              }),
              requested ? "approve_schedule" : "approve",
            );
          } finally {
            setApproving(false);
          }
        }}
      >
        {requested && !late ? (
          <CalendarCheckIcon aria-hidden weight="duotone" />
        ) : (
          <CheckIcon aria-hidden weight="duotone" />
        )}
        {t(
          requested
            ? late
              ? "approve_schedule.button_late"
              : "approve_schedule.button"
            : "approve.button",
        )}
      </Button>
      {requested && late ? (
        <ConfirmActionAlertDialog
          description={t("approve_publish_now.desc")}
          icon={<PaperPlaneTiltIcon aria-hidden weight="duotone" />}
          onSubmit={async ({ onClose }) => {
            const result = await approveSubmission({
              id: data.id,
              publishNow: true,
              revision: data.revision,
            });
            onClose();
            await settle(result, "approve_publish_now");
          }}
          submitVariant="default"
          textSubmit={t("approve_publish_now.confirm")}
          title={t("approve_publish_now.title")}
        >
          <Button
            className="w-full"
            disabled={approving || !data.record.exists}
            variant="outline"
          >
            <PaperPlaneTiltIcon aria-hidden weight="duotone" />
            {t("approve_publish_now.button")}
          </Button>
        </ConfirmActionAlertDialog>
      ) : null}
      <Button
        className="w-full"
        disabled={approving}
        onClick={() => {
          setRejecting(true);
        }}
        variant="destructive"
      >
        <XIcon aria-hidden />
        {t("reject.button")}
      </Button>

      <Dialog onOpenChange={setRejecting} open={rejecting}>
        <DialogContent framed>
          <ModerationDialogCard
            description={t("reject.desc")}
            icon={XLineIcon}
            title={t("reject.title")}
          >
            <React.Suspense
              fallback={
                <div aria-busy="true" className="flex flex-col gap-3">
                  <span className="sr-only" role="status">
                    {tGlobal("loading")}
                  </span>
                  <Skeleton className="h-5 w-32" />
                  <Skeleton className="h-16 w-full" />
                  <Skeleton className="h-5 w-3/4" />
                  <Skeleton className="h-9 w-full" />
                </div>
              }
            >
              <ApprovalRejectForm
                id={data.id}
                onSettled={async result => {
                  await settle(result, "reject");
                }}
              />
            </React.Suspense>
          </ModerationDialogCard>
        </DialogContent>
      </Dialog>
    </div>
  );
};

/**
 * Shown only to moderators who may suspend - read from the author's standing,
 * which also answers whether they are a member the moderator may act on.
 */
const MarkAuthorAsSpammer = ({
  author,
}: {
  author: NonNullable<ModcpApprovalDetail["author"]>;
}) => {
  const t = useTranslations("core.moderation.spammer");
  const standing = useQuery(memberStandingQueryOptions(author.id));
  if (!standing.data?.permissions.manageSanctions) return null;

  return (
    <MarkSpammerButton
      label={t("button_author")}
      name={author.name}
      size="default"
      userId={author.id}
    />
  );
};

const Sidebar = ({
  data,
  typeLabel,
}: {
  data: ModcpApprovalDetail;
  typeLabel: string;
}) => {
  const t = useTranslations("core.moderation.modcp.approvals.detail");
  const containerPath = containerPathOf(data.container);

  return (
    <div className="flex flex-col gap-4 @3xl/modcp-detail:sticky @3xl/modcp-detail:top-24">
      {data.status === "pending" ? <Decision data={data} /> : null}

      <section
        aria-labelledby="modcp-approval-details"
        className="bg-card ring-foreground/5 overflow-hidden rounded-xl shadow-xs ring-1 dark:shadow-none"
      >
        <h2
          className="text-foreground border-b px-4 py-3 text-sm font-semibold"
          id="modcp-approval-details"
        >
          {t("details.title")}
        </h2>
        <dl className="px-4 py-2">
          <FieldRow label={t("details.author")}>
            {data.author ? (
              <Person link person={data.author} />
            ) : (
              <span className="text-muted-foreground">
                {t("details.deleted_user")}
              </span>
            )}
          </FieldRow>
          <FieldRow label={t("details.type")}>{typeLabel}</FieldRow>
          {containerPath ? (
            <FieldRow label={t("details.container")}>
              <span className="flex min-w-0 items-start gap-1.5">
                <FolderIcon
                  aria-hidden
                  className="text-muted-foreground mt-0.5 size-4 shrink-0"
                  weight="duotone"
                />
                <span className="break-words">{containerPath}</span>
              </span>
            </FieldRow>
          ) : null}
          <FieldRow label={t("details.kind")}>
            <ApprovalKindChip kind={data.kind} />
          </FieldRow>
          <FieldRow label={t("details.status")}>
            <ApprovalStatusChip status={data.status} />
          </FieldRow>
          {requestedTimeOf(data) ? (
            <FieldRow label={t("details.publish_at")}>
              <ScheduledTime
                date={data.requestedPublishAt ?? ""}
                timeZone={data.requestedTimeZone}
              />
            </FieldRow>
          ) : null}
          {data.reviewer ? (
            <FieldRow label={t("details.reviewer")}>
              <Person link person={data.reviewer} />
            </FieldRow>
          ) : null}
        </dl>
      </section>

      <dl className="text-muted-foreground grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 px-1 text-xs">
        <dt>{t("details.submitted")}</dt>
        <dd>
          <DateFormat date={data.createdAt} />
        </dd>
        {data.decidedAt ? (
          <>
            <dt>{t("details.decided")}</dt>
            <dd>
              <DateFormat date={data.decidedAt} />
            </dd>
          </>
        ) : null}
      </dl>

      {data.record.exists && data.record.url ? (
        <a
          className={cn(buttonVariants({ variant: "outline" }), "w-full")}
          href={data.record.url}
          rel="noopener"
          target="_blank"
        >
          <ArrowSquareOutIcon aria-hidden />
          {t(data.record.public ? "view_live" : "view_draft")}
          <span className="sr-only">{t("new_tab")}</span>
        </a>
      ) : null}
      {/* Last, so nothing moves when it appears after the standing loads. */}
      {data.author ? <MarkAuthorAsSpammer author={data.author} /> : null}
    </div>
  );
};

const ApprovalDetailView = ({ id }: { id: number }) => {
  const t = useTranslations("core.moderation.modcp.approvals");
  const { data } = useSuspenseQuery(modcpApprovalQueryOptions(id));
  const labels = useApprovalLabels();
  const typeLabel = labels.type(data);
  const containerPath = containerPathOf(data.container);

  return (
    <div className="@container/modcp-detail flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <ApprovalKindChip kind={data.kind} />
          <ApprovalStatusChip status={data.status} />
          <ApprovalRequestedChip item={data} />
          <ApprovalRequirementChip requirement={data.requirement} />
          <ApprovalFilterReasonChips reasons={data.filterReasons} />
        </div>
        <h1
          className={cn(
            "text-2xl font-semibold tracking-tight text-balance break-words",
            data.title ? "text-foreground" : "text-muted-foreground italic",
          )}
        >
          <span {...sharedPagePart("title")}>
            {data.title ?? t("untitled")}
          </span>
        </h1>
        <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
          {containerPath
            ? t("detail.subtitle_in", {
                container: containerPath,
                type: typeLabel,
              })
            : t("detail.subtitle", { type: typeLabel })}
        </p>
      </header>

      <div className="grid items-start gap-6 @3xl/modcp-detail:grid-cols-[minmax(0,1fr)_20rem]">
        <article className="bg-card ring-foreground/5 flex min-w-0 flex-col gap-8 rounded-xl p-4 shadow-xs ring-1 md:p-6 dark:shadow-none">
          <DecisionNotice data={data} />
          <RequestedPublication data={data} />
          <PendingWarnings data={data} />

          {data.kind === "edit" && data.current ? (
            <Section title={t("detail.sections.changes")}>
              <ComparedFields
                current={data.current}
                data={data}
                values={data.values}
              />
            </Section>
          ) : (
            <Section title={t("detail.sections.proposed")}>
              <ProposedFields data={data} values={data.values} />
            </Section>
          )}

          <Section title={t("detail.sections.history")}>
            <History data={data} />
          </Section>
        </article>

        <Sidebar data={data} typeLabel={typeLabel} />
      </div>
    </div>
  );
};
