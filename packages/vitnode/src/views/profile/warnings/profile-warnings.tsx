import {
  ArrowCounterClockwiseIcon,
  CaretRightIcon,
  ChatTeardropTextIcon,
  ShieldSlashIcon,
  WarningIcon,
} from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import React from "react";
import { useFormatter, useLocale, useNow, useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { FEEDBACK_TONE_TEXT } from "@/components/ui/feedback-tone";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { SlidingNumber } from "@/components/ui/sliding-number";
import { TooltipWithContent } from "@/components/ui/tooltip";
import { useLastPresent } from "@/hooks/use-last-present";
import { WarnDialog } from "@/tanstack/moderation/warn-button";
import { LoadErrorEmpty } from "@/views/error/load-error";
import { ModcpRequestError } from "@/views/moderation/modcp/modcp-query";
import { PersonName } from "@/views/moderation/modcp/report-tone";
import {
  accountStatusQueryOptions,
  memberStandingQueryOptions,
} from "@/views/moderation/warnings/warnings-api";

import type {
  ProfileStanding,
  StandingConfirm,
  StandingEntry,
  StandingSuspension,
  StandingTarget,
  StandingWarning,
} from "./standing";

import {
  activeSanctionOf,
  standingEntries,
  standingFromAccountStatus,
  standingFromModcp,
} from "./standing";
import {
  LiftLabel,
  reasonTextOf,
  RestrictionStatus,
  SuspensionLength,
  SuspensionNode,
  SuspensionTitle,
  WarningNode,
} from "./standing-parts";

const StandingSheetContent = React.lazy(
  async () => await import("./standing-sheet-content"),
);

const StandingConfirmContent = React.lazy(
  async () => await import("./standing-confirm-content"),
);

const VISIBLE_ENTRIES = 3;

const RowAction = ({
  entry,
  onConfirm,
  standing,
}: {
  entry: StandingEntry;
  onConfirm: (confirm: StandingConfirm) => void;
  standing: ProfileStanding;
}) => {
  const t = useTranslations("core.moderation.profile_card");
  const tLift = useTranslations("core.moderation.warn.sanctions.lift_types");
  const tWarn = useTranslations("core.moderation.warn");
  const locale = useLocale();

  if (
    entry.kind === "warning" &&
    standing.can.revoke &&
    entry.warning.status !== "revoked"
  ) {
    const { warning } = entry;

    return (
      <TooltipWithContent text={t("revoke")}>
        <Button
          aria-label={t("revoke_label", {
            reason: reasonTextOf(warning, locale, tWarn("custom_reason")),
          })}
          className="text-muted-foreground"
          onClick={() => {
            onConfirm({ kind: "revoke", warning });
          }}
          size="icon"
          variant="ghost"
        >
          <ArrowCounterClockwiseIcon aria-hidden="true" />
        </Button>
      </TooltipWithContent>
    );
  }

  if (
    entry.kind === "suspension" &&
    standing.can.lift &&
    entry.suspension.active
  ) {
    const { suspension } = entry;

    return (
      <TooltipWithContent text={<LiftLabel type={suspension.type} />}>
        <Button
          aria-label={tLift(`${suspension.type}.button`)}
          className="text-muted-foreground"
          onClick={() => {
            onConfirm({ kind: "lift", suspension });
          }}
          size="icon"
          variant="ghost"
        >
          <ShieldSlashIcon aria-hidden="true" weight="duotone" />
        </Button>
      </TooltipWithContent>
    );
  }

  return null;
};

/** Who issued it, or its points, and when. */
const WarningMeta = ({
  at,
  warning,
}: {
  at: Date;
  warning: StandingWarning;
}) => {
  const tWarn = useTranslations("core.moderation.warn");
  const format = useFormatter();
  const now = useNow({ updateInterval: 60_000 });

  return (
    <>
      <span className="flex min-w-0">
        {warning.issuedBy ? (
          <PersonName person={warning.issuedBy} />
        ) : (
          tWarn("points", { count: warning.points })
        )}
      </span>
      <span aria-hidden="true">·</span>
      <span className="shrink-0">{format.relativeTime(at, now)}</span>
    </>
  );
};

/** How long it lasts, and when it ends or when it started. */
const SuspensionMeta = ({
  at,
  suspension,
}: {
  at: Date;
  suspension: StandingSuspension;
}) => {
  const t = useTranslations("core.moderation.profile_card");
  const format = useFormatter();
  const now = useNow({ updateInterval: 60_000 });
  const { active, endsAt } = suspension;

  return (
    <>
      <span className="flex min-w-0">
        <SuspensionLength suspension={suspension} />
      </span>
      {endsAt === null ? null : <span aria-hidden="true">·</span>}
      <span className="shrink-0">
        {active
          ? endsAt
            ? t("ends", { relative: format.relativeTime(endsAt, now) })
            : null
          : format.relativeTime(at, now)}
      </span>
    </>
  );
};

const WarningSummary = ({
  at,
  warning,
}: {
  at: Date;
  warning: StandingWarning;
}) => {
  const tWarn = useTranslations("core.moderation.warn");
  const tStatus = useTranslations("core.moderation.warn.statuses");
  const locale = useLocale();

  return (
    <>
      <span
        className={cn(
          "line-clamp-2 text-base font-semibold text-pretty",
          warning.status === "revoked"
            ? "text-muted-foreground line-through"
            : "text-foreground",
        )}
      >
        {reasonTextOf(warning, locale, tWarn("custom_reason"))}
      </span>
      <span className="sr-only">
        {`${tWarn("points", { count: warning.points })}, ${tStatus(warning.status)}`}
      </span>
      <span className="text-muted-foreground flex min-w-0 gap-1 text-sm">
        <WarningMeta at={at} warning={warning} />
      </span>
    </>
  );
};

const SuspensionSummary = ({
  at,
  suspension,
}: {
  at: Date;
  suspension: StandingSuspension;
}) => (
  <>
    <span className="text-foreground line-clamp-2 text-base font-semibold text-pretty">
      <SuspensionTitle suspension={suspension} />
    </span>
    <span className="text-muted-foreground flex min-w-0 gap-1 text-sm">
      <SuspensionMeta at={at} suspension={suspension} />
    </span>
  </>
);

const EntryRow = ({
  entry,
  last,
  onConfirm,
  onOpen,
  standing,
}: {
  entry: StandingEntry;
  last: boolean;
  onConfirm: (confirm: StandingConfirm) => void;
  onOpen: (target: StandingTarget) => void;
  standing: ProfileStanding;
}) => (
  <li className="flex gap-4">
    <span aria-hidden="true" className="flex flex-col items-center gap-1">
      {entry.kind === "warning" ? (
        <WarningNode warning={entry.warning} />
      ) : (
        <SuspensionNode active={entry.suspension.active} />
      )}
      {last ? null : <span className="bg-border min-h-3 w-px flex-1" />}
    </span>
    <div
      className={cn(
        "flex min-w-0 flex-1 items-start gap-2",
        last ? null : "pb-5",
      )}
    >
      <button
        aria-haspopup="dialog"
        className="hover:bg-muted/60 active:bg-muted focus-visible:ring-ring/50 -mx-2 -my-1 flex min-w-0 flex-1 cursor-pointer flex-col gap-0.5 rounded-lg px-2 py-1 text-start transition-colors duration-150 outline-none focus-visible:ring-3"
        onClick={() => {
          onOpen(
            entry.kind === "warning"
              ? { id: entry.warning.id, kind: "warning" }
              : { id: entry.suspension.id, kind: "suspension" },
          );
        }}
        type="button"
      >
        {entry.kind === "warning" ? (
          <WarningSummary at={entry.at} warning={entry.warning} />
        ) : (
          <SuspensionSummary at={entry.at} suspension={entry.suspension} />
        )}
      </button>
      <RowAction entry={entry} onConfirm={onConfirm} standing={standing} />
    </div>
  </li>
);

const StatusLine = ({ standing }: { standing: ProfileStanding }) => {
  const t = useTranslations("core.moderation.profile_card");
  const tTypes = useTranslations("core.moderation.warn.sanctions.types");
  const restriction = standing.restrictions.at(0);

  if (!restriction) {
    return (
      <p className="text-muted-foreground text-sm leading-relaxed">
        {t("no_restrictions")}
      </p>
    );
  }

  return (
    <p
      className={cn(
        "text-sm leading-relaxed font-medium text-pretty",
        FEEDBACK_TONE_TEXT.destructive,
      )}
    >
      <RestrictionStatus restriction={restriction} />
      {restriction.fromRole ? (
        <span className="text-muted-foreground block font-normal">
          {t("from_role", { type: tTypes(restriction.type) })}
        </span>
      ) : null}
    </p>
  );
};

/** The points badge, which with `StatusLine` beside it reads as one heading. */
const StandingPoints = ({
  standing: { activePoints, restrictions },
  titleId,
}: {
  standing: ProfileStanding;
  titleId: string;
}) => {
  const t = useTranslations("core.moderation.profile_card");

  return (
    <h2
      className="text-foreground contents text-sm leading-5 font-semibold text-balance tabular-nums"
      id={titleId}
    >
      {t.rich("points_animated", {
        count: activePoints,
        n: () => (
          <span
            className={cn(
              "row-span-2 flex h-10 min-w-10 items-center justify-center rounded-lg px-2 text-lg",
              restrictions.length > 0
                ? ["bg-destructive/15", FEEDBACK_TONE_TEXT.destructive]
                : activePoints > 0
                  ? ["bg-warn/15", FEEDBACK_TONE_TEXT.warning]
                  : "bg-muted text-muted-foreground",
            )}
          >
            <SlidingNumber value={activePoints} />
          </span>
        ),
      })}
    </h2>
  );
};

const StandingActions = ({
  onConfirm,
  onWarn,
  standing,
}: {
  onConfirm: (confirm: StandingConfirm) => void;
  onWarn: () => void;
  standing: ProfileStanding;
}) => {
  const t = useTranslations("core.moderation.profile_card");
  const suspension = standing.can.lift ? activeSanctionOf(standing) : undefined;

  if (!suspension && !standing.can.warn) return null;

  return (
    <div className="flex flex-wrap gap-2">
      {suspension ? (
        <Button
          className="flex-1"
          onClick={() => {
            onConfirm({ kind: "lift", suspension });
          }}
          variant="outline"
        >
          <ShieldSlashIcon aria-hidden="true" weight="duotone" />
          <LiftLabel type={suspension.type} />
        </Button>
      ) : null}
      {standing.can.warn ? (
        <Button className="flex-1" onClick={onWarn} variant="secondary">
          <WarningIcon aria-hidden="true" weight="duotone" />
          {t("warn")}
        </Button>
      ) : null}
    </div>
  );
};

/** The newest warnings and sanctions, and how many this viewer can't see. */
const StandingHistory = ({
  entries,
  onConfirm,
  onOpen,
  standing,
}: {
  entries: StandingEntry[];
  onConfirm: (confirm: StandingConfirm) => void;
  onOpen: (target: StandingTarget) => void;
  standing: ProfileStanding;
}) => {
  const t = useTranslations("core.moderation.profile_card");
  const visible = entries.slice(0, VISIBLE_ENTRIES);

  if (visible.length === 0 && standing.hiddenWarnings === 0) return null;

  return (
    <div className="border-t p-4">
      {visible.length > 0 ? (
        <ol aria-label={t("history")} className="flex flex-col">
          {visible.map((entry, index) => (
            <EntryRow
              entry={entry}
              key={
                entry.kind === "warning"
                  ? `w-${entry.warning.id}`
                  : `s-${entry.suspension.id}`
              }
              last={index === visible.length - 1}
              onConfirm={onConfirm}
              onOpen={onOpen}
              standing={standing}
            />
          ))}
        </ol>
      ) : null}
      {standing.hiddenWarnings > 0 ? (
        <p className="text-muted-foreground pt-4 text-xs leading-relaxed text-pretty">
          {t("hidden", { count: standing.hiddenWarnings })}
        </p>
      ) : null}
    </div>
  );
};

const StandingSheet = ({
  onConfirm,
  onTargetChange,
  standing,
  target,
}: {
  onConfirm: (confirm: StandingConfirm) => void;
  onTargetChange: (target: StandingTarget) => void;
  standing: ProfileStanding;
  target: StandingTarget;
}) => {
  const shownTarget = useLastPresent(target);

  return (
    <Sheet
      onOpenChange={open => {
        if (!open) onTargetChange(null);
      }}
      open={target !== null}
    >
      <SheetContent
        className="gap-0 data-[side=left]:w-full data-[side=left]:sm:max-w-md"
        side="left"
      >
        {shownTarget ? (
          <React.Suspense
            fallback={
              <div aria-busy="true" className="flex flex-col gap-4 p-6">
                <Skeleton className="size-12 rounded-full" />
                <Skeleton className="h-6 w-3/4" />
                <Skeleton className="h-24 w-full" />
                <Skeleton className="h-16 w-full" />
              </div>
            }
          >
            <StandingSheetContent
              onConfirm={onConfirm}
              onSelect={onTargetChange}
              standing={standing}
              target={shownTarget}
            />
          </React.Suspense>
        ) : null}
      </SheetContent>
    </Sheet>
  );
};

const StandingConfirmDialog = ({
  confirm,
  onClose,
}: {
  confirm: StandingConfirm;
  onClose: () => void;
}) => {
  const shownConfirm = useLastPresent(confirm);

  return (
    <Dialog
      onOpenChange={open => {
        if (!open) onClose();
      }}
      open={confirm !== null}
    >
      <DialogContent className="sm:max-w-md">
        {shownConfirm ? (
          <React.Suspense
            fallback={
              <div aria-busy="true" className="flex flex-col gap-4">
                <Skeleton className="h-6 w-1/2" />
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-20 w-full" />
              </div>
            }
          >
            <StandingConfirmContent
              confirm={shownConfirm}
              key={
                shownConfirm.kind === "revoke"
                  ? `w-${shownConfirm.warning.id}`
                  : `s-${shownConfirm.suspension.id}`
              }
              onClose={onClose}
            />
          </React.Suspense>
        ) : null}
      </DialogContent>
    </Dialog>
  );
};

const StandingCard = ({
  standing,
  userId,
}: {
  standing: ProfileStanding;
  userId: number;
}) => {
  const t = useTranslations("core.moderation.profile_card");
  const titleId = React.useId();
  const [target, setTarget] = React.useState<StandingTarget>(null);
  const [confirm, setConfirm] = React.useState<StandingConfirm>(null);
  const [warning, setWarning] = React.useState(false);
  const entries = standingEntries(standing);

  return (
    <section
      aria-labelledby={titleId}
      className="bg-card text-card-foreground flex flex-col rounded-xl border"
    >
      <div className="flex flex-col gap-3 p-3.5">
        <div className="grid grid-cols-[auto_1fr] items-center gap-x-3">
          <StandingPoints standing={standing} titleId={titleId} />
          <StatusLine standing={standing} />
        </div>
        <StandingActions
          onConfirm={setConfirm}
          onWarn={() => {
            setWarning(true);
          }}
          standing={standing}
        />
      </div>

      <StandingHistory
        entries={entries}
        onConfirm={setConfirm}
        onOpen={setTarget}
        standing={standing}
      />

      {entries.length > 0 ? (
        <div className="flex justify-end border-t px-2 py-1.5">
          <Link
            className="text-foreground focus-visible:ring-ring/50 inline-flex min-h-9 items-center gap-1 rounded-md px-2 text-sm font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-3 pointer-coarse:min-h-11"
            to={standing.seeAllHref}
          >
            {t("see_all")}
            <SlidingNumber
              className="text-muted-foreground"
              value={entries.length}
            />
            <CaretRightIcon
              aria-hidden="true"
              className="size-4 rtl:-scale-x-100"
            />
          </Link>
        </div>
      ) : null}

      <StandingSheet
        onConfirm={setConfirm}
        onTargetChange={setTarget}
        standing={standing}
        target={target}
      />

      <StandingConfirmDialog
        confirm={confirm}
        onClose={() => {
          setConfirm(null);
        }}
      />

      {standing.can.warn ? (
        <WarnDialog onOpenChange={setWarning} open={warning} userId={userId} />
      ) : null}
    </section>
  );
};

/**
 * Shaped like a clean standing - the common case - so the card below doesn't
 * jump when it loads: points badge, status line and, for staff, the warn button.
 */
export const ProfileWarningsSkeleton = ({
  label,
  withAction,
}: {
  label?: string;
  withAction: boolean;
}) => (
  <div
    aria-busy="true"
    className="bg-card text-card-foreground flex flex-col rounded-xl border"
  >
    {label ? (
      <span className="sr-only" role="status">
        {label}
      </span>
    ) : null}
    <div className="flex flex-col gap-3 p-3.5">
      <div className="grid h-10.75 grid-cols-[auto_1fr] items-center gap-x-3">
        <Skeleton className="row-span-2 size-10 rounded-lg" />
        <Skeleton className="h-4 w-28" />
        <Skeleton className="h-4 w-32" />
      </div>
      {withAction ? <Skeleton className="h-10 w-full" /> : null}
    </div>
  </div>
);

const forbidden = (error: unknown) =>
  error instanceof ModcpRequestError &&
  (error.status === 401 || error.status === 403);

export const ProfileWarnings = ({
  isOwner,
  userId,
}: {
  isOwner: boolean;
  userId: number;
}) => {
  const t = useTranslations("core.moderation.profile_card");
  const own = useQuery({ ...accountStatusQueryOptions(), enabled: isOwner });
  const staff = useQuery({
    ...memberStandingQueryOptions(userId),
    enabled: !isOwner,
  });
  const query = isOwner ? own : staff;

  if (query.isPending) {
    return (
      <ProfileWarningsSkeleton label={t("loading")} withAction={!isOwner} />
    );
  }

  if (query.isError) {
    if (forbidden(query.error)) return null;

    return (
      <LoadErrorEmpty
        className="border"
        description={t("load_error.desc")}
        icon={<ChatTeardropTextIcon aria-hidden="true" weight="duotone" />}
        retry={{
          isLoading: query.isFetching,
          label: t("retry"),
          onClick: () => void query.refetch(),
        }}
        title={t("load_error.title")}
      />
    );
  }

  const standing = isOwner
    ? own.data
      ? standingFromAccountStatus(own.data)
      : null
    : staff.data
      ? standingFromModcp(staff.data)
      : null;

  if (!standing) return null;

  return <StandingCard standing={standing} userId={userId} />;
};
