import {
  ArrowCounterClockwiseIcon,
  ArrowSquareOutIcon,
  ArrowUUpLeftIcon,
  CaretRightIcon,
  FlagIcon,
  LockIcon,
  ShieldSlashIcon,
} from "@phosphor-icons/react/ssr";
import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import React from "react";
import { useFormatter, useLocale, useNow, useTranslations } from "use-intl";

import { DateFormat } from "@/components/date-format";
import { Button } from "@/components/ui/button";
import { FEEDBACK_TONE_TEXT } from "@/components/ui/feedback-tone";
import { Progress } from "@/components/ui/progress";
import {
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Person, PersonName } from "@/views/moderation/modcp/report-tone";
import { SuspensionStatusBadge } from "@/views/moderation/warnings/suspension-status-badge";
import { WarningStatusBadge } from "@/views/moderation/warnings/warning-format";
import {
  WarningMessageContent,
  WarningNoteContent,
} from "@/views/moderation/warnings/warning-message";

import type {
  ProfileStanding,
  StandingConfirm,
  StandingSuspension,
  StandingTarget,
  StandingWarning,
} from "./standing";

import { elapsedShare } from "./standing";
import {
  LiftLabel,
  reasonTextOf,
  RestrictionStatus,
  SuspensionLength,
  SuspensionNode,
  SuspensionTitle,
  WarningNode,
} from "./standing-parts";

const Section = ({
  children,
  title,
}: {
  children: React.ReactNode;
  title: string;
}) => {
  const id = React.useId();

  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <h3 className="text-muted-foreground text-xs font-medium" id={id}>
        {title}
      </h3>
      {children}
    </section>
  );
};

const Fact = ({
  children,
  label,
}: {
  children: React.ReactNode;
  label: string;
}) => (
  <div className="flex min-w-0 flex-col gap-0.5">
    <dt className="text-muted-foreground text-xs">{label}</dt>
    <dd className="text-foreground text-sm leading-relaxed wrap-break-word">
      {children}
    </dd>
  </div>
);

const LinkedCard = ({
  children,
  icon,
  meta,
  onClick,
}: {
  children: React.ReactNode;
  icon: React.ReactNode;
  meta: React.ReactNode;
  onClick: () => void;
}) => (
  <button
    className="bg-muted/50 hover:bg-muted focus-visible:ring-ring/50 flex w-full cursor-pointer items-center gap-3 rounded-lg p-3 text-start transition-colors duration-150 outline-none focus-visible:ring-3"
    onClick={onClick}
    type="button"
  >
    {icon}
    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
      <span className="text-foreground line-clamp-2 text-sm font-medium text-pretty">
        {children}
      </span>
      <span className="text-muted-foreground text-xs">{meta}</span>
    </span>
    <CaretRightIcon
      aria-hidden="true"
      className="text-muted-foreground size-4 shrink-0 rtl:-scale-x-100"
    />
  </button>
);

const WarningFacts = ({ warning }: { warning: StandingWarning }) => {
  const t = useTranslations("core.moderation.profile_card.sheet");
  const tList = useTranslations("core.moderation.warn.list");
  const tWarn = useTranslations("core.moderation.warn");
  const { expiresAt, issuedBy } = warning;

  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
      <Fact label={t("points")}>
        <span className="tabular-nums">{warning.points}</span>
        {warning.status === "active" ? null : (
          <span className="text-muted-foreground">
            {" · "}
            {t("not_counting")}
          </span>
        )}
      </Fact>
      {issuedBy === undefined ? null : (
        <Fact label={tList("issued_by")}>
          {issuedBy ? <Person link person={issuedBy} /> : tWarn("deleted_user")}
        </Fact>
      )}
      <Fact label={t("issued")}>
        <DateFormat date={warning.issuedAt} showFullDate />
      </Fact>
      <Fact label={warning.status === "expired" ? t("expired") : t("expires")}>
        {expiresAt ? <DateFormat date={expiresAt} showFullDate /> : t("never")}
      </Fact>
    </dl>
  );
};

