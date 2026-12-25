import type {
  AnalyticsCoverage,
  AnalyticsReport,
} from "@vitnode/api/lib/analytics/contract";

import { useTranslations } from "use-intl";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

import { useAnalyticsFormat } from "./format";

const isIncomplete = ({ current, previous }: AnalyticsCoverage) =>
  current !== "full" || (previous !== null && previous !== "full");

/** What the reader must know about the data before trusting the numbers. */
export const AnalyticsNotices = ({ data }: { data: AnalyticsReport }) => {
  const t = useTranslations("admin.analytics");
  const format = useAnalyticsFormat();
  const { coverage, notices, range, status } = data;
  const incomplete = coverage.filter(isIncomplete);
  const firstDay = data.previousRange?.start ?? range.start;
  /** Days before the start are the usual reason; anything else is a gap. */
  const late = incomplete.filter(
    ({ since }) => since !== null && since > firstDay,
  );
  const activity = late.find(({ id }) => id === "member_activity")?.since;
  const views = late.find(({ id }) => id === "content_views")?.since;

  const describeCoverage = () => {
    if (incomplete.every(({ since }) => since === null)) {
      return t("notices.coverage.off");
    }
    if (activity && views) {
      return activity === views
        ? t("notices.coverage.same", { date: format.day(activity) })
        : t("notices.coverage.both", {
            activity: format.day(activity),
            views: format.day(views),
          });
    }
    if (activity) {
      return t("notices.coverage.member_activity", {
        date: format.day(activity),
      });
    }
    if (views) {
      return t("notices.coverage.content_views", { date: format.day(views) });
    }

    return t("notices.coverage.gaps");
  };

  return (
    <>
      {status.state === "pending" ? (
        <Alert>
          <AlertTitle>{t("notices.pending.title")}</AlertTitle>
          <AlertDescription>{t("notices.pending.desc")}</AlertDescription>
        </Alert>
      ) : null}
      {status.state === "stale" ? (
        <Alert variant="warning">
          <AlertTitle>{t("notices.stale.title")}</AlertTitle>
          <AlertDescription>
            {status.refreshedAt
              ? t("notices.stale.desc", {
                  date: format.instant(status.refreshedAt),
                })
              : t("notices.stale_never.desc")}
          </AlertDescription>
        </Alert>
      ) : null}
      {status.state === "failed" ? (
        <Alert variant="warning">
          <AlertTitle>{t("notices.failed.title")}</AlertTitle>
          <AlertDescription>{t("notices.failed.desc")}</AlertDescription>
        </Alert>
      ) : null}
      {range.provisional ? (
        <Alert>
          <AlertTitle>{t("toolbar.provisional.title")}</AlertTitle>
          <AlertDescription>{t("toolbar.provisional.desc")}</AlertDescription>
        </Alert>
      ) : null}
      {incomplete.length > 0 && status.state !== "pending" ? (
        <Alert>
          <AlertTitle>{t("notices.coverage.title")}</AlertTitle>
          <AlertDescription>
            {describeCoverage()} {t("notices.coverage.hint")}
          </AlertDescription>
        </Alert>
      ) : null}
      {notices.includes("restricted_content") ? (
        <p className="text-muted-foreground text-sm">
          {t("notices.restricted_content")}
        </p>
      ) : null}
    </>
  );
};
