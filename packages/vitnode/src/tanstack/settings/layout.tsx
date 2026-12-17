import { useQuery } from "@tanstack/react-query";
import { useRouterState } from "@tanstack/react-router";
import {
  SETTINGS_ZONE_IDS,
  settingsPage,
} from "@vitnode/api/modules/pages/settings-page";
import React from "react";

import {
  aiUsageQueryOptions,
  hasAiFeatures,
} from "@/views/auth/settings/ai/ai-usage-query";
import { visibleSettingsNavItems } from "@/views/auth/settings/settings-nav";
import { SettingsPanel } from "@/views/auth/settings/settings-panel";
import { notificationPreferencesQueryOptions } from "@/views/notifications/notifications-query";

import { useMiddlewareConfigQuery } from "../auth/middleware-config";
import { autoTranslateSettingsQueryOptions } from "../auto-translate/query";
import { RouteMessages } from "../i18n/route-messages";
import { PageWidgets, PageWidgetsZone } from "../widgets";
import { SettingsContinuation } from "./continuation";
import { SETTINGS_NAMESPACES } from "./route";

export const SettingsLayoutContent = ({
  children,
  userId,
}: {
  children: React.ReactNode;
  userId?: number;
}) => {
  const pathname = useRouterState({ select: state => state.location.pathname });
  const { data: config } = useMiddlewareConfigQuery();
  const siteHasAi = (config.ai?.models.length ?? 0) > 0;
  const { data: aiUsage } = useQuery({
    ...aiUsageQueryOptions({ userId: userId ?? 0 }),
    enabled: siteHasAi && userId !== undefined,
  });

  // What the search finds beyond the fixed list, loaded once it is needed.
  const [searchUsed, setSearchUsed] = React.useState(false);
  const { data: preferences } = useQuery({
    ...notificationPreferencesQueryOptions({ userId: userId ?? 0 }),
    enabled: searchUsed && userId !== undefined,
  });
  const { data: translation } = useQuery({
    ...autoTranslateSettingsQueryOptions(userId ?? null),
    enabled: searchUsed && userId !== undefined,
  });

  const items = visibleSettingsNavItems({
    ...config,
    aiFeatures: aiUsage !== undefined && hasAiFeatures(aiUsage),
  });

  return (
    <RouteMessages namespaces={SETTINGS_NAMESPACES}>
      <PageWidgets page={settingsPage}>
        <SettingsPanel
          available={{
            passkeys: config.passkeys,
            translation: translation?.enabled ?? false,
          }}
          extraEntries={preferences?.types.map(type => ({
            description: type.description,
            id: type.id,
            page: "notifications",
            section: "notification-types",
            title: type.label,
          }))}
          footer={<PageWidgetsZone id={SETTINGS_ZONE_IDS.footer} />}
          header={<PageWidgetsZone id={SETTINGS_ZONE_IDS.header} />}
          items={items}
          onSearchFocus={() => {
            setSearchUsed(true);
          }}
          pathname={pathname}
        >
          {target =>
            userId === undefined ? (
              <>{children}</>
            ) : (
              <SettingsContinuation
                items={items}
                key={`${userId}:${pathname}`}
                pathname={pathname}
                target={target}
                userId={userId}
              >
                {children}
              </SettingsContinuation>
            )
          }
        </SettingsPanel>
      </PageWidgets>
    </RouteMessages>
  );
};
