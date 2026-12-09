import type { QueryClient } from "@tanstack/react-query";
import type { PluginRoutePageProps } from "@vitnode/core/routing";

import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { redirect, useRouter } from "@tanstack/react-router";
import { RichTextContent } from "@vitnode/core/components/rich-text";
import { SharePopover } from "@vitnode/core/components/share-popover";
import {
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@vitnode/core/components/ui/breadcrumb";
import { Button, buttonVariants } from "@vitnode/core/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@vitnode/core/components/ui/dropdown-menu";
import {
  contentTarget,
  richTextToPlainText,
  zodRichTextDocument,
} from "@vitnode/core/content";
import { LOADER_DATA_QUERY_META } from "@vitnode/core/lib/query-client";
import { useSessionQuery } from "@vitnode/core/tanstack/auth";
import {
  autoTranslateItem,
  AutoTranslateNote,
  AutoTranslateScope,
  loadAutoTranslateSnapshot,
  useAutoTranslation,
} from "@vitnode/core/tanstack/auto-translate";
import {
  ContentAccessRequired,
  contentPageItem,
  ContentViewCount,
  useContentView,
} from "@vitnode/core/tanstack/content";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { ContentFollowButton } from "@vitnode/core/tanstack/follow";
import { localizeHref } from "@vitnode/core/tanstack/i18n";
import { HrefLink } from "@vitnode/core/tanstack/link";
import { localeAlternateLinks } from "@vitnode/core/tanstack/metadata";
import { ReportDialog } from "@vitnode/core/tanstack/moderation";
import { defineRoute } from "@vitnode/core/tanstack/plugin-routes";
import { ReactionBar } from "@vitnode/core/tanstack/reactions";
import {
  loadPageWidgets,
  PageWidgets,
  PageWidgetsZone,
  usePageWidgetsZoneActive,
} from "@vitnode/core/tanstack/widgets";
import { cn } from "cn";
import {
  ChevronRightIcon,
  EllipsisIcon,
  FlagIcon,
  MessageSquareIcon,
  PencilIcon,
  PinIcon,
  PinOffIcon,
  Share2Icon,
} from "lucide-react";
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { z } from "zod";

import { topicContentType } from "@/content/topic";
import {
  FORUM_TOPIC_ZONE_IDS,
  forumTopicPage,
} from "@/editable-pages/forum-topic";
import { manifest } from "@/manifest.gen";

import type { ForumPerson } from "./forum-data";
import type { TopicSearch } from "./forum-links";

import { useMarkTopicRead } from "./feed-reads";
import { forumColor, ForumIconTile } from "./forum-cover";
import { zodPerson } from "./forum-data";
import { FORUM_HREF, forumHref, topicEditHref, topicHref } from "./forum-links";
import { useTopicPermissions } from "./forum-permissions";
import {
  forumQueryKeys,
  isSharedResponse,
  queryForum,
  saveTopicPin,
  TOPIC_STALE_TIME,
  topicPinnedQueryOptions,
  topicPinQueryOptions,
} from "./forum-queries";
import { PersonAvatar, PersonName, TimeAgo } from "./forum-ui";
import {
  topicCommentAutoTranslateItem,
  TopicComments,
  topicCommentsQueryOptions,
} from "./topic-comments";
import { TopicPoints } from "./topic-points";
import {
  morphTopicBack,
  nameTopicPicture,
  rememberTopic,
  topicAvatarTransition,
  topicTitleTransition,
} from "./topic-transitions";
import { MorphStyles } from "./view-morph";

const DESCRIPTION_MAX_LENGTH = 160;

const zodTopic = z.object({
  author: zodPerson,
  body: zodRichTextDocument,
  createdAt: z.string(),
  forum: z.number(),
  id: z.number(),
  publishedAt: z.string().nullable(),
  slug: z.string(),
  title: z.string(),
  updatedAt: z.string(),
});

const excerptOf = (text: string): string => {
  if (text.length <= DESCRIPTION_MAX_LENGTH) return text;
  const cut = text.slice(0, DESCRIPTION_MAX_LENGTH - 1);
  const lastSpace = cut.lastIndexOf(" ");

  return `${(lastSpace > 0 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
};

const WORDS_PER_MINUTE = 230;

/** Whole minutes to read a text at an average pace; at least one. */
const readMinutesOf = (text: string): number =>
  Math.max(
    1,
    Math.round(text.split(" ").filter(Boolean).length / WORDS_PER_MINUTE),
  );

/** Updated more than a minute after it was published: an edit, not the save. */
const EDITED_AFTER_MS = 60_000;

const absoluteUrl = (path: string, base: string): string => {
  try {
    return new URL(path, base).href;
  } catch {
    return path;
  }
};

const topicQueryOptions = (slug: string) =>
  queryOptions({
    meta: LOADER_DATA_QUERY_META,
    queryFn: async () => {
      const res = await fetcher({
        plugin: manifest.id,
        method: "get",
        module: "content/topics",
        path: "/{slug}",
        args: { params: { slug: encodeURIComponent(slug) } },
      });

      // An unknown slug may still name a topic: an old title, or the id alone.
      if (res.status === 404) {
        const resolution = await fetcher({
          plugin: manifest.id,
          method: "get",
          module: "content/topics",
          path: "/delivery/resolve/{slug}",
          args: { params: { slug: encodeURIComponent(slug) } },
        });
        const resolved =
          resolution.status === 200 ? await resolution.json() : null;

        return {
          redirect: resolved?.type === "redirect" ? resolved : null,
          shared: false,
          topic: null,
        };
      }
      // In a forum the viewer may see but not read: no topic, only the fact.
      if (res.status === 403) {
        return { accessRequired: true as const, shared: false, topic: null };
      }
      if (res.status !== 200) {
        throw new Error(`Loading the topic "${slug}" failed.`);
      }

      return {
        shared: isSharedResponse(res),
        topic: zodTopic.parse(await res.json()),
      };
    },
    queryKey: forumQueryKeys.topic(slug),
    staleTime: ({ state }) => (state.data?.shared ? TOPIC_STALE_TIME : 0),
  });

const topicOgImageQueryOptions = (id: number) =>
  queryOptions({
    meta: LOADER_DATA_QUERY_META,
    queryFn: async () => {
      const res = await fetcher({
        plugin: manifest.id,
        method: "get",
        module: "content/topics",
        path: "/delivery/item/{id}",
        args: { params: { id } },
      });
      if (res.status !== 200) return null;

      return (await res.json()).openGraph?.image ?? null;
    },
    queryKey: [...forumQueryKeys.topic(String(id)), "og-image"],
    staleTime: TOPIC_STALE_TIME,
  });

const loadTopic = async (
  queryClient: QueryClient,
  { locale, slug }: { locale: string; slug: string },
) => {
  const loaded = await queryClient.query(topicQueryOptions(slug));
  if ("accessRequired" in loaded) return { accessRequired: true as const };
  if ("redirect" in loaded && loaded.redirect) {
    // oxlint-disable-next-line typescript/only-throw-error
    throw redirect({
      // Topics are not localized, so the resolver answers in the default
      // locale. An `href` skips the router's locale rewrite, so put the
      // viewer's own locale back on it here.
      href: localizeHref(loaded.redirect.location, locale),
      statusCode: loaded.redirect.status,
    });
  }
  const topic = contentPageItem(loaded.topic);

  const [forum, , comments, ogImage] = await Promise.all([
    queryForum(queryClient, String(topic.forum), locale).catch(() => null),
    // A failure only leaves the title without its pin.
    queryClient.query(topicPinnedQueryOptions(topic.id)).catch(() => false),
    // A failure leaves the section to show its own error instead of breaking
    // the page.
    queryClient
      .infiniteQuery(topicCommentsQueryOptions(topic.id))
      .catch(() => null),
    queryClient.query(topicOgImageQueryOptions(topic.id)).catch(() => null),
    // Never throws: without a layout the page renders without its zones.
    loadPageWidgets(queryClient, forumTopicPage),
  ]);

  const trail = forum ? [...forum.ancestors, forum.container] : [];
  const translations = await loadAutoTranslateSnapshot(queryClient, {
    items: [
      autoTranslateItem(topicContentType.id, topic.id, {
        body: topic.body,
      }),
      ...(comments?.pages ?? []).flatMap(commentPage =>
        commentPage.items.flatMap(node =>
          node.record ? [topicCommentAutoTranslateItem(node.record)] : [],
        ),
      ),
    ],
    locale,
  });

  const path = topicHref(topic.slug);
  const canonicalUrl =
    localeAlternateLinks({ alternates: { [locale]: path }, locale }).find(
      link => link.rel === "canonical",
    )?.href ?? path;

  const plainText = richTextToPlainText(topic.body).replace(/\s+/g, " ");

  return {
    accessRequired: false as const,
    canComment: forum?.container.access.canComment ?? true,
    canonicalUrl,
    commentCount: comments?.pages.at(-1)?.replyCount ?? 0,
    description: excerptOf(plainText),
    /** The forum's color and icon, for the header's tile and glow. */
    forumMetadata: forum?.container.metadata ?? null,
    locale,
    ogImage,
    readMinutes: readMinutesOf(plainText),
    topic,
    trail: trail.map(({ id, name, slug: forumSlug }) => ({
      id,
      name,
      slug: forumSlug,
    })),
    translations,
  };
};

type TopicPageData = Awaited<ReturnType<typeof loadTopic>>;

const ForumsCrumb = () => {
  const t = useTranslations("@vitnode/forum.forums");

  return <>{t("title")}</>;
};

export const route = defineRoute<TopicPageData, TopicSearch>({
  load: async ({ context, params }) =>
    await loadTopic(context.queryClient, {
      locale: context.locale,
      slug: params.slug,
    }),

  head: ({ loaderData, t }) =>
    !loaderData || loaderData.accessRequired
      ? {
          robots: "noindex, nofollow",
          title: t("@vitnode/forum.forums.access_required"),
        }
      : {
          alternates: {
            [loaderData.locale]: topicHref(loaderData.topic.slug),
          },
          description: loaderData.description,
          openGraph: {
            type: "article",
            ...(loaderData.ogImage ? { image: loaderData.ogImage } : {}),
          },
          title: loaderData.topic.title,
        },

  breadcrumb: {
    group: ({ loaderData }) => (
      <>
        <BreadcrumbItem>
          <BreadcrumbLink render={<HrefLink href={FORUM_HREF} />}>
            <ForumsCrumb />
          </BreadcrumbLink>
        </BreadcrumbItem>
        {(loaderData.accessRequired ? [] : loaderData.trail).map(forum => (
          <Fragment key={forum.id}>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbLink
                render={<HrefLink href={forumHref(forum.slug)} />}
              >
                {forum.name}
              </BreadcrumbLink>
            </BreadcrumbItem>
          </Fragment>
        ))}
        {loaderData.accessRequired ? null : (
          <>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage>{loaderData.topic.title}</BreadcrumbPage>
            </BreadcrumbItem>
          </>
        )}
      </>
    ),
  },
});

const topicTarget = (topicId: number) =>
  contentTarget(manifest.id, topicContentType, topicId);

/**
 * The topic's **More actions** menu beside Follow: Pin or Unpin, Edit and
 * Report, each shown only when the server allows it. Asked in the browser, so
 * a cached page stays shared. Renders nothing when no action is available.
 */
const TopicActionsMenu = ({
  author,
  title,
  topicId,
}: {
  author: ForumPerson;
  title: string;
  topicId: number;
}) => {
  const t = useTranslations("@vitnode/forum.topics.detail");
  const tErrors = useTranslations("core.global.errors");
  const queryClient = useQueryClient();
  const user = useSessionQuery().data?.user;
  const { canEdit, canReport } = useTopicPermissions([topicId]).of(topicId);
  const pinOptions = topicPinQueryOptions(user?.id ?? 0, topicId);
  const pin = useQuery({ ...pinOptions, enabled: user?.isModerator === true });
  const [reportOpen, setReportOpen] = useState(false);
  const pinnedKey = topicPinnedQueryOptions(topicId).queryKey;
  const setPinned = (pinned: boolean) => {
    queryClient.setQueryData(pinOptions.queryKey, { canPin: true, pinned });
    queryClient.setQueryData(pinnedKey, pinned);
  };
  const pinMutation = useMutation({
    mutationFn: async (pinned: boolean) => {
      await saveTopicPin(topicId, pinned);

      return pinned;
    },
    // The title's pin moves the heading, so it changes with the click rather
    // than a round trip later, and goes back if the save fails.
    onMutate: async pinned => {
      await queryClient.cancelQueries({ queryKey: pinnedKey });
      setPinned(pinned);
    },
    onError: (_error, pinned) => {
      setPinned(!pinned);
      toast.error(tErrors("title"), {
        description: tErrors("internal_server_error"),
      });
    },
    onSuccess: async pinned => {
      toast.success(t(pinned ? "pin.pinned.title" : "pin.unpinned.title"), {
        description: t(pinned ? "pin.pinned.desc" : "pin.unpinned.desc"),
      });
      await queryClient.invalidateQueries({
        queryKey: forumQueryKeys.topicLists(),
      });
    },
  });

  const canPin = pin.data?.canPin === true;
  if (!canPin && !canEdit && !canReport) return null;
  const pinned = pin.data?.pinned === true;

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              aria-label={t("more_actions")}
              isLoading={pinMutation.isPending}
              size="icon-sm"
              variant="ghost"
            />
          }
        >
          <EllipsisIcon aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-44">
          {canPin ? (
            <DropdownMenuItem
              onClick={() => {
                pinMutation.mutate(!pinned);
              }}
            >
              {pinned ? (
                <PinOffIcon aria-hidden="true" />
              ) : (
                <PinIcon aria-hidden="true" />
              )}
              {pinned ? t("pin.unpin") : t("pin.pin")}
            </DropdownMenuItem>
          ) : null}
          {canEdit ? (
            <DropdownMenuItem
              render={<HrefLink href={topicEditHref(topicId)} />}
            >
              <PencilIcon aria-hidden="true" />
              {t("edit")}
            </DropdownMenuItem>
          ) : null}
          {canReport ? (
            <>
              {canPin || canEdit ? <DropdownMenuSeparator /> : null}
              <DropdownMenuItem
                onClick={() => {
                  setReportOpen(true);
                }}
              >
                <FlagIcon aria-hidden="true" />
                {t("report")}
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
      {canReport ? (
        <ReportDialog
          onOpenChange={setReportOpen}
          open={reportOpen}
          preview={{ meta: author?.name ?? null, title }}
          target={topicTarget(topicId)}
          typeLabel={t("report_type")}
        />
      ) : null}
    </>
  );
};

/**
 * Where the topic lives, from the top-level forum down: "Email › Components".
 * Deeper trees keep both ends - the top-level forum and the topic's own - and
 * fold the middle; the page's breadcrumb still has every step.
 */
const TopicForumPath = ({
  trail,
}: {
  trail: { id: number; name: string; slug: string }[];
}) => {
  const forum = trail.at(-1);
  if (!forum) return null;
  const root = trail.length > 1 ? trail[0] : null;

  return (
    <p className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 text-sm">
      {root ? (
        <>
          <HrefLink
            className="text-muted-foreground hover:text-foreground font-medium underline-offset-4 transition-colors duration-150 hover:underline"
            href={forumHref(root.slug)}
          >
            {root.name}
          </HrefLink>
          <ChevronRightIcon
            aria-hidden="true"
            className="text-muted-foreground/60 size-3.5 shrink-0"
          />
          {trail.length > 2 ? (
            <>
              <span aria-hidden="true" className="text-muted-foreground">
                …
              </span>
              <ChevronRightIcon
                aria-hidden="true"
                className="text-muted-foreground/60 size-3.5 shrink-0"
              />
            </>
          ) : null}
        </>
      ) : null}
      <HrefLink
        className="font-semibold text-[color-mix(in_oklch,var(--forum)_75%,var(--foreground))] underline-offset-4 hover:underline"
        href={forumHref(forum.slug)}
      >
        {forum.name}
      </HrefLink>
    </p>
  );
};

/**
 * The pin before the title of a topic pinned to the top of its forum. It hangs
 * in the header's padding: a negative start margin as wide as the icon and its
 * gap, so it adds no width to the line and pinning or unpinning never moves or
 * re-wraps the heading.
 */
const TopicPinnedMark = ({ topicId }: { topicId: number }) => {
  const t = useTranslations("@vitnode/forum.topics.detail");
  const { data: pinned } = useQuery(topicPinnedQueryOptions(topicId));
  if (!pinned) return null;

  return (
    <>
      <PinIcon
        aria-hidden="true"
        className="-ms-5 me-1 inline size-4 align-baseline text-[color-mix(in_oklch,var(--forum)_75%,var(--foreground))] select-none sm:-ms-6.5 sm:me-1.5 sm:size-5 md:-ms-8 md:me-2 md:size-6"
      />
      <span className="sr-only">{t("pinned_label")} </span>
    </>
  );
};

/** Follow the topic: hear about new comments and replies in it. */
const TopicFollowButton = ({ topicId }: { topicId: number }) => (
  <ContentFollowButton
    contentTypeId={topicContentType.id}
    followers={async ({ cursor }) =>
      await fetcher({
        plugin: manifest.id,
        module: "content/topics",
        method: "get",
        path: "/{id}/followers",
        args: { params: { id: topicId }, query: { cursor } },
      })
    }
    id={topicId}
    read={async () =>
      await fetcher({
        plugin: manifest.id,
        module: "content/topics",
        method: "get",
        path: "/{id}/follow",
        args: { params: { id: topicId } },
      })
    }
    save={async body =>
      await fetcher({
        plugin: manifest.id,
        module: "content/topics",
        method: "put",
        path: "/{id}/follow",
        args: { params: { id: topicId }, body },
      })
    }
    unfollow={async () =>
      await fetcher({
        plugin: manifest.id,
        module: "content/topics",
        method: "delete",
        path: "/{id}/follow",
        args: { params: { id: topicId } },
      })
    }
  />
);

const TopicJsonLd = ({
  data: { canonicalUrl, commentCount, description, locale, topic },
}: {
  data: Extract<TopicPageData, { accessRequired: false }>;
}) => {
  const json = {
    "@context": "https://schema.org",
    "@type": "DiscussionForumPosting",
    ...(topic.author
      ? {
          author: {
            "@type": "Person",
            name: topic.author.name,
            url: absoluteUrl(
              `/users/${encodeURIComponent(topic.author.nameCode)}`,
              canonicalUrl,
            ),
          },
        }
      : {}),
    commentCount,
    dateModified: topic.updatedAt,
    datePublished: topic.publishedAt ?? topic.createdAt,
    headline: topic.title,
    inLanguage: locale,
    interactionStatistic: {
      "@type": "InteractionCounter",
      interactionType: "https://schema.org/CommentAction",
      userInteractionCount: commentCount,
    },
    mainEntityOfPage: canonicalUrl,
    text: description,
    url: canonicalUrl,
  };

  return (
    <script
      // oxlint-disable-next-line react/no-danger -- JSON-LD has to be raw JSON; `<` is escaped so it cannot close the tag
      dangerouslySetInnerHTML={{
        __html: JSON.stringify(json).replaceAll("<", "\\u003c"),
      }}
      type="application/ld+json"
    />
  );
};

const TopicAccessRequired = () => {
  const t = useTranslations("@vitnode/forum.forums");

  return (
    <div className="container mx-auto flex max-w-3xl px-4 py-8 md:py-12">
      <ContentAccessRequired>
        <HrefLink
          className={buttonVariants({ variant: "outline" })}
          href={FORUM_HREF}
        >
          {t("not_found.back")}
        </HrefLink>
      </ContentAccessRequired>
    </div>
  );
};

const TopicPage = (props: PluginRoutePageProps<TopicPageData, TopicSearch>) =>
  props.loaderData.accessRequired ? (
    <TopicAccessRequired />
  ) : (
    <TopicView {...props} loaderData={props.loaderData} />
  );

type TopicViewProps = Omit<
  PluginRoutePageProps<TopicPageData, TopicSearch>,
  "loaderData"
> & {
  loaderData: Extract<TopicPageData, { accessRequired: false }>;
};

const TopicView = (props: TopicViewProps) => (
  <AutoTranslateScope initial={props.loaderData.translations}>
    <PageWidgets page={forumTopicPage}>
      <TopicViewInner {...props} />
    </PageWidgets>
  </AutoTranslateScope>
);

const TopicViewInner = ({ loaderData, navigate, search }: TopicViewProps) => {
  const t = useTranslations("@vitnode/forum.topics.detail");
  const tShare = useTranslations("core.global.share");
  const { canComment, forumMetadata, topic, trail } = loaderData;
  const created = search.created === true;
  const announcedRef = useRef(false);
  const forum = trail.at(-1);
  // Counts the view and ranks the topic in search, in one request. A hidden
  // topic is not counted.
  const viewCount = useContentView({
    contentTypeId: topicContentType.id,
    id: topic.id,
  });
  useMarkTopicRead(topic.id);
  const bodyRef = useRef<HTMLDivElement>(null);
  // Before the page is captured for the morph from its feed card. No deps:
  // a new body (a translation) brings a new picture element.
  useLayoutEffect(() => {
    nameTopicPicture(bodyRef.current, topic.id);
  });
  const { elementRef, ...translation } = useAutoTranslation({
    contentTypeId: topicContentType.id,
    fields: { body: topic.body },
    id: topic.id,
  });

  const router = useRouter();

  useEffect(() => {
    rememberTopic(topic.id);
  }, [topic.id]);

  useEffect(
    () =>
      router.subscribe("onBeforeNavigate", ({ pathChanged, toLocation }) => {
        if (pathChanged) morphTopicBack(toLocation.pathname);
      }),
    [router],
  );

  useEffect(() => {
    // oxlint-disable-next-line react-you-might-not-need-an-effect/no-event-handler -- the event happened on the previous page; landing here is all that is left of it
    if (!created || announcedRef.current) return;
    announcedRef.current = true;

    toast.success(t("created.title"), { description: t("created.desc") });
    void navigate({ resetScroll: false, search: {} });
  }, [created, navigate, t]);

  // A column beside the topic only once a widget is in it: one layout serves
  // every topic, and most never need the room.
  const sidebar = usePageWidgetsZoneActive(FORUM_TOPIC_ZONE_IDS.sidebar);
  const commentsRef = useRef<HTMLDivElement>(null);
  const scrollToComments = (event: React.MouseEvent<HTMLAnchorElement>) => {
    const target = commentsRef.current;
    if (!target || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    event.preventDefault();
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    target.scrollIntoView({
      behavior: reduce.matches ? "auto" : "smooth",
      block: "start",
    });
    // Where the next Tab starts from, as following the anchor would set it.
    target.focus({ preventScroll: true });
  };

  const color = forumMetadata ? forumColor({ metadata: forumMetadata }) : null;
  const posted = topic.publishedAt ?? topic.createdAt;
  const edited =
    new Date(topic.updatedAt).getTime() - new Date(posted).getTime() >
    EDITED_AFTER_MS;

  return (
    <div
      className={cn(
        "container mx-auto grid gap-8 px-4 pt-10 pb-8 md:pt-12 md:pb-12",
        sidebar
          ? "max-w-7xl lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start"
          : "max-w-5xl",
      )}
    >
      <TopicJsonLd data={loaderData} />
      <MorphStyles />

      {/* Full width, above the sidebar too: the first thing on the page. */}
      <PageWidgetsZone
        className="col-span-full flex flex-col gap-6"
        id={FORUM_TOPIC_ZONE_IDS.header}
      />

      <div className="flex min-w-0 flex-col gap-8">
        <article className="flex flex-col gap-8" ref={elementRef}>
          {/* Padded wide enough for the title's pin to hang in. */}
          <header
            className="bg-card ring-foreground/10 relative isolate flex flex-col gap-4 rounded-2xl px-6 pb-5 shadow-xs ring-1 sm:px-8 md:px-10 md:pb-6"
            style={
              { "--forum": color ?? "var(--primary)" } as React.CSSProperties
            }
          >
            {/* The forum's color, fading down from the top edge in eased stops
              so it never bands. */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-32 rounded-t-2xl select-none"
              style={{
                backgroundImage:
                  "linear-gradient(to bottom, color-mix(in oklch, var(--forum) 24%, transparent), color-mix(in oklch, var(--forum) 15%, transparent) 30%, color-mix(in oklch, var(--forum) 7%, transparent) 60%, color-mix(in oklch, var(--forum) 2%, transparent) 85%, transparent)",
              }}
            />

            {/* The tile overhangs the card by 16px (20px on md), shallow enough
              for the actions to share its bottom edge and still sit inside. */}
            <div
              className={cn(
                "flex items-end justify-between gap-3",
                forum && forumMetadata ? "-mt-4 md:-mt-5" : "pt-4 md:pt-5",
              )}
            >
              {forum && forumMetadata ? (
                // The forum's name links right below: one link, not two.
                <HrefLink
                  aria-hidden="true"
                  className="group flex shrink-0 rounded-2xl transition-[scale] duration-150 ease-out active:scale-97"
                  href={forumHref(forum.slug)}
                  tabIndex={-1}
                >
                  <ForumIconTile
                    className="bg-card size-16 transition-shadow duration-150 ease-out group-hover:shadow-[0_0_0_1px_rgb(0_0_0/0.08),0_6px_16px_-4px_rgb(0_0_0/0.18)] md:size-18 dark:group-hover:shadow-[0_0_0_1px_rgb(255_255_255/0.16)]"
                    forum={{ metadata: forumMetadata }}
                    glyphClassName="*:size-7 *:text-3xl"
                  />
                </HrefLink>
              ) : (
                <span />
              )}
              <nav
                aria-label={t("actions")}
                className="flex items-center gap-1"
              >
                <SharePopover
                  align="end"
                  title={topic.title}
                  url={topicHref(topic.slug)}
                >
                  <Button
                    aria-label={tShare("title")}
                    size="icon-sm"
                    variant="ghost"
                  >
                    <Share2Icon aria-hidden="true" />
                  </Button>
                </SharePopover>
                {/* The outline segments are translucent; over the forum's glow
                  they need the card's surface behind them to read as solid. */}
                <span className="bg-card flex rounded-md">
                  <TopicFollowButton topicId={topic.id} />
                </span>
                <TopicActionsMenu
                  author={topic.author}
                  title={topic.title}
                  topicId={topic.id}
                />
              </nav>
            </div>

            <TopicForumPath trail={trail} />

            <div className="flex items-start gap-5 md:gap-8">
              <h1
                className="text-foreground min-w-0 flex-1 text-2xl leading-tight font-semibold tracking-tight text-balance sm:text-3xl md:text-4xl"
                data-topic-morph="title"
                style={topicTitleTransition(topic.id)}
              >
                <TopicPinnedMark topicId={topic.id} />
                {topic.title}
              </h1>
              <span
                aria-hidden="true"
                className="bg-border w-px shrink-0 self-stretch"
              />
              <TopicPoints topicId={topic.id} />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 pt-1">
              <div className="flex min-w-0 items-center gap-3 text-sm leading-relaxed">
                <span
                  className="flex shrink-0 rounded-full"
                  data-topic-morph="avatar"
                  style={topicAvatarTransition(topic.id)}
                >
                  <PersonAvatar person={topic.author} size={40} />
                </span>
                <div className="flex min-w-0 flex-col">
                  <PersonName person={topic.author} />
                  <span className="text-muted-foreground tabular-nums">
                    <TimeAgo date={posted} />
                    {edited ? ` · ${t("edited")}` : null}
                    {" · "}
                    {t("read_time", { minutes: loaderData.readMinutes })}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-4">
                {/* Holds the count's room until it is in, so the row does not
                  wrap onto a new line under the author on phones. */}
                <ContentViewCount
                  className={cn(
                    "text-muted-foreground text-sm",
                    viewCount === undefined && "invisible",
                  )}
                  value={viewCount ?? 0}
                />
                <a
                  className="text-muted-foreground hover:text-foreground -my-3 flex items-center gap-1.5 py-3 text-sm whitespace-nowrap tabular-nums transition-colors duration-150"
                  href="#comments"
                  onClick={scrollToComments}
                >
                  <MessageSquareIcon aria-hidden="true" className="size-4" />
                  {t("replies", { count: loaderData.commentCount })}
                </a>
              </div>
            </div>
          </header>

          <div className="flex flex-col gap-6">
            <div ref={bodyRef}>
              <RichTextContent
                className="text-foreground leading-relaxed text-pretty"
                content={translation.values.body}
              />
            </div>
            <AutoTranslateNote translation={translation} />

            <footer className="border-border flex flex-wrap items-center gap-3 border-t pt-4">
              <ReactionBar target={topicTarget(topic.id)} />
            </footer>
          </div>
        </article>

        <PageWidgetsZone id={FORUM_TOPIC_ZONE_IDS.afterPost} />

        {/* The `#comments` target, here rather than on the comment section so
          it exists while the comments load. Clears the sticky site header when
          scrolled to, and takes focus after the jump so the next Tab moves
          into the comments. */}
        <div
          className="scroll-mt-24 outline-none"
          id="comments"
          ref={commentsRef}
          tabIndex={-1}
        >
          <TopicComments
            canComment={canComment}
            starterId={topic.author?.id ?? null}
            topicId={topic.id}
            topicSlug={topic.slug}
            topicTitle={topic.title}
          />
        </div>

        <PageWidgetsZone id={FORUM_TOPIC_ZONE_IDS.footer} />
      </div>

      {sidebar ? (
        <aside className="hidden flex-col gap-4 lg:flex">
          <PageWidgetsZone
            className="flex flex-col gap-4"
            id={FORUM_TOPIC_ZONE_IDS.sidebar}
          />
        </aside>
      ) : null}
    </div>
  );
};

export default TopicPage;
