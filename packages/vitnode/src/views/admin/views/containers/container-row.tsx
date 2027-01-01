import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  ArrowBendDownRightIcon,
  ArrowBendLeftUpIcon,
  ArrowDownIcon,
  ArrowUpIcon,
  CaretRightIcon,
  DotsSixVerticalIcon,
  DotsThreeOutlineIcon,
  FolderIcon,
  GlobeIcon,
  LockIcon,
  PencilIcon,
  PlusIcon,
  ShieldCheckIcon,
  TrashIcon,
} from "@phosphor-icons/react/ssr";
import { parseContentContainerIcon } from "@vitnode/api/content/containers/icon";
import { cn } from "cn";
import { useIsPresent, useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import { useTranslations } from "use-intl";

import { NewTabIndicator } from "@/components/new-tab-indicator";
import { SettingsHighlight } from "@/components/settings-panel/search";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ContainerIcon } from "@/components/ui/container-icon";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useIsMobile } from "@/hooks/use-mobile";

import type { AdminContentContainer } from "./container-request";

import { IconAction } from "../core/shared/icon-action";
import { containerLabel } from "./container-display";
import { containerGuideLevels } from "./container-select";

export interface ContainerRowPermissions {
  canCreate: boolean;
  canDelete: boolean;
  canEdit: boolean;
  canMove: boolean;
}

export interface ContainerRowActions {
  /** Opens the access rules; absent when the collection has no access rules. */
  onAccess?: (id: number) => void;
  onAddChild: (parentId: number) => void;
  onDelete: (id: number) => void;
  onEdit: (id: number) => void;
  onMoveInside: (id: number, parentId: number) => void;
  onMoveToRoot: (id: number) => void;
  /** Opens the publishing rules; absent when the collection has no policies. */
  onPolicies?: (id: number) => void;
  onShift: (id: number, step: -1 | 1) => void;
  onToggle: (id: number) => void;
}

export type ContainerRowMoves = null | {
  canMoveDown: boolean;
  canMoveToRoot: boolean;
  canMoveUp: boolean;
  parents: readonly AdminContentContainer[];
};

const IndentGuides = ({ depth }: { depth: number }) =>
  containerGuideLevels(depth).map(level => (
    <span
      aria-hidden
      className="border-border ms-3 w-3 shrink-0 self-stretch border-s"
      key={level}
    />
  ));

export const ContainerGlyph = ({
  className,
  glyph,
  icon,
  tint,
}: {
  className?: string;
  glyph?: null | string;
  icon?: React.ReactNode;
  tint?: null | string;
}) => {
  const image = parseContentContainerIcon(glyph)?.type === "image";
  return (
    <span
      aria-hidden
      className={cn(
        "bg-primary/10 text-primary flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-md sm:size-9 [&_svg]:size-4.5",
        className,
      )}
      style={
        tint && !image
          ? {
              backgroundColor: `color-mix(in oklch, ${tint} 14%, transparent)`,
              color: `color-mix(in oklch, ${tint} 85%, var(--foreground))`,
            }
          : undefined
      }
    >
      <ContainerIcon
        className={image ? "size-full rounded-none" : "size-5 text-lg"}
        fallback={<>{icon ?? <FolderIcon aria-hidden weight="duotone" />}</>}
        value={glyph}
      />
    </span>
  );
};

interface ContainerRowMenuProps {
  actions: ContainerRowActions;
  canAddChild: boolean;
  container: AdminContentContainer;
  movesOf: (record: AdminContentContainer) => ContainerRowMoves;
  permissions: ContainerRowPermissions;
  publicHref?: null | string;
}

const ContainerRowMenu = ({
  className,
  ...props
}: ContainerRowMenuProps & { className?: string }) => {
  const t = useTranslations("core.containers.list");
  const name = containerLabel(props.container);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            aria-label={t("actions", { name })}
            className={cn("max-sm:order-2 pointer-coarse:size-11", className)}
            size="icon-sm"
            variant="ghost"
          />
        }
      >
        <DotsThreeOutlineIcon aria-hidden weight="duotone" />
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" className="w-56">
        <ContainerRowMenuItems {...props} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

