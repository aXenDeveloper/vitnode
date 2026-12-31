import type { PermissionStaffScope } from "@vitnode/api/lib/permission-staff";

import {
  MagnifyingGlassMinusIcon,
  ArrowClockwiseIcon,
  CaretDownIcon,
  CheckIcon,
  MagnifyingGlassIcon,
  WarningIcon,
  XIcon,
} from "@phosphor-icons/react/ssr";
import {
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
} from "@tanstack/react-query";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import type { StaffScopeFamily } from "@/views/admin/views/core/staff/staff-model";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { EmptyMessage } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { modalActionsClassName } from "@/components/ui/modal-scrim";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Skeleton } from "@/components/ui/skeleton";

import type { StaffScopeResource } from "./scope-query";

import {
  staffScopeResourcesQueryOptions,
  staffScopeSelectionQueryOptions,
} from "./scope-query";

const SEARCH_DELAY_MS = 250;

const useDebounced = (value: string): string => {
  const [debounced, setDebounced] = React.useState(value);
  React.useEffect(() => {
    const timer = setTimeout(() => {
      setDebounced(value);
    }, SEARCH_DELAY_MS);

    return () => {
      clearTimeout(timer);
    };
  }, [value]);

  return debounced;
};

const ResourceLabel = ({
  context,
  label,
}: {
  context: string[];
  label: string;
}) => (
  <span className="flex min-w-0 flex-col">
    <span className="truncate text-sm">{label}</span>
    {context.length > 0 ? (
      <span className="text-muted-foreground truncate text-xs">
        {context.join(" › ")}
      </span>
    ) : null}
  </span>
);

