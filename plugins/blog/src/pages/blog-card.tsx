import type { ReactNode } from "react";

import { ImageIcon } from "@phosphor-icons/react/ssr";
import { Avatar } from "@vitnode/core/components/avatar";
import { HiddenIcon } from "@vitnode/core/components/hidden-icon";
import { UserFormat } from "@vitnode/core/components/user-format";
import { resolveImageAlt } from "@vitnode/core/lib/files/resolve-alt";
import { ContentViewCount } from "@vitnode/core/tanstack/content";
import { getIntlRuntime } from "@vitnode/core/tanstack/i18n";
import { HrefLink } from "@vitnode/core/tanstack/link";
import { sharedItemPart } from "@vitnode/core/tanstack/view-transitions";
import { cn } from "cn";
import { useFormatter, useLocale, useTranslations } from "use-intl";

import type { BlogIndexCategory, BlogPostCardData } from "./blog-queries";

import {
  BlogCategorySwatch,
  categoryBorder,
  categoryStyle,
} from "./blog-category-swatch";
import { blogPostHref } from "./blog-post-href";

export { BlogCategorySwatch, categoryBorder, categoryStyle };

type Categories = ReadonlyMap<number, BlogIndexCategory>;

const tag =
  "inline-flex h-7 max-w-full items-center gap-1.5 rounded-md border px-2 text-xs font-medium";

const BlogCategoryTags = ({
  categories,
  max,
  onImage = false,
  post,
}: {
  categories: Categories;
  max: number;
  onImage?: boolean;
  post: BlogPostCardData;
}) => {
  const t = useTranslations("@vitnode/blog.list");
  const labels = post.categoryId.flatMap(id => {
    const category = categories.get(id);

    return category ? [category] : [];
  });
  if (labels.length === 0) return null;

  const hidden = labels.length - max;

  return (
    <ul aria-label={t("categories")} className="flex min-w-0 flex-wrap gap-1.5">
      {labels.slice(0, max).map(category => (
        <li className="max-w-full" key={category.id}>
          <span
            className={cn(
              tag,
              onImage
                ? "bg-black/55 text-white backdrop-blur-sm"
                : "text-foreground",
            )}
            style={{
              ...categoryStyle(category),
              borderColor: onImage ? "var(--blog-category)" : categoryBorder,
            }}
          >
            <BlogCategorySwatch
              category={category}
              className={onImage ? "ring-white/25" : undefined}
            />
            <span className="truncate">{category.name}</span>
          </span>
        </li>
      ))}
      {hidden > 0 ? (
        <li
          className={cn(
            tag,
            "tabular-nums",
            onImage
              ? "border-white/30 bg-black/55 text-white backdrop-blur-sm"
              : "border-border text-muted-foreground",
          )}
        >
          <span aria-hidden="true">+{hidden}</span>
          <span className="sr-only">
            {t("more_categories", { count: hidden })}
          </span>
        </li>
      ) : null}
    </ul>
  );
};

const sharedCover = (post: BlogPostCardData) =>
  post.coverImage
    ? sharedItemPart(blogPostHref(post.friendlyUrl), "cover")
    : undefined;

type BlogPostAuthor = BlogPostCardData["authorId"][number];

const BlogPostAuthors = ({
  authors,
  onImage,
}: {
  authors: BlogPostAuthor[];
  onImage: boolean;
}): ReactNode => {
  const t = useTranslations("@vitnode/blog.list");
  const [first, second] = authors;
  const authorName = (author: BlogPostAuthor) => (
    <UserFormat
      className="max-w-full align-bottom"
      format={!onImage}
      user={author}
    />
  );

  if (authors.length === 2) {
    return t.rich("authors_two", {
      first: () => authorName(first),
      second: () => authorName(second),
    });
  }

  if (authors.length > 2) {
    return t.rich("authors_many", {
      count: authors.length - 1,
      first: () => authorName(first),
    });
  }

  return authorName(first);
};

