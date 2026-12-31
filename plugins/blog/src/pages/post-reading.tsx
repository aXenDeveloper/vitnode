import type { ReadingChange } from "@vitnode/core/tanstack/content/reading";

import {
  ArrowsClockwiseIcon,
  PushPinIcon,
  StarIcon,
} from "@phosphor-icons/react/ssr";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@vitnode/core/components/ui/button";
import { useSessionQuery } from "@vitnode/core/tanstack/auth";
import { ReadingControls } from "@vitnode/core/tanstack/content/reading";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { HrefLink } from "@vitnode/core/tanstack/link";
import React from "react";
import { useLocale, useTranslations } from "use-intl";

import { manifest } from "@/manifest.gen";

import { blogPostHref } from "./blog-post-href";

export const useArticleReading = (ids: number[], scope: number) => {
  const locale = useLocale();
  const session = useSessionQuery();
  const userId = session.data?.user?.id ?? null;
  const query = useQuery({
    queryKey: ["blog-reading", userId, locale, scope, ids],
    enabled:
      typeof window !== "undefined" && ids.length > 0 && !session.isPending,
    queryFn: async () => {
      const result = await fetcher({
        plugin: manifest.id,
        module: "posts",
        method: "get",
        path: "/reading",
        args: { query: { ids: ids.join(","), locale, scope } },
      });
      if (result.status !== 200) throw new Error("Reading state unavailable.");
      return await result.json();
    },
    staleTime: 0,
    refetchInterval: result =>
      result.state.data?.promoted.some(row => row.expiresAt !== null)
        ? 60_000
        : false,
  });
  return { query, userId };
};

export const ReadingShelf = ({
  reading,
}: {
  reading: ReturnType<typeof useArticleReading>;
}) => {
  const t = useTranslations("@vitnode/blog.list");
  const posts = reading.query.data?.promoted.filter(
    row =>
      !reading.query.data?.items.some(item => item.id === row.id && item.muted),
  );
  if (!posts?.length) return null;
  return (
    <ul className="bg-card grid gap-3 rounded-xl border p-4">
      {posts.map(post => (
        <li
          key={`${post.kind}:${post.id}`}
          className="flex flex-wrap items-center gap-2"
        >
          <span className="text-muted-foreground inline-flex items-center gap-1 text-sm">
            {post.kind === "pin" ? (
              <PushPinIcon aria-hidden weight="duotone" />
            ) : (
              <StarIcon aria-hidden weight="duotone" />
            )}
            {post.kind === "pin" ? t("pinned") : t("featured")}
          </span>
          <HrefLink
            className="min-w-0 font-medium wrap-anywhere underline-offset-4 hover:underline"
            href={blogPostHref(post.slug)}
          >
            {post.title}
          </HrefLink>
        </li>
      ))}
    </ul>
  );
};

const bodyRect = () =>
  document.querySelector("[data-blog-reading]")?.getBoundingClientRect();

export const PostReading = ({
  id,
  categories,
}: {
  id: number;
  categories: { id: number; name: string }[];
}) => {
  const [scope, setScope] = React.useState(0);
  const { query, userId } = useArticleReading([id], scope);
  const client = useQueryClient();
  const locale = useLocale();
  const t = useTranslations("@vitnode/blog.post");
  const save = useMutation({
    mutationFn: async (action: ReadingChange) => {
      const result = await fetcher({
        plugin: manifest.id,
        method: "put",
        module: "posts",
        path: "/reading",
        args: { body: { id, locale, action } },
      });
      if (result.status !== 200)
        throw new Error("Reading state update failed.");
    },
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["blog-reading", userId] });
    },
  });
  const record = query.data?.items.find(row => row.id === id);
  const { mutate, isPending } = save;
  React.useEffect(() => {
    if (!userId || !query.data || isPending || record?.progress === 100) return;
    let timer: ReturnType<typeof setTimeout>;
    const onScroll = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const rect = bodyRect();
        if (!rect || rect.height <= 0 || rect.top >= 100 || rect.bottom < 0)
          return;
        const progress = Math.min(
          100,
          Math.round((100 * (window.innerHeight - rect.top)) / rect.height),
        );
        if (progress === 100 || progress - (record?.progress ?? 0) >= 5)
          mutate({ progress });
      }, 1200);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      clearTimeout(timer);
      window.removeEventListener("scroll", onScroll);
    };
  }, [userId, query.data, isPending, record?.progress, mutate]);
  if (!userId) return null;
  if (query.isError) {
    return (
      <Button
        variant="outline"
        isLoading={query.isFetching}
        onClick={() => void query.refetch()}
      >
        <ArrowsClockwiseIcon aria-hidden />
        {t("loadFailed")}
      </Button>
    );
  }
  if (!query.data)
    return <div className="bg-muted min-h-32 animate-pulse rounded-xl" />;
  const item = record;
  return (
    <>
      <ReadingControls
        active={query.data.promoted
          .filter(row => row.id === id)
          .map(row => row.kind)}
        busy={save.isPending}
        canPlace={query.data.canPlace}
        labels={{
          position: t("position"),
          savePosition: t("savePosition"),
          resume: t("resume"),
          markRead: t("markRead"),
          markUnread: t("markUnread"),
          mute: t("mute"),
          unmute: t("unmute"),
          pin: t("pin"),
          feature: t("feature"),
          removePin: t("removePin"),
          removeFeature: t("removeFeature"),
          allBlog: t("allBlog"),
          expires: t("expires"),
          noExpiry: t("noExpiry"),
          oneDay: t("oneDay"),
          oneWeek: t("oneWeek"),
          place: t("place"),
          saveFailed: t("saveFailed"),
          loadFailed: t("loadFailed"),
        }}
        muted={item?.muted ?? false}
        onResume={value => {
          const rect = bodyRect();
          if (rect)
            window.scrollBy({
              top: rect.top + (rect.height * value) / 100 - 100,
            });
        }}
        onSave={action => save.mutate(action)}
        onScope={setScope}
        position={() => {
          const rect = bodyRect();
          if (!rect || rect.height <= 0) return 0;
          return Math.max(
            0,
            Math.min(
              100,
              Math.round((100 * (window.innerHeight - rect.top)) / rect.height),
            ),
          );
        }}
        progress={item?.progress ?? 0}
        scope={scope}
        scopes={categories}
      />
      {save.isError ? <p role="alert">{t("saveFailed")}</p> : null}
    </>
  );
};
