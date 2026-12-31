import {
  CpuIcon,
  GaugeIcon,
  GearSixIcon,
  PuzzlePieceIcon,
  WarningIcon,
  XIcon,
} from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { DataTableNavigation } from "@/components/table/navigation";

import { AiActionIcon } from "@/components/ai/action-icon";
import { ContentDataTable } from "@/components/table/content";
import { DataTableNavigationProvider } from "@/components/table/navigation";
import {
  readTableFilter,
  readTablePage,
  readTablePageSize,
  readTableSearch,
  withTableSearch,
} from "@/components/table/url-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { TooltipWithContent } from "@/components/ui/tooltip";
import {
  type AiActionTranslate,
  withTranslatedAiActionText,
} from "@/lib/ai/action-text";
import { FormFieldsPendingSkeleton } from "@/tanstack/pending/shapes";

import type { AdminAiAction, AdminAiModel } from "../ai-query";
import type { AiActionFormProps } from "./action-form-content";

const AiActionFormContent = React.lazy(async () =>
  import("./action-form-content").then(module => ({
    default: module.AiActionFormContent,
  })),
);

export interface AiActionsContentProps {
  actions: AdminAiAction[];
  canManage: boolean;
  models: AdminAiModel[];
  onSave: AiActionFormProps["onSave"];
}

type ManageProps = Pick<AiActionsContentProps, "models" | "onSave">;

const EditAiActionAction = ({
  action,
  models,
  onSave,
}: ManageProps & {
  action: AdminAiAction;
}) => {
  const t = useTranslations("admin.ai.actions.form");
  const [open, setOpen] = React.useState(false);

  return (
    <Sheet onOpenChange={setOpen} open={open}>
      <TooltipWithContent text={t("open")}>
        <SheetTrigger
          render={
            <Button
              aria-label={t("open_label", { title: action.title })}
              size="icon-sm"
              variant="outline"
            />
          }
        >
          <GearSixIcon aria-hidden weight="duotone" />
        </SheetTrigger>
      </TooltipWithContent>
      <SheetContent className="w-full gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-lg">
        <SheetHeader className="gap-2">
          <div className="flex items-center gap-3">
            <AiActionIcon
              enabled={action.settings.enabled}
              icon={action.icon}
            />
            <div className="min-w-0">
              <SheetTitle>{action.title}</SheetTitle>
              <p className="text-muted-foreground font-mono text-xs wrap-anywhere">
                {action.key}
              </p>
            </div>
          </div>
          <SheetDescription className="leading-relaxed text-pretty">
            {action.description}
          </SheetDescription>
        </SheetHeader>
        <React.Suspense
          fallback={<FormFieldsPendingSkeleton footer="sheet" rows={5} />}
        >
          <AiActionFormContent
            action={action}
            models={models}
            onSave={onSave}
            onSaved={() => {
              setOpen(false);
            }}
          />
        </React.Suspense>
      </SheetContent>
    </Sheet>
  );
};

const AiActionEnabledSwitch = ({
  action,
  onSave,
}: Pick<AiActionsContentProps, "onSave"> & { action: AdminAiAction }) => {
  const t = useTranslations("admin.ai.actions");
  const tError = useTranslations("core.global.errors");
  const [pending, setPending] = React.useState<boolean | null>(null);

  const onCheckedChange = async (enabled: boolean) => {
    setPending(enabled);
    const result = await onSave({
      ...action.settings,
      enabled,
      key: action.key,
    });
    setPending(null);

    if ("error" in result) {
      toast.error(t("form.save_error.title", { title: action.title }), {
        description:
          result.error.status === 400
            ? t("form.save_error.model")
            : tError("internal_server_error"),
      });

      return;
    }

    toast.success(
      t(enabled ? "toggled.on" : "toggled.off", { title: action.title }),
      {
        description: t(enabled ? "toggled.on_desc" : "toggled.off_desc"),
      },
    );
  };

  return (
    <Switch
      aria-label={t("toggle_label", { title: action.title })}
      checked={pending ?? action.settings.enabled}
      disabled={pending !== null}
      onCheckedChange={onCheckedChange}
    />
  );
};

