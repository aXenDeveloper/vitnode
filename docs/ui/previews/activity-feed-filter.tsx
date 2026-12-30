import { ListBulletsIcon, ShieldIcon } from "@phosphor-icons/react/ssr";
import { ActivityFeed } from "@vitnode/core/components/ui/activity-feed";
import { Badge } from "@vitnode/core/components/ui/badge";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@vitnode/core/components/ui/empty";
import {
  ToggleGroup,
  ToggleGroupItem,
} from "@vitnode/core/components/ui/toggle-group";
import React from "react";

const FILTERS = [
  { label: "All", value: "all" },
  { label: "Topics", value: "topic" },
  { label: "Comments", value: "comment" },
  { label: "Reports", value: "report" },
];

const EVENTS = [
  {
    author: "Lena Fischer",
    id: 42,
    kind: "comment",
    kindLabel: "Comment",
    text: "I run the backup every night and copy it to a second bucket. Restoring a full month took about 20 minutes last time, so test it before you need it.",
    title: "How do you back up your uploads?",
  },
  {
    author: "Iris Novak",
    id: 41,
    kind: "topic",
    kindLabel: "Topic",
    text: "Two dates work for the venue: April 18 and April 25.",
    title: "Spring meetup: pick a date",
  },
  {
    author: "Omar Haddad",
    id: 40,
    kind: "comment",
    kindLabel: "Comment",
    text: "Setting the upload width to 1,600 px fixed it for me.",
    title: "Images look blurry after upload",
  },
];

const ActivityFeedFilterPreview = () => {
  const [filter, setFilter] = React.useState("all");
  const events = EVENTS.filter(
    event => filter === "all" || event.kind === filter,
  );

  return (
    <div className="not-prose flex w-full flex-col gap-4">
      <ToggleGroup
        aria-label="Activity type"
        className="max-w-full flex-wrap"
        onValueChange={next => {
          const value = next.at(0);
          if (value) setFilter(value);
        }}
        size="sm"
        value={[filter]}
        variant="outline"
      >
        {FILTERS.map(item => (
          <ToggleGroupItem key={item.value} value={item.value}>
            {item.label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>

      {events.length > 0 ? (
        <ActivityFeed
          aria-label="Community posts"
          getKey={event => event.id}
          items={events}
          renderItem={event => (
            <article className="bg-card text-card-foreground flex flex-col gap-2 rounded-xl border p-4 text-sm leading-relaxed">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-muted-foreground">{event.author}</span>
                <Badge variant="secondary">{event.kindLabel}</Badge>
              </div>
              <h3 className="font-medium text-balance">{event.title}</h3>
              <p className="text-muted-foreground text-pretty">{event.text}</p>
            </article>
          )}
        />
      ) : (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <ShieldIcon aria-hidden weight="duotone" />
            </EmptyMedia>
            <EmptyTitle>No reports yet</EmptyTitle>
            <EmptyDescription>
              Reports from members show up here.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button
              onClick={() => setFilter("all")}
              size="sm"
              variant="secondary"
            >
              <ListBulletsIcon aria-hidden weight="duotone" />
              Show all activity
            </Button>
          </EmptyContent>
        </Empty>
      )}
    </div>
  );
};

export default ActivityFeedFilterPreview;
