import { EyeIcon } from "@phosphor-icons/react/ssr";
import { queryOptions, useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import React from "react";
import { useLocale, useTranslations } from "use-intl";

import { useCachedSessionUser } from "@/components/tiptap/use-cached-session-user";
import { ShortNumber } from "@/components/ui/short-number";
import { OPERATIONAL_STALE_TIME } from "@/lib/query-freshness";
import { fetcher } from "@/tanstack/fetcher";

import { RouteMessages } from "../i18n/route-messages";
import { rememberRecent } from "./recent";

/** The translation namespaces {@link ContentViewCount} renders. */
export const CONTENT_VIEWS_NAMESPACES = ["core.views"] as const;

const CONTENT_VIEWS_QUERY_ROOT = ["@vitnode/core", "content-views"] as const;

/**
 * Counts one view of a record and answers its view count, or `null` when the
 * request failed. Repeats from the same reader within 30 minutes, bots and
 * records the reader may not read are not counted; the count still comes back.
 * Universal, but meant for the browser: a server render would count the
 * server.
 */
export const recordContentView = async ({
  contentTypeId,
  itemId,
  locale,
}: {
  contentTypeId: string;
  itemId: number | string;
  /**
   * The locale the page shows the record in. A localized record is readable,
   * and so counted, when this translation is published.
   */
  locale?: string;
}): Promise<null | { counted: boolean; viewCount: number }> => {
  try {
    const res = await fetcher({
      plugin: "@vitnode/core",
      method: "post",
      module: "content",
      path: "/views",
      args: { body: { contentTypeId, itemId, locale } },
    });
    if (!res.ok) return null;

    return await res.json();
  } catch {
    return null;
  }
};

/**
 * Reports one view of a record when the page shows it, and answers its view
 * count: the live count once the server answered, `initial` until then. Fires
 * once per record in the browser, never during a server render; pass `id:
 * null` to skip, for a hidden record or one not loaded yet. Failures are
 * ignored. The content type needs `views: true`. Sends the page's locale, so
 * a localized record counts in the translation the reader opened.
 *
 * The same request ranks the record in search, so a page that uses this hook
 * does not also need `useRecordView`.
 *
 * @example
 * ```tsx
 * import { ContentViewCount, useContentView } from "@vitnode/core/tanstack/content";
 *
 * const viewCount = useContentView({
 *   contentTypeId: topicContentType.id,
 *   id: topic.id,
 *   initial: topic.viewCount,
 * });
 *
 * {viewCount === undefined ? null : <ContentViewCount value={viewCount} />}
 * ```
 */
export const useContentView = ({
  contentTypeId,
  id,
  initial,
}: {
  contentTypeId: string;
  id: null | number | string;
  /** A count the server already rendered, shown until the live one is in. */
  initial?: number;
}): number | undefined => {
  const locale = useLocale();
  const reader = useCachedSessionUser(user => String(user?.id ?? "guest"));
  const key = id === null ? null : `${contentTypeId}:${id}`;
  const [live, setLive] = React.useState<{ key: string; value: number }>();

  React.useEffect(() => {
    if (id === null || key === null) return;
    let isCurrent = true;

    void recordContentView({ contentTypeId, itemId: id, locale }).then(
      result => {
        if (isCurrent && result) {
          setLive({ key, value: result.viewCount });
          rememberRecent(reader, {
            itemType: contentTypeId,
            itemId: String(id),
          });
        }
      },
    );

    return () => {
      isCurrent = false;
    };
  }, [contentTypeId, id, key, locale, reader]);

  return live !== undefined && live.key === key ? live.value : initial;
};

/**
 * View counts of up to 100 records of one content type with `views`, keyed by
 * id as a string; records the reader may not read in `locale` are missing.
 * For lists that render server-side without counts and fill them in after
 * hydration.
 */
export const contentViewCountsQueryOptions = ({
  contentTypeId,
  ids,
  locale,
}: {
  contentTypeId: string;
  ids: readonly (number | string)[];
  /** The locale the list shows the records in. */
  locale?: string;
}) => {
  const unique = [...new Set(ids.map(String))].slice(0, 100);

  return queryOptions({
    enabled: unique.length > 0,
    queryFn: async ({ signal }): Promise<Map<string, number>> => {
      const res = await fetcher({
        plugin: "@vitnode/core",
        method: "get",
        module: "content",
        path: "/views",
        args: { query: { contentTypeId, ids: unique.join(","), locale } },
        options: { signal },
      });
      if (!res.ok) throw new Error("Loading the view counts failed.");
      const { items } = await res.json();

      return new Map(items.map(item => [item.id, item.viewCount]));
    },
    queryKey: [
      ...CONTENT_VIEWS_QUERY_ROOT,
      contentTypeId,
      locale,
      unique,
    ] as const,
    staleTime: OPERATIONAL_STALE_TIME,
  });
};

/**
 * View counts of a list of records, loaded in the browser after hydration so
 * the server render stays shared, in the page's locale. `undefined` until
 * they are in, or when they failed: a list shows no count rather than a wrong
 * one.
 *
 * @example
 * ```tsx
 * import { useContentViewCounts } from "@vitnode/core/tanstack/content";
 *
 * const viewCounts = useContentViewCounts({
 *   contentTypeId: blogPostContentType.id,
 *   ids: posts.map(post => post.id),
 * });
 * const viewCount = viewCounts?.get(String(post.id));
 * ```
 */
export const useContentViewCounts = (input: {
  contentTypeId: string;
  ids: readonly (number | string)[];
}): Map<string, number> | undefined => {
  const locale = useLocale();

  return useQuery(contentViewCountsQueryOptions({ ...input, locale })).data;
};

const ContentViewCountInner = ({
  className,
  value,
}: {
  className?: string;
  value: number;
}) => {
  const t = useTranslations("core.views");

  return (
    <span
      className={cn("inline-flex shrink-0 items-center gap-1", className)}
      title={t("label", { count: value })}
    >
      <EyeIcon aria-hidden="true" className="size-4" weight="duotone" />
      <ShortNumber tooltip={false} value={value} />
      <span className="sr-only">{t("count", { count: value })}</span>
    </span>
  );
};

/**
 * A record's view count: an eye icon and the number in its short form
 * (`1.2K`), with the full count in the title and for screen readers. Inherits
 * font size and color. Loads its own messages. Universal.
 *
 * @example
 * ```tsx
 * import { ContentViewCount } from "@vitnode/core/tanstack/content";
 *
 * <ContentViewCount className="text-muted-foreground" value={1234} />;
 * ```
 */
export const ContentViewCount = (props: {
  className?: string;
  value: number;
}) => (
  <React.Suspense fallback={null}>
    <RouteMessages namespaces={CONTENT_VIEWS_NAMESPACES}>
      <ContentViewCountInner {...props} />
    </RouteMessages>
  </React.Suspense>
);