const ContainerEditMenuItems = ({
  actions,
  canAddChild,
  canEdit,
  id,
  isMobile,
}: Pick<ContainerRowMenuProps, "actions" | "canAddChild"> & {
  canEdit: boolean;
  id: number;
  /** Adds what `ContainerRowQuickActions` shows on wider screens. */
  isMobile: boolean;
}) => {
  const t = useTranslations("core.containers.list");
  const tPolicies = useTranslations("core.containers.policies");
  const tAccess = useTranslations("core.access.admin");
  const { onAccess, onPolicies } = actions;

  return (
    <>
      {canEdit && isMobile ? (
        <DropdownMenuItem
          onClick={() => {
            actions.onEdit(id);
          }}
        >
          <PencilIcon aria-hidden weight="duotone" />
          {t("edit")}
        </DropdownMenuItem>
      ) : null}
      {canEdit && onPolicies ? (
        <DropdownMenuItem
          onClick={() => {
            onPolicies(id);
          }}
        >
          <ShieldCheckIcon aria-hidden weight="duotone" />
          {tPolicies("action")}
        </DropdownMenuItem>
      ) : null}
      {canEdit && isMobile && onAccess ? (
        <DropdownMenuItem
          onClick={() => {
            onAccess(id);
          }}
        >
          <LockIcon aria-hidden weight="duotone" />
          {tAccess("action")}
        </DropdownMenuItem>
      ) : null}
      {canAddChild ? (
        <DropdownMenuItem
          onClick={() => {
            actions.onAddChild(id);
          }}
        >
          <PlusIcon aria-hidden />
          {t("addChild")}
        </DropdownMenuItem>
      ) : null}
    </>
  );
};

