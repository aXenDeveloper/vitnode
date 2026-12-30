import {
  BrainIcon,
  ArrowDownIcon,
  ClockCounterClockwiseIcon,
} from "@phosphor-icons/react/ssr";
import { useInfiniteQuery } from "@tanstack/react-query";
import { aiUsageTone } from "@vitnode/api/lib/ai/usage-tone";
import { useFormatter, useLocale, useTranslations } from "use-intl";

import { AiActionIcon } from "@/components/ai/action-icon";
import { DateFormat } from "@/components/date-format";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyMessage } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { SlidingNumber } from "@/components/ui/sliding-number";
import { UsageMeter, UsageMeterStatus } from "@/components/ui/usage-meter";
import {
  type AiActionTranslate,
  translateAiActionText,
} from "@/lib/ai/action-text";
import { formatAiPoints } from "@/lib/ai/format-points";
import { aiRunStatusVariant, isAiRunStatus } from "@/lib/ai/run-status";
import { aiUsageBreakdown } from "@/lib/ai/usage-breakdown";
import { LoadErrorEmpty } from "@/views/error/load-error";

import type { AiHistoryItem, AiUsage, AiUsageAction } from "./ai-usage-query";

import { SettingsGroup } from "../settings-group";
import {
  AiPointsBreakdown,
  AiUnlimitedPointsSummary,
} from "./ai-points-breakdown";
import { aiHistoryQueryOptions } from "./ai-usage-query";

const FEATURE_RUNS_PAGE = 5;

const AiUsageNoticeContent = ({ usage }: { usage: AiUsage }) => {
  const t = useTranslations("core.auth.settings.ai.notice");
  const format = useFormatter();
  const resetsAt = format.dateTime(new Date(usage.resetsAt), {
    dateStyle: "long",
  });

  if (!usage.enabled) {
    return (
      <Alert variant="info">
        <AlertTitle>{t("disabled.title")}</AlertTitle>
        <AlertDescription>{t("disabled.desc")}</AlertDescription>
      </Alert>
    );
  }

  if (usage.sitePaused || usage.notice === "site_paused") {
    return (
      <Alert variant="info">
        <AlertTitle>{t("site_paused.title")}</AlertTitle>
        <AlertDescription>{t("site_paused.desc")}</AlertDescription>
      </Alert>
    );
  }

  if (usage.notice === "exhausted") {
    return (
      <Alert variant="destructive">
        <AlertTitle>{t("exhausted.title")}</AlertTitle>
        <AlertDescription>{t("exhausted.desc", { resetsAt })}</AlertDescription>
      </Alert>
    );
  }

  if (usage.notice === "near_limit") {
    return (
      <Alert variant="warning">
        <AlertTitle>{t("near_limit.title")}</AlertTitle>
        <AlertDescription>
          {t("near_limit.desc", { resetsAt })}
        </AlertDescription>
      </Alert>
    );
  }

  return null;
};

/** Matches formatAiPoints, which never rounds points up. */
const floorPoints = (points: number) => Math.floor(points * 10 + 1e-6) / 10;

