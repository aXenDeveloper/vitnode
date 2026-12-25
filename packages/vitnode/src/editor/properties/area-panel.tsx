import type { ReactElement, ReactNode } from "react";

import {
  ArrowsLeftRightIcon,
  ColumnsIcon,
  CopyIcon,
  ExcludeIcon,
  TrashIcon,
} from "@phosphor-icons/react/ssr";
import {
  areaLayoutWithDefaults,
  isAreaAlign,
  isAreaColumns,
  isAreaJustify,
  isAreaSplit,
  isAreaVisibility,
} from "@vitnode/api/blocks/area";
import {
  AREA_SPLITS,
  AREA_TITLE_MAX_LENGTH,
  AREA_VISIBILITIES,
} from "@vitnode/api/blocks/const";
import { useState } from "react";
import { useTranslations } from "use-intl";

import type { BlockAreaInstance, BlockAreaLayout } from "../../blocks/types";
import type { EditorNodeRef } from "../state/types";

import { ConfirmActionAlertDialog } from "../../components/confirm-action/confirm-action-alert-dialog";
import { Button } from "../../components/ui/button";
import {
  Card,
  CardHeader,
  CardPanel,
  CardTitle,
} from "../../components/ui/card";
import { Input } from "../../components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../components/ui/select";
import { Slider } from "../../components/ui/slider";
import { ToggleGroup, ToggleGroupItem } from "../../components/ui/toggle-group";
import { useVisualEditor } from "../context";
import { useEditorDnd } from "../dnd/context";
import { EditorIconButton } from "../icon-button";
import {
  EditorPanelBack,
  EditorPanelHeader,
  EditorPanelSeparator,
} from "../sidebar/panel-header";
import {
  refusesDuplicate,
  refusesRemoval,
  refusesUnwrap,
  zoneCapacity,
} from "../state/bounds";
import {
  AREA_LAYOUT_OPTIONS,
  AREA_SPACING_RANGE,
  areaDeleteMode,
  areaRatio,
  clampAreaSpacing,
  nextAreaLayout,
} from "./area-layout";
import { afterDialogExit } from "./dialog-exit";
import { LabelledControl } from "./labelled-control";

interface TokenOption {
  label: string;
  value: string;
}

const AreaPanelGroup = ({
  children,
  title,
}: {
  children: ReactNode;
  title: string;
}): ReactElement => (
  <Card render={<section />} size="sm">
    <CardHeader>
      <CardTitle render={<h3 />}>{title}</CardTitle>
    </CardHeader>
    <CardPanel>
      <div className="flex flex-col gap-4 p-3">{children}</div>
    </CardPanel>
  </Card>
);

