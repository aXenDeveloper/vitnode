import {
  ArrowCircleUpIcon,
  ArrowRightIcon,
  CheckCircleIcon,
  ClockIcon,
  ProhibitIcon,
  QuestionIcon,
  ShieldWarningIcon,
  SpinnerGapIcon,
  WarningIcon,
} from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import { useTranslations } from "use-intl";

import { DateFormat } from "@/components/date-format";
import { Skeleton } from "@/components/ui/skeleton";
import { lineIcon } from "@/lib/line-icon";
import { AdminLink } from "@/views/admin/layouts/admin-link";
import { ADMIN_PLUGINS_HREF } from "@/views/admin/layouts/sidebar/nav/nav-model";
import { UnstableChannelTag } from "@/views/admin/views/core/shared/unstable-channel-tag";
import {
  type AdminUpdateSummary,
  useAdminUpdateSummary,
} from "@/views/admin/views/core/system/plugins/update-summary-query";

import type { UpdateStatus } from "./update-status";

import {
  compactVersion,
  isKnownUpdateStatus,
  updateStatusOf,
} from "./update-status";

const STATUS_ICON: Record<UpdateStatus, React.ElementType> = {
  disabled: ProhibitIcon,
  no_info: QuestionIcon,
  not_checked: ClockIcon,
  running: lineIcon(SpinnerGapIcon),
  security: ShieldWarningIcon,
  unavailable: QuestionIcon,
  unconfirmed: CheckCircleIcon,
  up_to_date: CheckCircleIcon,
  updates: ArrowCircleUpIcon,
};

const STATUS_TONE: Record<UpdateStatus, string> = {
  disabled: "text-muted-foreground",
  no_info: "text-muted-foreground",
  not_checked: "text-muted-foreground",
  running: "text-muted-foreground",
  security: "text-destructive",
  unavailable: "text-muted-foreground",
  unconfirmed: "text-success",
  up_to_date: "text-success",
  updates: "text-primary",
};

const Row = ({
  children,
  label,
}: {
  children: React.ReactNode;
  label: string;
}) => (
  <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2">
    <dt className="text-muted-foreground min-w-0 text-sm">{label}</dt>
    <dd className="flex min-w-0 flex-wrap items-center justify-end gap-1.5 text-end text-sm font-medium tabular-nums">
      {children}
    </dd>
  </div>
);

const Unknown = () => {
  const t = useTranslations("admin.dashboard.widgets.system-updates");

  return (
    <span className="text-muted-foreground font-normal">{t("unknown")}</span>
  );
};

const Warning = ({ children }: { children: React.ReactNode }) => (
  <span className="text-warn inline-flex items-center gap-1">
    <WarningIcon aria-hidden className="size-4 shrink-0" weight="duotone" />
    <span>{children}</span>
  </span>
);

const Verdict = ({
  status,
  summary,
}: {
  status: UpdateStatus;
  summary: AdminUpdateSummary;
}) => {
  const t = useTranslations("admin.dashboard.widgets.system-updates.verdict");
  const Icon = STATUS_ICON[status];
  const unconfirmed = summary.unconfirmedComponents;
  const count: Record<UpdateStatus, number> = {
    disabled: 0,
    no_info: summary.totalComponents,
    not_checked: 0,
    running: 0,
    security: summary.affectedComponents,
    unavailable: summary.totalComponents,
    unconfirmed,
    up_to_date: summary.totalComponents,
    updates: summary.updatesAvailable,
  };

  return (
    <div className="flex items-start gap-2.5">
      <span
        className={cn(
          "grid size-8 shrink-0 place-items-center rounded-lg bg-current/10",
          STATUS_TONE[status],
        )}
      >
        <Icon
          aria-hidden
          className={cn(
            "size-5",
            status === "running" && "motion-safe:animate-spin",
          )}
          weight="duotone"
        />
      </span>
      <div aria-live="polite" className="flex min-w-0 flex-col gap-1">
        <p className="font-semibold text-balance">{t(`${status}.title`)}</p>
        <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
          {t(`${status}.desc`, {
            count: count[status],
            total: summary.totalComponents,
            verified: summary.totalComponents - unconfirmed,
          })}
        </p>
      </div>
    </div>
  );
};

const Checked = ({
  summary,
}: {
  summary: AdminUpdateSummary;
}): React.ReactNode => {
  const t = useTranslations("admin.dashboard.widgets.system-updates.checked");
  const date = (value: string) => () => <DateFormat date={value} />;
  const checkedAt = summary.oldestSuccessAt ?? summary.lastAttemptAt;

  if (!summary.enabled) return null;
  if (summary.running) return t("running");
  if (summary.failedComponents > 0 && summary.lastAttemptAt !== null) {
    return (
      <Warning>
        {t.rich("failed", { date: date(summary.lastAttemptAt) })}
      </Warning>
    );
  }
  if (checkedAt === null) return t("never");
  if (summary.stale) {
    return <Warning>{t.rich("stale", { date: date(checkedAt) })}</Warning>;
  }

  return t.rich("at", { date: date(checkedAt) });
};

