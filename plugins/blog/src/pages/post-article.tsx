import type { RichTextNodeRenderer } from "@vitnode/core/components/rich-text";

import {
  ArrowLeftIcon,
  CaretDownIcon,
  EyeSlashIcon,
  TextAlignLeftIcon,
} from "@phosphor-icons/react/ssr";
import { Avatar } from "@vitnode/core/components/avatar";
import { DateFormat } from "@vitnode/core/components/date-format";
import { HiddenIcon } from "@vitnode/core/components/hidden-icon";
import { RichTextContent } from "@vitnode/core/components/rich-text";
import { TableOfContents } from "@vitnode/core/components/table-of-contents";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@vitnode/core/components/ui/alert";
import {
  Card,
  CardContent,
  CardHeader,
  CardIcon,
  CardTitle,
  CardFooter,
} from "@vitnode/core/components/ui/card";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@vitnode/core/components/ui/collapsible";
import {
  LightboxGroup,
  LightboxImage,
} from "@vitnode/core/components/ui/lightbox";
import { TooltipWithContent } from "@vitnode/core/components/ui/tooltip";
import { UserFormat } from "@vitnode/core/components/user-format";
import { UserPreview } from "@vitnode/core/components/user-preview";
import { richTextNodeElement } from "@vitnode/core/content/rich-text";
import { resolveImageAlt } from "@vitnode/core/lib/files/resolve-alt";
import { ContentViewCount } from "@vitnode/core/tanstack/content";
import { getIntlRuntime } from "@vitnode/core/tanstack/i18n";
import { HrefLink } from "@vitnode/core/tanstack/link";
import {
  sharedItemPart,
  sharedPagePart,
} from "@vitnode/core/tanstack/view-transitions";
import { cn } from "cn";
import React from "react";
import { useFormatter, useTranslations } from "use-intl";

import type { PostCategory } from "./post-categories";
import type { PostOutline } from "./post-outline";
import type { BlogPostDetail } from "./post-query";

import { BlogCategorySwatch } from "./blog-category-swatch";
import { BLOG_HREF, blogCategoryHref } from "./blog-list";
import { postOutline, postReadingMinutes } from "./post-outline";
import { RelatedArticles } from "./related-articles";

const EDITED_AFTER_MS = 60 * 60 * 1000;

/** The article fills the page beside a sidebar as wide as the forum's. */
const SIDEBAR_COLUMNS = "lg:grid-cols-[minmax(0,1fr)_20rem]";

export type BlogArticleItem = Pick<
  BlogPostDetail,
  | "authorId"
  | "categoryId"
  | "content"
  | "coverImage"
  | "coverImageAlt"
  | "id"
  | "publishedAt"
  | "title"
  | "updatedAt"
>;

const headingRenderer =
  (outline: PostOutline): RichTextNodeRenderer =>
  ({ children, node }) => {
    const element = richTextNodeElement(node);

    return React.createElement(
      element?.tag ?? "h2",
      {
        className: "scroll-mt-28 outline-none",
        id: outline.headingId(node),
        style: element?.style,
        tabIndex: -1,
      },
      children,
    );
  };

const PostCategories = ({ categories }: { categories: PostCategory[] }) => {
  const t = useTranslations("@vitnode/blog.post");
  if (categories.length === 0) return null;

  return (
    <ul
      aria-label={t("categories")}
      className="flex flex-wrap gap-1.5 pointer-coarse:gap-y-4"
      data-page-transition="back"
    >
      {categories.map(category => (
        <li className="max-w-full" key={category.id}>
          <HrefLink
            className="bg-muted text-foreground hover:bg-accent focus-visible:ring-ring/50 relative inline-flex h-6 max-w-full items-center gap-1.5 rounded-full px-2 text-xs font-medium transition-colors outline-none focus-visible:ring-3 pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-inset-y-2"
            href={blogCategoryHref(category.slug)}
            preload="intent"
          >
            <BlogCategorySwatch
              category={category}
              className="size-2 rounded-full"
              {...sharedItemPart(blogCategoryHref(category.slug), "avatar")}
            />
            <span
              className="truncate"
              {...sharedItemPart(blogCategoryHref(category.slug), "title")}
            >
              {category.name}
            </span>
          </HrefLink>
        </li>
      ))}
    </ul>
  );
};

