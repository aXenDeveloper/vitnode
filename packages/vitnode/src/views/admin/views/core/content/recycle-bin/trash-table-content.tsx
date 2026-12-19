import {
  ArrowElbowDownRightIcon,
  HourglassMediumIcon,
  PlugsIcon,
  SpinnerGapIcon,
  TrashIcon,
  TreeStructureIcon,
  WarningIcon,
} from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import { useFormatter, useNow, useTranslations } from "use-intl";

import { DateFormat } from "@/components/date-format";
import { ContentDataTable } from "@/components/table/content";
import { Badge } from "@/components/ui/badge";
import { FEEDBACK_TONE_TEXT } from "@/components/ui/feedback-tone";
import { useApprovalLabels } from "@/views/moderation/modcp/approvals/approval-labels";

import type { ContentTrashTransport } from "./trash-actions";
import type {
  AdminContentTrashPage,
  AdminContentTrashRow,
  AdminContentTrashTypes,
} from "./trash-query";

import {
  ContentTrashBulkActions,
  ContentTrashRowActions,
} from "./trash-actions";
import { ContentTrashPriorState } from "./trash-labels";

const DAY_MS = 24 * 60 * 60 * 1000;

/** When it is purged, relative, with a warning tone in the last two days. */
const ExpiryLine = ({ row }: { row: AdminContentTrashRow }) => {
  const t = useTranslations("admin.content_trash");
  const format = useFormatter();
  const now = useNow();
  const expiresAt = new Date(row.expiresAt);
  const left = expiresAt.getTime() - now.getTime();

  if (row.purging) {
    return (
      <Badge variant="secondary">
        <SpinnerGapIcon aria-hidden weight="duotone" />
        {t("status.purging")}
      </Badge>
    );
  }

  return (
    <span className="flex flex-col gap-0.5">
      <span
        className={cn(
          "flex items-center gap-1.5 text-sm",
          left < 2 * DAY_MS
            ? [FEEDBACK_TONE_TEXT.warning, "font-medium"]
            : "text-muted-foreground",
        )}
        title={format.dateTime(expiresAt, {
          dateStyle: "medium",
          timeStyle: "short",
        })}
      >
        <HourglassMediumIcon aria-hidden className="size-4" weight="duotone" />
        {left <= 0
          ? t("expires.due")
          : t("expires.in", { when: format.relativeTime(expiresAt, now) })}
      </span>
      {row.purgeError ? (
        <Badge variant="destructive">
          <WarningIcon aria-hidden weight="duotone" />
          {t("status.failed", { count: row.purgeAttempts })}
        </Badge>
      ) : null}
    </span>
  );
};

/**
 * The Recycle Bin table: what was trashed, where it was filed, the state a
 * restore brings back, who moved it there and when it is purged - with
 * restore and purge per row and for a selection. Shared by the AdminCP and
 * the ModCP; the transport and permissions decide which actions exist.
 */
