import type { UserPresence } from "@vitnode/api/lib/user-presence";

import { GlobeIcon, UsersThreeIcon } from "@phosphor-icons/react/ssr";
import { Avatar } from "@vitnode/core/components/avatar";
import { cn } from "cn";

import type { ConversationSummary } from "@/contract/conversations";
import type { ChatPeople } from "@/contract/messages";

// The same member can be in the dock, the list and on the page at once. Only
// the page's own avatar takes part in the page transition.
const NOT_SHARED = {
  "data-shared-item": undefined,
  "data-shared-part": undefined,
};

/** A member's or group's picture, with a dot while a member who shows it is online. */
export const ConversationAvatar = ({
  className,
  conversation,
  people,
  presence,
  size,
}: {
  className?: string;
  conversation: Pick<ConversationSummary, "avatarUrl" | "kind" | "peerId">;
  people: ChatPeople;
  presence?: UserPresence;
  size: number;
}) => {
  const person =
    conversation.kind === "direct" && conversation.peerId !== null
      ? people[conversation.peerId]
      : undefined;
  const Icon = conversation.kind === "global" ? GlobeIcon : UsersThreeIcon;

  return (
    <span
      className={cn("relative flex shrink-0", className)}
      style={{ height: size, width: size }}
    >
      {person ? (
        <Avatar alt="" size={size} user={person} {...NOT_SHARED} />
      ) : conversation.avatarUrl ? (
        <img
          alt=""
          className="bg-muted size-full rounded-full object-cover"
          decoding="async"
          height={size}
          src={conversation.avatarUrl}
          width={size}
        />
      ) : (
        <span className="bg-foreground/5 text-muted-foreground ring-border flex size-full items-center justify-center rounded-full ring-1 ring-inset">
          <Icon aria-hidden="true" className="size-1/2" weight="duotone" />
        </span>
      )}
      {presence?.status === "online" ? (
        <span
          aria-hidden="true"
          className="bg-success ring-popover absolute end-0 bottom-0 size-2.5 rounded-full ring-2"
        />
      ) : null}
    </span>
  );
};
