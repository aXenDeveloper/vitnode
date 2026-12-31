import {
  ArrowCounterClockwiseIcon,
  ArrowsClockwiseIcon,
  ImageIcon,
} from "@phosphor-icons/react/ssr";
import {
  ActionSwapIcon,
  ActionSwapText,
} from "@vitnode/core/components/ui/action-swap";
import { Badge } from "@vitnode/core/components/ui/badge";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardFooter,
  CardHeader,
  CardIcon,
  CardTitle,
} from "@vitnode/core/components/ui/card";
import {
  type RetryAttempt,
  RetryTimeline,
} from "@vitnode/core/components/ui/retry-timeline";
import { ValueSwap } from "@vitnode/core/components/ui/value-swap";
import { useState } from "react";

const START = Date.UTC(2026, 2, 10, 14);
const MINUTE = 60 * 1000;

const ATTEMPTS: RetryAttempt[] = [0, 2, 10].map(minutes => ({
  details: "Couldn’t read cover-spring.png. The file is empty.",
  durationMs: 2_300,
  startedAt: START + minutes * MINUTE,
  status: "failed",
}));

const RetryTimelineFailedPreview = () => {
  const [isQueued, setIsQueued] = useState(false);
  const state = isQueued ? "queued" : "failed";

  return (
    <Card className="not-prose w-full max-w-md" variant="secondary">
      <CardHeader>
        <CardIcon>
          <ImageIcon aria-hidden weight="duotone" />
        </CardIcon>
        <CardTitle render={<h3 />}>Resize cover image</CardTitle>
        <CardAction>
          <Badge variant={isQueued ? "secondary" : "destructive"}>
            <ValueSwap swapKey={state}>
              {isQueued ? "Queued" : "Gave up"}
            </ValueSwap>
          </Badge>
        </CardAction>
      </CardHeader>
      <CardContent>
        <RetryTimeline
          attempts={ATTEMPTS}
          labels={{
            attempt: number => `Attempt ${number}`,
            attempts: "Attempts",
            countdown: time => <>in {time}</>,
            statuses: {
              cancelled: "Cancelled",
              failed: "Failed",
              held: "Queued",
              running: "Running",
              succeeded: "Succeeded",
              waiting: "Waiting",
            },
          }}
          next={
            isQueued
              ? {
                  details: "Upload a working file before this one starts.",
                  heldMs: 5 * MINUTE,
                  waitMs: 5 * MINUTE,
                }
              : undefined
          }
        />
      </CardContent>
      <CardFooter className="justify-between">
        <span>{isQueued ? "1 extra try" : "3 of 3 tries used"}</span>
        <Button
          onClick={() => setIsQueued(!isQueued)}
          size="sm"
          variant="outline"
        >
          <ActionSwapIcon value={state}>
            {isQueued ? (
              <ArrowCounterClockwiseIcon aria-hidden />
            ) : (
              <ArrowsClockwiseIcon aria-hidden />
            )}
          </ActionSwapIcon>
          <ActionSwapText value={state}>
            {isQueued ? "Reset preview" : "Add a try"}
          </ActionSwapText>
        </Button>
      </CardFooter>
    </Card>
  );
};

export default RetryTimelineFailedPreview;
