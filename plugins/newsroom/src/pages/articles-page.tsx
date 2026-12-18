import type { PluginRoutePageProps } from "@vitnode/core/routing";

import { DateFormat } from "@vitnode/core/components/date-format";
import { buttonVariants } from "@vitnode/core/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@vitnode/core/components/ui/empty";
import { Input } from "@vitnode/core/components/ui/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@vitnode/core/components/ui/native-select";
import { FunnelXIcon } from "@vitnode/core/icons/funnel-x";
import { MagnifyingGlassMinusIcon } from "@vitnode/core/icons/magnifying-glass-minus";
import { NewspaperIcon } from "@vitnode/core/icons/newspaper";
import { LOADER_DATA_QUERY_META } from "@vitnode/core/lib/query-client";
import {
  contentListPageHead,
  ContentListPagination,
  ContentListResults,
  useContentListSearchInput,
} from "@vitnode/core/tanstack/content";
import { HrefLink } from "@vitnode/core/tanstack/link";
import {
  defineRoute,
  type RouteLoadContext,
} from "@vitnode/core/tanstack/plugin-routes";
import { useTransition } from "react";
import { useTranslations } from "use-intl";

import type { ArticleListSearch } from "./article-list";

import { articleList, articlesQueryOptions } from "./article-list";
import { ListLoadError } from "./list-load-error";
import { STRETCHED_LINK } from "./stretched-link";

const loadArticles = async (
  { locale, queryClient }: RouteLoadContext,
  search: ArticleListSearch,
) => {
  // A failed list becomes a message on the page, not an error page.
  const articles = await queryClient
    .query({
      ...articlesQueryOptions({ locale, search }),
      meta: LOADER_DATA_QUERY_META,
    })
    .catch(() => null);

  return { articles };
};

type ArticlesPageData = Awaited<ReturnType<typeof loadArticles>>;

export const route = defineRoute<ArticlesPageData, ArticleListSearch>({
  load: async ({ context, search }) => await loadArticles(context, search),

  head: ({ search, t }) =>
    contentListPageHead({
      description: t("newsroom.articles.desc"),
      pathname: "/news",
      search,
      title: t("newsroom.articles.title"),
    }),
});

const ArticleRow = ({
  article,
}: {
  article: NonNullable<ArticlesPageData["articles"]>["edges"][number];
}) => (
  <div className="flex flex-col gap-1">
    <HrefLink
      className={`text-lg font-medium underline-offset-4 hover:underline ${STRETCHED_LINK}`}
      href={`/news/${article.slug}`}
    >
      {article.title}
    </HrefLink>
    {article.publishedAt ? (
      <span className="text-muted-foreground text-sm">
        <DateFormat date={article.publishedAt} />
      </span>
    ) : null}
  </div>
);

const ArticlesPage = ({
  loaderData: { articles },
  navigate,
  search,
}: PluginRoutePageProps<ArticlesPageData, ArticleListSearch>) => {
  const t = useTranslations("newsroom.articles");
  const [isPending, startTransition] = useTransition();
  const update = (patch: Partial<ArticleListSearch>) => {
    startTransition(async () => {
      await navigate({
        resetScroll: false,
        search: articleList.withSearch(search, patch),
      });
    });
  };
  const input = useContentListSearchInput({
    onCommit: q => {
      update({ q });
    },
    value: search.q,
  });

  return (
    <div className="container mx-auto flex max-w-3xl flex-col gap-6 px-4 py-8">
      <h1 className="text-3xl font-semibold tracking-tight text-balance">
        {t("title")}
      </h1>

      <div
        className="flex flex-col gap-3 md:flex-row md:items-center"
        role="search"
      >
        <Input
          aria-label={t("search_label")}
          className="md:flex-1"
          onChange={event => {
            input.setValue(event.target.value);
          }}
          onKeyDown={event => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing) {
              input.commit();
            }
          }}
          placeholder={t("search_label")}
          type="search"
          value={input.value}
        />
        <NativeSelect
          aria-label={t("sort_label")}
          onChange={event => {
            update({
              sort: articleList.sorts.find(sort => sort === event.target.value),
            });
          }}
          value={search.sort ?? articleList.defaultSort}
        >
          {articleList.sorts.map(sort => (
            <NativeSelectOption key={sort} value={sort}>
              {t(`sort.${sort}`)}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>

      <ContentListResults
        className="flex flex-col divide-y rounded-lg border"
        empty={
          <Empty className="border">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <NewspaperIcon aria-hidden="true" />
              </EmptyMedia>
              <EmptyTitle render={props => <h2 {...props} />}>
                {t("empty.title")}
              </EmptyTitle>
              <EmptyDescription>{t("empty.desc")}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        }
        error={
          <ListLoadError
            description={t("error.desc")}
            retry={t("error.retry")}
            title={t("error.title")}
          />
        }
        getKey={article => article.id}
        isError={articles === null}
        isFetching={isPending}
        isFiltered={articleList.isFiltered(search)}
        itemClassName="relative p-4"
        items={articles?.edges}
        label={t("title")}
        loading={null}
        noResults={
          <Empty className="border">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <MagnifyingGlassMinusIcon aria-hidden="true" />
              </EmptyMedia>
              <EmptyTitle render={props => <h2 {...props} />}>
                {t("no_results.title")}
              </EmptyTitle>
              <EmptyDescription>{t("no_results.desc")}</EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <HrefLink
                className={buttonVariants({ variant: "outline" })}
                href="/news"
              >
                <FunnelXIcon aria-hidden="true" />
                {t("no_results.clear")}
              </HrefLink>
            </EmptyContent>
          </Empty>
        }
        renderItem={article => <ArticleRow article={article} />}
      />

      {articles ? (
        <ContentListPagination
          hrefFor={page => articleList.href("/news", { ...search, page })}
          label={t("pagination")}
          pageInfo={articles.pageInfo}
        />
      ) : null}
    </div>
  );
};

export default ArticlesPage;