/** The picked items. A fixed height, so checking one never moves the list below. */
const SelectedResources = ({
  known,
  missing,
  onRemove,
  selected,
}: {
  known: ReadonlyMap<string, StaffScopeResource>;
  /** Saved items that no longer exist. */
  missing: ReadonlySet<string>;
  onRemove: (id: string) => void;
  selected: string[];
}) => {
  const t = useTranslations("admin.staff.edit.scope");
  if (selected.length === 0) {
    return (
      <p className="text-muted-foreground h-16 text-sm">{t("none_selected")}</p>
    );
  }

  return (
    <section
      aria-label={t("selection_title", { count: selected.length })}
      className="flex h-16 flex-col gap-2"
    >
      <h3 className="text-muted-foreground text-xs font-semibold uppercase">
        {t("selection_title", { count: selected.length })}
      </h3>
      <ul className="flex min-h-0 flex-1 flex-wrap content-start gap-2 overflow-y-auto overscroll-contain">
        {selected.map(id => {
          const resource = known.get(id);
          const gone = missing.has(id);
          const name = resource?.label ?? `#${id}`;

          return (
            <li
              className={
                gone
                  ? "border-destructive/40 bg-destructive/5 text-destructive flex items-center gap-1 rounded-md border py-1 ps-2 pe-1 text-xs"
                  : "bg-muted text-foreground flex items-center gap-1 rounded-md py-1 ps-2 pe-1 text-xs"
              }
              key={id}
              title={gone ? t("removed_desc") : undefined}
            >
              {gone ? (
                <WarningIcon aria-hidden className="size-3" weight="duotone" />
              ) : null}
              <span>
                {name}
                {gone ? ` (${t("removed")})` : null}
              </span>
              <button
                aria-label={t("remove", { name })}
                className="hover:bg-background/60 focus-visible:ring-ring/50 relative rounded p-0.5 outline-none after:absolute after:-inset-1.5 focus-visible:ring-3 focus-visible:ring-inset [&_svg_path[opacity]]:hidden"
                onClick={() => {
                  onRemove(id);
                }}
                type="button"
              >
                <XIcon aria-hidden className="size-3" />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
};

const useScopeResources = ({
  enabled,
  family,
  search,
}: {
  enabled: boolean;
  family: string;
  search: string;
}) =>
  useInfiniteQuery({
    ...staffScopeResourcesQueryOptions({ family, search }),
    enabled,
    placeholderData: keepPreviousData,
  });

/** The items to pick from, a page at a time. */
const ResourceList = ({
  items,
  list,
  onToggle,
  selected,
}: {
  items: StaffScopeResource[];
  list: ReturnType<typeof useScopeResources>;
  onToggle: (id: string, checked: boolean) => void;
  selected: string[];
}) => {
  const t = useTranslations("admin.staff.edit.scope");
  const selectedIds = new Set(selected);

  return (
    <div
      aria-busy={list.isFetching && !list.isFetchingNextPage}
      className={cn(
        "h-72 max-h-[40dvh] overflow-y-auto overscroll-contain rounded-lg border transition-opacity",
        list.isPlaceholderData && "opacity-60",
      )}
    >
      {list.isPending ? (
        <div className="flex flex-col divide-y" role="status">
          <span className="sr-only">{t("loading")}</span>
          {[0, 1, 2, 3, 4].map(index => (
            <div className="flex items-center gap-3 px-3 py-2" key={index}>
              <Skeleton className="size-4 rounded" />
              <Skeleton className="h-5 w-40" />
            </div>
          ))}
        </div>
      ) : list.isError && items.length === 0 ? (
        <div
          className="flex flex-col items-center gap-3 p-4 text-center text-sm"
          role="alert"
        >
          <p className="text-muted-foreground leading-relaxed text-pretty">
            {t("load_error")}
          </p>
          <Button
            isLoading={list.isFetching}
            onClick={() => void list.refetch()}
            size="sm"
            variant="outline"
          >
            <ArrowClockwiseIcon aria-hidden="true" />
            {t("retry")}
          </Button>
        </div>
      ) : items.length === 0 ? (
        <EmptyMessage
          illustration="search"
          icon={<MagnifyingGlassMinusIcon aria-hidden weight="duotone" />}
        >
          {t("empty")}
        </EmptyMessage>
      ) : (
        <ul className="divide-y">
          {items.map(item => (
            <li key={item.id}>
              <label className="hover:bg-muted/40 flex items-center gap-3 px-3 py-2">
                <Checkbox
                  checked={selectedIds.has(item.id)}
                  onCheckedChange={checked => {
                    onToggle(item.id, checked);
                  }}
                />
                <ResourceLabel context={item.context} label={item.label} />
              </label>
            </li>
          ))}
        </ul>
      )}
      {list.hasNextPage ? (
        <div className="flex flex-col gap-2 border-t p-2">
          {list.isFetchNextPageError ? (
            <p
              className="text-destructive text-center text-sm text-pretty"
              role="alert"
            >
              {t("load_error")}
            </p>
          ) : null}
          <Button
            className="w-full"
            isLoading={list.isFetchingNextPage}
            onClick={async () => {
              await list.fetchNextPage();
            }}
            size="sm"
            variant="ghost"
          >
            <CaretDownIcon aria-hidden="true" />
            {t("load_more")}
          </Button>
        </div>
      ) : null}
    </div>
  );
};

export interface StaffScopeDialogContentProps {
  family: StaffScopeFamily;
  moduleScopedCount: number;
  onApply: (scope: PermissionStaffScope, applyToModule: boolean) => void;
  onCancel: () => void;
  value: PermissionStaffScope | undefined;
}

export const StaffScopeDialogContent = ({
  family,
  moduleScopedCount,
  onApply,
  onCancel,
  value,
}: StaffScopeDialogContentProps) => {
  const t = useTranslations("admin.staff.edit.scope");
  const [mode, setMode] = React.useState<"all" | "selected">(
    value?.mode ?? "all",
  );
  const [selected, setSelected] = React.useState<string[]>(
    value?.mode === "selected" ? value.ids : [],
  );
  const [applyToModule, setApplyToModule] = React.useState(false);
  const [search, setSearch] = React.useState("");
  const debounced = useDebounced(search.trim());

  const list = useScopeResources({
    enabled: mode === "selected",
    family: family.id,
    search: debounced,
  });
  const initialIds = React.useMemo(
    () => (value?.mode === "selected" ? value.ids : []),
    [value],
  );
  const saved = useQuery(
    staffScopeSelectionQueryOptions({ family: family.id, ids: initialIds }),
  );

  const known = new Map<string, StaffScopeResource>();
  for (const item of saved.data?.items ?? []) known.set(item.id, item);
  for (const page of list.data?.pages ?? []) {
    for (const item of page.items) known.set(item.id, item);
  }
  const missing = new Set(saved.data?.missing ?? []);
  const items = list.data?.pages.flatMap(page => page.items) ?? [];

  const toggle = (id: string, checked: boolean) => {
    setSelected(previous =>
      checked
        ? [...new Set([...previous, id])]
        : previous.filter(entry => entry !== id),
    );
  };

  const canApply = mode === "all" || selected.length > 0;

  return (
    <div className="flex flex-col gap-4">
      <RadioGroup
        aria-label={t("legend")}
        onValueChange={next => {
          setMode(next === "selected" ? "selected" : "all");
        }}
        value={mode}
      >
        <Label className="flex items-start gap-3 rounded-lg border p-3">
          <RadioGroupItem className="mt-0.5" value="all" />
          <span className="flex flex-col gap-1">
            <span className="text-sm font-medium">{t("all")}</span>
            <span className="text-muted-foreground text-xs font-normal">
              {t("all_desc")}
            </span>
          </span>
        </Label>
        <Label className="flex items-start gap-3 rounded-lg border p-3">
          <RadioGroupItem className="mt-0.5" value="selected" />
          <span className="flex flex-col gap-1">
            <span className="text-sm font-medium">{t("selected_label")}</span>
            <span className="text-muted-foreground text-xs font-normal">
              {t("selected_desc")}
            </span>
          </span>
        </Label>
      </RadioGroup>

      {mode === "selected" ? (
        <div className="flex flex-col gap-3">
          <SelectedResources
            known={known}
            missing={missing}
            onRemove={id => {
              toggle(id, false);
            }}
            selected={selected}
          />

          <div className="relative">
            <MagnifyingGlassIcon
              aria-hidden
              className="text-muted-foreground pointer-events-none absolute inset-s-2.5 top-1/2 size-4 -translate-y-1/2"
              weight="duotone"
            />
            <Input
              aria-label={t("search", { family: family.label })}
              className="ps-8"
              onChange={event => {
                setSearch(event.target.value);
              }}
              placeholder={t("search", { family: family.label })}
              value={search}
            />
          </div>

          <ResourceList
            items={items}
            list={list}
            onToggle={toggle}
            selected={selected}
          />
        </div>
      ) : null}

      {moduleScopedCount > 1 ? (
        <label className="flex items-center gap-2 text-sm">
          <Checkbox
            checked={applyToModule}
            onCheckedChange={checked => {
              setApplyToModule(checked);
            }}
          />
          {t("apply_module")}
        </label>
      ) : null}

      <div className={modalActionsClassName}>
        <Button onClick={onCancel} variant="outline">
          {t("cancel")}
        </Button>
        <Button
          disabled={!canApply}
          onClick={() => {
            onApply(
              mode === "all"
                ? { family: family.id, mode: "all" }
                : { family: family.id, ids: selected, mode: "selected" },
              applyToModule,
            );
          }}
        >
          <CheckIcon aria-hidden="true" />
          {t("apply")}
        </Button>
      </div>
    </div>
  );
};

export default StaffScopeDialogContent;
