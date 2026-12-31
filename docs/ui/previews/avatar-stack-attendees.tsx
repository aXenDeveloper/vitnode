import { CalendarCheckIcon, CalendarPlusIcon } from "@phosphor-icons/react/ssr";
import {
  ActionSwapIcon,
  ActionSwapText,
} from "@vitnode/core/components/ui/action-swap";
import { AvatarStack } from "@vitnode/core/components/ui/avatar-stack";
import { Button } from "@vitnode/core/components/ui/button";
import React from "react";

const VIEWER = {
  avatarColor: "0f766e",
  id: 1,
  name: "You",
  nameCode: "you",
};

const NAMES = [
  ["Anika Rao", "b45309"],
  ["Ben Okafor", "1d4ed8"],
  ["Clara Holm", "be123c"],
  ["Diego Ramos", "4d7c0f"],
  ["Elif Kaya", "334155"],
  ["Finn Walsh", "0369a1"],
  ["Gita Shah", "a16207"],
  ["Hugo Laurent", "9f1239"],
  ["Ines Costa", "166534"],
] as const;

const ATTENDEES = NAMES.map(([name, avatarColor], index) => ({
  avatarColor,
  id: index + 2,
  name,
  nameCode: name.toLowerCase().replace(" ", "-"),
}));

const AvatarStackAttendeesPreview = () => {
  const [going, setGoing] = React.useState(false);
  const state = going ? "going" : "open";

  return (
    <div className="not-prose bg-card text-card-foreground flex w-full flex-col gap-4 rounded-xl border p-4">
      <div className="flex flex-col gap-1">
        <h3 className="font-medium text-balance">Spring community meetup</h3>
        <p className="text-muted-foreground text-sm leading-relaxed">
          <time dateTime="2026-04-18T18:00">April 18, 18:00</time> · Online
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <AvatarStack
          overflowLabel={count =>
            count === 1 ? "1 more person going" : `${count} more people going`
          }
          slots={4}
          users={going ? [VIEWER, ...ATTENDEES] : ATTENDEES}
        />
        <Button
          onClick={() => setGoing(value => !value)}
          size="sm"
          variant={going ? "secondary" : "default"}
        >
          <ActionSwapIcon value={state}>
            {going ? (
              <CalendarCheckIcon aria-hidden weight="duotone" />
            ) : (
              <CalendarPlusIcon aria-hidden weight="duotone" />
            )}
          </ActionSwapIcon>
          <ActionSwapText value={state}>
            {going ? "Leave event" : "Join event"}
          </ActionSwapText>
        </Button>
      </div>
    </div>
  );
};

export default AvatarStackAttendeesPreview;
