import type { FollowDelivery } from "@vitnode/api/lib/notifications/follow";

import {
  ArrowClockwiseIcon,
  UserMinusIcon,
  UsersIcon,
} from "@phosphor-icons/react/ssr";
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { cn } from "cn";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { ColumnDef } from "@/components/table/data-table-content";

import { Avatar } from "@/components/avatar";
import { ContentDataTable } from "@/components/table/content";
import { DataTableSkeleton } from "@/components/table/data-table-content";
import {
  readTablePage,
  readTablePageSize,
  withTablePageNumber,
} from "@/components/table/url-state";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { UserFormat } from "@/components/user-format";
import { fetcher } from "@/tanstack/fetcher";
import {
  ownMemberFollowsQueryKey,
  refreshMemberFollows,
} from "@/tanstack/follow/member-query";
import { CONTENT_FOLLOW_QUERY_ROOT } from "@/tanstack/follow/query";
import {
  SETTINGS_ROW,
  SettingsGroup,
} from "@/views/auth/settings/settings-group";
import { SettingsTable } from "@/views/auth/settings/settings-table";
import { LoadErrorEmpty } from "@/views/error/load-error";

import type {
  OwnMemberFollow,
  OwnMemberFollowsPage,
} from "./member-follows-query";

import { EmailModeSelect } from "./email-mode-select";
import {
  MEMBER_FOLLOWS_PAGE_SIZES,
  MemberFollowsRequestError,
  ownMemberFollowsQueryOptions,
} from "./member-follows-query";

type Action =
  | { delivery: FollowDelivery; edge: OwnMemberFollow; kind: "save" }
  | { edge: OwnMemberFollow; kind: "unfollow" };

type MemberFollowRow = OwnMemberFollow & { id: number };

interface FollowControlProps {
  busy: boolean;
  edge: OwnMemberFollow;
  onAction: (action: Action) => void;
}

const InAppSwitch = ({
  busy,
  edge,
  id,
  onAction,
}: FollowControlProps & { id?: string }) => {
  const t = useTranslations("core.auth.settings.notifications.member_follows");

  return (
    <Switch
      aria-label={`${t("in_app")}: ${edge.user.name}`}
      checked={edge.delivery.inApp}
      disabled={busy}
      id={id}
      onCheckedChange={inApp => {
        onAction({ delivery: { ...edge.delivery, inApp }, edge, kind: "save" });
      }}
    />
  );
};

const EmailSelect = ({
  busy,
  edge,
  id,
  onAction,
}: FollowControlProps & { id?: string }) => {
  const t = useTranslations("core.auth.settings.notifications.member_follows");

  return (
    <EmailModeSelect
      aria-label={`${t("email")}: ${edge.user.name}`}
      disabled={busy}
      id={id}
      onSelect={email => {
        onAction({ delivery: { ...edge.delivery, email }, edge, kind: "save" });
      }}
      value={edge.delivery.email}
    />
  );
};

/** The delivery columns, stacked under the name where the table is too narrow for them. */
const NarrowDelivery = ({
  emailOffered,
  ...props
}: FollowControlProps & { emailOffered: boolean }) => {
  const t = useTranslations("core.auth.settings.notifications.member_follows");
  const id = React.useId();
  const row = "flex min-h-8 items-center justify-between gap-3";

  return (
    <div className="text-muted-foreground flex flex-col gap-2 @2xl:hidden">
      <div className={row}>
        <label htmlFor={`${id}-in-app`}>{t("in_app")}</label>
        <InAppSwitch {...props} id={`${id}-in-app`} />
      </div>
      {emailOffered ? (
        <div className={row}>
          <label htmlFor={`${id}-email`}>{t("email")}</label>
          <EmailSelect {...props} id={`${id}-email`} />
        </div>
      ) : null}
    </div>
  );
};

