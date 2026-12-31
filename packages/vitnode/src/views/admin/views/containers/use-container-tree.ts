import type { UniqueIdentifier } from "@dnd-kit/core";

import React from "react";
import { toast } from "sonner";
import { useLocale, useTranslations } from "use-intl";

import type { ContentContainerManagerProps } from "./container-manager";
import type { AdminContentContainer } from "./container-request";
import type { ContainerRowMoves } from "./container-row";

import { containerLabel } from "./container-display";
import { contentContainerErrorKey } from "./container-query";
import { containerSlugIn } from "./container-slug-url";
import {
  applyContainerPlacements,
  canRearrangeContainers,
  checkContainerMove,
  containerChildCounts,
  containerParentTargets,
  containerSiblings,
  containerTreeRules,
  searchContainers,
  visibleContainers,
} from "./container-tree";

/**
 * The containers in their current order, with the search and the folded rows.
 * A move shows at once and is taken back when it could not be saved.
 */
export const useContainerTree = ({
  canEdit,
  definition,
  onMove,
  records,
}: Pick<ContentContainerManagerProps, "definition" | "onMove" | "records"> & {
  canEdit: boolean;
}) => {
  const t = useTranslations("core.containers");
  const locale = useLocale();
  const rules = containerTreeRules(definition);
  const [search, setSearch] = React.useState("");
  const query = search.trim();
  // Moving relative to hidden siblings would give a misleading drop position.
  const canMove = !query && canEdit && canRearrangeContainers(rules);

  const [ordered, setOrdered] = React.useState(records ?? []);
  const [synced, setSynced] = React.useState(records);
  if (synced !== records) {
    setSynced(records);
    setOrdered(records ?? []);
  }

  const [collapsed, setCollapsed] = React.useState<ReadonlySet<number>>(
    () => new Set(),
  );
  const [isMoving, startMoving] = React.useTransition();

  const childCounts = React.useMemo(
    () => containerChildCounts(ordered),
    [ordered],
  );
  const shown = React.useMemo(
    () =>
      query
        ? searchContainers(ordered, query, record =>
            containerSlugIn(record, locale),
          )
        : visibleContainers(ordered, collapsed),
    [collapsed, locale, ordered, query],
  );
  const parentIds = ordered
    .filter(record => (childCounts.get(record.id) ?? 0) > 0)
    .map(record => record.id);

  const recordOf = (id: null | number) =>
    ordered.find(record => record.id === id);
  const nameOf = (id: UniqueIdentifier) => {
    const record = recordOf(Number(id));

    return record ? containerLabel(record) : String(id);
  };

  const expand = (id: number) => {
    setCollapsed(current => {
      if (!current.has(id)) return current;
      const next = new Set(current);
      next.delete(id);

      return next;
    });
  };

  const commitMove = (move: {
    id: number;
    parentId: null | number;
    position: number;
  }) => {
    const name = nameOf(move.id);
    const check = checkContainerMove(ordered, move, rules);
    if (check.kind === "unchanged") return;
    if (check.kind === "invalid") {
      toast.error(t("list.moveFailed", { name }), {
        description: t(`errors.${check.code}`),
      });

      return;
    }

    const previous = ordered;
    setOrdered(applyContainerPlacements(ordered, check.placements, rules));
    if (move.parentId !== null) expand(move.parentId);

    startMoving(async () => {
      const result = await onMove(move);

      if ("error" in result) {
        setOrdered(previous);
        toast.error(t("list.moveFailed", { name }), {
          description: t(contentContainerErrorKey(result.error)),
        });

        return;
      }

      toast.success(t("list.moveSuccess", { name }), {
        description: t("list.moveSuccessDesc"),
      });
    });
  };

  const toggle = (id: number) => {
    setCollapsed(current => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);

      return next;
    });
  };

  const toggleAll = () => {
    setCollapsed(collapsed.size > 0 ? new Set() : new Set(parentIds));
  };

  const movesOf = (record: AdminContentContainer): ContainerRowMoves => {
    if (!canMove || isMoving) return null;
    const siblings = containerSiblings(ordered, record.parentId);
    const at = siblings.findIndex(entry => entry.id === record.id);
    const manual = rules.mode === "manual";

    return {
      canMoveDown: manual && at < siblings.length - 1,
      canMoveToRoot: rules.hierarchy && record.parentId !== null,
      canMoveUp: manual && at > 0,
      parents: containerParentTargets(ordered, record.id, rules),
    };
  };

  return {
    canMove,
    childCounts,
    collapsed,
    commitMove,
    expand,
    isMoving,
    movesOf,
    nameOf,
    ordered,
    parentIds,
    query,
    recordOf,
    rules,
    search,
    setSearch,
    shown,
    toggle,
    toggleAll,
  };
};

export type ContainerTree = ReturnType<typeof useContainerTree>;
