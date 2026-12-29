import type { QueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";

import {
  ArrowLeftIcon,
  ArrowsClockwiseIcon,
  BookOpenIcon,
} from "@phosphor-icons/react/ssr";
import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { Alert } from "@vitnode/core/components/ui/alert";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  EmptyDescription,
} from "@vitnode/core/components/ui/empty";
import { Skeleton } from "@vitnode/core/components/ui/skeleton";
import { ensureAuthState, useSessionQuery } from "@vitnode/core/tanstack/auth";
import { HrefLink } from "@vitnode/core/tanstack/link";
import { useTranslations } from "use-intl";

import type { LearnerAction, LearnerState } from "@/contracts";

import { learn } from "@/client";

export const catalogHref = "/courses";
export const enrolledHref = "/courses/me/enrolled";
export const courseHref = (id: string | number) =>
  `/courses/${encodeURIComponent(id)}`;
export const itemHref = (id: string | number, item: string) =>
  `${courseHref(id)}/learn/${encodeURIComponent(item)}`;

const options = (viewer: string | number | null, read: LearnerAction) =>
  queryOptions({
    queryKey: ["@vitnode/course", viewer, read] as const,
    queryFn: async () => await learn(read),
    staleTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    // SSR cannot supply a browser monotonic clock sample.
    refetchOnMount: query =>
      !!query.state.data?.active?.deadline &&
      query.state.data.localDeadline === undefined,
    refetchOnReconnect: false,
  });

// Warm the request-scoped query only. Private data always follows the live session.
export const warm = async (client: QueryClient, read: LearnerAction) => {
  const { user } = await ensureAuthState(client);
  await client.query(options(user?.id ?? null, read)).catch(() => undefined);
  return undefined;
};

const accessLost = (error: Error) =>
  error.cause === 401 || error.cause === 403 || error.cause === 404;

export type Dispatch = (action: LearnerAction) => Promise<LearnerState>;

export const Screen = ({
  back,
  children,
  read,
}: {
  back?: { href: string; label: string };
  children: (props: {
    data: LearnerState;
    send: Dispatch;
    busy: boolean;
    member: boolean;
  }) => ReactNode;
  read: LearnerAction;
}) => {
  const t = useTranslations("@vitnode/course.learn");
  const session = useSessionQuery();
  const viewer = session.data?.user?.id ?? null;
  const client = useQueryClient();
  const config = options(viewer, read);
  const query = useQuery({ ...config, enabled: !session.isPending });
  const mutation = useMutation({
    mutationFn: learn,
    networkMode: "always",
    // A slow response can arrive after a sign-out or a route change. Keep the
    // originating key and never resurrect a cleared identity's private state.
    onMutate: () => config.queryKey,
    onSuccess: async (data, _action, origin) => {
      if (!origin) return;
      if (
        _action.type === "rate" ||
        _action.type === "enroll" ||
        _action.type === "complete"
      ) {
        await client.invalidateQueries({
          queryKey: ["@vitnode/course", viewer, { type: "catalog" }],
          refetchType: "none",
        });
      }
      await client.cancelQueries({ queryKey: origin, exact: true });
      if (client.getQueryState(origin)) client.setQueryData(origin, data);
    },
    onError: async (error, _action, origin) => {
      if (origin && accessLost(error)) {
        await client.invalidateQueries({ queryKey: origin, exact: true });
      }
    },
  });
  return (
    <div
      key={viewer ?? "guest"}
      className="container mx-auto flex max-w-5xl flex-col gap-6 px-4 py-8 wrap-anywhere md:py-12"
    >
      {back && (
        <HrefLink
          href={back.href}
          className="text-muted-foreground hover:text-foreground flex min-h-11 w-fit items-center gap-2 text-sm underline-offset-4 hover:underline"
          data-page-transition="back"
        >
          <ArrowLeftIcon aria-hidden className="size-4 rtl:rotate-180" />
          {back.label}
        </HrefLink>
      )}
      {query.isRefetchError && !accessLost(query.error) && (
        <Alert variant="warning">
          {t("refresh_error")}
          <Button
            variant="outline"
            isLoading={query.isFetching}
            disabled={mutation.isPending}
            onClick={() => void query.refetch()}
          >
            {t("retry")}
          </Button>
        </Alert>
      )}
      {query.isPending ? (
        <div aria-busy="true" className="flex flex-col gap-4">
          <Skeleton className="h-9 w-1/2" />
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-48 w-full" />
        </div>
      ) : query.isLoadingError || (query.isError && accessLost(query.error)) ? (
        <Empty className="border" role="alert">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <BookOpenIcon aria-hidden weight="duotone" />
            </EmptyMedia>
            <EmptyTitle>{t("load_error")}</EmptyTitle>
            <EmptyDescription>{t("load_details")}</EmptyDescription>
          </EmptyHeader>
          {query.error.cause !== 403 && (
            <EmptyContent>
              <Button
                isLoading={query.isFetching}
                onClick={() => void query.refetch()}
                variant="outline"
              >
                <ArrowsClockwiseIcon aria-hidden weight="duotone" />
                {t("retry")}
              </Button>
            </EmptyContent>
          )}
        </Empty>
      ) : (
        children({
          data: query.data,
          send: mutation.mutateAsync,
          busy: mutation.isPending,
          member: viewer !== null,
        })
      )}
    </div>
  );
};
