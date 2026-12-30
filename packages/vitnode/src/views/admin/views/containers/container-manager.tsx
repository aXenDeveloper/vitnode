import type {
  Announcements,
  DragEndEvent,
  DragMoveEvent,
  DragOverEvent,
  DragStartEvent,
  KeyboardCoordinateGetter,
  UniqueIdentifier,
} from "@dnd-kit/core";
import type { ContentContainerLabels } from "@vitnode/api/content/admin/containers";
import type {
  AnyContentContainerDefinition,
  ContentContainerContentDisposal,
} from "@vitnode/api/content/containers/types";

import {
  closestCenter,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MeasuringStrategy,
  TouchSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import {
  ArrowsInLineVerticalIcon,
  ArrowSquareOutIcon,
  CaretUpDownIcon,
  PlusIcon,
  TreeStructureIcon,
  XIcon,
} from "@phosphor-icons/react/ssr";
import { useQueryClient } from "@tanstack/react-query";
import { CONTENT_PERMISSIONS } from "@vitnode/api/content/const";
import { cn } from "cn";
import { AnimatePresence, useReducedMotion } from "motion/react";
import React from "react";
import { toast } from "sonner";
import { useLocale, useTranslations } from "use-intl";

import { MotionFeatures } from "@/components/motion-features";
import {
  SettingsNoResults,
  SettingsSearchContext,
  SettingsSearchInput,
} from "@/components/settings-panel/search";
import { useAdminStaffPermission } from "@/components/staff-permission/provider";
import { ActionSwapIcon, ActionSwapText } from "@/components/ui/action-swap";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardPanel, CardFooter } from "@/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { PageTitle } from "@/components/ui/page-title";
import { Skeleton } from "@/components/ui/skeleton";
import { SlidingNumber } from "@/components/ui/sliding-number";
import { DragLift } from "@/lib/dnd/drag-lift";
import {
  DRAG_OVERLAY_LIFT_CLASS,
  LIFTED_DROP_ANIMATION,
} from "@/lib/dnd/drag-motion";
import { FinePointerSensor } from "@/lib/dnd/sensors";
import { getIntlRuntime } from "@/tanstack/i18n/runtime";
import { isAdminRequestError } from "@/views/admin/admin-request";
import { ContentAccessDialog } from "@/views/admin/views/access/access-dialog";
import { LoadErrorEmpty } from "@/views/error/load-error";

import type {
  ContentContainerIconUpload,
  ContentContainerSave,
} from "./container-form-content";
import type { ContentContainerPoliciesSave } from "./container-policies-form";
import type {
  AdminContentContainer,
  ContentContainerMutationResult,
} from "./container-request";
import type { ContainerDropProjection } from "./container-tree";

import { contentNounArgs } from "../content/content-labels";
import {
  ContentContainerDeleteDialog,
  ContentContainerPoliciesSheet,
  ContentContainerSheet,
} from "./container-dialogs";
import { containerLabel } from "./container-display";
import {
  contentContainerErrorKey,
  invalidateContentContainers,
} from "./container-query";
import { contentContainerApiTarget } from "./container-request";
import {
  ContainerDragChip,
  type ContainerRowActions,
  type ContainerRowMoves,
  SortableContainerRow,
} from "./container-row";
import { containerSelectOptions } from "./container-select";
import { containerPublicHref, containerSlugIn } from "./container-slug-url";
import {
  applyContainerPlacements,
  canRearrangeContainers,
  checkContainerMove,
  CONTAINER_INDENTATION_PX,
  containerChildCounts,
  containerDescendants,
  containerParentTargets,
  containerSiblings,
  containerTreeRules,
  projectContainerDrop,
  rootContainerMove,
  searchContainers,
  shiftContainerMove,
  visibleContainers,
} from "./container-tree";