const PostAuthors = ({ authors }: { authors: BlogArticleItem["authorId"] }) => {
  const t = useTranslations("@vitnode/blog.post");
  const format = useFormatter();
  if (authors.length === 0) return null;

  return (
    <div className="flex items-center gap-2.5" data-page-transition="forward">
      <span className="isolate flex shrink-0" {...sharedPagePart("avatar")}>
        {authors.map((author, index) => (
          <UserPreview
            className={cn("relative rounded-full", index > 0 && "-ms-2")}
            decorative
            key={author.id}
            nameCode={author.nameCode}
            style={{ zIndex: authors.length - index }}
          >
            <Avatar
              alt=""
              className="ring-card ring-2"
              size={28}
              user={author}
            />
          </UserPreview>
        ))}
      </span>
      <p className="text-start text-balance">
        <span className="sr-only">{t("by")} </span>
        {format.list(
          authors.map(author => (
            <UserFormat
              className="text-foreground align-bottom"
              format
              key={author.id}
              link
              title={author.name}
              user={author}
            />
          )),
          { type: "conjunction" },
        )}
      </p>
    </div>
  );
};

const PostDates = ({
  item,
  viewCount,
}: {
  item: BlogArticleItem;
  viewCount?: null | number;
}) => {
  const t = useTranslations("@vitnode/blog.post");
  const format = useFormatter();
  const minutes = React.useMemo(
    () => postReadingMinutes(item.content),
    [item.content],
  );
  const published = item.publishedAt ? new Date(item.publishedAt) : null;
  const updated = new Date(item.updatedAt);
  const isEdited =
    published !== null &&
    updated.getTime() - published.getTime() > EDITED_AFTER_MS;

  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 tabular-nums">
      {published ? (
        <>
          <span>
            <span className="sr-only">{t("published")} </span>
            <TooltipWithContent
              text={format.dateTime(published, {
                dateStyle: "full",
                timeStyle: "short",
              })}
            >
              <time dateTime={published.toISOString()}>
                {format.dateTime(published, { dateStyle: "long" })}
              </time>
            </TooltipWithContent>
          </span>
          <span aria-hidden="true">·</span>
        </>
      ) : null}
      {isEdited ? (
        <>
          <span>
            {t("edited")} <DateFormat date={updated} />
          </span>
          <span aria-hidden="true">·</span>
        </>
      ) : null}
      <span>{t("reading_time", { minutes })}</span>
      {viewCount === undefined ? null : (
        <>
          <span aria-hidden="true">·</span>
          {/* Holds its room until the count is in, so the byline stays put. */}
          <ContentViewCount
            className={viewCount === null ? "invisible" : undefined}
            value={viewCount ?? 0}
          />
        </>
      )}
    </p>
  );
};

/** "On this page" as a collapsible card above the body, where {@link PostSidebar} is hidden. */
const PostTocCollapsible = ({
  className,
  headings,
}: {
  className?: string;
  headings: PostOutline["headings"];
}) => {
  const t = useTranslations("@vitnode/blog.post");
  if (headings.length === 0) return null;

  return (
    <Collapsible
      className={cn(
        "bg-card text-card-foreground ring-border/50 rounded-xl p-1 ring-1",
        className,
      )}
    >
      <CollapsibleTrigger className="group flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-3 text-sm font-medium">
        <span className="flex items-center gap-2">
          <TextAlignLeftIcon
            aria-hidden="true"
            className="text-muted-foreground size-4 shrink-0"
          />
          {t("on_this_page")}
        </span>
        <CaretDownIcon
          aria-hidden="true"
          className="text-muted-foreground ease-fluid size-4 shrink-0 transition-transform duration-(--motion-collapse) group-data-panel-open:rotate-180 motion-reduce:transition-none"
        />
      </CollapsibleTrigger>
      <CollapsibleContent className="ease-fluid h-(--collapsible-panel-height) overflow-hidden transition-[height,opacity] duration-(--motion-collapse) data-ending-style:h-0 data-ending-style:opacity-0 data-starting-style:h-0 data-starting-style:opacity-0 motion-reduce:transition-[opacity]">
        <nav
          aria-label={t("on_this_page")}
          className="bg-popover text-popover-foreground rounded-lg p-3"
        >
          <TableOfContents headings={headings} />
        </nav>
      </CollapsibleContent>
    </Collapsible>
  );
};

