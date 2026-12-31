import type { ComponentProps, ReactElement, ReactNode, Ref } from "react";

import {
  ColumnsIcon,
  ExcludeIcon,
  PlusIcon,
  ProhibitIcon,
  SlidersHorizontalIcon,
  TrashIcon,
} from "@phosphor-icons/react/ssr";
import {
  areaLayoutStyle,
  areaLayoutWithDefaults,
  areaMarginStyle,
} from "@vitnode/api/blocks/area";
import { cn } from "cn";
import { useId, useState } from "react";
import { useTranslations } from "use-intl";

import { ConfirmActionAlertDialog } from "@/components/confirm-action/confirm-action-alert-dialog";
import { Button } from "@/components/ui/button";

import type { BlockAreaInstance, BlockAreaLayout } from "../../blocks/types";
import type { EditorDropIndicator } from "../dnd/context";
import type { EditorDropRejection } from "../dnd/resolve-drop";
import type { EditorNodeRef } from "../state/types";
import type { ZoneDropTone } from "./drop-state";

import { areaGridClasses } from "../../blocks/area-renderer";
import { useVisualEditor } from "../context";
import { useEditorDnd } from "../dnd/context";
import { useAreaDroppable } from "../dnd/use-container-droppable";
import { useSortableNode } from "../dnd/use-sortable-node";
import { EditorIconButton } from "../icon-button";
import { afterDialogExit } from "../properties/dialog-exit";
import {
  fitsZoneMax,
  refusesRemoval,
  refusesUnwrap,
  zoneCapacity,
} from "../state/bounds";
import { sameNodeRef } from "../state/reducer";
import { AreaDivider } from "./area-divider";
import { zoneDropState, zoneDropTone } from "./drop-state";
import {
  DROP_TARGET_CLASSES,
  DropIndicator,
  NODE_ARRIVAL_CLASS,
  NODE_DESTRUCTIVE_ACTION_CLASS,
  NodeToolbar,
  NodeToolbarSeparator,
} from "./node-chrome";
import { areaOpenSlots } from "./open-slots";
import { AREA_REJECTION_LABELS } from "./rejection-labels";

const FRAME_CLASSES = {
  blocked: "border-border opacity-50",
  idle: "border-border hover:border-primary/40",
  inserting: "border-primary/60 bg-primary/3",
  over: "border-primary bg-primary/5",
  rejected: "border-destructive/60 bg-destructive/5",
  targeting: "border-primary/40",
} as const satisfies Record<ZoneDropTone, string>;

export interface EditableAreaFrameProps {
  area: BlockAreaInstance;
  children: ReactNode;
  index: number;
  zoneId: string;
}

const areaDropEdge = (
  dropIndicator: EditorDropIndicator | null,
  areaId: string,
  zoneId: string,
): EditorDropIndicator["edge"] | null =>
  dropIndicator?.nodeId === areaId &&
  dropIndicator.zoneId === zoneId &&
  dropIndicator.areaId === null
    ? dropIndicator.edge
    : null;

const AreaDeleteAction = ({
  childCount,
  onRemove,
  onUnwrap,
  removeRefused,
  ungroupRefused,
}: {
  childCount: number;
  onRemove: () => void;
  onUnwrap: () => void;
  removeRefused: boolean;
  ungroupRefused: boolean;
}): ReactElement => {
  const t = useTranslations("core.editor");
  const [confirming, setConfirming] = useState(false);
  const deleteLabel = t("area.remove");

  if (childCount === 0) {
    return (
      <EditorIconButton
        className={NODE_DESTRUCTIVE_ACTION_CLASS}
        disabled={removeRefused}
        label={deleteLabel}
        onClick={onRemove}
      >
        <TrashIcon aria-hidden weight="duotone" />
      </EditorIconButton>
    );
  }

  return (
    <ConfirmActionAlertDialog
      description={
        <span className="flex flex-col items-start gap-3">
          <span className="text-pretty">
            {t("area.delete.desc", { count: childCount })}
          </span>

          <Button
            disabled={ungroupRefused}
            onClick={() => {
              setConfirming(false);
              onUnwrap();
            }}
            size="sm"
            variant="outline"
          >
            <ExcludeIcon aria-hidden weight="duotone" />
            {t("area.delete.ungroup")}
          </Button>
        </span>
      }
      icon={<TrashIcon aria-hidden weight="duotone" />}
      onOpenChange={setConfirming}
      onSubmit={({ onClose }) => {
        afterDialogExit(onClose, onRemove);
      }}
      open={confirming}
      submitVariant="destructive"
      textSubmit={t("area.delete.confirm")}
      title={t("area.delete.title")}
    >
      <Button
        aria-label={deleteLabel}
        className={NODE_DESTRUCTIVE_ACTION_CLASS}
        disabled={removeRefused}
        size="icon-sm"
        variant="ghost"
      >
        <TrashIcon aria-hidden weight="duotone" />
      </Button>
    </ConfirmActionAlertDialog>
  );
};

