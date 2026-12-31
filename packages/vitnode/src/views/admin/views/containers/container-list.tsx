import type { AnyContentContainerDefinition } from "@vitnode/api/content/containers/types";

import {
  closestCenter,
  DndContext,
  DragOverlay,
  MeasuringStrategy,
} from "@dnd-kit/core";
import {
  SortableContext,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import {
  ArrowsInLineVerticalIcon,
  CaretUpDownIcon,
  XIcon,
} from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import { AnimatePresence, useReducedMotion } from "motion/react";
import { useLocale, useTranslations } from "use-intl";

import { MotionFeatures } from "@/components/motion-features";
import {
  SettingsNoResults,
  SettingsSearchContext,
  SettingsSearchInput,
} from "@/components/settings-panel/search";
import { ActionSwapIcon, ActionSwapText } from "@/components/ui/action-swap";
import { Button } from "@/components/ui/button";
import { Card, CardFooter, CardPanel } from "@/components/ui/card";
import { SlidingNumber } from "@/components/ui/sliding-number";
import { DragLift } from "@/lib/dnd/drag-lift";
import {
  DRAG_OVERLAY_LIFT_CLASS,
  LIFTED_DROP_ANIMATION,
} from "@/lib/dnd/drag-motion";
import { getIntlRuntime } from "@/tanstack/i18n/runtime";

import type {
  ContainerRowActions,
  ContainerRowPermissions,
} from "./container-row";
import type { ContainerTree } from "./use-container-tree";

import { contentNounArgs } from "../content/content-labels";
import { ContainerDragChip, SortableContainerRow } from "./container-row";
import { containerPublicHref, containerSlugIn } from "./container-slug-url";
import { useContainerDrag } from "./use-container-drag";

const ContainerListToolbar = ({
  plural,
  tree: { collapsed, parentIds, query, search, setSearch, toggleAll },
}: {
  plural: string;
  tree: ContainerTree;
}) => {
  const t = useTranslations("core.containers");
  const toggle = query ? "clear" : collapsed.size > 0 ? "expand" : "collapse";
  const toggleLabel = t(
    toggle === "clear"
      ? "list.clearSearch"
      : toggle === "expand"
        ? "list.expandAll"
        : "list.collapseAll",
  );

  return (
    <header className="@container/tools flex items-center gap-2 p-2 sm:p-3">
      <div className="min-w-0 flex-1">
        <SettingsSearchInput
          label={t("list.search", contentNounArgs(plural))}
          value={search}
          onValueChange={setSearch}
        />
      </div>
      {parentIds.length > 0 || query ? (
        <Button
          aria-label={toggleLabel}
          className="@max-xs/tools:size-8 @max-xs/tools:p-0"
          onClick={() => {
            if (query) setSearch("");
            else toggleAll();
          }}
          size="sm"
          variant="outline"
        >
          <ActionSwapIcon value={toggle}>
            {query ? (
              <XIcon aria-hidden />
            ) : collapsed.size > 0 ? (
              <CaretUpDownIcon aria-hidden />
            ) : (
              <ArrowsInLineVerticalIcon aria-hidden />
            )}
          </ActionSwapIcon>
          <ActionSwapText className="@max-xs/tools:hidden" value={toggle}>
            {toggleLabel}
          </ActionSwapText>
        </Button>
      ) : null}
    </header>
  );
};

const ContainerListSummary = ({
  tree: { ordered, query, rules, shown },
}: {
  tree: ContainerTree;
}) => {
  const t = useTranslations("core.containers");

  return (
    <p className="text-muted-foreground text-sm leading-relaxed text-pretty tabular-nums">
      {query
        ? t.rich("list.showing", {
            shown: () => <SlidingNumber value={shown.length} />,
            total: () => <SlidingNumber value={ordered.length} />,
          })
        : [
            t("list.summary", { count: ordered.length }),
            rules.hierarchy
              ? t("list.depth", { max: rules.maxDepth })
              : t("list.flat"),
            ...(rules.mode === "alphabetical" ? [t("list.sorted")] : []),
          ].join(" · ")}
    </p>
  );
};

/** The searchable tree of containers, rearranged by dragging. */
export const ContainerList = ({
  actions,
  definition,
  icon,
  permissions,
  plural,
  tree,
}: {
  actions: ContainerRowActions;
  definition: AnyContentContainerDefinition;
  icon?: React.ReactNode;
  permissions: ContainerRowPermissions;
  plural: string;
  tree: ContainerTree;
}) => {
  const t = useTranslations("core.containers");
  const tGlobal = useTranslations("core.global");
  const locale = useLocale();
  const { localeRouting: routing } = getIntlRuntime();
  const reduceMotion = useReducedMotion();
  const drag = useContainerDrag(tree);
  const { activeDescendants, activeId, activeRecord, projection, visible } =
    drag;
  const {
    childCounts,
    collapsed,
    isMoving,
    movesOf,
    parentIds,
    query,
    rules,
    shown,
  } = tree;

  return (
    <Card
      render={<section />}
      aria-busy={isMoving}
      aria-label={t("list.label", { name: plural })}
    >
      <ContainerListToolbar plural={plural} tree={tree} />

      <CardPanel>
        <SettingsSearchContext value={query}>
          {shown.length === 0 ? (
            <div className="px-4 py-10">
              <SettingsNoResults
                title={tGlobal("no_results.title")}
                description={tGlobal("no_results.desc")}
              />
            </div>
          ) : null}
          <DndContext
            collisionDetection={closestCenter}
            id={`admin-containers-${definition.id}`}
            measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}
            {...drag.contextProps}
          >
            <SortableContext
              items={visible.map(record => record.id)}
              strategy={verticalListSortingStrategy}
            >
              <MotionFeatures>
                <ul className="flex flex-col">
                  <AnimatePresence initial={false}>
                    {visible.map(record => {
                      const isActive = record.id === activeId;
                      const slug = containerSlugIn(record, locale);

                      return (
                        <SortableContainerRow
                          actions={actions}
                          canAddChild={
                            permissions.canCreate &&
                            rules.hierarchy &&
                            record.depth < rules.maxDepth
                          }
                          childCount={childCounts.get(record.id) ?? 0}
                          container={record}
                          depth={
                            isActive && projection
                              ? projection.depth
                              : record.depth
                          }
                          disabled={isMoving}
                          hasExpanders={!query && parentIds.length > 0}
                          icon={icon}
                          isCollapsed={collapsed.has(record.id)}
                          isInvalidDrop={
                            isActive && projection?.check.kind === "invalid"
                          }
                          key={record.id}
                          movesOf={movesOf}
                          permissions={permissions}
                          slug={slug}
                          publicHref={containerPublicHref({
                            definition,
                            locale,
                            routing,
                            slug,
                          })}
                        />
                      );
                    })}
                  </AnimatePresence>
                </ul>
              </MotionFeatures>
            </SortableContext>

            <DragOverlay
              dropAnimation={reduceMotion ? null : LIFTED_DROP_ANIMATION}
            >
              {activeRecord ? (
                <DragLift>
                  <div className={cn("rounded-lg", DRAG_OVERLAY_LIFT_CLASS)}>
                    <ContainerDragChip
                      container={activeRecord}
                      depth={projection?.depth ?? activeRecord.depth}
                      descendants={activeDescendants.length}
                      icon={icon}
                      isInvalidDrop={projection?.check.kind === "invalid"}
                    />
                  </div>
                </DragLift>
              ) : null}
            </DragOverlay>
          </DndContext>
        </SettingsSearchContext>
      </CardPanel>
      <CardFooter>
        <ContainerListSummary tree={tree} />
      </CardFooter>
    </Card>
  );
};
