import type {
  AnalyticsCapabilities,
  AnalyticsReportId,
} from "@vitnode/api/lib/analytics/contract";
import type {
  AnalyticsGrain,
  AnalyticsPreset,
} from "@vitnode/api/lib/analytics/range";

import {
  CheckIcon,
  FunnelXIcon,
  SlidersHorizontalIcon,
} from "@phosphor-icons/react/ssr";
import {
  addAnalyticsDays,
  ANALYTICS_DEFAULT_PRESET,
  ANALYTICS_GRAINS,
  ANALYTICS_MAX_DAYS,
  ANALYTICS_PRESETS,
  resolveAnalyticsRange,
} from "@vitnode/api/lib/analytics/range";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import type { DateRangeValue } from "@/components/ui/date-range-picker";
import type { AnalyticsSearch } from "@/tanstack/admin/analytics/route-search";

import { Button } from "@/components/ui/button";
import { DateRangePicker } from "@/components/ui/date-range-picker";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { ANALYTICS_PATH } from "@/tanstack/admin/analytics/route-search";
import {
  ANALYTICS_ROUTE_PARAMS,
  sharedAnalyticsSearch,
} from "@/tanstack/admin/analytics/route-search";
import { useAdminNav } from "@/tanstack/admin/nav-context";
import { OptionChip } from "@/views/activity-logs/activity-filters-drawer";

import {
  analyticsSectionOptions,
  useAnalyticsSourceLabels,
} from "./report-context";

/** The calendar works in local dates; a report day is only a label to it. */
const toLocalDate = (day: string) => {
  const [year = 1970, month = 1, date = 1] = day.split("-").map(Number);

  return new Date(year, month - 1, date);
};

