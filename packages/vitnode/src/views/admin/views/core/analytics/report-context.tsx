import type {
  AnalyticsCapabilities,
  AnalyticsPluginReport,
  AnalyticsReport,
  AnalyticsSeries,
} from "@vitnode/api/lib/analytics/contract";

import { contentNouns } from "@vitnode/api/content/admin/labels";
import React from "react";
import { useTranslations } from "use-intl";

type ReportTranslator = (
  key: string,
  values?: Record<string, number | string>,
) => string;

/** Report-owned labels use the selected plugin's namespace, never another report's messages. */
export const useReportTranslator = (plugin?: AnalyticsPluginReport) => {
  const t = useTranslations() as unknown as ReportTranslator;
  const prefix = plugin?.namespace ?? "admin.analytics";
  return React.useCallback<ReportTranslator>(
    (key, values) => t(`${prefix}.${key}`, values),
    [prefix, t],
  );
};

export interface AnalyticsReportContextValue {
  canExport: boolean;
  capabilities: AnalyticsCapabilities;
  plugin?: AnalyticsPluginReport;
  label: ReportTranslator;

  data: AnalyticsReport;
  /** Replies share the hue of what they answer, so they are striped as well. */
  isStriped: (series: Pick<AnalyticsSeries, "source">) => boolean;
  /** What the plugins call replies: "Comments", or our own word when they differ. */
  repliesLabel: string;
  seriesColor: (series: Pick<AnalyticsSeries, "id" | "source">) => string;
  seriesLabel: (series: Pick<AnalyticsSeries, "id" | "source">) => string;
  /** A content source in the words of the plugin that owns it. */
  sourceLabel: (key: string) => string;
  /** One item of a source: "Topic" or "Article". */
  sourceNoun: (key: string) => string;
}

const AnalyticsReportContext =
  React.createContext<AnalyticsReportContextValue | null>(null);

export const useAnalyticsReport = (): AnalyticsReportContextValue => {
  const value = React.use(AnalyticsReportContext);
  if (!value) {
    throw new Error("useAnalyticsReport must be used in an analytics report");
  }

  return value;
};

/** `chart-2` is too pale for a mark on a light card; this passes 3:1 on both. */
const ANALYTICS_ORANGE =
  "color-mix(in oklab, var(--chart-2) 80%, var(--foreground))";

/** The order series take a color in. Grey is last: it is the period before. */
const SOURCE_COLORS = [
  "var(--chart-1)",
  ANALYTICS_ORANGE,
  "var(--chart-4)",
  "var(--chart-5)",
];

const OTHER_COLOR = "var(--chart-3)";

/**
 * One hue per thing a plugin publishes. The replies under it take the same
 * hue, so what belongs together looks it; stripes tell the two apart.
 */
export const analyticsSourceColors = (
  sources: AnalyticsCapabilities["sources"],
): Map<string, string> => {
  const roots = sources.filter(({ kind }) => kind === "root");
  const hueOf = (index: number) => SOURCE_COLORS[index] ?? OTHER_COLOR;

  return new Map(
    sources.map(({ key, kind, pluginId }) => {
      if (kind === "root") {
        return [key, hueOf(roots.findIndex(root => root.key === key))];
      }

      return [key, hueOf(roots.findIndex(root => root.pluginId === pluginId))];
    }),
  );
};

/** A metric keeps its color whichever other lines are shown. */
const METRIC_COLORS: Partial<Record<AnalyticsSeries["id"], string>> = {
  mau: "var(--chart-4)",
  reports_opened: ANALYTICS_ORANGE,
  wau: ANALYTICS_ORANGE,
};

export interface AnalyticsSourceLabel {
  /** The content type's own plural, without the plugin's name. */
  noun: string;
  /** The plugin's own name. */
  plugin: string;
  singular: string;
  title: string;
}

/**
 * Names each source with its plugin's own content type label. Replies of
 * several plugins ("Comments" twice, or in two languages while one plugin
 * isn't translated) get the plugin's name added.
 */
