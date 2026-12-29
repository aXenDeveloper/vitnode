import {
  CheckCircleIcon,
  ClockIcon,
  WarningIcon,
} from "@phosphor-icons/react/ssr";
import { useTranslations } from "use-intl";

import { DateFormat } from "@/components/date-format";
import { ContentDataTable } from "@/components/table/content";
import { Badge } from "@/components/ui/badge";

import type { CronJobRow, CronPage } from "./cron-query";
import type { RunCron } from "./run-action/run-cron";

import { RunActionCronTable } from "./run-action/run-action";

type CronJobStatus = "on_schedule" | "overdue" | "waiting";

const jobStatus = (row: CronJobRow): CronJobStatus => {
  if (row.overdue) return "overdue";
  if (!row.lastRun) return "waiting";

  return "on_schedule";
};

const CronStatusBadge = ({ status }: { status: CronJobStatus }) => {
  const t = useTranslations("admin.advanced.cron.list.status");

  if (status === "on_schedule") {
    return (
      <Badge className="border-success/50" variant="success">
        <CheckCircleIcon aria-hidden weight="duotone" /> {t(status)}
      </Badge>
    );
  }

  if (status === "overdue") {
    return (
      <Badge className="border-warn/50" variant="warning">
        <WarningIcon aria-hidden weight="duotone" /> {t(status)}
      </Badge>
    );
  }

  return (
    <Badge variant="secondary">
      <ClockIcon aria-hidden weight="duotone" /> {t(status)}
    </Badge>
  );
};

export const CronTableContent = ({
  data,
  onRun,
}: {
  data: CronPage;
  onRun: RunCron;
}) => {
  const t = useTranslations("admin.advanced.cron");

  return (
    <ContentDataTable<CronJobRow>
      columns={[
        {
          accessorKey: "name",
          header: t("list.name"),
          cell: ({ row }) => (
            <div className="flex max-w-sm flex-col">
              <span className="truncate">{row.name}</span>
              <p
                className="text-muted-foreground line-clamp-2 text-sm whitespace-normal"
                title={row.description ?? undefined}
              >
                {row.description}
              </p>
            </div>
          ),
        },
        {
          accessorKey: "pluginId",
          header: t("list.plugin"),
          cell: ({ row }) => (
            <div className="flex flex-col">
              <span>{row.pluginId}</span>
              <span className="text-muted-foreground text-sm">
                {row.module}
              </span>
            </div>
          ),
        },
        {
          accessorKey: "nextRun",
          header: t("list.time.title"),
          cell: ({ row }) => (
            <div className="flex flex-col gap-1 text-sm">
              <span className="flex flex-wrap items-center gap-2">
                <code className="bg-muted rounded px-1.5 py-0.5 font-mono text-xs whitespace-nowrap">
                  {row.schedule}
                </code>
                <CronStatusBadge status={jobStatus(row)} />
              </span>
              <span className="text-muted-foreground tabular-nums">
                {t.rich("list.time.last", {
                  date: () =>
                    row.lastRun ? (
                      <DateFormat date={row.lastRun} />
                    ) : (
                      t("list.lastRun.never")
                    ),
                })}
                {" · "}
                {t.rich("list.time.next", {
                  date: () =>
                    row.nextRun ? (
                      <DateFormat date={row.nextRun} />
                    ) : (
                      t("list.nextRun.never")
                    ),
                })}
              </span>
            </div>
          ),
        },
        {
          id: "actions",
          header: "",
          align: "right",
          cell: ({ row }) => (
            <RunActionCronTable id={row.id} name={row.name} onRun={onRun} />
          ),
        },
      ]}
      edges={data.edges}
      id="cron-table"
      order={{
        columns: ["nextRun"],
        defaultOrder: {
          column: "nextRun",
          order: "asc",
        },
      }}
      pageInfo={data.pageInfo}
      search
      searchPlaceholder={t("list.search")}
    />
  );
};
