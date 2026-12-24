import type { ChartConfig } from '@vitnode/core/components/ui/chart'

import { barY, defineChart, group } from '@tanstack/charts'
import { scaleBand } from '@tanstack/charts/scales/band'
import { scaleLinear } from '@tanstack/charts/scales/linear'
import { tooltip } from '@tanstack/charts/tooltip'
import { fold } from '@tanstack/charts/transform/fold'
import { Card, CardContent, CardHeader } from '@vitnode/core/components/ui/card'
import {
  ChartContainer,
  ChartLegend,
  ChartTooltipContent,
} from '@vitnode/core/components/ui/chart'
import {
  chartColor,
  chartTooltipMotion,
} from '@vitnode/core/components/ui/chart-utils'

import { EntranceChart } from '../../entrance-chart'
import { definePlayground, PlaygroundSelect, unlessDefault } from '../shell'

const chartData = [
  { month: 'January', desktop: 186, mobile: 80 },
  { month: 'February', desktop: 305, mobile: 200 },
  { month: 'March', desktop: 237, mobile: 120 },
  { month: 'April', desktop: 73, mobile: 190 },
  { month: 'May', desktop: 209, mobile: 130 },
  { month: 'June', desktop: 214, mobile: 140 },
]

const chartConfig = {
  desktop: { label: 'Desktop', color: 'var(--chart-1)' },
  mobile: { label: 'Mobile', color: 'var(--chart-2)' },
} satisfies ChartConfig

const shortMonth = (month: string) => month.slice(0, 3)

const rows = fold(chartData, {
  fields: ['desktop', 'mobile'] as const,
  as: { key: 'device', value: 'visitors' },
})

const definition = defineChart({
  marks: [
    barY(rows, {
      x: 'month',
      y: 'visitors',
      color: 'device',
      layout: group({ padding: 0.1 }),
      radius: 3,
    }),
  ],
  scales: {
    x: {
      scale: () => scaleBand().padding(0.32),
      axis: { line: false, ticks: { size: 0, format: shortMonth } },
    },
    y: {
      scale: scaleLinear,
      nice: true,
      grid: true,
      axis: { line: false, ticks: { count: 3, size: 0 } },
    },
  },
  color: chartColor(chartConfig),
  focus: 'group-x',
  tooltip: {
    use: tooltip,
    anchor: 'group-center',
    sort: 'color-domain',
    motion: chartTooltipMotion,
  },
})

const LABEL_FORMATTERS = ['none', '(label) => `${label} 2026`'] as const

interface Values extends Record<string, unknown> {
  hideIndicator: boolean
  hideLabel: boolean
  indicator: 'dashed' | 'dot' | 'line'
  labelFormatter: (typeof LABEL_FORMATTERS)[number]
}

const tooltipProps = (values: Values) => ({
  hideIndicator: values.hideIndicator,
  hideLabel: values.hideLabel,
  indicator: unlessDefault(values.indicator, 'dot'),
  labelFormatter:
    values.labelFormatter === 'none' ? undefined : values.labelFormatter,
})

// The tooltip body is a render prop, so its JSX is written out by hand.
const tooltipBody = (values: Values) => {
  const props = tooltipProps(values)
  const attributes = [
    props.hideIndicator && 'hideIndicator',
    props.hideLabel && 'hideLabel',
    props.indicator && `indicator="${props.indicator}"`,
    props.labelFormatter && `labelFormatter={${props.labelFormatter}}`,
    'points={points}',
  ].filter(Boolean)

  return `({ points }) => (\n      <ChartTooltipContent ${attributes.join(' ')} />\n    )`
}

export default definePlayground<Values>({
  initial: {
    hideIndicator: false,
    hideLabel: false,
    indicator: 'dot',
    labelFormatter: 'none',
  },
  controls: {
    indicator: { kind: 'select' },
    hideLabel: { kind: 'boolean' },
    hideIndicator: { kind: 'boolean' },
    labelFormatter: {
      kind: 'custom',
      render: ({ id, set, values }) => (
        <PlaygroundSelect
          disabled={values.hideLabel}
          id={id}
          onChange={(labelFormatter) =>
            set({
              labelFormatter: labelFormatter as Values['labelFormatter'],
            })
          }
          options={LABEL_FORMATTERS}
          value={values.labelFormatter}
        />
      ),
    },
  },
  render: (values) => (
    <Card className="w-full max-w-xl">
      <CardHeader className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex flex-col gap-1">
          <h3 className="text-muted-foreground text-sm font-medium text-balance">
            Visitors
          </h3>
          <p className="text-2xl font-medium tracking-tight tabular-nums">
            {chartData
              .reduce((total, row) => total + row.desktop + row.mobile, 0)
              .toLocaleString('en-US')}
          </p>
        </div>
        <span className="text-muted-foreground text-xs">Jan – Jun 2026</span>
      </CardHeader>
      <CardContent>
        <ChartContainer config={chartConfig}>
          <EntranceChart
            ariaDescription="Desktop and mobile visitors per month, January to June 2026"
            ariaLabel="Visitors"
            definition={definition}
            height={208}
            renderTooltipBody={({ points }) => (
              <ChartTooltipContent
                hideIndicator={values.hideIndicator}
                hideLabel={values.hideLabel}
                indicator={values.indicator}
                labelFormatter={
                  values.labelFormatter === 'none'
                    ? undefined
                    : (label) => <>{label} 2026</>
                }
                points={points}
              />
            )}
          />
          <ChartLegend />
        </ChartContainer>
      </CardContent>
    </Card>
  ),
  code: (values) => ({
    name: 'ChartContainer',
    props: { config: { expression: 'chartConfig' } },
    children: [
      {
        name: 'Chart',
        props: {
          ariaLabel: 'Visitors',
          definition: { expression: 'definition' },
          height: 208,
          renderTooltipBody: { expression: tooltipBody(values) },
        },
      },
      { name: 'ChartLegend' },
    ],
  }),
})