export const ContentTrashTableContent = ({
  canPurge,
  canRestore,
  data,
  transport,
  types,
}: {
  canPurge: boolean;
  canRestore: boolean;
  data: AdminContentTrashPage;
  transport: ContentTrashTransport;
  types: AdminContentTrashTypes["types"];
}) => {
  const t = useTranslations("admin.content_trash");
  const labels = useApprovalLabels();
  const typeLabel = (row: {
    contentTypeId: string;
    pluginId: string;
  }): string => labels.type(row);

  return (
    <ContentDataTable<AdminContentTrashRow>
      bulkActions={
        canRestore || canPurge ? (
          <ContentTrashBulkActions
            canPurge={canPurge}
            canRestore={canRestore}
            rows={data.edges}
            transport={transport}
          />
        ) : undefined
      }
      columns={[
        {
          accessorKey: "title",
          header: t("list.title"),
          cell: ({ row }) => (
            <div className="flex max-w-xs min-w-48 flex-col gap-1">
              <span className="text-foreground line-clamp-2 font-medium whitespace-normal">
                {row.title || t("purge.untitled")}
              </span>
              <span className="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                <span>{typeLabel(row)}</span>
                {row.parent ? (
                  <span className="flex items-center gap-1">
                    <ArrowElbowDownRightIcon
                      aria-hidden
                      className="size-3.5"
                      weight="duotone"
                    />
                    {t(row.parent.trashed ? "parent.trashed" : "parent.label", {
                      type: typeLabel({
                        contentTypeId: row.parent.contentTypeId,
                        pluginId: row.pluginId,
                      }).toLocaleLowerCase(),
                    })}
                  </span>
                ) : null}
                {row.installed ? null : (
                  <Badge variant="warning">
                    <PlugsIcon aria-hidden weight="duotone" />
                    {t("status.uninstalled")}
                  </Badge>
                )}
              </span>
            </div>
          ),
        },
        {
          accessorKey: "container",
          header: t("list.container"),
          cell: ({ row }) =>
            row.container ? (
              <span className="text-muted-foreground flex items-center gap-1.5">
                <TreeStructureIcon
                  aria-hidden
                  className="size-4 shrink-0"
                  weight="duotone"
                />
                <span className="truncate">
                  {row.container.name ?? `#${row.container.id}`}
                </span>
              </span>
            ) : (
              <span className="text-muted-foreground">-</span>
            ),
        },
        {
          accessorKey: "priorState",
          header: t("list.prior_state"),
          cell: ({ row }) => <ContentTrashPriorState state={row.priorState} />,
        },
        {
          accessorKey: "trashedAt",
          header: t("list.trashed_at"),
          cell: ({ row }) => (
            <span className="flex max-w-64 flex-col gap-0.5">
              <span className="flex min-w-0 items-center gap-1">
                <DateFormat date={row.trashedAt} />
                <span className="text-muted-foreground truncate text-sm">
                  {row.trashedBy
                    ? t("trashed_by", { name: row.trashedBy.name })
                    : t("unknown_actor")}
                </span>
              </span>
              {row.reason ? (
                <span className="text-muted-foreground truncate text-sm italic">
                  {row.reason}
                </span>
              ) : null}
              <ExpiryLine row={row} />
            </span>
          ),
        },
        {
          id: "actions",
          header: "",
          align: "right",
          className: "w-32",
          cell: ({ row }) => (
            <ContentTrashRowActions
              canPurge={canPurge}
              canRestore={canRestore}
              row={row}
              transport={transport}
              typeLabel={typeLabel(row)}
            />
          ),
        },
      ]}
      customNoResults={{
        description: t("noResults.description"),
        icon: <TrashIcon aria-hidden weight="duotone" />,
        title: t("noResults.title"),
      }}
      edges={data.edges}
      filters={[
        {
          id: "type",
          label: t("filters.type"),
          options: types.map(type => ({
            label: typeLabel(type),
            value: type.contentTypeId,
          })),
        },
        {
          id: "trashed",
          label: t("filters.trashed"),
          options: (["24h", "7d", "30d"] as const).map(window => ({
            label: t(`filters.windows.past_${window}`),
            value: window,
          })),
          single: { allLabel: t("filters.any_time") },
        },
        {
          id: "expires",
          label: t("filters.expires"),
          options: (["24h", "7d", "30d"] as const).map(window => ({
            label: t(`filters.windows.next_${window}`),
            value: window,
          })),
          single: { allLabel: t("filters.any_time") },
        },
        {
          id: "mine",
          label: t("filters.trashed_by"),
          options: [{ label: t("filters.mine"), value: "1" }],
          single: { allLabel: t("filters.anyone") },
        },
      ]}
      id="content-trash-table"
      order={{
        columns: ["trashedAt", "expiresAt"],
        defaultOrder: { column: "trashedAt", order: "desc" },
      }}
      pageInfo={data.pageInfo}
      search
      searchPlaceholder={t("searchPlaceholder")}
    />
  );
};
