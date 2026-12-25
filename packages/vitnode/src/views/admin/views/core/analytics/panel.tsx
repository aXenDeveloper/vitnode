import type {
  AnalyticsChartId,
  AnalyticsDistributionId,
} from "@vitnode/api/lib/analytics/contract";

import {
  ChartLineIcon,
  DownloadSimpleIcon,
  TableIcon,
} from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { ActionSwapIcon, ActionSwapText } from "@/components/ui/action-swap";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { TooltipWithContent } from "@/components/ui/tooltip";
import { saveBlob } from "@/lib/save-blob";
import { useSiteMetadata } from "@/tanstack/site-settings/hooks";

import type { ChartImageContent } from "./chart-image/model";

import { analyticsFileName } from "./analytics-query";
import { useAnalyticsFormat } from "./format";
import { useAnalyticsReport } from "./report-context";

export type AnalyticsPanelId =
  | AnalyticsChartId
  | AnalyticsDistributionId
  | "cohorts";

const DownloadImageButton = ({
  buildImage,
  id,
  title,
}: {
  buildImage: () => ChartImageContent;
  id: AnalyticsPanelId;
  title: string;
}) => {
  const t = useTranslations("admin.analytics.image");
  const format = useAnalyticsFormat();
  const { data } = useAnalyticsReport();
  const { title: siteTitle } = useSiteMetadata();
  const [isSaving, setIsSaving] = React.useState(false);

  const download = async () => {
    setIsSaving(true);
    try {
      const { renderChartImage } = await import("./chart-image/render");
      const content = buildImage();
      const isCompared = content.legend.some(({ style }) => style === "dashed");
      const blob = await renderChartImage({
        ...content,
        source: t("source", {
          cutoff: format.instant(data.cutoff),
          site: siteTitle,
        }),
        subtitle:
          isCompared && data.previousRange
            ? t("range_compared", {
                previous: format.range(data.previousRange),
                range: format.range(data.range),
              })
            : t("range", { range: format.range(data.range) }),
        title,
      });
      saveBlob(
        blob,
        `${analyticsFileName({ chart: id, range: data.range, report: data.report })}.png`,
        "attached",
      );
    } catch {
      toast.error(t("error.title"), { description: t("error.desc") });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <TooltipWithContent text={t("download")}>
      <Button
        aria-label={t("download_named", { title })}
        isLoading={isSaving}
        onClick={() => void download()}
        size="icon-sm"
        variant="ghost"
      >
        <DownloadSimpleIcon aria-hidden weight="duotone" />
      </Button>
    </TooltipWithContent>
  );
};

/**
 * One chart of a report: a card that swaps the drawing for its exact numbers,
 * and saves it as an image. Without a `table` there is nothing to show.
 */
export const AnalyticsPanel = ({
  action,
  buildImage,
  children,
  className,
  description,
  id,
  lead,
  notes = [],
  table,
  title,
}: {
  /** What the reader can do about the notes. */
  action?: React.ReactNode;
  /** What the PNG shows. Absent while there is nothing to draw. */
  buildImage?: () => ChartImageContent;
  children: React.ReactNode;
  className?: string;
  description?: React.ReactNode;
  id: AnalyticsPanelId;
  /** Replaces the frame's header; the title and actions move below it. */
  lead?: React.ReactNode;
  /** What the reader must know to not misread the chart. */
  notes?: (null | string)[];
  table?: React.ReactNode;
  title: string;
}) => {
  const t = useTranslations("admin.analytics.panel");
  const { canExport } = useAnalyticsReport();
  const [isTable, setIsTable] = React.useState(false);
  const showsTable = isTable && Boolean(table);
  const view = showsTable ? "chart" : "table";
  const shownNotes = notes.filter(note => note !== null);
  const heading = (
    <CardTitle className="text-base" render={<h2 />}>
      {title}
    </CardTitle>
  );
  const actions = table ? (
    <>
      <Button
        aria-label={t(`${view}_named`, { title })}
        onClick={() => {
          setIsTable(!showsTable);
        }}
        size="sm"
        variant="ghost"
      >
        <ActionSwapIcon value={view}>
          {showsTable ? (
            <ChartLineIcon aria-hidden weight="duotone" />
          ) : (
            <TableIcon aria-hidden weight="duotone" />
          )}
        </ActionSwapIcon>
        <span className="@max-xs/panel:hidden">
          <ActionSwapText value={view}>{t(view)}</ActionSwapText>
        </span>
      </Button>
      {canExport && buildImage ? (
        <DownloadImageButton buildImage={buildImage} id={id} title={title} />
      ) : null}
    </>
  ) : null;

  return (
    <Card
      aria-label={title}
      className={cn("@container/panel", className)}
      render={<section />}
    >
      {lead ?? (
        <CardHeader>
          {heading}
          {description ? (
            <CardDescription className={cn(actions && "col-span-2")}>
              {description}
            </CardDescription>
          ) : null}
          {actions ? (
            <CardAction className="row-end-2! flex-nowrap gap-1">
              {actions}
            </CardAction>
          ) : null}
        </CardHeader>
      )}
      <CardContent className="flex flex-col gap-4">
        {lead ? (
          <div className="flex items-center justify-between gap-2">
            {heading}
            <div className="flex shrink-0 items-center gap-1">{actions}</div>
          </div>
        ) : null}
        {showsTable ? table : children}
      </CardContent>
      {shownNotes.length > 0 ? (
        <CardFooter className="flex-col items-start gap-1">
          {shownNotes.map(note => (
            <p className="text-pretty" key={note}>
              {note}
            </p>
          ))}
          {action}
        </CardFooter>
      ) : null}
    </Card>
  );
};
