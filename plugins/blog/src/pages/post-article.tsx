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

import {
  BlogCategorySwatch,
  categoryBorder,
  categoryStyle,
} from "./blog-category-swatch";
import { BLOG_HREF, blogCategoryHref } from "./blog-list";
import { postOutline, postReadingMinutes } from "./post-outline";

const EDITED_AFTER_MS = 60 * 60 * 1000;

/** The reading column and, beside it, a sidebar as wide as the forum's. */
const SIDEBAR_COLUMNS =
  "lg:grid-cols-[minmax(0,48rem)_20rem] lg:justify-center";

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
      className="flex flex-wrap justify-center gap-1.5 pointer-coarse:gap-y-4"
      data-page-transition="back"
    >
      {categories.map(category => (
        <li className="max-w-full" key={category.id}>
          <HrefLink
            className="text-foreground hover:bg-accent focus-visible:ring-ring/50 relative inline-flex h-7 max-w-full items-center gap-1.5 rounded-md border px-2 text-xs font-medium transition-colors outline-none focus-visible:ring-3 pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-inset-y-2"
            href={blogCategoryHref(category.slug)}
            preload="intent"
            style={{ ...categoryStyle(category), borderColor: categoryBorder }}
          >
            <BlogCategorySwatch
              category={category}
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
              className="ring-background ring-2"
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
    <p className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 tabular-nums">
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
          {/* Holds its room until the count is in, so the centred row stays put. */}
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
        "bg-card text-card-foreground rounded-lg border",
        className,
      )}
    >
      <CollapsibleTrigger className="group flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-4 text-sm font-medium">
        <span className="flex items-center gap-2">
          <TextAlignLeftIcon
            aria-hidden="true"
            className="text-muted-foreground size-4 shrink-0"
          />
          {t("on_this_page")}
        </span>
        <CaretDownIcon
          aria-hidden="true"
          className="text-muted-foreground ease-fluid size-4 shrink-0 transition-transform duration-250 group-data-panel-open:rotate-180 motion-reduce:transition-none"
        />
      </CollapsibleTrigger>
      <CollapsibleContent className="ease-fluid h-(--collapsible-panel-height) overflow-hidden transition-[height,opacity] duration-250 data-ending-style:h-0 data-ending-style:opacity-0 data-ending-style:duration-180 data-starting-style:h-0 data-starting-style:opacity-0 motion-reduce:transition-[opacity]">
        <nav aria-label={t("on_this_page")} className="px-4 pb-4">
          <TableOfContents headings={headings} />
        </nav>
      </CollapsibleContent>
    </Collapsible>
  );
};

const PostCover = ({
  item,
  locale,
}: {
  item: BlogArticleItem;
  locale: null | string;
}) => {
  if (!item.coverImage) return null;
  const { defaultLocale } = getIntlRuntime();

  return (
    <div className="rounded-xl" {...sharedPagePart("cover")}>
      <LightboxImage
        alt={
          resolveImageAlt({
            alts: item.coverImage.alts,
            fallbackLocales: [defaultLocale],
            locale: locale ?? defaultLocale,
            occurrence: { alt: item.coverImageAlt },
          }).alt
        }
        className="w-full rounded-xl"
        height={item.coverImage.height}
        imageClassName="bg-muted aspect-video w-full rounded-xl object-cover outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10"
        priority
        sizes="(min-width: 64rem) 48rem, calc(100vw - 2rem)"
        src={item.coverImage.url}
        width={item.coverImage.width}
      />
    </div>
  );
};

