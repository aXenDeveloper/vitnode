import {
  ChecksIcon,
  MagnifyingGlassIcon,
  PuzzlePieceIcon,
  XIcon,
} from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import { useTranslations } from "use-intl";

import type { StaffPluginGroup } from "@/views/admin/views/core/staff/staff-model";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardIcon,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { SlidingNumber } from "@/components/ui/sliding-number";
import { countGrantedStaffPermissions } from "@/views/admin/views/core/staff/staff-model";

/** The searchable list of plugins, each with how many permissions are granted. */
export const StaffPluginNav = ({
  checked,
  onQueryChange,
  onSelect,
  plugins,
  query,
  selectedPluginId,
}: {
  checked: Set<string>;
  onQueryChange: (query: string) => void;
  onSelect: (pluginId: string) => void;
  plugins: StaffPluginGroup[];
  query: string;
  selectedPluginId: string | undefined;
}) => {
  const t = useTranslations("admin.staff.edit");

  return (
    <Card
      size="sm"
      render={<aside />}
      className="@3xl/staff-form:sticky @3xl/staff-form:top-4"
    >
      <div className="relative p-2">
        <MagnifyingGlassIcon
          aria-hidden
          className="text-muted-foreground pointer-events-none absolute inset-s-5 top-1/2 size-4 -translate-y-1/2"
          weight="duotone"
        />
        <Input
          aria-label={t("search_plugins")}
          className="ps-9"
          onChange={event => {
            onQueryChange(event.target.value);
          }}
          placeholder={t("search_plugins")}
          value={query}
        />
      </div>

      {plugins.length > 0 ? (
        <CardContent className="flex max-h-56 flex-col gap-0.5 overflow-y-auto p-1 @3xl/staff-form:max-h-[60dvh]">
          {plugins.map(plugin => {
            const isSelected = plugin.pluginId === selectedPluginId;
            const total = plugin.modules.reduce(
              (sum, module) => sum + module.permissions.length,
              0,
            );
            const granted = plugin.modules.reduce(
              (sum, module) =>
                sum + countGrantedStaffPermissions(module.permissions, checked),
              0,
            );

            return (
              <button
                aria-pressed={isSelected}
                className={cn(
                  "focus-visible:outline-ring flex min-h-11 w-full shrink-0 cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-start transition-colors duration-150 outline-none focus-visible:outline-2 focus-visible:-outline-offset-2",
                  isSelected
                    ? "bg-accent text-accent-foreground"
                    : "hover:bg-muted/60",
                )}
                key={plugin.pluginId}
                onClick={() => {
                  onSelect(plugin.pluginId);
                }}
                type="button"
              >
                <span
                  className={cn(
                    "grid size-7 shrink-0 place-items-center rounded-md text-xs font-semibold uppercase",
                    isSelected
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-muted-foreground",
                  )}
                  aria-hidden
                >
                  {plugin.label.charAt(0)}
                </span>
                <span className="min-w-0 flex-1 truncate text-sm font-medium">
                  {plugin.label}
                </span>
                <span className="text-muted-foreground text-xs tabular-nums">
                  <span className="sr-only">
                    {t("granted", { granted, total })}
                  </span>
                  <span aria-hidden>
                    <SlidingNumber value={granted} />/{total}
                  </span>
                </span>
              </button>
            );
          })}
        </CardContent>
      ) : null}
    </Card>
  );
};

/** The open plugin's name, with grant all and clear all. */
export const StaffPluginHeader = ({
  onCheckAll,
  plugin,
}: {
  onCheckAll: (value: boolean) => void;
  plugin: StaffPluginGroup;
}) => {
  const t = useTranslations("admin.staff.edit");

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
      <div className="flex min-w-0 items-center gap-2">
        <CardIcon>
          <PuzzlePieceIcon weight="duotone" aria-hidden />
        </CardIcon>
        <div className="min-w-0">
          <CardTitle render={<h2 />}>{plugin.label}</CardTitle>
          <CardDescription className="text-xs">
            {plugin.pluginId}
          </CardDescription>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1">
        <Button
          onClick={() => {
            onCheckAll(true);
          }}
          size="sm"
          variant="ghost"
        >
          <ChecksIcon aria-hidden />
          {t("select_all")}
        </Button>
        <Button
          onClick={() => {
            onCheckAll(false);
          }}
          size="sm"
          variant="ghost"
        >
          <XIcon aria-hidden />
          {t("clear_all")}
        </Button>
      </div>
    </div>
  );
};
