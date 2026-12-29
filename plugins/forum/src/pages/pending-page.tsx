import type { PluginRoutePageProps } from "@vitnode/core/routing";

import {
  ArrowLeftIcon,
  CalendarDotsIcon,
  CaretLeftIcon,
  CaretRightIcon,
  TrayIcon,
} from "@phosphor-icons/react/ssr";
import { queryOptions } from "@tanstack/react-query";
import { Badge } from "@vitnode/core/components/ui/badge";
import { buttonVariants } from "@vitnode/core/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@vitnode/core/components/ui/empty";
import { LOADER_DATA_QUERY_META } from "@vitnode/core/lib/query-client";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { HrefLink } from "@vitnode/core/tanstack/link";
import {
  type AuthenticatedRouteLoadContext,
  defineAuthenticatedRoute,
} from "@vitnode/core/tanstack/plugin-routes";
import { useTranslations } from "use-intl";
import { z } from "zod";

import { commentRef, topicRef } from "@/content/refs";
import { manifest } from "@/manifest.gen";

import type { PendingSearch } from "./forum-links";

import {
  FORUM_HREF,
  FORUM_SCHEDULED_HREF,
  forumHref,
  pendingHref,
  topicEditHref,
} from "./forum-links";
import { forumQueryKeys, PENDING_STALE_TIME } from "./forum-queries";
import { forumPageCrumbs, ForumShell, TimeAgo } from "./forum-ui";

const PAGE_SIZE = 25;

const zodSubmission = z.object({
  container: z.object({ name: z.string(), slug: z.string() }).nullable(),
  contentTypeId: z.string(),
  createdAt: z.string(),
  decidedAt: z.string().nullable(),
  id: z.number(),
  itemId: z.string(),
  kind: z.enum(["create", "edit"]),
  pluginId: z.string(),
  reason: z.string().nullable(),
  status: z.string(),
  title: z.string().nullable(),
});

const zodSubmissions = z.array(zodSubmission);

type Submission = z.infer<typeof zodSubmission>;

const pendingQueryOptions = ({
  page,
  userId,
}: {
  page: number;
  userId: number;
}) =>
  queryOptions({
    meta: LOADER_DATA_QUERY_META,
    queryFn: async () => {
      const res = await fetcher({
        plugin: "@vitnode/core",
        method: "get",
        module: "moderation",
        path: "/approvals/mine",
        args: { query: { page, pageSize: PAGE_SIZE, pluginId: manifest.id } },
      });

      if (res.status !== 200) {
        throw new Error("Loading your submissions failed.");
      }

      const data = await res.json();

      return {
        // The queue is every plugin's; the route cuts this page from the
        // forum's corner of it, so pages and the total are the forum's own.
        items: zodSubmissions.parse(data.items),
        page: data.page,
        pageCount: Math.max(1, Math.ceil(data.total / data.pageSize)),
      };
    },
    queryKey: forumQueryKeys.pending(userId, page),
    staleTime: PENDING_STALE_TIME,
  });

const loadPending = async (
  { auth, queryClient }: AuthenticatedRouteLoadContext,
  { page = 1 }: PendingSearch,
) =>
  await queryClient.query(pendingQueryOptions({ page, userId: auth.user.id }));

type PendingPageData = Awaited<ReturnType<typeof loadPending>>;

const PendingBreadcrumb = () => {
  const t = useTranslations("@vitnode/forum.pending");

  return <span>{t("title")}</span>;
};

export const route = defineAuthenticatedRoute<PendingPageData, PendingSearch>({
  load: async ({ context, search }) => await loadPending(context, search),

  head: ({ t }) => ({
    description: t("@vitnode/forum.pending.desc"),
    robots: "noindex, nofollow",
    title: t("@vitnode/forum.pending.title"),
  }),

  breadcrumb: forumPageCrumbs(PendingBreadcrumb),
});

const STATUS_VARIANT = {
  approved: "success",
  pending: "warning",
  rejected: "destructive",
} as const;