/** How long the warning's points still count. */
const WarningCountdown = ({
  expiresAt,
  issuedAt,
}: {
  expiresAt: Date;
  issuedAt: Date;
}) => {
  const t = useTranslations("core.moderation.profile_card.sheet");
  const format = useFormatter();
  const now = useNow({ updateInterval: 60_000 });
  const label = t("stops_counting", {
    relative: format.relativeTime(expiresAt, now),
  });

  return (
    <Progress
      aria-label={label}
      indicatorClassName="bg-warn"
      value={(1 - elapsedShare(issuedAt, expiresAt)) * 100}
    >
      <span className="text-muted-foreground order-last text-xs">{label}</span>
    </Progress>
  );
};

const WarnedContent = ({
  content,
}: {
  content: NonNullable<StandingWarning["content"]>;
}) => {
  const tList = useTranslations("core.moderation.warn.list");
  const title = content.title ?? tList("untitled");

  return (
    <Section title={tList("content")}>
      {content.url ? (
        <a
          className="text-primary inline-flex items-start gap-1.5 text-sm leading-relaxed underline-offset-4 hover:underline"
          href={content.url}
        >
          <span className="text-pretty">{title}</span>
          <ArrowSquareOutIcon
            aria-hidden="true"
            className="mt-1 size-3.5 shrink-0"
          />
        </a>
      ) : (
        <p className="text-foreground text-sm leading-relaxed text-pretty">
          {title}
        </p>
      )}
    </Section>
  );
};

const WarningReport = ({ reportId }: { reportId: number }) => {
  const tList = useTranslations("core.moderation.warn.list");

  return (
    <Section title={tList("report")}>
      <Link
        className="text-primary inline-flex items-center gap-1.5 text-sm underline-offset-4 hover:underline"
        to={`/modcp/reports/${reportId}`}
      >
        <FlagIcon aria-hidden="true" className="size-3.5" weight="duotone" />
        {tList("report_link", { id: reportId })}
      </Link>
    </Section>
  );
};

/** What only staff see: the private note and why the usual points were changed. */
const WarningStaffNotes = ({
  warning: { overrideNote, staffNote },
}: {
  warning: Pick<StandingWarning, "overrideNote" | "staffNote">;
}) => {
  const t = useTranslations("core.moderation.profile_card.sheet");
  const tList = useTranslations("core.moderation.warn.list");
  if (!staffNote && !overrideNote) return null;

  return (
    <Section title={t("staff_note")}>
      <div className="bg-muted/60 flex flex-col gap-2 rounded-lg p-3">
        <p className="text-muted-foreground flex items-center gap-1.5 text-xs font-medium">
          <LockIcon aria-hidden="true" className="size-3.5" weight="duotone" />
          {t("staff_only")}
        </p>
        {staffNote ? (
          <WarningNoteContent className="text-foreground" note={staffNote} />
        ) : null}
        {overrideNote ? (
          <div className="flex flex-col gap-0.5">
            <p className="text-muted-foreground text-xs">
              {tList("override_note")}
            </p>
            <p className="text-foreground text-sm leading-relaxed whitespace-pre-wrap">
              {overrideNote}
            </p>
          </div>
        ) : null}
      </div>
    </Section>
  );
};

const WarningRevocation = ({
  revokedAt,
  warning: { revokedBy, revokeReason },
}: {
  revokedAt: Date;
  warning: Pick<StandingWarning, "revokedBy" | "revokeReason">;
}) => {
  const t = useTranslations("core.moderation.profile_card.sheet");
  const tList = useTranslations("core.moderation.warn.list");
  const tWarn = useTranslations("core.moderation.warn");

  return (
    <Section title={t("revoked")}>
      <div className="text-foreground flex items-start gap-2 text-sm leading-relaxed text-pretty">
        <ArrowUUpLeftIcon
          aria-hidden="true"
          className="text-muted-foreground mt-0.5 size-4 shrink-0"
        />
        <p>
          {tList.rich("revoked", {
            by: () =>
              revokedBy ? (
                <PersonName link person={revokedBy} />
              ) : (
                tWarn("deleted_user")
              ),
            date: () => <DateFormat date={revokedAt} />,
          })}
          {revokeReason ? ` ${revokeReason}` : null}
        </p>
      </div>
    </Section>
  );
};