const PostCover = ({
  hasSidebar,
  item,
  locale,
}: {
  hasSidebar: boolean;
  item: BlogArticleItem;
  locale: null | string;
}) => {
  if (!item.coverImage) return null;
  const { defaultLocale } = getIntlRuntime();

  return (
    <div className="overflow-hidden rounded-lg" {...sharedPagePart("cover")}>
      <LightboxImage
        alt={
          resolveImageAlt({
            alts: item.coverImage.alts,
            fallbackLocales: [defaultLocale],
            locale: locale ?? defaultLocale,
            occurrence: { alt: item.coverImageAlt },
          }).alt
        }
        className="w-full rounded-lg"
        height={item.coverImage.height}
        imageClassName="bg-muted aspect-video w-full rounded-lg object-cover outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10"
        priority
        sizes={
          hasSidebar
            ? "(min-width: 96rem) 73rem, (min-width: 80rem) 57rem, (min-width: 64rem) 41rem, calc(100vw - 2rem)"
            : "(min-width: 96rem) 94rem, (min-width: 80rem) 78rem, calc(100vw - 2rem)"
        }
        src={item.coverImage.url}
        width={item.coverImage.width}
      />
    </div>
  );
};

/** The article outline stays beside the article on wide screens. */
const PostSidebar = ({
  bottom,
  headings,
  top,
}: {
  bottom?: React.ReactNode;
  headings: PostOutline["headings"];
  top?: React.ReactNode;
}) => {
  const t = useTranslations("@vitnode/blog.post");
  const hasToc = headings.length > 0;
  const hasWidgets = top != null || bottom != null;
  if (!hasToc && !hasWidgets) return null;

  return (
    <aside className="hidden min-w-0 flex-col gap-4 lg:col-start-2 lg:row-start-1 lg:flex">
      {/* The top widgets scroll away; the list and the widgets under it
        stick together, so nothing slides beneath the list. */}
      {top}
      <div className="sticky top-24 flex flex-col gap-4">
        {hasToc ? (
          <Card size="sm" render={<nav aria-label={t("on_this_page")} />}>
            <CardHeader>
              <CardIcon>
                <TextAlignLeftIcon aria-hidden="true" />
              </CardIcon>
              <CardTitle>{t("on_this_page")}</CardTitle>
            </CardHeader>
            <CardContent className="max-h-[55dvh] overflow-y-auto overscroll-contain">
              <TableOfContents headings={headings} />
            </CardContent>
          </Card>
        ) : null}
        {bottom}
      </div>
    </aside>
  );
};

