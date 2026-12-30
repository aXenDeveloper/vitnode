import type { ChartConfig } from "@vitnode/core/components/ui/chart";

import { defineChart } from "@tanstack/charts";
import { pie, polar, radialArc } from "@tanstack/charts/polar";
import { tooltip } from "@tanstack/charts/tooltip";
import {
  Card,
  CardContent,
  CardHeader,
} from "@vitnode/core/components/ui/card";
import {
  ChartContainer,
  ChartLegend,
  ChartTooltipContent,
} from "@vitnode/core/components/ui/chart";
import {
  chartColor,
  chartTooltipMotion,
} from "@vitnode/core/components/ui/chart-utils";

import { EntranceChart } from "@/docs/entrance-chart";

const chartData = [
  { category: "general", threads: 412 },
  { category: "support", threads: 286 },
  { category: "offTopic", threads: 173 },
  { category: "plugins", threads: 139 },
];

const chartConfig = {
  threads: { label: "Threads" },
  general: { label: "General", color: "var(--chart-1)" },
  support: { label: "Support", color: "var(--chart-2)" },
  offTopic: { label: "Off-topic", color: "var(--chart-3)" },
  plugins: { label: "Plugins", color: "var(--chart-4)" },
} satisfies ChartConfig;

const definition = defineChart({
  marks: [
    polar({
      inset: 8,
      marks: [
        radialArc(pie(chartData, { value: "threads" }), {
          innerRadius: ({ radius }) => radius * 0.72,
          cornerRadius: 4,
          color: "category",
          key: "category",
        }),
      ],
      scales: { angle: null, radius: null },
    }),
  ],
  scales: { x: null, y: null },
  color: chartColor(chartConfig),
  tooltip: { use: tooltip, motion: chartTooltipMotion },
});

export default function ChartPieExample() {
  return (
    <Card className="not-prose w-full max-w-xl">
      <CardHeader className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex flex-col gap-1">
          <h3 className="text-muted-foreground text-sm font-medium text-balance">
            Threads by category
          </h3>
          <p className="text-2xl font-medium tracking-tight tabular-nums">
            {chartData
              .reduce((total, row) => total + row.threads, 0)
              .toLocaleString("en-US")}
          </p>
        </div>
        <span className="text-muted-foreground text-xs">Last 30 days</span>
      </CardHeader>
      <CardContent>
        <ChartContainer config={chartConfig}>
          <EntranceChart
            ariaDescription="Share of new forum threads per category in the last 30 days"
            ariaLabel="Threads by category"
            definition={definition}
            height={216}
            renderTooltipBody={({ points }) => (
              <ChartTooltipContent
                hideLabel
                nameKey="category"
                points={points}
                valueKey="threads"
              />
            )}
          />
          <ChartLegend />
        </ChartContainer>
      </CardContent>
    </Card>
  );
}
