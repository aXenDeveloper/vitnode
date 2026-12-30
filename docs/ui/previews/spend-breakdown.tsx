import {
  ArrowCounterClockwiseIcon,
  CheckIcon,
  PlayIcon,
  ReceiptIcon,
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
import { SpendBreakdown } from "@vitnode/core/components/ui/spend-breakdown";
import { Tabs, TabsList, TabsTrigger } from "@vitnode/core/components/ui/tabs";
import { ValueSwap } from "@vitnode/core/components/ui/value-swap";
import React from "react";

const usd = new Intl.NumberFormat("en-US", {
  currency: "USD",
  style: "currency",
});

const BUDGET = 3;

const MODELS = [
  { color: "var(--primary)", id: "standard", label: "Standard" },
  { color: "var(--foreground)", id: "compact", label: "Compact" },
  { color: "var(--chart-3)", id: "search", label: "Search" },
];

// Costs per model after the step has run.
const STEPS = [
  { label: "Read last week’s topics", parts: { compact: 0.12, search: 0.31 } },
  { label: "Pick the best answers", parts: { compact: 0.08, standard: 0.42 } },
  { label: "Write the newsletter", parts: { compact: 0.06, standard: 0.98 } },
  { label: "Translate it", parts: { compact: 0.34 } },
  { label: "Check every link", parts: { compact: 0.04, search: 0.09 } },
];

const STEP_MS = 900;

const SpendBreakdownPreview = () => {
  const [view, setView] = React.useState<"model" | "step">("step");
  const [done, setDone] = React.useState(STEPS.length);
  const running = done < STEPS.length;

  React.useEffect(() => {
    if (!running) return;
    const timer = setTimeout(() => setDone(done + 1), STEP_MS);

    return () => clearTimeout(timer);
  }, [done, running]);

  const steps = STEPS.map(({ label, parts }, index) => ({
    label,
    parts:
      index < done
        ? Object.entries(parts).map(([id, value]) => ({ id, value }))
        : [],
  }));
  const models = MODELS.map(model => {
    const value = steps
      .flatMap(step => step.parts)
      .filter(part => part.id === model.id)
      .reduce((sum, part) => sum + part.value, 0);

    return {
      ...model,
      parts: value ? [{ id: model.id, value }] : [],
    };
  });
  const state = running ? "running" : "done";

  return (
    <Card className="not-prose w-full" variant="secondary">
      <CardHeader>
        <CardIcon>
          <ReceiptIcon aria-hidden weight="duotone" />
        </CardIcon>
        <CardTitle render={<h3 id="run-cost" />}>Run cost</CardTitle>
        <CardDescription>Weekly newsletter, sample prices</CardDescription>
        <CardAction>
          <Badge
            live={running}
            size="md"
            variant={running ? "info" : "success"}
          >
            <ValueSwap swapKey={state}>
              {running ? (
                "Running"
              ) : (
                <>
                  <CheckIcon aria-hidden className="size-3" />
                  Done
                </>
              )}
            </ValueSwap>
          </Badge>
        </CardAction>
      </CardHeader>
      <CardContent>
        <SpendBreakdown
          action={
            <Tabs
              onValueChange={(next: unknown) => {
                if (next === "step" || next === "model") setView(next);
              }}
              value={view}
            >
              <TabsList aria-label="Group costs by">
                <TabsTrigger value="step">Step</TabsTrigger>
                <TabsTrigger value="model">Model</TabsTrigger>
              </TabsList>
            </Tabs>
          }
          aria-labelledby="run-cost"
          budget={BUDGET}
          emptyLabel="This run has no steps"
          formatter={usd}
          heading={view === "step" ? "By step" : "By model"}
          items={view === "step" ? steps : models}
          labels={{
            budget: "Budget",
            left: (left, budget) => `${left} left of ${budget}`,
            over: (over, budget) => `${over} over ${budget}`,
          }}
          rowMax={view === "step" ? 1.04 : 1.4}
          series={MODELS}
        />
      </CardContent>
      <CardFooter className="justify-between">
        <span>Select a model to see its share</span>
        <Button
          className="ms-auto"
          disabled={running}
          onClick={() => setDone(0)}
          size="sm"
          variant="ghost"
        >
          <ActionSwapIcon value={state}>
            {running ? (
              <PlayIcon aria-hidden weight="duotone" />
            ) : (
              <ArrowCounterClockwiseIcon aria-hidden />
            )}
          </ActionSwapIcon>
          <ActionSwapText value={state}>
            {running ? "Running" : "Run again"}
          </ActionSwapText>
        </Button>
      </CardFooter>
    </Card>
  );
};

export default SpendBreakdownPreview;
