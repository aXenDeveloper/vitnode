import type { AnalyticsReportId } from "@vitnode/api/lib/analytics/contract";

import {
  ArrowClockwiseIcon,
  CalendarIcon,
  ChartLineIcon,
  GaugeIcon,
  LockKeyIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react/ssr";
import { Link } from "@tanstack/react-router";
import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { ANALYTICS_PATH } from "@/tanstack/admin/analytics/route-search";
import { isAdminRequestError } from "@/views/admin/admin-request";

/** A report in outline: its cards, its chart and the two panels below. */
export const AnalyticsReportSkeleton = ({
  report,
  count,
}: {
  count?: number;
  report: AnalyticsReportId;
}) => {
  const t = useTranslations("admin.analytics.states");
  const cards = count ?? (report === "retention" ? 3 : 4);

  return (
    <div
      aria-busy="true"
      className="@container/report flex flex-col gap-6"
      role="status"
    >
      <span className="sr-only">{t("loading")}</span>
      <div
        aria-hidden
        className="grid grid-cols-1 gap-4 @sm/report:grid-cols-2 @4xl/report:grid-cols-4"
      >
        {Array.from({ length: cards }, (_, index) => (
          <Skeleton
            className="h-28 rounded-xl"
            // oxlint-disable-next-line react/no-array-index-key -- identical placeholders
            key={index}
          />
        ))}
      </div>
      <Skeleton aria-hidden className="h-96 rounded-xl" />
      <div
        aria-hidden
        className="grid grid-cols-1 gap-6 @4xl/report:grid-cols-2"
      >
        <Skeleton className="h-64 rounded-xl" />
        <Skeleton className="h-64 rounded-xl" />
      </div>
    </div>
  );
};

/** The admin's role doesn't reach this report. There is nothing to retry. */
export const AnalyticsReportRestricted = () => {
  const t = useTranslations("admin.analytics.states.restricted");

  return (
    <Empty className="border" role="alert">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <LockKeyIcon aria-hidden weight="duotone" />
        </EmptyMedia>
        <EmptyTitle>{t("title")}</EmptyTitle>
        <EmptyDescription>{t("desc")}</EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
};

/** The report didn't load: broken, or asked for impossible dates. */
export const AnalyticsReportError = ({
  error,
  isRetrying,
  onReset,
  onRetry,
}: {
  error: unknown;
  isRetrying: boolean;
  onReset: () => void;
  onRetry: () => void;
}) => {
  const t = useTranslations("admin.analytics.states");
  const tErrors = useTranslations("core.global.errors");
  const isInvalid = isAdminRequestError(error) && error.status === 400;
  const kind = isInvalid ? "invalid" : "error";
  const Icon = isInvalid ? CalendarIcon : WarningCircleIcon;

  return (
    <Empty className="border" role="alert">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Icon aria-hidden weight="duotone" />
        </EmptyMedia>
        <EmptyTitle>{t(`${kind}.title`)}</EmptyTitle>
        <EmptyDescription>{t(`${kind}.desc`)}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        {isInvalid ? (
          <Button onClick={onReset} size="sm" variant="outline">
            <CalendarIcon aria-hidden weight="duotone" />
            {t("invalid.reset")}
          </Button>
        ) : (
          <Button
            isLoading={isRetrying}
            onClick={onRetry}
            size="sm"
            variant="outline"
          >
            <ArrowClockwiseIcon aria-hidden />
            {tErrors("try_again")}
          </Button>
        )}
      </EmptyContent>
    </Empty>
  );
};

/** A report without content to read: its plugin is missing or out of reach. */
export const AnalyticsReportUnavailable = () => {
  const t = useTranslations("admin.analytics.states.unavailable");

  return (
    <Empty className="border">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <ChartLineIcon aria-hidden weight="duotone" />
        </EmptyMedia>
        <EmptyTitle>{t("title")}</EmptyTitle>
        <EmptyDescription>{t("desc")}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button
          nativeButton={false}
          render={<Link to={`${ANALYTICS_PATH}/overview`} />}
          size="sm"
          variant="outline"
        >
          <GaugeIcon aria-hidden weight="duotone" />
          {t("back")}
        </Button>
      </EmptyContent>
    </Empty>
  );
};
