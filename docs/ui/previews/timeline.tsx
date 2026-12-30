import {
  CheckCircleIcon,
  NotePencilIcon,
  PaperPlaneTiltIcon,
} from "@phosphor-icons/react/ssr";
import { Timeline, TimelineItem } from "@vitnode/core/components/ui/timeline";

const EVENTS = [
  {
    date: "2026-03-12",
    dateLabel: "March 12",
    description: "Visible to everyone in Product updates.",
    icon: CheckCircleIcon,
    title: "Published by Maya Chen",
  },
  {
    date: "2026-03-11",
    dateLabel: "March 11",
    description: "Noah Patel asked for a shorter introduction.",
    icon: PaperPlaneTiltIcon,
    title: "Sent for review",
  },
  {
    date: "2026-03-10",
    dateLabel: "March 10",
    description: "Started from the release notes template.",
    icon: NotePencilIcon,
    title: "Draft created",
  },
];

const TimelinePreview = () => (
  <Timeline aria-label="Article history" className="not-prose w-full">
    {EVENTS.map(event => (
      <TimelineItem
        key={event.date}
        marker={<event.icon aria-hidden weight="duotone" />}
      >
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <span className="font-medium">{event.title}</span>
          <time className="text-muted-foreground text-sm" dateTime={event.date}>
            {event.dateLabel}
          </time>
        </div>
        <p className="text-muted-foreground text-sm leading-relaxed">
          {event.description}
        </p>
      </TimelineItem>
    ))}
  </Timeline>
);

export default TimelinePreview;
