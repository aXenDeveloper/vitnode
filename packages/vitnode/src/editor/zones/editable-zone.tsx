import type { ReactElement } from "react";

import {
  PlusIcon,
  ProhibitIcon,
  SquaresFourIcon,
} from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import { createElement } from "react";
import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";

import type { ContentZoneMount } from "../../blocks/edit-context";
import type { ContentNode } from "../../blocks/types";
import type { EditorPreviewDevice } from "../context";
import type { ZoneDropTone } from "./drop-state";

import { ContentRenderer } from "../../blocks/renderer";
import { useVisualEditor, useVisualEditorActions } from "../context";
import { useZoneDroppable } from "../dnd/use-container-droppable";
import {
  fitsRootNodeCap,
  fitsZoneMax,
  zoneBlockCount,
  zoneRootNodeCount,
} from "../state/bounds";
import { zoneDropState, zoneDropTone } from "./drop-state";
import { InvalidZoneEntries } from "./invalid-entries";
import { DROP_TARGET_CLASSES } from "./node-chrome";
import { ZONE_REJECTION_LABELS } from "./rejection-labels";
import { useZoneMount } from "./use-zone-mount";
import { zoneDisplayName } from "./zone-name";
import { ZoneNodes } from "./zone-nodes";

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

const previewClassName = (device: EditorPreviewDevice): string =>
  cn(
    "group/editor-preview @container/preview mx-auto w-full min-w-0",
    device === "phone" && "max-w-98",
    device === "tablet" && "max-w-192",
    device === "desktop" ? "contents" : "flex flex-col gap-[inherit]",
  );

/** Aims the block picker at the end of the zone, or says why it can't. */
const AddBlockAction = ({
  full,
  highlighted,
  index,
  zoneId,
}: {
  full: boolean;
  highlighted: boolean;
  index: number;
  zoneId: string;
}): ReactElement => {
  const t = useTranslations("core.editor");
  const { setInsertTarget, setPanel } = useVisualEditorActions();

  if (full) {
    return (
      <p className="text-muted-foreground text-xs leading-relaxed text-pretty">
        {t("zone.full")}
      </p>
    );
  }

  return (
    <Button
      onClick={() => {
        setInsertTarget({ areaId: null, index, zoneId });
        setPanel();
      }}
      size="sm"
      variant={highlighted ? "default" : "outline"}
    >
      <PlusIcon aria-hidden />
      {t("zone.add_block")}
    </Button>
  );
};

const EmptyZone = ({
  notAllowed,
  tone,
}: {
  /** Shown while the zone refuses what is dragged. */
  notAllowed: ReactElement;
  tone: ZoneDropTone;
}): ReactElement => {
  const t = useTranslations("core.editor");

  return (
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
  );
};

export const EditableZone = ({
  mount,
}: {
  mount: ContentZoneMount;
}): null | ReactElement => {
  const t = useTranslations("core.editor");
  const { insertTarget, preview, previewDevice, state } = useVisualEditor();
  const { active, over, rejection, setNodeRef } = useZoneDroppable({
    zoneId: mount.id,
  });
  const incoming = useZoneMount(mount);
  const zone = state.zones[mount.id];
  const nodes: readonly ContentNode[] = zone?.nodes ?? incoming.nodes;
  const invalid = zone?.invalid ?? incoming.invalid;

  if (preview) {
    if (nodes.length === 0) return null;
    return (
      <div
        className={previewClassName(previewDevice)}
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

  const inserting = insertTarget?.zoneId === mount.id;
  const tone = zoneDropTone(
    zoneDropState({ active, inserting, over, rejected: rejection !== null }),
    over,
  );
  const full =
    !fitsZoneMax(mount.max, zoneBlockCount(nodes) + 1) ||
    !fitsRootNodeCap(zoneRootNodeCount(nodes) + 1);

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
        {tone === "rejected" && nodes.length > 0 ? (
          notAllowed
        ) : (
          <AddBlockAction
            full={full}
            highlighted={HIGHLIGHTED_TONES.has(tone)}
            index={nodes.length}
            zoneId={mount.id}
          />
        )}
      </div>
      {invalid.length === 0 ? null : (
        <InvalidZoneEntries entries={invalid} zoneId={mount.id} />
      )}

      {nodes.length === 0 ? (
        <EmptyZone notAllowed={notAllowed} tone={tone} />
      ) : (
        <ZoneNodes
          mountRegistry={mount.registry}
          nodes={nodes}
          zone={zone}
          zoneId={mount.id}
        />
      )}
    </div>
  );
};
