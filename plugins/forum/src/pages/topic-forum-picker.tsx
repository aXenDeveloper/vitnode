import type { ItemAutoFormComponentProps } from "@vitnode/core/components/form/auto-form";
import type { CascaderOption } from "@vitnode/core/components/ui/cascader";

import { parseContentContainerColor } from "@vitnode/api/content/containers/color";
import { AutoFormCascader } from "@vitnode/core/components/form/fields/cascader";
import { cn } from "cn";
import { CheckIcon } from "lucide-react";
import React from "react";
import { useTranslations } from "use-intl";

import type { Forum } from "./forum-data";

import { ForumIcon } from "./forum-ui";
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
 * The forums as cascader options, siblings in their manual order: each with
 * its icon, its color for the row's tint and its description.
 */
const forumOptions = (
  forums: Forum[],
  parentId: null | number = null,
): CascaderOption[] =>
  forums
    .filter(forum => forum.parentId === parentId)
    .sort((a, b) => a.position - b.position)
    .map(forum => {
      const children = forumOptions(forums, forum.id);

      return {
        children: children.length > 0 ? children : undefined,
        color: parseContentContainerColor(forum.metadata.color),
        description: forum.metadata.description,
        icon: (
          <ForumIcon
            className="size-7 rounded-md text-sm [&_svg]:size-3.5"
            color={forum.metadata.color}
            icon={forum.metadata.icon}
          />
        ),
        label: forum.name,
        value: String(forum.id),
      };
    });

/**
 * A forum field: a drill-down picker through the forum tree with search, where
 * a forum with subforums can be chosen too ("Post in Gear"), the chosen forum
 * in its color on the trigger.
 */
export const ForumCascader = ({
  branchLabel,
  forums,
  ...props
}: ItemAutoFormComponentProps & {
  /** The row that picks a forum with subforums; "Post in {forum}" by default. */
  branchLabel?: (forum: string) => string;
  forums: Forum[];
}) => {
  const t = useTranslations("@vitnode/forum.topics.form.forum");
  const options = React.useMemo(() => forumOptions(forums), [forums]);

  return (
    <AutoFormCascader
      {...props}
      branchLabel={option =>
        branchLabel
          ? branchLabel(option.label)
          : t("post_in", { forum: option.label })
      }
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

/**
 * The composer's forum field: the forum picker, chips for the forums where
 * similar topics live, and the chosen forum's description.
 */
export const TopicForumField = ({
  forums,
  title,
  ...props
}: ItemAutoFormComponentProps & { forums: Forum[]; title: string }) => {
  const t = useTranslations("@vitnode/forum.topics.form.forum");
  const { items: similar } = useSimilarTopics(title);
  const value =
    typeof props.field.value === "string" ? props.field.value : undefined;
  const selected = forums.find(forum => String(forum.id) === value);
  const byId = new Map<null | number, Forum>(
    forums.map(forum => [forum.id, forum]),
  );
  const suggested = [...new Set(similar.map(topic => topic.forumId))]
    .map(id => byId.get(id))
    .filter(forum => forum !== undefined);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2">
        <ForumCascader {...props} forums={forums} />
      </div>
      {suggested.length > 0 ? (
        <div className="flex flex-col gap-2">
          <span className="text-muted-foreground text-xs leading-relaxed">
            {t("suggested")}
          </span>
          <div className="flex flex-wrap gap-1.5">
            {suggested.map(forum => {
              const isSelected = value === String(forum.id);

              return (
                <button
                  aria-pressed={isSelected}
                  className={cn(
                    "hover:bg-muted focus-visible:ring-ring/50 flex h-8 max-w-full min-w-0 items-center gap-1.5 rounded-full border ps-1 pe-2.5 text-xs font-medium transition-[background-color,border-color,scale] duration-150 ease-out outline-none focus-visible:ring-3 active:scale-[0.97]",
                    isSelected &&
                      "border-primary bg-primary/8 hover:bg-primary/10",
                  )}
                  key={forum.id}
                  onClick={() => {
                    props.field.onChange(String(forum.id));
                  }}
                  type="button"
                >
                  <ForumIcon
                    className="size-6 rounded-full text-xs [&_svg]:size-3"
                    color={forum.metadata.color}
                    icon={forum.metadata.icon}
                  />
                  <span className="truncate">{forum.name}</span>
                  {isSelected ? (
                    <CheckIcon
                      aria-hidden="true"
                      className="text-primary size-3.5 shrink-0"
                    />
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      <ForumDescription forum={selected} />
    </div>
  );
};