const AiActionRow = ({
  action,
  canManage,
  modelNames,
  models,
  onSave,
}: Omit<AiActionsContentProps, "actions"> & {
  action: AdminAiAction;
  modelNames: ReadonlyMap<string, string>;
}) => {
  const t = useTranslations("admin.ai.actions");
  const { enabled, modelId, fallbackModelId } = action.settings;
  const dailyLimit = action.settings.dailyLimit ?? action.defaults.dailyLimit;
  const modelName = (id: string) => modelNames.get(id) ?? id;

  return (
    <div className="@container/action">
      <div className="grid grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-2 py-1 wrap-anywhere @2xl/action:grid-cols-[auto_minmax(0,1fr)_minmax(9rem,24%)_auto] @2xl/action:gap-x-5 @2xl/action:gap-y-0.5">
        <div className="@2xl/action:row-span-2">
          <AiActionIcon enabled={enabled} icon={action.icon} />
        </div>
        <div className="col-span-2 flex flex-wrap items-center gap-2 @2xl/action:col-span-1">
          <span
            className={cn(
              "font-medium text-pretty transition-colors",
              enabled ? "text-foreground" : "text-muted-foreground",
            )}
          >
            {action.title}
          </span>
          {enabled || canManage ? null : (
            <Badge variant="outline">{t("disabled")}</Badge>
          )}
        </div>
        <p className="text-muted-foreground col-span-full text-sm leading-relaxed text-pretty @2xl/action:col-span-1 @2xl/action:col-start-2 @2xl/action:row-start-2">
          {action.description}
        </p>
        <div className="text-muted-foreground col-span-2 flex min-w-0 flex-col items-start gap-1 text-sm @2xl/action:col-span-1 @2xl/action:col-start-3 @2xl/action:row-span-2 @2xl/action:row-start-1">
          {action.compatibleModelIds.length === 0 ? (
            <span className="text-destructive flex items-center gap-1.5">
              <WarningIcon
                aria-hidden
                className="size-4 shrink-0"
                weight="duotone"
              />
              {t("no_compatible")}
            </span>
          ) : (
            <span className="flex items-center gap-1.5">
              <CpuIcon
                aria-hidden
                className="size-4 shrink-0"
                weight="duotone"
              />
              <span className="sr-only">{t("form.model")}</span>
              {modelId === null ? t("form.model_default") : modelName(modelId)}
            </span>
          )}
          {fallbackModelId !== null && (
            <span className="text-xs">
              {t("form.fallback")} · {modelName(fallbackModelId)}
            </span>
          )}
          {dailyLimit !== null && (
            <span className="flex items-center gap-1.5 text-xs">
              <GaugeIcon
                aria-hidden
                className="size-4 shrink-0"
                weight="duotone"
              />
              {t("daily_limit", { count: dailyLimit })}
            </span>
          )}
        </div>
        {canManage && (
          <div className="flex items-center justify-end gap-4 @2xl/action:col-start-4 @2xl/action:row-span-2 @2xl/action:row-start-1">
            <AiActionEnabledSwitch action={action} onSave={onSave} />
            <EditAiActionAction
              action={action}
              models={models}
              onSave={onSave}
            />
          </div>
        )}
      </div>
    </div>
  );
};

const PLUGIN_FILTER = "plugin";

type AiActionRowData = AdminAiAction & { id: number };

const matchesSearch = (action: AdminAiAction, search: string) => {
  const needle = search.trim().toLowerCase();
  if (!needle) return true;

  return [action.title, action.description, action.key].some(value =>
    value.toLowerCase().includes(needle),
  );
};

export const AiActionsContent = ({
  actions,
  canManage,
  models,
  onSave,
}: AiActionsContentProps) => {
  const t = useTranslations("admin.ai.actions");
  const tAll = useTranslations() as unknown as AiActionTranslate;
  const [searchParams, setSearchParams] = React.useState(
    () => new URLSearchParams(),
  );
  const navigation = React.useMemo<DataTableNavigation>(
    () => ({
      navigate: nextSearch => {
        setSearchParams(new URLSearchParams(nextSearch));
      },
      searchParams,
    }),
    [searchParams],
  );

  const modelNames = new Map(models.map(model => [model.id, model.name]));
  const plugins = [...new Set(actions.map(action => action.pluginId))].sort(
    (a, b) => a.localeCompare(b),
  );
  const search = readTableSearch(searchParams);
  const selectedPlugins = new Set(readTableFilter(searchParams, PLUGIN_FILTER));
  const rows: AiActionRowData[] = actions
    .map(action => withTranslatedAiActionText(tAll, action))
    .toSorted(
      (a, b) =>
        a.pluginId.localeCompare(b.pluginId) || a.title.localeCompare(b.title),
    )
    .map((action, index) => ({ ...action, id: index + 1 }))
    .filter(
      action =>
        matchesSearch(action, search) &&
        (selectedPlugins.size === 0 || selectedPlugins.has(action.pluginId)),
    );
  const pageSize = readTablePageSize(searchParams);
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const currentPage = Math.min(readTablePage(searchParams), totalPages);
  const pageRows = rows.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize,
  );

  return (
    <DataTableNavigationProvider value={navigation}>
      <ContentDataTable
        className="table-fixed"
        customNoResults={
          actions.length === 0
            ? {
                illustration: "automation",
                description: t("empty.desc"),
                title: t("empty.title"),
              }
            : {
                description: t("no_results.desc"),
                footer: (
                  <Button
                    onClick={() => {
                      setSearchParams(
                        new URLSearchParams(withTableSearch(searchParams, "")),
                      );
                    }}
                    variant="outline"
                  >
                    <XIcon aria-hidden="true" />
                    {t("no_results.clear")}
                  </Button>
                ),
                title: t("no_results.title", { query: search }),
              }
        }
        edges={pageRows}
        filters={
          plugins.length > 1
            ? [
                {
                  id: PLUGIN_FILTER,
                  label: t("plugin"),
                  options: plugins.map(plugin => ({
                    label: plugin,
                    value: plugin,
                  })),
                },
              ]
            : undefined
        }
        groupBy={{
          key: row => row.pluginId,
          label: group => (
            <span className="flex items-center gap-2">
              <PuzzlePieceIcon
                aria-hidden
                className="text-success size-4 shrink-0"
                weight="duotone"
              />
              <span className="text-foreground truncate font-mono">
                {group.key}
              </span>
            </span>
          ),
        }}
        id="ai-actions"
        order={{ defaultOrder: { column: "title", order: "asc" } }}
        pageInfo={{
          count: pageRows.length,
          currentPage,
          endCursor: null,
          hasNextPage: currentPage < totalPages,
          hasPreviousPage: currentPage > 1,
          pageSize,
          startCursor: null,
          totalCount: rows.length,
          totalPages,
        }}
        renderRow={({ row }) => (
          <AiActionRow
            action={row}
            canManage={canManage}
            modelNames={modelNames}
            models={models}
            onSave={onSave}
          />
        )}
        search
        searchPlaceholder={t("search")}
      />
    </DataTableNavigationProvider>
  );
};
