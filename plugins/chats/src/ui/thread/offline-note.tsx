import { WifiSlashIcon } from "@phosphor-icons/react/ssr";
import React from "react";
import { useTranslations } from "use-intl";

import { useLiveConnection } from "@/client/live-store";

/** A short drop reconnects by itself and is not worth a word. */
const PATIENCE_MS = 4000;

/** Says that new messages wait, once a connection that worked is gone for a while. */
export const OfflineNote = () => {
  const t = useTranslations("@vitnode/chats.thread");
  const isConnected = useLiveConnection() !== null;
  const [wasConnected, setWasConnected] = React.useState(isConnected);
  const [isShown, setIsShown] = React.useState(false);
  if (isConnected && !wasConnected) setWasConnected(true);
  if (isConnected && isShown) setIsShown(false);

  React.useEffect(() => {
    if (isConnected || !wasConnected) return;
    const timer = setTimeout(() => {
      setIsShown(true);
    }, PATIENCE_MS);

    return () => {
      clearTimeout(timer);
    };
  }, [isConnected, wasConnected]);

  return (
    <div role="status">
      {isShown && (
        <p className="bg-muted text-muted-foreground flex items-center justify-center gap-2 px-4 py-1.5 text-xs">
          <WifiSlashIcon
            aria-hidden
            className="size-3.5 shrink-0"
            weight="duotone"
          />
          {t("offline")}
        </p>
      )}
    </div>
  );
};
