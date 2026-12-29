import { ArrowSquareOutIcon, CaretRightIcon } from "@phosphor-icons/react/ssr";
import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { useTranslations } from "use-intl";

import { debugTabPath } from "@/tanstack/admin/debug/route-search";
import { HrefLink } from "@/tanstack/link";

import type { DebugCheck } from "../health/health";

import { isProblem } from "../health/health";
import { TONE_TEXT, ToneIcon } from "../tone";

// Long debug actions need their own row even when CardAction's container
// would fit a short button beside the title.
export const CARD_ACTION_STACKED =
  "@max-sm/card-header:col-span-full! @max-sm/card-header:row-start-3! @max-sm/card-header:row-end-auto! @max-sm/card-header:justify-self-start! @max-sm/card-header:pt-1";

export const FrameRow = ({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) => (
  <div className={cn("flex items-center gap-3 px-4 py-3", className)}>
    {children}
  </div>
);

export const FactRow = ({
  label,
  value,
}: {
  label: string;
  value: React.ReactNode;
}) => (
  <FrameRow>
    <span className="text-muted-foreground flex-1 text-sm">{label}</span>
    <span className="text-end text-sm font-medium tabular-nums">{value}</span>
  </FrameRow>
);

export const CheckRow = ({ check }: { check: DebugCheck }) => {
  const t = useTranslations("admin.debug.health");
  const loud = isProblem(check.tone);

  return (
    <FrameRow className="flex-wrap">
      <ToneIcon tone={check.tone} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span
          className={cn(
            "text-sm text-pretty",
            loud ? cn("font-medium", TONE_TEXT[check.tone]) : "text-foreground",
          )}
        >
          {t(check.message.key, check.message.values)}
        </span>
        {check.detail ? (
          <span className="text-muted-foreground text-xs leading-relaxed break-words">
            {check.detail}
          </span>
        ) : null}
      </span>
    </FrameRow>
  );
};

export const DEBUG_ROW_LINK =
  "hover:bg-foreground/5 focus-visible:bg-foreground/5 active:bg-foreground/10 flex min-h-12 items-center gap-3 px-3 py-3 text-start transition-colors duration-150 ease-out outline-none motion-reduce:transition-none @sm/debug-panel:px-4 focus-visible:ring-ring/50 focus-visible:ring-3 focus-visible:ring-inset";

export const IssueRow = ({ issue }: { issue: DebugCheck }) => {
  const t = useTranslations("admin.debug.health");
  const nav = useTranslations("admin.debug.nav");
  const external = issue.href?.startsWith("https://");
  const row = (
    <>
      <ToneIcon className="size-5" tone={issue.tone} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-sm font-medium text-pretty">
          {t(issue.message.key, issue.message.values)}
        </span>
        {issue.fix ? (
          <span className="text-muted-foreground text-xs leading-relaxed text-pretty">
            {t(issue.fix.key, issue.fix.values)}
          </span>
        ) : null}
        {issue.detail ? (
          <span className="text-muted-foreground font-mono text-xs wrap-anywhere">
            {issue.detail}
          </span>
        ) : null}
      </span>
      {issue.area ? (
        <span className="text-muted-foreground hidden shrink-0 text-xs @lg/debug-panel:block">
          {nav(issue.area)}
        </span>
      ) : null}
      {external ? (
        <ArrowSquareOutIcon
          aria-hidden
          className="text-muted-foreground size-4 shrink-0"
          weight="duotone"
        />
      ) : (
        <CaretRightIcon
          aria-hidden
          className="text-muted-foreground size-4 shrink-0 rtl:rotate-180"
        />
      )}
    </>
  );

  return issue.href ? (
    <HrefLink
      className={DEBUG_ROW_LINK}
      href={issue.href}
      {...(external ? { rel: "noreferrer", target: "_blank" } : {})}
    >
      {row}
    </HrefLink>
  ) : (
    <Link
      className={DEBUG_ROW_LINK}
      resetScroll={false}
      to={debugTabPath(issue.tab)}
    >
      {row}
    </Link>
  );
};

export const SectionHeader = ({
  action,
  badge,
  description,
  title,
}: {
  action?: React.ReactNode;
  badge?: React.ReactNode;
  description: React.ReactNode;
  title: React.ReactNode;
}) => (
  <header className="flex flex-wrap items-start justify-between gap-4">
    <div className="flex min-w-0 flex-col gap-1">
      <h2 className="flex items-center gap-2 text-xl font-semibold text-balance">
        {title}
        {badge}
      </h2>
      <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
        {description}
      </p>
    </div>
    {action}
  </header>
);
