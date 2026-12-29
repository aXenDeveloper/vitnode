import { WarningIcon } from "@phosphor-icons/react/ssr";
import { useSuspenseQuery } from "@tanstack/react-query";
import { CONFIG } from "@vitnode/api/lib/config";
import React from "react";
import { useTranslations } from "use-intl";

import type { AdminNavDashboardWidgets } from "@/views/admin/layouts/sidebar/nav/nav-model";
import type { DashboardWidgetTranslator } from "@/views/admin/views/core/dashboard/widgets/resolve-widgets";

import { Badge } from "@/components/ui/badge";
import { PageTitle } from "@/components/ui/page-title";
import { fitNamespaceList } from "@/routing";
import { DashboardBoardProvider } from "@/views/admin/views/core/dashboard/grid/board-provider";
import { DashboardGrid } from "@/views/admin/views/core/dashboard/grid/dashboard-grid";
import { DashboardEditActions } from "@/views/admin/views/core/dashboard/grid/edit-actions";
import {
  boardLayout,
  buildDashboardBoard,
} from "@/views/admin/views/core/dashboard/widgets/build-board";
import {
  dashboardWidgetSources,
  resolveDashboardWidgets,
} from "@/views/admin/views/core/dashboard/widgets/resolve-widgets";
import { UnstableChannelTag } from "@/views/admin/views/core/shared/unstable-channel-tag";

import type { AdminDashboardRouteData } from "./route";

import { RouteMessages } from "../../i18n/route-messages";
import { useAdminIdentity } from "../identity";
import { useAdminDashboardPluginWidgets } from "../nav";
import { useAdminPermission, useAdminPermissions } from "../permissions";
import { dashboardLayoutQuery, useDashboardActions } from "./query";
import { ADMIN_DASHBOARD_NAMESPACES, DASHBOARD_VIEW_PERMISSION } from "./route";
import { coreDashboardBrowserWidgets } from "./widgets";

/** One plugin's dashboard widgets, keyed by the plugin that declared them. */
export type DashboardPluginWidgets = AdminNavDashboardWidgets;

export interface AdminDashboardRouteProps extends AdminDashboardRouteData {
  /**
   * Plugin widgets to offer next to core's. Defaults to the ones the AdminCP
   * shell was given: each plugin's `adminNav.admin.dashboard.widgets`, from
   * the app's generated `admin-nav.gen.ts`.
   */
  pluginWidgets?: DashboardPluginWidgets[];
}

/**
 * The AdminCP dashboard screen: the admin's widget board, saved per admin,
 * with core's widgets plus the plugins'. Widgets the admin lacks the
 * permission for are left out. Loads each widget plugin's `title` and
 * `admin.dashboard.widgets` messages on top of the dashboard's own.
 */
export const AdminDashboardRouteContent = ({
  pluginWidgets,
  vitnodeVersion,
}: AdminDashboardRouteProps) => {
  const canView = useAdminPermission(DASHBOARD_VIEW_PERMISSION);
  const shellWidgets = useAdminDashboardPluginWidgets();
  const widgets = pluginWidgets ?? shellWidgets;
  const namespaces = React.useMemo(
    () =>
      fitNamespaceList([
        ...ADMIN_DASHBOARD_NAMESPACES,
        ...widgets.flatMap(({ pluginId }) => [
          `${pluginId}.title`,
          `${pluginId}.admin.dashboard.widgets`,
        ]),
      ]),
    [widgets],
  );

  return (
    <RouteMessages namespaces={namespaces}>
      <div className="p-6">
        {canView ? (
          <AdminDashboardBoard
            pluginWidgets={widgets}
            vitnodeVersion={vitnodeVersion}
          />
        ) : (
          <RestrictedDashboard />
        )}
      </div>
    </RouteMessages>
  );
};

const RestrictedDashboard = () => {
  const t = useTranslations("admin.dashboard");
  return <p role="status">{t("restricted")}</p>;
};

const AdminDashboardBoard = ({
  pluginWidgets,
  vitnodeVersion,
}: {
  pluginWidgets: DashboardPluginWidgets[];
  vitnodeVersion?: string;
}) => {
  const adminUserId = useAdminIdentity();
  const { data: saved } = useSuspenseQuery(dashboardLayoutQuery(adminUserId));
  const permissions = useAdminPermissions();
  const t = useTranslations("admin.dashboard");

  const tAll = useTranslations() as unknown as DashboardWidgetTranslator;

  const widgets = React.useMemo(
    () =>
      resolveDashboardWidgets({
        permissions,
        sources: dashboardWidgetSources({
          coreTitle: tAll("admin.global.nav.core"),
          coreWidgets: coreDashboardBrowserWidgets,
          // `dashboardWidgetSources` takes the config's plugin shape; a browser
          // registry carries only the two fields it actually reads.
          plugins: pluginWidgets.map(({ pluginId, widgets: pluginList }) => ({
            admin: { dashboard: { widgets: pluginList } },
            pluginId,
          })),
          pluginTitle: pluginId =>
            tAll.has(`${pluginId}.title`)
              ? tAll(`${pluginId}.title`)
              : pluginId,
        }),
        t: tAll,
      }),
    [permissions, pluginWidgets, tAll],
  );

  const { catalog, content, layout, managedIds } = React.useMemo(
    () => buildDashboardBoard({ saved, widgets }),
    [saved, widgets],
  );

  const defaults = React.useMemo(() => boardLayout([], widgets), [widgets]);
  const actions = useDashboardActions(widgets);
  return (
    <DashboardBoardProvider
      actions={actions}
      defaults={defaults}
      catalog={catalog}
      content={content}
      layout={layout}
      managedIds={managedIds}
    >
      <PageTitle
        className="[&_h1]:flex [&_h1]:flex-wrap [&_h1]:items-center [&_h1]:gap-2"
        desc={
          vitnodeVersion ? (
            <span className="flex flex-wrap items-center gap-2">
              {t("version", { version: vitnodeVersion })}
              <UnstableChannelTag version={vitnodeVersion} />
            </span>
          ) : undefined
        }
        h1={
          <>
            <span>VitNode</span>
            {CONFIG.node_development && (
              <Badge
                className="bg-yellow-500 text-black hover:bg-yellow-500 dark:bg-yellow-500 dark:hover:bg-yellow-500"
                variant="destructive"
              >
                <WarningIcon aria-hidden className="size-4" weight="duotone" />{" "}
                {t("dev_mode")}
              </Badge>
            )}
          </>
        }
      >
        <DashboardEditActions />
      </PageTitle>

      <DashboardGrid />
    </DashboardBoardProvider>
  );
};