export const BlogArticle = ({
  beforeContent,
  categories,
  contentHeader,
  children,
  contentLocale,
  footer,
  hidden,
  item,
  elementRef,
  locale,
  meta,
  note,
  sidebarBottom,
  sidebarTop,
  top,
  viewCount,
}: {
  beforeContent?: React.ReactNode;
  categories: PostCategory[];
  contentHeader?: React.ReactNode;
  children?: React.ReactNode;
  contentLocale?: null | string;
  /** Attached to the `<article>`, e.g. `useAutoTranslation`'s `elementRef`. */
  elementRef?: (element: Element | null) => void;
  footer?: React.ReactNode;
  hidden: boolean;
  item: BlogArticleItem;
  locale: null | string;
  meta?: React.ReactNode;
  /** Rendered right under the body, e.g. an `AutoTranslateNote`. */
  note?: React.ReactNode;
  /**
   * Below "On this page" in the sidebar, e.g. a widget zone; sticks together
   * with the list. See `sidebarTop`.
   */
  sidebarBottom?: React.ReactNode;
  /**
   * Above "On this page" in a column beside the article on wide screens, e.g.
   * a widget zone; hidden below `lg`. Without it, `sidebarBottom` and any
   * headings, the article takes the full width.
   */
  sidebarTop?: React.ReactNode;
  /** Rendered above the header, across the full width, e.g. a widget zone. */
  top?: React.ReactNode;
  /**
   * Shown after the reading time; `null` keeps its room while it loads. Omit
   * for a preview or a hidden article.
   */
  viewCount?: null | number;
}) => {
  const t = useTranslations("@vitnode/blog.post");
  const outline = React.useMemo(
    () => postOutline(item.content),
    [item.content],
  );
  const nodes = React.useMemo(
    () => ({ heading: headingRenderer(outline) }),
    [outline],
  );
  const hasSidebar =
    outline.headings.length > 0 || sidebarTop != null || sidebarBottom != null;

  const header = (
    <header className="flex min-w-0 flex-col items-start gap-3">
      <HrefLink
        className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 group/back inline-flex min-h-11 items-center gap-2 rounded-md text-sm font-medium underline-offset-4 transition-colors outline-none hover:underline focus-visible:ring-3"
        data-page-transition="back"
        href={BLOG_HREF}
      >
        <ArrowLeftIcon
          aria-hidden="true"
          className="size-4 transition-transform duration-150 ease-out motion-safe:group-hover/back:-translate-x-0.5 motion-reduce:transition-none rtl:rotate-180"
        />
        {t("back")}
      </HrefLink>

      <PostCategories categories={categories} />

      <h1
        className="text-foreground max-w-full text-2xl leading-tight font-semibold tracking-tight text-balance wrap-anywhere sm:text-4xl"
        {...sharedPagePart("title")}
      >
        {hidden ? (
          <HiddenIcon
            className="me-3 size-7 align-middle md:size-9"
            label={t("hidden.label")}
          />
        ) : null}
        {item.title}
      </h1>
      {contentHeader}
    </header>
  );

  return (
    <article
      className="container mx-auto flex flex-col gap-4 px-4 py-3 md:py-5"
      lang={locale ?? undefined}
      ref={elementRef}
    >
      {top}
      <div
        className={cn(
          "grid min-w-0 grid-cols-1 gap-5",
          hasSidebar && SIDEBAR_COLUMNS,
        )}
      >
        <div className="flex min-w-0 flex-col gap-4">
          {header}
          {hidden ? (
            <Alert
              icon={<EyeSlashIcon aria-hidden weight="duotone" />}
              variant="warning"
            >
              <AlertTitle>{t("hidden.title")}</AlertTitle>
              <AlertDescription>{t("hidden.desc")}</AlertDescription>
            </Alert>
          ) : null}

          <PostTocCollapsible
            className="lg:hidden"
            headings={outline.headings}
          />

          <Card>
            <div className="text-muted-foreground flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-3 py-2.5 text-sm leading-relaxed">
              <PostAuthors authors={item.authorId} />
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <PostDates item={item} viewCount={viewCount} />
                {meta}
              </div>
            </div>
            <CardContent className="flex flex-col gap-5 p-0 text-base">
              {beforeContent}
              {/* The cover and the article's images open as one gallery. */}
              <LightboxGroup>
                <PostCover
                  hasSidebar={hasSidebar}
                  item={item}
                  locale={locale}
                />
                <div
                  className={cn(
                    "px-4 pb-5 sm:px-7 sm:pb-7",
                    !item.coverImage && "pt-5",
                  )}
                  data-blog-reading=""
                  lang={contentLocale ?? undefined}
                >
                  <RichTextContent
                    className="text-foreground leading-relaxed text-pretty"
                    content={item.content}
                    nodes={nodes}
                  />
                </div>
              </LightboxGroup>
              {note}
            </CardContent>
            {footer ? (
              <CardFooter className="justify-between gap-3">
                {footer}
              </CardFooter>
            ) : null}
          </Card>
          {!hidden && viewCount !== undefined ? (
            <RelatedArticles item={item} />
          ) : null}
        </div>

        <PostSidebar
          bottom={sidebarBottom}
          headings={outline.headings}
          top={sidebarTop}
        />

        {children ? (
          <div className="min-w-0 lg:col-start-1 lg:row-start-2">
            {children}
          </div>
        ) : null}
      </div>
    </article>
  );
};
