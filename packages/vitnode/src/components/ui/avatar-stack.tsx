import { cn } from "cn";
import React from "react";
import { useLocale } from "use-intl";

import type { AvatarUser } from "../avatar";

import { Avatar } from "../avatar";
import { SlidingNumber } from "./sliding-number";

type StackMember = AvatarUser & { id: number | string };

interface AvatarStackProps {
  /** Optional list styles. */
  className?: string;
  /** Localized description of the exact number of hidden members. */
  overflowLabel: (count: number) => string;
  /** Wrap a member's avatar in a link or profile preview. */
  renderMember?: (
    user: StackMember,
    avatar: React.ReactElement,
  ) => React.ReactNode;
  /** Total places including the overflow count. Defaults to five, minimum one. */
  slots?: number;
  /** Members in display order, with unique IDs. */
  users: readonly StackMember[];
}

/**
 * A compact member list. The last slot becomes a count only if the list
 * overflows. Faces separate on touch screens so adjacent links stay tappable.
 *
 * @example
 * <AvatarStack users={authors} overflowLabel={count => t("others", { count })} />
 */
export const AvatarStack = ({
  className,
  overflowLabel,
  renderMember,
  slots = 5,
  users,
}: AvatarStackProps) => {
  const locale = useLocale();
  const formatter = React.useMemo(
    () => new Intl.NumberFormat(locale, { notation: "compact" }),
    [locale],
  );
  if (users.length === 0) return null;

  const limit = Number.isFinite(slots) ? Math.max(1, Math.floor(slots)) : 5;
  const visible = users.length > limit ? users.slice(0, limit - 1) : users;
  const hidden = users.length - visible.length;
  const label = hidden > 0 ? overflowLabel(hidden) : undefined;

  return (
    <ul
      className={cn("flex flex-wrap items-center gap-y-1", className)}
      data-slot="avatar-stack"
    >
      {visible.map(user => {
        const avatar = (
          <Avatar
            className="ring-background size-8 ring-2"
            size={32}
            user={user}
          />
        );

        return (
          <li
            className="relative -me-2 rounded-full last:me-0 focus-within:z-10 hover:z-10 pointer-coarse:me-0"
            key={user.id}
          >
            {renderMember ? renderMember(user, avatar) : avatar}
          </li>
        );
      })}
      {hidden > 0 ? (
        <li
          className="bg-muted text-muted-foreground ring-background relative flex h-8 min-w-8 items-center justify-center rounded-full px-1 text-xs font-medium ring-2"
          title={label}
        >
          <span aria-hidden="true" dir="ltr">
            +<SlidingNumber formatter={formatter} value={hidden} />
          </span>
          <span className="sr-only">{label}</span>
        </li>
      ) : null}
    </ul>
  );
};