export const AiPointsContent = ({ usage }: { usage: AiUsage }) => {
  const t = useTranslations("core.auth.settings.ai.points");
  const tAll = useTranslations() as unknown as AiActionTranslate;
  const locale = useLocale();
  const format = useFormatter();
  const { available, reserved, total, used } = usage.points;

  if (total === null) {
    return (
      <div className="flex flex-col gap-4">
        <AiUnlimitedPointsSummary usage={usage} />
        <AiPointsBreakdown actions={usage.actions} />
      </div>
    );
  }

  const totalValue = Number(total);
  const spent = Number(used) + Number(reserved);
  if (
    !Number.isFinite(totalValue) ||
    totalValue <= 0 ||
    !Number.isFinite(spent)
  ) {
    return (
      <p className="text-muted-foreground text-sm leading-relaxed">
        {t("none")}
      </p>
    );
  }

  const current = Math.min(Math.max(spent, 0), totalValue);
  const share = current / totalValue;
  const totalLabel = formatAiPoints(total, locale);
  const tone = aiUsageTone(share);
  const parts = aiUsageBreakdown(usage.actions).map(segment =>
    segment.kind === "action"
      ? {
          id: segment.action.key,
          label: translateAiActionText(tAll, segment.action.title),
          value: floorPoints(segment.points),
        }
      : {
          id: "features",
          label: t("breakdown.other", { count: segment.count }),
          value: floorPoints(segment.points),
        },
  );
  // Runs in progress, and features the member can no longer use.
  const rest = floorPoints(
    current - parts.reduce((sum, part) => sum + part.value, 0),
  );
  if (parts.length > 0 && rest > 0) {
    parts.push({ id: "rest", label: t("other"), value: rest });
  }

  return (
    <UsageMeter
      description={t("renews", {
        date: format.dateTime(new Date(usage.resetsAt), {
          dateStyle: "long",
        }),
      })}
      formatter={new Intl.NumberFormat(locale, { maximumFractionDigits: 1 })}
      hideLabel
      label={t("left", {
        available: formatAiPoints(available, locale),
        total: totalLabel,
      })}
      limit={totalValue}
      limitText={t("of_total", { total: totalLabel })}
      parts={parts}
      status={
        <UsageMeterStatus state="used" tone={tone}>
          {t.rich("percent_used", {
            percent: () => (
              <SlidingNumber
                formatter={
                  new Intl.NumberFormat(locale, {
                    maximumFractionDigits: 0,
                    style: "percent",
                  })
                }
                value={share}
              />
            ),
          })}
        </UsageMeterStatus>
      }
      tone={tone}
      value={floorPoints(current)}
      valueText={t("used_of", {
        total: totalLabel,
        used: formatAiPoints(String(current), locale),
      })}
    />
  );
};

const AiRunStatusLabel = ({ status }: { status: string }) => {
  const t = useTranslations("core.auth.settings.ai.status");

  return (
    <Badge variant={aiRunStatusVariant(status)}>
      {isAiRunStatus(status) ? t(status) : status}
    </Badge>
  );
};

const AiFeatureRunRow = ({ item }: { item: AiHistoryItem }) => {
  const t = useTranslations("core.auth.settings.ai.features");
  const locale = useLocale();

  return (
    <li className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2">
      <span className="text-muted-foreground text-xs tabular-nums">
        <DateFormat date={item.createdAt} />
      </span>
      <span className="flex items-center gap-3">
        {item.status === "succeeded" ? null : (
          <AiRunStatusLabel status={item.status} />
        )}
        <span className="w-24 text-end text-xs tabular-nums">
          {item.chargedPoints !== null
            ? t("charge", {
                points: formatAiPoints(item.chargedPoints, locale),
              })
            : item.status === "running" || item.status === "reserved"
              ? t("charging")
              : t("no_charge")}
        </span>
      </span>
    </li>
  );
};