const AreaColumnsControl = ({
  label,
  onSelect,
  value,
}: {
  label: string;
  onSelect: (value: BlockAreaLayout["columns"]) => void;
  value: BlockAreaLayout["columns"];
}): ReactElement => {
  const t = useTranslations("core.editor");

  return (
    <LabelledControl label={label}>
      {ids => (
        <ToggleGroup
          {...ids}
          className="w-full"
          onValueChange={next => {
            const picked = Number(next[0]);

            if (isAreaColumns(picked)) onSelect(picked);
          }}
          value={[String(value)]}
        >
          {AREA_LAYOUT_OPTIONS.columns.map(option => (
            <ToggleGroupItem
              aria-label={t("area.columns_value", { columns: option })}
              className="flex-1 tabular-nums"
              key={option}
              size="sm"
              value={String(option)}
            >
              {option}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      )}
    </LabelledControl>
  );
};

const AreaLayoutSelect = ({
  items,
  label,
  onSelect,
  value,
}: {
  items: readonly TokenOption[];
  label: string;
  onSelect: (value: string) => void;
  value: string;
}): ReactElement => (
  <LabelledControl label={label}>
    {ids => (
      <Select
        items={[...items]}
        onValueChange={next => {
          if (typeof next !== "string") return;

          onSelect(next);
        }}
        value={value}
      >
        <SelectTrigger {...ids} className="w-full">
          <SelectValue />
        </SelectTrigger>

        <SelectContent>
          {items.map(item => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    )}
  </LabelledControl>
);

const AreaSpacingSlider = ({
  label,
  onSelect,
  value,
}: {
  label: string;
  onSelect: (value: number) => void;
  value: number;
}): ReactElement => {
  const t = useTranslations("core.editor");

  return (
    <LabelledControl label={label} value={t("area.spacing_px", { px: value })}>
      {ids => (
        <Slider
          {...ids}
          className="py-1"
          max={AREA_SPACING_RANGE.max}
          min={AREA_SPACING_RANGE.min}
          onValueChange={next => {
            const picked = Array.isArray(next) ? next[0] : next;

            if (typeof picked === "number") {
              onSelect(clampAreaSpacing(picked));
            }
          }}
          step={1}
          value={[value]}
        />
      )}
    </LabelledControl>
  );
};

export const AreaPropertiesPanelContent = ({
  area,
  target,
}: {
  area: BlockAreaInstance;
  target: EditorNodeRef;
}): ReactElement => {
  const { dispatch, setPanel, state } = useVisualEditor();
  const t = useTranslations("core.editor");
  const [confirming, setConfirming] = useState(false);
  const { captureLayout } = useEditorDnd();

  const capacity = zoneCapacity(state.zones[target.zoneId]);
  const duplicateRefused = refusesDuplicate(
    capacity,
    area.children.length,
    null,
  );
  const locked = area.children.some(child => child.locked);
  const removeRefused =
    locked || refusesRemoval(capacity, area.children.length);
  const ungroupRefused =
    locked || refusesUnwrap(capacity, area.children.length);

  const layout = areaLayoutWithDefaults(area.layout);
  const columns = layout.columns;
  const first = area.children[0];
  const container = { areaId: area.id, zoneId: target.zoneId };
  const apply = (patch: Partial<BlockAreaLayout>): void => {
    if (
      ((patch.split !== undefined && patch.split !== (layout.split ?? 6)) ||
        (patch.columns !== undefined && patch.columns !== layout.columns)) &&
      !document.activeElement?.matches(":focus-visible")
    )
      captureLayout?.();
    dispatch({
      layout: nextAreaLayout(layout, patch),
      ref: target,
      type: "update-area-layout",
    });
  };

  const ungroup = (): void => {
    dispatch({ ref: target, type: "unwrap-area" });
    setPanel();
  };

  return (
    <section aria-label={t("area.properties")} className="flex flex-col">
      <EditorPanelHeader
        actions={
          <>
            <EditorIconButton
              disabled={duplicateRefused}
              label={t("area.duplicate")}
              onClick={() => {
                dispatch({ ref: target, type: "duplicate" });
              }}
            >
              <CopyIcon aria-hidden weight="duotone" />
            </EditorIconButton>

            <EditorIconButton
              disabled={ungroupRefused}
              label={t("area.ungroup")}
              onClick={ungroup}
            >
              <ExcludeIcon aria-hidden weight="duotone" />
            </EditorIconButton>

            <EditorPanelSeparator />

            <EditorIconButton
              className="hover:bg-destructive/10 hover:text-destructive -me-2"
              disabled={removeRefused}
              label={t("area.remove")}
              onClick={() => {
                setConfirming(true);
              }}
            >
              <TrashIcon aria-hidden weight="duotone" />
            </EditorIconButton>
          </>
        }
        description={t("area.columns_value", { columns })}
        icon={<ColumnsIcon aria-hidden weight="duotone" />}
        leading={<EditorPanelBack />}
        title={t("area.name")}
      />

      <div className="flex flex-col gap-3 px-3 pb-4">
        <AreaPanelGroup title={t("area.section_layout")}>
          <AreaColumnsControl
            label={t("area.columns")}
            onSelect={picked => {
              apply({ columns: picked });
            }}
            value={columns}
          />

          {columns === 2 ? (
            <LabelledControl label={t("area.split")}>
              {ids => (
                <ToggleGroup
                  {...ids}
                  className="w-full"
                  value={[String(layout.split ?? 6)]}
                  onValueChange={next => {
                    const split = Number(next[0]);
                    if (isAreaSplit(split)) apply({ split });
                  }}
                >
                  {AREA_SPLITS.map(split => (
                    <ToggleGroupItem
                      key={split}
                      value={String(split)}
                      className="flex-1 tabular-nums"
                      size="sm"
                    >
                      <span aria-hidden className="flex h-3.5 w-5 gap-0.5">
                        <span
                          className="rounded-xs bg-current"
                          style={{ flex: split }}
                        />
                        <span
                          className="rounded-xs bg-current opacity-50"
                          style={{ flex: 12 - split }}
                        />
                      </span>
                      {areaRatio(split)}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              )}
            </LabelledControl>
          ) : null}
          {first && area.children.length === 2 ? (
            <Button
              disabled={locked}
              size="sm"
              variant="outline"
              type="button"
              onClick={event => {
                if (event.detail > 0) captureLayout?.();
                dispatch({
                  type: "move",
                  from: container,
                  to: container,
                  nodeId: first.id,
                  toIndex: 1,
                });
              }}
            >
              <ArrowsLeftRightIcon aria-hidden />
              {t("area.swap")}
            </Button>
          ) : null}

          <AreaLayoutSelect
            items={AREA_LAYOUT_OPTIONS.align.map(option => ({
              label: t(`area.align_option.${option}`),
              value: option,
            }))}
            label={t("area.align")}
            onSelect={value => {
              if (isAreaAlign(value)) apply({ align: value });
            }}
            value={layout.align}
          />

          <AreaLayoutSelect
            items={AREA_LAYOUT_OPTIONS.justify.map(option => ({
              label: t(`area.justify_option.${option}`),
              value: option,
            }))}
            label={t("area.justify")}
            onSelect={value => {
              if (isAreaJustify(value)) apply({ justify: value });
            }}
            value={layout.justify}
          />
        </AreaPanelGroup>

        <AreaPanelGroup title={t("area.section_spacing")}>
          <AreaSpacingSlider
            label={t("area.gap")}
            onSelect={gap => {
              apply({ gap });
            }}
            value={layout.gap}
          />

          <ToggleGroup
            aria-label={t("area.gap")}
            className="w-full"
            onValueChange={next => {
              if (next[0]) apply({ gap: Number(next[0]) });
            }}
            value={[String(layout.gap)]}
          >
            {[8, 16, 24].map(gap => (
              <ToggleGroupItem
                key={gap}
                className="flex-1"
                size="sm"
                value={String(gap)}
              >
                {t("area.spacing_px", { px: gap })}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>

          <AreaSpacingSlider
            label={t("area.margin_y")}
            onSelect={marginY => {
              apply({ marginY });
            }}
            value={layout.marginY}
          />

          <AreaSpacingSlider
            label={t("area.margin_x")}
            onSelect={marginX => {
              apply({ marginX });
            }}
            value={layout.marginX}
          />
        </AreaPanelGroup>

        <AreaPanelGroup title={t("area.display")}>
          <AreaLayoutSelect
            items={AREA_VISIBILITIES.map(value => ({
              value,
              label: t(`area.device.${value}`),
            }))}
            label={t("area.visibility")}
            onSelect={value => {
              if (isAreaVisibility(value)) apply({ visibility: value });
            }}
            value={layout.visibility ?? "all"}
          />
          <LabelledControl
            label={t("area.section_title")}
            description={t("area.section_hint")}
          >
            {ids => (
              <Input
                {...ids}
                maxLength={AREA_TITLE_MAX_LENGTH}
                value={layout.sectionTitle ?? ""}
                onChange={event => apply({ sectionTitle: event.target.value })}
              />
            )}
          </LabelledControl>
        </AreaPanelGroup>
      </div>

      <ConfirmActionAlertDialog
        description={
          areaDeleteMode(area) === "empty" ? (
            t("area.delete.empty")
          ) : (
            <>
              {t("area.delete.desc", { count: area.children.length })}{" "}
              <Button
                className="mt-3 w-full"
                disabled={ungroupRefused}
                onClick={() => {
                  setConfirming(false);
                  ungroup();
                }}
                size="sm"
                variant="outline"
              >
                <ExcludeIcon aria-hidden weight="duotone" />
                {t("area.delete.ungroup")}
              </Button>
            </>
          )
        }
        icon={<TrashIcon aria-hidden weight="duotone" />}
        onOpenChange={setConfirming}
        onSubmit={({ onClose }) => {
          afterDialogExit(onClose, () => {
            dispatch({ ref: target, type: "remove" });
            setPanel();
          });
        }}
        open={confirming}
        submitVariant="destructive"
        textSubmit={t(
          areaDeleteMode(area) === "empty"
            ? "area.remove"
            : "area.delete.confirm",
        )}
        title={t("area.delete.title")}
      />
    </section>
  );
};
