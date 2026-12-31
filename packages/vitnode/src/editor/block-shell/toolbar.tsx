import type { ReactElement } from "react";

import { CopyIcon, PencilIcon, TrashIcon } from "@phosphor-icons/react/ssr";
import { isBlockAreaInstance } from "@vitnode/api/blocks/area";
import { cn } from "cn";
import { useTranslations } from "use-intl";

import type { AnyBlockInstance } from "../../blocks/types";
import type { EditorNodeRef, EditorZoneState } from "../state/types";

import { useVisualEditorActions } from "../context";
import { EditorIconButton } from "../icon-button";
import {
  refusesDuplicate,
  refusesRemoval,
  zoneCapacity,
} from "../state/bounds";
import { isRepairRemoval } from "../state/repair";
import {
  NODE_DESTRUCTIVE_ACTION_CLASS,
  NodeToolbar,
} from "../zones/node-chrome";
import { BlockLockButton } from "./lock-button";

interface BlockRefusals {
  duplicate: boolean;
  remove: boolean;
}

/** What the zone's limits, the area's room and the lock keep from a block. */
export const blockRefusals = (
  zone: EditorZoneState | undefined,
  areaId: null | string,
  instance: AnyBlockInstance,
): BlockRefusals => {
  const capacity = zoneCapacity(zone);
  const area =
    areaId === null ? undefined : zone?.nodes.find(node => node.id === areaId);

  return {
    duplicate: refusesDuplicate(
      capacity,
      1,
      area && isBlockAreaInstance(area) ? area.children.length : null,
    ),
    remove:
      Boolean(instance.locked) ||
      refusesRemoval(
        capacity,
        1,
        zone !== undefined && isRepairRemoval(zone, instance),
      ),
  };
};

export const BlockToolbar = ({
  locked,
  name,
  refused,
  selected,
  target,
}: {
  locked: boolean;
  name: string;
  refused: BlockRefusals;
  selected: boolean;
  target: EditorNodeRef;
}): ReactElement => {
  const t = useTranslations("core.editor");
  const { dispatch } = useVisualEditorActions();

  return (
    <NodeToolbar
      className={cn(
        "relative z-10 min-w-0 flex-wrap justify-end p-0.5",
        !selected && "bg-transparent shadow-none ring-0",
      )}
    >
      {(selected || locked) && (
        <BlockLockButton locked={locked} name={name} target={target} />
      )}
      {selected ? (
        <EditorIconButton
          disabled={refused.duplicate}
          label={t("block.duplicate", { name })}
          tooltip={t("duplicate")}
          onClick={() => dispatch({ ref: target, type: "duplicate" })}
        >
          <CopyIcon aria-hidden weight="duotone" />
        </EditorIconButton>
      ) : (
        !locked && (
          <EditorIconButton
            label={t("block.edit", { name })}
            onClick={() => {
              dispatch({ ref: target, type: "select" });
            }}
            tooltip={t("edit")}
          >
            <PencilIcon aria-hidden weight="duotone" />
          </EditorIconButton>
        )
      )}

      <EditorIconButton
        className={NODE_DESTRUCTIVE_ACTION_CLASS}
        disabled={refused.remove}
        label={t("block.remove", { name })}
        onClick={() => {
          dispatch({ ref: target, type: "remove" });
        }}
        tooltip={t("remove")}
      >
        <TrashIcon aria-hidden weight="duotone" />
      </EditorIconButton>
    </NodeToolbar>
  );
};
