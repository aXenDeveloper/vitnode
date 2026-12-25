import type { PluginRoutePageProps } from "@vitnode/core/routing";

import { MicrophoneIcon, ProhibitIcon } from "@phosphor-icons/react/ssr";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { ConfirmActionAlertDialog } from "@vitnode/core/components/confirm-action/confirm-action-alert-dialog";
import { DateFormat } from "@vitnode/core/components/date-format";
import { ContentDataTable } from "@vitnode/core/components/table/content";
import { DataTableNavigationProvider } from "@vitnode/core/components/table/navigation";
import { Badge } from "@vitnode/core/components/ui/badge";
import { Button } from "@vitnode/core/components/ui/button";
import { PageTitle } from "@vitnode/core/components/ui/page-title";
import { UserLabel } from "@vitnode/core/components/user-label";
import { useAdminPermission } from "@vitnode/core/tanstack/admin";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { Restriction } from "@/contract/admin";
import type { ChatPeople } from "@/contract/messages";

import { useChatsErrorText } from "@/client/error-text";
import { staffPermissions } from "@/staff-permissions";

import type { RestrictionsSearch } from "./restrictions-search";

import { AddRestriction } from "./add-restriction";
import {
  endRestriction,
  restrictionsQueryOptions,
  restrictionsRoot,
} from "./admin-api";
import {
  restrictionsParams,
  restrictionsSearchFrom,
  restrictionsSearchParams,
} from "./restrictions-search";

const Person = ({ id, people }: { id: null | number; people: ChatPeople }) => {
  const t = useTranslations("@vitnode/chats.admin.restrictions.table");
  const person = id === null ? undefined : people[id];

  return person ? (
    <UserLabel avatar avatarSize={24} user={person} />
  ) : (
    <span className="text-muted-foreground">{t("deleted")}</span>
  );
};

const EndRestriction = ({ id, name }: { id: number; name: string }) => {
  const t = useTranslations("@vitnode/chats.admin.restrictions");
  const errorText = useChatsErrorText();
  const queryClient = useQueryClient();

  return (
    <ConfirmActionAlertDialog
      description={t("lift_desc")}
      icon={<MicrophoneIcon aria-hidden weight="duotone" />}
      onSubmit={async ({ onClose }) => {
        try {
          await endRestriction(id);
          toast.success(t("lifted"), {
            description: t("lifted_desc", { name }),
          });
          onClose();
        } catch (error) {
          toast.error(t("lift_failed"), { description: errorText(error) });
        }
        await queryClient.invalidateQueries({ queryKey: restrictionsRoot() });
      }}
      submitVariant="default"
      textSubmit={t("lift")}
      title={t("lift_title", { name })}
    >
      <Button aria-label={t("lift_for", { name })} size="sm" variant="outline">
        <MicrophoneIcon aria-hidden="true" weight="duotone" />
        {t("lift")}
      </Button>
    </ConfirmActionAlertDialog>
  );
};

/** AdminCP → Chats → Restrictions: who is, or was, silenced in the global chat. */
export const RestrictionsScreen = ({
  navigate,
  search,
}: Pick<
  PluginRoutePageProps<undefined, RestrictionsSearch>,
  "navigate" | "search"
>) => {
  const t = useTranslations("@vitnode/chats.admin.restrictions");
  const { data } = useSuspenseQuery(
    restrictionsQueryOptions(restrictionsParams(search)),
  );
  const canManage = useAdminPermission(
    staffPermissions.admin.restrictions.canManage,
  );
  const navigation = React.useMemo(
    () => ({
      navigate: async (next: string) => {
        await navigate({
          resetScroll: false,
          search: restrictionsSearchFrom(next),
        });
      },
      searchParams: restrictionsSearchParams(search),
    }),
    [navigate, search],
  );

  return (
    <div className="flex flex-col gap-6 p-6">
      <PageTitle className="mb-0" desc={t("desc")} h1={t("title")}>
        {canManage ? <AddRestriction /> : null}
      </PageTitle>
      <DataTableNavigationProvider value={navigation}>
        <ContentDataTable<Restriction>
          columns={[
            {
              cell: ({ row }) => (
                <Person id={row.userId} people={data.people} />
              ),
              header: t("table.member"),
              id: "member",
            },
            {
              cell: ({ row }) => (
                <Badge variant={row.isActive ? "warning" : "secondary"}>
                  {t(row.isActive ? "status.active" : "status.ended")}
                </Badge>
              ),
              header: t("table.status"),
              id: "status",
            },
            {
              cell: ({ row }) => (
                <span className="block max-w-prose min-w-48 text-pretty whitespace-normal">
                  {row.reason}
                </span>
              ),
              header: t("table.reason"),
              id: "reason",
            },
            {
              cell: ({ row }) => (
                <Person id={row.actorId} people={data.people} />
              ),
              header: t("table.by"),
              id: "by",
            },
            {
              cell: ({ row }) => <DateFormat date={row.createdAt} />,
              header: t("table.created"),
              id: "created",
            },
            {
              cell: ({ row }) => (
                <DateFormat
                  date={row.revokedAt ?? row.expiresAt}
                  showFullDate
                />
              ),
              header: t("table.ends"),
              id: "ends",
            },
            ...(canManage
              ? [
                  {
                    cell: ({ row }: { row: Restriction }) =>
                      row.isActive ? (
                        <EndRestriction
                          id={row.id}
                          name={
                            data.people[row.userId]?.name ?? t("table.deleted")
                          }
                        />
                      ) : null,
                    header: null,
                    id: "actions",
                  },
                ]
              : []),
          ]}
          customNoResults={{
            description: t("empty_desc"),
            icon: <ProhibitIcon aria-hidden weight="duotone" />,
            title: t("empty"),
          }}
          edges={data.edges}
          filters={[
            {
              id: "active",
              label: t("table.status"),
              options: [{ label: t("status.active"), value: "true" }],
            },
          ]}
          id="chats-restrictions"
          order={{ defaultOrder: { column: "createdAt", order: "desc" } }}
          pageInfo={data.pageInfo}
        />
      </DataTableNavigationProvider>
    </div>
  );
};
