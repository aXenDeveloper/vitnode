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
import { cn } from "cn";
import { useTranslations } from "use-intl";

import { NewTabIndicator } from "@/components/new-tab-indicator";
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

import type { AdminContentContainer } from "./container-request";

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

const ContainerGlyph = ({
  glyph,
  icon,
  tint,
}: {
  glyph?: null | string;
  icon?: React.ReactNode;
  tint?: null | string;
}) => (
  <span
    aria-hidden
    className="text-muted-foreground flex shrink-0 items-center [&_svg]:size-4"
    style={tint ? { color: tint } : undefined}
  >
    <ContainerIcon
      fallback={<>{icon ?? <FolderIcon aria-hidden weight="duotone" />}</>}
      value={glyph}
    />
  </span>
);

interface ContainerRowMenuProps {
  actions: ContainerRowActions;
  canAddChild: boolean;
  container: AdminContentContainer;
  movesOf: (record: AdminContentContainer) => ContainerRowMoves;
  permissions: ContainerRowPermissions;
  publicHref?: null | string;
}

const ContainerRowMenu = (props: ContainerRowMenuProps) => {
  const t = useTranslations("core.containers.list");
  const { name } = props.container;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            aria-label={t("actions", { name })}
            className="pointer-coarse:size-10"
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

// The portal mounts these only for an open menu.
const ContainerRowMenuItems = ({
  actions,
  canAddChild,
  container,
  movesOf,
  permissions,
  publicHref,
}: ContainerRowMenuProps) => {
  const t = useTranslations("core.containers.list");
  const moves = movesOf(container);
  const tPolicies = useTranslations("core.containers.policies");
  const tAccess = useTranslations("core.access.admin");
  const { id } = container;
  const { onAccess, onPolicies } = actions;
  const showMoves =
    moves &&
    (moves.canMoveUp ||
      moves.canMoveDown ||
      moves.canMoveToRoot ||
      moves.parents.length > 0);

  return (
    <>
      {publicHref ? (
        <>
          <DropdownMenuItem
            render={
              <a href={publicHref} rel="noopener noreferrer" target="_blank" />
            }
          >
            <GlobeIcon aria-hidden weight="duotone" />
            {t("viewOnSite")}
            <NewTabIndicator />
          </DropdownMenuItem>
          {permissions.canEdit ||
          canAddChild ||
          showMoves ||
          permissions.canDelete ? (
            <DropdownMenuSeparator />
          ) : null}
        </>
      ) : null}
      {permissions.canEdit ? (
        <DropdownMenuItem
          onClick={() => {
            actions.onEdit(id);
          }}
        >
          <PencilIcon aria-hidden weight="duotone" />
          {t("edit")}
        </DropdownMenuItem>
      ) : null}
      {permissions.canEdit && onPolicies ? (
        <DropdownMenuItem
          onClick={() => {
            onPolicies(id);
          }}
        >
          <ShieldCheckIcon aria-hidden weight="duotone" />
          {tPolicies("action")}
        </DropdownMenuItem>
      ) : null}
      {permissions.canEdit && onAccess ? (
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
          <PlusIcon aria-hidden weight="duotone" />
          {t("addChild")}
        </DropdownMenuItem>
      ) : null}

      {showMoves ? (
        <>
          {permissions.canEdit || canAddChild ? (
            <DropdownMenuSeparator />
          ) : null}
          {moves.canMoveUp || moves.canMoveDown ? (
            <>
              <DropdownMenuItem
                disabled={!moves.canMoveUp}
                onClick={() => {
                  actions.onShift(id, -1);
                }}
              >
                <ArrowUpIcon aria-hidden weight="duotone" />
                {t("moveUp")}
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={!moves.canMoveDown}
                onClick={() => {
                  actions.onShift(id, 1);
                }}
              >
                <ArrowDownIcon aria-hidden weight="duotone" />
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
              <ArrowBendLeftUpIcon aria-hidden weight="duotone" />
              {t("moveToTop")}
            </DropdownMenuItem>
          ) : null}
          {moves.parents.length > 0 ? (
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <ArrowBendDownRightIcon aria-hidden weight="duotone" />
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
      ) : null}

      {permissions.canDelete ? (
        <>
          {permissions.canEdit || canAddChild || showMoves ? (
            <DropdownMenuSeparator />
          ) : null}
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

  if (childCount === 0) {
    return hasExpanders ? (
      <span aria-hidden className="size-6 shrink-0 pointer-coarse:size-10" />
    ) : null;
  }

  return (
    <Button
      aria-expanded={!isCollapsed}
      aria-label={t(isCollapsed ? "showChildren" : "hideChildren", { name })}
      className="text-muted-foreground aria-expanded:bg-transparent pointer-coarse:size-10"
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
        weight="duotone"
      />
    </Button>
  );
};

const ContainerRowLabel = ({
  childCount,
  container,
  icon,
  isCollapsed,
}: {
  childCount: number;
  container: AdminContentContainer;
  icon?: React.ReactNode;
  isCollapsed: boolean;
}) => (
  <>
    <ContainerGlyph glyph={container.glyph} icon={icon} tint={container.tint} />
    <span className="truncate text-sm font-medium">
      {containerLabel(container)}
    </span>
    {isCollapsed && childCount > 0 ? (
      <Badge className="tabular-nums" variant="secondary">
        +{childCount}
      </Badge>
    ) : null}
    <span className="text-muted-foreground ms-auto hidden max-w-xs min-w-0 truncate ps-4 font-mono text-xs sm:block">
      {container.slug}
    </span>
  </>
);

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
  const {
    attributes,
    isDragging,
    listeners,
    setActivatorNodeRef,
    setNodeRef,
    transform,
    transition,
  } = useSortable({
    disabled: !permissions.canMove || disabled,
    id: container.id,
  });
  const showMenu =
    !!publicHref ||
    permissions.canEdit ||
    permissions.canDelete ||
    canAddChild ||
    permissions.canMove;

  return (
    <li
      className="flex"
      data-depth={depth}
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
    >
      <IndentGuides depth={depth} />

      <div
        className={cn(
          "flex h-11 min-w-0 flex-1 items-center gap-1 rounded-lg ps-1 pe-1.5 transition-colors duration-150",
          isDragging
            ? cn(
                "border border-dashed *:opacity-0",
                isInvalidDrop
                  ? "border-destructive bg-destructive/10"
                  : "border-primary/40 bg-primary/5",
              )
            : "hover:bg-muted/50",
        )}
        data-testid={`container-item-${String(container.id)}`}
      >
        {permissions.canMove ? (
          <Button
            aria-label={t("dragHandle", { name: containerLabel(container) })}
            className="text-muted-foreground cursor-grab touch-none active:cursor-grabbing pointer-coarse:size-10"
            ref={setActivatorNodeRef}
            size="icon-sm"
            type="button"
            variant="ghost"
            {...attributes}
            {...listeners}
          >
            <DotsSixVerticalIcon aria-hidden weight="duotone" />
          </Button>
        ) : null}

        <ContainerRowExpander
          childCount={childCount}
          hasExpanders={hasExpanders}
          isCollapsed={isCollapsed}
          name={containerLabel(container)}
          onToggle={() => {
            actions.onToggle(container.id);
          }}
        />

        {permissions.canEdit ? (
          <button
            className="focus-visible:ring-ring/50 flex h-full min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-md px-1.5 text-start outline-none focus-visible:ring-3"
            onClick={() => {
              actions.onEdit(container.id);
            }}
            type="button"
          >
            <span className="sr-only">{t("edit")}</span>
            <ContainerRowLabel
              childCount={childCount}
              container={container}
              icon={icon}
              isCollapsed={isCollapsed}
            />
          </button>
        ) : (
          <span className="flex h-full min-w-0 flex-1 items-center gap-2.5 px-1.5">
            <ContainerRowLabel
              childCount={childCount}
              container={container}
              icon={icon}
              isCollapsed={isCollapsed}
            />
          </span>
        )}

        {showMenu ? (
          <ContainerRowMenu
            actions={actions}
            canAddChild={canAddChild}
            container={container}
            movesOf={movesOf}
            permissions={permissions}
            publicHref={publicHref}
          />
        ) : null}
      </div>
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
        <DotsSixVerticalIcon aria-hidden className="size-4" weight="duotone" />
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
