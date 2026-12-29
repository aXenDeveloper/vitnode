import type { ReactElement } from "react";

import {
  PlusIcon,
  ProhibitIcon,
  SquaresFourIcon,
} from "@phosphor-icons/react/ssr";
import { isBlockAreaInstance } from "@vitnode/api/blocks/area";
import { cn } from "cn";
import { createElement, Fragment, memo, useEffect, useMemo } from "react";
import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";

import type { ContentZoneMount } from "../../blocks/edit-context";
import type {
  AnyBlockInstance,
  BlockRegistry,
  ContentNode,
} from "../../blocks/types";
import type { EditorZoneMount, EditorZoneState } from "../state/types";
import type { ZoneDropTone } from "./drop-state";

import { resolveBlockRegistry } from "../../blocks/registry";
import { ContentRenderer } from "../../blocks/renderer";
import { EditableBlockShell } from "../block-shell/block-shell";
import { useVisualEditor, useVisualEditorActions } from "../context";
import { ContainerSortable } from "../dnd/container-sortable";
import { useZoneDroppable } from "../dnd/use-container-droppable";
import {
  fitsRootNodeCap,
  fitsZoneMax,
  zoneBlockCount,
  zoneRootNodeCount,
} from "../state/bounds";
import { sameNodeRef } from "../state/reducer";
import { EditableAreaFrame } from "./area-frame";
import { EditableBlockBody } from "./block-body";
import { classifyZoneEntries } from "./classify";
import { EditorDropSlot } from "./drop-slot";
import { zoneDropState, zoneDropTone } from "./drop-state";
import { InvalidZoneEntries } from "./invalid-entries";
import { DROP_TARGET_CLASSES } from "./node-chrome";
import { ZONE_REJECTION_LABELS } from "./rejection-labels";
import { zoneDisplayName } from "./zone-name";

const ZONE_CLASSES = {
  blocked: "outline-input opacity-50",
  idle: "outline-transparent hover:outline-input",
  inserting: "bg-primary/3 outline-primary/70",
  over: "bg-primary/5 outline-primary",
  rejected: "bg-destructive/5 outline-destructive/70",
  targeting: "bg-primary/3 outline-primary/50",
} as const satisfies Record<ZoneDropTone, string>;

const HIGHLIGHTED_TONES: ReadonlySet<ZoneDropTone> = new Set([
  "inserting",
  "over",
  "targeting",
]);

const EditableBlock = memo(
  ({
    areaId,
    arriving,
    index,
    instance,
    registry,
    selected,
    zone,
    zoneId,
  }: {
    areaId: null | string;
    arriving: boolean;
    index: number;
    instance: AnyBlockInstance;
    registry: BlockRegistry | undefined;
    selected: boolean;
    zone: EditorZoneState | undefined;
    zoneId: string;
  }): ReactElement => {
    const entry = registry?.get(instance.type);

    return (
      <EditableBlockShell
        areaId={areaId}
        arriving={arriving}
        index={index}
        instance={instance}
        selected={selected}
        zone={zone}
        zoneId={zoneId}
      >
        <EditableBlockBody entry={entry} index={index} instance={instance} />
      </EditableBlockShell>
    );
  },
);

