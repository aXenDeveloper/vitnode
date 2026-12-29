import type { Icon as PhosphorIcon } from "@phosphor-icons/react";

import {
  CalendarDotsIcon,
  CalendarIcon,
  CheckCircleIcon,
  EyeIcon,
  FileTextIcon,
} from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import { useId } from "react";
import { useFormatter, useLocale, useTranslations } from "use-intl";

import { AutoFormTip } from "@/components/form/common/tip";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { IconAction } from "@/views/admin/views/core/shared/icon-action";
import { formatLegalDay, languageName } from "@/views/legal/format";

import type {
  AdminLegalDocument,
  AdminLegalVersion,
} from "./legal-admin-query";

type Tone = "draft" | "effective" | "upcoming";

const TONE = {
  draft: {
    icon: FileTextIcon,
    tile: "bg-primary/10 text-primary dark:bg-primary/20",
  },
  effective: {
    icon: CheckCircleIcon,
    tile: "bg-success/10 text-[color-mix(in_oklab,var(--success),var(--foreground)_20%)] dark:bg-success/20",
  },
  upcoming: {
    icon: CalendarDotsIcon,
    tile: "bg-warn/10 text-[color-mix(in_oklab,var(--warn),var(--foreground)_20%)] dark:bg-warn/20",
  },
} satisfies Record<Tone, { icon: PhosphorIcon; tile: string }>;

const DAY_MS = 86_400_000;

const recipientsOf = ({ deliveries }: AdminLegalVersion) =>
  deliveries.accepted +
  deliveries.attempted +
  deliveries.failed +
  deliveries.queued +
  deliveries.skipped;

const shareOf = (part: number, total: number) =>
  total > 0 ? Math.round((part / total) * 100) : 0;

const initialsOf = (name: string) =>
  name
    .split(/[\s-]+/)
    .slice(0, 2)
    .map(part => part.charAt(0).toUpperCase())
    .join("");

const Meta = ({
  children,
  icon: Icon,
}: {
  children: React.ReactNode;
  icon: PhosphorIcon;
}) => (
  <span className="text-muted-foreground flex min-w-0 items-center gap-1.5 text-sm">
    <Icon aria-hidden="true" className="size-3.5 shrink-0" weight="duotone" />
    <span className="min-w-0 truncate">{children}</span>
  </span>
);

const SURFACE = {
  /** The version members are bound by: the tile the eye should land on. */
  primary: "bg-card ring-foreground/10 shadow-xs ring-1 p-4",
  default: "bg-card ring-foreground/10 shadow-xs ring-1 p-4",
  /** Work in progress: recessed, so it reads as a workspace, not a state. */
  quiet: "bg-muted/50 ring-foreground/5 ring-1 p-4",
  empty: "border border-dashed p-4",
} as const;

const Tile = ({
  action,
  children,
  footer,
  label,
  subtitle,
  surface = "default",
  tone,
}: {
  action?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  label: string;
  subtitle?: string;
  surface?: keyof typeof SURFACE;
  tone: Tone;
}) => {
  const Icon = TONE[tone].icon;

  return (
    <section
      aria-label={label}
      className={cn("flex min-w-0 flex-col gap-3 rounded-xl", SURFACE[surface])}
    >
      <header className="flex min-h-8 items-center gap-2.5">
        <span
          aria-hidden="true"
          className={cn(
            "flex size-8 shrink-0 items-center justify-center rounded-lg [&_svg]:size-4",
            surface === "empty"
              ? "bg-muted text-muted-foreground"
              : TONE[tone].tile,
          )}
        >
          <Icon aria-hidden weight="duotone" />
        </span>
        <h3 className="text-muted-foreground min-w-0 flex-1 text-xs font-medium tracking-wide wrap-anywhere uppercase">
          {label}
          {subtitle ? (
            <span className="tabular-nums">
              <span aria-hidden="true"> · </span>
              {subtitle}
            </span>
          ) : null}
        </h3>
        {action}
      </header>
      <div className="flex min-w-0 flex-1 flex-col gap-1">{children}</div>
      {footer ? <div className="border-t pt-3">{footer}</div> : null}
    </section>
  );
};

const VersionTitle = ({
  size = "default",
  version,
}: {
  size?: "default" | "lg";
  version: AdminLegalVersion;
}) => (
  <p
    className={cn(
      "line-clamp-2 font-semibold text-balance wrap-anywhere",
      size === "lg" ? "text-lg leading-snug" : "text-base leading-snug",
    )}
    title={version.title}
  >
    {version.title}
  </p>
);

/** The tile's one number, large, over the bar it measures. */
const Metric = ({
  indicatorClassName,
  info,
  label,
  share,
}: {
  indicatorClassName?: string;
  /** Explains the number, behind a question mark that opens on tap too. */
  info?: string;
  label: string;
  share: number;
}) => {
  const format = useFormatter();
  const labelId = useId();

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex min-w-0 items-baseline gap-2">
        <span
          aria-hidden="true"
          className="text-foreground text-2xl font-semibold tracking-tight tabular-nums"
        >
          {format.number(share / 100, { style: "percent" })}
        </span>
        <span
          className="text-muted-foreground min-w-0 text-sm wrap-anywhere"
          id={labelId}
        >
          {label}
        </span>
        {info ? (
          <AutoFormTip className="self-center" labelId={labelId}>
            {info}
          </AutoFormTip>
        ) : null}
      </div>
      <Progress
        aria-labelledby={labelId}
        indicatorClassName={indicatorClassName}
        value={share}
      />
    </div>
  );
};

