import { ArrowClockwiseIcon, FlagIcon } from "@phosphor-icons/react/ssr";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "use-intl";

import { DateFormat } from "@/components/date-format";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { ReportReasonLabel } from "@/views/moderation/report-reason-label";

import type { ReportPerson } from "../report-tone";

import {
  invalidateModcp,
  modcpReportQueryOptions,
  ModcpRequestError,
} from "../modcp-query";
import { EventText } from "../report-event-text";
import { AssigneeField, ReportControls } from "../report-sidebar";
import { Person } from "../report-tone";
import { readSnapshot } from "../snapshot-view";

const ReportPreview = ({
  id,
  userId,
  pending,
}: {
  id: number;
  pending: React.ReactElement;
  userId: number;
}) => {
  const t = useTranslations("core.moderation.modcp.detail");
  const client = useQueryClient();
  const query = useQuery(modcpReportQueryOptions(id));
  if (query.isPending) return pending;
  const status =
    query.error instanceof ModcpRequestError ? query.error.status : undefined;
  const denied = status === 401 || status === 403;
  const retry = (
    <Button
      className="self-center"
      isLoading={query.isFetching}
      onClick={() => void query.refetch()}
      variant="outline"
    >
      <ArrowClockwiseIcon aria-hidden />
      {t("preview.retry")}
    </Button>
  );
  if (!query.data || denied || status === 404) {
    return (
      <Empty role="alert">
        <EmptyHeader>
          <EmptyMedia>
            <FlagIcon aria-hidden weight="duotone" />
          </EmptyMedia>
          <EmptyTitle>{t("preview.load_error.title")}</EmptyTitle>
          <EmptyDescription>
            {denied
              ? t("preview.load_error.forbidden")
              : t("preview.load_error.desc")}
          </EmptyDescription>
        </EmptyHeader>
        {!denied && retry}
      </Empty>
    );
  }
  const { data } = query;
  const { report, reporter, events } = data;
  const snapshot = readSnapshot(data.snapshot);
  const people = new Map<number, ReportPerson>();
  for (const person of [
    reporter,
    data.assignee,
    ...data.authors,
    ...events.map(event => event.actor),
  ]) {
    if (person) people.set(person.id, person);
  }
  const onDone = async () => invalidateModcp(client);
  return (
    <div className="flex min-w-0 flex-col gap-4 p-4 text-sm wrap-anywhere">
      {query.isRefetchError && (
        <Alert variant="warning">
          <AlertDescription>{t("preview.refresh_error")}</AlertDescription>
          {retry}
        </Alert>
      )}
      <div className="flex flex-col gap-1">
        <h3 className="text-base leading-snug font-semibold text-balance">
          {snapshot?.title ?? <ReportReasonLabel code={report.reason} />}
        </h3>
        <p className="text-muted-foreground line-clamp-5 leading-relaxed text-pretty whitespace-pre-wrap">
          {report.description ?? t("report.no_description")}
        </p>
      </div>
      <ReportControls data={data} onDone={onDone} userId={userId} />
      <dl className="[&>dt]:text-muted-foreground grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-3">
        <dt>{t("details.reason")}</dt>
        <dd>
          <ReportReasonLabel code={report.reason} />
        </dd>
        <dt>{t("details.assignee")}</dt>
        <dd>
          <AssigneeField data={data} onDone={onDone} userId={userId} />
        </dd>
        <dt>{t("details.reporter")}</dt>
        <dd>
          {reporter ? (
            <Person link person={reporter} size={20} />
          ) : (
            t("report.deleted_user")
          )}
        </dd>
        <dt>{t("details.created")}</dt>
        <dd>
          <DateFormat date={report.createdAt} />
        </dd>
      </dl>
      {events.length > 0 && (
        <section className="flex flex-col gap-2 border-t pt-4">
          <h3 className="font-medium">{t("sections.activity")}</h3>
          <ol className="bg-muted/50 text-foreground divide-y rounded-lg px-3">
            {events
              .slice(-5)
              .reverse()
              .map(event => (
                <li className="flex flex-col gap-1 py-2.5" key={event.id}>
                  <span>
                    {event.actor?.name ?? t("timeline.someone")}{" "}
                    <EventText event={event} people={people} />
                  </span>
                  <span className="text-muted-foreground text-xs">
                    <DateFormat date={event.createdAt} />
                  </span>
                </li>
              ))}
          </ol>
        </section>
      )}
    </div>
  );
};
export default ReportPreview;
