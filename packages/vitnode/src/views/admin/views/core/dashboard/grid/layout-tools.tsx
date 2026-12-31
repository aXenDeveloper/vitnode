import {
  ArrowUUpLeftIcon,
  ArrowUUpRightIcon,
  DesktopIcon,
  PencilSimpleIcon,
  DeviceMobileIcon,
  DeviceTabletIcon,
  ArrowCounterClockwiseIcon,
  FloppyDiskIcon,
  TrashIcon,
  SquaresFourIcon,
} from "@phosphor-icons/react/ssr";
import { DASHBOARD_WIDGETS_MAX } from "@vitnode/api/lib/dashboard-widgets";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  CardIcon,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useAdminIdentity } from "@/tanstack/admin/identity";
import { IconAction } from "@/views/admin/views/core/shared/icon-action";

import type { Pattern } from "./geometry";
import type { DashboardLayoutState } from "./layout-reducer";

import { widgetIdOf } from "../widgets/instance-id";
import { normalizeLayout } from "../widgets/normalize-layout";
import { useDashboardBoard } from "./board-context";
import { patterns, presetWidths, spanOf, widthOf } from "./geometry";

const PRESETS_MAX = 12;
const slots = ["first", "second", "third", "fourth"] as const;
const screens = {
  edit: PencilSimpleIcon,
  desktop: DesktopIcon,
  tablet: DeviceTabletIcon,
  phone: DeviceMobileIcon,
};

export const BoardToolbar = () => {
  const { canUndo, canRedo, dispatch, preview, setPreview, isPending } =
    useDashboardBoard();
  const t = useTranslations("admin.dashboard.widgets.layout");
  const dashboard = useTranslations("admin.dashboard.widgets");
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="bg-muted text-muted-foreground flex rounded-lg p-0.5">
        {(Object.keys(screens) as (keyof typeof screens)[]).map(key => {
          const Icon = screens[key];
          return (
            <IconAction
              key={key}
              aria-pressed={preview === key}
              className="aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-sm"
              onClick={() => setPreview(key)}
              size="icon-sm"
              tooltip={key === "edit" ? dashboard("edit") : t(key)}
            >
              <Icon aria-hidden weight="duotone" />
            </IconAction>
          );
        })}
      </div>
      <IconAction
        size="icon-sm"
        tooltip={t("undo")}
        disabled={isPending || !canUndo}
        onClick={() => dispatch({ type: "undo" })}
      >
        <ArrowUUpLeftIcon aria-hidden />
      </IconAction>
      <IconAction
        size="icon-sm"
        tooltip={t("redo")}
        disabled={isPending || !canRedo}
        onClick={() => dispatch({ type: "redo" })}
      >
        <ArrowUUpRightIcon aria-hidden />
      </IconAction>
    </div>
  );
};

interface SavedPreset {
  name: string;
  items: DashboardLayoutState;
}

const readPresets = (key: string): SavedPreset[] => {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    if (!Array.isArray(raw)) return [];
    return raw
      .filter(
        (entry: SavedPreset) =>
          entry &&
          typeof entry.name === "string" &&
          Array.isArray(entry.items) &&
          entry.items.length <= DASHBOARD_WIDGETS_MAX &&
          entry.items.every(
            item =>
              item &&
              typeof item.id === "string" &&
              /^[@\w][\w./@-]*:[\w.-]+(#\d{1,3})?$/.test(item.id),
          ),
      )
      .slice(0, PRESETS_MAX);
  } catch {
    return [];
  }
};