const isKnownStatus = (status: string): status is keyof typeof STATUS_VARIANT =>
  status in STATUS_VARIANT;

const SubmissionRow = ({ item }: { item: Submission }) => {
  const t = useTranslations("@vitnode/forum.pending");
  const isTopic = item.contentTypeId === topicRef.id;
  const isComment = item.contentTypeId === commentRef.id;
  const status = isKnownStatus(item.status) ? item.status : "pending";
  const title =
    item.title ?? (isComment ? t("untitled_comment") : t("untitled_topic"));

  return (
    <li className="flex flex-col gap-2 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={STATUS_VARIANT[status]}>{t(`status.${status}`)}</Badge>
        <Badge variant="outline">
          {t(isComment ? "type.comment" : "type.topic")} ·{" "}
          {t(`kind.${item.kind}`)}
        </Badge>
      </div>

      {isTopic ? (
        <HrefLink
          className="text-foreground font-medium text-balance underline-offset-4 hover:underline"
          href={topicEditHref(item.itemId)}
        >
          {title}
        </HrefLink>
      ) : (
        <span className="text-foreground font-medium text-balance">
          {title}
        </span>
      )}

      <p className="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 text-sm leading-relaxed">
        <span>
          {t("submitted")} <TimeAgo date={item.createdAt} />
        </span>
        {item.container ? (
          <>
            <span aria-hidden="true">·</span>
            <HrefLink
              className="underline-offset-4 hover:underline"
              href={forumHref(item.container.slug)}
            >
              {item.container.name}
            </HrefLink>
          </>
        ) : null}
      </p>

      {status === "rejected" ? (
        <p className="text-destructive text-sm leading-relaxed text-pretty">
          {item.reason ? t("reason", { reason: item.reason }) : t("no_reason")}
        </p>
      ) : null}
    </li>
  );
};

const PendingPage = ({
  loaderData: { items, page, pageCount },
}: PluginRoutePageProps<PendingPageData, PendingSearch>) => {
  const t = useTranslations("@vitnode/forum.pending");

  return (
    <ForumShell
      actions={
        <HrefLink
          className={buttonVariants({ variant: "outline" })}
          href={FORUM_SCHEDULED_HREF}
        >
          <CalendarDotsIcon aria-hidden="true" weight="duotone" />
          {t("scheduled_link")}
        </HrefLink>
      }
      description={t("desc")}
      title={t("title")}
    >
      {items.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon" illustration="approvals">
              <TrayIcon aria-hidden="true" weight="duotone" />
            </EmptyMedia>
            <EmptyTitle render={<h2 />}>{t("empty.title")}</EmptyTitle>
            <EmptyDescription>{t("empty.desc")}</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <HrefLink
              className={buttonVariants({ variant: "outline" })}
              href={FORUM_HREF}
            >
              <ArrowLeftIcon aria-hidden="true" />
              {t("empty.action")}
            </HrefLink>
          </EmptyContent>
        </Empty>
      ) : (
        <ul className="bg-card flex flex-col divide-y rounded-xl border">
          {items.map(item => (
            <SubmissionRow item={item} key={item.id} />
          ))}
        </ul>
      )}

      {pageCount > 1 ? (
        <nav
          aria-label={t("pagination")}
          className="flex flex-wrap items-center gap-2"
        >
          {page > 1 ? (
            <HrefLink
              className={buttonVariants({ variant: "outline" })}
              href={pendingHref(page - 1)}
            >
              <CaretLeftIcon aria-hidden="true" className="rtl:rotate-180" />
              {t("newer")}
            </HrefLink>
          ) : null}
          {page < pageCount ? (
            <HrefLink
              className={buttonVariants({ variant: "outline" })}
              href={pendingHref(page + 1)}
            >
              {t("older")}
              <CaretRightIcon aria-hidden="true" className="rtl:rotate-180" />
            </HrefLink>
          ) : null}
        </nav>
      ) : null}
    </ForumShell>
  );
};

export default PendingPage;
