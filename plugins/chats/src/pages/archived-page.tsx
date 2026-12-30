import { defineAuthenticatedRoute } from "@vitnode/core/tanstack/plugin-routes";

import { inboxQueryOptions } from "@/client/queries";

import { ChooseChat } from "./messenger/choose-chat";

export const route = defineAuthenticatedRoute<undefined>({
  load: async ({ context }) => {
    // The list says so itself when this fails.
    await context.queryClient
      .infiniteQuery({
        ...inboxQueryOptions({
          filter: "archived",
          search: "",
          viewerId: context.auth.user.id,
        }),
        staleTime: "static",
      })
      .catch(() => undefined);

    return undefined;
  },
  head: ({ t }) => ({
    robots: "noindex, nofollow",
    title: t("@vitnode/chats.pages.archived.title"),
  }),
  breadcrumb: false,
});

const ArchivedPage = () => <ChooseChat kind="none" />;

export default ArchivedPage;
