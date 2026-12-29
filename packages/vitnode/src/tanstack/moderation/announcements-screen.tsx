import { useQuery } from "@tanstack/react-query";
import React from "react";

import type { DataTableNavigation } from "@/components/table/navigation";

import { DataTableNavigationProvider } from "@/components/table/navigation";
import { AnnouncementEditor } from "@/views/moderation/announcements/announcement-editor";
import { announcementAccessQueryOptions } from "@/views/moderation/announcements/announcements-api";
import { ModcpAnnouncementsContent } from "@/views/moderation/announcements/modcp-announcements-content";
import { ModcpPluginMessages } from "@/views/moderation/modcp/plugin-messages";

import type { ModcpAnnouncementEditorRouteData } from "./announcements-route";
import type { ModcpAnnouncementsRouteSearch } from "./announcements-route-search";
import type { ModcpRouteData } from "./route";

import {
  modcpAnnouncementsFilter,
  modcpAnnouncementsSearchFrom,
  modcpAnnouncementsSearchParams,
} from "./announcements-route-search";

/** ModCP strings plus each placement family's own label (e.g. the forum plugin's "Forums"). */
const AnnouncementMessages = ({ children }: { children: React.ReactNode }) => {
  const access = useQuery(announcementAccessQueryOptions());

  return (
    <ModcpPluginMessages
      labels={[
        "core.announcements.region_label",
        ...(access.data?.families ?? []).map(family => family.label),
      ]}
    >
      {children}
    </ModcpPluginMessages>
  );
};

export const ModcpAnnouncementsRouteContent = ({
  description,
  navigate,
  search,
  title,
}: ModcpRouteData & {
  navigate: (options: {
    resetScroll?: boolean;
    search: ModcpAnnouncementsRouteSearch;
  }) => Promise<void>;
  search: ModcpAnnouncementsRouteSearch;
}) => {
  const navigation = React.useMemo<DataTableNavigation>(
    () => ({
      navigate: async nextSearch => {
        await navigate({
          resetScroll: false,
          search: modcpAnnouncementsSearchFrom(nextSearch),
        });
      },
      searchParams: modcpAnnouncementsSearchParams(search),
    }),
    [navigate, search],
  );

  return (
    <AnnouncementMessages>
      <DataTableNavigationProvider value={navigation}>
        <ModcpAnnouncementsContent
          description={description}
          filter={modcpAnnouncementsFilter(search)}
          title={title}
        />
      </DataTableNavigationProvider>
    </AnnouncementMessages>
  );
};

export const ModcpAnnouncementEditorRouteContent = ({
  description,
  id,
  title,
}: ModcpAnnouncementEditorRouteData) => (
  <AnnouncementMessages>
    <AnnouncementEditor description={description} id={id} title={title} />
  </AnnouncementMessages>
);
