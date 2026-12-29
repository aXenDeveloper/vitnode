import type { Icon as PhosphorIcon } from "@phosphor-icons/react";
import type { ContentActivityEntry } from "@vitnode/api/content/activity";

import {
  FolderOpenIcon,
  LockIcon,
  LockOpenIcon,
  PencilSimpleIcon,
  TagIcon,
} from "@phosphor-icons/react/ssr";
import {
  CONTENT_ACTIVITY_CORE_PLUGIN_ID,
  zodContentActivityMoved,
  zodContentActivityRenamed,
  zodContentActivityTagsChanged,
} from "@vitnode/api/content/activity";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import { Avatar } from "@/components/avatar";
import { DateFormat } from "@/components/date-format";
import { Badge } from "@/components/ui/badge";
import { UserFormat } from "@/components/user-format";

/** How one activity entry looks: its icon and what the actor did. */
export interface ContentCommentActivityView {
  icon: PhosphorIcon;
  /** Follows the actor's name, such as "pinned this". */
  text: React.ReactNode;
}

/**
 * Draws a plugin's own activity entries, and may restyle the Content
 * Engine's. Return `null` to leave an entry to the default look; an entry
 * nobody draws is left out.
 */
export type ContentCommentsActivityRender = (
  entry: ContentActivityEntry,
) => ContentCommentActivityView | null;

const Strong = (chunks: React.ReactNode) => (
  <strong className="text-foreground font-medium">{chunks}</strong>
);

const TagList = ({ tags }: { tags: { id: number; label: string }[] }) => (
  <span className="inline-flex flex-wrap gap-1 align-middle">
    {tags.map(tag => (
      <Badge key={tag.id} variant="secondary">
        {tag.label}
      </Badge>
    ))}
  </span>
);

/** The default look of the Content Engine's own entries. */
const useCoreActivityView = (): ContentCommentsActivityRender => {
  const t = useTranslations("core.comments.activity");

  return entry => {
    if (entry.pluginId !== CONTENT_ACTIVITY_CORE_PLUGIN_ID) return null;
    switch (entry.action) {
      case "closed":
        return { icon: LockIcon, text: t("closed") };
      case "moved": {
        const moved = zodContentActivityMoved.safeParse(entry.data);
        const from = moved.success
          ? moved.data.from.flatMap(place => place.label ?? [])
          : [];
        const to = moved.success ? moved.data.to.label : null;

        return {
          icon: FolderOpenIcon,
          text:
            to !== null && from.length > 0
              ? t.rich("moved_from_to", {
                  from: from.join(", "),
                  strong: Strong,
                  to,
                })
              : to === null
                ? t("moved")
                : t.rich("moved_to", { strong: Strong, to }),
        };
      }
      case "renamed": {
        const renamed = zodContentActivityRenamed.safeParse(entry.data);
        if (!renamed.success) return null;

        return {
          icon: PencilSimpleIcon,
          text: t.rich("renamed", {
            from: renamed.data.from,
            old: chunks => <del className="text-foreground/80">{chunks}</del>,
            strong: Strong,
            to: renamed.data.to,
          }),
        };
      }
      case "reopened":
        return { icon: LockOpenIcon, text: t("reopened") };
      case "tags_changed": {
        const tags = zodContentActivityTagsChanged.safeParse(entry.data);
        if (!tags.success) return null;
        const { added, removed } = tags.data;
        const addedList = <TagList tags={added} />;
        const removedList = <TagList tags={removed} />;

        return {
          icon: TagIcon,
          text:
            added.length > 0 && removed.length > 0
              ? t.rich("tags_changed", {
                  added: () => addedList,
                  removed: () => removedList,
                })
              : added.length > 0
                ? t.rich("tags_added", { tags: () => addedList })
                : t.rich("tags_removed", { tags: () => removedList }),
        };
      }
      default:
        return null;
    }
  };
};

const ActivityEntry = ({
  entry,
  last,
  view,
}: {
  entry: ContentActivityEntry;
  last: boolean;
  view: ContentCommentActivityView;
}) => {
  const t = useTranslations("core.comments");
  const { actor } = entry;
  const Icon = view.icon;

  return (
    <li className="flex gap-3">
      <div className="flex w-8 shrink-0 flex-col items-center">
        <span className="bg-muted text-muted-foreground flex size-8 shrink-0 items-center justify-center rounded-full border">
          <Icon aria-hidden="true" className="size-4" weight="duotone" />
        </span>
        {last ? null : (
          <span aria-hidden="true" className="bg-border min-h-2 w-px flex-1" />
        )}
      </div>
      <p
        className={cn(
          "text-muted-foreground min-w-0 py-1 text-sm leading-relaxed text-pretty",
          !last && "pb-3",
        )}
      >
        {actor ? (
          <span className="inline-flex items-center gap-1.5 align-middle">
            <Avatar alt="" className="size-5" size={20} user={actor} />
            <UserFormat
              className="text-foreground font-semibold"
              format
              link
              user={actor}
            />
          </span>
        ) : (
          <span className="text-foreground font-semibold">
            {t("deleted_user")}
          </span>
        )}{" "}
        {view.text}
        <span aria-hidden="true"> · </span>
        <time className="tabular-nums" dateTime={entry.createdAt}>
          <DateFormat date={entry.createdAt} />
        </time>
      </p>
    </li>
  );
};

/**
 * A run of activity entries between two conversations, such as "Ada closed
 * this · 2h ago", joined by a thin line. Renders a list item, so place it in
 * the thread's `<ol>`; renders nothing when no entry has a look. `render`
 * draws a plugin's own entries (the Content Engine's have a default look).
 */
export const ContentCommentsActivity = ({
  className,
  entries,
  render,
  ...props
}: Omit<React.ComponentProps<"li">, "children"> & {
  entries: readonly ContentActivityEntry[];
  render?: ContentCommentsActivityRender;
}) => {
  const core = useCoreActivityView();
  const shown = entries.flatMap(entry => {
    const view = render?.(entry) ?? core(entry);

    return view ? [{ entry, view }] : [];
  });
  if (shown.length === 0) return null;

  return (
    <li {...props} className={cn("ps-4", className)}>
      <ol className="flex flex-col">
        {shown.map(({ entry, view }, index) => (
          <ActivityEntry
            entry={entry}
            key={entry.id}
            last={index === shown.length - 1}
            view={view}
          />
        ))}
      </ol>
    </li>
  );
};

/**
 * Splits `entries` (oldest first) into the runs that go before each
 * conversation, by time: oldest first, an entry goes before the first
 * conversation written after it; newest first, before the first one written
 * before it. `tail` is what comes after the last loaded conversation, shown
 * only once nothing more waits to load. Pure.
 */
export const placeContentActivity = (
  entries: readonly ContentActivityEntry[],
  times: readonly number[],
  order: "newest" | "oldest",
): { before: ContentActivityEntry[][]; tail: ContentActivityEntry[] } => {
  const sorted = order === "oldest" ? [...entries] : [...entries].toReversed();
  const before = times.map((): ContentActivityEntry[] => []);
  const tail: ContentActivityEntry[] = [];
  let next = 0;
  for (const entry of sorted) {
    const at = Date.parse(entry.createdAt);
    while (
      next < times.length &&
      (order === "oldest" ? times[next] <= at : times[next] >= at)
    ) {
      next += 1;
    }
    if (next < times.length) before[next].push(entry);
    else tail.push(entry);
  }

  return { before, tail };
};