/**
 * One document's state as three tiles: the version in effect leads (with how
 * many members accepted it), then the scheduled one (with its email
 * progress) and the draft (languages and who saved it last), recessed.
 * Missing states are dashed tiles.
 */
export const LegalStatusTiles = ({
  document,
  onOpenVersion,
  serverNow,
}: {
  document: AdminLegalDocument;
  onOpenVersion: (version: number) => void;
  /** The database clock, so "in 3 days" does not depend on the browser's. */
  serverNow: string;
}) => {
  const t = useTranslations("admin.system.legal");
  const locale = useLocale();
  const { draft, effective, kind, upcoming } = document;

  const viewButton = (version: AdminLegalVersion) => {
    const label = t("view_version", { version: version.version });

    return (
      <IconAction
        onClick={() => {
          onOpenVersion(version.version);
        }}
        size="icon-sm"
        tooltip={label}
      >
        <EyeIcon aria-hidden="true" weight="duotone" />
      </IconAction>
    );
  };

  const emailsMetric = (version: AdminLegalVersion, info?: string) => (
    <Metric
      info={info}
      label={t("tiles.emails_sent", {
        sent: version.deliveries.accepted,
        total: recipientsOf(version),
      })}
      share={shareOf(version.deliveries.accepted, recipientsOf(version))}
    />
  );

  return (
    <div className="@container/legal-tiles">
      <div className="grid grid-cols-1 gap-3 @lg/legal-tiles:grid-cols-2 @3xl/legal-tiles:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)] @max-3xl/legal-tiles:@lg/legal-tiles:[&>*:first-child]:col-span-2">
        {effective ? (
          <Tile
            action={viewButton(effective)}
            footer={
              kind === "terms" && effective.action === "require" ? (
                <Metric
                  indicatorClassName="bg-success"
                  info={t(`desc_${kind}`)}
                  label={t("tiles.accepted_of", {
                    count: effective.acceptances,
                    total: recipientsOf(effective),
                  })}
                  share={shareOf(
                    effective.acceptances,
                    recipientsOf(effective),
                  )}
                />
              ) : (
                emailsMetric(effective, t(`desc_${kind}`))
              )
            }
            label={t("tiles.effective")}
            subtitle={t("version_number", { version: effective.version })}
            surface="primary"
            tone="effective"
          >
            <VersionTitle size="lg" version={effective} />
            <Meta icon={CalendarIcon}>
              {t("tiles.since", {
                date: formatLegalDay(effective.effectiveAt, locale),
              })}
            </Meta>
          </Tile>
        ) : (
          <Tile label={t("tiles.effective")} surface="empty" tone="effective">
            <p className="text-muted-foreground text-sm leading-relaxed">
              {t("no_effective")}
            </p>
          </Tile>
        )}

        {upcoming ? (
          <Tile
            action={viewButton(upcoming)}
            footer={emailsMetric(upcoming)}
            label={t("tiles.upcoming")}
            subtitle={t("version_number", { version: upcoming.version })}
            tone="upcoming"
          >
            <VersionTitle version={upcoming} />
            <Meta icon={CalendarIcon}>
              {t("tiles.takes_effect", {
                date: formatLegalDay(upcoming.effectiveAt, locale),
                days: Math.max(
                  1,
                  Math.ceil(
                    (Date.parse(upcoming.effectiveAt) - Date.parse(serverNow)) /
                      DAY_MS,
                  ),
                ),
              })}
            </Meta>
          </Tile>
        ) : (
          <Tile label={t("tiles.upcoming")} surface="empty" tone="upcoming">
            <p className="text-muted-foreground text-sm leading-relaxed">
              {t("tiles.no_upcoming")}
            </p>
          </Tile>
        )}

        {draft.revision > 0 && !draft.announcedVersion ? (
          <Tile
            footer={
              draft.updatedAt ? (
                <span className="flex items-center gap-2">
                  <Avatar size="sm">
                    <AvatarFallback>
                      {initialsOf(draft.updatedBy?.name ?? "-")}
                    </AvatarFallback>
                  </Avatar>
                  <span className="text-muted-foreground min-w-0 truncate text-xs">
                    {t("draft_updated", {
                      date: formatLegalDay(draft.updatedAt, locale),
                      name: draft.updatedBy?.name ?? "-",
                    })}
                  </span>
                </span>
              ) : null
            }
            label={t("draft")}
            subtitle={t("draft_revision", { revision: draft.revision })}
            surface="quiet"
            tone="draft"
          >
            <p className="text-base leading-snug font-semibold">
              {t("tiles.not_announced")}
            </p>
            <span className="flex flex-wrap gap-1.5 pt-1">
              {draft.languages.map(code => (
                <Badge key={code} variant="outline">
                  {languageName(code, locale)}
                </Badge>
              ))}
            </span>
          </Tile>
        ) : (
          <Tile label={t("draft")} surface="empty" tone="draft">
            <p className="text-muted-foreground text-sm leading-relaxed">
              {draft.announcedVersion
                ? t("draft_announced", { version: draft.announcedVersion })
                : t("tiles.no_draft")}
            </p>
          </Tile>
        )}
      </div>
    </div>
  );
};