/**
 * The column beside the article: "On this page" and the sidebar widgets. With
 * widgets it sits right of the article from `lg`, otherwise in the right
 * gutter of the centred layout from `xl`, where the gutter has room for it.
 */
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
    <aside
      className={cn(
        "hidden min-w-0 lg:row-start-1 lg:flex-col lg:gap-10",
        hasWidgets ? "lg:col-start-2 lg:flex" : "xl:col-start-3 xl:flex",
      )}
    >
      {/* The top widgets scroll away; the list and the widgets under it
        stick together, so nothing slides beneath the list. */}
      {top}
      <div className="sticky top-24 flex flex-col gap-10">
        {hasToc ? (
          <nav
            aria-label={t("on_this_page")}
            className="flex max-w-60 flex-col gap-4"
          >
            <p className="text-muted-foreground flex items-center gap-2 text-sm">
              <TextAlignLeftIcon
                aria-hidden="true"
                className="size-4 shrink-0"
              />
              {t("on_this_page")}
            </p>
            <TableOfContents headings={headings} />
          </nav>
        ) : null}
        {bottom}
      </div>
    </aside>
  );
};

export const BlogArticle = ({
  categories,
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
  categories: PostCategory[];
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
   * a widget zone; hidden below `lg`. While it or `sidebarBottom` is set, the
   * article moves from the centre to sit beside the column.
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
  const hasSidebar = sidebarTop != null || sidebarBottom != null;

  const header = (
    <header className="flex min-w-0 flex-col items-center gap-5 text-center">
      <HrefLink
        className="text-primary hover:text-primary/80 focus-visible:ring-ring/50 group/back inline-flex min-h-11 items-center gap-2 rounded-md text-sm font-medium transition-colors outline-none focus-visible:ring-3"
        data-page-transition="back"
        href={BLOG_HREF}
      >
        <ArrowLeftIcon
          aria-hidden="true"
          className="size-4 transition-transform duration-150 ease-out group-hover/back:-translate-x-0.5 motion-reduce:transition-none rtl:rotate-180"
        />
        {t("back")}
      </HrefLink>

      <PostCategories categories={categories} />

      <h1
        className="text-foreground max-w-4xl text-3xl leading-tight font-semibold tracking-tight text-balance sm:text-4xl md:text-5xl"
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

      <div className="text-muted-foreground flex flex-col items-center gap-3 text-sm leading-relaxed">
        <PostAuthors authors={item.authorId} />
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
          <PostDates item={item} viewCount={viewCount} />
          {meta}
        </div>
      </div>
    </header>
  );

  return (
    <article
      className="mx-auto flex w-full max-w-7xl flex-col gap-10 px-4 py-8 md:gap-14 md:py-12"
      lang={locale ?? undefined}
      ref={elementRef}
    >
      {top}
      {hasSidebar ? (
        <div className={cn("grid grid-cols-1 gap-10", SIDEBAR_COLUMNS)}>
          {header}
        </div>
      ) : (
        header
      )}

      <div
        className={cn(
          "grid grid-cols-1 gap-10",
          hasSidebar
            ? SIDEBAR_COLUMNS
            : "lg:grid-cols-[minmax(0,48rem)] lg:justify-center xl:grid-cols-[minmax(0,1fr)_minmax(0,48rem)_minmax(0,1fr)]",
        )}
      >
        <div
          className={cn(
            "flex min-w-0 flex-col gap-10 lg:row-start-1",
            hasSidebar ? "lg:col-start-1" : "xl:col-start-2",
          )}
        >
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
            className={hasSidebar ? "lg:hidden" : "xl:hidden"}
            headings={outline.headings}
          />

          {/* The cover and the article's images open as one gallery. */}
          <LightboxGroup>
            <PostCover item={item} locale={locale} />

            <div lang={contentLocale ?? undefined}>
              <RichTextContent
                className="text-foreground leading-relaxed text-pretty"
                content={item.content}
                nodes={nodes}
              />
            </div>
          </LightboxGroup>
          {note}

          {footer ? (
            <footer className="flex flex-wrap items-center justify-between gap-3 border-t pt-6">
              {footer}
            </footer>
          ) : null}
        </div>

        <PostSidebar
          bottom={sidebarBottom}
          headings={outline.headings}
          top={sidebarTop}
        />

        {children ? (
          <div
            className={cn(
              "min-w-0 lg:row-start-2",
              hasSidebar ? "lg:col-start-1" : "xl:col-start-2",
            )}
          >
            {children}
          </div>
        ) : null}
      </div>
    </article>
  );
};
