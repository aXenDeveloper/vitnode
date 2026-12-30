import { CoinsIcon, PlusIcon, SparkleIcon } from "@phosphor-icons/react/ssr";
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
import { SlidingNumber } from "@vitnode/core/components/ui/sliding-number";
import {
  UsageMeter,
  UsageMeterStatus,
} from "@vitnode/core/components/ui/usage-meter";
import React from "react";

const number = new Intl.NumberFormat("en-US");
const percent = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 0,
  style: "percent",
});

const FEATURES = [
  { label: "Translations", perRun: 450, start: 1400 },
  { label: "Summaries", perRun: 250, start: 900 },
  { label: "Image tags", perRun: 130, start: 300 },
];

const NOTICES = {
  critical: "AI features are paused until you add credits or the plan resets.",
  normal: undefined,
  warning: "At this pace, the credits run out in about 5 days.",
};

const UsageMeterPreview = () => {
  const [runs, setRuns] = React.useState(0);
  const [limit, setLimit] = React.useState(5000);

  const parts = FEATURES.map(({ label, perRun, start }) => ({
    label,
    value: start + perRun * runs,
  }));
  const used = parts.reduce((sum, part) => sum + part.value, 0);
  const isOver = used >= limit;
  const tone = isOver ? "critical" : used >= limit * 0.8 ? "warning" : "normal";
  const limitText = `of ${number.format(limit)} credits`;

  return (
    <Card className="not-prose w-full max-w-md" variant="secondary">
      <CardHeader>
        <CardIcon>
          <SparkleIcon aria-hidden weight="duotone" />
        </CardIcon>
        <CardTitle render={<h3 />}>AI credits</CardTitle>
        <CardDescription>Community plan</CardDescription>
        <CardAction>
          <UsageMeterStatus state={isOver ? "over" : "used"} tone={tone}>
            {isOver ? (
              "Over limit"
            ) : (
              <>
                <SlidingNumber formatter={percent} value={used / limit} /> used
              </>
            )}
          </UsageMeterStatus>
        </CardAction>
      </CardHeader>
      <CardContent>
        <UsageMeter
          hideLabel
          label="AI credits"
          limit={limit}
          limitText={limitText}
          notice={NOTICES[tone]}
          parts={parts}
          tone={tone}
          value={used}
          valueText={`${number.format(used)} ${limitText}`}
        />
      </CardContent>
      <CardFooter className="justify-between">
        Resets on April 1
        <div className="flex flex-wrap items-center gap-2">
          <Button
            disabled={isOver}
            onClick={() => setRuns(current => current + 1)}
            size="sm"
            variant="ghost"
          >
            <CoinsIcon aria-hidden weight="duotone" />
            Use 830
          </Button>
          <Button
            onClick={() => setLimit(current => current + 2000)}
            size="sm"
            variant={tone === "normal" ? "outline" : "default"}
          >
            <PlusIcon aria-hidden />
            Add credits
          </Button>
        </div>
      </CardFooter>
    </Card>
  );
};

export default UsageMeterPreview;
