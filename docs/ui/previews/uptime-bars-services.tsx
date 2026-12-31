import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@vitnode/core/components/ui/card";
import {
  UptimeBars,
  type UptimeStatus,
} from "@vitnode/core/components/ui/uptime-bars";

const START = Date.UTC(2026, 2, 10, 0);
const HOUR = 60 * 60 * 1000;

const LABELS: Record<UptimeStatus, string> = {
  degraded: "Slow to respond",
  down: "No response",
  unknown: "Not checked",
  up: "Working normally",
};

/** One character per hour: up, slow, down or not checked. */
const samplesOf = (hours: string) =>
  [...hours].map((hour, index) => {
    const status: UptimeStatus =
      hour === "u"
        ? "up"
        : hour === "s"
          ? "degraded"
          : hour === "d"
            ? "down"
            : "unknown";

    return { checkedAt: START + index * HOUR, label: LABELS[status], status };
  });

const UptimeBarsServicesPreview = () => (
  <Card className="not-prose w-full max-w-md" variant="secondary">
    <CardHeader>
      <CardTitle render={<h3 />}>Hourly checks</CardTitle>
    </CardHeader>
    <CardContent>
      <UptimeBars
        label="Hourly checks by worker"
        range={["Midnight", "11 PM"]}
        services={[
          {
            id: "images",
            label: "Image worker",
            samples: samplesOf("uuuuuuuuuuuuuuuuuuuuuuuu"),
          },
          {
            id: "exports",
            label: "Export worker",
            samples: samplesOf("uuuuusddsuuuuuuuuuuuuuuu"),
          },
          {
            id: "digest",
            label: "Digest worker",
            samples: samplesOf("------uuuuuuuuuuuusuuuuu"),
          },
        ]}
        statusLabels={{
          up: "Up",
          degraded: "Slow",
          down: "Down",
          unknown: "Not checked",
        }}
      />
    </CardContent>
  </Card>
);

export default UptimeBarsServicesPreview;