export interface ContentContainerManagerProps {
  definition: AnyContentContainerDefinition;
  error?: unknown;
  icon?: React.ReactNode;
  isPending: boolean;
  labels: ContentContainerLabels;
  onDelete: (
    id: number,
    content?: ContentContainerContentDisposal,
  ) => Promise<ContentContainerMutationResult<null>>;
  onMove: (move: {
    id: number;
    parentId: null | number;
    position: number;
  }) => Promise<ContentContainerMutationResult<null>>;
  onRetry: () => void;
  onSave: ContentContainerSave;
  onSavePolicies?: ContentContainerPoliciesSave;
  onUploadIcon: ContentContainerIconUpload;
  pluginId: string;
  records: AdminContentContainer[] | undefined;
}

const containerKeyboardCoordinates: KeyboardCoordinateGetter = (
  event,
  args,
) => {
  if (event.code === "ArrowLeft" || event.code === "ArrowRight") {
    event.preventDefault();

    return {
      x:
        args.currentCoordinates.x +
        (event.code === "ArrowRight"
          ? CONTAINER_INDENTATION_PX
          : -CONTAINER_INDENTATION_PX),
      y: args.currentCoordinates.y,
    };
  }

  return sortableKeyboardCoordinates(event, args);
};

const subscribeToNothing = () => () => undefined;
const getAnnouncementContainer = () => document.body;
const getNoAnnouncementContainer = () => null;

const ContainerListSkeleton = () => (
  <Card aria-hidden>
    <div className="flex items-center gap-3 p-3">
      <Skeleton className="h-9 flex-1" />
      <Skeleton className="h-9 w-28" />
    </div>
    <CardPanel>
      {["w-48", "w-40", "w-56", "w-36"].map((width, index) => (
        <div className="flex h-17 items-center gap-3 px-4" key={width}>
          {index % 2 === 1 ? <span className="w-6 shrink-0" /> : null}
          <Skeleton className="size-9 shrink-0 rounded-md" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <Skeleton className={cn("h-4 max-w-full", width)} />
            <Skeleton className="h-3 w-2/3" />
          </div>
        </div>
      ))}
    </CardPanel>
    <CardFooter>
      <Skeleton className="h-4 w-44" />
    </CardFooter>
  </Card>
);

const ContainerListError = ({
  error,
  onRetry,
  plural,
}: {
  error: unknown;
  onRetry: () => void;
  plural: string;
}) => {
  const t = useTranslations("core.containers.error");
  const forbidden = isAdminRequestError(error) && error.status === 403;

  return (
    <LoadErrorEmpty
      className="border"
      description={t(forbidden ? "forbidden" : "desc")}
      icon={<TreeStructureIcon aria-hidden weight="duotone" />}
      retry={forbidden ? undefined : { label: t("retry"), onClick: onRetry }}
      title={t("title", contentNounArgs(plural))}
    />
  );
};

const useOverlay = () => {
  const [state, setState] = React.useState<{
    id: null | number;
    isOpen: boolean;
    parentId: null | number;
    session: number;
  }>({ id: null, isOpen: false, parentId: null, session: 0 });

  return {
    ...state,
    setOpen: (isOpen: boolean) => {
      setState(current => ({ ...current, isOpen }));
    },
    show: (next: { id?: number; parentId?: null | number }) => {
      setState(current => ({
        id: next.id ?? null,
        isOpen: true,
        parentId: next.parentId ?? null,
        session: current.session + 1,
      }));
    },
  };
};

