import type { PluginRoutePageProps } from "@vitnode/core/routing";

import { defineAuthenticatedRoute } from "@vitnode/core/tanstack/plugin-routes";

import { profileQueryOptions } from "@/client/queries";

import { Messenger } from "./messenger/messenger";

interface ChatsLayoutData {
  viewerId: number;
}

export const route = defineAuthenticatedRoute<ChatsLayoutData>({
  load: async ({ context }) => {
    const viewerId = context.auth.user.id;
    // The list still opens without it, just without its buttons.
    await context.queryClient
      .query({ ...profileQueryOptions(viewerId), staleTime: "static" })
      .catch(() => undefined);

    return { viewerId };
  },
  head: ({ t }) => ({
    robots: "noindex, nofollow",
    title: t("@vitnode/chats.pages.chats.title"),
  }),
  breadcrumb: false,
});

const ChatsLayout = ({
  children,
  loaderData,
}: PluginRoutePageProps<ChatsLayoutData> & { children: React.ReactNode }) => (
  <Messenger viewerId={loaderData.viewerId}>{children}</Messenger>
);

export default ChatsLayout;
