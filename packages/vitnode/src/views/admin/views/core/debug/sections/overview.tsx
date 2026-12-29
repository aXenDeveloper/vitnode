import {
  ArrowsClockwiseIcon,
  CaretRightIcon,
  HardDrivesIcon,
  PulseIcon,
} from "@phosphor-icons/react/ssr";
import { Link } from "@tanstack/react-router";
import { useTranslations } from "use-intl";

import type { AdminPluginUpdates } from "@/views/admin/views/core/system/plugins/plugin-updates-query";
import type { AccountDeletionsSummary } from "@/views/admin/views/core/users/deletions/deletions-query";

import { AdminStaffPermissionGate } from "@/components/staff-permission/provider";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardDescription,
  CardHeader,
  CardIcon,
  CardPanel,
  CardTitle,
} from "@/components/ui/card";
import { debugTabPath } from "@/tanstack/admin/debug/route-search";
import { ADMIN_DEBUG_PERMISSIONS } from "@/views/admin/views/core/shared/admin-permissions";
import { UnstableChannelTag } from "@/views/admin/views/core/shared/unstable-channel-tag";

import type { DebugHealth } from "../health/health";

import { ClearCacheAction } from "../actions/clear-cache/clear-cache";
import { DEBUG_TAB_ICONS } from "../nav/debug-nav";
import { ToneIcon } from "../tone";
import { CARD_ACTION_STACKED, DEBUG_ROW_LINK, IssueRow } from "./frame-row";
import { PrivacyRequestsFrame } from "./privacy-requests";
import { SecurityUpdateAlert } from "./security";

export const DebugOverview = ({
  deletions,
  deletionsAsOf,
  health,
  isRechecking,
  onClearCache,
  onRecheck,
  siteStatus,
  updates,
  version,
}: {
  /** Account deletion health; the Privacy requests card is left out without it. */
  deletions?: AccountDeletionsSummary;
  deletionsAsOf?: number;
  health: DebugHealth;
  isRechecking: boolean;
  onClearCache: () => Promise<void>;
  onRecheck: () => void;
  siteStatus?: React.ReactNode;
  updates: AdminPluginUpdates | undefined;
  version: null | string;
}) => {
  const t = useTranslations("admin.debug");
  const tHealth = useTranslations("admin.debug.health");
  const critical = health.issues.filter(issue => issue.tone === "critical");
  const warnings = health.issues.length - critical.length;

  return (
    <div className="flex flex-col gap-4">
      {version ? (
        <SecurityUpdateAlert updates={updates} version={version} />
      ) : null}

      {siteStatus}

      <Card>
        <CardHeader>
          <CardIcon>
            <PulseIcon aria-hidden />
          </CardIcon>
          <CardTitle render={<h2 />}>
            {health.issues.length > 0
              ? t("overview.attention", { count: health.issues.length })
              : t("overview.healthy")}
          </CardTitle>
          <CardDescription>
            {t("overview.summary", {
              critical: critical.length,
              warnings,
            })}
          </CardDescription>
          <CardAction>
            <Button
              className="@max-sm/card-header:size-11 @max-sm/card-header:px-0"
              isLoading={isRechecking}
              onClick={onRecheck}
              size="sm"
              variant="outline"
            >
              {isRechecking ? null : <ArrowsClockwiseIcon aria-hidden />}
              <span className="@max-sm/card-header:sr-only">
                {t("overview.recheck")}
              </span>
            </Button>
          </CardAction>
        </CardHeader>
        {health.issues.length > 0 ? (
          <CardPanel>
            {health.issues.map(issue => (
              <IssueRow issue={issue} key={issue.id} />
            ))}
          </CardPanel>
        ) : null}
      </Card>

      {deletions ? (
        <PrivacyRequestsFrame asOf={deletionsAsOf} summary={deletions} />
      ) : null}

      {health.areas.length > 0 ? (
        <Card>
          <CardHeader>
            <CardIcon>
              <HardDrivesIcon aria-hidden weight="duotone" />
            </CardIcon>
            <CardTitle render={<h2 />}>{t("overview.systems.title")}</CardTitle>
            <CardDescription>{t("overview.systems.desc")}</CardDescription>
            <AdminStaffPermissionGate {...ADMIN_DEBUG_PERMISSIONS.clearCache}>
              <CardAction className={CARD_ACTION_STACKED}>
                <ClearCacheAction onClearCache={onClearCache} />
              </CardAction>
            </AdminStaffPermissionGate>
          </CardHeader>
          <CardPanel>
            {health.areas.map(area => {
              const Icon = DEBUG_TAB_ICONS[area.id];

              return (
                <Link
                  className={DEBUG_ROW_LINK}
                  key={area.id}
                  resetScroll={false}
                  to={debugTabPath(area.id)}
                >
                  <Icon
                    aria-hidden
                    className="text-muted-foreground size-4 shrink-0"
                    weight="duotone"
                  />
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5 @xl/debug-panel:flex-row @xl/debug-panel:items-center @xl/debug-panel:gap-3">
                    <span className="shrink-0 text-sm font-medium @xl/debug-panel:w-32">
                      {t(`nav.${area.id}`)}
                    </span>
                    <span className="flex min-w-0 flex-1 items-center gap-2">
                      <span className="text-muted-foreground min-w-0 text-sm tabular-nums">
                        {tHealth(area.subtitle.key, area.subtitle.values)}
                      </span>
                      {area.id === "vitnode" && version ? (
                        <UnstableChannelTag version={version} />
                      ) : null}
                    </span>
                  </span>
                  <ToneIcon tone={area.tone} />
                  <CaretRightIcon
                    aria-hidden
                    className="text-muted-foreground size-4 shrink-0 rtl:rotate-180"
                  />
                </Link>
              );
            })}
          </CardPanel>
        </Card>
      ) : null}
    </div>
  );
};
