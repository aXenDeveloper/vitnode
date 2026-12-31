import type { ContentFeedback } from "@vitnode/api/content/feedback";

import { ArrowsClockwiseIcon } from "@phosphor-icons/react/ssr";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@vitnode/core/components/ui/button";
import { useSessionQuery } from "@vitnode/core/tanstack/auth";
import { FeedbackControls } from "@vitnode/core/tanstack/content/feedback";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import React from "react";
import { useLocale, useTranslations } from "use-intl";

import { manifest } from "@/manifest.gen";

export const TopicFeedback = ({
  id,
  canComment,
}: {
  id: number;
  canComment: boolean;
}) => {
  const session = useSessionQuery();
  const client = useQueryClient();
  const locale = useLocale();
  const t = useTranslations("@vitnode/forum.topics");
  const queryKey = [
    "forum-feedback",
    id,
    session.data?.user?.id ?? null,
  ] as const;
  const query = useQuery({
    queryKey,
    enabled: typeof window !== "undefined" && !session.isPending,
    queryFn: async () => {
      const result = await fetcher({
        plugin: manifest.id,
        module: "forum",
        method: "get",
        path: "/topics/{id}/feedback",
        args: { params: { id } },
      });
      if (result.status === 404) return null;
      if (result.status !== 200) throw new Error("Feedback unavailable.");
      return await result.json();
    },
  });
  const save = useMutation({
    mutationFn: async (body: ContentFeedback) => {
      const result = await fetcher({
        plugin: manifest.id,
        module: "forum",
        method: "put",
        path: "/topics/{id}/feedback",
        args: { params: { id }, body },
      });
      if (result.status !== 200) throw new Error("Saving feedback failed.");
      return await result.json();
    },
    onMutate: async () => {
      await client.cancelQueries({ queryKey });
      return { key: queryKey };
    },
    onSuccess: (summary, _body, context) => {
      if (context) client.setQueryData(context.key, summary);
    },
    onError: async () => {
      await client.invalidateQueries({ queryKey });
    },
  });
  if (query.isPending)
    return (
      <div className="bg-muted min-h-36 w-full animate-pulse rounded-xl" />
    );
  if (query.isError) {
    return (
      <Button
        variant="outline"
        isLoading={query.isFetching}
        onClick={() => void query.refetch()}
      >
        <ArrowsClockwiseIcon aria-hidden />
        {t("retryFeedback")}
      </Button>
    );
  }
  if (!query.data) return null;
  return (
    <div className="flex w-full min-w-0 flex-col gap-2">
      <FeedbackControls
        busy={save.isPending}
        summary={query.data}
        locale={locale}
        labels={{
          ratingTitle: t("ratingTitle"),
          voteTitle: t("voteTitle"),
          upvote: t("upvote"),
          downvote: t("downvote"),
          ratingsCount: t("ratingsCount"),
          noRatings: t("noRatings"),
          retryFeedback: t("retryFeedback"),
          errorFeedback: t("errorFeedback"),
          removeRating: t("removeRating"),
          removeVote: t("removeVote"),
          writeReview: t("writeReview"),
        }}
        onSave={body => save.mutate(body)}
      />
      {save.isError ? <p role="alert">{t("errorFeedback")}</p> : null}
      {canComment && query.data.rating !== null ? (
        <a
          href="#comments"
          className="text-sm underline-offset-4 hover:underline"
        >
          {t("writeReview")}
        </a>
      ) : null}
    </div>
  );
};
