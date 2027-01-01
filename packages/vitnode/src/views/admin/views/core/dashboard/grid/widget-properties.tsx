import {
  CaretLeftIcon,
  SquaresFourIcon,
  TrashIcon,
} from "@phosphor-icons/react/ssr";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { FormFieldsPendingSkeleton } from "@/tanstack/pending";
import { IconAction } from "@/views/admin/views/core/shared/icon-action";

import type { DashboardWidgetView } from "../widgets/types";

import { useDashboardBoard } from "./board-context";
import { widths, widthOf, fractions, minimum } from "./geometry";
import { WIDGET_ROWS } from "./resize";
import { SPAN_LABELS, useResize } from "./resize-handle";
import { WidgetTools } from "./widget-card";
import { WidgetSettingsDialogContext } from "./widget-settings-context";

const SEGMENT_CLASS =
  "text-muted-foreground hover:text-foreground aria-pressed:bg-card aria-pressed:text-foreground flex-1 transition-[background-color,color,box-shadow] duration-150 hover:bg-transparent aria-pressed:shadow-sm motion-reduce:transition-none";

const SettingsForm = ({
  form,
}: {
  form: Promise<React.ReactNode>;
}): React.ReactNode => React.use(form);

const PanelSection = ({
  children,
  title,
}: {
  children: React.ReactNode;
  title: string;
}) => (
  <Card render={<section />} size="sm">
    <CardHeader>
      <CardTitle render={<h3 />}>{title}</CardTitle>
    </CardHeader>
    <CardContent>{children}</CardContent>
  </Card>
);

const SizeSwitch = <T extends number>({
  label,
  labelOf,
  onChange,
  options,
  value,
}: {
  label: string;
  labelOf: (option: T) => string;
  onChange: (option: T) => void;
  options: readonly { disabled?: boolean; value: T }[];
  value: T;
}) => {
  const labelId = React.useId();

  return (
    <div className="flex flex-col gap-2">
      <Label id={labelId}>{label}</Label>

      <ToggleGroup
        aria-labelledby={labelId}
        className="bg-muted w-full rounded-lg p-0.5"
        onValueChange={next => {
          const picked = options.find(
            option => String(option.value) === next[0],
          );

          if (picked) onChange(picked.value);
        }}
        spacing={0.5}
        value={[String(value)]}
      >
        {options.map(option => (
          <ToggleGroupItem
            className={SEGMENT_CLASS + " min-w-0 px-1"}
            disabled={option.disabled}
            key={option.value}
            size="sm"
            value={String(option.value)}
          >
            {labelOf(option.value)}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  );
};

const WidgetSettingsSection = ({ widget }: { widget: DashboardWidgetView }) => {
  const t = useTranslations("admin.dashboard.widgets");
  const { actions, refreshWidget, select } = useDashboardBoard();
  const [isPending, startTransition] = React.useTransition();
  const [form] = React.useState(async () =>
    actions.loadWidgetSettings(widget.instanceId).catch((error: unknown) => {
      // oxlint-disable-next-line no-console
      console.error("[dashboard] widget settings could not be loaded", error);

      return (
        <p className="text-destructive text-sm" role="alert">
          {t("settings.load_error")}
        </p>
      );
    }),
  );

  const save = React.useCallback(
    async (settings: Record<string, unknown>) =>
      new Promise<void>(resolve => {
        startTransition(async () => {
          try {
            const res = await actions.saveWidgetSettings({
              settings,
              widgetId: widget.instanceId,
            });

            if (res?.error) {
              toast.error(t("settings.error_title"), {
                description: t("settings.error_desc"),
              });

              return;
            }

            toast.success(t("settings.saved_title"), {
              description: t("settings.saved_desc", { title: widget.title }),
            });
            refreshWidget(widget.instanceId);
          } finally {
            resolve();
          }
        });
      }),
    [actions, refreshWidget, t, widget.instanceId, widget.title],
  );

  const value = React.useMemo(
    () => ({
      close: () => {
        select(null);
      },
      isPending,
      save,
      widgetId: widget.instanceId,
    }),
    [isPending, save, select, widget.instanceId],
  );

  return (
    <WidgetSettingsDialogContext value={value}>
      <React.Suspense fallback={<FormFieldsPendingSkeleton footer="plain" />}>
        <SettingsForm form={form} />
      </React.Suspense>
    </WidgetSettingsDialogContext>
  );
};

export const WidgetPropertiesPanel = ({
  widget,
}: {
  widget: DashboardWidgetView;
}) => {
  const t = useTranslations("admin.dashboard.widgets");
  const { dispatch, select } = useDashboardBoard();

  const { resize } = useResize(widget);

  return (
    <section
      aria-label={t("properties.title", { title: widget.title })}
      className="flex flex-col"
      data-dashboard-properties=""
    >
      <header className="bg-background text-foreground sticky top-0 z-10 flex items-center gap-2 px-4 py-3">
        <IconAction
          className="-ms-2"
          onClick={() => {
            select(null);
          }}
          size="icon-sm"
          tooltip={t("panel.back")}
        >
          <CaretLeftIcon aria-hidden className="rtl:rotate-180" />
        </IconAction>

        <span
          aria-hidden="true"
          className="bg-primary/10 text-primary flex size-9 shrink-0 items-center justify-center rounded-md [&_svg]:size-5"
        >
          {widget.icon ?? <SquaresFourIcon aria-hidden weight="duotone" />}
        </span>

        <div className="flex min-w-0 flex-1 flex-col">
          <h2 className="truncate text-sm leading-relaxed font-semibold">
            {widget.title}
          </h2>
          <p className="text-muted-foreground truncate text-xs leading-relaxed">
            {widget.category.title}
          </p>
        </div>

        <IconAction
          className="hover:bg-destructive/10 hover:text-destructive -me-2"
          onClick={() => {
            dispatch({ id: widget.instanceId, type: "remove" });
          }}
          size="icon-sm"
          disabled={widget.locked}
          tooltip={t("remove", { title: widget.title })}
        >
          <TrashIcon aria-hidden weight="duotone" />
        </IconAction>
      </header>

      <div className="flex flex-col gap-3 px-3 pb-4">
        <PanelSection title={t("size.section")}>
          <div className="flex flex-col gap-4">
            <SizeSwitch
              label={t("layout.width", { count: widthOf(widget) })}
              labelOf={w => fractions[w]}
              onChange={columns => resize({ columns })}
              options={widths.map(value => ({
                value,
                disabled: !!widget.locked || value < minimum(widget.minSpan),
              }))}
              value={widthOf(widget)}
            />
            <SizeSwitch
              label={t("layout.height")}
              labelOf={r => t(SPAN_LABELS[r])}
              onChange={rows => resize({ rows })}
              options={WIDGET_ROWS.map(value => ({
                value,
                disabled: !!widget.locked,
              }))}
              value={widget.rows}
            />
            <WidgetTools widget={widget} />
          </div>
        </PanelSection>

        <PanelSection title={t("settings.section")}>
          {widget.hasSettings ? (
            <div className="flex flex-col gap-4">
              <p className="text-muted-foreground text-xs leading-relaxed text-pretty">
                {t("settings.desc")}
              </p>

              <WidgetSettingsSection
                key={`${widget.instanceId}:${widget.contentKey}`}
                widget={widget}
              />
            </div>
          ) : (
            <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
              {t("settings.none")}
            </p>
          )}
        </PanelSection>
      </div>
    </section>
  );
};