const AreaToolbar = ({
  childCount,
  onRemove,
  onSelect,
  onUnwrap,
  removeRefused,
  ungroupRefused,
}: {
  childCount: number;
  onRemove: () => void;
  onSelect: () => void;
  onUnwrap: () => void;
  removeRefused: boolean;
  ungroupRefused: boolean;
}): ReactElement => {
  const t = useTranslations("core.editor");

  return (
    <NodeToolbar className="bg-transparent p-0 shadow-none ring-0">
      <EditorIconButton label={t("area.settings")} onClick={onSelect}>
        <SlidersHorizontalIcon aria-hidden weight="duotone" />
      </EditorIconButton>

      <EditorIconButton
        disabled={ungroupRefused}
        label={t("area.ungroup")}
        onClick={onUnwrap}
      >
        <ExcludeIcon aria-hidden weight="duotone" />
      </EditorIconButton>

      <NodeToolbarSeparator />

      <AreaDeleteAction
        childCount={childCount}
        onRemove={onRemove}
        onUnwrap={onUnwrap}
        removeRefused={removeRefused}
        ungroupRefused={ungroupRefused}
      />
    </NodeToolbar>
  );
};

const AreaRejectionNotice = ({
  rejection,
  tone,
}: {
  rejection: EditorDropRejection | null;
  tone: ZoneDropTone;
}): null | ReactElement => {
  const t = useTranslations("core.editor");

  if (tone !== "rejected" || rejection === null) {
    return null;
  }

  return (
    <p className="text-destructive flex items-center gap-1.5 text-xs leading-relaxed text-pretty">
      <ProhibitIcon
        aria-hidden="true"
        className="size-3.5 shrink-0"
        weight="duotone"
      />
      {t(AREA_REJECTION_LABELS[rejection])}
    </p>
  );
};

const AreaOpenSlot = ({
  full,
  tone,
}: {
  full: boolean;
  tone: ZoneDropTone;
}): ReactElement => {
  const t = useTranslations("core.editor");

  return (
    <div
      className={cn(
        "ease-fluid flex min-h-24 flex-col items-center justify-center gap-2 rounded-md border border-dashed p-2 text-center wrap-anywhere transition-colors duration-150 motion-reduce:transition-none",
        DROP_TARGET_CLASSES[tone],
      )}
    >
      <PlusIcon aria-hidden="true" className="size-5" />
      <p className="text-xs leading-relaxed text-pretty">
        {full ? t("zone.full") : t("area.drop_here")}
      </p>
    </div>
  );
};

const AreaSelectButton = ({
  columns,
  locked,
  onSelect,
  selected,
  sortable,
}: {
  columns: BlockAreaLayout["columns"];
  locked: boolean;
  onSelect: () => void;
  selected: boolean;
  /** Attributes and listeners that pick the area up. */
  sortable: ComponentProps<"button">;
}): ReactElement => {
  const t = useTranslations("core.editor");

  return (
    <button
      {...sortable}
      aria-current={selected}
      className={cn(
        "focus-visible:ring-ring flex min-w-0 flex-1 cursor-grab items-center gap-1.5 rounded-md px-1.5 py-0.5 text-start text-sm leading-relaxed font-medium transition-colors focus-visible:ring-2 focus-visible:outline-none active:cursor-grabbing pointer-coarse:min-h-11",
        locked && "cursor-pointer active:cursor-pointer",
        selected
          ? "text-primary"
          : "text-muted-foreground hover:text-foreground",
      )}
      onClick={onSelect}
      type="button"
    >
      <ColumnsIcon
        aria-hidden="true"
        className="size-3.5 shrink-0"
        weight="duotone"
      />
      <span className="sr-only">{t("area.select")} </span>
      <span className="truncate">{t("area.summary", { columns })}</span>
    </button>
  );
};

/** What the public page shows around the grid: who sees it, and its title. */
const AreaCaption = ({ layout }: { layout: BlockAreaLayout }): ReactElement => {
  const t = useTranslations("core.editor");

  return (
    <>
      {layout.visibility && layout.visibility !== "all" && (
        <span className="text-muted-foreground text-sm">
          {t(`area.device.${layout.visibility}`)}
        </span>
      )}
      {layout.sectionTitle?.trim() && (
        <div className="text-sm font-semibold wrap-anywhere">
          {layout.sectionTitle}
        </div>
      )}
    </>
  );
};

type AreaLayout = ReturnType<typeof areaLayoutWithDefaults>;

/** The area's columns, with the divider that shares the width of two. */
const AreaGrid = ({
  children,
  layout,
  onSplit,
  ref,
  resizable,
}: {
  children: ReactNode;
  layout: AreaLayout;
  onSplit: (split: NonNullable<AreaLayout["split"]>) => void;
  ref: Ref<HTMLDivElement>;
  resizable: boolean;
}): ReactElement => {
  const id = useId();
  const [draft, setDraft] = useState<AreaLayout["split"] | null>(null);
  const saved = layout.split ?? 6;
  const split = draft ?? saved;

  return (
    <div
      className={cn("relative", areaGridClasses({ ...layout, split }))}
      id={id}
      ref={ref}
      style={areaLayoutStyle(layout)}
    >
      {children}
      {layout.columns === 2 && resizable && (
        <AreaDivider
          controls={id}
          gap={layout.gap}
          onCommit={value => {
            if (value !== saved) onSplit(value);
          }}
          onPreview={setDraft}
          split={split}
        />
      )}
    </div>
  );
};