// Shaped like the loaded widget (verdict, rows, footer), so nothing below the
// card moves when the summary arrives. Bars sit in text of the real size, so
// every line keeps its real line height.
const SystemUpdatesSkeleton = () => {
  const t = useTranslations("core.global");

  return (
    <div className="flex flex-1 flex-col gap-4" role="status">
      <span className="sr-only">{t("loading")}</span>
      <div aria-hidden className="flex items-start gap-2.5">
        <Skeleton className="size-8 shrink-0 rounded-lg" />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div>
            <Skeleton className="inline-block h-4 w-44 align-middle" />
          </div>
          <div className="text-sm leading-relaxed">
            <Skeleton className="inline-block h-3.5 w-3/4 align-middle" />
          </div>
        </div>
      </div>
      <div
        aria-hidden
        className="divide-border flex min-h-37 flex-col divide-y border-t"
      >
        {["w-16", "w-24", "w-20", "w-28"].map(width => (
          <div
            className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2 text-sm"
            key={width}
          >
            <div>
              <Skeleton className="inline-block h-3.5 w-24 align-middle" />
            </div>
            <div>
              <Skeleton
                className={cn("inline-block h-3.5 align-middle", width)}
              />
            </div>
          </div>
        ))}
      </div>
      <div
        aria-hidden
        className="mt-auto flex items-center justify-between gap-2 border-t pt-3 text-sm"
      >
        <div>
          <Skeleton className="inline-block h-3.5 w-24 align-middle" />
        </div>
        <div>
          <Skeleton className="inline-block h-3.5 w-36 align-middle" />
        </div>
      </div>
    </div>
  );
};

export const SystemUpdatesWidget = () => {
  const t = useTranslations("admin.dashboard.widgets.system-updates");
  const { data, isError } = useAdminUpdateSummary();

  if (isError) {
    return (
      <div className="flex flex-col gap-3">
        <p className="flex items-start gap-2 text-sm leading-relaxed">
          <WarningIcon
            aria-hidden
            className="text-warn mt-0.5 size-4 shrink-0"
            weight="duotone"
          />
          <span className="text-pretty">{t("load_error")}</span>
        </p>
        <ViewPlugins />
      </div>
    );
  }
  if (data === undefined) return <SystemUpdatesSkeleton />;

  const status = updateStatusOf(data);
  const known = isKnownUpdateStatus(status);
  const verified = known
    ? data.totalComponents - data.unconfirmedComponents
    : 0;

  return (
    <div className="flex flex-1 flex-col gap-4">
      <Verdict status={status} summary={data} />
      {/* Room for all four rows, so the skeleton matches when one is left out. */}
      <dl className="divide-border flex min-h-37 flex-col divide-y border-t">
        <Row label={t("rows.core")}>
          {data.core.version === null ? (
            <Unknown />
          ) : (
            <>
              <UnstableChannelTag version={data.core.version} />
              <span className="truncate font-mono">{data.core.version}</span>
            </>
          )}
          {known && data.core.latestVersion !== null ? (
            <span className="text-primary shrink-0 font-mono">
              <span aria-hidden>
                → {compactVersion(data.core.version, data.core.latestVersion)}
              </span>
              <span className="sr-only">
                {t("core_update", { version: data.core.latestVersion })}
              </span>
            </span>
          ) : null}
        </Row>
        <Row label={t("rows.plugin_updates")}>
          {verified === 0 ? (
            <Unknown />
          ) : data.pluginUpdatesAvailable > 0 ? (
            <span className="text-primary">
              {t("plugin_updates.available", {
                count: data.pluginUpdatesAvailable,
              })}
            </span>
          ) : (
            t("plugin_updates.none")
          )}
        </Row>
        <Row label={t("rows.security")}>
          {verified === 0 ? (
            <Unknown />
          ) : data.affectedComponents > 0 ? (
            <span className="text-destructive inline-flex items-center gap-1">
              <ShieldWarningIcon
                aria-hidden
                className="size-4 shrink-0"
                weight="duotone"
              />
              {t("security.affected", { count: data.affectedComponents })}
            </span>
          ) : (
            t("security.none")
          )}
        </Row>
        {known && data.unconfirmedComponents > 0 ? (
          <Row label={t("rows.no_info")}>
            {t("no_info_count", {
              count: data.unconfirmedComponents,
              total: data.totalComponents,
            })}
          </Row>
        ) : null}
      </dl>
      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t pt-3">
        <ViewPlugins />
        <span className="text-muted-foreground text-sm">
          <Checked summary={data} />
        </span>
      </div>
    </div>
  );
};

const ViewPlugins = () => {
  const t = useTranslations("admin.dashboard.widgets.system-updates");

  return (
    <AdminLink
      className="text-primary inline-flex items-center gap-1 self-start text-sm font-medium underline-offset-4 hover:underline"
      href={ADMIN_PLUGINS_HREF}
    >
      {t("view_plugins")}
      <ArrowRightIcon aria-hidden className="size-4 rtl:rotate-180" />
    </AdminLink>
  );
};
