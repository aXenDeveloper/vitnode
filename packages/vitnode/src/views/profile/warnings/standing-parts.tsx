import type { SanctionType } from "@vitnode/api/lib/moderation/warnings";

import { ShieldSlashIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import { useFormatter, useNow, useTranslations } from "use-intl";

import { FEEDBACK_TONE_TEXT } from "@/components/ui/feedback-tone";
import { resolveReasonText } from "@/views/moderation/report-reasons-query";
import { WarningDuration } from "@/views/moderation/warnings/warning-format";

import type {
  StandingRestriction,
  StandingSuspension,
  StandingWarning,
} from "./standing";

import { suspensionHours } from "./standing";

type NodeSize = "lg" | "md" | "sm";

const NODE_SIZE: Record<NodeSize, string> = {
  lg: "size-12 text-lg",
  md: "size-10 text-base",
  sm: "size-8 text-sm",
};

const ICON_SIZE: Record<NodeSize, string> = {
  lg: "size-6",
  md: "size-5",
  sm: "size-4",
};

export const WarningNode = ({
  size = "md",
  warning,
}: {
  size?: NodeSize;
  warning: Pick<StandingWarning, "points" | "status">;
}) => (
  <span
    aria-hidden="true"
    className={cn(
      "flex shrink-0 items-center justify-center rounded-full font-semibold tabular-nums",
      NODE_SIZE[size],
      warning.status === "active" && ["bg-warn/15", FEEDBACK_TONE_TEXT.warning],
      warning.status === "expired" && "bg-muted text-muted-foreground",
      warning.status === "revoked" &&
        "border-muted-foreground/50 text-muted-foreground border border-dashed line-through",
    )}
  >
    {warning.points}
  </span>
);

export const SuspensionNode = ({
  active,
  size = "md",
}: {
  active: boolean;
  size?: NodeSize;
}) => (
  <span
    aria-hidden="true"
    className={cn(
      "flex shrink-0 items-center justify-center rounded-full",
      NODE_SIZE[size],
      active
        ? ["bg-destructive/15", FEEDBACK_TONE_TEXT.destructive]
        : "bg-muted text-muted-foreground",
    )}
  >
    <ShieldSlashIcon aria-hidden className={ICON_SIZE[size]} weight="duotone" />
  </span>
);

export const reasonTextOf = (
  warning: Pick<StandingWarning, "reason">,
  locale: string,
  fallback: string,
) => (warning.reason ? resolveReasonText(warning.reason, locale) : fallback);

export const SuspensionTitle = ({
  suspension,
}: {
  suspension: StandingSuspension;
}) => {
  const t = useTranslations("core.moderation.warn.sanctions");
  if (suspension.type !== "suspension") {
    return <>{t(`types.${suspension.type}`)}</>;
  }

  return <>{suspension.endsAt ? t("temporary") : t("indefinite")}</>;
};

/** The name of lifting a sanction of this type, for a button. */
export const LiftLabel = ({ type }: { type: SanctionType }) => {
  const t = useTranslations("core.moderation.warn.sanctions.lift_types");

  return <>{t(`${type}.button`)}</>;
};

export const SuspensionLength = ({
  suspension,
}: {
  suspension: StandingSuspension;
}) => {
  const hours = suspensionHours(suspension);
  if (hours === null) return null;

  return <WarningDuration hours={hours} />;
};

/** What a restriction stops now and until when. */
export const RestrictionStatus = ({
  restriction: { endsAt, type },
}: {
  restriction: Pick<StandingRestriction, "endsAt" | "type">;
}) => {
  const t = useTranslations("core.moderation.profile_card");
  const format = useFormatter();
  const now = useNow({ updateInterval: 60_000 });
  const relative = endsAt ? format.relativeTime(endsAt, now) : null;

  if (type === "suspension") {
    return relative
      ? t("suspended_until", { relative })
      : t("suspended_indefinitely");
  }

  return relative
    ? t(`restricted_until.${type}`, { relative })
    : t(`restricted_indefinitely.${type}`);
};