const ContainerMoveMenuItems = ({
  actions,
  id,
  moves,
}: Pick<ContainerRowMenuProps, "actions"> & {
  id: number;
  moves: NonNullable<ContainerRowMoves>;
}) => {
  const t = useTranslations("core.containers.list");

  return (
    <>
      {moves.canMoveUp || moves.canMoveDown ? (
        <>
          <DropdownMenuItem
            disabled={!moves.canMoveUp}
            onClick={() => {
              actions.onShift(id, -1);
            }}
          >
            <ArrowUpIcon aria-hidden />
            {t("moveUp")}
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={!moves.canMoveDown}
            onClick={() => {
              actions.onShift(id, 1);
            }}
          >
            <ArrowDownIcon aria-hidden />
            {t("moveDown")}
          </DropdownMenuItem>
        </>
      ) : null}
      {moves.canMoveToRoot ? (
        <DropdownMenuItem
          onClick={() => {
            actions.onMoveToRoot(id);
          }}
        >
          <ArrowBendLeftUpIcon aria-hidden />
          {t("moveToTop")}
        </DropdownMenuItem>
      ) : null}
      {moves.parents.length > 0 ? (
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            <ArrowBendDownRightIcon aria-hidden />
            {t("moveInside")}
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="max-h-80 w-64 overflow-y-auto">
            {moves.parents.map(parent => (
              <DropdownMenuItem
                key={parent.id}
                onClick={() => {
                  actions.onMoveInside(id, parent.id);
                }}
              >
                <IndentGuides depth={parent.depth} />
                <span className="truncate">{containerLabel(parent)}</span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
      ) : null}
    </>
  );
};

const hasContainerMoves = (
  moves: ContainerRowMoves,
): moves is NonNullable<ContainerRowMoves> =>
  moves !== null &&
  (moves.canMoveUp ||
    moves.canMoveDown ||
    moves.canMoveToRoot ||
    moves.parents.length > 0);

// The portal mounts these only for an open menu.
const ContainerRowMenuItems = ({
  actions,
  canAddChild,
  container,
  movesOf,
  permissions: { canDelete, canEdit },
  publicHref,
}: ContainerRowMenuProps) => {
  const t = useTranslations("core.containers.list");
  const { id } = container;
  const moves = movesOf(container);
  const isMobile = useIsMobile();
  const showEdits =
    canAddChild || (canEdit && (isMobile || !!actions.onPolicies));
  const showMoves = hasContainerMoves(moves);

  return (
    <>
      {publicHref ? (
        <>
          <DropdownMenuItem
            render={
              // `render` puts the item's label inside the link.
              // react-doctor-disable-next-line react-doctor/anchor-has-content
              <a href={publicHref} rel="noopener noreferrer" target="_blank" />
            }
          >
            <GlobeIcon aria-hidden weight="duotone" />
            {t("viewOnSite")}
            <NewTabIndicator />
          </DropdownMenuItem>
          {showEdits || showMoves || canDelete ? (
            <DropdownMenuSeparator />
          ) : null}
        </>
      ) : null}
      <ContainerEditMenuItems
        actions={actions}
        canAddChild={canAddChild}
        canEdit={canEdit}
        id={id}
        isMobile={isMobile}
      />

      {showMoves ? (
        <>
          {showEdits ? <DropdownMenuSeparator /> : null}
          <ContainerMoveMenuItems actions={actions} id={id} moves={moves} />
        </>
      ) : null}

      {canDelete ? (
        <>
          {showEdits || showMoves ? <DropdownMenuSeparator /> : null}
          <DropdownMenuItem
            onClick={() => {
              actions.onDelete(id);
            }}
            variant="destructive"
          >
            <TrashIcon aria-hidden weight="duotone" />
            {t("delete")}
          </DropdownMenuItem>
        </>
      ) : null}
    </>
  );
};

const ContainerRowExpander = ({
  childCount,
  hasExpanders,
  isCollapsed,
  name,
  onToggle,
}: {
  childCount: number;
  /** Whether any row of the tree has children, so names line up beside a chevron. */
  hasExpanders: boolean;
  isCollapsed: boolean;
  name: string;
  onToggle: () => void;
}) => {
  const t = useTranslations("core.containers.list");

  if (childCount === 0 || !hasExpanders) {
    return hasExpanders ? (
      <span
        aria-hidden
        className="hidden size-6 shrink-0 sm:block pointer-coarse:h-11 pointer-coarse:w-9"
      />
    ) : null;
  }

  return (
    <Button
      aria-expanded={!isCollapsed}
      aria-label={t(isCollapsed ? "showChildren" : "hideChildren", { name })}
      className="text-muted-foreground aria-expanded:bg-transparent max-sm:order-1 pointer-coarse:h-11 pointer-coarse:w-9"
      onClick={onToggle}
      size="icon-xs"
      type="button"
      variant="ghost"
    >
      <CaretRightIcon
        aria-hidden
        className={cn(
          "transition-transform duration-150 motion-reduce:transition-none",
          !isCollapsed && "rotate-90",
        )}
      />
    </Button>
  );
};

const ContainerRowLabel = ({
  childCount,
  container,
  descriptionId,
  icon,
}: {
  childCount: number;
  container: AdminContentContainer;
  descriptionId: string | undefined;
  icon?: React.ReactNode;
}) => {
  const t = useTranslations("core.containers.list");

  return (
    <>
      <ContainerGlyph
        glyph={container.glyph}
        icon={icon}
        tint={container.tint}
      />
      <span className="flex min-w-0 items-center gap-2 sm:col-start-2">
        <span className="text-sm font-medium wrap-anywhere">
          <SettingsHighlight text={containerLabel(container)} />
        </span>
        {childCount > 0 && (
          <Badge
            aria-label={t("children", { count: childCount })}
            count={childCount}
            title={t("children", { count: childCount })}
            variant="secondary"
          />
        )}
      </span>
      {container.description !== undefined && (
        <span
          id={descriptionId}
          className="text-muted-foreground col-span-full line-clamp-3 text-sm leading-relaxed wrap-anywhere sm:col-start-2 sm:line-clamp-2"
        >
          {container.description ? (
            <SettingsHighlight text={container.description} />
          ) : (
            t("noDescription")
          )}
        </span>
      )}
    </>
  );
};

/** Edit and Edit access beside the row's menu; on phones only the menu has them. */
const ContainerRowQuickActions = ({
  actions: { onAccess, onEdit },
  id,
  name,
}: {
  actions: ContainerRowActions;
  id: number;
  name: string;
}) => {
  const t = useTranslations("core.containers.list");
  const tAccess = useTranslations("core.access.admin");

  return (
    <div className="flex items-center gap-1 max-md:hidden">
      <IconAction
        aria-label={`${t("edit")}: ${name}`}
        className="pointer-coarse:size-11"
        onClick={() => {
          onEdit(id);
        }}
        size="icon-sm"
        tooltip={t("edit")}
      >
        <PencilIcon aria-hidden weight="duotone" />
      </IconAction>
      {onAccess ? (
        <IconAction
          aria-label={`${tAccess("action")}: ${name}`}
          className="pointer-coarse:size-11"
          onClick={() => {
            onAccess(id);
          }}
          size="icon-sm"
          tooltip={tAccess("action")}
        >
          <LockIcon aria-hidden weight="duotone" />
        </IconAction>
      ) : null}
    </div>
  );
};

/** Opens and closes the row's space when it is added, removed or folded away. */
const ContainerRowFold = ({
  children,
  isSorting,
}: {
  children: React.ReactNode;
  /** While a row is dragged, others come and go without motion. */
  isSorting: boolean;
}) => {
  const collapsed = useReducedMotion()
    ? { opacity: 0 }
    : { gridTemplateRows: "0fr", opacity: 0 };

  return (
    <m.div
      className="grid grid-cols-1"
      initial={isSorting ? false : collapsed}
      animate={{ gridTemplateRows: "1fr", opacity: 1 }}
      exit={
        isSorting
          ? undefined
          : {
              ...collapsed,
              transition: { duration: 0.15, ease: "easeInOut" },
            }
      }
      transition={{ duration: 0.2, ease: "easeOut" }}
    >
      <div className="min-h-0 overflow-hidden">{children}</div>
    </m.div>
  );
};

export const SortableContainerRow = ({
  actions,
  childCount,
  container,
  depth,
  disabled,
  hasExpanders,
  icon,
  isCollapsed,
  isInvalidDrop,
  canAddChild,
  movesOf,
  permissions,
  publicHref,
}: {
  actions: ContainerRowActions;
  canAddChild: boolean;
  childCount: number;
  container: AdminContentContainer;
  depth: number;
  disabled: boolean;
  /** Whether any row of the tree has children; see `ContainerRowExpander`. */
  hasExpanders: boolean;
  icon?: React.ReactNode;
  isCollapsed: boolean;
  isInvalidDrop: boolean;
  movesOf: ContainerRowMenuProps["movesOf"];
  permissions: ContainerRowPermissions;
  /** The container's public page, when the collection has one. */
  publicHref?: null | string;
}) => {
  const t = useTranslations("core.containers.list");
  const present = useIsPresent();
  const {
    attributes,
    isDragging,
    isSorting,
    listeners,
    setActivatorNodeRef,
    setNodeRef,
    transform,
    transition,
  } = useSortable({
    disabled: !permissions.canMove || disabled || !present,
    id: container.id,
  });
  const name = containerLabel(container);
  const descriptionId =
    container.description === undefined
      ? undefined
      : `container-description-${container.id}`;
  const label = (
    <ContainerRowLabel
      childCount={childCount}
      container={container}
      descriptionId={descriptionId}
      icon={icon}
    />
  );
  const labelClass =
    "grid min-h-11 min-w-0 flex-1 grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-1 px-1 py-2.5 text-start sm:gap-y-0.5 sm:px-2 sm:[&>span:first-child]:row-span-2";
  // Without any of these the menu holds only what wider screens show beside it.
  const hasMoreActions =
    !!publicHref ||
    permissions.canDelete ||
    canAddChild ||
    permissions.canMove ||
    (permissions.canEdit && !!actions.onPolicies);

  return (
    <li
      className="group/row min-w-0"
      inert={!present}
      data-depth={depth}
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
    >
      <ContainerRowFold isSorting={isSorting}>
        <div className="flex min-w-0 group-not-last/row:border-b">
          <IndentGuides depth={depth} />

          <div
            className={cn(
              "ease-fluid flex min-w-0 flex-1 items-center gap-1 pe-1 transition-colors duration-150 motion-reduce:transition-none sm:px-2",
              isDragging
                ? cn(
                    "border border-dashed *:opacity-0",
                    isInvalidDrop
                      ? "border-destructive bg-destructive/10"
                      : "border-primary/40 bg-primary/5",
                  )
                : "hover:bg-muted/60 focus-within:bg-muted/60",
            )}
            data-testid={`container-item-${String(container.id)}`}
          >
            {permissions.canMove ? (
              <Button
                aria-label={t("dragHandle", { name })}
                className="text-muted-foreground cursor-grab touch-none active:cursor-grabbing pointer-coarse:h-11 pointer-coarse:w-9"
                ref={setActivatorNodeRef}
                size="icon-sm"
                type="button"
                variant="ghost"
                {...attributes}
                {...listeners}
              >
                <DotsSixVerticalIcon aria-hidden />
              </Button>
            ) : null}

            <ContainerRowExpander
              childCount={childCount}
              hasExpanders={hasExpanders}
              isCollapsed={isCollapsed}
              name={name}
              onToggle={() => {
                actions.onToggle(container.id);
              }}
            />

            {permissions.canEdit ? (
              <button
                className={cn(
                  labelClass,
                  "focus-visible:ring-ring/50 cursor-pointer rounded-md outline-none focus-visible:ring-3",
                )}
                aria-label={`${t("edit")} ${name}`}
                aria-describedby={descriptionId}
                onClick={() => actions.onEdit(container.id)}
                type="button"
              >
                {label}
              </button>
            ) : (
              <span className={labelClass}>{label}</span>
            )}

            {permissions.canEdit ? (
              <ContainerRowQuickActions
                actions={actions}
                id={container.id}
                name={name}
              />
            ) : null}

            {hasMoreActions || permissions.canEdit ? (
              <ContainerRowMenu
                actions={actions}
                canAddChild={canAddChild}
                className={hasMoreActions ? undefined : "md:hidden"}
                container={container}
                movesOf={movesOf}
                permissions={permissions}
                publicHref={publicHref}
              />
            ) : null}
          </div>
        </div>
      </ContainerRowFold>
    </li>
  );
};

export const ContainerDragChip = ({
  container,
  depth,
  descendants,
  icon,
  isInvalidDrop,
}: {
  container: AdminContentContainer;
  depth: number;
  descendants: number;
  icon?: React.ReactNode;
  isInvalidDrop: boolean;
}) => (
  <div className="flex cursor-grabbing">
    {containerGuideLevels(depth).map(level => (
      <span aria-hidden className="ms-3 w-3 shrink-0" key={level} />
    ))}
    <div
      className={cn(
        "bg-card text-card-foreground flex h-11 min-w-0 flex-1 items-center gap-1 rounded-lg border ps-1 pe-1.5 shadow-lg",
        isInvalidDrop ? "border-destructive" : "border-primary/40",
      )}
    >
      <span
        aria-hidden
        className="text-muted-foreground flex size-8 shrink-0 items-center justify-center pointer-coarse:size-10"
      >
        <DotsSixVerticalIcon aria-hidden className="size-4" />
      </span>
      <span className="flex min-w-0 flex-1 items-center gap-2.5 px-1.5">
        <ContainerGlyph
          glyph={container.glyph}
          icon={icon}
          tint={container.tint}
        />
        <span className="truncate text-sm font-medium">
          {containerLabel(container)}
        </span>
        {descendants > 0 ? (
          <Badge className="tabular-nums" variant="secondary">
            +{descendants}
          </Badge>
        ) : null}
      </span>
    </div>
  </div>
);
