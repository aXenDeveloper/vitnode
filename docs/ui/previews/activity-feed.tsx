import {
  ArrowDownIcon,
  ChatCircleIcon,
  CheckCircleIcon,
  NotePencilIcon,
  PushPinIcon,
  UserPlusIcon,
} from "@phosphor-icons/react/ssr";
import { ActivityFeed } from "@vitnode/core/components/ui/activity-feed";
import { Button } from "@vitnode/core/components/ui/button";
import React from "react";

const ICONS = {
  comment: ChatCircleIcon,
  join: UserPlusIcon,
  pin: PushPinIcon,
  publish: NotePencilIcon,
  solve: CheckCircleIcon,
};

type EventKind = keyof typeof ICONS;

const EVENTS: {
  action: string;
  actor: string;
  id: number;
  kind: EventKind;
  target?: string;
  time: string;
}[] = [
  {
    action: "pinned",
    actor: "Maya Chen",
    id: 112,
    kind: "pin",
    target: "Release notes for March",
    time: "14:32",
  },
  {
    action: "published",
    actor: "Noah Patel",
    id: 111,
    kind: "publish",
    target: "Release notes for March",
    time: "14:20",
  },
  {
    action: "commented on",
    actor: "Lena Fischer",
    id: 110,
    kind: "comment",
    target: "How do you back up your uploads?",
    time: "13:47",
  },
  {
    action: "joined the community",
    actor: "Omar Haddad",
    id: 109,
    kind: "join",
    time: "13:05",
  },
  {
    action: "marked an answer in",
    actor: "Lena Fischer",
    id: 108,
    kind: "solve",
    target: "Images look blurry after upload",
    time: "12:51",
  },
  {
    action: "commented on",
    actor: "Iris Novak",
    id: 107,
    kind: "comment",
    target: "Images look blurry after upload",
    time: "12:38",
  },
  {
    action: "published",
    actor: "Iris Novak",
    id: 106,
    kind: "publish",
    target: "Spring meetup: pick a date",
    time: "11:14",
  },
  {
    action: "joined the community",
    actor: "Theo Martin",
    id: 105,
    kind: "join",
    time: "10:26",
  },
];

const PAGE_SIZE = 4;

const ActivityFeedPreview = () => {
  const [loaded, setLoaded] = React.useState(PAGE_SIZE);
  const hasMore = loaded < EVENTS.length;

  return (
    <div className="not-prose flex w-full flex-col gap-4">
      <ActivityFeed
        aria-label="Recent activity"
        estimateSize={() => 48}
        getKey={event => event.id}
        hasMore={hasMore}
        items={EVENTS.slice(0, loaded)}
        renderItem={event => (
          <article className="flex min-h-9 flex-col justify-center gap-0.5 pb-2 text-sm leading-relaxed">
            <p>
              <span className="font-medium">{event.actor}</span> {event.action}
              {event.target ? (
                <>
                  {" "}
                  <span className="font-medium">{event.target}</span>
                </>
              ) : null}
            </p>
            <time
              className="text-muted-foreground tabular-nums"
              dateTime={`2026-03-12T${event.time}`}
            >
              {event.time}
            </time>
          </article>
        )}
        renderMarker={event => {
          const Icon = ICONS[event.kind];

          return <Icon aria-hidden className="size-4" weight="duotone" />;
        }}
      />
      {hasMore ? (
        <Button
          className="self-center"
          onClick={() => setLoaded(count => count + PAGE_SIZE)}
          size="sm"
          variant="outline"
        >
          <ArrowDownIcon aria-hidden />
          Load older activity
        </Button>
      ) : (
        <p
          className="text-muted-foreground flex min-h-8 items-center justify-center text-sm"
          role="status"
        >
          That’s everything from today.
        </p>
      )}
    </div>
  );
};

export default ActivityFeedPreview;
