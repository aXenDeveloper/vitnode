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

/** The same colour for a name everywhere, so groups without a picture differ. */
const hueOf = (name: string): number => {
  let hash = 0;
  for (const letter of name) {
    hash = (hash * 31 + (letter.codePointAt(0) ?? 0)) % 9973;
  }

  return (hash * 47) % 360;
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
  conversation: Partial<Pick<ConversationSummary, "name">> &
    Pick<ConversationSummary, "avatarUrl" | "kind" | "peerId">;
  people: ChatPeople;
  presence?: UserPresence;
  size: number;
}) => {
  const person =
    conversation.kind === "direct" && conversation.peerId !== null
      ? people[conversation.peerId]
      : undefined;
  const initial =
    conversation.kind === "group"
      ? [...(conversation.name ?? "").trim()][0]?.toLocaleUpperCase()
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
      ) : initial ? (
        // A soft tint, unlike the solid colour behind a member's initial.
        <span
          aria-hidden="true"
          className="text-foreground ring-border flex size-full items-center justify-center rounded-full font-semibold ring-1 ring-inset"
          style={{
            backgroundColor: `color-mix(in oklab, oklch(0.62 0.17 ${hueOf(conversation.name ?? "")}) 28%, var(--card))`,
            fontSize: size * 0.42,
          }}
        >
          {initial}
        </span>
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
