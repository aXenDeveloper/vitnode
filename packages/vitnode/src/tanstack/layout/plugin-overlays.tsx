import { useLocation } from "@tanstack/react-router";
import React from "react";

import { PluginSlot, pluginSlots } from "@/components/plugin-slot";

import { useSessionQuery } from "../auth/session-query";

const subscribeNever = () => () => {};

/**
 * The plugins' `layout.overlays`. Nothing renders on the server or in the
 * hydrating pass, nor before the session is known: cached HTML is the same for
 * every visitor.
 */
export const PluginOverlays = () => {
  const isHydrated = React.useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false,
  );
  const { data: session } = useSessionQuery();
  const pathname = useLocation({ select: location => location.pathname });
  if (!isHydrated || !session) return null;

  const viewerId = session.user?.id ?? null;

  return (
    <>
      {pluginSlots(plugin => plugin.layout?.overlays)
        .filter(
          ({ definition }) =>
            definition.visible?.({ pathname, viewerId }) ?? true,
        )
        .map(({ definition, key }) => (
          <PluginSlot
            definition={definition}
            key={`${key}:${viewerId}`}
            props={{ viewerId }}
            resetKey={pathname}
          />
        ))}
    </>
  );
};
