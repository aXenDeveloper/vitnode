import type { ComponentType } from "react";

import { ArrowCounterClockwiseIcon } from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import { useState } from "react";

export type Scenario = { improved: boolean };

export const Comparison = ({
  task,
  example: Example,
  before,
  after,
}: {
  task: string;
  example: ComponentType<Scenario>;
  before: string;
  after: string;
}) => {
  const [improved, setImproved] = useState(true);
  const [run, setRun] = useState(0);
  return (
    <section
      aria-label={task}
      className="not-prose border-border bg-card text-card-foreground my-6 min-w-0 overflow-hidden rounded-xl border text-sm leading-relaxed"
    >
      <div className="border-border bg-muted text-foreground flex flex-col gap-3 border-b p-4">
        <strong className="text-pretty">{task}</strong>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            className="flex flex-wrap gap-2"
            role="group"
            aria-label="Compare designs"
          >
            {[false, true].map(mode => (
              <Button
                key={String(mode)}
                type="button"
                aria-pressed={improved === mode}
                variant={improved === mode ? "default" : "outline"}
                onClick={() => setImproved(mode)}
              >
                {mode ? "Good UX" : "Bad UX"}
              </Button>
            ))}
          </div>
          <Button
            type="button"
            variant="ghost"
            onClick={() => setRun(value => value + 1)}
          >
            <ArrowCounterClockwiseIcon aria-hidden />
            Reset
          </Button>
        </div>
      </div>
      <div className="flex min-w-0 flex-col gap-4 p-4 wrap-anywhere">
        <Example key={String(improved) + run} improved={improved} />
      </div>
      <div
        className="border-border text-muted-foreground border-t px-4 py-3"
        aria-live="polite"
      >
        {improved ? after : before}
      </div>
    </section>
  );
};
