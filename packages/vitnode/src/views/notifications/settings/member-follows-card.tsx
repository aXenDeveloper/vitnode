import type { FollowDelivery } from "@vitnode/api/lib/notifications/follow";

import {
  type InfiniteData,
  infiniteQueryOptions,
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { zodContentPublicPerson } from "@vitnode/api/content/public-person";
import { followDeliverySchema } from "@vitnode/api/lib/notifications/follow";
import { NOTIFICATION_EMAIL_MODES } from "@vitnode/api/lib/notifications/types";
import {
  ChevronDownIcon,
  RotateCwIcon,
  UserRoundMinusIcon,
  UsersIcon,
} from "lucide-react";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { z } from "zod";

import { Avatar } from "@/components/avatar";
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
  Frame,
  FrameDescription,
  FrameHeader,
  FramePanel,
  FrameTitle,
} from "@/components/ui/frame";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { UserFormat } from "@/components/user-format";
import { fetcher } from "@/tanstack/fetcher";
import { CONTENT_FOLLOW_QUERY_ROOT } from "@/tanstack/follow/query";
import { PROFILE_QUERY_ROOT } from "@/views/profile/profile-query";

const ownMemberFollowsSchema = z.object({
  availableDelivery: z.object({
    emailModes: z.array(z.enum(NOTIFICATION_EMAIL_MODES)),
    inApp: z.boolean(),
  }),
  edges: z.array(
    z.object({
      anonymous: z.boolean(),
      delivery: followDeliverySchema,
      followedAt: z.coerce.date(),
      user: zodContentPublicPerson,
    }),
  ),
  nextCursor: z.string().nullable(),
});

type OwnMemberFollowsPage = z.infer<typeof ownMemberFollowsSchema>;
type Edge = OwnMemberFollowsPage["edges"][number];

class MemberFollowsRequestError extends Error {
  constructor(status: number) {
    super(`Member follows request failed with ${status}.`);
    this.name = "MemberFollowsRequestError";
  }
}

const ownMemberFollowsQueryKey = (userId: number) =>
  ["vitnode", "own-member-follows", userId] as const;

const ownMemberFollowsQueryOptions = (userId: number) =>
  infiniteQueryOptions({
    getNextPageParam: (page: OwnMemberFollowsPage) =>
      page.nextCursor ?? undefined,
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) => {
      const response = await fetcher({
        plugin: "@vitnode/core",
        method: "get",
        module: "users",
        path: "/me/follows",
        args: { query: { cursor: pageParam } },
      });
      if (!response.ok) throw new MemberFollowsRequestError(response.status);

      return ownMemberFollowsSchema.parse(await response.json());
    },
    queryKey: ownMemberFollowsQueryKey(userId),
  });

type Action =
  | { delivery: FollowDelivery; edge: Edge; kind: "save" }
  | { edge: Edge; kind: "unfollow" };

const RowSkeleton = () => (
  <li
    aria-hidden="true"
    className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3.5"
  >
    <Skeleton className="size-9 shrink-0 rounded-full" />
    <Skeleton className="h-4 w-40" />
    <Skeleton className="ms-auto h-8 w-64 max-w-full" />
  </li>
);