const BlogPostByline = ({
  className,
  onImage = false,
  post,
  ringClassName,
  size = 24,
  viewCount,
}: {
  className?: string;
  onImage?: boolean;
  post: BlogPostCardData;
  ringClassName: string;
  size?: number;
  viewCount?: number;
}) => {
  const t = useTranslations("@vitnode/blog.list");
  const format = useFormatter();
  const { authorId: authors } = post;
  const published = post.publishedAt ? new Date(post.publishedAt) : null;

  return (
    <div
      className={cn(
        "flex min-w-0 items-center gap-2 text-sm leading-relaxed",
        className,
      )}
    >
      {authors.length > 0 ? (
        <>
          <span className="flex min-w-0 items-center gap-2">
            <span
              className="isolate flex shrink-0"
              {...sharedItemPart(blogPostHref(post.friendlyUrl), "avatar")}
            >
              {authors.map((author, index) => (
                <Avatar
                  alt=""
                  className={cn(
                    "relative ring-2",
                    ringClassName,
                    index > 0 && "-ms-2",
                  )}
                  key={author.id}
                  size={size}
                  style={{ zIndex: authors.length - index }}
                  user={author}
                />
              ))}
            </span>
            <span className="truncate">
              <span className="sr-only">{t("by")} </span>
              <BlogPostAuthors authors={authors} onImage={onImage} />
            </span>
          </span>
          {published ? <span aria-hidden="true">·</span> : null}
        </>
      ) : null}
      {published ? (
        <span className="shrink-0 tabular-nums">
          <span className="sr-only">{t("published")} </span>
          <time dateTime={published.toISOString()}>
            {format.dateTime(published, { dateStyle: "medium" })}
          </time>
        </span>
      ) : null}
      {viewCount === undefined ? null : (
        <>
          <span aria-hidden="true">·</span>
          <ContentViewCount className="tabular-nums" value={viewCount} />
        </>
      )}
    </div>
  );
};

const BlogPostCover = ({
  className,
  isPriority = false,
  post,
  sizes,
}: {
  className?: string;
  isPriority?: boolean;
  post: BlogPostCardData;
  sizes: string;
}) => (
  <div className={cn("bg-muted isolate overflow-hidden", className)}>
    {post.coverImage ? (
      <img
        alt={
          resolveImageAlt({
            alts: post.coverImage.alts,
            fallbackLocales: [getIntlRuntime().defaultLocale],
            locale: post.locale,
            occurrence: { alt: post.coverImageAlt },
          }).alt
        }
        className="size-full object-cover outline-1 -outline-offset-1 outline-black/10 transition-transform duration-300 ease-out group-hover:scale-[1.03] motion-reduce:transition-none dark:outline-white/10"
        decoding="async"
        fetchPriority={isPriority ? "high" : undefined}
        height={post.coverImage.height}
        loading={isPriority ? "eager" : "lazy"}
        sizes={sizes}
        src={post.coverImage.url}
        width={post.coverImage.width}
      />
    ) : (
      <div
        aria-hidden="true"
        className="text-muted-foreground/50 flex size-full items-center justify-center select-none"
      >
        <ImageIcon aria-hidden className="size-8" weight="duotone" />
      </div>
    )}
  </div>
);

const PostHiddenIcon = ({
  className,
  post,
}: {
  className?: string;
  post: BlogPostCardData;
}) => {
  const t = useTranslations("@vitnode/blog.list");

  return post.hidden ? (
    <HiddenIcon
      className={cn("relative z-10 me-1.5 align-middle", className)}
      label={t("hidden")}
    />
  ) : null;
};

const usePostLang = (post: BlogPostCardData) => {
  const locale = useLocale();

  return post.locale === locale ? undefined : post.locale;
};

const PostTitleLink = ({
  className,
  post,
}: {
  className?: string;
  post: BlogPostCardData;
}) => (
  <HrefLink
    className={cn(
      "underline-offset-4 group-hover:underline after:absolute after:inset-0 after:content-[''] focus-visible:outline-none",
      className,
    )}
    href={blogPostHref(post.friendlyUrl)}
    preload="viewport"
  >
    {post.title}
  </HrefLink>
);

const cardFocus =
  "has-[a:focus-visible]:ring-ring has-[a:focus-visible]:ring-offset-background has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-offset-2";

