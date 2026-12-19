import { MegaphoneIcon, PlusIcon } from "@phosphor-icons/react/ssr";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { useLocale, useTranslations } from "use-intl";

import type { ColumnDef } from "@/components/table/data-table-content";

import { DateFormat } from "@/components/date-format";
import { ContentDataTable } from "@/components/table/content";
import { FiltersDataTable } from "@/components/table/filters";
import { useDataTableUrl } from "@/components/table/navigation";
import { withTableFilter } from "@/components/table/url-state";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { PageTitle } from "@/components/ui/page-title";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AnnouncementNotice } from "@/views/announcements/announcement-notice";

import type {
  ModcpAnnouncement,
  ModcpAnnouncementAccess,
  ModcpAnnouncementsFilter,
} from "./announcements-api";

import { Person } from "../modcp/report-tone";
import { useTargetLabel } from "../modcp/status-badge";
import { AnnouncementRowActions } from "./announcement-row-actions";
import { AnnouncementStatusBadge } from "./announcement-status-badge";
import { pickAnnouncementText } from "./announcement-text";
import {
  announcementAccessQueryOptions,
  announcementsListQueryOptions,
} from "./announcements-api";

const STATUS_TABS = [
  "all",
  "live",
  "scheduled",
  "paused",
  "draft",
  "expired",
  "archived",
] as const;

