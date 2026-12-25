import { ChatCircleTextIcon, HandWavingIcon } from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@vitnode/core/components/ui/button";
import { Skeleton } from "@vitnode/core/components/ui/skeleton";
import { RouteMessages } from "@vitnode/core/tanstack/i18n";
import React from "react";
import { useTranslations } from "use-intl";

import type { ContentReference } from "./contract/messages";

import { openMember } from "./client/dock-store";
import { contactStateQueryOptions } from "./client/queries";
import { useViewerId } from "./client/viewer";

const NAMESPACES = ["@vitnode/chats.start"];

export interface StartConversationOptions {
  /** The page the message is about, shown to both as a card: `{ pluginId, type, id }`. */
  content?: ContentReference;
  /** The member to write to. */
  recipientId: number;
}

/**
 * Opens a composer for a member, or the conversation the viewer already has
 * with them. Nothing is sent or created before the viewer sends a message, and
 * the server checks again whether they may. The site has to use `chatsPlugin()`.
 *
 * @example
 * ```tsx
 * const startConversation = useStartConversation();
 *
 * <Button onClick={() => startConversation({ recipientId: seller.id })}>
 *   Ask the seller
 * </Button>;
 * ```
 */
export const useStartConversation = () =>
  React.useCallback(({ content, recipientId }: StartConversationOptions) => {
    openMember(recipientId, { context: content });
  }, []);

export interface StartConversationProps
  extends
    Omit<
      React.ComponentProps<typeof Button>,
      "content" | "isLoading" | "onClick" | "size"
    >,
    StartConversationOptions {
  /** Read out with the button's text, to tell several on a page apart. */
  recipientName?: string;
  size?: "default" | "lg" | "sm" | "xs";
}

const StartButton = ({
  children,
  content,
  disabled,
  recipientId,
  recipientName,
  viewerId,
  ...props
}: StartConversationProps & { viewerId: number }) => {
  const t = useTranslations("@vitnode/chats.start");
  const start = useStartConversation();
  const { data, isError } = useQuery(
    contactStateQueryOptions(viewerId, recipientId),
  );
  const isNew = data?.conversationId === null;
  // A conversation they already have can always be opened and read.
  if (isError || (isNew && data.state === "unavailable")) return null;
  const isRequest = isNew && data.state === "request";
  const Icon = isRequest ? HandWavingIcon : ChatCircleTextIcon;

  return (
    <Button
      aria-label={
        recipientName && !children && !isRequest
          ? t("action_to", { name: recipientName })
          : undefined
      }
      {...props}
      disabled={disabled === true || !data}
      onClick={() => {
        start({ content, recipientId });
      }}
    >
      {children ?? (
        <>
          <Icon aria-hidden="true" weight="duotone" />
          {isRequest ? t("request") : t("action")}
        </>
      )}
    </Button>
  );
};

/**
 * A button that starts a private conversation with a member. Takes every
 * `Button` prop; `children` replace its icon and text. Renders nothing for
 * guests, for the member themselves, and when the two can't message each other.
 *
 * @example
 * ```tsx
 * import { StartConversation } from "@vitnode/chats/start-conversation";
 *
 * <StartConversation
 *   content={{ id: `${product.id}`, pluginId: "@acme/shop", type: "product" }}
 *   recipientId={product.sellerId}
 *   variant="outline"
 * />;
 * ```
 */
export const StartConversation = (props: StartConversationProps) => {
  const viewerId = useViewerId();
  if (viewerId === null || viewerId === props.recipientId) return null;

  return (
    <React.Suspense fallback={<Skeleton className="h-9 w-36" />}>
      <RouteMessages namespaces={NAMESPACES}>
        <StartButton {...props} viewerId={viewerId} />
      </RouteMessages>
    </React.Suspense>
  );
};
