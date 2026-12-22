import { ArrowClockwiseIcon, UsersIcon } from "@phosphor-icons/react/ssr";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import React from "react";
import { useFormatter, useTranslations } from "use-intl";

import type { AdminIdentity } from "@/views/admin/views/core/shared/admin-scope";

import { ContentDataTable } from "@/components/table/content";
import { DataTableNavigationProvider } from "@/components/table/navigation";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";

import type {
  AdminPromotionHistoryItem,
  AdminPromotionRule,
} from "./role-promotions-api";

import { AdminMemberCell } from "../role-grants/admin-member-cell";
import { RoleGrantExpiry } from "../role-grants/role-grants-content";
import { PromotionMembersSkeleton } from "./promotion-members-skeleton";
import {
  adminPromotionHistoryQuery,
  PROMOTION_HISTORY_PAGE_SIZE,
} from "./role-promotions-api";

/** Everyone a rule applied to, newest first, a page at a time. */
const PromotionMembers = ({
  adminUserId,
  rule,
}: {
  adminUserId: AdminIdentity;
  rule: AdminPromotionRule;
}) => {
  const t = useTranslations("admin.role_automation.promotions.history");
  const format = useFormatter();
  // The page lives here, not in the URL: closing the dialog forgets it.
  const [search, setSearch] = React.useState("page=1");
  const searchParams = new URLSearchParams(search);
  const frameRef = React.useRef<HTMLDivElement>(null);
  const [minHeight, setMinHeight] = React.useState<number>();
  const query = useQuery({
    ...adminPromotionHistoryQuery({
      adminUserId,
      first: Number(searchParams.get("first") ?? PROMOTION_HISTORY_PAGE_SIZE),
      id: rule.id,
      page: Number(searchParams.get("page") ?? 1),
    }),
    placeholderData: keepPreviousData,
  });

  if (query.isPending) {
    return <PromotionMembersSkeleton count={rule.appliedCount} />;
  }
  if (!query.data) {
    return (
      <Empty role="alert">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <UsersIcon aria-hidden="true" weight="duotone" />
          </EmptyMedia>
          <EmptyTitle>{t("error")}</EmptyTitle>
          <EmptyDescription>{t("error_desc")}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button
            isLoading={query.isFetching}
            onClick={() => {
              void query.refetch();
            }}
            variant="outline"
          >
            <ArrowClockwiseIcon aria-hidden="true" />
            {t("retry")}
          </Button>
        </EmptyContent>
      </Empty>
    );
  }

  return (
    <div aria-busy={query.isFetching} ref={frameRef} style={{ minHeight }}>
      <DataTableNavigationProvider
        value={{
          navigate: nextSearch => {
            const isResize =
              new URLSearchParams(nextSearch).get("first") !==
              searchParams.get("first");
            // A shorter last page keeps the dialog's height, so the dialog
            // does not jump under the pointer.
            setMinHeight(isResize ? undefined : frameRef.current?.offsetHeight);
            setSearch(nextSearch);
          },
          searchParams,
        }}
      >
        <ContentDataTable<AdminPromotionHistoryItem & { id: number }>
          columns={[
            {
              id: "member",
              cell: ({ row }) => <AdminMemberCell user={row.user} />,
              header: t("columns.member"),
            },
            {
              id: "promoted",
              cell: ({ row }) => (
                <span className="text-muted-foreground tabular-nums">
                  {format.dateTime(new Date(row.appliedAt), {
                    dateStyle: "medium",
                  })}
                </span>
              ),
              header: t("columns.promoted"),
            },
            ...(rule.durationDays === null
              ? []
              : [
                  {
                    id: "ends",
                    cell: ({ row }: { row: AdminPromotionHistoryItem }) =>
                      row.endedAt ? (
                        <span className="text-muted-foreground tabular-nums">
                          {t("ended", {
                            date: format.dateTime(new Date(row.endedAt), {
                              dateStyle: "medium",
                            }),
                          })}
                        </span>
                      ) : (
                        <RoleGrantExpiry expiresAt={row.expiresAt} />
                      ),
                    header: t("columns.ends"),
                  },
                ]),
          ]}
          customNoResults={{
            description: t("empty_desc"),
            icon: <UsersIcon aria-hidden weight="duotone" />,
            title: t("empty_title"),
          }}
          edges={query.data.edges.map(item => ({ ...item, id: item.user.id }))}
          id="promotion-members-table"
          order={{ defaultOrder: { column: "appliedAt", order: "desc" } }}
          pageInfo={query.data.pageInfo}
        />
      </DataTableNavigationProvider>
    </div>
  );
};

export default PromotionMembers;
