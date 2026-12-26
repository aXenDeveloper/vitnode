import { ClockCounterClockwiseIcon } from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import { Alert, AlertDescription } from "@vitnode/core/components/ui/alert";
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
            <div className="text-muted-foreground text-xs">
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
      <p className="text-muted-foreground text-xs">{t("note")}</p>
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
      <div role="status" className="space-y-5 py-3">
        <span className="sr-only">{t("loading")}</span>
        {["first", "second"].map(row => (
          <div key={row} className="space-y-2">
            <Skeleton className="h-4 w-1/3" />
            <Skeleton className="h-5 w-3/4" />
            <Skeleton className="h-5 w-2/3" />
          </div>
        ))}
      </div>
    );
  return (
    <>
      {query.isError ? (
        <Alert role="alert" variant="warning">
          <AlertDescription>
            {t("failed")}{" "}
            <button
              type="button"
              className="underline"
              disabled={query.isFetching}
              onClick={() => void query.refetch()}
            >
              {t("retry")}
            </button>
          </AlertDescription>
        </Alert>
      ) : null}
      {query.data ? <TitleChanges changes={query.data} /> : null}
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
      className="vn-area-disclosure text-sm"
      onToggle={event => setOpen(event.currentTarget.open)}
    >
      <summary className="text-muted-foreground hover:text-foreground flex min-h-9 w-fit cursor-pointer list-none items-center gap-1.5 [&::-webkit-details-marker]:hidden">
        <ClockCounterClockwiseIcon aria-hidden className="size-4" />
        {t("label")}
      </summary>
      <div>
        <div className="bg-card h-60 overflow-y-auto rounded-xl border px-4 py-3">
          {open ? (
            <Changes topicId={topicId} updatedAt={updatedAt} userId={userId} />
          ) : null}
        </div>
      </div>
    </details>
  );
};
