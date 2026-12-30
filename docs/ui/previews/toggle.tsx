import { BellIcon, BellSlashIcon } from "@phosphor-icons/react/ssr";
import { Toggle } from "@vitnode/core/components/ui/toggle";
import React from "react";

export default function ToggleDemo() {
  const [isWatching, setIsWatching] = React.useState(true);

  return (
    <div className="not-prose flex flex-col items-center gap-3">
      <Toggle
        onPressedChange={setIsWatching}
        pressed={isWatching}
        variant="outline"
      >
        {isWatching ? (
          <BellIcon aria-hidden weight="duotone" />
        ) : (
          <BellSlashIcon aria-hidden weight="duotone" />
        )}
        {isWatching ? "Watching thread" : "Watch thread"}
      </Toggle>
      <p className="text-muted-foreground text-sm leading-relaxed">
        {isWatching
          ? "You’ll hear about every new reply."
          : "Replies will stay quiet."}
      </p>
    </div>
  );
}
