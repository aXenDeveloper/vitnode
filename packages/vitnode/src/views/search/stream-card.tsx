import {
  ArrowUpRightIcon,
  ChatsIcon,
  EyeIcon,
} from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import { useTranslations } from "use-intl";

import { DateFormat } from "@/components/date-format";
import { ContentTagLinks } from "@/components/tags/tag-links";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { SlidingNumber } from "@/components/ui/sliding-number";
import { UserFormat } from "@/components/user-format";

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
import { ResultPictures } from "./timeline-card";

export const StreamCard = ({ item }: { item: SearchResultItem }) => {
  const t = useTranslations("core.search");
  const pattern = useSearchHighlight();
  const authors = authorsOf(item);
  const { icon: Icon, labelKey } = getSearchTypeRenderer(
    item.itemType,
    item.metadata,
  );
  const activity = activityOf(item);
  const reply = activity?.key === "activity.commented";
  const title = reply ? activity.context.title : item.title;
  const href = reply ? (activity.context.url ?? item.url) : item.url;
  const body = item.content.trim();
  // Some indexes prepend the headline. A reply is always its own text.
  const text =
    !reply && body.startsWith(title) && /^\s/.test(body.slice(title.length))
      ? body.slice(title.length).trimStart()
      : body;
  const excerpt = searchSnippetAround(text, pattern, 420);
  const { replies, views } = item.preview ?? {};
  const compact =
    reply &&
    !excerpt &&
    !item.image &&
    !item.preview?.media.length &&
    !item.tags?.length &&
    replies === undefined &&
    views === undefined;

  return (
    <Card render={<article />}>
      <header className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2">
        {authors.map((author, index) => (
          <UserFormat
            avatar={index === 0}
            avatarSize={32}
            className="min-w-0 font-semibold"
            format
            key={author.id}
            link
            user={{ ...author, role: author.role ?? { color: null } }}
          />
        ))}
        <span className="text-muted-foreground inline-flex min-w-0 items-center gap-1">
          <Icon aria-hidden className="size-4 shrink-0" weight="duotone" />
          {activity?.key === "activity.posted_in" ? (
            <ActivityLink href={activity.context.url}>
              {activity.context.title}
            </ActivityLink>
          ) : (
            t(labelKey)
          )}
        </span>
        <ItemHiddenIcon className="size-4" focusable item={item} />
        {!item.isPublic && !item.isHidden && (
          <Badge variant="warning">{t("draft")}</Badge>
        )}
        <span className="text-muted-foreground ms-auto">
          <DateFormat date={item.createdAt} />
        </span>
      </header>
      <CardContent
        className={cn(
          "flex min-w-0 flex-col p-0",
          compact ? "sm:flex-row sm:items-center" : "gap-3",
        )}
      >
        <div
          className={cn(
            "flex min-w-0 flex-1 flex-col gap-2 px-4 pt-3",
            compact && "sm:pb-3",
          )}
        >
          <h2
            className={cn(
              "leading-snug text-pretty",
              reply
                ? "text-muted-foreground text-sm font-medium"
                : "text-lg font-semibold tracking-tight sm:text-xl",
            )}
          >
            {href ? (
              <ResultLink
                className="underline-offset-4 hover:underline"
                href={href}
              >
                <span {...resultTitlePart(href)}>
                  <Highlight text={title} />
                </span>
              </ResultLink>
            ) : (
              <Highlight text={title} />
            )}
          </h2>
          {excerpt && (reply || text !== title) && (
            <p className="line-clamp-5 text-base leading-relaxed text-pretty">
              <Highlight text={excerpt} />
            </p>
          )}
          <ResultPictures cover item={item} />
          <ContentTagLinks tags={item.tags} />
        </div>
        {(item.url || replies !== undefined || views !== undefined) && (
          <footer
            className={cn(
              "text-muted-foreground flex flex-wrap items-center gap-x-4 px-4 text-sm",
              compact ? "shrink-0" : "border-t",
            )}
          >
            {replies !== undefined && (
              <span className="inline-flex min-h-11 items-center gap-1.5">
                <ChatsIcon aria-hidden className="size-4" weight="duotone" />
                <span className="sr-only">{t("discover.replies")}</span>
                <SlidingNumber value={replies} />
              </span>
            )}
            {views !== undefined && (
              <span className="inline-flex min-h-11 items-center gap-1.5">
                <EyeIcon aria-hidden className="size-4" weight="duotone" />
                <span className="sr-only">{t("discover.views")}</span>
                <SlidingNumber value={views} />
              </span>
            )}
            {item.url && (
              <ResultLink
                className="text-foreground ms-auto inline-flex min-h-11 items-center gap-1 font-medium underline-offset-4 hover:underline"
                href={item.url}
              >
                {t(reply ? "streams.openReply" : "streams.read")}
                <ArrowUpRightIcon aria-hidden className="size-4" />
              </ResultLink>
            )}
          </footer>
        )}
      </CardContent>
    </Card>
  );
};