export const LayoutTools = () => {
  const { placed, items, dispatch, restoreDefaults, catalog } =
    useDashboardBoard();
  const t = useTranslations("admin.dashboard.widgets.layout");
  const adminId = useAdminIdentity();
  const key = `vitnode.dashboard.layouts.${adminId}`;
  const [saved, setSaved] = React.useState(() => readPresets(key));
  const [name, setName] = React.useState("");
  const [failed, setFailed] = React.useState(false);
  const blocked = items.some(item => item.locked);
  const newName = name.trim();
  const canSave =
    newName !== "" &&
    items.length > 0 &&
    saved.length < PRESETS_MAX &&
    !saved.some(preset => preset.name === newName);
  const store = (next: SavedPreset[]) => {
    try {
      localStorage.setItem(key, JSON.stringify(next));
      setSaved(next);
      setFailed(false);

      return true;
    } catch {
      setFailed(true);

      return false;
    }
  };
  const apply = (preset: SavedPreset) => {
    // Use the current catalog and permissions. Presets never contain widget settings.
    const savedItems = preset.items.map(
      ({ id, columns, rows, span, locked }) => ({
        id,
        columns,
        rows,
        span,
        locked: locked === true,
      }),
    );
    const state = normalizeLayout({
      saved: savedItems,
      widgets: catalog,
    });
    const current = new Map(items.map(item => [item.id, item]));
    dispatch({
      type: "arrange",
      state: state.map(item => ({ ...current.get(item.id), ...item })),
    });
  };
  return (
    <Card size="sm" className="shrink-0">
      <CardHeader>
        <CardIcon>
          <SquaresFourIcon aria-hidden weight="duotone" />
        </CardIcon>
        <CardTitle>{t("title")}</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-2">
            {(Object.keys(patterns) as Pattern[]).map(pattern => {
              const next = presetWidths(pattern, placed);
              const selected =
                placed.length > 1 &&
                next.every((columns, i) => widthOf(placed[i]) === columns);
              return (
                <button
                  key={pattern}
                  type="button"
                  disabled={placed.length < 2 || blocked}
                  aria-pressed={selected}
                  className={cn(
                    "focus-visible:ring-ring ease-fluid flex flex-col items-center gap-2 rounded-lg border p-2 text-sm font-medium transition-colors duration-150 focus-visible:ring-2 disabled:opacity-50",
                    selected
                      ? "bg-primary/10 text-foreground border-primary"
                      : "bg-card text-muted-foreground enabled:hover:text-card-foreground enabled:hover:bg-muted",
                  )}
                  onClick={() =>
                    dispatch({
                      type: "arrange",
                      state: items.map((item, i) => ({
                        ...item,
                        columns: next[i],
                        span: spanOf(next[i]),
                      })),
                    })
                  }
                >
                  <span
                    aria-hidden
                    className="grid h-8 w-16 grid-cols-12 gap-0.5"
                  >
                    {(patterns[pattern] as readonly number[]).map(
                      (w, index) => (
                        <span
                          key={slots[index]}
                          style={{ gridColumn: `span ${w}` }}
                          className={cn(
                            "rounded-xs",
                            selected ? "bg-primary" : "bg-muted-foreground/50",
                          )}
                        />
                      ),
                    )}
                  </span>
                  {t(pattern)}
                </button>
              );
            })}
          </div>
          {blocked && (
            <p className="text-muted-foreground text-sm">{t("blocked")}</p>
          )}
          <Button
            size="sm"
            variant="outline"
            disabled={blocked}
            onClick={restoreDefaults}
          >
            <ArrowCounterClockwiseIcon aria-hidden />
            {t("restore")}
          </Button>
          <div className="flex flex-col gap-2 border-t pt-3">
            <form
              className="flex items-center gap-1"
              onSubmit={event => {
                event.preventDefault();
                if (!canSave) return;
                const stored = store([
                  {
                    name: newName,
                    items: items.map(({ id, rows, span, columns, locked }) => ({
                      id,
                      rows,
                      span,
                      columns,
                      locked,
                    })),
                  },
                  ...saved,
                ]);
                if (stored) setName("");
              }}
            >
              <Input
                className="min-w-0"
                aria-label={t("name")}
                placeholder={t("name")}
                maxLength={48}
                value={name}
                onChange={event => setName(event.target.value)}
              />
              <IconAction
                type="submit"
                disabled={!canSave}
                tooltip={t("save")}
                variant="outline"
                size="icon-sm"
              >
                <FloppyDiskIcon aria-hidden weight="duotone" />
              </IconAction>
            </form>
            <p className="text-muted-foreground text-xs leading-relaxed">
              {t("local")}
            </p>
            {failed && (
              <p role="alert" className="text-destructive text-sm">
                {t("failed")}
              </p>
            )}
            {saved.map(preset => (
              <div
                key={preset.name}
                className="flex min-w-0 items-center gap-1"
              >
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={
                    blocked ||
                    !preset.items.some(item =>
                      catalog.some(widget => widget.id === widgetIdOf(item.id)),
                    )
                  }
                  className="min-w-0 flex-1 justify-start"
                  onClick={() => apply(preset)}
                >
                  <SquaresFourIcon aria-hidden weight="duotone" />
                  <span className="truncate">{preset.name}</span>
                </Button>
                <IconAction
                  size="icon-sm"
                  tooltip={t("delete", { name: preset.name })}
                  onClick={() => store(saved.filter(entry => entry !== preset))}
                >
                  <TrashIcon aria-hidden weight="duotone" />
                </IconAction>
              </div>
            ))}
          </div>
        </div>
      </CardContent>
    </Card>
  );
};