export const analyticsSourceLabels = (
  sources: AnalyticsCapabilities["sources"],
  t: {
    (key: string): string;
    has: (key: string) => boolean;
  },
): Map<string, AnalyticsSourceLabel> => {
  const named = sources.map(({ contentTypeId, key, kind, pluginId }) => {
    const { singular, title } = contentNouns(
      { id: contentTypeId },
      pluginId,
      t,
    );

    return {
      key,
      kind,
      plugin: t.has(`${pluginId}.title`) ? t(`${pluginId}.title`) : pluginId,
      singular,
      title,
    };
  });

  return new Map(
    named.map(({ key, kind, plugin, singular, title }) => [
      key,
      {
        noun: title,
        plugin,
        singular,
        title: named.some(
          other =>
            other.key !== key &&
            (other.title === title ||
              (kind === "reply" && other.kind === "reply")),
        )
          ? `${title} (${plugin})`
          : title,
      },
    ]),
  );
};

/**
 * The sections of these sources, each once. Two plugins can both have a
 * "Community"; those get the plugin's name added.
 */
export const analyticsSectionOptions = (
  sources: AnalyticsCapabilities["sources"],
  labels: ReadonlyMap<string, AnalyticsSourceLabel>,
): { label: string; value: string }[] => {
  const sections = new Map(
    sources.flatMap(source =>
      source.sections.map(({ key, label }) => [
        key,
        { label, plugin: labels.get(source.key)?.plugin ?? source.pluginId },
      ]),
    ),
  );

  return [...sections].map(([value, { label, plugin }]) => ({
    label: [...sections].some(
      ([key, other]) =>
        key !== value && other.label === label && other.plugin !== plugin,
    )
      ? `${label} (${plugin})`
      : label,
    value,
  }));
};

export const useAnalyticsSourceLabels = (
  sources: AnalyticsCapabilities["sources"],
): Map<string, AnalyticsSourceLabel> => {
  const t = useTranslations();

  return React.useMemo(
    () =>
      analyticsSourceLabels(
        sources,
        // The plugin's keys are only known at runtime.
        t as unknown as Parameters<typeof analyticsSourceLabels>[1],
      ),
    [sources, t],
  );
};

/** The one word the plugins share for replies, or `null` when they differ. */
export const analyticsRepliesNoun = (
  sources: AnalyticsCapabilities["sources"],
  labels: ReadonlyMap<string, AnalyticsSourceLabel>,
): null | string => {
  const nouns = new Set(
    sources.flatMap(({ key, kind }) =>
      kind === "reply" ? (labels.get(key)?.noun ?? []) : [],
    ),
  );
  const [noun] = nouns;

  return nouns.size === 1 && noun !== undefined ? noun : null;
};

export const AnalyticsReportProvider = ({
  capabilities,
  children,
  data,
}: {
  capabilities: AnalyticsCapabilities;
  children: React.ReactNode;
  data: AnalyticsReport;
}) => {
  const plugin = capabilities.pluginReports.find(
    info => info.id === data.report,
  );
  const label = useReportTranslator(plugin);
  const t = useTranslations("admin.analytics.metrics");
  const labels = useAnalyticsSourceLabels(capabilities.sources);

  const value = React.useMemo((): AnalyticsReportContextValue => {
    const colors = analyticsSourceColors(capabilities.sources);
    const replies = new Set(
      capabilities.sources.flatMap(({ key, kind }) =>
        kind === "reply" ? key : [],
      ),
    );
    const sourceLabel = (key: string) => labels.get(key)?.title ?? key;

    return {
      capabilities,
      plugin,
      label,
      canExport: capabilities.canExport,
      data,
      isStriped: ({ source }) => source !== null && replies.has(source),
      repliesLabel:
        analyticsRepliesNoun(capabilities.sources, labels) ?? t("replies"),
      seriesColor: ({ id, source }) =>
        source
          ? (colors.get(source) ?? OTHER_COLOR)
          : plugin
            ? (SOURCE_COLORS[
                plugin.metrics.indexOf(id) % SOURCE_COLORS.length
              ] ?? OTHER_COLOR)
            : (METRIC_COLORS[id] ?? "var(--chart-1)"),
      seriesLabel: ({ id, source }) =>
        source ? sourceLabel(source) : label(`metrics.${id}`),
      sourceLabel,
      sourceNoun: key => labels.get(key)?.singular ?? key,
    };
  }, [capabilities, data, labels, t, plugin, label]);

  return (
    <AnalyticsReportContext value={value}>{children}</AnalyticsReportContext>
  );
};