const useMemberFollowsPage = (userId: number) => {
  // This list can appear under any settings URL. Keep its controls local.
  const [searchParams, setSearchParams] = React.useState(
    () => new URLSearchParams({ first: String(MEMBER_FOLLOWS_PAGE_SIZES[0]) }),
  );
  const page = readTablePage(searchParams);
  const query = useQuery({
    ...ownMemberFollowsQueryOptions({
      page,
      pageSize: readTablePageSize(searchParams),
      userId,
    }),
    placeholderData: keepPreviousData,
  });

  // Removing the final member on a later page can leave the pager out of range.
  if (
    query.isSuccess &&
    !query.isPlaceholderData &&
    query.data.edges.length === 0 &&
    page > Math.max(1, query.data.pageInfo.totalPages)
  ) {
    setSearchParams(
      new URLSearchParams(
        withTablePageNumber(searchParams, query.data.pageInfo.totalPages),
      ),
    );
  }

  return { query, searchParams, setSearchParams };
};

const useMemberFollowMutation = (userId: number) => {
  const t = useTranslations("core.auth.settings.notifications");
  const tErrors = useTranslations("core.global.errors");
  const queryClient = useQueryClient();
  const key = ownMemberFollowsQueryKey(userId);

  return useMutation({
    mutationFn: async (action: Action) => {
      const params = { userId: action.edge.user.id };
      const response =
        action.kind === "save"
          ? await fetcher({
              plugin: "@vitnode/core",
              method: "put",
              module: "users",
              path: "/{userId}/follow",
              args: { params, body: { delivery: action.delivery } },
            })
          : await fetcher({
              plugin: "@vitnode/core",
              method: "delete",
              module: "users",
              path: "/{userId}/follow",
              args: { params },
            });
      if (!response.ok) throw new MemberFollowsRequestError(response.status);
    },
    // Shows a delivery change at once; a failure refetches the saved one.
    onMutate: action => {
      if (action.kind !== "save") return;
      queryClient.setQueriesData<OwnMemberFollowsPage>(
        { queryKey: key },
        data =>
          data && {
            ...data,
            edges: data.edges.map(edge =>
              edge.user.id === action.edge.user.id
                ? { ...edge, delivery: action.delivery }
                : edge,
            ),
          },
      );
    },
    onError: async () => {
      toast.error(tErrors("title"), {
        description: tErrors("internal_server_error"),
      });
      await queryClient.invalidateQueries({ queryKey: key });
    },
    onSuccess: async (_, action) => {
      const name = action.edge.user.name;
      toast.success(
        action.kind === "save" ? t("saved") : t("member_follows.unfollowed"),
        {
          description:
            action.kind === "save"
              ? t("member_follows.saved_desc", { name })
              : t("member_follows.unfollowed_desc", { name }),
        },
      );
      await Promise.all([
        refreshMemberFollows(queryClient),
        // The Follow control on the member's profile shows the same follow.
        queryClient.invalidateQueries({ queryKey: CONTENT_FOLLOW_QUERY_ROOT }),
      ]);
    },
  });
};

const MemberFollowsTable = ({
  data,
  onAction,
  pending,
}: {
  data: OwnMemberFollowsPage;
  onAction: (action: Action) => void;
  pending?: Action;
}) => {
  const t = useTranslations("core.auth.settings.notifications");
  const { availableDelivery, edges, pageInfo } = data;
  const emailOffered = availableDelivery.emailModes.some(
    mode => mode !== "none",
  );
  const pendingUserId = pending?.edge.user.id;
  const controlProps = (edge: OwnMemberFollow): FollowControlProps => ({
    busy: pendingUserId === edge.user.id,
    edge,
    onAction,
  });

  const columns: ColumnDef<MemberFollowRow>[] = [
    {
      id: "member",
      header: t("member_follows.member"),
      className: "w-full whitespace-normal",
      cell: ({ row }) => (
        <div className="flex flex-col gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <Avatar alt="" className="size-9" size={36} user={row.user} />
            <UserFormat
              className="min-w-0 font-medium wrap-anywhere"
              format
              link
              user={row.user}
            />
          </div>
          <NarrowDelivery {...controlProps(row)} emailOffered={emailOffered} />
        </div>
      ),
    },
    {
      id: "in-app",
      header: t("member_follows.in_app"),
      className: "hidden @2xl:table-cell",
      cell: ({ row }) => <InAppSwitch {...controlProps(row)} />,
    },
    ...(emailOffered
      ? [
          {
            id: "email",
            header: t("member_follows.email"),
            className: "hidden @2xl:table-cell",
            cell: ({ row }: { row: MemberFollowRow }) => (
              <EmailSelect {...controlProps(row)} />
            ),
          },
        ]
      : []),
    {
      id: "actions",
      align: "right",
      className: "align-top @2xl:align-middle",
      header: <span className="sr-only">{t("member_follows.unfollow")}</span>,
      cell: ({ row }) => (
        <Button
          aria-description={row.user.name}
          disabled={pendingUserId === row.user.id}
          isLoading={
            pendingUserId === row.user.id && pending?.kind === "unfollow"
          }
          onClick={() => {
            onAction({ edge: row, kind: "unfollow" });
          }}
          size="sm"
          variant="outline"
        >
          <UserMinusIcon aria-hidden="true" weight="duotone" />
          {t("member_follows.unfollow")}
        </Button>
      ),
    },
  ];

  return (
    <ContentDataTable
      aria-label={t("member_follows.title")}
      columns={columns}
      edges={edges.map(edge => ({ ...edge, id: edge.user.id }))}
      id="member-follows-table"
      order={{ defaultOrder: { column: "followedAt", order: "desc" } }}
      pageInfo={
        pageInfo.totalCount > MEMBER_FOLLOWS_PAGE_SIZES[0]
          ? pageInfo
          : undefined
      }
      pageSizeOptions={MEMBER_FOLLOWS_PAGE_SIZES}
    />
  );
};

