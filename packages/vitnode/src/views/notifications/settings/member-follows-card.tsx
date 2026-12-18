import type { FollowDelivery } from "@vitnode/api/lib/notifications/follow";

import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { NOTIFICATION_EMAIL_MODES } from "@vitnode/api/lib/notifications/types";
import { cn } from "cn";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { ColumnDef } from "@/components/table/data-table-content";

import { Avatar } from "@/components/avatar";
import { ContentDataTable } from "@/components/table/content";
import { DataTableSkeleton } from "@/components/table/data-table-content";
import { DataTableNavigationProvider } from "@/components/table/navigation";
import { readTablePage, readTablePageSize } from "@/components/table/url-state";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { UserFormat } from "@/components/user-format";
import { ArrowClockwiseIcon } from "@/icons/arrow-clockwise";
import { UserMinusIcon } from "@/icons/user-minus";
import { UsersIcon } from "@/icons/users";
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

import type {
  OwnMemberFollow,
  OwnMemberFollowsPage,
} from "./member-follows-query";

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
  const t = useTranslations("core.auth.settings.notifications");

  return (
    <NativeSelect
      aria-label={`${t("member_follows.email")}: ${edge.user.name}`}
      className="w-40 text-base pointer-fine:text-sm"
      disabled={busy}
      id={id}
      onChange={event => {
        const email = NOTIFICATION_EMAIL_MODES.find(
          mode => mode === event.target.value,
        );
        if (email) {
          onAction({
            delivery: { ...edge.delivery, email },
            edge,
            kind: "save",
          });
        }
      }}
      size="sm"
      value={edge.delivery.email}
    >
      {NOTIFICATION_EMAIL_MODES.map(mode => (
        <NativeSelectOption key={mode} value={mode}>
          {t(`email_modes.${mode}`)}
        </NativeSelectOption>
      ))}
    </NativeSelect>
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

/**
 * **Settings → Notifications → Members you follow**: every member the viewer
 * follows, newest first and a page at a time, with that follow's in-app and
 * email delivery and an Unfollow button. Each change saves at once.
 */
export const MemberFollowsCard = ({ userId }: { userId: number }) => {
  const t = useTranslations("core.auth.settings.notifications");
  const tErrors = useTranslations("core.global.errors");
  const queryClient = useQueryClient();
  const table = React.useRef<HTMLDivElement>(null);
  // This list can appear under any settings URL. Keep its controls local.
  const [searchParams, setSearchParams] = React.useState(
    () => new URLSearchParams({ first: String(MEMBER_FOLLOWS_PAGE_SIZES[0]) }),
  );
  const query = useQuery({
    ...ownMemberFollowsQueryOptions({
      page: readTablePage(searchParams),
      pageSize: readTablePageSize(searchParams),
      userId,
    }),
    placeholderData: keepPreviousData,
  });
  const key = ownMemberFollowsQueryKey(userId);

  const mutation = useMutation({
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

  if (query.isError) {
    return (
      <SettingsGroup {...group} list={false}>
        <Empty role="alert">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <UsersIcon aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>{t("member_follows.load_error.title")}</EmptyTitle>
            <EmptyDescription>
              {t("member_follows.load_error.desc")}
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button
              isLoading={query.isFetching}
              onClick={() => void query.refetch()}
              variant="outline"
            >
              <ArrowClockwiseIcon aria-hidden="true" />
              {tErrors("try_again")}
            </Button>
          </EmptyContent>
        </Empty>
      </SettingsGroup>
    );
  }

  const { availableDelivery, edges, pageInfo } = query.data;
  if (edges.length === 0) {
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

  const emailOffered = availableDelivery.emailModes.some(
    mode => mode !== "none",
  );
  const pendingUserId = mutation.isPending
    ? mutation.variables.edge.user.id
    : null;
  const controlProps = (edge: OwnMemberFollow): FollowControlProps => ({
    busy: pendingUserId === edge.user.id,
    edge,
    onAction: action => {
      mutation.mutate(action);
    },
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
          disabled={pendingUserId === row.user.id}
          onClick={() => {
            mutation.mutate({ edge: row, kind: "unfollow" });
          }}
          size="sm"
          variant="outline"
        >
          <UserMinusIcon aria-hidden="true" />
          {t("member_follows.unfollow")}
        </Button>
      ),
    },
  ];

  return (
    <SettingsGroup {...group} aria-busy={query.isFetching} list={false}>
      <DataTableNavigationProvider
        value={{
          navigate: next => {
            // A shorter last page would leave the next settings section in view.
            const element = table.current;
            if (element && element.getBoundingClientRect().top < 0) {
              element.scrollIntoView({ block: "start", behavior: "instant" });
            }
            setSearchParams(new URLSearchParams(next));
          },
          searchParams,
        }}
      >
        <div
          className="-mx-4 scroll-mt-32 sm:-mx-5 md:scroll-mt-20"
          ref={table}
        >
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
        </div>
      </DataTableNavigationProvider>
    </SettingsGroup>
  );
};