const WarningBody = ({
  onSelect,
  standing,
  warning,
}: {
  onSelect: (target: StandingTarget) => void;
  standing: ProfileStanding;
  warning: StandingWarning;
}) => {
  const t = useTranslations("core.moderation.profile_card.sheet");
  const caused = standing.suspensions.find(
    suspension => suspension.warningId === warning.id,
  );

  return (
    <>
      <Section title={standing.own ? t("message_own") : t("message")}>
        <blockquote className="border-warn/40 border-s-2 ps-3">
          <WarningMessageContent
            className="text-foreground"
            message={warning.message}
          />
        </blockquote>
      </Section>

      <WarningFacts warning={warning} />

      {warning.status === "active" && warning.expiresAt ? (
        <WarningCountdown
          expiresAt={warning.expiresAt}
          issuedAt={warning.issuedAt}
        />
      ) : null}

      {warning.content ? <WarnedContent content={warning.content} /> : null}
      {warning.reportId ? <WarningReport reportId={warning.reportId} /> : null}
      <WarningStaffNotes warning={warning} />

      {caused ? (
        <Section title={t("led_to")}>
          <LinkedCard
            icon={<SuspensionNode active={caused.active} size="sm" />}
            meta={<SuspensionLength suspension={caused} />}
            onClick={() => {
              onSelect({ id: caused.id, kind: "suspension" });
            }}
          >
            <SuspensionTitle suspension={caused} />
          </LinkedCard>
        </Section>
      ) : null}

      {warning.revokedAt ? (
        <WarningRevocation revokedAt={warning.revokedAt} warning={warning} />
      ) : null}
    </>
  );
};

/** What restricts the member now, and how much of it they have served. */
const SuspensionProgress = ({
  suspension,
}: {
  suspension: StandingSuspension;
}) => {
  const t = useTranslations("core.moderation.profile_card.sheet");
  // Re-render each minute, so the served share keeps moving.
  useNow({ updateInterval: 60_000 });
  const served = suspension.endsAt
    ? elapsedShare(suspension.startsAt, suspension.endsAt)
    : null;

  return (
    <div className="bg-destructive/10 flex flex-col gap-3 rounded-lg p-3">
      <p
        className={cn("text-sm font-semibold", FEEDBACK_TONE_TEXT.destructive)}
      >
        <RestrictionStatus restriction={suspension} />
      </p>
      {served === null ? (
        <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
          {t(suspension.type === "suspension" ? "no_end_desc" : "no_end_other")}
        </p>
      ) : (
        <Progress
          aria-label={t("time_served")}
          indicatorClassName="bg-destructive"
          value={served * 100}
        >
          <span className="text-muted-foreground order-last text-xs tabular-nums">
            {t("served", { percent: Math.round(served * 100) })}
          </span>
        </Progress>
      )}
    </div>
  );
};

const SuspensionEnd = ({
  suspension: { active, endsAt, lifted, liftedAt },
}: {
  suspension: StandingSuspension;
}) => {
  const t = useTranslations("core.moderation.profile_card.sheet");
  const tSanctions = useTranslations("core.moderation.warn.sanctions");
  const label = active
    ? tSanctions("ends")
    : lifted
      ? tSanctions("lifted")
      : t("ended");
  const end = lifted && liftedAt ? liftedAt : endsAt;

  return (
    <Fact label={label}>
      {end ? <DateFormat date={end} showFullDate /> : t("never")}
    </Fact>
  );
};

const SuspensionFacts = ({
  suspension,
}: {
  suspension: StandingSuspension;
}) => {
  const t = useTranslations("core.moderation.profile_card.sheet");
  const tSanctions = useTranslations("core.moderation.warn.sanctions");
  const { source, thresholdPoints } = suspension;

  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
      <Fact label={t("started")}>
        <DateFormat date={suspension.startsAt} showFullDate />
      </Fact>
      <SuspensionEnd suspension={suspension} />
      {source ? (
        <div className="col-span-2">
          <Fact label={t("why")}>
            {source === "threshold" && thresholdPoints !== null
              ? tSanctions("from_threshold", { points: thresholdPoints })
              : tSanctions("manual")}
          </Fact>
        </div>
      ) : null}
    </dl>
  );
};