const toDay = (date: Date) =>
  [
    String(date.getFullYear()).padStart(4, "0"),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");

export interface AnalyticsToolbarProps {
  capabilities: AnalyticsCapabilities;
  onChange: (search: AnalyticsSearch) => void;
  report: AnalyticsReportId;
  search: AnalyticsSearch;
}

/** A change to what is counted starts the ranked table over. */
const withFilter = (
  search: AnalyticsSearch,
  change: Partial<AnalyticsSearch>,
): AnalyticsSearch => ({ ...search, page: undefined, ...change });

export const AnalyticsRangePicker = ({
  capabilities: { today },
  onChange,
  search,
}: AnalyticsToolbarProps) => {
  const t = useTranslations("admin.analytics.toolbar");
  const resolved = resolveAnalyticsRange({ ...search, today });
  const range =
    "range" in resolved
      ? resolved.range
      : { end: today, preset: null, start: today };
  const yesterday = toLocalDate(addAnalyticsDays(today, -1));

  return (
    <DateRangePicker<AnalyticsPreset>
      activePreset={range.preset}
      aria-label={t("range")}
      disabledDays={{ after: yesterday }}
      endMonth={yesterday}
      onChange={({ from, to }: DateRangeValue) => {
        const start = toDay(from);
        const earliest = addAnalyticsDays(toDay(to), 1 - ANALYTICS_MAX_DAYS);
        onChange(
          withFilter(search, {
            from: start < earliest ? earliest : start,
            range: undefined,
            to: toDay(to),
          }),
        );
      }}
      onPresetSelect={preset => {
        onChange(
          withFilter(search, {
            from: undefined,
            range: preset === ANALYTICS_DEFAULT_PRESET ? undefined : preset,
            to: undefined,
          }),
        );
      }}
      presets={ANALYTICS_PRESETS.map(key => ({
        key,
        label: t(`presets.${key}`),
      }))}
      today={toLocalDate(today)}
      value={{ from: toLocalDate(range.start), to: toLocalDate(range.end) }}
    />
  );
};

/** The report's filters as one list, drawn as selects or as chips. */
const useAnalyticsFilters = ({
  capabilities,
  onChange,
  report,
  search,
}: AnalyticsToolbarProps) => {
  const t = useTranslations("admin.analytics.toolbar");
  const labels = useAnalyticsSourceLabels(capabilities.sources);
  const plugin = capabilities.pluginReports.find(info => info.id === report);
  const takes = plugin?.filters ?? ANALYTICS_ROUTE_PARAMS[report];
  const sources = plugin
    ? capabilities.sources.filter(source =>
        plugin.sourceKeys.includes(source.key),
      )
    : capabilities.sources;
  const summaries = capabilities.pluginReports.filter(
    info => info.overview.length,
  );
  const links = useAdminNav()
    .find(group => group.id === "core")
    ?.items.find(item => item.href === ANALYTICS_PATH)?.items;
  const sections = analyticsSectionOptions(
    sources.filter(({ key }) => !search.type || key === search.type),
    labels,
  );

  return [
    ...(report === "overview" && summaries.length
      ? [
          {
            id: "summary",
            isActive: !!search.summary,
            label: t("summary"),
            onSelect: (value: string) =>
              onChange({ ...search, summary: value || undefined }),
            options: [
              { label: t("summary"), value: "" },
              ...summaries.map(info => ({
                label:
                  links?.find(
                    link => link.href === `${ANALYTICS_PATH}/${info.id}`,
                  )?.title ?? info.id,
                value: info.id,
              })),
            ],
            value: search.summary ?? "",
          },
        ]
      : []),
    ...(takes.grain
      ? [
          {
            id: "grain",
            isActive: Boolean(search.grain),
            label: t("grain.label"),
            onSelect: (value: string) => {
              onChange({
                ...search,
                grain: ANALYTICS_GRAINS.find(
                  (grain): grain is AnalyticsGrain => grain === value,
                ),
              });
            },
            options: (["auto", ...ANALYTICS_GRAINS] as const).map(grain => ({
              label: t(`grain.${grain}`),
              value: grain === "auto" ? "" : grain,
            })),
            value: search.grain ?? "",
          },
        ]
      : []),
    ...(takes.type && sources.length > 1
      ? [
          {
            id: "type",
            isActive: Boolean(search.type),
            label: t("type"),
            onSelect: (value: string) => {
              onChange(
                withFilter(search, {
                  section: undefined,
                  type: value || undefined,
                }),
              );
            },
            options: [
              { label: t("all_types"), value: "" },
              ...sources.map(({ key }) => ({
                label: labels.get(key)?.title ?? key,
                value: key,
              })),
            ],
            value: search.type ?? "",
          },
        ]
      : []),
    ...(takes.section && sections.length > 0
      ? [
          {
            id: "section",
            isActive: Boolean(search.section),
            label: t("section"),
            onSelect: (value: string) => {
              onChange(withFilter(search, { section: value || undefined }));
            },
            options: [{ label: t("all_sections"), value: "" }, ...sections],
            value: search.section ?? "",
          },
        ]
      : []),
  ];
};

const CompareSwitch = ({
  label,
  onChange,
  search,
}: Pick<AnalyticsToolbarProps, "onChange" | "search"> & { label: string }) => (
  <label className="flex min-h-9 items-center gap-2 text-sm has-data-disabled:opacity-60">
    <span className="order-1 flex-1">{label}</span>
    <Switch
      checked={search.compare !== "none" && search.range !== "today"}
      disabled={search.range === "today"}
      onCheckedChange={checked => {
        onChange({ ...search, compare: checked ? undefined : "none" });
      }}
    />
  </label>
);

/** Every filter in a row; hidden where the row would wrap into a pile. */
export const AnalyticsFilters = ({
  compareLabel,
  ...props
}: AnalyticsToolbarProps & {
  /** Names the period compared with, once it is known. */
  compareLabel: string;
}) => {
  const t = useTranslations("admin.analytics.toolbar");
  const filters = useAnalyticsFilters(props);
  const { onChange, search } = props;

  return (
    <div className="hidden @2xl/report:contents">
      <CompareSwitch label={compareLabel} onChange={onChange} search={search} />
      {filters.map(({ id, label, onSelect, options, value }) => (
        <label
          className="text-muted-foreground flex items-center gap-2 text-sm"
          key={id}
        >
          {/* "All content" and "All sections" name themselves. */}
          <span className={cn(id !== "grain" && "sr-only")}>{label}</span>
          <NativeSelect
            className="text-foreground max-w-48"
            onChange={event => {
              onSelect(event.target.value);
            }}
            size="sm"
            value={value}
          >
            {options.map(option => (
              <NativeSelectOption key={option.value} value={option.value}>
                {option.label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </label>
      ))}
      {search.type || search.section ? (
        <Button
          onClick={() => {
            onChange({
              ...withFilter(search, { section: undefined, type: undefined }),
            });
          }}
          size="sm"
          variant="ghost"
        >
          <FunnelXIcon aria-hidden weight="duotone" />
          {t("clear")}
        </Button>
      ) : null}
    </div>
  );
};

/** The same filters in a bottom drawer, for a phone. */
export const AnalyticsFiltersDrawer = (props: AnalyticsToolbarProps) => {
  const t = useTranslations("admin.analytics.toolbar");
  const filters = useAnalyticsFilters(props);
  const headingId = React.useId();
  const { onChange, search } = props;
  const count =
    filters.filter(({ isActive }) => isActive).length +
    (search.compare ? 1 : 0);

  return (
    <Drawer>
      <DrawerTrigger
        render={
          <Button
            aria-label={
              count > 0 ? t("filters_active", { count }) : t("filters")
            }
            className="@2xl/report:hidden"
            variant="outline"
          />
        }
      >
        <SlidersHorizontalIcon aria-hidden weight="duotone" />
        {t("filters")}
        {count > 0 ? (
          <span
            aria-hidden
            className="bg-primary text-primary-foreground flex size-5 items-center justify-center rounded-full text-xs tabular-nums"
          >
            {count}
          </span>
        ) : null}
      </DrawerTrigger>
      <DrawerContent>
        <DrawerHeader className="flex-row items-center justify-between gap-2 border-b pb-3 text-start">
          <DrawerTitle className="text-base font-semibold">
            {t("filters")}
          </DrawerTitle>
          {count > 0 ? (
            <Button
              onClick={() => {
                const { from, range, to } = sharedAnalyticsSearch(search);
                onChange({ from, range, to });
              }}
              size="sm"
              variant="ghost"
            >
              <FunnelXIcon aria-hidden weight="duotone" />
              {t("clear")}
            </Button>
          ) : null}
        </DrawerHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto overscroll-contain px-4 py-5">
          <CompareSwitch
            label={t("compare_long")}
            onChange={onChange}
            search={search}
          />
          {filters.map(({ id, label, onSelect, options, value }) => (
            <section
              aria-labelledby={`${headingId}-${id}`}
              className="flex flex-col gap-3"
              key={id}
            >
              <h3 className="text-sm font-medium" id={`${headingId}-${id}`}>
                {label}
              </h3>
              <div className="flex flex-wrap gap-2">
                {options.map(option => (
                  <OptionChip
                    isSelected={option.value === value}
                    key={option.value}
                    onSelect={() => {
                      onSelect(option.value);
                    }}
                  >
                    {option.label}
                  </OptionChip>
                ))}
              </div>
            </section>
          ))}
        </div>
        <DrawerFooter className="border-t pb-[max(env(safe-area-inset-bottom),1rem)]">
          <DrawerClose render={<Button className="h-11 w-full" />}>
            <CheckIcon aria-hidden />
            {t("done")}
          </DrawerClose>
        </DrawerFooter>
      </DrawerContent>
    </Drawer>
  );
};