export const ContentContainerManager = ({
  definition,
  error,
  icon,
  isPending,
  labels,
  onDelete,
  onMove,
  onRetry,
  onSave,
  onSavePolicies,
  onUploadIcon,
  pluginId,
  records,
}: ContentContainerManagerProps) => {
  const t = useTranslations("core.containers");
  const tGlobal = useTranslations("core.global");
  const locale = useLocale();
  const { localeRouting: routing } = getIntlRuntime();
  const reduceMotion = useReducedMotion();
  const rules = containerTreeRules(definition);
  const permissionOf = (permission: string) => ({
    module: definition.admin.permissionModule,
    permission,
    plugin: pluginId,
  });
  const canCreate = useAdminStaffPermission(
    permissionOf(CONTENT_PERMISSIONS.create),
  );
  const canEdit = useAdminStaffPermission(
    permissionOf(CONTENT_PERMISSIONS.edit),
  );
  const canDelete = useAdminStaffPermission(
    permissionOf(CONTENT_PERMISSIONS.delete),
  );
  const [search, setSearch] = React.useState("");
  const query = search.trim();
  // Moving relative to hidden siblings would give a misleading drop position.
  const canMove = !query && canEdit && canRearrangeContainers(rules);
  const permissions = { canCreate, canDelete, canEdit, canMove };
  const { redirectField } = definition;
  // A container with a redirect is only a link, so nothing can be filed in it.
  const deleteTargets = React.useMemo(
    () =>
      containerSelectOptions(
        (records ?? []).filter(
          record =>
            redirectField === undefined || !record.metadata[redirectField],
        ),
      ),
    [records, redirectField],
  );

  const [ordered, setOrdered] = React.useState(records ?? []);
  const [synced, setSynced] = React.useState(records);
  if (synced !== records) {
    setSynced(records);
    setOrdered(records ?? []);
  }

  const [collapsed, setCollapsed] = React.useState<ReadonlySet<number>>(
    () => new Set(),
  );
  const [activeId, setActiveId] = React.useState<null | number>(null);
  const [overId, setOverId] = React.useState<null | number>(null);
  const [offsetLeft, setOffsetLeft] = React.useState(0);
  const [isMoving, startMoving] = React.useTransition();
  const sheet = useOverlay();
  const [sheetMode, setSheetMode] = React.useState<"create" | "edit">("create");
  const deleting = useOverlay();
  const policies = useOverlay();
  const access = useOverlay();
  const queryClient = useQueryClient();
  const announcementContainer = React.useSyncExternalStore(
    subscribeToNothing,
    getAnnouncementContainer,
    getNoAnnouncementContainer,
  );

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
  const activeDescendants = React.useMemo(
    () => (activeId === null ? [] : containerDescendants(ordered, activeId)),
    [activeId, ordered],
  );
  const visible = React.useMemo(() => {
    if (activeDescendants.length === 0) return shown;
    const travelling = new Set(activeDescendants.map(record => record.id));

    return shown.filter(record => !travelling.has(record.id));
  }, [activeDescendants, shown]);
  const parentIds = ordered
    .filter(record => (childCounts.get(record.id) ?? 0) > 0)
    .map(record => record.id);

  const recordOf = (id: null | number) =>
    ordered.find(record => record.id === id);
  const activeRecord = recordOf(activeId);
  const nameOf = (id: UniqueIdentifier) => {
    const record = recordOf(Number(id));

    return record ? containerLabel(record) : String(id);
  };

  const projectionFor = (
    target: null | number,
  ): ContainerDropProjection | null =>
    activeId !== null && target !== null
      ? projectContainerDrop({
          activeId,
          offsetLeft,
          overId: target,
          records: ordered,
          rules,
          visible,
        })
      : null;
  const projection = projectionFor(overId);

  const sensors = useSensors(
    useSensor(FinePointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 150, tolerance: 5 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: containerKeyboardCoordinates,
    }),
  );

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

  const describeDrop = (
    kind: "dropped" | "over",
    id: UniqueIdentifier,
    target: null | number,
  ): string => {
    const name = nameOf(id);
    const drop = projectionFor(target);
    if (!drop || drop.check.kind === "unchanged") {
      return t("dnd.unchanged", { name });
    }
    if (drop.check.kind === "invalid") {
      return t(`dnd.${kind}Invalid`, {
        name,
        reason: t(`errors.${drop.check.code}`),
      });
    }

    const values = {
      name,
      position: drop.position + 1,
      sorted: String(rules.mode === "alphabetical"),
    };

    return drop.parentId === null
      ? t(`dnd.${kind}Root`, values)
      : t(`dnd.${kind}Inside`, { ...values, parent: nameOf(drop.parentId) });
  };

  const announcements: Announcements = {
    onDragCancel: ({ active }) =>
      t("dnd.cancelled", { name: nameOf(active.id) }),
    onDragEnd: ({ active, over }) =>
      over
        ? describeDrop("dropped", active.id, Number(over.id))
        : t("dnd.cancelled", { name: nameOf(active.id) }),
    onDragOver: ({ active, over }) =>
      over ? describeDrop("over", active.id, Number(over.id)) : undefined,
    onDragStart: ({ active }) => t("dnd.started", { name: nameOf(active.id) }),
  };

  const reset = () => {
    setActiveId(null);
    setOverId(null);
    setOffsetLeft(0);
  };

  const onDragStart = ({ active }: DragStartEvent) => {
    setActiveId(Number(active.id));
    setOverId(Number(active.id));
    setOffsetLeft(0);
  };

  const onDragMove = ({ delta }: DragMoveEvent) => {
    setOffsetLeft(delta.x);
  };

  const onDragOver = ({ over }: DragOverEvent) => {
    setOverId(over ? Number(over.id) : null);
  };

  const onDragEnd = ({ over }: DragEndEvent) => {
    const dragged = activeId;
    const drop = over ? projectionFor(Number(over.id)) : null;
    reset();

    if (dragged === null || !drop) return;

    commitMove({
      id: dragged,
      parentId: drop.parentId,
      position: drop.position,
    });
  };

  const actions: ContainerRowActions = {
    onAddChild: parentId => {
      expand(parentId);
      setSheetMode("create");
      sheet.show({ parentId });
    },
    onDelete: id => {
      deleting.show({ id });
    },
    onEdit: id => {
      setSheetMode("edit");
      sheet.show({ id });
    },
    onMoveInside: (id, parentId) => {
      commitMove({ id, parentId, position: childCounts.get(parentId) ?? 0 });
    },
    onMoveToRoot: id => {
      const move = rootContainerMove(ordered, id);
      if (move) commitMove(move);
    },
    onAccess: definition.access.enabled
      ? id => {
          access.show({ id });
        }
      : undefined,
    onPolicies:
      definition.policies.enabled && onSavePolicies
        ? id => {
            policies.show({ id });
          }
        : undefined,
    onShift: (id, step) => {
      const move = shiftContainerMove(ordered, id, step);
      if (move) commitMove(move);
    },
    onToggle: id => {
      setCollapsed(current => {
        const next = new Set(current);
        if (next.has(id)) next.delete(id);
        else next.add(id);

        return next;
      });
    },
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

  const openCreate = () => {
    setSheetMode("create");
    sheet.show({});
  };

  const createButton = canCreate ? (
    <Button onClick={openCreate}>
      <PlusIcon aria-hidden />
      {t("create.title", contentNounArgs(labels.singular))}
    </Button>
  ) : null;

  const indexHref = containerPublicHref({ definition, locale, routing });
  const viewSiteButton = indexHref ? (
    // A real link, not `Button render`: that would announce it as a button.
    <a
      className={buttonVariants({ variant: "outline" })}
      href={indexHref}
      rel="noopener noreferrer"
      target="_blank"
    >
      <ArrowSquareOutIcon aria-hidden="true" />
      {t("list.viewIndex", contentNounArgs(labels.plural))}
      <span className="sr-only">{tGlobal("opens_in_new_tab")}</span>
    </a>
  ) : null;

  const toggle = query ? "clear" : collapsed.size > 0 ? "expand" : "collapse";
  const toggleLabel = t(
    toggle === "clear"
      ? "list.clearSearch"
      : toggle === "expand"
        ? "list.expandAll"
        : "list.collapseAll",
  );
  const renderBody = () => {
    if (records === undefined && isPending) return <ContainerListSkeleton />;

    if (records === undefined) {
      return (
        <ContainerListError
          error={error}
          onRetry={onRetry}
          plural={labels.plural}
        />
      );
    }

    if (ordered.length === 0) {
      return (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon" illustration="files">
              <TreeStructureIcon aria-hidden weight="duotone" />
            </EmptyMedia>
            <EmptyTitle className="text-balance">
              {t("empty.title", contentNounArgs(labels.plural))}
            </EmptyTitle>
            <EmptyDescription className="text-pretty">
              {t("empty.desc")}
            </EmptyDescription>
          </EmptyHeader>
          {createButton ? <EmptyContent>{createButton}</EmptyContent> : null}
        </Empty>
      );
    }

    return (
      <Card
        render={<section />}
        aria-busy={isMoving}
        aria-label={t("list.label", { name: labels.plural })}
      >
        <header className="@container/tools flex items-center gap-2 p-2 sm:p-3">
          <div className="min-w-0 flex-1">
            <SettingsSearchInput
              label={t("list.search", contentNounArgs(labels.plural))}
              value={search}
              onValueChange={setSearch}
            />
          </div>
          {parentIds.length > 0 || query ? (
            <Button
              aria-label={toggleLabel}
              className="@max-xs/tools:size-8 @max-xs/tools:p-0"
              onClick={() => {
                if (query) {
                  setSearch("");
                  return;
                }
                setCollapsed(
                  collapsed.size > 0 ? new Set() : new Set(parentIds),
                );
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
              accessibility={{
                announcements,
                container: announcementContainer ?? undefined,
                screenReaderInstructions: { draggable: t("dnd.instructions") },
              }}
              collisionDetection={closestCenter}
              id={`admin-containers-${definition.id}`}
              measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}
              onDragCancel={reset}
              onDragEnd={onDragEnd}
              onDragMove={onDragMove}
              onDragOver={onDragOver}
              onDragStart={onDragStart}
              sensors={sensors}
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
                              canCreate &&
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
        </CardFooter>
      </Card>
    );
  };

  const accessContainer = recordOf(access.id);
  const deletingContainer = recordOf(deleting.id);
  const titleCreateButton =
    records === undefined || ordered.length === 0 ? null : createButton;

  return (
    <>
      <PageTitle className="mb-0" desc={labels.desc} h1={labels.title}>
        {viewSiteButton || titleCreateButton ? (
          <div className="flex flex-wrap items-center gap-2 max-sm:*:grow max-sm:*:px-2.5">
            {viewSiteButton}
            {titleCreateButton}
          </div>
        ) : null}
      </PageTitle>

      {renderBody()}

      <ContentContainerSheet
        container={recordOf(sheet.id)}
        definition={definition}
        formKey={sheet.session}
        labels={labels}
        mode={sheetMode}
        onOpenChange={sheet.setOpen}
        onSave={onSave}
        onUploadIcon={onUploadIcon}
        open={sheet.isOpen}
        parentId={sheet.parentId}
        pluginId={pluginId}
        records={ordered}
        rules={rules}
      />

      {definition.policies.enabled && onSavePolicies ? (
        <ContentContainerPoliciesSheet
          container={recordOf(policies.id)}
          definition={definition}
          formKey={policies.session}
          onOpenChange={policies.setOpen}
          onSavePolicies={onSavePolicies}
          open={policies.isOpen}
          pluginId={pluginId}
          records={ordered}
          singular={labels.singular}
        />
      ) : null}

      {definition.access.enabled ? (
        <ContentAccessDialog
          formKey={access.session}
          onOpenChange={access.setOpen}
          onSaved={async () => {
            await invalidateContentContainers(queryClient, definition.id);
          }}
          open={access.isOpen}
          scopeId={accessContainer ? String(accessContainer.id) : null}
          scopeName={accessContainer ? containerLabel(accessContainer) : ""}
          scopeNames={
            new Map(
              ordered.map(record => [
                String(record.id),
                containerLabel(record),
              ]),
            )
          }
          target={{
            family: definition.id,
            module: `content/${definition.admin.permissionModule}`,
            pluginId,
          }}
        />
      ) : null}

      <ContentContainerDeleteDialog
        childCount={
          deletingContainer ? (childCounts.get(deletingContainer.id) ?? 0) : 0
        }
        container={deletingContainer}
        definitionId={definition.id}
        onDelete={onDelete}
        onOpenChange={deleting.setOpen}
        open={deleting.isOpen}
        singular={labels.singular}
        target={contentContainerApiTarget({ definition, pluginId })}
        targets={deleteTargets}
      />
    </>
  );
};
