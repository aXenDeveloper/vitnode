import {
  ArrowCounterClockwiseIcon,
  CheckCircleIcon,
  PauseIcon,
  PlayIcon,
  WebhooksLogoIcon,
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
  CardDescription,
  CardFooter,
  CardHeader,
  CardIcon,
  CardTitle,
} from "@vitnode/core/components/ui/card";
import {
  type RetryAttempt,
  RetryTimeline,
  type RetryTimelineLabels,
} from "@vitnode/core/components/ui/retry-timeline";
import { ValueSwap } from "@vitnode/core/components/ui/value-swap";
import { useEffect, useEffectEvent, useState } from "react";

const TRIES = 5;
const START = Date.UTC(2026, 2, 10, 9);

const LABELS: RetryTimelineLabels = {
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
};

const FAILED: RetryAttempt[] = [
  {
    details: "The address answered 503. Its server is restarting.",
    durationMs: 800,
    startedAt: START,
    status: "failed",
  },
  {
    details: "The connection was refused.",
    durationMs: 300,
    startedAt: START + 3_800,
    status: "failed",
  },
];

type Run =
  | { heldMs: number; type: "held" }
  | { type: "done" }
  | { type: "running" }
  | { startsAt: number; type: "waiting" };

/** 3 seconds after the first attempt, then twice as long each time. */
const waitAfter = (attempts: number) => 3_000 * 2 ** (attempts - 1);

const BADGES = {
  done: { label: "Delivered", variant: "success" },
  held: { label: "On hold", variant: "secondary" },
  running: { label: "Retrying", variant: "info" },
  waiting: { label: "Waiting", variant: "warning" },
} as const;

const RetryTimelinePreview = () => {
  const [attempts, setAttempts] = useState(FAILED);
  const [run, setRun] = useState<Run>({
    heldMs: waitAfter(FAILED.length),
    type: "held",
  });
  const waitMs = waitAfter(attempts.length);
  const badge = BADGES[run.type];

  const retry = () => {
    const last = attempts[attempts.length - 1];
    setAttempts([
      ...attempts,
      {
        details: "Sending the event again.",
        startedAt: Number(last.startedAt) + (last.durationMs ?? 0) + waitMs,
        status: "running",
      },
    ]);
    setRun({ type: "running" });
  };

  const finish = () => {
    // The first retry fails, the next one gets through.
    const works = attempts.length > FAILED.length + 1;
    setAttempts([
      ...attempts.slice(0, -1),
      {
        ...attempts[attempts.length - 1],
        details: works
          ? "The address accepted the event."
          : "The address answered 503. Its server is restarting.",
        durationMs: 1_400,
        status: works ? "succeeded" : "failed",
      },
    ]);
    setRun(
      works
        ? { type: "done" }
        : {
            startsAt: Date.now() + waitAfter(attempts.length),
            type: "waiting",
          },
    );
  };

  const onRetry = useEffectEvent(retry);
  const onFinish = useEffectEvent(finish);
  useEffect(() => {
    if (run.type === "waiting") {
      const timer = setTimeout(onRetry, run.startsAt - Date.now());

      return () => clearTimeout(timer);
    }
    if (run.type === "running") {
      const timer = setTimeout(onFinish, 1_400);

      return () => clearTimeout(timer);
    }
  }, [run]);

  const details = `Waits twice as long as last time. ${TRIES - attempts.length} of ${TRIES} tries left.`;

  return (
    <Card className="not-prose w-full max-w-lg" variant="secondary">
      <CardHeader>
        <CardIcon>
          <WebhooksLogoIcon aria-hidden weight="duotone" />
        </CardIcon>
        <CardTitle render={<h3 />}>Send “Member joined” event</CardTitle>
        <CardDescription>example.com/webhooks</CardDescription>
        <CardAction>
          <Badge variant={badge.variant}>
            <ValueSwap swapKey={run.type}>{badge.label}</ValueSwap>
          </Badge>
        </CardAction>
      </CardHeader>
      <CardContent>
        <RetryTimeline
          attempts={attempts}
          labels={LABELS}
          next={
            run.type === "waiting"
              ? { at: run.startsAt, details, waitMs }
              : run.type === "held"
                ? { details, heldMs: run.heldMs, waitMs }
                : undefined
          }
        />
      </CardContent>
      <CardFooter className="justify-between">
        <span className="flex min-h-8 items-center">
          <ValueSwap
            className={run.type === "done" ? "text-success" : undefined}
            swapKey={run.type === "done" ? "done" : String(attempts.length)}
          >
            {run.type === "done" ? (
              <>
                <CheckCircleIcon
                  aria-hidden
                  className="size-4"
                  weight="duotone"
                />
                <span className="whitespace-nowrap">
                  Delivered on attempt {attempts.length}
                </span>
              </>
            ) : (
              `${attempts.length} of ${TRIES} tries used`
            )}
          </ValueSwap>
        </span>
        <div className="flex gap-2">
          {run.type === "done" ? (
            <Button
              onClick={() => {
                setAttempts(FAILED);
                setRun({ heldMs: waitAfter(FAILED.length), type: "held" });
              }}
              size="sm"
              variant="outline"
            >
              <ArrowCounterClockwiseIcon aria-hidden />
              Start over
            </Button>
          ) : (
            <>
              <Button
                disabled={run.type === "running"}
                onClick={() => {
                  if (run.type === "held") {
                    setRun({
                      startsAt: Date.now() + run.heldMs,
                      type: "waiting",
                    });
                  } else if (run.type === "waiting") {
                    setRun({
                      heldMs: Math.max(run.startsAt - Date.now(), 0),
                      type: "held",
                    });
                  }
                }}
                size="sm"
                variant="outline"
              >
                <ActionSwapIcon value={run.type === "held" ? "resume" : "hold"}>
                  {run.type === "held" ? (
                    <PlayIcon aria-hidden weight="duotone" />
                  ) : (
                    <PauseIcon aria-hidden weight="duotone" />
                  )}
                </ActionSwapIcon>
                <ActionSwapText value={run.type === "held" ? "resume" : "hold"}>
                  {run.type === "held" ? "Resume" : "Hold"}
                </ActionSwapText>
              </Button>
              <Button
                isLoading={run.type === "running"}
                onClick={retry}
                size="sm"
              >
                <ArrowCounterClockwiseIcon aria-hidden />
                Retry now
              </Button>
            </>
          )}
        </div>
      </CardFooter>
    </Card>
  );
};

export default RetryTimelinePreview;