const AiFeatureRunsContent = ({
  actionKey,
  userId,
}: {
  actionKey: string;
  userId: number;
}) => {
  const t = useTranslations("core.auth.settings.ai.features");
  const runs = useInfiniteQuery(
    aiHistoryQueryOptions({
      action: actionKey,
      limit: FEATURE_RUNS_PAGE,
      userId,
    }),
  );

  if (runs.isPending) {
    return (
      <div aria-busy="true" className="divide-y border-y">
        {[0, 1, 2].map(row => (
          <div className="flex justify-between gap-3 py-2" key={row}>
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-4 w-16" />
          </div>
        ))}
      </div>
    );
  }

  if (runs.isLoadingError) {
    return (
      <LoadErrorEmpty
        className="border"
        description={t("runs_error.desc")}
        icon={<ClockCounterClockwiseIcon aria-hidden="true" />}
        retry={{
          isLoading: runs.isFetching,
          label: t("retry"),
          onClick: () => void runs.refetch(),
          size: "sm",
        }}
        title={t("runs_error.title")}
      />
    );
  }

  const items = runs.data.pages.flatMap(page => page.items);

  if (items.length === 0) {
    return (
      <EmptyMessage
        illustration="automation"
        icon={<BrainIcon aria-hidden weight="duotone" />}
      >
        {t("runs_empty")}
      </EmptyMessage>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <ul className="divide-y border-y">
        {items.map(item => (
          <AiFeatureRunRow item={item} key={item.id} />
        ))}
      </ul>
      {runs.isFetchNextPageError ? (
        <p className="text-destructive text-sm leading-relaxed" role="alert">
          {t("runs_error.title")}
        </p>
      ) : null}
      {runs.hasNextPage ? (
        <Button
          className="self-start"
          isLoading={runs.isFetchingNextPage}
          onClick={() => {
            void runs.fetchNextPage();
          }}
          size="sm"
          variant="ghost"
        >
          <ArrowDownIcon aria-hidden="true" />
          {t("show_more")}
        </Button>
      ) : null}
    </div>
  );
};

const AiFeatureRow = ({
  action,
  userId,
}: {
  action: AiUsageAction;
  userId: number;
}) => {
  const t = useTranslations("core.auth.settings.ai.features");
  const tAll = useTranslations() as unknown as AiActionTranslate;
  const locale = useLocale();
  const title = translateAiActionText(tAll, action.title);
  const description = action.description
    ? translateAiActionText(tAll, action.description)
    : null;
  const isFull =
    action.dailyLimit !== null && action.usedToday >= action.dailyLimit;
  const usage = (
    <>
      {isFull ? (
        <Badge variant="destructive">{t("limit_reached")}</Badge>
      ) : (
        <span className="text-sm font-normal tabular-nums">
          {action.dailyLimit === null
            ? t("today_no_limit", { used: action.usedToday })
            : t("today", { limit: action.dailyLimit, used: action.usedToday })}
        </span>
      )}
      {Number(action.monthPoints) > 0 ? (
        <span className="text-muted-foreground text-xs font-normal tabular-nums">
          {t("month_points", {
            points: formatAiPoints(action.monthPoints, locale),
          })}
        </span>
      ) : null}
    </>
  );

  return (
    <AccordionItem value={action.key}>
      <AccordionTrigger className="min-w-0 items-center gap-3 py-4">
        <span className="flex min-w-0 flex-1 items-start gap-3 sm:items-center">
          <AiActionIcon enabled={!isFull} icon={action.icon} />
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="font-medium wrap-anywhere">{title}</span>
            {description ? (
              <span className="text-muted-foreground line-clamp-2 text-sm leading-relaxed font-normal text-pretty">
                {description}
              </span>
            ) : null}
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 sm:hidden">
              {usage}
            </span>
          </span>
          <span className="hidden shrink-0 flex-col items-end gap-1 sm:flex">
            {usage}
          </span>
        </span>
      </AccordionTrigger>
      <AccordionContent className="flex flex-col gap-3 sm:ps-12">
        <p className="text-muted-foreground leading-relaxed text-pretty">
          {action.dailyLimit === null
            ? t("no_limit_desc")
            : t("limit_desc", { limit: action.dailyLimit })}
        </p>
        <AiFeatureRunsContent actionKey={action.key} userId={userId} />
      </AccordionContent>
    </AccordionItem>
  );
};

export const AiFeaturesContent = ({
  actions,
  userId,
}: {
  actions: AiUsageAction[];
  userId: number;
}) => {
  const t = useTranslations("core.auth.settings.ai.features");

  return (
    <SettingsGroup list={false} section="ai-features" title={t("title")}>
      {actions.length === 0 ? (
        <EmptyMessage
          illustration="automation"
          icon={<BrainIcon aria-hidden weight="duotone" />}
          description={t("empty_desc")}
        >
          {t("empty_title")}
        </EmptyMessage>
      ) : (
        <Accordion>
          {actions.map(action => (
            <AiFeatureRow action={action} key={action.key} userId={userId} />
          ))}
        </Accordion>
      )}
    </SettingsGroup>
  );
};

const AiPointsFrame = ({ usage }: { usage: AiUsage }) => {
  const t = useTranslations("core.auth.settings.ai.overview");

  return (
    <SettingsGroup list={false} section="ai-points" title={t("title")}>
      <div className="py-4">
        <AiPointsContent usage={usage} />
      </div>
    </SettingsGroup>
  );
};

export const AiUsageContent = ({
  usage,
  userId,
}: {
  usage: AiUsage;
  userId: number;
}) => (
  <div className="flex flex-col gap-5">
    <AiPointsFrame usage={usage} />
    <AiUsageNoticeContent usage={usage} />
    <AiFeaturesContent actions={usage.actions} userId={userId} />
  </div>
);
