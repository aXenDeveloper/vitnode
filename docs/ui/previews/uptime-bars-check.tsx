import { HeartbeatIcon } from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@vitnode/core/components/ui/card";
import {
  UptimeBars,
  type UptimeSample,
} from "@vitnode/core/components/ui/uptime-bars";
import { useState } from "react";

const START = Date.UTC(2026, 2, 10, 16);
const MINUTE = 60 * 1000;

const RESULTS: Omit<UptimeSample, "checkedAt">[] = [
  { label: "Responded in 72 ms", status: "up" },
  { label: "Responded in 1.6 s", status: "degraded" },
  { label: "Timed out after 10 s", status: "down" },
  { label: "Responded in 90 ms", status: "up" },
  { label: "Responded in 76 ms", status: "up" },
];

const sampleAt = (index: number) => ({
  ...RESULTS[index % RESULTS.length],
  checkedAt: START + index * MINUTE,
});

const UptimeBarsCheckPreview = () => {
  const [samples, setSamples] = useState([sampleAt(0), sampleAt(1)]);

  return (
    <Card className="not-prose w-full max-w-md" variant="secondary">
      <CardHeader>
        <CardTitle render={<h3 />}>Webhook endpoint</CardTitle>
        <CardAction>
          <Button
            onClick={() => setSamples([...samples, sampleAt(samples.length)])}
            size="sm"
            variant="outline"
          >
            <HeartbeatIcon aria-hidden weight="duotone" />
            Check now
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        <UptimeBars
          label="Webhook checks"
          services={[{ id: "webhook", label: "Checks this visit", samples }]}
          slots={30}
          statusLabels={{ up: "Up", degraded: "Slow", down: "Down" }}
        />
      </CardContent>
    </Card>
  );
};

export default UptimeBarsCheckPreview;
