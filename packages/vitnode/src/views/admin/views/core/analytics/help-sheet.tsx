import type {
  AnalyticsPluginReport,
  AnalyticsCapabilities,
  AnalyticsMetricId,
  AnalyticsReportId,
} from "@vitnode/api/lib/analytics/contract";

import { QuestionIcon } from "@phosphor-icons/react/ssr";
import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";

import {
  analyticsRepliesNoun,
  useAnalyticsSourceLabels,
  useReportTranslator,
} from "./report-context";

type DefinedMetric = Exclude<AnalyticsMetricId, "report_age">;

const REPORT_DEFINITIONS: Record<AnalyticsReportId, readonly DefinedMetric[]> =
  {
    content: [
      "publications",
      "roots",
      "replies",
      "views",
      "reactions",
      "contributors",
    ],
    members: [
      "registrations",
      "active_members",
      "dau",
      "wau",
      "mau",
      "dau_mau",
      "contributors",
    ],
    moderation: [
      "reports_opened",
      "reports_resolved",
      "reports_backlog",
      "resolution_median",
    ],
    overview: [
      "registrations",
      "active_members",
      "publications",
      "views",
      "reactions",
    ],
    retention: [
      "retention_d1",
      "retention_d7",
      "retention_d30",
      "retention_week",
    ],
  };

const Definition = ({
  children,
  term,
}: {
  children: React.ReactNode;
  term: string;
}) => (
  <div className="flex flex-col gap-1">
    <dt className="text-sm font-medium">{term}</dt>
    <dd className="text-muted-foreground text-sm leading-relaxed text-pretty">
      {children}
    </dd>
  </div>
);

/** What every number in the report means, one click away from it. */
export const AnalyticsHelpSheet = ({
  report,
  plugin,
  sources,
}: {
  plugin?: AnalyticsPluginReport;
  report: AnalyticsReportId;
  sources: AnalyticsCapabilities["sources"];
}) => {
  const t = useTranslations("admin.analytics");
  const label = useReportTranslator(plugin);
  const labels = useAnalyticsSourceLabels(sources);
  const replies = analyticsRepliesNoun(sources, labels);
  const general: ("changing" | "ranked" | "readers" | "unknown" | "utc")[] = [
    "utc",
    "unknown",
    "changing",
  ];
  if (report === "content" || report === "overview") {
    general.unshift("ranked");
  }
  if (report === "members" || report === "overview") {
    general.unshift("readers");
  }

  return (
    <Sheet>
      <SheetTrigger
        render={
          <Button
            className="-ms-1.5 h-6 shrink-0 px-1.5 text-xs pointer-coarse:after:-inset-y-2.5"
            size="sm"
            variant="ghost"
          />
        }
      >
        <QuestionIcon aria-hidden weight="duotone" />
        {t("help.open")}
      </SheetTrigger>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>{t("help.title")}</SheetTitle>
          <SheetDescription>{t("help.desc")}</SheetDescription>
        </SheetHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-8 overflow-y-auto overscroll-contain px-4 pb-6">
          <section className="flex flex-col gap-4">
            <h3 className="text-base font-semibold">{t("help.metrics")}</h3>
            <dl className="flex flex-col gap-4">
              {(plugin?.metrics ?? REPORT_DEFINITIONS[report]).map(metric => (
                <Definition
                  key={metric}
                  term={
                    (!plugin && metric === "replies" ? replies : null) ??
                    label(`metrics.${metric}`)
                  }
                >
                  {label(`definitions.${metric}`)}
                </Definition>
              ))}
            </dl>
          </section>
          <section className="flex flex-col gap-4">
            <h3 className="text-base font-semibold">{t("help.general")}</h3>
            <dl className="flex flex-col gap-4">
              {general.map(key => (
                <Definition key={key} term={t(`help.${key}.title`)}>
                  {t(`help.${key}.desc`)}
                </Definition>
              ))}
            </dl>
          </section>
        </div>
      </SheetContent>
    </Sheet>
  );
};