export const EditableAreaFrame = ({
  area,
  children,
  index,
  zoneId,
}: EditableAreaFrameProps): ReactElement => {
  const t = useTranslations("core.editor");
  const {
    arrivingNodeId,
    dispatch,
    insertTarget,
    setInsertTarget,
    setPanel,
    state,
  } = useVisualEditor();
  const { dropIndicator } = useEditorDnd();
  const locked = area.children.some(child => child.locked);
  const nodeRef: EditorNodeRef = {
    areaId: null,
    kind: "area",
    nodeId: area.id,
    zoneId,
  };
  const { activatorProps, dragListeners, dragging, setNodeRef, style } =
    useSortableNode({
      childTypes: area.children.map(child => child.type),
      locked,
      index,
      nodeRef,
      type: undefined,
    });
  const {
    active,
    over,
    rejection,
    setNodeRef: setDropRef,
  } = useAreaDroppable({
    areaId: area.id,
    zoneId,
  });

  const capacity = zoneCapacity(state.zones[zoneId]);
  const full =
    capacity !== null && !fitsZoneMax(capacity.max, capacity.blocks + 1);
  const layout = areaLayoutWithDefaults(area.layout);
  const selected = sameNodeRef(state.selected, nodeRef);
  const inserting =
    insertTarget?.zoneId === zoneId && insertTarget.areaId === area.id;
  const tone = zoneDropTone(
    zoneDropState({
      active,
      inserting,
      over,
      rejected: rejection !== null,
    }),
    over,
  );
  const edge = areaDropEdge(dropIndicator, area.id, zoneId);
  const openSlots = areaOpenSlots({
    children: area.children.length,
    columns: layout.columns,
    full,
  });

  const select = () => {
    dispatch({ ref: nodeRef, type: "select" });
  };

  const remove = () => {
    dispatch({ ref: nodeRef, type: "remove" });
  };

  const unwrap = () => {
    dispatch({ ref: nodeRef, type: "unwrap-area" });
  };

  return (
    <div
      className={cn(
        "bg-muted text-foreground relative flex min-w-0 flex-col gap-1 rounded-xl border p-1 transition-[border-color,background-color,box-shadow,opacity] duration-150 ease-out motion-reduce:transition-none",
        dragging
          ? "border-primary/50 bg-primary/5 border-dashed"
          : cn(
              FRAME_CLASSES[tone],
              selected && "border-primary ring-primary ring-1",
            ),
        arrivingNodeId === area.id && NODE_ARRIVAL_CLASS,
      )}
      data-area-id={area.id}
      data-drop-edge={edge ?? undefined}
      data-selected={selected ? "" : undefined}
      ref={setNodeRef}
      style={{ ...style, ...areaMarginStyle(layout) }}
    >
      <div
        className={cn(
          "flex min-h-10 flex-wrap items-center justify-between gap-1 px-1 transition-opacity duration-150",
          dragging && "opacity-0",
        )}
      >
        <AreaSelectButton
          columns={layout.columns}
          locked={locked}
          onSelect={select}
          selected={selected}
          sortable={{ ...activatorProps, ...dragListeners }}
        />

        <AreaToolbar
          childCount={area.children.length}
          onRemove={remove}
          onSelect={select}
          onUnwrap={unwrap}
          removeRefused={
            locked || refusesRemoval(capacity, area.children.length)
          }
          ungroupRefused={
            locked || refusesUnwrap(capacity, area.children.length)
          }
        />
      </div>

      <AreaRejectionNotice rejection={rejection} tone={tone} />

      <div
        className={cn(
          "bg-card text-card-foreground ring-border @container/vn-area flex min-w-0 flex-col gap-3 rounded-lg p-2 shadow-xs ring-1 transition-opacity duration-150",
          dragging && "opacity-0",
        )}
      >
        <AreaCaption layout={layout} />
        <AreaGrid
          layout={layout}
          onSplit={split => {
            dispatch({
              ref: nodeRef,
              type: "update-area-layout",
              layout: { ...layout, split },
            });
          }}
          ref={setDropRef}
          resizable={!active && !dragging}
        >
          {children}
          {Array.from({ length: openSlots }, (_, slot) => (
            <AreaOpenSlot full={full} key={slot} tone={tone} />
          ))}
        </AreaGrid>

        {full ? null : (
          <Button
            className="self-center"
            onClick={() => {
              setInsertTarget({
                areaId: area.id,
                index: area.children.length,
                zoneId,
              });
              setPanel();
            }}
            size="sm"
            variant="ghost"
          >
            <PlusIcon aria-hidden />
            {t("area.add_block")}
          </Button>
        )}
      </div>

      {edge === null ? null : (
        <DropIndicator axis="vertical" edge={edge} key={edge} />
      )}
    </div>
  );
};
