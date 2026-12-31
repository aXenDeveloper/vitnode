import type { ReactElement, ReactNode } from "react";

import { DotsSixVerticalIcon, WarningIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import { useTranslations } from "use-intl";

import type { AnyBlockInstance } from "../../blocks/types";
import type { EditorDropIndicator } from "../dnd/context";
import type { SortableNode } from "../dnd/use-sortable-node";
import type { EditorNodeRef, EditorZoneState } from "../state/types";
import type { EditableBlockIssue } from "./issue";

import { useVisualEditorActions, useVisualEditorPreview } from "../context";
import { useEditorDnd } from "../dnd/context";
import { useSortableNode } from "../dnd/use-sortable-node";
import { zoneRegistry } from "../state/capabilities";
import { DropIndicator, NODE_ARRIVAL_CLASS } from "../zones/node-chrome";
import { editableBlockIssue } from "./issue";
import { blockRefusals, BlockToolbar } from "./toolbar";

const ISSUE_LABELS = {
  "invalid-data": "block.issue.invalid_data",
  "not-allowed": "block.issue.not_allowed",
  "unknown-type": "block.issue.unknown_type",
  "unknown-variant": "block.issue.unknown_variant",
} as const satisfies Record<EditableBlockIssue["kind"], string>;

/**
 * Everything the shell reads from editor state arrives as props, never from
 * the whole-editor context: the zone memoizes each block on them, so a
 * keystroke in one block leaves other zones alone and re-renders no other
 * block's body.
 */
export interface EditableBlockShellProps {
  areaId: null | string;
  arriving: boolean;
  children: ReactNode;
  index: number;
  instance: AnyBlockInstance;
  selected: boolean;
  zone: EditorZoneState | undefined;
  zoneId: string;
}

const isPlacedAt = (
  indicator: EditorDropIndicator | null,
  { areaId, nodeId, zoneId }: EditorNodeRef,
): boolean =>
  indicator?.nodeId === nodeId &&
  indicator.zoneId === zoneId &&
  indicator.areaId === areaId;

/** The block's name: selects it on click and drags it unless it is locked. */
const BlockGrip = ({
  activatorProps,
  dragListeners,
  locked,
  name,
  onSelect,
  selected,
}: Pick<SortableNode, "activatorProps" | "dragListeners"> & {
  locked: boolean;
  name: string;
  onSelect: () => void;
  selected: boolean;
}): ReactElement => {
  const t = useTranslations("core.editor");

  return (
    <button
      {...(locked ? {} : activatorProps)}
      {...(locked ? {} : dragListeners)}
      aria-current={selected}
      className={cn(
        "text-muted-foreground hover:text-foreground focus-visible:after:ring-ring flex min-w-0 flex-1 items-center gap-1.5 px-1 text-start text-sm font-medium outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-2 pointer-coarse:min-h-11",
        !locked && "cursor-grab active:cursor-grabbing",
      )}
      onClick={onSelect}
      type="button"
    >
      {!locked && (
        <DotsSixVerticalIcon aria-hidden className="size-4 shrink-0" />
      )}
      <span aria-hidden className="truncate">
        {name}
      </span>
      <span className="sr-only">{t("block.select", { name })}</span>
    </button>
  );
};

export const EditableBlockShell = ({
  areaId,
  arriving,
  children,
  index,
  instance,
  selected,
  zone,
  zoneId,
}: EditableBlockShellProps): ReactElement => {
  const t = useTranslations("core.editor");
  const { dispatch } = useVisualEditorActions();
  const preview = useVisualEditorPreview();
  const { dropIndicator } = useEditorDnd();
  const nodeRef: EditorNodeRef = {
    areaId,
    kind: "block",
    nodeId: instance.id,
    zoneId,
  };
  const { activatorProps, dragListeners, dragging, setNodeRef, style } =
    useSortableNode({
      index,
      locked: instance.locked,
      nodeRef,
      type: instance.type,
    });

  if (preview) return <>{children}</>;

  const entry = zoneRegistry(zone)?.get(instance.type);
  const name = entry?.definition.name ?? instance.type;
  const issue = editableBlockIssue({
    allowedBlocks: zone?.allowedBlocks,
    dataCheck: "schema",
    entry,
    instance,
  });
  const locked = Boolean(instance.locked);
  const placed = isPlacedAt(dropIndicator, nodeRef) ? dropIndicator : null;

  return (
    <div
      className={cn(
        "relative min-w-0 rounded-xl transition-[box-shadow,background-color,outline-color] duration-150 ease-out motion-reduce:transition-none",
        dragging
          ? "bg-primary/5 outline-primary/50 outline-2 -outline-offset-2 outline-dashed"
          : selected
            ? "ring-primary ring-2"
            : "hover:ring-primary/50 hover:ring-1",
        arriving && NODE_ARRIVAL_CLASS,
      )}
      data-block-id={instance.id}
      data-block-type={instance.type}
      data-drop-edge={placed?.edge}
      data-selected={selected ? "" : undefined}
      ref={setNodeRef}
      style={style}
    >
      <div
        className={cn(
          "flex items-center gap-1 px-1 py-0.5",
          dragging && "opacity-0",
        )}
      >
        <BlockGrip
          activatorProps={activatorProps}
          dragListeners={dragListeners}
          locked={locked}
          name={name}
          onSelect={() => {
            dispatch({ ref: nodeRef, type: "select" });
          }}
          selected={selected}
        />

        <BlockToolbar
          locked={locked}
          name={name}
          refused={blockRefusals(zone, areaId, instance)}
          selected={selected}
          target={nodeRef}
        />
      </div>

      {issue === null ? null : (
        <p className="text-destructive pointer-events-none flex items-center gap-1 px-2 pb-1 text-xs leading-relaxed">
          <WarningIcon aria-hidden="true" className="size-3" weight="duotone" />
          {t(ISSUE_LABELS[issue.kind])}
        </p>
      )}

      <div
        className={cn(
          "transition-opacity duration-150 motion-reduce:transition-none",
          dragging && "opacity-0",
        )}
        inert
      >
        {children}
      </div>
      {placed === null ? null : (
        <DropIndicator
          axis={placed.axis}
          edge={placed.edge}
          key={placed.edge}
        />
      )}
    </div>
  );
};