export const BlogPostTile = ({
  categories,
  className,
  isLead = false,
  post,
  viewCount,
}: {
  categories: Categories;
  className?: string;
  isLead?: boolean;
  post: BlogPostCardData;
  /** Loaded after hydration; the byline shows it once known. */
  viewCount?: number;
}) => {
  const lang = usePostLang(post);

  return (
    <article
      className={cn(
        "group relative isolate grid aspect-video overflow-clip rounded-xl bg-black",
        cardFocus,
        className,
      )}
      lang={lang}
    >
      <div
        className="absolute inset-0 -z-10 overflow-hidden rounded-xl"
        {...sharedCover(post)}
      >
        <BlogPostCover
          // White text sits on it, so a missing cover needs a dark ground.
          className={cn("size-full", !post.coverImage && "bg-neutral-500")}
          isPriority={isLead}
          post={post}
          sizes={
            isLead
              ? "(min-width: 64rem) 52rem, 100vw"
              : "(min-width: 64rem) 26rem, (min-width: 40rem) 33vw, 100vw"
          }
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-linear-to-t from-black/90 via-black/40 to-black/0"
        />
      </div>
      <div className="flex w-full min-w-0 flex-col justify-between gap-4 p-4 md:p-5">
        <BlogCategoryTags
          categories={categories}
          max={isLead ? 3 : 2}
          onImage
          post={post}
        />
        <div className="flex min-w-0 flex-col gap-2">
          <h3
            className={cn(
              "w-fit max-w-full font-semibold tracking-tight text-balance text-white",
              isLead
                ? "line-clamp-2 text-xl md:line-clamp-3 md:text-4xl"
                : "line-clamp-2 text-lg leading-snug",
            )}
            {...sharedItemPart(blogPostHref(post.friendlyUrl), "title")}
          >
            <PostHiddenIcon
              className={isLead ? "size-5 md:size-8" : "size-4"}
              post={post}
            />
            <PostTitleLink className="decoration-white/40" post={post} />
          </h3>
          <BlogPostByline
            className="flex-wrap gap-y-1 text-white/80"
            onImage
            post={post}
            ringClassName="ring-black/40"
            size={isLead ? 28 : 24}
            viewCount={viewCount}
          />
        </div>
      </div>
    </article>
  );
};

/**
 * One article in the `/blog` list: its cover beside up to three categories,
 * the title, and its authors, date and view count. The whole card is the link;
 * the title is its accessible name.
 */
export const BlogPostCard = ({
  categories,
  post,
  viewCount,
}: {
  categories: Categories;
  post: BlogPostCardData;
  /** Loaded after hydration; the byline shows it once known. */
  viewCount?: number;
}) => {
  const lang = usePostLang(post);

  return (
    <article
      className={cn(
        "group bg-card text-card-foreground relative grid grid-cols-1 gap-4 rounded-2xl p-2 shadow-xs ring-1 ring-black/5 transition-shadow duration-150 ease-out hover:shadow-md hover:ring-black/10 sm:grid-cols-[16rem_1fr] sm:gap-6 md:grid-cols-[18rem_1fr] dark:ring-white/10 dark:hover:ring-white/20",
        cardFocus,
      )}
      lang={lang}
    >
      <div
        className="relative isolate overflow-hidden rounded-lg"
        {...sharedCover(post)}
      >
        <div aria-hidden="true" className="aspect-video" />
        <BlogPostCover
          className="absolute inset-0"
          post={post}
          sizes="(min-width: 48rem) 18rem, (min-width: 40rem) 16rem, 100vw"
        />
      </div>
      <div className="flex min-w-0 flex-col gap-3 px-2 pb-2 sm:py-3 sm:pe-4">
        <BlogCategoryTags categories={categories} max={3} post={post} />
        <h3
          className="text-foreground line-clamp-3 w-fit max-w-full text-lg leading-snug font-semibold tracking-tight text-balance md:text-xl"
          {...sharedItemPart(blogPostHref(post.friendlyUrl), "title")}
        >
          <PostHiddenIcon className="size-5" post={post} />
          <PostTitleLink className="decoration-foreground/30" post={post} />
        </h3>
        <BlogPostByline
          className="text-muted-foreground mt-auto pt-1"
          post={post}
          ringClassName="ring-card"
          viewCount={viewCount}
        />
      </div>
    </article>
  );
};
