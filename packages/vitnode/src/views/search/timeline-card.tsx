import { ChatsIcon, EyeIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import { useFormatter, useTranslations } from "use-intl";

import { Avatar } from "@/components/avatar";
import { ContentTagLinks } from "@/components/tags/tag-links";
import { Badge } from "@/components/ui/badge";
import { LightboxGroup, LightboxImage } from "@/components/ui/lightbox";
import { SlidingNumber } from "@/components/ui/sliding-number";
import { userProfileHref } from "@/components/user-profile-href";

import type { SearchResultItem } from "./types";

import { getSearchTypeRenderer } from "./registry";
import {
  ActivityLink,
  activityOf,
  authorsOf,
  Highlight,
  ItemHiddenIcon,
  ResultLink,
  resultTitlePart,
} from "./search-feed-primitives";
import { searchSnippetAround, useSearchHighlight } from "./search-highlight";

// The full row owns the hover and focus shape. Author, context and image links sit above it.
const CARD_LINK =
  "timeline-link after:absolute after:inset-0 after:z-1 focus-visible:outline-none";

const Pictures = ({
  item,
  cover,
}: {
  cover: boolean;
  item: SearchResultItem;
}) => {
  const pictures =
    item.preview?.media.filter(asset => asset.kind === "image") ?? [];
  const { image } = item;
  if (image) {
    const index = pictures.findIndex(photo => photo.src === image.url);
    const primary =
      index >= 0
        ? pictures.splice(index, 1)[0]
        : {
            kind: "image" as const,
            src: image.url,
            alt: item.title,
            width: image.width ?? null,
            height: image.height ?? null,
            placeholder: null,
            variants: [],
          };
    pictures.unshift(primary);
  }
  if (!pictures.length) return null;
  return (
    <LightboxGroup label={item.title}>
      <div
        className={cn(
          "pointer-events-none relative z-10 flex min-w-0 flex-wrap items-center gap-y-1",
          cover && "w-full gap-y-2.5",
        )}
      >
        {pictures.slice(0, 4).map((photo, index) => (
          <LightboxImage
            alt={photo.alt || item.title}
            className={cn(
              "group/photo bg-muted text-muted-foreground outline-foreground/10 focus-visible:ring-ring pointer-events-auto relative shrink-0 overflow-hidden rounded-xl outline-1 -outline-offset-1 focus-visible:z-10 motion-safe:transition-transform motion-safe:duration-150 motion-safe:ease-out motion-safe:active:scale-98",
              cover && index === 0
                ? "aspect-video w-full rounded-2xl @2xl:aspect-5/2"
                : "ring-card size-12 shadow-xs ring-2 hover:z-10 motion-safe:hover:-translate-y-0.5 @2xl:size-14",
              index > (cover ? 1 : 0) && "-ms-2",
            )}
            height={photo.height ?? undefined}
            imageClassName="size-full object-cover motion-safe:transition-transform motion-safe:duration-200 motion-safe:ease-out motion-safe:group-hover/photo:scale-103"
            key={photo.src + String(index)}
            placeholder={photo.placeholder}
            sizes={cover && !index ? "(min-width: 48rem) 640px, 85vw" : "96px"}
            src={photo.src}
            variants={photo.variants}
            width={photo.width ?? undefined}
          />
        ))}
      </div>
    </LightboxGroup>
  );
};

/** Activity text and media. The rail supplies the content type and event icon. */
export const TimelineCard = ({
  item,
  ownerId,
}: {
  item: SearchResultItem;
  ownerId?: number;
}) => {
  const pattern = useSearchHighlight();
  const format = useFormatter();
  const t = useTranslations("core.search");
  const authors = authorsOf(item);
  const own = authors.length === 1 && authors[0].id === ownerId;
  const { labelKey, activityKey } = getSearchTypeRenderer(
    item.itemType,
    item.metadata,
  );
  const activity = activityOf(item);
  const reply = activity?.key === "activity.commented";
  const topic = activityKey === "activity.posted_in";
  const title = reply ? activity.context.title : item.title;
  const parent = reply ? activity.context.url : null;
  const body = item.content.trim();
  const excerpt = searchSnippetAround(
    !reply &&
      body.startsWith(item.title) &&
      /^\s/.test(body.slice(item.title.length))
      ? body.slice(item.title.length).trimStart()
      : body,
    pattern,
    pattern ? 180 : 280,
  );
  const { views, replies, media } = item.preview ?? {};
  const date = new Date(item.createdAt);
  const time = (
    <time
      className="text-muted-foreground shrink-0 text-sm tabular-nums"
      dateTime={date.toISOString()}
      suppressHydrationWarning
    >
      {format.dateTime(date, { hour: "numeric", minute: "2-digit" })}
    </time>
  );

  return (
    <article className="min-w-0 px-3 @2xl:px-4">
      <div className="flex min-w-0 flex-col gap-1.5 py-4">
        <div className="flex items-start justify-between gap-3">
          <h3 className="text-muted-foreground text-sm leading-relaxed text-pretty">
            <ItemHiddenIcon
              className="relative z-10 inline size-4"
              focusable
              item={item}
            />
            {!item.isPublic && <Badge variant="warning">{t("draft")}</Badge>}
            {!own && authors.length ? (
              <>
                <Avatar
                  alt=""
                  className="me-1.5 inline-flex align-middle"
                  size={22}
                  user={authors[0]}
                />
                {authors.map((author, i) => (
                  <span key={author.id}>
                    {i > 0 && ", "}
                    <ResultLink
                      className="text-foreground focus-visible:outline-ring relative z-10 rounded-sm py-1 font-semibold underline-offset-4 hover:underline"
                      href={userProfileHref(author.nameCode)}
                    >
                      {author.name}
                    </ResultLink>
                  </span>
                ))}{" "}
                {t(
                  reply
                    ? "discover.commented"
                    : topic
                      ? "discover.started"
                      : "discover.published",
                )}{" "}
              </>
            ) : (
              <>{t(labelKey)} · </>
            )}
            {parent && item.url && parent !== item.url ? (
              <>
                <ActivityLink href={parent}>
                  <span {...resultTitlePart(parent)}>
                    <Highlight text={title} />
                  </span>
                </ActivityLink>
                <ResultLink className={CARD_LINK} href={item.url}>
                  <span className="sr-only">
                    {t(labelKey)} · {title}
                  </span>
                </ResultLink>
              </>
            ) : item.url ? (
              <ResultLink
                className={cn(
                  CARD_LINK,
                  "text-foreground font-medium underline-offset-4 hover:underline",
                )}
                href={item.url}
              >
                <span {...resultTitlePart(item.url)}>
                  <Highlight text={title} />
                </span>
              </ResultLink>
            ) : (
              <Highlight text={title} />
            )}
            {topic && activity?.context.url && (
              <>
                {" "}
                ·{" "}
                <ResultLink
                  className="relative z-10 underline-offset-4 hover:underline"
                  href={activity.context.url}
                >
                  <span {...resultTitlePart(activity.context.url)}>
                    <Highlight text={activity.context.title} />
                  </span>
                </ResultLink>
              </>
            )}
          </h3>
          <span className="hidden shrink-0 @2xl:block">{time}</span>
        </div>
        {excerpt && excerpt !== item.title && (
          <p
            className={cn(
              "text-muted-foreground text-sm leading-relaxed",
              pattern ? "line-clamp-4" : "line-clamp-2",
            )}
          >
            <Highlight text={excerpt} />
          </p>
        )}
        {/* Above the row's link, so a tag opens its search, not the result. */}
        <ContentTagLinks className="relative z-10" tags={item.tags} />
        <div
          className={cn(
            "flex flex-wrap items-center justify-between gap-2",
            item.image || media?.length
              ? "pt-1"
              : views === undefined && "@2xl:hidden",
          )}
        >
          <Pictures cover={!activityKey} item={item} />
          {views !== undefined && replies !== undefined && (
            <span className="text-muted-foreground inline-flex items-center gap-3 text-sm">
              <span className="inline-flex items-center gap-1">
                <ChatsIcon aria-hidden className="size-3.5" weight="duotone" />
                <span className="sr-only">{t("discover.replies")}</span>
                <SlidingNumber value={replies} />
              </span>
              <span className="inline-flex items-center gap-1">
                <EyeIcon aria-hidden className="size-3.5" weight="duotone" />
                <span className="sr-only">{t("discover.views")}</span>
                <SlidingNumber value={views} />
              </span>
            </span>
          )}
          <span className="ms-auto @2xl:hidden">{time}</span>
        </div>
      </div>
    </article>
  );
};
