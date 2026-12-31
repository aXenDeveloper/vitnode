import { LockIcon, SignOutIcon } from "@phosphor-icons/react/ssr";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { cn } from "cn";
import { useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import React from "react";
import { toast } from "sonner";
import { useFormatter, useLocale, useNow, useTranslations } from "use-intl";

import { MotionFeatures } from "@/components/motion-features";
import { Button } from "@/components/ui/button";
import { Card, CardFooter, CardPanel } from "@/components/ui/card";
import {
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogSurface,
  DialogTitle,
} from "@/components/ui/dialog-surface";
import { FEEDBACK_TONE_TEXT } from "@/components/ui/feedback-tone";
import { Skeleton } from "@/components/ui/skeleton";
import { SlidingNumber } from "@/components/ui/sliding-number";
import { useSignOutAction } from "@/tanstack/auth/actions";
import { invalidateSession } from "@/tanstack/auth/session-query";

import type { AccountStatus } from "./warnings-api";

import { resolveReasonText } from "../report-reasons-query";
import { WarningMessageContent } from "./warning-message";
import { accountStatusQueryOptions } from "./warnings-api";

const RING = 44;
const STROKE = 4;
const RADIUS = RING - STROKE;
const SECOND = 1000;

const servedShare = (startsAt: Date | null, endsAt: Date | null, now: Date) => {
  if (!startsAt || !endsAt) return 1;
  const total = endsAt.getTime() - startsAt.getTime();
  if (total <= 0) return 1;

  return Math.min(1, Math.max(0, (now.getTime() - startsAt.getTime()) / total));
};

const remainingParts = (endsAt: Date, now: Date) => {
  const seconds = Math.max(
    0,
    Math.floor((endsAt.getTime() - now.getTime()) / SECOND),
  );

  return {
    days: Math.floor(seconds / 86_400),
    hours: Math.floor((seconds % 86_400) / 3600),
    minutes: Math.floor((seconds % 3600) / 60),
    seconds: seconds % 60,
    total: seconds,
  };
};

const ProgressIcon = ({ served }: { served: number }) => {
  const reduce = useReducedMotion();

  return (
    <MotionFeatures>
      <span
        aria-hidden="true"
        className="relative flex size-22 shrink-0 items-center justify-center"
      >
        <svg
          className="absolute inset-0 size-22 -rotate-90"
          viewBox={`0 0 ${RING * 2} ${RING * 2}`}
        >
          <circle
            className="stroke-muted"
            cx={RING}
            cy={RING}
            fill="none"
            r={RADIUS}
            strokeWidth={STROKE}
          />
          <m.circle
            animate={{ pathLength: Math.max(0.02, served) }}
            className="stroke-destructive"
            cx={RING}
            cy={RING}
            fill="none"
            initial={reduce ? false : { pathLength: 0 }}
            r={RADIUS}
            strokeLinecap="round"
            strokeWidth={STROKE}
            transition={
              reduce
                ? { duration: 0 }
                : { delay: 0.15, duration: 0.9, ease: [0.32, 0.72, 0, 1] }
            }
          />
        </svg>
        <m.span
          animate={{ opacity: 1, scale: 1 }}
          className="bg-destructive/10 flex size-14 items-center justify-center rounded-full"
          initial={reduce ? false : { opacity: 0, scale: 0.9 }}
          transition={{ type: "spring", duration: 0.45, bounce: 0.15 }}
        >
          <LockIcon
            aria-hidden
            className={cn("size-6", FEEDBACK_TONE_TEXT.destructive)}
            weight="duotone"
          />
        </m.span>
      </span>
    </MotionFeatures>
  );
};

const Unit = ({ label, value }: { label: string; value: number }) => (
  <div className="flex min-w-0 flex-col items-center gap-1 sm:min-w-14">
    <SlidingNumber
      className="text-foreground text-3xl font-semibold tracking-tight sm:text-4xl"
      value={value}
    />
    <span className="text-muted-foreground text-xs">{label}</span>
  </div>
);

const Countdown = ({ endsAt }: { endsAt: Date }) => {
  const t = useTranslations("core.moderation.account_status.dialog");
  const now = useNow({ updateInterval: SECOND });
  const queryClient = useQueryClient();
  const left = remainingParts(endsAt, now);
  const ended = left.total === 0;

  // The clock ending the suspension is not an event, so react to it here.
  React.useEffect(() => {
    if (ended) void invalidateSession(queryClient);
  }, [ended, queryClient]);

  return (
    <section
      aria-label={t("time_left")}
      className="flex flex-wrap justify-center gap-4"
    >
      {left.days > 0 ? (
        <Unit label={t("days", { count: left.days })} value={left.days} />
      ) : null}
      <Unit label={t("hours", { count: left.hours })} value={left.hours} />
      <Unit label={t("minutes")} value={left.minutes} />
      <Unit label={t("seconds")} value={left.seconds} />
    </section>
  );
};

const DevSignOut = () => {
  const t = useTranslations("core.moderation.account_status.dialog");
  const tErrors = useTranslations("core.global.errors");
  const signOut = useSignOutAction();
  const [pending, setPending] = React.useState(false);

  return (
    <Button
      className="w-full"
      isLoading={pending}
      onClick={async () => {
        setPending(true);
        try {
          const result = await signOut();
          if (!result.ok) {
            toast.error(tErrors("title"), {
              description: tErrors("internal_server_error"),
            });
          }
        } finally {
          setPending(false);
        }
      }}
      variant="outline"
    >
      <SignOutIcon aria-hidden="true" />
      {t("sign_out")}
    </Button>
  );
};

const Fact = ({ label, value }: { label: string; value: React.ReactNode }) => (
  <div className="flex flex-col gap-0.5">
    <dt className="text-muted-foreground text-xs">{label}</dt>
    <dd className="text-foreground text-sm tabular-nums">{value}</dd>
  </div>
);

const DetailsSkeleton = () => (
  <div aria-hidden="true" className="flex w-full flex-col gap-3">
    <Skeleton className="h-4 w-1/3" />
    <Skeleton className="h-16 w-full" />
  </div>
);

/** The account's own suspension with the warning behind it, and when it all ends. */
const suspensionDetails = (
  account: AccountStatus | null | undefined,
  sessionEndsAt: Date | null,
) => {
  // Its account's own suspension, for the reason and the start. One that comes
  // from a role has neither to show.
  const sanction = account?.sanctions.find(
    item => item.active && item.type === "suspension",
  );
  // The latest end of them all, which is when the account works again.
  const suspension = account?.suspension;

  return {
    endsAt: suspension
      ? suspension.endsAt
        ? new Date(suspension.endsAt)
        : null
      : sessionEndsAt,
    startsAt: sanction ? new Date(sanction.startsAt) : null,
    warning: sanction
      ? account?.warnings.find(item => item.id === sanction.warningId)
      : undefined,
  };
};

const SuspensionReason = ({
  activePoints,
  warning,
}: {
  activePoints: number;
  warning: AccountStatus["warnings"][number];
}) => {
  const t = useTranslations("core.moderation.account_status.dialog");
  const locale = useLocale();
  const reason = warning.reason
    ? resolveReasonText(warning.reason, locale)
    : null;

  return (
    <section aria-labelledby="suspension-why" className="flex flex-col gap-2">
      <h3
        className="text-muted-foreground text-xs font-medium"
        id="suspension-why"
      >
        {t("why")}
      </h3>
      <div className="border-destructive/30 flex flex-col gap-1 border-s-2 ps-3">
        <p className="text-foreground text-sm font-medium text-pretty">
          {reason ?? t("because_unknown")}
          <span className="text-muted-foreground font-normal">
            {" · "}
            {t("points", { count: activePoints })}
          </span>
        </p>
        <WarningMessageContent
          className="text-muted-foreground"
          message={warning.message}
        />
      </div>
    </section>
  );
};

const SuspensionDates = ({
  endsAt,
  startsAt,
}: {
  endsAt: Date | null;
  startsAt: Date | null;
}) => {
  const t = useTranslations("core.moderation.account_status.dialog");
  const format = useFormatter();
  const when = (date: Date) =>
    format.dateTime(date, { dateStyle: "medium", timeStyle: "short" });

  return (
    <dl className="grid grid-cols-2 gap-4 text-start">
      <Fact label={t("started")} value={startsAt ? when(startsAt) : "-"} />
      <Fact label={t("ends")} value={endsAt ? when(endsAt) : t("never")} />
    </dl>
  );
};

export const SuspensionDialogContent = ({
  endsAt: sessionEndsAt,
}: {
  endsAt: Date | null;
}) => {
  const t = useTranslations("core.moderation.account_status.dialog");
  const now = useNow({ updateInterval: 60 * SECOND });
  const status = useQuery(accountStatusQueryOptions());
  const { endsAt, startsAt, warning } = suspensionDetails(
    status.data,
    sessionEndsAt,
  );

  return (
    <Card variant="secondary">
      <CardPanel>
        <div className="flex flex-col gap-5 p-4 sm:p-7">
          <DialogHeader className="items-center gap-3 text-center">
            <ProgressIcon served={servedShare(startsAt, endsAt, now)} />
            <div className="flex flex-col gap-1">
              <DialogTitle className="text-2xl tracking-tight">
                {t("title")}
              </DialogTitle>
              <DialogDescription className="leading-relaxed text-pretty">
                {endsAt ? t("time_left") : t("no_end")}
              </DialogDescription>
            </div>
          </DialogHeader>
          {endsAt ? <Countdown endsAt={endsAt} /> : null}
          {status.isPending ? (
            <div aria-busy="true" className="w-full" role="status">
              <span className="sr-only">{t("loading")}</span>
              <DetailsSkeleton />
            </div>
          ) : status.data && warning ? (
            <SuspensionReason
              activePoints={status.data.activePoints}
              warning={warning}
            />
          ) : null}
        </div>
      </CardPanel>
      <CardFooter className="flex-col flex-nowrap items-stretch gap-3 py-3 text-sm leading-relaxed">
        {status.isPending ? (
          <Skeleton className="h-12 w-full" />
        ) : (
          <SuspensionDates endsAt={endsAt} startsAt={startsAt} />
        )}
        {import.meta.env.DEV ? <DevSignOut /> : null}
      </CardFooter>
    </Card>
  );
};

export default SuspensionDialogContent;

const keepDialogOpen = () => {};

/** A suspended account cannot dismiss this modal or click through it. */
export const SuspensionDialog = ({ endsAt }: { endsAt: Date | null }) => (
  <DialogSurface disablePointerDismissal onOpenChange={keepDialogOpen} open>
    <DialogContent framed>
      <SuspensionDialogContent endsAt={endsAt} />
    </DialogContent>
  </DialogSurface>
);
