import type { WidgetComponentProps, WidgetData } from "@vitnode/core/widgets";

import { ChatsCircleIcon } from "@phosphor-icons/react/ssr";
import { Skeleton } from "@vitnode/core/components/ui/skeleton";
import { RouteMessages } from "@vitnode/core/tanstack/i18n";
import { defineWidget } from "@vitnode/core/widgets";
import { cn } from "cn";
import React from "react";

import { GLOBAL_CHAT_NAMESPACES } from "@/ui/global/namespaces";

import { globalChatSchema } from "./global-chat.schema";

const Content = React.lazy(async () => await import("./global-chat-content"));

const NAMESPACES = ["@vitnode/chats.widget", ...GLOBAL_CHAT_NAMESPACES];

const subscribeNever = () => () => {};

/**
 * Only the frame, at its final size, is in the page's HTML: that HTML can be
 * cached and shared, and the chat belongs to whoever is looking.
 */
const GlobalChatWidget = ({
  data,
}: WidgetComponentProps<WidgetData<typeof globalChatSchema.fields>>) => {
  const isInBrowser = React.useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false,
  );
  const isInline = data.display !== "button";
  const pending = (
    <div aria-hidden="true" className="flex h-full flex-col justify-end p-4">
      <Skeleton className="h-10 w-full" />
    </div>
  );

  return (
    <div
      className={cn(
        "bg-card overflow-hidden rounded-xl border",
        isInline ? "h-[min(36rem,80dvh)]" : "min-h-19",
      )}
    >
      {isInBrowser ? (
        <React.Suspense fallback={pending}>
          <RouteMessages namespaces={NAMESPACES}>
            <Content
              isInline={isInline}
              title={data.title === "" ? undefined : data.title}
            />
          </RouteMessages>
        </React.Suspense>
      ) : (
        pending
      )}
    </div>
  );
};

export const globalChatWidget = defineWidget({
  ...globalChatSchema,
  component: GlobalChatWidget,
  icon: ChatsCircleIcon,
});
