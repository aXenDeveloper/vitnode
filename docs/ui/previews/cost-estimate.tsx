import {
  ChatsCircleIcon,
  LightningIcon,
  PlayIcon,
  PlusIcon,
  SparkleIcon,
  StackIcon,
} from "@phosphor-icons/react/ssr";
import { ActionSwapIcon } from "@vitnode/core/components/ui/action-swap";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardIcon,
  CardTitle,
} from "@vitnode/core/components/ui/card";
import { CostEstimate } from "@vitnode/core/components/ui/cost-estimate";
import { SlidingNumber } from "@vitnode/core/components/ui/sliding-number";
import { Spinner } from "@vitnode/core/components/ui/spinner";
import { Tabs, TabsList, TabsTrigger } from "@vitnode/core/components/ui/tabs";
import { ValueSwap } from "@vitnode/core/components/ui/value-swap";
import React from "react";

const MODELS = [
  {
    Icon: LightningIcon,
    cost: 0.36,
    id: "compact",
    label: "Compact",
    seconds: 48,
    tokens: 164_000,
  },
  {
    Icon: SparkleIcon,
    cost: 2.85,
    id: "standard",
    label: "Standard",
    seconds: 96,
    tokens: 151_000,
  },
  {
    Icon: StackIcon,
    cost: 6.4,
    id: "large",
    label: "Large",
    seconds: 210,
    tokens: 158_000,
  },
];

const usd = new Intl.NumberFormat("en-US", {
  currency: "USD",
  style: "currency",
});

const CostEstimatePreview = () => {
  const [modelId, setModelId] = React.useState("compact");
  const [credits, setCredits] = React.useState(5);
  const [estimating, setEstimating] = React.useState(false);
  const [message, setMessage] = React.useState("Nothing has run yet");
  const timer = React.useRef<ReturnType<typeof setTimeout>>(undefined);
  React.useEffect(() => () => clearTimeout(timer.current), []);

  const model = MODELS.find(item => item.id === modelId) ?? MODELS[0];

  return (
    <Card className="not-prose w-full" variant="secondary">
      <CardHeader>
        <CardIcon>
          <ActionSwapIcon value={estimating ? "estimating" : "ready"}>
            {estimating ? (
              <Spinner className="size-4" />
            ) : (
              <ChatsCircleIcon
                aria-hidden
                className="size-4"
                weight="duotone"
              />
            )}
          </ActionSwapIcon>
        </CardIcon>
        <CardTitle render={<h3 />}>
          Summarize 40 topics from last week
        </CardTitle>
        <CardDescription>Newsletter agent, sample prices</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <Tabs
          onValueChange={(next: unknown) => {
            if (typeof next !== "string") return;
            setModelId(next);
            setEstimating(true);
            clearTimeout(timer.current);
            timer.current = setTimeout(() => setEstimating(false), 700);
          }}
          value={modelId}
        >
          <TabsList aria-label="Sample model" className="w-full">
            {MODELS.map(({ Icon, id, label }) => (
              <TabsTrigger className="max-sm:px-2" key={id} value={id}>
                <Icon aria-hidden className="max-sm:hidden" weight="duotone" />
                {label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <CostEstimate
          action={
            <Button
              onClick={() => setCredits(credits + 5)}
              size="sm"
              variant="outline"
            >
              <PlusIcon aria-hidden />
              Add $5.00
            </Button>
          }
          amount={model.cost}
          credits={credits}
          estimating={estimating}
          labels={{
            cost: "Cost",
            credits: "Credits",
            over: missing => `${missing} short for this run`,
            time: "Time",
            tokens: "Tokens",
            unavailable: "No price",
            uses: (cost, left) => (
              <>
                Uses {cost} of {left} left
              </>
            ),
          }}
          seconds={model.seconds}
          tokens={model.tokens}
        />
      </CardContent>
      <CardFooter className="justify-between">
        <span role="status">
          <ValueSwap swapKey={message}>{message}</ValueSwap>
        </span>
        <Button
          className="ms-auto"
          disabled={estimating || model.cost > credits}
          onClick={() =>
            setMessage(`Started on ${model.label}, ${usd.format(model.cost)}`)
          }
          size="sm"
        >
          <PlayIcon aria-hidden weight="duotone" />
          <span className="inline-flex items-center gap-1">
            Run for
            <SlidingNumber formatter={usd} value={model.cost} />
          </span>
        </Button>
      </CardFooter>
    </Card>
  );
};

export default CostEstimatePreview;
