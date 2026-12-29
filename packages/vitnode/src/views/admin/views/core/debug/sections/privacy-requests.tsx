import { ArrowRightIcon, ShieldCheckIcon } from "@phosphor-icons/react/ssr";
import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { useFormatter, useNow, useTranslations } from "use-intl";

import type { AccountDeletionsSummary } from "@/views/admin/views/core/users/deletions/deletions-query";

import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardDescription,
  CardHeader,
  CardIcon,
  CardPanel,
  CardTitle,
} from "@/components/ui/card";
import { SlidingNumber } from "@/components/ui/sliding-number";
import { debugTabPath } from "@/tanstack/admin/debug/route-search";
import { daysSince } from "@/views/admin/views/core/users/deletions/deletions-query";

import { TONE_TEXT } from "../tone";
import { CARD_ACTION_STACKED } from "./frame-row";

type StatTone = "critical" | "neutral" | "warn";

const BAR: Record<StatTone, string> = {
  critical: "bg-destructive",
  neutral: "bg-muted-foreground/50",
  warn: "bg-warn",
};

const Stat = ({
  children,
  label,
  note,
  tone = "neutral",
  value,
}: {
  children?: React.ReactNode;
  label: string;
  note: React.ReactNode;
  tone?: StatTone;
  value: React.ReactNode;
}) => (
  <div className="flex min-w-0 flex-col gap-1 px-4 py-3">
    <dt className="text-muted-foreground text-xs">{label}</dt>
    <dd className="m-0 flex flex-col gap-1">
      <span
        className={cn(
          "text-2xl leading-tight font-semibold tracking-tight tabular-nums",
          tone === "neutral" ? "text-foreground" : TONE_TEXT[tone],
        )}
      >
        {typeof value === "number" ? <SlidingNumber value={value} /> : value}
      </span>
      {children}
      <span className="text-muted-foreground text-xs leading-relaxed text-pretty">
        {note}
      </span>
    </dd>
  </div>
);

const OldestRequestStat = ({
  deadlineDays,
  oldest,
}: {
  deadlineDays: number;
  oldest: null | number;
}) => {
  const t = useTranslations("admin.debug.privacy");

  if (oldest === null) {
    return <Stat label={t("oldest")} note={t("oldest_none")} value="—" />;
  }

  const tone: StatTone =
    oldest >= deadlineDays
      ? "critical"
      : oldest >= deadlineDays - 5
        ? "warn"
        : "neutral";

  return (
    <Stat
      label={t("oldest")}
      note={t("oldest_note")}
      tone={tone}
      value={
        <>
          <SlidingNumber value={oldest} />{" "}
          <span className="text-muted-foreground text-sm font-normal tracking-normal">
            {t("of_deadline", { deadline: deadlineDays })}
          </span>
        </>
      }
    >
      <span
        aria-hidden
        className="bg-muted block h-1 overflow-hidden rounded-full"
      >
        <span
          className={cn("block h-full rounded-full", BAR[tone])}
          style={{
            width: `${Math.min(100, (oldest / deadlineDays) * 100)}%`,
          }}
        />
      </span>
    </Stat>
  );
};

/**
 * The Debug Panel overview's view of account deletions: how close the oldest
 * open request is to GDPR's one-month limit, and what is failed or waiting.
 */
export const PrivacyRequestsFrame = ({
  asOf,
  summary,
}: {
  asOf?: number;
  summary: AccountDeletionsSummary;
}) => {
  const t = useTranslations("admin.debug.privacy");
  const format = useFormatter();
  const liveNow = useNow({ updateInterval: 60_000 });
  const now = asOf === undefined ? liveNow : new Date(asOf);
  const since = (date: string) => format.relativeTime(new Date(date), now);
  const scheduledNote =
    summary.overdue > 0
      ? t("overdue_note", { count: summary.overdue })
      : summary.nextScheduledAt
        ? t("next_note", { when: since(summary.nextScheduledAt) })
        : t("none");

  return (
    <Card render={<section aria-labelledby="privacy-requests-title" />}>
      <CardHeader>
        <CardIcon>
          <ShieldCheckIcon aria-hidden weight="duotone" />
        </CardIcon>
        <CardTitle id="privacy-requests-title" render={<h2 />}>
          {t("title")}
        </CardTitle>
        <CardDescription>{t("desc")}</CardDescription>
        <CardAction className={CARD_ACTION_STACKED}>
          <Link
            className={buttonVariants({ size: "sm", variant: "ghost" })}
            resetScroll={false}
            to={debugTabPath("deletions")}
          >
            <ArrowRightIcon aria-hidden className="rtl:rotate-180" />
            {t("open")}
          </Link>
        </CardAction>
      </CardHeader>
      <CardPanel>
        <dl className="[&>*]:border-border m-0 grid grid-cols-2 @2xl/debug-panel:grid-cols-4 @2xl/debug-panel:[&>*:not(:last-child)]:border-e @max-2xl/debug-panel:[&>*:nth-child(-n+2)]:border-b @max-2xl/debug-panel:[&>*:nth-child(odd)]:border-e">
          <OldestRequestStat
            deadlineDays={summary.deadlineDays}
            oldest={
              summary.oldestOpenAt
                ? daysSince(summary.oldestOpenAt, now.getTime())
                : null
            }
          />
          <Stat
            label={t("failed")}
            note={summary.failed > 0 ? t("failed_note") : t("none")}
            tone={summary.failed > 0 ? "critical" : "neutral"}
            value={summary.failed}
          />
          <Stat
            label={t("scheduled")}
            note={scheduledNote}
            tone={summary.overdue > 0 ? "warn" : "neutral"}
            value={summary.pending}
          />
          <Stat
            label={t("erased")}
            note={
              summary.job.lastRun
                ? t("job_ran", { when: since(summary.job.lastRun) })
                : t("job_never")
            }
            value={summary.erasedLast30Days}
          />
        </dl>
      </CardPanel>
    </Card>
  );
};
