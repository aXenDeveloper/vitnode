import { EyeIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import { useLocale, useTranslations } from "use-intl";

import type { ColumnDef } from "@/components/table/data-table-content";

import { ContentDataTable } from "@/components/table/content";
import { Button } from "@/components/ui/button";
import { ADMIN_LEGAL_VERSION_STATUSES } from "@/tanstack/admin/legal/route-search";
import { formatLegalDay } from "@/views/legal/format";
import { LegalStatusBadge } from "@/views/legal/legal-status-badge";

import type {
  AdminLegalDocument,
  AdminLegalVersion,
} from "./legal-admin-query";
import type { LegalVersionsQuery } from "./legal-versions";

import { LegalEmailStatus } from "./legal-email-status";
import { selectLegalVersions } from "./legal-versions";

/**
 * Every announced version of one document in the AdminCP data table:
 * searchable by title or number, filtered by status, sorted by version or
 * effective date and paged, all kept in the URL. A row opens the version.
 */
export const LegalVersionsTable = ({
  document,
  onOpenVersion,
  query,
}: {
  document: AdminLegalDocument;
  onOpenVersion: (version: number) => void;
  query: LegalVersionsQuery;
}) => {
  const t = useTranslations("admin.system.legal");
  const tStatus = useTranslations("core.legal.status");
  const locale = useLocale();
  const { edges, pageInfo } = selectLegalVersions(document.versions, query);

  const columns: ColumnDef<AdminLegalVersion>[] = [
    {
      accessorKey: "version",
      header: t("columns.version"),
      className: "w-full max-w-0 min-w-56",
      cell: ({ row }) => (
        <span className="flex min-w-0 items-baseline gap-3">
          <span className="text-muted-foreground w-8 shrink-0 text-sm tabular-nums">
            v{row.version}
          </span>
          <span
            className={cn(
              "min-w-0 truncate",
              row.status === "archived"
                ? "text-muted-foreground"
                : "text-foreground font-medium",
            )}
            title={row.title}
          >
            {row.title}
          </span>
        </span>
      ),
    },
    {
      id: "status",
      header: t("columns.status"),
      cell: ({ row }) => <LegalStatusBadge status={row.status} />,
    },
    {
      accessorKey: "effectiveAt",
      header: t("columns.effective"),
      cell: ({ row }) => (
        <time className="whitespace-nowrap" dateTime={row.effectiveAt}>
          {formatLegalDay(row.effectiveAt, locale)}
        </time>
      ),
    },
    {
      id: "emails",
      header: t("columns.emails"),
      className: "min-w-44",
      cell: ({ row }) => <LegalEmailStatus version={row} />,
    },
    ...(document.kind === "terms"
      ? [
          {
            id: "acceptances",
            align: "right",
            header: t("columns.acceptances"),
            cell: ({ row }) =>
              row.action === "inform" ? (
                <span className="text-muted-foreground">
                  {t("table.not_required")}
                </span>
              ) : row.status === "upcoming" ? (
                <span className="text-muted-foreground">
                  {t("table.not_yet")}
                </span>
              ) : (
                <span className="tabular-nums">
                  {row.acceptances.toLocaleString(locale)}
                </span>
              ),
          } satisfies ColumnDef<AdminLegalVersion>,
        ]
      : []),
    {
      id: "actions",
      align: "right",
      header: <span className="sr-only">{t("columns.actions")}</span>,
      cell: ({ row }) => (
        <Button
          aria-label={t("view_version", { version: row.version })}
          onClick={() => {
            onOpenVersion(row.version);
          }}
          size="sm"
          variant="ghost"
        >
          <EyeIcon aria-hidden="true" weight="duotone" />
          {t("view")}
        </Button>
      ),
    },
  ];

  return (
    <ContentDataTable<AdminLegalVersion>
      columns={columns}
      customNoResults={
        document.versions.length === 0
          ? {
              illustration: "history",
              title: t("history_empty"),
              description: t("table.history_empty_desc"),
            }
          : {
              title: t("table.empty_title"),
              description: t("table.empty_desc"),
            }
      }
      edges={edges}
      filters={[
        {
          id: "status",
          label: t("columns.status"),
          options: ADMIN_LEGAL_VERSION_STATUSES.map(value => ({
            label: tStatus(value),
            value,
          })),
        },
      ]}
      id={`legal-versions-${document.kind}`}
      order={{
        columns: ["version", "effectiveAt"],
        defaultOrder: { column: "version", order: "desc" },
      }}
      pageInfo={pageInfo}
      rowOpens={row => {
        onOpenVersion(row.version);
      }}
      search
      searchPlaceholder={t("table.search")}
    />
  );
};