const MemberRow = ({
  busy,
  edge,
  emailOffered,
  onAction,
}: {
  busy: boolean;
  edge: Edge;
  emailOffered: boolean;
  onAction: (action: Action) => void;
}) => {
  const t = useTranslations("core.auth.settings.notifications");
  const id = React.useId();
  const save = (delivery: FollowDelivery) => {
    onAction({ delivery, edge, kind: "save" });
  };

  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3.5">
      <div className="flex min-w-48 flex-1 items-center gap-3">
        <Avatar alt="" className="size-9" size={36} user={edge.user} />
        <UserFormat
          className="min-w-0 truncate text-sm font-medium"
          format
          link
          user={edge.user}
        />
      </div>
      <div className="ms-auto flex flex-wrap items-center gap-3">
        <label
          className="text-muted-foreground flex cursor-pointer items-center gap-2 text-sm"
          htmlFor={`${id}-in-app`}
        >
          <Switch
            checked={edge.delivery.inApp}
            disabled={busy}
            id={`${id}-in-app`}
            onCheckedChange={inApp => {
              save({ ...edge.delivery, inApp });
            }}
          />
          {t("member_follows.in_app")}
        </label>
        {emailOffered ? (
          <>
            <label className="sr-only" htmlFor={`${id}-email`}>
              {t("member_follows.email")}
            </label>
            <NativeSelect
              className="w-40 text-base pointer-fine:text-sm"
              disabled={busy}
              id={`${id}-email`}
              onChange={event => {
                const email = NOTIFICATION_EMAIL_MODES.find(
                  mode => mode === event.target.value,
                );
                if (email) save({ ...edge.delivery, email });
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
          </>
        ) : null}
        <Button
          disabled={busy}
          onClick={() => {
            onAction({ edge, kind: "unfollow" });
          }}
          size="sm"
          variant="outline"
        >
          <UserRoundMinusIcon aria-hidden="true" />
          {t("member_follows.unfollow")}
        </Button>
      </div>
    </li>
  );
};

/**
 * **Settings → Notifications → Members you follow**: every member the viewer
 * follows, newest first, with that follow's in-app and email delivery and an
 * Unfollow button. Each change saves at once.
 */
export const MemberFollowsCard = ({ userId }: { userId: number }) => {
  const t = useTranslations("core.auth.settings.notifications");
  const tErrors = useTranslations("core.global.errors");
  const queryClient = useQueryClient();
  const query = useInfiniteQuery(ownMemberFollowsQueryOptions(userId));
  const titleId = React.useId();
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
      queryClient.setQueryData<InfiniteData<OwnMemberFollowsPage>>(key, data =>
        data
          ? {
              ...data,
              pages: data.pages.map(page => ({
                ...page,
                edges: page.edges.map(edge =>
                  edge.user.id === action.edge.user.id
                    ? { ...edge, delivery: action.delivery }
                    : edge,
                ),
              })),
            }
          : data,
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
        queryClient.invalidateQueries({ queryKey: key }),
        // The profile and its Follow control show the same follow.
        queryClient.invalidateQueries({ queryKey: CONTENT_FOLLOW_QUERY_ROOT }),
        queryClient.invalidateQueries({ queryKey: PROFILE_QUERY_ROOT }),
      ]);
    },
  });

  const header = (
    <FrameHeader>
      {/* react-doctor-disable-next-line react-doctor/heading-has-content */}
      <FrameTitle id={titleId} render={<h2 />}>
        {t("member_follows.title")}
      </FrameTitle>
      <FrameDescription className="text-pretty">
        {t("member_follows.desc")}
      </FrameDescription>
    </FrameHeader>
  );

  if (query.isPending) {
    return (
      <Frame aria-busy="true" aria-labelledby={titleId} render={<section />}>
        {header}
        <FramePanel render={<ul />}>
          <li className="sr-only" role="status">
            {t("member_follows.title")}
          </li>
          {[0, 1, 2].map(index => (
            <RowSkeleton key={index} />
          ))}
        </FramePanel>
      </Frame>
    );
  }

  if (query.isError) {
    return (
      <Frame aria-labelledby={titleId} render={<section />}>
        {header}
        <FramePanel>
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
                <RotateCwIcon aria-hidden="true" />
                {tErrors("try_again")}
              </Button>
            </EmptyContent>
          </Empty>
        </FramePanel>
      </Frame>
    );
  }

  const edges = query.data.pages.flatMap(page => page.edges);
  const available = query.data.pages[0]?.availableDelivery;
  const emailOffered =
    available?.emailModes.some(mode => mode !== "none") ?? false;
  const pendingUserId = mutation.isPending
    ? mutation.variables.edge.user.id
    : null;

  return (
    <Frame aria-labelledby={titleId} render={<section />}>
      {header}
      {edges.length === 0 ? (
        <FramePanel>
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <UsersIcon aria-hidden="true" />
              </EmptyMedia>
              <EmptyTitle>{t("member_follows.empty_title")}</EmptyTitle>
              <EmptyDescription>
                {t("member_follows.empty_desc")}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        </FramePanel>
      ) : (
        <FramePanel render={<ul />}>
          {edges.map(edge => (
            <MemberRow
              busy={pendingUserId === edge.user.id}
              edge={edge}
              emailOffered={emailOffered}
              key={edge.user.id}
              onAction={action => {
                mutation.mutate(action);
              }}
            />
          ))}
        </FramePanel>
      )}
      {query.hasNextPage ? (
        <div className="flex justify-center p-4 pt-0">
          <Button
            isLoading={query.isFetchingNextPage}
            onClick={() => void query.fetchNextPage()}
            variant="outline"
          >
            <ChevronDownIcon aria-hidden="true" />
            {t("member_follows.load_more")}
          </Button>
        </div>
      ) : null}
    </Frame>
  );
};
