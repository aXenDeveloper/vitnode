import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@vitnode/core/components/ui/card";
import {
  type RetryStatus,
  RetryTimeline,
} from "@vitnode/core/components/ui/retry-timeline";
import {
  ToggleGroup,
  ToggleGroupItem,
} from "@vitnode/core/components/ui/toggle-group";
import { useState } from "react";

const START = Date.UTC(2026, 2, 10, 11);

const RESULTS = [
  {
    details: "Adding 312 pages to the index.",
    label: "Running",
    status: "running",
  },
  {
    details: "Indexed 312 pages.",
    durationMs: 8_200,
    label: "Done",
    status: "succeeded",
  },
  {
    details: "An administrator stopped the job.",
    durationMs: 4_100,
    label: "Cancelled",
    status: "cancelled",
  },
] satisfies {
  details: string;
  durationMs?: number;
  label: string;
  status: RetryStatus;
}[];

const RetryTimelineStatusesPreview = () => {
  const [result, setResult] = useState<(typeof RESULTS)[number]>(RESULTS[0]);

  return (
    <Card className="not-prose w-full max-w-md" variant="secondary">
      <CardHeader>
        <CardTitle render={<h3 />}>Rebuild search</CardTitle>
        <CardAction>
          <ToggleGroup
            aria-label="Result"
            onValueChange={([label]) => {
              const next = RESULTS.find(item => item.label === label);
              if (next) setResult(next);
            }}
            size="sm"
            value={[result.label]}
          >
            {RESULTS.map(({ label }) => (
              <ToggleGroupItem key={label} value={label}>
                {label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </CardAction>
      </CardHeader>
      <CardContent>
        <RetryTimeline
          attempts={[
            {
              details: "The search service refused the connection.",
              durationMs: 1_200,
              startedAt: START,
              status: "failed",
            },
            {
              details: result.details,
              durationMs: result.durationMs,
              startedAt: START + 31_200,
              status: result.status,
            },
          ]}
          labels={{
            attempt: number => `Attempt ${number}`,
            attempts: "Attempts",
            countdown: time => <>in {time}</>,
            statuses: {
              cancelled: "Cancelled",
              failed: "Failed",
              held: "On hold",
              running: "Running",
              succeeded: "Succeeded",
              waiting: "Waiting",
            },
          }}
        />
      </CardContent>
    </Card>
  );
};

export default RetryTimelineStatusesPreview;
