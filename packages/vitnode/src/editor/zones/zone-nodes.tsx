import type { ReactElement } from "react";

import { isBlockAreaInstance } from "@vitnode/api/blocks/area";
import { Fragment, memo } from "react";

import type { ContentZoneMount } from "../../blocks/edit-context";
import type {
  AnyBlockInstance,
  BlockRegistry,
  ContentNode,
} from "../../blocks/types";
import type { EditorZoneState } from "../state/types";

import { resolveBlockRegistry } from "../../blocks/registry";
import { EditableBlockShell } from "../block-shell/block-shell";
import { useVisualEditor } from "../context";
import { ContainerSortable } from "../dnd/container-sortable";
import { sameNodeRef } from "../state/reducer";
import { EditableAreaFrame } from "./area-frame";
import { EditableBlockBody } from "./block-body";
import { EditorDropSlot } from "./drop-slot";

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

/** The zone's blocks and areas in order, with a drop slot around each. */
export const ZoneNodes = ({
  mountRegistry,
  nodes,
  zone,
  zoneId,
}: {
  mountRegistry: ContentZoneMount["registry"];
  nodes: readonly ContentNode[];
  zone: EditorZoneState | undefined;
  zoneId: string;
}): ReactElement => {
  const { arrivingNodeId, state } = useVisualEditor();
  const registry = resolveBlockRegistry(zone?.registry ?? mountRegistry);
  const isSelected = (areaId: null | string, nodeId: string): boolean =>
    sameNodeRef(state.selected, { areaId, kind: "block", nodeId, zoneId });

  return (
    <ContainerSortable container={{ areaId: null, zoneId }} nodes={nodes}>
      {nodes.map((node, index) => (
        <Fragment key={node.id}>
          <EditorDropSlot
            areaId={null}
            edge="before"
            nodeId={node.id}
            zoneId={zoneId}
          />
          {isBlockAreaInstance(node) ? (
            <EditableAreaFrame area={node} index={index} zoneId={zoneId}>
              <ContainerSortable
                columns={node.layout.columns}
                container={{ areaId: node.id, zoneId }}
                nodes={node.children}
              >
                {node.children.map((child, childIndex) => (
                  <Fragment key={child.id}>
                    <EditorDropSlot
                      areaId={node.id}
                      edge="before"
                      nodeId={child.id}
                      zoneId={zoneId}
                    />
                    <EditableBlock
                      areaId={node.id}
                      arriving={arrivingNodeId === child.id}
                      index={childIndex}
                      instance={child}
                      registry={registry}
                      selected={isSelected(node.id, child.id)}
                      zone={zone}
                      zoneId={zoneId}
                    />
                    <EditorDropSlot
                      areaId={node.id}
                      edge="after"
                      nodeId={child.id}
                      zoneId={zoneId}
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
              zoneId={zoneId}
            />
          )}
          <EditorDropSlot
            areaId={null}
            edge="after"
            nodeId={node.id}
            zoneId={zoneId}
          />
        </Fragment>
      ))}
    </ContainerSortable>
  );
};
