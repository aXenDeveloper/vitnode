import { PushPinIcon, PushPinSlashIcon } from "@phosphor-icons/react/ssr";
import {
  ActionSwapIcon,
  ActionSwapText,
} from "@vitnode/core/components/ui/action-swap";
import { Button } from "@vitnode/core/components/ui/button";
import { Card } from "@vitnode/core/components/ui/card";
import React from "react";

export default function ActionSwapComposedExample() {
  const [pinned, setPinned] = React.useState(false);
  const [isPending, setIsPending] = React.useState(false);

  return (
    <Card className="not-prose flex w-full items-center justify-center p-8">
      <Button
        isLoading={isPending}
        onClick={() => {
          setIsPending(true);
          // Stands in for the mutation: the label swaps once the server answers.
          setTimeout(() => {
            setPinned(value => !value);
            setIsPending(false);
          }, 600);
        }}
        variant="outline"
      >
        <ActionSwapIcon value={pinned ? "unpin" : "pin"}>
          {pinned ? (
            <PushPinSlashIcon aria-hidden weight="duotone" />
          ) : (
            <PushPinIcon aria-hidden weight="duotone" />
          )}
        </ActionSwapIcon>
        <ActionSwapText value={pinned ? "unpin" : "pin"}>
          {pinned ? "Unpin topic" : "Pin topic"}
        </ActionSwapText>
      </Button>
    </Card>
  );
}
