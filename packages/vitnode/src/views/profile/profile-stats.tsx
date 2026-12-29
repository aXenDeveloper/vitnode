import type { Icon as PhosphorIcon } from "@phosphor-icons/react";

import { HeartIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import { useLocale, useTranslations } from "use-intl";

import { FEEDBACK_TONE_TEXT } from "@/components/ui/feedback-tone";
import { SlidingNumber } from "@/components/ui/sliding-number";
import { countFormatter } from "@/components/ui/sliding-number-utils";
import { TooltipWithContent } from "@/components/ui/tooltip";

const statToneOf = (value: React.ReactNode, signed: boolean): string => {
  if (!signed || typeof value !== "number") return "text-foreground";
  if (value > 0) return FEEDBACK_TONE_TEXT.success;
  if (value < 0) return FEEDBACK_TONE_TEXT.destructive;

  return "text-muted-foreground";
};

/** The visible value. `full` is the whole count behind a compact one. */
const StatValue = ({
  children,
  full,
  options,
}: {
  children: React.ReactNode;
  full: string | undefined;
  options: Parameters<typeof countFormatter>[2];
}) => {
  const locale = useLocale();
  const compact = full !== undefined;

  return (
    <span
      className={cn(
        "inline-flex min-h-6 items-center",
        compact && "@max-[6rem]/stat:text-sm",
      )}
    >
      {compact ? <span className="sr-only">{full}</span> : null}
      {typeof children === "number" ? (
        <SlidingNumber
          aria-hidden={compact}
          formatter={countFormatter(locale, compact, options)}
          value={children}
        />
      ) : (
        children
      )}
    </span>
  );
};

/** One cell in the profile stats row. The optional action covers the whole cell. */
export const ProfileStat = ({
  actionLabel,
  children,
  icon: Icon,
  label,
  onClick,
  signed = false,
}: {
  /** Accessible name for an interactive cell, including the full count. */
  actionLabel?: string;
  /** Numbers roll on change and use compact notation from 1,000. Other nodes render unchanged. */
  children: React.ReactNode;
  /** A decorative symbol identifying the metric. */
  icon?: PhosphorIcon;
  /** Visible caption below the value. */
  label: React.ReactNode;
  /** Leave out for a read-only metric. */
  onClick?: () => void;
  /** Show a signed score with matching icon and number colors, for example reputation. */
  signed?: boolean;
}) => {
  const locale = useLocale();
  const options = signed ? { signDisplay: "exceptZero" as const } : undefined;
  const full =
    typeof children === "number" && Math.abs(children) >= 1000
      ? countFormatter(locale, false, options).format(children)
      : undefined;
  const cell = (
    <div
      className={cn(
        "@container/stat relative flex min-w-0 flex-1 flex-col-reverse items-center justify-end gap-0.5 rounded-lg py-2 text-center",
        onClick &&
          "ease-fluid hover:bg-foreground/5 has-focus-visible:outline-ring transition-[background-color,scale] duration-150 has-focus-visible:outline-2 motion-safe:active:scale-97 motion-reduce:transition-none",
      )}
    >
      <dt className="text-muted-foreground max-w-full text-xs leading-4 wrap-anywhere hyphens-auto">
        {onClick ? (
          <button
            aria-label={actionLabel}
            className="cursor-pointer outline-none after:absolute after:inset-0 after:z-1"
            onClick={onClick}
            type="button"
          >
            {label}
          </button>
        ) : (
          label
        )}
      </dt>
      <dd
        className={cn(
          "ease-fluid flex flex-col items-center gap-1.5 text-lg leading-6 font-semibold tracking-tight tabular-nums transition-colors duration-150 motion-reduce:transition-none",
          statToneOf(children, signed),
        )}
      >
        {Icon ? <Icon aria-hidden className="size-6" weight="duotone" /> : null}
        <StatValue full={full} options={options}>
          {children}
        </StatValue>
      </dd>
    </div>
  );
  return full ? (
    <TooltipWithContent text={full}>{cell}</TooltipWithContent>
  ) : (
    cell
  );
};

const ReputationStat = ({ value }: { value: number }) => {
  const t = useTranslations("core.profile.stats");

  return (
    <ProfileStat icon={HeartIcon} label={t("reputation")} signed>
      {value}
    </ProfileStat>
  );
};

/** The shared stats row. The signed reputation score follows the activity counts when available. */
export const ProfileStats = ({
  children,
  className,
  compact = false,
  reputation,
}: {
  children: React.ReactNode;
  className?: string;
  /** Use smaller icons and tighter vertical spacing in a hover card. */
  compact?: boolean;
  reputation?: number;
}) => (
  <dl
    className={cn(
      "flex min-w-0 gap-1 empty:hidden",
      compact &&
        "[&_dd]:gap-0.5 [&_dd]:text-base [&_dd>svg]:size-5 [&>div]:py-1",
      className,
    )}
  >
    {children}
    {typeof reputation === "number" ? (
      <ReputationStat value={reputation} />
    ) : null}
  </dl>
);
