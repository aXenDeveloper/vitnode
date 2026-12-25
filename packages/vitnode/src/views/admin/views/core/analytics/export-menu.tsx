import type { AnalyticsReport } from "@vitnode/api/lib/analytics/contract";

import {
  CaretDownIcon,
  DownloadSimpleIcon,
  FileCsvIcon,
} from "@phosphor-icons/react/ssr";
import React from "react";
import { toast } from "sonner";
import { useLocale, useTranslations } from "use-intl";

import type { AnalyticsSearch } from "@/tanstack/admin/analytics/route-search";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { isAdminRequestError } from "@/views/admin/admin-request";

import { analyticsFileName, downloadAnalyticsReport } from "./analytics-query";

/** Why an export failed, as far as it changes what the admin should do. */
export const analyticsExportFailure = (
  error: unknown,
): "denied" | "error" | "stale" => {
  if (!isAdminRequestError(error)) return "error";

  return error.status === 409
    ? "stale"
    : error.status === 403
      ? "denied"
      : "error";
};

/** Saves the report as CSV. Rendered only for admins who may export. */
export const AnalyticsExportMenu = ({
  data,
  onRefresh,
  search,
}: {
  data: AnalyticsReport;
  /** Loads the report again; resolves to whether that worked. */
  onRefresh: () => Promise<boolean>;
  search: AnalyticsSearch;
}) => {
  const t = useTranslations("admin.analytics.export");
  const locale = useLocale();
  const [isExporting, setIsExporting] = React.useState(false);

  const refresh = async () => {
    if (await onRefresh()) {
      toast.success(t("stale.done"), { description: t("stale.done_desc") });
    } else {
      toast.error(t("error.title"), { description: t("error.desc") });
    }
  };

  const exportCsv = async () => {
    setIsExporting(true);
    try {
      await downloadAnalyticsReport({
        data,
        locale,
        report: data.report,
        search,
      });
      toast.success(t("done.title"), {
        description: t("done.desc", {
          file: `${analyticsFileName({ range: data.range, report: data.report })}.csv`,
        }),
      });
    } catch (error) {
      const failure = analyticsExportFailure(error);
      toast.error(t(`${failure}.title`), {
        description: t(`${failure}.desc`),
        action:
          failure === "stale"
            ? { label: t("stale.refresh"), onClick: () => void refresh() }
            : failure === "error"
              ? { label: t("error.retry"), onClick: () => void exportCsv() }
              : undefined,
      });
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button isLoading={isExporting} variant="outline" />}
      >
        <DownloadSimpleIcon aria-hidden weight="duotone" />
        {t("label")}
        <CaretDownIcon aria-hidden className="size-3.5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        <DropdownMenuItem
          onClick={() => {
            void exportCsv();
          }}
        >
          <FileCsvIcon aria-hidden weight="duotone" />
          {t("csv")}
        </DropdownMenuItem>
        <p className="text-muted-foreground px-2 pt-1 pb-2 text-xs text-pretty">
          {t("hint")}
        </p>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
