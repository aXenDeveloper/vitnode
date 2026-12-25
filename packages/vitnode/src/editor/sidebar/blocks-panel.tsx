import type { ReactElement } from "react";

import {
  ColumnsIcon,
  CrosshairIcon,
  SquaresFourIcon,
  XIcon,
} from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import { useMemo, useState } from "react";
import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardPanel, CardTitle } from "@/components/ui/card";
import { TooltipWithContent } from "@/components/ui/tooltip";
import {
  WIDGET_OPTION_CLASS,
  WidgetPickerSearch,
  WidgetOptionBody,
} from "@/components/widget-picker";

import type {
  AreaCatalogEntry,
  BlockCatalogEntry,
} from "../block-picker/catalog";

import { getDefaultBlockRegistry } from "../../blocks/registry";
import { BlockGlyph } from "../block-picker/block-glyph";
import {
  blockCatalogNotice,
  groupBlockCatalog,
  mergeBlockCatalogs,
} from "../block-picker/catalog";
import { useVisualEditor } from "../context";
import {
  useAreaCatalogDraggable,
  useCatalogDraggable,
} from "../dnd/use-catalog-draggable";
import { refusesRootNode } from "../state/bounds";
import { zoneDisplayName } from "../zones/zone-name";
import { insertTargetScope } from "./insert-target";
import { EditorPanelHeader } from "./panel-header";

const CATALOG_ITEM_CLASS = cn(
  WIDGET_OPTION_CLASS,
  "group/entry enabled:hover:bg-muted enabled:hover:text-foreground enabled:active:bg-foreground/10 data-dragging:bg-primary/5 ease-fluid focus-visible:outline-ring cursor-grab transition-[background-color,opacity] duration-150 focus-visible:outline-2 focus-visible:-outline-offset-2 enabled:active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-50 data-dragging:opacity-50 motion-reduce:transition-none",
);

const BlockCatalogItem = ({
  entry,
}: {
  entry: BlockCatalogEntry;
}): ReactElement => {
  const t = useTranslations("core.editor");
  const { canInsertBlock, insertBlock } = useVisualEditor();
  const { dragging, handleProps, setNodeRef } = useCatalogDraggable({
    type: entry.type,
  });

  return (
    <button
      {...handleProps}
      aria-label={t("picker.add", { name: entry.name })}
      className={CATALOG_ITEM_CLASS}
      data-dragging={dragging ? "" : undefined}
      disabled={!canInsertBlock(entry.type)}
      onClick={() => {
        insertBlock({ type: entry.type });
      }}
      ref={setNodeRef}
      type="button"
    >
      <WidgetOptionBody entry={entry} icon={<BlockGlyph icon={entry.icon} />} />
    </button>
  );
};

const AreaCatalogItem = ({
  area,
}: {
  area: AreaCatalogEntry;
}): ReactElement => {
  const t = useTranslations("core.editor");
  const { insertArea, insertTarget, state } = useVisualEditor();
  const { dragging, handleProps, setNodeRef } = useAreaCatalogDraggable();
  const zoneId = insertTarget?.zoneId ?? state.order[0];

  return (
    <button
      {...handleProps}
      aria-label={t("picker.add_area")}
      className={CATALOG_ITEM_CLASS}
      data-dragging={dragging ? "" : undefined}
      disabled={refusesRootNode(
        zoneId === undefined ? undefined : state.zones[zoneId],
      )}
      onClick={() => {
        insertArea({});
      }}
      ref={setNodeRef}
      type="button"
    >
      <WidgetOptionBody
        entry={area}
        icon={<ColumnsIcon aria-hidden weight="duotone" />}
      />
    </button>
  );
};

const InsertTargetChip = (): null | ReactElement => {
  const t = useTranslations("core.editor");
  const { insertTarget, setInsertTarget } = useVisualEditor();
  const scope = insertTargetScope(insertTarget);

  if (insertTarget === null || scope === null) return null;

  return (
    <div className="bg-primary/10 text-primary animate-in fade-in slide-in-from-top-1 flex items-center gap-2 rounded-md py-1 ps-2.5 pe-1 duration-150 ease-out motion-reduce:animate-none">
      <CrosshairIcon
        aria-hidden="true"
        className="size-3.5 shrink-0"
        weight="duotone"
      />

      <span className="min-w-0 flex-1 truncate text-xs leading-relaxed font-medium">
        {scope === "area"
          ? t("insert_for_area", { zone: zoneDisplayName(insertTarget.zoneId) })
          : t("insert_for", { zone: zoneDisplayName(insertTarget.zoneId) })}
      </span>

      <TooltipWithContent text={t("insert_clear")}>
        <Button
          aria-label={t("insert_clear")}
          onClick={() => {
            setInsertTarget(null);
          }}
          size="icon-xs"
          variant="ghost"
        >
          <XIcon aria-hidden />
        </Button>
      </TooltipWithContent>
    </div>
  );
};

export const AvailableBlocksPanel = (): ReactElement => {
  const t = useTranslations("core.editor");
  const { insertTarget, state } = useVisualEditor();
  const [query, setQuery] = useState("");

  const catalog = useMemo(() => {
    const targeted = insertTarget
      ? [state.zones[insertTarget.zoneId]]
      : Object.values(state.zones);
    const zones = targeted.length > 0 ? targeted : [undefined];

    return mergeBlockCatalogs({
      fallback: getDefaultBlockRegistry(),
      sources: zones.map(zone => ({
        allowedBlocks: zone?.allowedBlocks,
        registry: zone?.registry,
      })),
    });
  }, [insertTarget, state.zones]);

  const groups = groupBlockCatalog({
    entries: catalog.entries,
    layout:
      insertTarget?.areaId === undefined || insertTarget.areaId === null
        ? {
            area: { description: t("area.description"), name: t("area.name") },
            label: t("picker.layout_group"),
          }
        : undefined,
    query,
  });

  const notice = blockCatalogNotice({
    installed: catalog.installed,
    matched: groups.reduce(
      (total, group) =>
        group.kind === "namespace" ? total + group.entries.length : total,
      0,
    ),
    offered: catalog.entries.length,
  });

  return (
    <div className="flex flex-col">
      <EditorPanelHeader
        description={t("picker.hint")}
        icon={<SquaresFourIcon aria-hidden weight="duotone" />}
        title={t("available_blocks")}
      >
        <InsertTargetChip />
      </EditorPanelHeader>

      <div className="flex flex-col gap-3 px-3 pb-4">
        <WidgetPickerSearch
          clearLabel={t("picker.clear")}
          label={t("picker.search")}
          query={query}
          setQuery={setQuery}
        />

        {groups.length > 0
          ? groups.map(group => (
              <Card key={group.id} render={<section />} size="sm">
                <CardHeader>
                  <CardTitle className="first-letter:uppercase" render={<h3 />}>
                    {group.label}
                  </CardTitle>
                </CardHeader>
                <CardPanel render={<ul />}>
                  {group.kind === "layout" ? (
                    <li>
                      <AreaCatalogItem area={group.area} />
                    </li>
                  ) : (
                    group.entries.map(entry => (
                      <li key={entry.type}>
                        <BlockCatalogItem entry={entry} />
                      </li>
                    ))
                  )}
                </CardPanel>
              </Card>
            ))
          : null}

        {notice === null ? null : (
          <p
            className="text-muted-foreground py-6 text-center text-sm leading-relaxed text-balance"
            role="status"
          >
            {t(`picker.${notice}`)}
          </p>
        )}
      </div>
    </div>
  );
};