export const EditableZone = ({
  mount,
}: {
  mount: ContentZoneMount;
}): null | ReactElement => {
  const t = useTranslations("core.editor");
  const { arrivingNodeId, insertTarget, preview, previewDevice, state } =
    useVisualEditor();
  const { dispatch, setInsertTarget, setPanel } = useVisualEditorActions();
  const { active, over, rejection, setNodeRef } = useZoneDroppable({
    zoneId: mount.id,
  });
  const { id } = mount;

  const incoming = useMemo((): EditorZoneMount => {
    const { invalid, nodes } = classifyZoneEntries(mount.blocks);

    return {
      allowedBlocks: mount.allowedBlocks,
      id: mount.id,
      invalid,
      max: mount.max,
      min: mount.min,
      nodes,
      registry: mount.registry,
    };
  }, [
    mount.allowedBlocks,
    mount.blocks,
    mount.id,
    mount.max,
    mount.min,
    mount.registry,
  ]);

  useEffect(() => {
    dispatch({ type: "mount", zone: incoming });
  }, [dispatch, incoming]);

  useEffect(
    () => () => {
      dispatch({ type: "unmount", zoneId: id });
    },
    [dispatch, id],
  );

  const zone = state.zones[mount.id];
  const nodes: readonly ContentNode[] = zone?.nodes ?? incoming.nodes;
  const invalid = zone?.invalid ?? incoming.invalid;

  if (preview) {
    if (nodes.length === 0) return null;
    return (
      <div
        className={cn(
          "group/editor-preview @container/preview mx-auto w-full min-w-0",
          previewDevice === "phone" && "max-w-98",
          previewDevice === "tablet" && "max-w-192",
          previewDevice === "desktop"
            ? "contents"
            : "flex flex-col gap-[inherit]",
        )}
        data-editor-preview={previewDevice}
      >
        {createElement(ContentRenderer, {
          allowed: mount.allowedBlocks,
          blocks: nodes,
          fallback: mount.fallback,
          registry: mount.registry,
          validate: mount.validate,
        })}
      </div>
    );
  }

  const registry =
    nodes.length === 0
      ? undefined
      : resolveBlockRegistry(zone?.registry ?? mount.registry);
  const inserting = insertTarget?.zoneId === mount.id;
  const tone = zoneDropTone(
    zoneDropState({ active, inserting, over, rejected: rejection !== null }),
    over,
  );
  const highlighted = HIGHLIGHTED_TONES.has(tone);
  const isSelected = (areaId: null | string, nodeId: string): boolean =>
    sameNodeRef(state.selected, { areaId, kind: "block", nodeId, zoneId: id });
  const full =
    !fitsZoneMax(mount.max, zoneBlockCount(nodes) + 1) ||
    !fitsRootNodeCap(zoneRootNodeCount(nodes) + 1);

  const addBlock = (
    <Button
      onClick={() => {
        setInsertTarget({
          areaId: null,
          index: nodes.length,
          zoneId: mount.id,
        });
        setPanel();
      }}
      size="sm"
      variant={highlighted ? "default" : "outline"}
    >
      <PlusIcon aria-hidden />
      {t("zone.add_block")}
    </Button>
  );

  const addAction = full ? (
    <p className="text-muted-foreground text-xs leading-relaxed text-pretty">
      {t("zone.full")}
    </p>
  ) : (
    addBlock
  );

  const notAllowed = (
    <p className="text-destructive flex items-center gap-1.5 text-xs leading-relaxed text-pretty">
      <ProhibitIcon
        aria-hidden="true"
        className="size-3.5 shrink-0"
        weight="duotone"
      />
      {t(
        rejection === null ? "zone.rejected" : ZONE_REJECTION_LABELS[rejection],
      )}
    </p>
  );

  return (
    <div
      className={cn(
        "bg-card text-card-foreground ring-border/50 relative flex min-w-0 flex-col gap-1 rounded-xl p-1 ring-1 outline-1 transition-[outline-color,background-color,opacity] duration-150 ease-out motion-reduce:transition-none",
        nodes.length === 0 ? "outline-none" : ZONE_CLASSES[tone],
      )}
      data-editor-zone={tone}
      ref={setNodeRef}
    >
      <div className="flex min-h-10 flex-wrap items-center justify-between gap-2 px-2 py-1.5">
        <span className="flex min-w-0 items-center gap-2 text-sm font-semibold">
          <SquaresFourIcon
            aria-hidden
            className="text-primary size-4 shrink-0"
            weight="duotone"
          />
          <span className="sr-only">{t("zone.label")} </span>
          <span className="truncate">{zoneDisplayName(mount.id)}</span>
          {inserting && <span className="sr-only"> {t("zone.targeted")}</span>}
        </span>
        {tone === "rejected" && nodes.length > 0 ? notAllowed : addAction}
      </div>
      {invalid.length === 0 ? null : (
        <InvalidZoneEntries entries={invalid} zoneId={mount.id} />
      )}

      {nodes.length === 0 ? (
        <div
          className={cn(
            "ease-fluid flex min-h-16 items-center justify-center rounded-lg border border-dashed px-3 py-3 text-center transition-colors duration-150 motion-reduce:transition-none",
            DROP_TARGET_CLASSES[tone],
            tone === "idle" && "bg-background/60 text-muted-foreground",
          )}
        >
          {tone === "rejected" ? (
            notAllowed
          ) : (
            <p className="text-sm leading-relaxed text-pretty">
              {t("zone.drop_here")}
            </p>
          )}
        </div>
      ) : (
        <ContainerSortable
          container={{ areaId: null, zoneId: mount.id }}
          nodes={nodes}
        >
          {nodes.map((node, index) => (
            <Fragment key={node.id}>
              <EditorDropSlot
                areaId={null}
                edge="before"
                nodeId={node.id}
                zoneId={mount.id}
              />
              {isBlockAreaInstance(node) ? (
                <EditableAreaFrame area={node} index={index} zoneId={mount.id}>
                  <ContainerSortable
                    columns={node.layout.columns}
                    container={{ areaId: node.id, zoneId: mount.id }}
                    nodes={node.children}
                  >
                    {node.children.map((child, childIndex) => (
                      <Fragment key={child.id}>
                        <EditorDropSlot
                          areaId={node.id}
                          edge="before"
                          nodeId={child.id}
                          zoneId={mount.id}
                        />
                        <EditableBlock
                          areaId={node.id}
                          arriving={arrivingNodeId === child.id}
                          index={childIndex}
                          instance={child}
                          registry={registry}
                          selected={isSelected(node.id, child.id)}
                          zone={zone}
                          zoneId={mount.id}
                        />
                        <EditorDropSlot
                          areaId={node.id}
                          edge="after"
                          nodeId={child.id}
                          zoneId={mount.id}
                        />
                      </Fragment>
                    ))}
                  </ContainerSortable>
                </EditableAreaFrame>
              ) : (
                <EditableBlock
                  areaId={null}
                  arriving={arrivingNodeId === node.id}
                  index={index}
                  instance={node}
                  registry={registry}
                  selected={isSelected(null, node.id)}
                  zone={zone}
                  zoneId={mount.id}
                />
              )}
              <EditorDropSlot
                areaId={null}
                edge="after"
                nodeId={node.id}
                zoneId={mount.id}
              />
            </Fragment>
          ))}
        </ContainerSortable>
      )}
    </div>
  );
};
