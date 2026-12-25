import { useQuery } from "@tanstack/react-query";
import { defineAuthenticatedRoute } from "@vitnode/core/tanstack/plugin-routes";

import { badgeQueryOptions, inboxQueryOptions } from "@/client/queries";
import { useViewerId } from "@/client/viewer";

import { ChooseChat } from "./messenger/choose-chat";

export const route = defineAuthenticatedRoute<undefined>({
  load: async ({ context }) => {
    // The list says so itself when this fails.
    await context.queryClient
      .infiniteQuery({
        ...inboxQueryOptions({
          filter: "requests",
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
    title: t("@vitnode/chats.pages.requests.title"),
  }),
  breadcrumb: false,
});

const RequestsPage = () => {
  const viewerId = useViewerId() ?? 0;
  const requests = useQuery(badgeQueryOptions(viewerId)).data?.requests ?? 0;

  return <ChooseChat kind={requests > 0 ? "none_requests" : "none"} />;
};

export default RequestsPage;
