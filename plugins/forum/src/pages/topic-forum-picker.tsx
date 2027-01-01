import type { ItemAutoFormComponentProps } from "@vitnode/core/components/form/auto-form";

import { CheckIcon } from "@phosphor-icons/react/ssr";
import { AutoFormCascader } from "@vitnode/core/components/form/fields/cascader";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import type { Forum } from "./forum-data";
import type { TopicDestination } from "./topic-destinations";

import { forumOptions } from "./forum-options";
import { ForumIcon } from "./forum-ui";
import { ForumFold } from "./topic-composer-ui";
import { useSimilarTopics } from "./topic-similar";

/** A forum's icon and name on one line; the name truncates. */
export const ForumLabel = ({ forum }: { forum: Forum }) => (
  <span className="flex min-w-0 items-center gap-2">
    <ForumIcon
      className="size-6 rounded-md text-sm [&_svg]:size-3.5"
      color={forum.metadata.color}
      icon={forum.metadata.icon}
    />
    <span className="truncate">{forum.name}</span>
  </span>
);

/**
 * A forum field: a drill-down picker through the forum tree with search, where
 * a forum with subforums can be chosen too ("Post in Gear"), the chosen forum
 * in its color on the trigger.
 */
export const ForumCascader = ({
  branchLabel,
  className,
  forums,
  ...props
}: ItemAutoFormComponentProps & {
  /** The row that picks a forum with subforums; "Post in {forum}" by default. */
  branchLabel?: (forum: string) => string;
  className?: string;
  forums: TopicDestination[];
}) => {
  const t = useTranslations("@vitnode/forum.topics.form.forum");
  const options = React.useMemo(
    () =>
      forumOptions(
        forums.map(({ id, label, metadata, name, parentId, position }) => ({
          color: metadata.color,
          description: metadata.description,
          icon: metadata.icon,
          id,
          name: label ?? name,
          parentId,
          position,
        })),
      ),
    [forums],
  );

  return (
    <AutoFormCascader
      {...props}
      branchLabel={option =>
        branchLabel
          ? branchLabel(option.label)
          : t("post_in", { forum: option.label })
      }
      className={className}
      display="stacked"
      label={t("label")}
      options={options}
      placeholder={t("placeholder")}
      searchable
      selectableBranches
      showClear={false}
    />
  );
};

/** The chosen forum's description under its picker; nothing without one. */
export const ForumDescription = ({ forum }: { forum: Forum | undefined }) =>
  forum?.metadata.description ? (
    <p className="text-muted-foreground border-t pt-3 text-xs leading-relaxed">
      {forum.metadata.description}
    </p>
  ) : null;

/** One forum where similar topics live; choosing it picks that forum. */
const SuggestedForumChip = ({
  forum,
  isSelected,
  onSelect,
}: {
  forum: Forum;
  isSelected: boolean;
  onSelect: () => void;
}) => (
  <button
    aria-pressed={isSelected}
    className={cn(
      "hover:bg-muted focus-visible:ring-ring/50 flex h-8 max-w-48 min-w-0 flex-none items-center gap-1.5 rounded-full border ps-1 pe-2.5 text-xs font-medium transition-[background-color,border-color,scale] duration-150 ease-out outline-none focus-visible:ring-3 focus-visible:ring-inset motion-safe:active:scale-97 pointer-coarse:h-11",
      isSelected && "border-primary bg-primary/8 hover:bg-primary/10",
    )}
    onClick={onSelect}
    type="button"
  >
    <ForumIcon
      className="size-6 rounded-full text-xs [&_svg]:size-3"
      color={forum.metadata.color}
      icon={forum.metadata.icon}
    />
    <span className="truncate">{forum.name}</span>
    <CheckIcon
      aria-hidden="true"
      className={cn(
        "text-primary size-3.5 shrink-0 transition-opacity duration-(--motion-swap)",
        !isSelected && "opacity-0",
      )}
    />
  </button>
);

/**
 * The composer's forum field: the forum picker, chips for the forums where
 * similar topics live, and the chosen forum's description.
 */
export const TopicForumField = ({
  forums,
  title,
  ...props
}: ItemAutoFormComponentProps & {
  /** The forums the viewer may start a topic in. */
  forums: TopicDestination[];
  title: string;
}) => {
  const t = useTranslations("@vitnode/forum.topics.form.forum");
  const { items: similar, searched } = useSimilarTopics(title);
  const value =
    typeof props.field.value === "string" ? props.field.value : undefined;
  const byId = React.useMemo(
    () => new Map(forums.map(forum => [String(forum.id), forum])),
    [forums],
  );
  const selected = byId.get(value ?? "");
  const suggested = [...new Set(similar.map(topic => topic.forumId))]
    .map(id => byId.get(String(id)))
    .filter(forum => forum !== undefined);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2">
        {/* As tall empty as with a forum under its parent's name. */}
        <ForumCascader
          {...props}
          className="*:min-h-14.5 md:*:min-h-13.5"
          forums={forums}
        />
      </div>
      {/* Always one row tall, chips or not, so results arriving or clearing
          never push the description and the frames below. */}
      <div className="flex flex-col gap-2">
        <span className="text-muted-foreground text-xs leading-relaxed">
          {t("suggested")}
        </span>
        {suggested.length > 0 ? (
          <div className="scroll-fade-x no-scrollbar flex h-8 min-w-0 gap-1.5 overflow-x-auto overscroll-x-contain pointer-coarse:h-11">
            {suggested.map(forum => (
              <SuggestedForumChip
                forum={forum}
                isSelected={value === String(forum.id)}
                key={forum.id}
                onSelect={() => {
                  props.field.onChange(String(forum.id));
                }}
              />
            ))}
          </div>
        ) : (
          <p className="text-muted-foreground flex h-8 min-w-0 items-center text-sm leading-relaxed pointer-coarse:h-11">
            <span className="truncate">
              {t(searched ? "suggested_none" : "suggested_idle")}
            </span>
          </p>
        )}
      </div>

      <ForumFold gap="3">
        {selected?.metadata.description ? (
          <ForumDescription forum={selected} />
        ) : null}
      </ForumFold>
    </div>
  );
};
