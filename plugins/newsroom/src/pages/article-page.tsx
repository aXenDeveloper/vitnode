import type { PluginRoutePageProps } from "@vitnode/core/routing";

import { PencilIcon } from "@phosphor-icons/react/ssr";
import { DateFormat } from "@vitnode/core/components/date-format";
import { RichTextContent } from "@vitnode/core/components/rich-text";
import { buttonVariants } from "@vitnode/core/components/ui/button";
import { contentTarget, zodRichTextDocument } from "@vitnode/core/content";
import {
  autoTranslateItem,
  AutoTranslateNote,
  AutoTranslateScope,
  loadAutoTranslateSnapshot,
  useAutoTranslation,
} from "@vitnode/core/tanstack/auto-translate";
import {
  contentDeliveryPage,
  contentDeliveryPageHead,
} from "@vitnode/core/tanstack/content";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { HrefLink } from "@vitnode/core/tanstack/link";
import { ReportButton } from "@vitnode/core/tanstack/moderation";
import { defineRoute } from "@vitnode/core/tanstack/plugin-routes";
import { ReactionBar } from "@vitnode/core/tanstack/reactions";
import { useTranslations } from "use-intl";
import { z } from "zod";

import { articleContentType } from "@/content/article";
import { manifest } from "@/manifest.gen";

import {
  articleCommentAutoTranslateItems,
  ArticleComments,
  articleCommentsQueryOptions,
} from "./article-comments";
import { articlesQueryOptions } from "./article-list";
import { useArticlePermissions } from "./article-permissions";
import { LatestArticles } from "./latest-articles";

const zodArticle = z.object({
  body: zodRichTextDocument,
  id: z.number(),
  publishedAt: z.string().nullable(),
  slug: z.string(),
  title: z.string(),
});

const loadArticle = async (slug: string) => {
  const [resolution, detail] = await Promise.all([
    fetcher({
      plugin: manifest.id,
      method: "get",
      module: "content/news",
      path: "/delivery/resolve/{slug}",
      args: { params: { slug: encodeURIComponent(slug) } },
    }),
    fetcher({
      plugin: manifest.id,
      method: "get",
      module: "content/news",
      path: "/{slug}",
      args: { params: { slug: encodeURIComponent(slug) } },
    }),
  ]);

  if (resolution.status !== 200) {
    throw new Error(
      `Resolving the article "${slug}" answered ${resolution.status}.`,
    );
  }

  return contentDeliveryPage({
    item: detail.status === 200 ? zodArticle.parse(await detail.json()) : null,
    resolution: await resolution.json(),
  });
};

type ArticlePageData = Awaited<ReturnType<typeof loadArticle>> & {
  translations: Awaited<ReturnType<typeof loadAutoTranslateSnapshot>>;
};

export const route = defineRoute({
  load: async ({ context, params }) => {
    const page = await loadArticle(params.slug);
    const [comments] = await Promise.all([
      // The first page of comments arrives with the article's HTML. A failure
      // leaves the section to show its own error instead of breaking the page.
      context.queryClient
        .infiniteQuery(articleCommentsQueryOptions(page.item.id))
        .catch(() => null),
      // Same options as the first page of /news. A failure leaves the box to
      // retry in the browser instead of breaking the article.
      context.queryClient
        .query(articlesQueryOptions({ locale: context.locale, search: {} }))
        .catch(() => null),
    ]);
    const translations = await loadAutoTranslateSnapshot(context.queryClient, {
      items: () => [
        autoTranslateItem(articleContentType.id, page.item.id, {
          body: page.item.body,
        }),
        ...articleCommentAutoTranslateItems(comments),
      ],
      locale: context.locale,
    });

    return { ...page, translations };
  },

  head: ({ loaderData }) =>
    contentDeliveryPageHead(loaderData?.metadata, {
      title: loaderData?.item.title,
    }),
});

/** Asked in the browser, so the cached page stays the same for everyone. */
const ArticleActions = ({ id, title }: { id: number; title: string }) => {
  const t = useTranslations("newsroom.articles");
  const { canEdit, canReport } = useArticlePermissions([id]).of(id);

  return (
    <div className="flex flex-wrap items-center gap-2">
      {canEdit ? (
        <HrefLink
          className={buttonVariants({ size: "sm", variant: "outline" })}
          href={`/news/${id}/edit`}
        >
          <PencilIcon aria-hidden="true" weight="duotone" />
          {t("edit_link")}
        </HrefLink>
      ) : null}
      {canReport ? (
        <ReportButton
          preview={{ title }}
          target={contentTarget(manifest.id, articleContentType, id)}
          typeLabel={t("report_type")}
        />
      ) : null}
    </div>
  );
};

const ArticlePage = (props: PluginRoutePageProps<ArticlePageData>) => (
  <AutoTranslateScope
    initial={props.loaderData.translations}
    // A new store per record: moving to another one starts from its snapshot.
    key={props.loaderData.item.id}
  >
    <ArticleView {...props} />
  </AutoTranslateScope>
);

const ArticleView = ({
  loaderData: { item },
}: PluginRoutePageProps<ArticlePageData>) => {
  const { elementRef, ...translation } = useAutoTranslation({
    contentTypeId: articleContentType.id,
    fields: { body: item.body },
    id: item.id,
  });

  return (
    <div className="container mx-auto flex max-w-3xl flex-col gap-10 px-4 py-8">
      <article className="flex flex-col gap-6" ref={elementRef}>
        <header className="flex flex-col gap-2">
          <h1 className="text-3xl font-semibold tracking-tight text-balance">
            {item.title}
          </h1>
          {/* The actions arrive after the page paints; the row keeps their
          height from the start, so the article below never moves. */}
          <div className="flex min-h-8 flex-wrap items-center justify-between gap-2">
            {item.publishedAt ? (
              <span className="text-muted-foreground text-sm">
                <DateFormat date={item.publishedAt} />
              </span>
            ) : null}
            <ArticleActions id={item.id} title={item.title} />
          </div>
        </header>

        <RichTextContent
          className="leading-relaxed text-pretty"
          content={translation.values.body}
        />
        <AutoTranslateNote translation={translation} />

        <ReactionBar
          target={contentTarget(manifest.id, articleContentType, item.id)}
        />

        <ArticleComments articleId={item.id} />
      </article>

      <LatestArticles currentId={item.id} />
    </div>
  );
};

export default ArticlePage;