/** What the member can't do meanwhile, in words for them or for staff. */
const SuspensionEffect = ({
  own,
  type,
}: {
  own: boolean;
  type: StandingSuspension["type"];
}) => {
  const t = useTranslations("core.moderation.profile_card.sheet");
  const tSanctions = useTranslations("core.moderation.warn.sanctions");
  const tStatus = useTranslations("core.moderation.account_status");

  return (
    <Section title={t("blocks")}>
      <p className="text-foreground text-sm leading-relaxed text-pretty">
        {type === "suspension"
          ? own
            ? tStatus("suspended_restrictions")
            : t("blocks_desc")
          : own
            ? tStatus(`restricted.${type}.effect`)
            : tSanctions(`effects.${type}`)}
      </p>
    </Section>
  );
};

const SuspensionCause = ({
  cause,
  onSelect,
}: {
  cause: StandingWarning;
  onSelect: (target: StandingTarget) => void;
}) => {
  const t = useTranslations("core.moderation.profile_card.sheet");
  const tWarn = useTranslations("core.moderation.warn");
  const format = useFormatter();
  const now = useNow({ updateInterval: 60_000 });
  const locale = useLocale();

  return (
    <Section title={t("caused_by")}>
      <LinkedCard
        icon={<WarningNode size="sm" warning={cause} />}
        meta={
          <>
            {cause.issuedBy ? (
              <>
                <PersonName person={cause.issuedBy} />
                {" · "}
              </>
            ) : null}
            {format.relativeTime(cause.issuedAt, now)}
          </>
        }
        onClick={() => {
          onSelect({ id: cause.id, kind: "warning" });
        }}
      >
        {reasonTextOf(cause, locale, tWarn("custom_reason"))}
      </LinkedCard>
    </Section>
  );
};

/** Who lifted it, when and why. Left out where the viewer may not know who. */
const SuspensionLift = ({
  suspension: { lifted, liftedAt, liftedBy, liftReason },
}: {
  suspension: StandingSuspension;
}) => {
  const tSanctions = useTranslations("core.moderation.warn.sanctions");
  const tList = useTranslations("core.moderation.warn.list");
  const tWarn = useTranslations("core.moderation.warn");
  if (!lifted || !liftedAt || liftedBy === undefined) return null;

  return (
    <Section title={tSanctions("lifted")}>
      <p className="text-foreground text-sm leading-relaxed text-pretty">
        {tList.rich("lifted", {
          by: () =>
            liftedBy ? (
              <PersonName link person={liftedBy} />
            ) : (
              tWarn("deleted_user")
            ),
          date: () => <DateFormat date={liftedAt} />,
        })}
        {liftReason ? ` ${liftReason}` : null}
      </p>
    </Section>
  );
};

const SuspensionBody = ({
  onSelect,
  standing,
  suspension,
}: {
  onSelect: (target: StandingTarget) => void;
  standing: ProfileStanding;
  suspension: StandingSuspension;
}) => {
  const cause = standing.warnings.find(
    warning => warning.id === suspension.warningId,
  );

  return (
    <>
      {suspension.active ? (
        <SuspensionProgress suspension={suspension} />
      ) : null}
      <SuspensionFacts suspension={suspension} />
      {suspension.active ? (
        <SuspensionEffect own={standing.own} type={suspension.type} />
      ) : null}
      {cause ? <SuspensionCause cause={cause} onSelect={onSelect} /> : null}
      <SuspensionLift suspension={suspension} />
    </>
  );
};

type SheetItem =
  | { kind: "suspension"; suspension: StandingSuspension }
  | { kind: "warning"; warning: StandingWarning };

const itemOf = (
  standing: ProfileStanding,
  target: NonNullable<StandingTarget>,
): null | SheetItem => {
  if (target.kind === "warning") {
    const warning = standing.warnings.find(item => item.id === target.id);

    return warning ? { kind: "warning", warning } : null;
  }
  const suspension = standing.suspensions.find(item => item.id === target.id);

  return suspension ? { kind: "suspension", suspension } : null;
};

const ItemTitle = ({ item }: { item: SheetItem }) => {
  const tWarn = useTranslations("core.moderation.warn");
  const locale = useLocale();

  return item.kind === "warning" ? (
    reasonTextOf(item.warning, locale, tWarn("custom_reason"))
  ) : (
    <SuspensionTitle suspension={item.suspension} />
  );
};

