import { useTranslations } from "use-intl";

import { DateFormat } from "@/components/date-format";
import { ContentDataTable } from "@/components/table/content";
import { PriorityIcon } from "@/components/ui/priority-icon";

import type { QueuePage, QueueTaskRow } from "./queue-query";

import { QueueStatusBadge } from "./badges/status-badge";
import { JobDetails } from "./job-details";
import { QUEUE_DEFAULT_STATUSES, QUEUE_STATUSES } from "./queue-query";

export const QueueTableContent = ({ data }: { data: QueuePage }) => {
  const t = useTranslations("admin.advanced.queue");

  return (
    <ContentDataTable<QueueTaskRow>
      columns={[
        {
          accessorKey: "name",
          header: t("list.name"),
          cell: ({ row }) => (
            <div className="flex max-w-sm flex-col">
              <span className="flex items-center gap-1.5">
                <PriorityIcon
                  label={`${t("list.priority")} ${row.priority}`}
                  priority={row.priority}
                />
                <span className="truncate">
                  #{row.id} · {row.name}
                </span>
              </span>
              <p className="text-muted-foreground truncate text-sm">
                {row.pluginId}
              </p>
            </div>
          ),
        },
        {
          accessorKey: "queue",
          header: t("list.queue"),
          cell: ({ row }) => (
            <span className="block max-w-48 min-w-20 wrap-anywhere">
              {row.queue}
            </span>
          ),
        },
        {
          accessorKey: "status",
          header: t("list.status"),
          cell: ({ row }) => (
            <div className="flex flex-col items-start gap-1">
              <QueueStatusBadge status={row.status} />
              {row.progress != null && (
                <progress
                  aria-label={t("list.progress")}
                  className="accent-primary w-24"
                  max={100}
                  value={row.progress}
                />
              )}
            </div>
          ),
        },
        {
          accessorKey: "attempts",
          header: t("list.attempts"),
          cell: ({ row }) => `${row.attempts}/${row.maxAttempts}`,
        },
        {
          accessorKey: "availableAt",
          header: t("list.availableAt"),
          cell: ({ row }) => <DateFormat date={row.availableAt} showFullDate />,
        },
        {
          accessorKey: "createdAt",
          header: t("list.createdAt"),
          cell: ({ row }) => <DateFormat date={row.createdAt} />,
        },
        {
          accessorKey: "lastError",
          header: t("list.lastError"),
          cell: ({ row }) =>
            row.lastError ? (
              <span className="text-destructive line-clamp-2 max-w-xs text-sm whitespace-normal">
                {row.lastError}
              </span>
            ) : (
              <span className="text-muted-foreground">—</span>
            ),
        },
      ]}
      edges={data.edges}
      expandable={{ render: row => <JobDetails row={row} /> }}
      filters={[
        {
          defaultValues: QUEUE_DEFAULT_STATUSES,
          id: "status",
          label: t("list.statusFilter"),
          options: QUEUE_STATUSES.map(status => ({
            value: status,
            label: t(`status.${status}`),
          })),
        },
      ]}
      id="queue-table"
      order={{
        columns: ["createdAt", "availableAt", "status"],
        defaultOrder: {
          column: "createdAt",
          order: "desc",
        },
      }}
      pageInfo={data.pageInfo}
      search
    />
  );
};
