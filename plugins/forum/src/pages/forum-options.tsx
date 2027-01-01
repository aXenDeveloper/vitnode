import type { CascaderOption } from "@vitnode/core/components/ui/cascader";

import { parseContentContainerColor } from "@vitnode/api/content/containers/color";

import { ForumIcon } from "./forum-ui";

interface ForumNode {
  color?: null | string;
  description?: null | string;
  /** Shown, but not to be picked or opened. */
  disabled?: boolean;
  icon?: null | string;
  id: number;
  name: string;
  parentId: null | number;
  position: number;
}

/**
 * Forums as cascader options, siblings in their manual order: each with its
 * icon, its color for the row's tint and its description.
 */
export const forumOptions = (
  forums: readonly ForumNode[],
): CascaderOption[] => {
  const byParent = Map.groupBy(forums, forum => forum.parentId);
  const below = (parentId: null | number): CascaderOption[] =>
    (byParent.get(parentId) ?? [])
      .sort((a, b) => a.position - b.position)
      .map(({ color, description, disabled, icon, id, name }) => {
        const children = below(id);

        return {
          children: children.length > 0 ? children : undefined,
          color: parseContentContainerColor(color),
          description,
          disabled,
          icon: (
            <ForumIcon
              className="size-7 rounded-md text-sm [&_svg]:size-3.5"
              color={color}
              icon={icon}
            />
          ),
          label: name,
          value: String(id),
        };
      });

  return below(null);
};
