import {
  ArrowClockwiseIcon,
  ClockCounterClockwiseIcon,
} from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import { Alert, AlertDescription } from "@vitnode/core/components/ui/alert";
import { Button } from "@vitnode/core/components/ui/button";
import { Card, CardContent } from "@vitnode/core/components/ui/card";
import {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyDescription,
  EmptyContent,
} from "@vitnode/core/components/ui/empty";
import { Skeleton } from "@vitnode/core/components/ui/skeleton";
import { useSessionQuery } from "@vitnode/core/tanstack/auth";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { useState } from "react";
import { useFormatter, useTranslations } from "use-intl";

import { manifest } from "@/manifest.gen";

export interface TitleChange {
  id: number;
  at: string;
  before: string;
  after: string;
  editor: string | null;
}

export const TitleChanges = ({ changes }: { changes: TitleChange[] }) => {
  const t = useTranslations("@vitnode/forum.topics.detail.title_history");
  const format = useFormatter();
  if (!changes.length) return <p>{t("empty")}</p>;
  return (
    <>
      <ol className="divide-y">
        {changes.map(change => (
          <li
            className="flex flex-col gap-1 py-3 wrap-anywhere"
            key={change.id}
          >
            <div className="text-muted-foreground text-sm">
              {change.editor ? (
                <>
                  <bdi>{change.editor}</bdi> ·{" "}
                </>
              ) : null}
              <time dateTime={change.at}>
                {format.dateTime(new Date(change.at), {
                  dateStyle: "medium",
                  timeStyle: "short",
                })}
              </time>
            </div>
            <del className="text-muted-foreground">{change.before}</del>
            <ins className="text-foreground font-medium no-underline">
              {change.after}
            </ins>
          </li>
        ))}
      </ol>
      <p className="text-muted-foreground text-sm">{t("note")}</p>
    </>
  );
};

const Changes = ({
  topicId,
  updatedAt,
  userId,
}: {
  topicId: number;
  updatedAt: string;
  userId: number;
}) => {
  const t = useTranslations("@vitnode/forum.topics.detail.title_history");
  const query = useQuery({
    queryKey: [manifest.id, "topic", "titles", topicId, userId, updatedAt],
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const res = await fetcher({
        plugin: manifest.id,
        method: "get",
        module: "forum",
        path: "/topics/{id}/titles",
        args: { params: { id: topicId } },
        options: { signal },
      });
      if (res.status !== 200) throw new Error("Could not read title history.");
      return (await res.json()).changes;
    },
  });
  if (query.isPending)
    return (
      <div role="status" className="flex flex-col gap-5">
        <span className="sr-only">{t("loading")}</span>
        {["first", "second"].map(row => (
          <div key={row} className="flex flex-col gap-2">
            <Skeleton className="h-4 w-1/3" />
            <Skeleton className="h-5 w-3/4" />
            <Skeleton className="h-5 w-2/3" />
          </div>
        ))}
      </div>
    );
  const retry = (
    <Button
      size="sm"
      type="button"
      variant="outline"
      isLoading={query.isFetching}
      onClick={() => void query.refetch()}
    >
      <ArrowClockwiseIcon aria-hidden />
      {t("retry")}
    </Button>
  );
  if (query.isLoadingError) {
    return (
      <Empty role="alert" className="p-3">
        <EmptyHeader>
          <ClockCounterClockwiseIcon
            aria-hidden
            weight="duotone"
            className="size-6"
          />
          <EmptyTitle>{t("load_error.title")}</EmptyTitle>
          <EmptyDescription>{t("load_error.desc")}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>{retry}</EmptyContent>
      </Empty>
    );
  }
  return (
    <>
      {query.isRefetchError ? (
        <Alert role="alert" variant="warning">
          <AlertDescription>
            {t("failed")} {retry}
          </AlertDescription>
        </Alert>
      ) : null}
      <TitleChanges changes={query.data} />
    </>
  );
};

export const TitleHistory = ({
  topicId,
  updatedAt,
}: {
  topicId: number;
  updatedAt: string;
}) => {
  const userId = useSessionQuery().data?.user?.id;
  const t = useTranslations("@vitnode/forum.topics.detail.title_history");
  const [open, setOpen] = useState(false);
  if (!userId) return null;
  return (
    <details
      className="vn-area-disclosure text-sm leading-relaxed"
      onToggle={event => setOpen(event.currentTarget.open)}
    >
      <summary className="text-muted-foreground hover:text-foreground flex min-h-9 w-fit cursor-pointer list-none items-center gap-1.5 pointer-coarse:min-h-11 [&::-webkit-details-marker]:hidden">
        <ClockCounterClockwiseIcon
          weight="duotone"
          aria-hidden
          className="size-4"
        />
        {t("label")}
      </summary>
      <div>
        <Card size="sm">
          <CardContent className="max-h-60 overflow-y-auto overscroll-contain">
            {open ? (
              <Changes
                topicId={topicId}
                updatedAt={updatedAt}
                userId={userId}
              />
            ) : null}
          </CardContent>
        </Card>
      </div>
    </details>
  );
};