/**
 * **Settings → Notifications → Members you follow**: every member the viewer
 * follows, newest first and a page at a time, with that follow's in-app and
 * email delivery and an Unfollow button. Each change saves at once.
 */
export const MemberFollowsCard = ({ userId }: { userId: number }) => {
  const t = useTranslations("core.auth.settings.notifications");
  const tErrors = useTranslations("core.global.errors");
  const { query, searchParams, setSearchParams } = useMemberFollowsPage(userId);
  const mutation = useMemberFollowMutation(userId);

  const group = {
    description: t("member_follows.desc"),
    section: "followed-members",
    title: t("member_follows.title"),
  };

  if (query.isPending) {
    return (
      <SettingsGroup aria-busy="true" {...group} list={false}>
        <span className="sr-only" role="status">
          {t("member_follows.title")}
        </span>
        <div aria-hidden="true" className="-mx-4 sm:-mx-5">
          <DataTableSkeleton columns={4} rows={MEMBER_FOLLOWS_PAGE_SIZES[0]} />
        </div>
      </SettingsGroup>
    );
  }

  const forbidden =
    query.error instanceof MemberFollowsRequestError &&
    query.error.status === 403;
  if (!query.data || forbidden || (query.isError && !query.data.edges.length)) {
    return (
      <SettingsGroup {...group} list={false}>
        <LoadErrorEmpty
          description={
            forbidden
              ? tErrors("403.desc")
              : t("member_follows.load_error.desc")
          }
          icon={<UsersIcon aria-hidden="true" weight="duotone" />}
          retry={
            forbidden
              ? undefined
              : {
                  isLoading: query.isFetching,
                  label: tErrors("try_again"),
                  onClick: () => void query.refetch(),
                }
          }
          title={t("member_follows.load_error.title")}
        />
      </SettingsGroup>
    );
  }

  if (query.data.edges.length === 0) {
    return (
      <SettingsGroup {...group}>
        <li className={cn(SETTINGS_ROW, "flex-col items-start gap-1")}>
          <p className="text-sm font-medium">
            {t("member_follows.empty_title")}
          </p>
          <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
            {t("member_follows.empty_desc")}
          </p>
        </li>
      </SettingsGroup>
    );
  }

  return (
    <SettingsGroup {...group} aria-busy={query.isFetching} list={false}>
      {query.isRefetchError ? (
        <Alert variant="warning">
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
            {t("member_follows.load_error.title")}
            <Button
              isLoading={query.isFetching}
              onClick={() => void query.refetch()}
              size="sm"
              variant="outline"
            >
              <ArrowClockwiseIcon aria-hidden="true" />
              {tErrors("try_again")}
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}
      <SettingsTable
        onSearchParamsChange={setSearchParams}
        searchParams={searchParams}
      >
        <MemberFollowsTable
          data={query.data}
          onAction={mutation.mutate}
          pending={mutation.isPending ? mutation.variables : undefined}
        />
      </SettingsTable>
    </SettingsGroup>
  );
};
