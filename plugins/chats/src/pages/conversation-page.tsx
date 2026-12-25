import type { PluginRoutePageProps } from "@vitnode/core/routing";

import { notFound } from "@tanstack/react-router";
import { useHrefNavigate } from "@vitnode/core/tanstack/link";
import { defineAuthenticatedRoute } from "@vitnode/core/tanstack/plugin-routes";

import type { Conversation } from "@/contract/conversations";

import { conversationQueryOptions } from "@/client/queries";
import { isGone } from "@/client/transport";
import { ThreadGone } from "@/ui/thread/states";

import { ConversationView } from "./messenger/conversation-view";
import { PaneHeader } from "./messenger/pane";
import { LIST_HREF, messengerView } from "./messenger/state";

interface ConversationData {
  conversation: Conversation;
  viewerId: number;
}

const missing = (): never => {
  // oxlint-disable-next-line typescript/only-throw-error
  throw notFound();
};

/** The same words for one that never existed, was deleted, or is not the viewer's. */
const ConversationNotFound = () => (
  <div className="flex min-w-0 flex-1 flex-col">
    {/* Holds only the way back, which phones need. */}
    <div className="md:hidden">
      <PaneHeader />
    </div>
    <ThreadGone />
  </div>
);

export const route = defineAuthenticatedRoute<ConversationData>({
  load: async ({ context, params }) => {
    if (!/^[1-9]\d{0,14}$/.test(params.conversationId)) return missing();
    const id = Number(params.conversationId);
    const viewerId = context.auth.user.id;
    const conversation = await context.queryClient
      .query({ ...conversationQueryOptions(viewerId, id), staleTime: 0 })
      .catch((error: unknown) => {
        if (isGone(error)) return missing();
        throw error;
      });
    // The global chat has its own panel, with other rules about who reads it.
    if (conversation.kind === "global") return missing();

    return { conversation, viewerId };
  },
  // No name here: a title ends up in the browser's history.
  head: ({ t }) => ({
    robots: "noindex, nofollow",
    title: t("@vitnode/chats.pages.conversation.title"),
  }),
  breadcrumb: false,
  notFound: ConversationNotFound,
});

const ConversationPage = ({
  loaderData: { conversation, viewerId },
}: PluginRoutePageProps<ConversationData>) => {
  const navigate = useHrefNavigate();

  return (
    <ConversationView
      conversation={conversation}
      key={conversation.id}
      onGone={() => {
        void navigate(LIST_HREF[messengerView().list], { replace: true });
      }}
      viewerId={viewerId}
    />
  );
};

export default ConversationPage;
