import { ArrowsClockwiseIcon } from "@phosphor-icons/react/ssr";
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
import { CARD_ACTION_STACKED, IssueRow } from "./frame-row";
import { PrivacyRequestsFrame } from "./privacy-requests";
import { SecurityUpdateAlert } from "./security";

const ROW_LINK =
  "hover:bg-muted/50 focus-visible:bg-muted/50 flex items-center gap-3 px-4 py-3 text-start transition-colors outline-none focus-visible:ring-ring/50 focus-visible:ring-3 focus-visible:ring-inset";

export const DebugOverview = ({
  deletions,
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
    <div className="flex flex-col gap-6">
      {version ? (
        <SecurityUpdateAlert updates={updates} version={version} />
      ) : null}

      {siteStatus}

      <Card variant="secondary">
        <CardHeader>
          <CardTitle>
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
          <CardAction className={CARD_ACTION_STACKED}>
            <Button
              isLoading={isRechecking}
              onClick={onRecheck}
              size="sm"
              variant="outline"
            >
              {isRechecking ? null : <ArrowsClockwiseIcon aria-hidden />}
              {t("overview.recheck")}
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

      {deletions ? <PrivacyRequestsFrame summary={deletions} /> : null}

      {health.areas.length > 0 ? (
        <Card variant="secondary">
          <CardHeader>
            <CardTitle>{t("overview.systems.title")}</CardTitle>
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
                  className={ROW_LINK}
                  key={area.id}
                  resetScroll={false}
                  to={debugTabPath(area.id)}
                >
                  <Icon
                    aria-hidden
                    className="text-muted-foreground size-4 shrink-0"
                    weight="duotone"
                  />
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5 sm:flex-row sm:items-center sm:gap-3">
                    <span className="shrink-0 text-sm font-medium sm:w-40">
                      {t(`nav.${area.id}`)}
                    </span>
                    <span className="flex min-w-0 flex-1 items-center gap-2">
                      <span className="text-muted-foreground min-w-0 text-sm tabular-nums sm:truncate">
                        {tHealth(area.subtitle.key, area.subtitle.values)}
                      </span>
                      {area.id === "vitnode" && version ? (
                        <UnstableChannelTag version={version} />
                      ) : null}
                    </span>
                  </span>
                  <ToneIcon tone={area.tone} />
                </Link>
              );
            })}
          </CardPanel>
        </Card>
      ) : null}
    </div>
  );
};