const ItemDescription = ({ item }: { item: SheetItem }) => {
  const tSheet = useTranslations("core.moderation.profile_card.sheet");
  const tWarn = useTranslations("core.moderation.warn");
  const format = useFormatter();
  const now = useNow({ updateInterval: 60_000 });

  if (item.kind === "warning") {
    return tSheet("warning_desc", {
      relative: format.relativeTime(item.warning.issuedAt, now),
    });
  }
  const { startsAt, type } = item.suspension;
  const relative = format.relativeTime(startsAt, now);

  return type === "suspension"
    ? tSheet("suspension_desc", { relative })
    : tSheet("restriction_desc", {
        relative,
        type: tWarn(`sanctions.types.${type}`),
      });
};

const RevokeFooter = ({
  onConfirm,
  warning,
}: {
  onConfirm: (confirm: StandingConfirm) => void;
  warning: StandingWarning;
}) => {
  const t = useTranslations("core.moderation.profile_card");

  return (
    <SheetFooter className="border-t p-6">
      <Button
        onClick={() => {
          onConfirm({ kind: "revoke", warning });
        }}
        variant="outline"
      >
        <ArrowCounterClockwiseIcon aria-hidden="true" />
        {t("revoke")}
      </Button>
    </SheetFooter>
  );
};

const LiftFooter = ({
  onConfirm,
  suspension,
}: {
  onConfirm: (confirm: StandingConfirm) => void;
  suspension: StandingSuspension;
}) => (
  <SheetFooter className="border-t p-6">
    <Button
      onClick={() => {
        onConfirm({ kind: "lift", suspension });
      }}
      variant="outline"
    >
      <ShieldSlashIcon aria-hidden="true" weight="duotone" />
      <LiftLabel type={suspension.type} />
    </Button>
  </SheetFooter>
);

const ItemFooter = ({
  can,
  item,
  onConfirm,
}: {
  can: ProfileStanding["can"];
  item: SheetItem;
  onConfirm: (confirm: StandingConfirm) => void;
}) => {
  if (item.kind === "warning") {
    return can.revoke && item.warning.status !== "revoked" ? (
      <RevokeFooter onConfirm={onConfirm} warning={item.warning} />
    ) : null;
  }

  return can.lift && item.suspension.active ? (
    <LiftFooter onConfirm={onConfirm} suspension={item.suspension} />
  ) : null;
};

// The sheet stays mounted when a linked card swaps the warning for the
// suspension it led to, or back, so only what differs is replaced.
const StandingSheetContent = ({
  onConfirm,
  onSelect,
  standing,
  target,
}: {
  onConfirm: (confirm: StandingConfirm) => void;
  onSelect: (target: StandingTarget) => void;
  standing: ProfileStanding;
  target: NonNullable<StandingTarget>;
}) => {
  const item = itemOf(standing, target);
  if (!item) return null;

  return (
    <>
      <SheetHeader className="flex-row items-start gap-4 border-b p-6 pe-14">
        {item.kind === "warning" ? (
          <WarningNode size="lg" warning={item.warning} />
        ) : (
          <SuspensionNode active={item.suspension.active} size="lg" />
        )}
        <div className="flex min-w-0 flex-col items-start gap-1.5">
          {item.kind === "warning" ? (
            <WarningStatusBadge status={item.warning.status} />
          ) : (
            <SuspensionStatusBadge suspension={item.suspension} />
          )}
          <SheetTitle
            className={cn(
              "text-lg text-pretty",
              item.kind === "warning" &&
                item.warning.status === "revoked" &&
                "text-muted-foreground line-through",
            )}
          >
            <ItemTitle item={item} />
          </SheetTitle>
          <SheetDescription>
            <ItemDescription item={item} />
          </SheetDescription>
        </div>
      </SheetHeader>

      <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto overscroll-contain p-6">
        {item.kind === "warning" ? (
          <WarningBody
            onSelect={onSelect}
            standing={standing}
            warning={item.warning}
          />
        ) : (
          <SuspensionBody
            onSelect={onSelect}
            standing={standing}
            suspension={item.suspension}
          />
        )}
      </div>

      <ItemFooter can={standing.can} item={item} onConfirm={onConfirm} />
    </>
  );
};

export default StandingSheetContent;
