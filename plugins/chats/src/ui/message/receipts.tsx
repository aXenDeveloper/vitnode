import {
  CheckCircleIcon,
  CheckIcon,
  ChecksIcon,
  ClockIcon,
} from "@phosphor-icons/react/ssr";
import { Avatar } from "@vitnode/core/components/avatar";
import {
  ActionSwapIcon,
  ActionSwapText,
} from "@vitnode/core/components/ui/action-swap";
import { TooltipWithContent } from "@vitnode/core/components/ui/tooltip";
import { useFormatter, useTranslations } from "use-intl";

import type { Receipt } from "@/contract/conversations";

import { personName, usePersonName, useThread } from "../thread/thread-context";
import { NOT_SHARED } from "./avatar-props";

const MAX_AVATARS = 3;

export type DeliveryState = "delivered" | "seen" | "sending" | "sent";

const STATE_ICON = {
  delivered: ChecksIcon,
  seen: CheckCircleIcon,
  sending: ClockIcon,
  sent: CheckIcon,
} as const;

/** How far a direct message got, from the other member's receipt. */
export const deliveryStateOf = (
  sequence: number,
  receipts: readonly Receipt[],
): DeliveryState => {
  if (receipts.some(receipt => receipt.readSequence >= sequence)) return "seen";

  return receipts.some(receipt => receipt.deliveredSequence >= sequence)
    ? "delivered"
    : "sent";
};

export const DeliveryStatus = ({ state }: { state: DeliveryState }) => {
  const t = useTranslations("@vitnode/chats.thread.state");
  const Icon = STATE_ICON[state];

  return (
    <span className="inline-flex items-center gap-1" data-state={state}>
      <ActionSwapIcon value={state}>
        <Icon
          aria-hidden
          className="size-3"
          weight={state === "seen" ? "fill" : "regular"}
        />
      </ActionSwapIcon>
      <ActionSwapText value={state}>{t(state)}</ActionSwapText>
    </span>
  );
};

/** Who has read a group message: up to three faces, the rest as a count. */
export const SeenBy = ({
  receipts,
  sequence,
}: {
  receipts: readonly Receipt[];
  sequence: number;
}) => {
  const t = useTranslations("@vitnode/chats.thread.state");
  const format = useFormatter();
  const nameOf = usePersonName();
  const { people } = useThread();
  const readers = receipts.filter(
    receipt => receipt.readSequence >= sequence && people[receipt.userId],
  );

  if (readers.length === 0) {
    return <DeliveryStatus state={deliveryStateOf(sequence, receipts)} />;
  }

  const shown = readers.slice(0, MAX_AVATARS);
  const rest = readers.length - shown.length;
  const label = t("seen_by", {
    names: format.list(readers.map(({ userId }) => nameOf(userId))),
  });

  return (
    <TooltipWithContent text={label}>
      <span
        aria-label={label}
        className="focus-visible:outline-ring inline-flex items-center gap-1 rounded-full"
        role="img"
        tabIndex={0}
      >
        <span aria-hidden className="flex -space-x-1 rtl:space-x-reverse">
          {shown.map(({ userId }) => (
            <Avatar
              alt=""
              className="ring-card ring-2"
              key={userId}
              size={16}
              title={personName(people[userId])}
              user={people[userId]}
              {...NOT_SHARED}
            />
          ))}
        </span>
        {rest > 0 && (
          <span aria-hidden className="tabular-nums">
            +{rest}
          </span>
        )}
      </span>
    </TooltipWithContent>
  );
};
