import type { ReactElement, ReactNode } from "react";

import { ColumnsIcon } from "@phosphor-icons/react/ssr";
import { isBlockAreaInstance } from "@vitnode/api/blocks/area";
import { parseBlockId } from "@vitnode/api/blocks/namespace";
import { cn } from "cn";
import { useMemo } from "react";
import { useTranslations } from "use-intl";

import {
  WIDGET_OPTION_CLASS,
  WidgetOptionBody,
} from "@/components/widget-picker";

import type {
  AnyBlockInstance,
  BlockIcon,
  RegisteredBlock,
} from "../../blocks/types";
import type {
  AreaCatalogEntry,
  BlockCatalogEntry,
} from "../block-picker/catalog";
import type { VisualEditorState } from "../state/types";
import type { EditorDndContextValue } from "./context";
import type { EditorDragSource } from "./resolve-drop";

import { DragLift } from "../../lib/dnd/drag-lift";
import { DRAG_OVERLAY_LIFT_CLASS } from "../../lib/dnd/drag-motion";
import { BlockGlyph } from "../block-picker/block-glyph";
import { toBlockCatalogEntry } from "../block-picker/catalog";
import { containerNodes } from "../state/reducer";
import { EditableBlockBody } from "../zones/block-body";
import { findRegisteredBlock } from "./find-block";

type DragPreviewData =
  | { area: AreaCatalogEntry; kind: "catalog-area" }
  | { entry: BlockCatalogEntry; kind: "catalog-block" }
  | {
      entry: RegisteredBlock | undefined;
      icon: BlockIcon | undefined;
      index: number;
      instance: AnyBlockInstance | undefined;
      kind: "existing-block";
      name: string;
      namespace: null | string;
    }
  | { kind: "existing-area"; name: string };

export const dragPreviewLabel = (
  preview: DragPreviewData,
): NonNullable<EditorDndContextValue["slotLabel"]> => {
  switch (preview.kind) {
    case "catalog-area":
      return {
        icon: <ColumnsIcon aria-hidden weight="duotone" />,
        name: preview.area.name,
      };

    case "catalog-block":
      return {
        icon: <BlockGlyph icon={preview.entry.icon} />,
        name: preview.entry.name,
      };

    case "existing-area":
      return {
        icon: <ColumnsIcon aria-hidden weight="duotone" />,
        name: preview.name,
      };

    case "existing-block":
      return { icon: <BlockGlyph icon={preview.icon} />, name: preview.name };
  }
};

/** What the pointer carries for the current drag, or `null` between drags. */
export const useDragPreview = (
  dragging: EditorDragSource | null,
  state: VisualEditorState,
): DragPreviewData | null => {
  const t = useTranslations("core.editor");

  return useMemo<DragPreviewData | null>(() => {
    if (!dragging) return null;

    if (dragging.kind === "catalog-area") {
      return {
        area: { description: t("area.description"), name: t("area.name") },
        kind: "catalog-area",
      };
    }

    if (dragging.kind === "existing-area") {
      return { kind: "existing-area", name: t("area.name") };
    }

    if (dragging.kind === "catalog-block") {
      const found = findRegisteredBlock(state.zones, dragging.type);

      return {
        entry: found
          ? toBlockCatalogEntry(found)
          : {
              description: undefined,
              icon: undefined,
              name: dragging.type,
              namespace: parseBlockId(dragging.type)?.namespace ?? "",
              type: dragging.type,
            },
        kind: "catalog-block",
      };
    }

    const entry = state.zones[dragging.container.zoneId]?.registry?.get(
      dragging.type,
    );

    const instance = containerNodes(state, dragging.container)?.find(
      node => node.id === dragging.nodeId,
    );

    return {
      entry,
      icon: entry?.definition.icon,
      index: dragging.index,
      instance:
        instance === undefined || isBlockAreaInstance(instance)
          ? undefined
          : instance,
      kind: "existing-block",
      name: entry?.definition.name ?? entry?.definition.id ?? dragging.type,
      namespace: parseBlockId(dragging.type)?.namespace ?? null,
    };
  }, [dragging, state, t]);
};

export const DragPreview = ({
  icon,
  preview,
}: {
  icon: ReactNode;
  preview: DragPreviewData;
}): ReactElement => {
  if (preview.kind === "catalog-area" || preview.kind === "catalog-block") {
    // The card the pointer picked up, at the size it was picked up at.
    return (
      <DragLift>
        <div
          className={cn(
            WIDGET_OPTION_CLASS,
            "ring-border size-full rounded-lg ring-1",
            DRAG_OVERLAY_LIFT_CLASS,
          )}
        >
          <WidgetOptionBody
            entry={
              preview.kind === "catalog-area" ? preview.area : preview.entry
            }
            icon={icon}
          />
        </div>
      </DragLift>
    );
  }

  // Sized to the node it was picked up from, so what follows the
  // pointer keeps the footprint the drop is about to give it.
  return (
    <DragLift>
      {preview.kind === "existing-block" && preview.instance !== undefined ? (
        <div
          className={cn(
            "bg-card text-card-foreground size-full overflow-hidden rounded-xl border",
            DRAG_OVERLAY_LIFT_CLASS,
          )}
        >
          <div className="pointer-events-none" inert>
            <EditableBlockBody
              entry={preview.entry}
              index={preview.index}
              instance={preview.instance}
            />
          </div>
        </div>
      ) : (
        <div
          className={cn(
            "bg-popover text-popover-foreground flex h-full w-full items-start gap-3 overflow-hidden rounded-lg border p-3",
            DRAG_OVERLAY_LIFT_CLASS,
          )}
        >
          <span
            aria-hidden="true"
            className="bg-muted text-foreground flex size-9 shrink-0 items-center justify-center rounded-md [&_svg]:size-5"
          >
            {icon}
          </span>
          <span className="flex min-w-0 flex-col">
            <span className="truncate text-sm leading-relaxed font-medium">
              {preview.name}
            </span>
            {preview.kind === "existing-block" && preview.namespace !== null ? (
              <span className="text-muted-foreground truncate text-xs leading-relaxed">
                {preview.namespace}
              </span>
            ) : null}
          </span>
        </div>
      )}
    </DragLift>
  );
};