const StatusTabs = ({
  status,
}: {
  status: ModcpAnnouncementsFilter["status"];
}) => {
  const t = useTranslations("core.moderation.announcements");
  const { navigate, searchParams } = useDataTableUrl();

  return (
    <Tabs
      className="max-w-full overflow-x-auto"
      onValueChange={(value: ModcpAnnouncementsFilter["status"]) => {
        navigate(
          withTableFilter(searchParams, {
            id: "status",
            values: value === "all" ? [] : [value],
          }),
        );
      }}
      value={status}
    >
      <TabsList aria-label={t("list.status_label")}>
        {STATUS_TABS.map(value => (
          <TabsTrigger className="px-3" key={value} value={value}>
            {value === "all" ? t("list.all") : t(`statuses.${value}`)}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
};

/** The family names the placement summary and scope filter show. */
export const useFamilyLabel = (access: ModcpAnnouncementAccess | undefined) => {
  const label = useTargetLabel();

  return (family: string): string => {
    const entry = access?.families.find(item => item.id === family);

    return entry ? label(entry.label, entry.id) : family;
  };
};

/** "Site-wide", or the targets' names - a removed resource is said to be gone. */
export const PlacementSummary = ({
  announcement,
  className,
}: {
  announcement: Pick<ModcpAnnouncement, "placement" | "targets">;
  className?: string;
}) => {
  const t = useTranslations("core.moderation.announcements");
  if (announcement.placement === "site") {
    return <span className={className}>{t("placement.site")}</span>;
  }

  return (
    <span className={cn("flex flex-wrap gap-x-2 gap-y-0.5", className)}>
      {announcement.targets.map(target => (
        <span key={`${target.family}|${target.resourceId}`}>
          {target.label ?? t("placement.removed_target")}
          {target.includeDescendants
            ? ` ${t("placement.with_descendants")}`
            : ""}
        </span>
      ))}
    </span>
  );
};

const TitleCell = ({ row }: { row: ModcpAnnouncement }) => {
  const t = useTranslations("core.moderation.announcements");
  const locale = useLocale();
  const title = pickAnnouncementText(row.title, locale) || t("list.untitled");
  const body = pickAnnouncementText(row.body, locale);

  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <span className="text-foreground truncate font-medium">{title}</span>
      {body ? (
        <span className="text-muted-foreground truncate text-sm" title={body}>
          {body}
        </span>
      ) : null}
      <span className="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 pt-1 text-sm sm:hidden">
        <AnnouncementStatusBadge status={row.status} />
        <PlacementSummary announcement={row} />
      </span>
    </div>
  );
};

const WindowCell = ({ row }: { row: ModcpAnnouncement }) => {
  const t = useTranslations("core.moderation.announcements");

  return (
    <span className="text-muted-foreground flex flex-col text-sm whitespace-nowrap tabular-nums">
      <span>
        {row.startsAt ? (
          <DateFormat date={row.startsAt} showFullDate />
        ) : (
          t("list.on_publish")
        )}
      </span>
      <span>
        {row.endsAt ? (
          <>
            {"→ "}
            <DateFormat date={row.endsAt} showFullDate />
          </>
        ) : (
          t("list.no_end")
        )}
      </span>
    </span>
  );
};

const Expanded = ({ row }: { row: ModcpAnnouncement }) => {
  const t = useTranslations("core.moderation.announcements");
  const tPublic = useTranslations("core.announcements");
  const locale = useLocale();
  const ctaLabel = pickAnnouncementText(row.ctaLabel, locale);

  return (
    <div className="flex flex-col gap-4">
      {row.publisherValid ? null : (
        <Alert variant="warning">
          <AlertTitle>{t("list.publisher_lost_title")}</AlertTitle>
          <AlertDescription>{t("list.publisher_lost_desc")}</AlertDescription>
        </Alert>
      )}
      <section aria-label={t("editor.preview")} className="flex flex-col gap-2">
        <h3 className="text-muted-foreground text-xs font-medium">
          {t("editor.preview")}
        </h3>
        <AnnouncementNotice
          body={pickAnnouncementText(row.body, locale)}
          cta={
            row.ctaHref && ctaLabel
              ? { href: row.ctaHref, label: ctaLabel }
              : null
          }
          dismissLabel=""
          previewDismiss={row.dismissible}
          regionLabel={tPublic("region_label")}
          title={pickAnnouncementText(row.title, locale) || t("list.untitled")}
          tone={row.tone}
        />
      </section>
      <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
        <div className="flex flex-col gap-0.5">
          <dt className="text-muted-foreground text-xs">
            {t("list.placement")}
          </dt>
          <dd>
            <PlacementSummary announcement={row} />
          </dd>
        </div>
        <div className="flex flex-col gap-0.5">
          <dt className="text-muted-foreground text-xs">
            {t("editor.audience")}
          </dt>
          <dd>{t(`audience.${row.audience}`)}</dd>
        </div>
        <div className="flex flex-col gap-0.5">
          <dt className="text-muted-foreground text-xs">
            {t("editor.priority")}
          </dt>
          <dd className="tabular-nums">{row.priority}</dd>
        </div>
        <div className="flex flex-col gap-0.5">
          <dt className="text-muted-foreground text-xs">{t("list.editor")}</dt>
          <dd>{row.editor ? <Person person={row.editor} /> : "—"}</dd>
        </div>
      </dl>
      {row.permissions.reason && row.permissions.reason !== "archived" ? (
        <p className="text-muted-foreground text-sm leading-relaxed">
          {t(`unavailable.${row.permissions.reason}`)}
        </p>
      ) : null}
      <AnnouncementRowActions announcement={row} />
    </div>
  );
};

const ScopeFilter = () => {
  const t = useTranslations("core.moderation.announcements");
  const access = useQuery(announcementAccessQueryOptions());
  const familyLabel = useFamilyLabel(access.data);
  const families = (access.data?.families ?? []).filter(family => family.view);

  return (
    <FiltersDataTable
      filters={[
        {
          id: "scope",
          label: t("list.scope_filter"),
          options: [
            ...(access.data?.site.view
              ? [{ label: t("placement.site"), value: "site" }]
              : []),
            ...families.map(family => ({
              label: familyLabel(family.id),
              value: family.id,
            })),
          ],
          single: { allLabel: t("list.all_scopes") },
        },
      ]}
    />
  );
};

export const ModcpAnnouncementsContent = ({
  description,
  filter,
  title,
}: {
  description: string;
  filter: ModcpAnnouncementsFilter;
  title: string;
}) => {
  const t = useTranslations("core.moderation.announcements");
  const { data } = useSuspenseQuery(announcementsListQueryOptions(filter));
  const access = useQuery(announcementAccessQueryOptions());
  const { isPending } = useDataTableUrl();
  const canCreate =
    access.data?.site.manage === true ||
    (access.data?.families ?? []).some(family => family.manage);
  const totalPages = Math.max(1, Math.ceil(data.total / data.pageSize));

  const columns: ColumnDef<ModcpAnnouncement>[] = [
    {
      cell: ({ row }) => <TitleCell row={row} />,
      className: "w-full max-w-0 min-w-48",
      header: t("list.title_column"),
      id: "title",
    },
    {
      cell: ({ row }) => (
        <PlacementSummary
          announcement={row}
          className="text-muted-foreground text-sm"
        />
      ),
      className: "w-44 max-sm:hidden whitespace-normal",
      header: t("list.placement"),
      id: "placement",
    },
    {
      accessorKey: "status",
      cell: ({ row }) => <AnnouncementStatusBadge status={row.status} />,
      className: "w-28 max-sm:hidden",
      header: t("list.status"),
    },
    {
      cell: ({ row }) => <WindowCell row={row} />,
      className: "w-48 max-md:hidden",
      header: t("list.window"),
      id: "window",
    },
    {
      cell: ({ row }) =>
        row.author ? <Person person={row.author} /> : <span>—</span>,
      className: "w-40 max-lg:hidden whitespace-normal",
      header: t("list.author"),
      id: "author",
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageTitle className="mb-0" desc={description} h1={title} />
        {canCreate ? (
          <Button
            nativeButton={false}
            render={<Link to="/modcp/announcements/new" />}
          >
            <PlusIcon aria-hidden="true" weight="duotone" />
            {t("list.create")}
          </Button>
        ) : null}
      </div>
      <div
        aria-busy={isPending}
        className={cn(
          "motion-safe:transition-opacity",
          isPending && "opacity-60",
        )}
      >
        <ContentDataTable<ModcpAnnouncement>
          aria-label={title}
          columns={columns}
          customNoResults={{
            description: t("list.empty_desc"),
            icon: <MegaphoneIcon aria-hidden="true" weight="duotone" />,
            title: t("list.empty_title"),
          }}
          edges={data.items}
          expandable={{ render: row => <Expanded row={row} /> }}
          header={
            <div className="flex w-full flex-wrap items-center justify-between gap-3">
              <StatusTabs status={filter.status} />
              <ScopeFilter />
            </div>
          }
          id="modcp-announcements"
          order={{ defaultOrder: { column: "updatedAt", order: "desc" } }}
          pageInfo={{
            count: data.items.length,
            currentPage: data.page,
            endCursor: null,
            hasNextPage: data.page < totalPages,
            hasPreviousPage: data.page > 1,
            pageSize: data.pageSize,
            startCursor: null,
            totalCount: data.total,
            totalPages,
          }}
          search
          searchPlaceholder={t("list.search")}
        />
      </div>
    </div>
  );
};
