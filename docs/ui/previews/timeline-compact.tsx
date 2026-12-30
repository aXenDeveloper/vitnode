import {
  Card,
  CardHeader,
  CardPanel,
  CardTitle,
} from "@vitnode/core/components/ui/card";
import { Timeline, TimelineItem } from "@vitnode/core/components/ui/timeline";

const EVENTS = [
  { id: 3, label: "Moved to Resolved", time: "14:20" },
  { id: 2, label: "Assigned to Noah Patel", time: "11:05" },
  { id: 1, label: "Report opened", time: "10:48" },
];

const TimelineCompactPreview = () => (
  <Card className="not-prose w-full max-w-sm" variant="secondary">
    <CardHeader>
      <CardTitle render={<h3 />}>Report history</CardTitle>
    </CardHeader>
    <CardPanel className="p-4">
      <Timeline aria-label="Report history">
        {EVENTS.map(event => (
          <TimelineItem key={event.id}>
            <div className="flex min-h-8 flex-wrap items-center justify-between gap-x-3">
              <span>{event.label}</span>
              <time
                className="text-muted-foreground tabular-nums"
                dateTime={`2026-03-12T${event.time}`}
              >
                {event.time}
              </time>
            </div>
          </TimelineItem>
        ))}
      </Timeline>
    </CardPanel>
  </Card>
);

export default TimelineCompactPreview;
